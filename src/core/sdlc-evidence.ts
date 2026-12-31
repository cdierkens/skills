import { Effect, FileSystem, Path, Result, Schema } from "effect";
import { createHash } from "node:crypto";

import type { CommandRunner } from "./tracker/types";

import {
  isInside,
  resolvePathWithSymlinks,
} from "./canonical-path";
import { type Report, ReportSchema } from "./contracts/report";
import { errorMessage, firstLine } from "./errors";
import { isIsoTimestamp } from "./sdlc-state";
import { parseWorktreeRootConfig } from "./worktree-config";
import { parsePorcelain, type WorktreePorcelainEntry } from "./worktree-types";

export interface EvidenceFailure {
  readonly message: string;
  readonly ok: false;
  readonly remediation?: string;
}

export type EvidenceResult<T> =
  | EvidenceFailure
  | { readonly ok: true; readonly value: T };

export const sha256Hex = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

export const artifactSha256 = (raw: string): string => {
  const normalized = raw.replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?=\n|$)/.exec(normalized);
  if (match === null) return sha256Hex(normalized);
  const frontmatter = match[1] ?? "";
  const lines = frontmatter.split("\n");
  const statusIndex = lines.findIndex((line) => line.startsWith("status:"));
  if (statusIndex === -1) return sha256Hex(normalized);
  lines.splice(statusIndex, 1);
  const rebuilt =
    normalized.slice(0, match.index) +
    `---\n${lines.join("\n")}\n---` +
    normalized.slice(match.index + match[0].length);
  return sha256Hex(rebuilt);
};

export const reportSha256 = (raw: string): string => sha256Hex(raw);

const pathRemediation = "use a repo-relative POSIX path";
const readRemediation = "check the file exists and is readable";

const isRepoRelativePosix = (relative: string): boolean => {
  if (relative.length === 0) return false;
  if (relative.startsWith("/") || relative.includes("\\")) return false;
  const segments = relative.split("/");
  return segments.every(
    (segment) =>
      segment.length > 0 && segment !== "." && segment !== "..",
  );
};

const fail = (
  message: string,
  remediation?: string,
): EvidenceFailure => ({
  message,
  ok: false,
  ...(remediation !== undefined ? { remediation } : {}),
});

const lstatSegments = (
  rootReal: string,
  relative: string,
): Effect.Effect<
  "none" | "symlink" | "unreadable",
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const segments = relative.split("/");
    let current = rootReal;
    for (const segment of segments) {
      current = path.join(current, segment);
      const stat = yield* Effect.result(fs.lstat(current));
      if (Result.isFailure(stat)) {
        if (stat.failure.reason._tag === "NotFound") return "none" as const;
        return "unreadable" as const;
      }
      if (stat.success.type === "SymbolicLink") return "symlink" as const;
    }
    return "none" as const;
  });

const planPattern =
  /^docs\/plans\/\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const specPattern =
  /^docs\/specs\/\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*(?:-review-\d+)?\.md$/;
const reportPattern =
  /^docs\/reports\/[a-z0-9][a-z0-9.-]*\.report\.json$/;

export type RepoPathKind = "plan" | "report" | "spec";

const matchesKind = (kind: RepoPathKind, relative: string): boolean => {
  if (kind === "plan") return planPattern.test(relative);
  if (kind === "spec") return specPattern.test(relative);
  return reportPattern.test(relative);
};

export const validateRepoRelativePath = (input: {
  readonly kind: RepoPathKind;
  readonly relative: string;
  readonly root: string;
}): Effect.Effect<
  EvidenceResult<{ absolutePath: string }>,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { kind, relative, root } = input;
    if (!isRepoRelativePosix(relative)) {
      return fail("path must be repo-relative POSIX", pathRemediation);
    }
    const rootReal = yield* Effect.result(fs.realPath(root));
    if (Result.isFailure(rootReal)) {
      return fail("path is missing", `create or restore ${relative}`);
    }
    const symlink = yield* lstatSegments(rootReal.success, relative);
    if (symlink === "symlink") {
      const dir = path.dirname(relative);
      return fail(
        "path resolves through a symlink",
        `replace the symlink with a real file inside ${dir}`,
      );
    }
    if (symlink === "unreadable") {
      return fail(`could not read ${relative}`, readRemediation);
    }
    const resolved = yield* resolvePathWithSymlinks(
      rootReal.success,
      relative,
      true,
    );
    if (resolved.issue !== null) {
      return fail("path is missing", `create or restore ${relative}`);
    }
    if (!isInside(resolved.path, rootReal.success, path)) {
      return fail("path escapes the repository", "keep the path inside the repository");
    }
    if (!matchesKind(kind, relative)) {
      return fail(
        `path pattern mismatch: ${relative}`,
        `use the expected ${kind} path pattern`,
      );
    }
    const stat = yield* Effect.result(fs.stat(resolved.path));
    if (
      Result.isFailure(stat) ||
      stat.success.type !== "File"
    ) {
      return fail("path is missing", `create or restore ${relative}`);
    }
    return { ok: true, value: { absolutePath: resolved.path } };
  });

export const validateWorktreePath = (input: {
  readonly relative: string;
  readonly root: string;
}): Effect.Effect<
  EvidenceResult<{ absolutePath: string; root: string }>,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { relative, root } = input;
    const rootRealResult = yield* Effect.result(fs.realPath(root));
    if (Result.isFailure(rootRealResult)) {
      return fail("worktree path is missing", "use a directory under .worktrees without symlinks");
    }
    const rootReal = rootRealResult.success;
    let configuredRoot = ".worktrees";
    const agentsResult = yield* Effect.result(
      fs.readFileString(path.join(rootReal, "AGENTS.md")),
    );
    if (Result.isSuccess(agentsResult)) {
      const parsed = parseWorktreeRootConfig(agentsResult.success);
      if (!parsed.ok) {
        return fail(
          `invalid worktree root config: ${parsed.reason}`,
          "set one 'Worktree root: <repo-relative-path>' line in AGENTS.md",
        );
      }
      if (parsed.value !== null) {
        if (parsed.value.length === 0 || path.isAbsolute(parsed.value)) {
          return fail(
            "invalid worktree root config: absolute path",
            "set one 'Worktree root: <repo-relative-path>' line in AGENTS.md",
          );
        }
        configuredRoot = parsed.value.replace(/\/+$/, "");
      }
    } else if (agentsResult.failure.reason._tag !== "NotFound") {
      return fail(
        "worktree root config is unreadable",
        "set one 'Worktree root: <repo-relative-path>' line in AGENTS.md",
      );
    }
    const remediation = `use a directory under ${configuredRoot} without symlinks`;
    if (!isRepoRelativePosix(relative)) {
      return fail("worktree path must be repo-relative POSIX", remediation);
    }
    const symlink = yield* lstatSegments(rootReal, relative);
    if (symlink === "symlink") {
      return fail("worktree path resolves through a symlink", remediation);
    }
    if (symlink === "unreadable") {
      return fail("worktree path is unreadable", remediation);
    }
    const resolved = yield* resolvePathWithSymlinks(rootReal, relative, true);
    if (resolved.issue !== null) {
      return fail("worktree path is missing", remediation);
    }
    if (!isInside(resolved.path, rootReal, path)) {
      return fail("worktree path escapes the repository", remediation);
    }
    const exists = yield* Effect.result(fs.exists(resolved.path));
    if (Result.isFailure(exists) || !exists.success) {
      return fail("worktree path is missing", remediation);
    }
    const stat = yield* Effect.result(fs.stat(resolved.path));
    if (Result.isFailure(stat) || stat.success.type !== "Directory") {
      return fail("worktree path is not a directory", remediation);
    }
    const worktreeRootResolved = yield* resolvePathWithSymlinks(
      rootReal,
      configuredRoot,
      true,
    );
    const worktreeRoot = worktreeRootResolved.path;
    if (resolved.path === worktreeRoot) {
      return fail("worktree path cannot be the worktree root", remediation);
    }
    if (!isInside(resolved.path, worktreeRoot, path)) {
      return fail(
        `worktree path must stay under the worktree root ${configuredRoot}`,
        remediation,
      );
    }
    return {
      ok: true,
      value: { absolutePath: resolved.path, root: configuredRoot },
    };
  });

export interface EvidenceContext<R = never> {
  readonly root: string;
  readonly run: CommandRunner<R>;
}

const historyRemediation =
  "fetch full history with git fetch --unshallow or checkout fetch-depth: 0";

type GitRunResult =
  | {
      readonly exitCode: number;
      readonly ok: true;
      readonly stderr: string;
      readonly stdout: string;
    }
  | { readonly message: string; readonly ok: false };

const runGit = <R = never>(
  ctx: EvidenceContext<R>,
  args: readonly string[],
): Effect.Effect<GitRunResult, never, R> =>
  Effect.result(ctx.run("git", args, { cwd: ctx.root })).pipe(
    Effect.map((result) =>
      Result.isSuccess(result)
        ? {
            exitCode: result.success.exitCode,
            ok: true as const,
            stderr: result.success.stderr,
            stdout: result.success.stdout,
          }
        : { message: result.failure.message, ok: false as const },
    ),
  );

const gitCommandFailure = (message: string): EvidenceFailure =>
  fail(
    `git command failed: ${message}`,
    "check git is installed and retry",
  );

export const evidenceGitState = <R = never>(
  ctx: EvidenceContext<R>,
  relative: string,
  requireTracked: boolean,
): Effect.Effect<
  EvidenceResult<{ tracked: boolean }>,
  never,
  R
> =>
  Effect.gen(function* () {
    const remediation = `commit or restore ${relative} before recording or checking`;
    const trackedResult = yield* runGit(ctx, [
      "ls-files",
      "--error-unmatch",
      "--",
      relative,
    ]);
    if (!trackedResult.ok) return gitCommandFailure(trackedResult.message);
    const tracked = trackedResult.exitCode === 0;
    if (!tracked) {
      if (requireTracked) {
        return fail(`evidence ${relative} is not tracked`, remediation);
      }
      return { ok: true, value: { tracked: false } };
    }
    const diff = yield* runGit(ctx, ["diff", "--quiet", "--", relative]);
    if (!diff.ok) return gitCommandFailure(diff.message);
    if (diff.exitCode !== 0) {
      return fail(`evidence ${relative} has uncommitted changes`, remediation);
    }
    const staged = yield* runGit(ctx, [
      "diff",
      "--cached",
      "--quiet",
      "--",
      relative,
    ]);
    if (!staged.ok) return gitCommandFailure(staged.message);
    if (staged.exitCode !== 0) {
      return fail(`evidence ${relative} has staged changes`, remediation);
    }
    return { ok: true, value: { tracked: true } };
  });

export const fullShaPattern = /^[0-9a-f]{40}$/;

export const gitRevParseHead = <R = never>(
  ctx: EvidenceContext<R>,
): Effect.Effect<EvidenceResult<string>, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, ["rev-parse", "HEAD"]);
    if (!result.ok) return gitCommandFailure(result.message);
    const value = result.stdout.trim();
    if (result.exitCode !== 0 || !fullShaPattern.test(value)) {
      return fail("missing git history for HEAD", historyRemediation);
    }
    return { ok: true, value };
  });

export const gitCommitExists = <R = never>(
  ctx: EvidenceContext<R>,
  sha: string,
): Effect.Effect<EvidenceResult<true>, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, ["cat-file", "-e", `${sha}^{commit}`]);
    if (!result.ok) return gitCommandFailure(result.message);
    if (result.exitCode !== 0) {
      return fail(`missing git history for ${sha}`, historyRemediation);
    }
    return { ok: true, value: true };
  });

export type BranchHeadResult =
  | { readonly message: string; readonly ok: false; readonly reason: "git"; readonly remediation: string }
  | { readonly ok: false; readonly reason: "missing" }
  | { readonly ok: true; readonly value: string };

export const gitResolveBranchHead = <R = never>(
  ctx: EvidenceContext<R>,
  branch: string,
): Effect.Effect<BranchHeadResult, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, ["rev-parse", `refs/heads/${branch}`]);
    if (!result.ok) {
      return {
        message: `git command failed: ${result.message}`,
        ok: false as const,
        reason: "git" as const,
        remediation: "check git is installed and retry",
      };
    }
    const value = result.stdout.trim();
    if (result.exitCode !== 0 || !fullShaPattern.test(value)) {
      return { ok: false as const, reason: "missing" as const };
    }
    return { ok: true as const, value };
  });

export const gitIsAncestor = <R = never>(
  ctx: EvidenceContext<R>,
  earlier: string,
  later: string,
): Effect.Effect<EvidenceResult<{ ancestor: boolean }>, never, R> =>
  Effect.gen(function* () {
    if (earlier.length === 0 || later.length === 0) {
      return fail(`missing git history for ${earlier}..${later}`, historyRemediation);
    }
    const result = yield* runGit(ctx, [
      "merge-base",
      "--is-ancestor",
      earlier,
      later,
    ]);
    if (!result.ok) return gitCommandFailure(result.message);
    if (result.exitCode === 0) {
      return { ok: true, value: { ancestor: true } };
    }
    if (result.exitCode === 1) {
      return { ok: true, value: { ancestor: false } };
    }
    return fail(`missing git history for ${earlier}..${later}`, historyRemediation);
  });

export const gitChangedPaths = <R = never>(
  ctx: EvidenceContext<R>,
  earlier: string,
  later: string,
): Effect.Effect<EvidenceResult<string[]>, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      earlier,
      later,
    ]);
    if (!result.ok) return gitCommandFailure(result.message);
    if (result.exitCode !== 0) {
      return fail(`missing git history for ${earlier}..${later}`, historyRemediation);
    }
    const paths = result.stdout
      .split("\0")
      .filter((item) => item.length > 0)
      .sort();
    return { ok: true, value: paths };
  });

export const gitWorktreeEntries = <R = never>(
  ctx: EvidenceContext<R>,
): Effect.Effect<EvidenceResult<WorktreePorcelainEntry[]>, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, ["worktree", "list", "--porcelain"]);
    if (!result.ok) return gitCommandFailure(result.message);
    if (result.exitCode !== 0) {
      return fail(
        "could not read git worktree list",
        "run git worktree list --porcelain to inspect worktrees",
      );
    }
    return { ok: true, value: parsePorcelain(result.stdout) };
  });

export const gitCommonDir = <R = never>(
  ctx: EvidenceContext<R>,
): Effect.Effect<EvidenceResult<string>, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(ctx, ["rev-parse", "--git-common-dir"]);
    if (!result.ok) return gitCommandFailure(result.message);
    if (result.exitCode !== 0) {
      return fail(
        "cannot resolve git common dir",
        "run git rev-parse --git-common-dir to inspect the repository",
      );
    }
    const value = result.stdout.trim();
    if (value.length === 0) {
      return fail(
        "git common dir is empty",
        "run git rev-parse --git-common-dir to inspect the repository",
      );
    }
    return { ok: true, value };
  });

const deltaRemediation =
  "rebase on the recorded head and rerun the affected stage or use an evidence-only report commit";

export const evidenceOnlyDelta = <R = never>(
  ctx: EvidenceContext<R>,
  earlier: string,
  later: string,
): Effect.Effect<EvidenceResult<{ changedPaths: string[] }>, never, R> =>
  Effect.gen(function* () {
    if (earlier === later) {
      return { ok: true, value: { changedPaths: [] } };
    }
    const ancestor = yield* gitIsAncestor(ctx, earlier, later);
    if (!ancestor.ok) return ancestor;
    if (!ancestor.value.ancestor) {
      return fail(
        `commit ${later} is not a descendant of ${earlier}`,
        deltaRemediation,
      );
    }
    const changed = yield* gitChangedPaths(ctx, earlier, later);
    if (!changed.ok) return changed;
    const outside = changed.value.filter(
      (item) => !item.startsWith("docs/reports/"),
    );
    if (outside.length > 0) {
      return fail(
        `changes outside docs/reports: ${changed.value.join(", ")}`,
        deltaRemediation,
      );
    }
    return { ok: true, value: { changedPaths: changed.value } };
  });

export const decodeReportText = (
  raw: string,
  relative: string,
): Effect.Effect<EvidenceResult<Report>> =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(ReportSchema))(raw).pipe(
    Effect.map((report) => ({ ok: true as const, value: report })),
    Effect.catch((error) =>
      Effect.succeed({
        message: `invalid report ${relative}: ${firstLine(errorMessage(error))}`,
        ok: false as const,
      }),
    ),
  );

export const decodeReport = (input: {
  readonly relative: string;
  readonly root: string;
}): Effect.Effect<
  EvidenceResult<Report>,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const read = yield* Effect.result(
      fs.readFileString(path.join(input.root, input.relative)),
    );
    if (Result.isFailure(read)) {
      return fail(`could not read ${input.relative}`, readRemediation);
    }
    return yield* decodeReportText(read.success, input.relative);
  });

export const findReportRounds = (input: {
  readonly prefix: string;
  readonly root: string;
}): Effect.Effect<number[], never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.join(input.root, "docs", "reports");
    const entries = yield* Effect.result(fs.readDirectoryEntries(directory));
    if (Result.isFailure(entries)) return [];
    const rounds: number[] = [];
    for (const entry of entries.success) {
      const name = entry.name;
      if (!name.startsWith(input.prefix)) continue;
      const rest = name.slice(input.prefix.length);
      const match = /^round-(\d+)\.report\.json$/.exec(rest);
      if (match === null) continue;
      const round = Number.parseInt(match[1] ?? "", 10);
      if (Number.isFinite(round)) rounds.push(round);
    }
    rounds.sort((left, right) => left - right);
    return rounds;
  });

export const highestRound = (rounds: readonly number[]): number => {
  let highest = 0;
  for (const round of rounds) {
    if (round > highest) highest = round;
  }
  return highest;
};

export const parseDateIso = (value: string): EvidenceResult<string> => {
  if (!isIsoTimestamp(value)) {
    return fail(
      `invalid ISO-8601 timestamp: ${value}`,
      "use an ISO-8601 timestamp with timezone and valid calendar date",
    );
  }
  return { ok: true, value };
};

const stripCode = (text: string): string =>
  text
    .replaceAll(/```[\s\S]*?```/g, " ")
    .replaceAll(/~~~[\s\S]*?~~~/g, " ")
    .replaceAll(/(`+)[\s\S]*?\1/g, " ");

export const parseTicketReferenceText = (
  text: string,
  options: { readonly currentRepo?: string } = {},
): EvidenceResult<number[]> => {
  const cleaned = stripCode(text);
  const qualified = /([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b/g;
  const qualifiedMatch = qualified.exec(cleaned);
  if (qualifiedMatch !== null) {
    const token = qualifiedMatch[0];
    const number = qualifiedMatch[2] ?? "";
    return fail(
      `qualified ticket reference "${token}" is not supported`,
      `use #${number} for this repo`,
    );
  }
  const urlPattern =
    /https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)(?![A-Za-z0-9_-])/g;
  const tickets = new Set<number>();
  for (const match of cleaned.matchAll(urlPattern)) {
    const url = match[0];
    const owner = match[1] ?? "";
    const repo = match[2] ?? "";
    const number = Number.parseInt(match[3] ?? "", 10);
    const current = options.currentRepo?.toLowerCase();
    const reference = `${owner}/${repo}`.toLowerCase();
    if (current === undefined || current !== reference) {
      return fail(
        `issue URL "${url}" is not from the current repository`,
        `use #${number} for this repo`,
      );
    }
    tickets.add(number);
  }
  const withoutUrls = cleaned.replaceAll(urlPattern, " ");
  const bare = /#(\d+)\b/g;
  for (const match of withoutUrls.matchAll(bare)) {
    const number = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(number)) tickets.add(number);
  }
  const sorted = [...tickets].sort((left, right) => left - right);
  return { ok: true, value: sorted };
};
