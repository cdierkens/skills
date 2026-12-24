import { Effect, FileSystem, Path, type PlatformError, Schema } from "effect";

import type { CommandRunner } from "./tracker/types";

import {
  canonicalizePath,
  type ResolvedPath,
  resolvePathWithSymlinks,
} from "./canonical-path";
import { getShippedSkills } from "./discovery";
import {
  applyRelinkAction,
  inspectWorktreeLinks,
  type RelinkWorktreeAction,
  type RelinkWorktreeLinksPlan,
  resolveTargetDir,
  type TargetName,
} from "./link";

export interface WorktreeActionResult {
  events: WorktreeEvent[];
  exitCode: number;
}

export interface WorktreeAuditOptions<R = never>
  extends WorktreeBaseOptions<R> {
  targets: readonly TargetName[];
}

export interface WorktreeAuditResult {
  events: WorktreeEvent[];
  exitCode: number;
}

export interface WorktreeBaseOptions<R = never> {
  cwd: string;
  homeDir: string;
  onCanonicalize?: (targetPath: string) => void;
  run: CommandRunner<R>;
}

export interface WorktreeCreateOptions<R = never>
  extends WorktreeBaseOptions<R> {
  branch: string;
}

export interface WorktreeEvent {
  line: string;
  stream: "stderr" | "stdout";
}

export interface WorktreeRemoveOptions<R = never>
  extends WorktreeBaseOptions<R> {
  branch: string;
  mergedHead: string;
}

interface AttemptFailure {
  error: PlatformError.PlatformError;
  ok: false;
}

type AttemptResult<A> = AttemptFailure | { ok: true; value: A };

interface AuditState {
  events: WorktreeEvent[];
  failStream: "stderr" | "stdout";
  failures: number;
}

type GitAttempt =
  | { exitCode: number; ok: true; stderr: string; stdout: string }
  | { message: string; ok: false };

interface ResolvedRoot {
  canonicalPath: string;
  ignoreCheckEnabled: boolean;
  relativePath: string;
}

interface StatusSummary {
  reports: string[];
  tracked: number;
  unrelated: number;
}

interface WorktreePorcelainEntry {
  branch: null | string;
  detached: boolean;
  head: null | string;
  locked: boolean;
  lockReason: null | string;
  path: string;
  prunable: boolean;
  prunableReason: null | string;
}

const worktreeReportPattern = /^docs\/reports\/[^/]+\.report\.json$/;
const shellSafePattern = /^[A-Za-z0-9_./:@%+=,-]+$/;

const escapeSingleQuotes = (value: string): string =>
  value.replaceAll("'", "'\\''");

const shellQuote = (value: string): string =>
  shellSafePattern.test(value) ? value : `'${escapeSingleQuotes(value)}'`;

const shellSingleQuote = (value: string): string =>
  `'${escapeSingleQuotes(value)}'`;

const attempt = <A, R = never>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<AttemptResult<A>, never, R> =>
  effect.pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
  );

const emit = (
  state: AuditState,
  line: string,
  stream: "stderr" | "stdout" = "stdout",
): void => {
  state.events.push({ line, stream });
};

const info = (state: AuditState, line: string): void => {
  emit(state, `info ${line}`);
};

const fail = (
  state: AuditState,
  line: string,
  remediation?: string,
  stream: "stderr" | "stdout" = state.failStream,
): void => {
  state.failures += 1;
  emit(state, `fail ${line}`, stream);
  if (remediation !== undefined) {
    emit(state, `remediation: ${remediation}`, stream);
  }
};

const action = (state: AuditState, line: string): void => {
  emit(state, `action ${line}`, "stdout");
};

const mutationState = (): AuditState => ({
  events: [],
  failStream: "stderr",
  failures: 0,
});

const failUnreadable = (
  state: AuditState,
  line: string,
  targetPath: string,
): void => {
  fail(
    state,
    line,
    `check permissions on ${shellQuote(targetPath)}`,
    "stderr",
  );
};

const pruneRemediation = (
  main: string,
  worktreePath: string,
  locked: boolean,
): string =>
  locked
    ? `git -C ${shellQuote(main)} worktree unlock ${shellQuote(worktreePath)} && git -C ${shellQuote(main)} worktree prune`
    : `git -C ${shellQuote(main)} worktree prune`;

const errorMessage = (error: PlatformError.PlatformError): string =>
  error.message;

const firstNonEmptyLine = (text: string): null | string => {
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
};

const gitFailureMessage = (result: { exitCode: number; stderr: string }): string =>
  firstNonEmptyLine(result.stderr) ?? `exit ${result.exitCode}`;

const joinLogicalArgs = (args: readonly string[]): string => args.join(" ");

const runGit = <R>(
  options: WorktreeBaseOptions<R>,
  cwd: string,
  args: readonly string[],
): Effect.Effect<GitAttempt, never, R> =>
  attempt(options.run("git", ["-C", cwd, ...args])).pipe(
    Effect.map((result) =>
      result.ok
        ? {
            exitCode: result.value.exitCode,
            ok: true as const,
            stderr: result.value.stderr,
            stdout: result.value.stdout,
          }
        : { message: errorMessage(result.error), ok: false as const },
    ),
  );

const reportGitFailure = (
  state: AuditState,
  args: readonly string[],
  result: GitAttempt,
): void => {
  const message = result.ok ? gitFailureMessage(result) : result.message;
  fail(
    state,
    `git ${joinLogicalArgs(args)}: ${message}`,
    "verify git is installed and the checkout is readable",
    "stderr",
  );
};

const normalizeRelative = (value: string, path: Path.Path): string =>
  value.split(path.sep).join("/");

const isReportArtifact = (relativePath: string, path: Path.Path): boolean =>
  worktreeReportPattern.test(normalizeRelative(relativePath, path));

const parseStatus = (stdout: string, path: Path.Path): StatusSummary => {
  let tracked = 0;
  let unrelated = 0;
  const reports: string[] = [];
  let skipOldPath = false;
  for (const rawRecord of stdout.split("\0")) {
    if (rawRecord.length === 0) continue;
    if (skipOldPath) {
      skipOldPath = false;
      continue;
    }
    if (rawRecord.startsWith("?? ")) {
      const relativePath = rawRecord.slice(3);
      if (isReportArtifact(relativePath, path)) {
        reports.push(normalizeRelative(relativePath, path));
      } else {
        unrelated += 1;
      }
      continue;
    }
    tracked += 1;
    const statusCode = rawRecord.slice(0, 2);
    if (statusCode.startsWith("R") || statusCode.startsWith("C")) {
      skipOldPath = true;
    }
  }
  reports.sort();
  return { reports, tracked, unrelated };
};

const isInside = (child: string, parent: string, path: Path.Path): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative.length > 0 &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

const containsOrEqual = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => child === parent || isInside(child, parent, path);

const parsePorcelain = (stdout: string): WorktreePorcelainEntry[] => {
  const entries: WorktreePorcelainEntry[] = [];
  let current: null | WorktreePorcelainEntry = null;
  const flush = (): void => {
    if (current !== null) entries.push(current);
    current = null;
  };
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine;
    if (line.length === 0) {
      flush();
      continue;
    }
    if (line.startsWith("worktree ")) {
      flush();
      current = {
        branch: null,
        detached: false,
        head: null,
        locked: false,
        lockReason: null,
        path: line.slice("worktree ".length),
        prunable: false,
        prunableReason: null,
      };
    } else if (current === null) {
      continue;
    } else if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
    } else if (line.startsWith("branch ")) {
      const ref = line.slice("branch ".length);
      current.branch = ref.startsWith("refs/heads/")
        ? ref.slice("refs/heads/".length)
        : ref;
    } else if (line === "detached") {
      current.detached = true;
      current.branch = null;
    } else if (line === "locked") {
      current.locked = true;
    } else if (line.startsWith("locked ")) {
      current.locked = true;
      current.lockReason = line.slice("locked ".length);
    } else if (line === "prunable") {
      current.prunable = true;
    } else if (line.startsWith("prunable ")) {
      current.prunable = true;
      current.prunableReason = line.slice("prunable ".length);
    }
  }
  flush();
  return entries;
};

const readAgentsOverride = (
  raw: string,
): { failure: null | string; value: null | string } => {
  const values: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("Worktree root:")) continue;
    let value = line.slice("Worktree root:".length).trim();
    if (
      value.length >= 2 &&
      value.startsWith("`") &&
      value.endsWith("`")
    ) {
      value = value.slice(1, -1).trim();
    }
    values.push(value);
  }
  if (values.length === 0) return { failure: null, value: null };
  if (values.length > 1) {
    return { failure: "duplicate Worktree root line", value: null };
  }
  const value = values[0] ?? "";
  if (value.length === 0) {
    return { failure: "empty Worktree root value", value: null };
  }
  return { failure: null, value };
};

const resolveRoot = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
): Effect.Effect<
  ResolvedRoot,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const defaultRoot = path.join(main, ".worktrees");
    const agentsPath = path.join(main, "AGENTS.md");
    const invalidRemediation = `set one 'Worktree root: <repo-relative-path>' line in ${shellQuote(agentsPath)}`;
    const escapedRoot = (
      canonicalPath: string,
    ): Effect.Effect<ResolvedRoot, never, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        fail(
          state,
          "worktree-root: Worktree root escapes repository",
          invalidRemediation,
        );
        return {
          canonicalPath,
          ignoreCheckEnabled: false,
          relativePath: normalizeRelative(path.relative(main, canonicalPath), path),
        };
      });
    const issueRoot = (resolved: ResolvedPath): ResolvedRoot => {
      if (resolved.issue === "loop") {
        fail(
          state,
          `worktree-root: ${resolved.path} symlink loop`,
          "replace the symlink loop with a real directory path",
          "stderr",
        );
      } else {
        failUnreadable(
          state,
          `worktree-root: ${resolved.path} unreadable`,
          resolved.path,
        );
      }
      return {
        canonicalPath: resolved.path,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, resolved.path), path),
      };
    };
    const defaultFallback = (): Effect.Effect<
      ResolvedRoot,
      never,
      FileSystem.FileSystem | Path.Path
    > =>
      Effect.gen(function* () {
        const resolved = yield* canonicalizePath(
          defaultRoot,
          true,
          options.onCanonicalize,
        );
        if (resolved.issue !== null) return issueRoot(resolved);
        return {
          canonicalPath: resolved.path,
          ignoreCheckEnabled: false,
          relativePath: ".worktrees",
        };
      });
    const agents = yield* attempt(fs.readFileString(agentsPath));
    if (!agents.ok && agents.error.reason._tag !== "NotFound") {
      failUnreadable(state, `worktree-root: ${agentsPath} unreadable`, agentsPath);
      return yield* defaultFallback();
    }
    const override = agents.ok
      ? readAgentsOverride(agents.value)
      : { failure: null, value: null };
    if (override.failure !== null) {
      fail(state, `worktree-root: ${override.failure}`, invalidRemediation);
      return yield* defaultFallback();
    }
    let lexicalRoot = defaultRoot;
    if (override.value !== null) {
      if (path.isAbsolute(override.value)) {
        fail(
          state,
          "worktree-root: absolute Worktree root path",
          invalidRemediation,
        );
        return yield* defaultFallback();
      }
      const resolvedCandidate = yield* resolvePathWithSymlinks(
        main,
        override.value,
        false,
      );
      if (resolvedCandidate.issue !== null) {
        return issueRoot(resolvedCandidate);
      }
      const candidate = resolvedCandidate.path;
      if (!isInside(candidate, main, path)) {
        return yield* escapedRoot(candidate);
      }
      lexicalRoot = candidate;
    }

    const rootStat = yield* attempt(fs.lstat(lexicalRoot));
    if (!rootStat.ok) {
      if (rootStat.error.reason._tag === "NotFound") {
        const resolved = yield* canonicalizePath(
          lexicalRoot,
          true,
          options.onCanonicalize,
        );
        if (resolved.issue !== null) return issueRoot(resolved);
        const canonicalPath = resolved.path;
        if (!isInside(canonicalPath, main, path)) {
          return yield* escapedRoot(canonicalPath);
        }
        const relativePath = normalizeRelative(
          path.relative(main, canonicalPath),
          path,
        );
        return { canonicalPath, ignoreCheckEnabled: true, relativePath };
      }
      failUnreadable(
        state,
        `worktree-root: ${lexicalRoot} unreadable`,
        lexicalRoot,
      );
      return {
        canonicalPath: lexicalRoot,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, lexicalRoot), path),
      };
    }
    if (rootStat.value.type !== "Directory") {
      fail(
        state,
        `worktree-root: ${lexicalRoot} is not a directory`,
        `replace ${shellQuote(lexicalRoot)} with a directory or update the AGENTS.md Worktree root value`,
      );
      return {
        canonicalPath: lexicalRoot,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, lexicalRoot), path),
      };
    }
    const canonicalRoot = yield* attempt(fs.realPath(lexicalRoot));
    const canonicalPath = canonicalRoot.ok ? canonicalRoot.value : lexicalRoot;
    if (!isInside(canonicalPath, main, path)) {
      return yield* escapedRoot(canonicalPath);
    }
    const relativePath = normalizeRelative(
      path.relative(main, canonicalPath),
      path,
    );
    return { canonicalPath, ignoreCheckEnabled: true, relativePath };
  });

const inspectWorktrees = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  root: ResolvedRoot,
  defaultBranch: null | string,
  resolved: readonly {
    canonicalPath: string;
    entry: WorktreePorcelainEntry;
    resolutionIssue: "loop" | "unreadable" | null;
  }[],
): Effect.Effect<
  void,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    for (const { canonicalPath, entry, resolutionIssue } of resolved) {
      const lockedSuffix = entry.locked ? " (locked)" : "";
      if (resolutionIssue !== null) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (!isInside(canonicalPath, root.canonicalPath, path)) {
        fail(
          state,
          `worktree ${canonicalPath}: outside ${root.canonicalPath}`,
          `inspect with git -C ${shellQuote(main)} worktree list; move the worktree under ${shellQuote(root.canonicalPath)} after preserving its work`,
        );
        continue;
      }
      const stat = yield* attempt(fs.lstat(canonicalPath));
      if (!stat.ok) {
        if (stat.error.reason._tag === "NotFound") {
          const suffix = entry.locked ? " (locked)" : "";
          fail(
            state,
            `worktree ${canonicalPath}: missing${suffix}`,
            pruneRemediation(main, canonicalPath, entry.locked),
          );
          continue;
        }
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (entry.prunable) {
        fail(
          state,
          `worktree ${canonicalPath}: prunable${lockedSuffix}`,
          pruneRemediation(main, canonicalPath, entry.locked),
        );
        continue;
      }
      if (stat.value.type !== "Directory") {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      const statusResult = yield* runGit(options, canonicalPath, [
        "--no-optional-locks",
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
      ]);
      if (!statusResult.ok || statusResult.exitCode !== 0) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      const status = parseStatus(statusResult.stdout, path);
      const dirty = status.tracked > 0 || status.unrelated > 0;
      let merged = false;
      if (defaultBranch !== null && entry.head !== null) {
        const refs = [
          `refs/heads/${defaultBranch}`,
          `refs/remotes/origin/${defaultBranch}`,
        ];
        for (const ref of refs) {
          const ancestorArgs = [
            "merge-base",
            "--is-ancestor",
            entry.head,
            ref,
          ];
          const ancestor = yield* runGit(options, main, ancestorArgs);
          if (!ancestor.ok || ancestor.exitCode > 1) {
            reportGitFailure(state, ancestorArgs, ancestor);
            break;
          }
          if (ancestor.exitCode === 0) {
            merged = true;
            break;
          }
        }
      }
      const branchLabel = entry.detached
        ? "detached"
        : (entry.branch ?? "detached");
      const states = [
        `${dirty ? "dirty" : "clean"}`,
        ...(entry.locked ? ["locked"] : []),
        ...(merged ? ["merged"] : []),
      ].join(" ");
      info(
        state,
        `worktree ${canonicalPath} branch ${branchLabel} ${states}`,
      );
      if (entry.locked && entry.lockReason !== null && entry.lockReason.length > 0) {
        info(state, `worktree-lock ${canonicalPath} ${entry.lockReason}`);
      }
    }
  });

const inspectLinks = <R>(
  state: AuditState,
  options: WorktreeAuditOptions<R>,
  main: string,
  root: ResolvedRoot,
  linkedWorktreePaths: readonly string[],
): Effect.Effect<
  void,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const skillsPath = path.join(main, "skills");
    const shippedResult = yield* attempt(getShippedSkills(main));
    if (!shippedResult.ok) {
      failUnreadable(
        state,
        `link-target shipped-skills ${skillsPath}: unreadable`,
        skillsPath,
      );
      return;
    }
    const shippedIds = new Set(shippedResult.value.map((record) => record.id));
    const sortedTargets = [...new Set(options.targets)].sort((left, right) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    for (const target of sortedTargets) {
      const targetDir = yield* resolveTargetDir(target, {
        homeDir: options.homeDir,
        project: false,
        projectRoot: options.cwd,
      });
      const targetStat = yield* attempt(fs.lstat(targetDir));
      if (!targetStat.ok) {
        const resolvedDir = yield* canonicalizePath(
          targetDir,
          false,
          options.onCanonicalize,
        );
        const canonicalDir = resolvedDir.path;
        if (resolvedDir.issue !== null) {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        } else if (targetStat.error.reason._tag === "NotFound") {
          info(state, `link-target ${target} ${canonicalDir} absent`);
        } else {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        }
        continue;
      }
      const realDir = yield* attempt(fs.realPath(targetDir));
      if (!realDir.ok) {
        const resolvedDir = yield* canonicalizePath(
          targetDir,
          false,
          options.onCanonicalize,
        );
        const canonicalDir = resolvedDir.path;
        if (resolvedDir.issue !== null) {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        } else if (realDir.error.reason._tag === "NotFound") {
          info(state, `link-target ${target} ${canonicalDir} absent`);
        } else {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        }
        continue;
      }
      const canonicalDir = realDir.value;
      const dirInfo = yield* attempt(fs.stat(canonicalDir));
      if (!dirInfo.ok || dirInfo.value.type !== "Directory") {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      const directory = yield* attempt(fs.readDirectoryEntries(canonicalDir));
      if (!directory.ok) {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      const entries = [...directory.value]
        .filter((entry) => shippedIds.has(entry.name))
        .sort((left, right) =>
          left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
        );
      const linkFailures: {
        entry: string;
        linkPath: string;
        owningPath: string;
        targetPath: string;
      }[] = [];
      let targetUnreadable = false;
      for (const entry of entries) {
        const linkPath = path.join(canonicalDir, entry.name);
        const stat = yield* attempt(fs.lstat(linkPath));
        if (!stat.ok) {
          if (stat.error.reason._tag === "NotFound") continue;
          targetUnreadable = true;
          break;
        }
        if (stat.value.type !== "SymbolicLink") continue;
        const linkValue = yield* attempt(fs.readLink(linkPath));
        if (!linkValue.ok) {
          targetUnreadable = true;
          break;
        }
        const resolvedTarget = yield* resolvePathWithSymlinks(
          canonicalDir,
          linkValue.value,
          true,
        );
        if (resolvedTarget.issue !== null) {
          targetUnreadable = true;
          break;
        }
        const targetPath = resolvedTarget.path;
        const owningWorktree = linkedWorktreePaths.find((worktreePath) =>
          containsOrEqual(targetPath, worktreePath, path),
        );
        if (owningWorktree !== undefined) {
          linkFailures.push({
            entry: entry.name,
            linkPath,
            owningPath: owningWorktree,
            targetPath,
          });
          continue;
        }
        if (containsOrEqual(targetPath, root.canonicalPath, path)) {
          const relative = path.relative(root.canonicalPath, targetPath);
          const firstSegment = relative.split(path.sep)[0] ?? "";
          const owningPath =
            targetPath === root.canonicalPath || firstSegment.length === 0
              ? root.canonicalPath
              : path.join(root.canonicalPath, firstSegment);
          linkFailures.push({
            entry: entry.name,
            linkPath,
            owningPath,
            targetPath,
          });
        }
      }
      if (targetUnreadable) {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      if (linkFailures.length === 0) {
        info(state, `link-target ${target} ${canonicalDir} ok`);
        continue;
      }
      info(
        state,
        `link-target ${target} ${canonicalDir} ${linkFailures.length} worktree link(s)`,
      );
      for (const failure of linkFailures) {
        fail(
          state,
          `link ${target} ${failure.linkPath}: points into worktree ${failure.owningPath} (target ${failure.targetPath})`,
          `cd ${shellQuote(main)} && pnpm dev link --force --target ${shellQuote(target)}`,
        );
      }
    }
  });

export const auditWorktrees = <R = never>(
  options: WorktreeAuditOptions<R>,
): Effect.Effect<
  WorktreeAuditResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const state: AuditState = {
      events: [],
      failStream: "stdout",
      failures: 0,
    };

    const initialCheck = yield* runGit(options, options.cwd, [
      "rev-parse",
      "--is-inside-work-tree",
    ]);
    if (
      !initialCheck.ok ||
      initialCheck.exitCode !== 0 ||
      initialCheck.stdout.trim() !== "true"
    ) {
      fail(
        state,
        "repository: not inside a git worktree",
        "run pnpm dev worktree --check from a git checkout",
        "stderr",
      );
      return { events: state.events, exitCode: 1 };
    }

    const listArgs = ["worktree", "list", "--porcelain"];
    const listResult = yield* runGit(options, options.cwd, listArgs);
    if (!listResult.ok || listResult.exitCode !== 0) {
      reportGitFailure(state, listArgs, listResult);
      return { events: state.events, exitCode: 1 };
    }
    const entries = parsePorcelain(listResult.stdout);
    const mainEntry = entries[0];
    if (mainEntry === undefined) {
      fail(
        state,
        "git worktree list --porcelain: no worktrees listed",
        "verify git is installed and the checkout is readable",
        "stderr",
      );
      return { events: state.events, exitCode: 1 };
    }
    const mainReal = yield* attempt(fs.realPath(path.resolve(mainEntry.path)));
    const main = mainReal.ok ? mainReal.value : path.resolve(mainEntry.path);
    info(state, `repository ${main}`);

    let defaultBranch: null | string = null;
    const defaultRef = yield* runGit(options, main, [
      "symbolic-ref",
      "--short",
      "refs/remotes/origin/HEAD",
    ]);
    if (defaultRef.ok && defaultRef.exitCode === 0) {
      const refValue = defaultRef.stdout.trim();
      if (refValue.startsWith("origin/") && refValue.length > "origin/".length) {
        defaultBranch = refValue.slice("origin/".length);
        info(state, `default-branch ${defaultBranch}`);
      }
    }
    if (defaultBranch === null) {
      fail(
        state,
        "default-branch: unknown",
        `git -C ${shellQuote(main)} remote set-head origin -a`,
      );
    }

    const branchResult = yield* runGit(options, main, [
      "branch",
      "--show-current",
    ]);
    if (!branchResult.ok || branchResult.exitCode !== 0) {
      reportGitFailure(state, ["branch", "--show-current"], branchResult);
    } else {
      const currentBranch = branchResult.stdout.trim();
      if (defaultBranch === null) {
        info(
          state,
          `main-checkout branch ${currentBranch.length > 0 ? currentBranch : "detached"}`,
        );
      } else if (currentBranch.length === 0) {
        fail(
          state,
          "main-checkout: detached",
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      } else if (currentBranch !== defaultBranch) {
        fail(
          state,
          `main-checkout: branch ${currentBranch}, expected ${defaultBranch}`,
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      } else {
        info(state, `main-checkout branch ${currentBranch}`);
      }
    }

    const root = yield* resolveRoot(state, options, main);
    if (root.ignoreCheckEnabled) {
      const ignoreArgs = [
        "check-ignore",
        "-q",
        "--",
        `${root.relativePath}/`,
      ];
      const ignoreResult = yield* runGit(options, main, ignoreArgs);
      if (!ignoreResult.ok) {
        reportGitFailure(state, ignoreArgs, ignoreResult);
      } else if (ignoreResult.exitCode === 0) {
        info(
          state,
          `worktree-root ${root.canonicalPath} ignored`,
        );
      } else if (ignoreResult.exitCode === 1) {
        fail(
          state,
          `worktree-root: ${root.relativePath}/ is not ignored`,
          `append ${shellSingleQuote(`/${root.relativePath}/`)} to ${shellQuote(path.join(main, ".gitignore"))}`,
        );
      } else {
        reportGitFailure(state, ignoreArgs, ignoreResult);
      }
    }

    const statusArgs = [
      "--no-optional-locks",
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
    ];
    const mainStatus = yield* runGit(options, main, statusArgs);
    if (!mainStatus.ok || mainStatus.exitCode !== 0) {
      reportGitFailure(state, statusArgs, mainStatus);
    } else {
      const status = parseStatus(mainStatus.stdout, path);
      for (const report of status.reports) {
        info(state, `report-artifact ${report}`);
      }
      if (status.tracked === 0 && status.unrelated === 0) {
        info(state, "main-checkout clean");
      } else {
        fail(
          state,
          `main-checkout: ${status.tracked} tracked change(s), ${status.unrelated} unrelated untracked file(s)`,
          `review with git -C ${shellQuote(main)} status --short; move or commit changes before rerunning`,
        );
      }
    }

    const resolvedLinked: {
      canonicalPath: string;
      entry: WorktreePorcelainEntry;
      resolutionIssue: "loop" | "unreadable" | null;
    }[] = [];
    for (const entry of entries.slice(1)) {
      const resolved = yield* canonicalizePath(
        entry.path,
        true,
        options.onCanonicalize,
      );
      resolvedLinked.push({
        canonicalPath: resolved.path,
        entry,
        resolutionIssue: resolved.issue,
      });
    }
    resolvedLinked.sort((left, right) =>
      left.canonicalPath < right.canonicalPath
        ? -1
        : left.canonicalPath > right.canonicalPath
          ? 1
          : 0,
    );
    yield* inspectWorktrees(
      state,
      options,
      main,
      root,
      defaultBranch,
      resolvedLinked,
    );
    yield* inspectLinks(
      state,
      options,
      main,
      root,
      resolvedLinked.map((item) => item.canonicalPath),
    );

    return {
      events: state.events,
      exitCode: state.failures > 0 ? 1 : 0,
    };
  });

interface LinkedWorktree {
  canonicalPath: string;
  entry: WorktreePorcelainEntry;
  resolutionIssue: "loop" | "unreadable" | null;
}

interface PackageSetup {
  codegen: boolean;
  manager: "npm" | "pnpm" | "yarn" | null;
  typecheck: boolean;
  yarnImmutable: boolean;
}

interface RemovableWorktree {
  canonicalPath: string;
  entry: WorktreePorcelainEntry;
  reports: string[];
}

const statusGitArgs = [
  "--no-optional-locks",
  "status",
  "--porcelain=v1",
  "-z",
  "--untracked-files=all",
];

const branchIsValid = (value: string, path: Path.Path): string =>
  normalizeRelative(path.normalize(value), path)
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");

const resolveMainCheckout = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
): Effect.Effect<null | string, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const initialCheck = yield* runGit(options, options.cwd, [
      "rev-parse",
      "--is-inside-work-tree",
    ]);
    if (
      !initialCheck.ok ||
      initialCheck.exitCode !== 0 ||
      initialCheck.stdout.trim() !== "true"
    ) {
      fail(
        state,
        "repository: not inside a git worktree",
        "run pnpm dev worktree from a git checkout",
      );
      return null;
    }
    const listArgs = ["worktree", "list", "--porcelain"];
    const listResult = yield* runGit(options, options.cwd, listArgs);
    if (!listResult.ok || listResult.exitCode !== 0) {
      reportGitFailure(state, listArgs, listResult);
      return null;
    }
    const entries = parsePorcelain(listResult.stdout);
    const mainEntry = entries[0];
    if (mainEntry === undefined) {
      fail(
        state,
        "git worktree list --porcelain: no worktrees listed",
        "verify git is installed and the checkout is readable",
      );
      return null;
    }
    const mainReal = yield* attempt(fs.realPath(path.resolve(mainEntry.path)));
    return mainReal.ok ? mainReal.value : path.resolve(mainEntry.path);
  });

const resolveDefaultBranch = <R>(
  options: WorktreeBaseOptions<R>,
  main: string,
): Effect.Effect<null | string, never, R> =>
  Effect.gen(function* () {
    const defaultRef = yield* runGit(options, main, [
      "symbolic-ref",
      "--short",
      "refs/remotes/origin/HEAD",
    ]);
    if (defaultRef.ok && defaultRef.exitCode === 0) {
      const refValue = defaultRef.stdout.trim();
      if (
        refValue.startsWith("origin/") &&
        refValue.length > "origin/".length
      ) {
        return refValue.slice("origin/".length);
      }
    }
    return null;
  });

const refExists = <R>(
  options: WorktreeBaseOptions<R>,
  main: string,
  ref: string,
): Effect.Effect<boolean, never, R> =>
  Effect.gen(function* () {
    const result = yield* runGit(options, main, [
      "show-ref",
      "--verify",
      "--quiet",
      ref,
    ]);
    return result.ok && result.exitCode === 0;
  });

const reportExitMessage = (result: GitAttempt): string =>
  result.ok ? gitFailureMessage(result) : result.message;

const switchMainToDefault = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  defaultBranch: string,
  currentBranch: string,
): Effect.Effect<boolean, never, R> =>
  Effect.gen(function* () {
    const localExists = yield* refExists(
      options,
      main,
      `refs/heads/${defaultBranch}`,
    );
    const remoteExists = yield* refExists(
      options,
      main,
      `refs/remotes/origin/${defaultBranch}`,
    );
    let args: string[];
    let setTracking = false;
    if (localExists) {
      args = ["switch", "--", defaultBranch];
    } else if (remoteExists) {
      const remoteUrl = yield* runGit(options, main, [
        "config",
        "--get",
        "remote.origin.url",
      ]);
      const hasRemote =
        remoteUrl.ok &&
        remoteUrl.exitCode === 0 &&
        remoteUrl.stdout.trim().length > 0;
      if (hasRemote) {
        args = [
          "switch",
          "-c",
          defaultBranch,
          "--track",
          `origin/${defaultBranch}`,
        ];
      } else {
        args = [
          "switch",
          "-c",
          defaultBranch,
          `refs/remotes/origin/${defaultBranch}`,
        ];
        setTracking = true;
      }
    } else {
      args = ["switch", "--", defaultBranch];
    }
    action(state, `switch-main ${defaultBranch}`);
    const result = yield* runGit(options, main, args);
    if (result.ok && result.exitCode === 0 && setTracking) {
      yield* runGit(options, main, [
        "config",
        `branch.${defaultBranch}.remote`,
        "origin",
      ]);
      yield* runGit(options, main, [
        "config",
        `branch.${defaultBranch}.merge`,
        `refs/heads/${defaultBranch}`,
      ]);
    }
    if (!result.ok || result.exitCode !== 0) {
      reportGitFailure(state, args, result);
      if (currentBranch.length === 0) {
        fail(
          state,
          "main-checkout: detached",
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      } else {
        fail(
          state,
          `main-checkout: branch ${currentBranch}, expected ${defaultBranch}`,
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      }
      return false;
    }
    return true;
  });

const mainCheckoutGuard = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  defaultBranch: string,
  createMode: boolean,
): Effect.Effect<boolean, never, Path.Path | R> =>
  Effect.gen(function* () {
    const statusResult = yield* runGit(options, main, statusGitArgs);
    if (!statusResult.ok || statusResult.exitCode !== 0) {
      reportGitFailure(state, statusGitArgs, statusResult);
      return false;
    }
    const path = yield* Path.Path;
    const status = parseStatus(statusResult.stdout, path);
    if (status.tracked > 0 || status.unrelated > 0) {
      fail(
        state,
        `main-checkout: ${status.tracked} tracked change(s), ${status.unrelated} unrelated untracked file(s)`,
        `review with git -C ${shellQuote(main)} status --short; move or commit changes before rerunning`,
      );
      return false;
    }
    const branchResult = yield* runGit(options, main, [
      "branch",
      "--show-current",
    ]);
    if (!branchResult.ok || branchResult.exitCode !== 0) {
      reportGitFailure(state, ["branch", "--show-current"], branchResult);
      return false;
    }
    const currentBranch = branchResult.stdout.trim();
    if (currentBranch === defaultBranch) return true;
    if (!createMode) {
      const localExists = yield* refExists(
        options,
        main,
        `refs/heads/${defaultBranch}`,
      );
      const remoteExists = yield* refExists(
        options,
        main,
        `refs/remotes/origin/${defaultBranch}`,
      );
      if (!localExists && !remoteExists) return false;
    }
    return yield* switchMainToDefault(
      state,
      options,
      main,
      defaultBranch,
      currentBranch,
    );
  });

const fetchDefaultBranch = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  defaultBranch: string,
): Effect.Effect<boolean, never, R> =>
  Effect.gen(function* () {
    action(state, `fetch-default origin/${defaultBranch}`);
    const result = yield* runGit(options, main, [
      "fetch",
      "origin",
      defaultBranch,
    ]);
    if (!result.ok || result.exitCode !== 0) {
      fail(
        state,
        `fetch-default: ${reportExitMessage(result)}`,
        `git -C ${shellQuote(main)} fetch origin ${shellQuote(defaultBranch)}`,
      );
      return false;
    }
    return true;
  });

export const parseWorktreeIncludes = (
  raw: string,
  mainCheckout: string,
): Effect.Effect<
  | { includes: readonly string[]; ok: true; }
  | { ok: false; reason: string; value: string },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const includes: string[] = [];
    const seen = new Set<string>();
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith("Worktree include:")) continue;
      let value = line.slice("Worktree include:".length).trim();
      if (
        value.length >= 2 &&
        value.startsWith("`") &&
        value.endsWith("`")
      ) {
        value = value.slice(1, -1).trim();
      }
      if (value.length === 0) {
        return { ok: false as const, reason: "empty path", value: "<empty>" };
      }
      if (path.isAbsolute(value)) {
        return { ok: false as const, reason: "absolute path", value };
      }
      const normalized = branchIsValid(value, path);
      if (seen.has(normalized)) {
        return { ok: false as const, reason: "duplicate path", value };
      }
      const resolved = yield* resolvePathWithSymlinks(
        mainCheckout,
        value,
        true,
      );
      if (resolved.issue === "loop") {
        return { ok: false as const, reason: "symlink loop", value };
      }
      if (resolved.issue === "unreadable") {
        return { ok: false as const, reason: "unreadable path", value };
      }
      if (!isInside(resolved.path, mainCheckout, path)) {
        return { ok: false as const, reason: "escapes repository", value };
      }
      seen.add(normalized);
      includes.push(normalized);
    }
    return { includes, ok: true as const };
  });

const validateBranchSyntax = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  root: ResolvedRoot,
  branch: string,
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const rootRemediation = `provide a short-lived branch name under ${shellQuote(root.canonicalPath)}`;
    if (branch.trim().length === 0) {
      fail(state, "branch: branch is required", rootRemediation);
      return false;
    }
    if (branch.startsWith("-")) {
      fail(
        state,
        `branch: ${branch} is invalid`,
        "use a branch name accepted by git check-ref-format",
      );
      return false;
    }
    const check = yield* attempt(
      options.run("git", ["check-ref-format", "--branch", branch]),
    );
    if (!check.ok || check.value.exitCode !== 0) {
      fail(
        state,
        `branch: ${branch} is invalid`,
        "use a branch name accepted by git check-ref-format",
      );
      return false;
    }
    const targetPath = path.join(root.canonicalPath, branch);
    const resolved = yield* canonicalizePath(
      targetPath,
      true,
      options.onCanonicalize,
    );
    if (!isInside(resolved.path, root.canonicalPath, path)) {
      fail(
        state,
        `branch: ${branch} escapes worktree root`,
        rootRemediation,
      );
      return false;
    }
    return true;
  });

const verifyBranchAndPathAvailable = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  root: ResolvedRoot,
  branch: string,
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const existsResult = yield* runGit(options, main, [
      "show-ref",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ]);
    if (!existsResult.ok || existsResult.exitCode > 1) {
      reportGitFailure(
        state,
        ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`],
        existsResult,
      );
      return false;
    }
    if (existsResult.exitCode === 0) {
      fail(
        state,
        `branch: ${branch} already exists`,
        "choose a different branch name",
      );
      return false;
    }
    const targetPath = path.join(root.canonicalPath, branch);
    const stat = yield* attempt(fs.lstat(targetPath));
    if (stat.ok) {
      fail(
        state,
        `worktree-path: ${targetPath} already exists`,
        `remove or rename ${shellQuote(targetPath)} before creating the worktree`,
      );
      return false;
    }
    if (stat.error.reason._tag !== "NotFound") {
      fail(
        state,
        `worktree-path: ${targetPath} already exists`,
        `remove or rename ${shellQuote(targetPath)} before creating the worktree`,
      );
      return false;
    }
    return true;
  });

const copyWorktreeIncludes = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  worktree: string,
  relativePaths: readonly string[],
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const includeRemediation = (agentsPath: string): string =>
      `fix Worktree include lines in ${shellQuote(agentsPath)}`;
    const agentsPath = path.join(main, "AGENTS.md");

    const copyPath = (
      source: string,
      destination: string,
      declared: string,
      visited: Set<string>,
    ): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        const info = yield* attempt(fs.lstat(source));
        if (!info.ok) {
          fail(
            state,
            `include: ${declared} ${info.error.message}`,
            includeRemediation(agentsPath),
          );
          return false;
        }
        if (info.value.type === "SymbolicLink") {
          const relativeSource = normalizeRelative(
            path.relative(main, source),
            path,
          );
          const resolved = yield* resolvePathWithSymlinks(
            main,
            relativeSource,
            true,
          );
          if (resolved.issue === "loop") {
            fail(
              state,
              `include: ${declared} symlink loop`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          if (resolved.issue === "unreadable") {
            fail(
              state,
              `include: ${declared} unreadable`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          if (!isInside(resolved.path, main, path)) {
            fail(
              state,
              `include: ${declared} escapes repository`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          if (visited.has(resolved.path)) {
            fail(
              state,
              `include: ${declared} symlink loop`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const nextVisited = new Set(visited);
          nextVisited.add(resolved.path);
          return yield* copyPath(
            resolved.path,
            destination,
            declared,
            nextVisited,
          );
        }
        if (info.value.type === "Directory") {
          const made = yield* attempt(
            fs.makeDirectory(destination, { recursive: true }),
          );
          if (!made.ok) {
            fail(
              state,
              `include: ${declared} ${made.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const entries = yield* attempt(fs.readDirectoryEntries(source));
          if (!entries.ok) {
            fail(
              state,
              `include: ${declared} ${entries.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const sorted = [...entries.value].sort((left, right) =>
            left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
          );
          for (const entry of sorted) {
            const ok = yield* copyPath(
              path.join(source, entry.name),
              path.join(destination, entry.name),
              declared,
              visited,
            );
            if (!ok) return false;
          }
          const chmod = yield* attempt(fs.chmod(destination, info.value.mode));
          if (!chmod.ok) {
            fail(
              state,
              `include: ${declared} ${chmod.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          return true;
        }
        if (info.value.type === "File") {
          const bytes = yield* attempt(fs.readFile(source));
          if (!bytes.ok) {
            fail(
              state,
              `include: ${declared} ${bytes.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const parentMade = yield* attempt(
            fs.makeDirectory(path.dirname(destination), { recursive: true }),
          );
          if (!parentMade.ok) {
            fail(
              state,
              `include: ${declared} ${parentMade.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const written = yield* attempt(fs.writeFile(destination, bytes.value));
          if (!written.ok) {
            fail(
              state,
              `include: ${declared} ${written.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          const chmod = yield* attempt(fs.chmod(destination, info.value.mode));
          if (!chmod.ok) {
            fail(
              state,
              `include: ${declared} ${chmod.error.message}`,
              includeRemediation(agentsPath),
            );
            return false;
          }
          return true;
        }
        fail(
          state,
          `include: ${declared} unsupported file type`,
          includeRemediation(agentsPath),
        );
        return false;
      });

    for (const relativePath of relativePaths) {
      const source = path.join(main, relativePath);
      const destination = path.join(worktree, relativePath);
      const stat = yield* attempt(fs.lstat(source));
      if (!stat.ok) {
        if (stat.error.reason._tag === "NotFound") {
          info(state, `include ${relativePath} missing`);
          continue;
        }
        fail(
          state,
          `include: ${relativePath} ${stat.error.message}`,
          includeRemediation(agentsPath),
        );
        return false;
      }
      const check = yield* runGit(options, main, [
        "check-ignore",
        "-q",
        "--",
        relativePath,
      ]);
      if (!check.ok || check.exitCode > 1) {
        fail(
          state,
          `include: ${relativePath} check-ignore failed`,
          "verify git is installed and the checkout is readable",
        );
        return false;
      }
      if (check.exitCode === 1) {
        info(state, `include ${relativePath} skipped`);
        continue;
      }
      action(state, `copy-include ${relativePath}`);
      const ok = yield* copyPath(
        source,
        destination,
        relativePath,
        new Set([source]),
      );
      if (!ok) return false;
    }
    return true;
  });

const PackageJsonSchema = Schema.Struct({
  packageManager: Schema.optionalKey(Schema.String),
  scripts: Schema.optionalKey(Schema.Unknown),
});

const isRecordOfStrings = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const packageManagerPattern =
  /^(pnpm|npm|yarn)@(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const semverRemainderPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const defaultPackageSetup = (): PackageSetup => ({
  codegen: false,
  manager: null,
  typecheck: false,
  yarnImmutable: false,
});

const failPackageSetup = (state: AuditState, reason: string): void => {
  fail(
    state,
    `package-setup: ${reason}`,
    "fix package.json packageManager, scripts, or lockfile in the worktree",
  );
};

const readPackageSetup = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  worktree: string,
): Effect.Effect<
  { ok: false } | { ok: true; setup: PackageSetup },
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const packagePath = path.join(worktree, "package.json");
    const stat = yield* attempt(fs.lstat(packagePath));
    if (!stat.ok) {
      if (stat.error.reason._tag === "NotFound") {
        info(state, "setup skipped no-package-json");
        return { ok: true as const, setup: defaultPackageSetup() };
      }
      failPackageSetup(state, stat.error.message);
      return { ok: false as const };
    }
    const raw = yield* attempt(fs.readFileString(packagePath));
    if (!raw.ok) {
      failPackageSetup(state, "invalid package.json");
      return { ok: false as const };
    }
    const parsed = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(PackageJsonSchema),
    )(raw.value).pipe(
      Effect.map((value) => ({ ok: true as const, value })),
      Effect.catch(() => Effect.succeed({ ok: false as const })),
    );
    if (!parsed.ok) {
      failPackageSetup(state, "invalid package.json");
      return { ok: false as const };
    }
    let codegen = false;
    let typecheck = false;
    const scriptsValue = parsed.value.scripts;
    if (scriptsValue !== undefined) {
      if (!isRecordOfStrings(scriptsValue)) {
        failPackageSetup(state, "invalid scripts");
        return { ok: false as const };
      }
      const entries = Object.entries(scriptsValue);
      if (entries.some(([, value]) => typeof value !== "string")) {
        failPackageSetup(state, "invalid scripts");
        return { ok: false as const };
      }
      const codegenValue = scriptsValue.codegen;
      const typecheckValue = scriptsValue.typecheck;
      codegen = typeof codegenValue === "string" && codegenValue.length > 0;
      typecheck =
        typeof typecheckValue === "string" && typecheckValue.length > 0;
    }

    const lockfiles: { file: string; manager: "npm" | "pnpm" | "yarn" }[] = [];
    for (const lockfile of [
      { file: "package-lock.json", manager: "npm" as const },
      { file: "pnpm-lock.yaml", manager: "pnpm" as const },
      { file: "yarn.lock", manager: "yarn" as const },
    ]) {
      const lockStat = yield* attempt(fs.lstat(path.join(worktree, lockfile.file)));
      if (lockStat.ok) lockfiles.push(lockfile);
    }
    if (lockfiles.length > 1) {
      failPackageSetup(state, "multiple lockfiles");
      return { ok: false as const };
    }
    const lockfile = lockfiles[0] ?? null;

    const packageManagerValue = parsed.value.packageManager;
    let packageManagerName: "npm" | "pnpm" | "yarn" | null = null;
    let yarnImmutable = false;
    if (packageManagerValue !== undefined) {
      const match = /^(pnpm|npm|yarn)@/.exec(packageManagerValue);
      if (!packageManagerPattern.test(packageManagerValue)) {
        const at = packageManagerValue.indexOf("@");
        if (at > 0) {
          const name = packageManagerValue.slice(0, at);
          const remainder = packageManagerValue.slice(at + 1);
          if (
            !["npm", "pnpm", "yarn"].includes(name) &&
            semverRemainderPattern.test(remainder)
          ) {
            failPackageSetup(
              state,
              `unsupported packageManager ${packageManagerValue}`,
            );
            return { ok: false as const };
          }
        }
        failPackageSetup(
          state,
          `invalid packageManager ${packageManagerValue}`,
        );
        return { ok: false as const };
      }
      const name = match?.[1];
      if (name !== "pnpm" && name !== "npm" && name !== "yarn") {
        failPackageSetup(
          state,
          `invalid packageManager ${packageManagerValue}`,
        );
        return { ok: false as const };
      }
      packageManagerName = name;
      if (name === "yarn") {
        const majorMatch = /^yarn@(\d+)\./.exec(packageManagerValue);
        const major = majorMatch?.[1];
        yarnImmutable = major !== undefined && Number(major) >= 2;
      }
    }

    if (lockfile !== null && packageManagerName !== null) {
      if (lockfile.manager !== packageManagerName) {
        failPackageSetup(
          state,
          `packageManager ${packageManagerName} conflicts with lockfile ${lockfile.file}`,
        );
        return { ok: false as const };
      }
    }
    const manager = lockfile?.manager ?? packageManagerName;
    if (manager === null) {
      failPackageSetup(state, "no packageManager or lockfile");
      return { ok: false as const };
    }
    return {
      ok: true as const,
      setup: { codegen, manager, typecheck, yarnImmutable },
    };
  });

const runWorktreeSetup = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  worktree: string,
  branch: string,
  setup: PackageSetup,
): Effect.Effect<boolean, never, R> =>
  Effect.gen(function* () {
    if (setup.manager === null) return true;
    const manager = setup.manager;
    const remediation = `inspect ${shellQuote(worktree)}, fix `;
    const failureRemediation = (step: string): string =>
      `${remediation}${step} and rerun setup inside the worktree, or manually remove the unready worktree and branch ${shellQuote(branch)} before rerunning pnpm dev worktree --create ${shellQuote(branch)}`;
    const steps: { argv: string[]; enabled: boolean; step: string }[] = [
      {
        argv:
          manager === "pnpm"
            ? ["install", "--frozen-lockfile"]
            : manager === "npm"
              ? ["ci"]
              : [
                  "install",
                  setup.yarnImmutable ? "--immutable" : "--frozen-lockfile",
                ],
        enabled: true,
        step: "install",
      },
      { argv: ["run", "codegen"], enabled: setup.codegen, step: "codegen" },
      {
        argv: ["run", "typecheck"],
        enabled: setup.typecheck,
        step: "typecheck",
      },
    ];
    for (const item of steps) {
      if (!item.enabled) {
        info(state, `setup skipped ${item.step}`);
        continue;
      }
      action(state, `setup ${item.step} ${manager}`);
      const command = [manager, ...item.argv].join(" ");
      const result = yield* attempt(
        options.run(manager, item.argv, { cwd: worktree }),
      );
      if (!result.ok) {
        fail(
          state,
          `setup ${item.step}: ${command}: ${result.error.message}`,
          failureRemediation(item.step),
        );
        return false;
      }
      if (result.value.exitCode !== 0) {
        fail(
          state,
          `setup ${item.step}: ${command} exited ${result.value.exitCode}`,
          failureRemediation(item.step),
        );
        return false;
      }
    }
    return true;
  });

const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

const preflightReportCollisions = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  worktree: string,
  reports: readonly string[],
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const mainReports = path.join(main, "docs/reports");
    let ok = true;
    for (const relativePath of reports) {
      const destination = path.join(main, relativePath);
      const destinationStat = yield* attempt(fs.lstat(destination));
      if (!destinationStat.ok) {
        if (destinationStat.error.reason._tag === "NotFound") continue;
        fail(
          state,
          `move-report: ${relativePath} ${destinationStat.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        ok = false;
        continue;
      }
      if (destinationStat.value.type !== "File") {
        fail(
          state,
          `report-collision: ${relativePath}`,
          `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`,
        );
        ok = false;
        continue;
      }
      const source = path.join(worktree, relativePath);
      const sourceBytes = yield* attempt(fs.readFile(source));
      if (!sourceBytes.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${sourceBytes.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        ok = false;
        continue;
      }
      const destinationBytes = yield* attempt(fs.readFile(destination));
      if (!destinationBytes.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${destinationBytes.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        ok = false;
        continue;
      }
      if (!bytesEqual(sourceBytes.value, destinationBytes.value)) {
        fail(
          state,
          `report-collision: ${relativePath}`,
          `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`,
        );
        ok = false;
      }
    }
    return ok;
  });

const moveWorktreeReports = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
  worktree: string,
  reports: readonly string[],
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const mainReports = path.join(main, "docs/reports");
    const worktreeReports = path.join(worktree, "docs/reports");
    const sorted = [...reports].sort((left, right) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    for (const relativePath of sorted) {
      const source = path.join(worktree, relativePath);
      const destination = path.join(main, relativePath);
      const destinationStat = yield* attempt(fs.lstat(destination));
      if (destinationStat.ok) {
        const sourceBytes = yield* attempt(fs.readFile(source));
        const destinationBytes = yield* attempt(fs.readFile(destination));
        if (!sourceBytes.ok) {
          fail(
            state,
            `move-report: ${relativePath} ${sourceBytes.error.message}`,
            `check permissions on ${shellQuote(mainReports)}`,
          );
          return false;
        }
        if (!destinationBytes.ok) {
          fail(
            state,
            `move-report: ${relativePath} ${destinationBytes.error.message}`,
            `check permissions on ${shellQuote(mainReports)}`,
          );
          return false;
        }
        if (
          destinationStat.value.type !== "File" ||
          !bytesEqual(sourceBytes.value, destinationBytes.value)
        ) {
          fail(
            state,
            `move-report: ${relativePath} destination differs`,
            `check permissions on ${shellQuote(mainReports)}`,
          );
          return false;
        }
        info(state, `report ${relativePath} already present`);
        const removed = yield* attempt(fs.remove(source));
        if (!removed.ok) {
          fail(
            state,
            `move-report: ${relativePath} ${removed.error.message}`,
            `check permissions on ${shellQuote(worktreeReports)}`,
          );
          return false;
        }
        continue;
      }
      if (destinationStat.error.reason._tag !== "NotFound") {
        fail(
          state,
          `move-report: ${relativePath} ${destinationStat.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      action(state, `move-report ${relativePath}`);
      const sourceBytes = yield* attempt(fs.readFile(source));
      if (!sourceBytes.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${sourceBytes.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      const made = yield* attempt(
        fs.makeDirectory(path.dirname(destination), { recursive: true }),
      );
      if (!made.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${made.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      const written = yield* attempt(
        fs.writeFile(destination, sourceBytes.value),
      );
      if (!written.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${written.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      const verified = yield* attempt(fs.readFile(destination));
      if (!verified.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${verified.error.message}`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      if (!bytesEqual(sourceBytes.value, verified.value)) {
        fail(
          state,
          `move-report: ${relativePath} verification failed`,
          `check permissions on ${shellQuote(mainReports)}`,
        );
        return false;
      }
      const removed = yield* attempt(fs.remove(source));
      if (!removed.ok) {
        fail(
          state,
          `move-report: ${relativePath} ${removed.error.message}`,
          `check permissions on ${shellQuote(worktreeReports)}`,
        );
        return false;
      }
    }
    return true;
  });

const readLinkedWorktrees = <R>(
  state: AuditState,
  options: WorktreeBaseOptions<R>,
  main: string,
): Effect.Effect<LinkedWorktree[] | null, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const listArgs = ["worktree", "list", "--porcelain"];
    const listResult = yield* runGit(options, main, listArgs);
    if (!listResult.ok || listResult.exitCode !== 0) {
      reportGitFailure(state, listArgs, listResult);
      return null;
    }
    const entries = parsePorcelain(listResult.stdout);
    const linked: LinkedWorktree[] = [];
    for (const entry of entries.slice(1)) {
      const resolved = yield* canonicalizePath(
        entry.path,
        true,
        options.onCanonicalize,
      );
      linked.push({
        canonicalPath: resolved.path,
        entry,
        resolutionIssue: resolved.issue,
      });
    }
    linked.sort((left, right) =>
      left.canonicalPath < right.canonicalPath
        ? -1
        : left.canonicalPath > right.canonicalPath
          ? 1
          : 0,
    );
    return linked;
  });

const emitRelinkPlan = (
  state: AuditState,
  plan: RelinkWorktreeLinksPlan,
  entryRemediation: string,
): void => {
  for (const absent of plan.absentTargets) {
    info(state, `link-target ${absent.target} ${absent.dir} absent`);
  }
  for (const error of plan.errors) {
    if (error.kind === "shipped-skills") {
      fail(
        state,
        `link-target shipped-skills ${error.skillsPath}: unreadable`,
        `check permissions on ${shellQuote(error.skillsPath)}`,
      );
    } else if (error.kind === "target") {
      fail(
        state,
        `link-target ${error.target} ${error.targetDir}: unreadable`,
        `check permissions on ${shellQuote(error.targetDir)}`,
      );
    } else {
      fail(
        state,
        `relink ${error.target} ${error.entry}: ${error.message}`,
        entryRemediation,
      );
    }
  }
};

export const createWorktree = <R = never>(
  options: WorktreeCreateOptions<R>,
): Effect.Effect<
  WorktreeActionResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const state = mutationState();
    const branch = options.branch;

    const main = yield* resolveMainCheckout(state, options);
    if (main === null) {
      return { events: state.events, exitCode: 1 };
    }
    const root = yield* resolveRoot(state, options, main);
    if (state.failures > 0) {
      return { events: state.events, exitCode: 1 };
    }
    if (!(yield* validateBranchSyntax(state, options, root, branch))) {
      return { events: state.events, exitCode: 1 };
    }
    const defaultBranch = yield* resolveDefaultBranch(options, main);
    if (defaultBranch === null) {
      fail(
        state,
        "default-branch: unknown",
        `git -C ${shellQuote(main)} remote set-head origin -a`,
      );
      return { events: state.events, exitCode: 1 };
    }

    const agentsPath = path.join(main, "AGENTS.md");
    const agentsRead = yield* attempt(fs.readFileString(agentsPath));
    let agentsRaw = "";
    if (agentsRead.ok) {
      agentsRaw = agentsRead.value;
    } else if (agentsRead.error.reason._tag !== "NotFound") {
      failUnreadable(state, `worktree-root: ${agentsPath} unreadable`, agentsPath);
      return { events: state.events, exitCode: 1 };
    }
    const includeResult = yield* parseWorktreeIncludes(agentsRaw, main);
    if (!includeResult.ok) {
      fail(
        state,
        `include: ${includeResult.value} ${includeResult.reason}`,
        `fix Worktree include lines in ${shellQuote(agentsPath)}`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const includes = includeResult.includes;

    info(state, `repository ${main}`);
    info(state, `default-branch ${defaultBranch}`);

    if (!(yield* fetchDefaultBranch(state, options, main, defaultBranch))) {
      return { events: state.events, exitCode: 1 };
    }
    if (
      !(yield* mainCheckoutGuard(state, options, main, defaultBranch, true))
    ) {
      return { events: state.events, exitCode: 1 };
    }
    if (root.ignoreCheckEnabled) {
      const ignoreArgs = [
        "check-ignore",
        "-q",
        "--",
        `${root.relativePath}/`,
      ];
      const ignoreResult = yield* runGit(options, main, ignoreArgs);
      if (!ignoreResult.ok || ignoreResult.exitCode > 1) {
        reportGitFailure(state, ignoreArgs, ignoreResult);
        return { events: state.events, exitCode: 1 };
      }
      if (ignoreResult.exitCode === 1) {
        fail(
          state,
          `worktree-root: ${root.relativePath}/ is not ignored`,
          `append ${shellSingleQuote(`/${root.relativePath}/`)} to ${shellQuote(path.join(main, ".gitignore"))}`,
        );
        return { events: state.events, exitCode: 1 };
      }
    }
    if (
      !(yield* verifyBranchAndPathAvailable(
        state,
        options,
        main,
        root,
        branch,
      ))
    ) {
      return { events: state.events, exitCode: 1 };
    }

    const targetPath = path.join(root.canonicalPath, branch);
    const parents = yield* attempt(
      fs.makeDirectory(path.dirname(targetPath), { recursive: true }),
    );
    if (!parents.ok) {
      fail(
        state,
        `worktree-path: ${targetPath} ${parents.error.message}`,
        `remove or rename ${shellQuote(targetPath)} before creating the worktree`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const addArgs = [
      "worktree",
      "add",
      "-b",
      branch,
      targetPath,
      `refs/remotes/origin/${defaultBranch}`,
    ];
    action(state, `create-worktree ${targetPath}`);
    const addResult = yield* runGit(options, main, addArgs);
    if (!addResult.ok || addResult.exitCode !== 0) {
      reportGitFailure(state, addArgs, addResult);
      return { events: state.events, exitCode: 1 };
    }
    if (
      !(yield* copyWorktreeIncludes(
        state,
        options,
        main,
        targetPath,
        includes,
      ))
    ) {
      return { events: state.events, exitCode: 1 };
    }
    const setupResult = yield* readPackageSetup(state, options, targetPath);
    if (!setupResult.ok) {
      return { events: state.events, exitCode: 1 };
    }
    if (
      !(yield* runWorktreeSetup(
        state,
        options,
        targetPath,
        branch,
        setupResult.setup,
      ))
    ) {
      return { events: state.events, exitCode: 1 };
    }
    info(state, `worktree ${targetPath} ready`);
    return { events: state.events, exitCode: state.failures > 0 ? 1 : 0 };
  });

export const applyWorktreeRepairs = <R = never>(
  options: WorktreeBaseOptions<R>,
): Effect.Effect<
  WorktreeActionResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const state = mutationState();

    const main = yield* resolveMainCheckout(state, options);
    if (main === null) {
      return { events: state.events, exitCode: 1 };
    }
    info(state, `repository ${main}`);
    const defaultBranch = yield* resolveDefaultBranch(options, main);
    let refsUnavailable = false;
    let localDefaultExists = false;
    let remoteDefaultExists = false;
    if (defaultBranch === null) {
      fail(
        state,
        "default-branch: unknown",
        `git -C ${shellQuote(main)} remote set-head origin -a`,
      );
    } else {
      info(state, `default-branch ${defaultBranch}`);
      localDefaultExists = yield* refExists(
        options,
        main,
        `refs/heads/${defaultBranch}`,
      );
      remoteDefaultExists = yield* refExists(
        options,
        main,
        `refs/remotes/origin/${defaultBranch}`,
      );
      if (!localDefaultExists && !remoteDefaultExists) {
        refsUnavailable = true;
        fail(
          state,
          `default-branch: ${defaultBranch} refs unavailable`,
          `git -C ${shellQuote(main)} fetch origin ${shellQuote(defaultBranch)}`,
        );
      }
    }
    const failuresBeforeRoot = state.failures;
    const root = yield* resolveRoot(state, options, main);
    const rootFailed = state.failures > failuresBeforeRoot;

    const statusResult = yield* runGit(options, main, statusGitArgs);
    if (!statusResult.ok || statusResult.exitCode !== 0) {
      reportGitFailure(state, statusGitArgs, statusResult);
    } else {
      const status = parseStatus(statusResult.stdout, path);
      if (status.tracked > 0 || status.unrelated > 0) {
        fail(
          state,
          `main-checkout: ${status.tracked} tracked change(s), ${status.unrelated} unrelated untracked file(s)`,
          `review with git -C ${shellQuote(main)} status --short; move or commit changes before rerunning`,
        );
      } else if (defaultBranch !== null && !refsUnavailable) {
        const branchResult = yield* runGit(options, main, [
          "branch",
          "--show-current",
        ]);
        if (!branchResult.ok || branchResult.exitCode !== 0) {
          reportGitFailure(state, ["branch", "--show-current"], branchResult);
        } else {
          const currentBranch = branchResult.stdout.trim();
          if (currentBranch !== defaultBranch) {
            yield* switchMainToDefault(
              state,
              options,
              main,
              defaultBranch,
              currentBranch,
            );
          }
        }
      }
    }

    if (root.ignoreCheckEnabled) {
      const ignoreArgs = [
        "check-ignore",
        "-q",
        "--",
        `${root.relativePath}/`,
      ];
      const ignoreResult = yield* runGit(options, main, ignoreArgs);
      if (!ignoreResult.ok || ignoreResult.exitCode > 1) {
        reportGitFailure(state, ignoreArgs, ignoreResult);
      } else if (ignoreResult.exitCode === 1) {
        const gitignorePath = path.join(main, ".gitignore");
        const entry = `/${root.relativePath}/`;
        const read = yield* attempt(fs.readFileString(gitignorePath));
        let readable = true;
        let existing = "";
        if (read.ok) {
          existing = read.value;
        } else if (read.error.reason._tag === "NotFound") {
          existing = "";
        } else {
          readable = false;
          fail(
            state,
            `worktree-root: ${gitignorePath} unreadable`,
            `check permissions on ${shellQuote(gitignorePath)}`,
          );
        }
        if (readable) {
          const content =
            existing === ""
              ? `${entry}\n`
              : existing.endsWith("\n")
                ? `${existing}${entry}\n`
                : `${existing}\n${entry}\n`;
          action(state, `append-ignore ${entry}`);
          const written = yield* attempt(
            fs.writeFileString(gitignorePath, content),
          );
          if (!written.ok) {
            fail(
              state,
              `worktree-root: ${gitignorePath} unwritable`,
              `fix permissions on ${shellQuote(gitignorePath)} or append ${entry} to it manually`,
            );
          } else {
            info(state, "tracked-change .gitignore");
          }
        }
      }
    }

    let linked = yield* readLinkedWorktrees(state, options, main);
    if (linked === null) {
      return { events: state.events, exitCode: 1 };
    }
    let needsPrune = false;
    for (const item of linked) {
      if (item.entry.locked || item.resolutionIssue !== null) continue;
      const stat = yield* attempt(fs.lstat(item.canonicalPath));
      if (
        item.entry.prunable ||
        (!stat.ok && stat.error.reason._tag === "NotFound")
      ) {
        needsPrune = true;
      }
    }
    if (needsPrune) {
      action(state, "prune-worktrees");
      const pruneArgs = ["worktree", "prune"];
      const pruneResult = yield* runGit(options, main, pruneArgs);
      if (!pruneResult.ok || pruneResult.exitCode !== 0) {
        reportGitFailure(state, pruneArgs, pruneResult);
      } else {
        linked = yield* readLinkedWorktrees(state, options, main);
        if (linked === null) {
          return { events: state.events, exitCode: 1 };
        }
      }
    }

    const linkPlan = yield* inspectWorktreeLinks({
      homeDir: options.homeDir,
      mainCheckout: main,
      ...(options.onCanonicalize === undefined
        ? {}
        : { onCanonicalize: options.onCanonicalize }),
      worktreePaths: linked.map((item) => item.canonicalPath),
      worktreeRoot: root.canonicalPath,
    });
    emitRelinkPlan(
      state,
      linkPlan,
      "fix the link target and rerun pnpm dev worktree --apply",
    );
    let blockAll = rootFailed;
    const blockedPaths = new Set<string>();
    for (const error of linkPlan.errors) {
      if (error.kind === "shipped-skills" || error.kind === "target") {
        blockAll = true;
      } else if (
        error.worktreePath === null ||
        error.worktreePath === root.canonicalPath
      ) {
        blockAll = true;
      } else {
        blockedPaths.add(error.worktreePath);
      }
    }

    const removable: RemovableWorktree[] = [];
    for (const item of linked) {
      const canonicalPath = item.canonicalPath;
      const entry = item.entry;
      if (item.resolutionIssue !== null) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (!isInside(canonicalPath, root.canonicalPath, path)) {
        fail(
          state,
          `worktree ${canonicalPath}: outside ${root.canonicalPath}`,
          `inspect with git -C ${shellQuote(main)} worktree list; move the worktree under ${shellQuote(root.canonicalPath)} after preserving its work`,
        );
        continue;
      }
      const stat = yield* attempt(fs.lstat(canonicalPath));
      if (!stat.ok) {
        if (stat.error.reason._tag === "NotFound") {
          const suffix = entry.locked ? " (locked)" : "";
          fail(
            state,
            `worktree ${canonicalPath}: missing${suffix}`,
            pruneRemediation(main, canonicalPath, entry.locked),
          );
          continue;
        }
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (entry.prunable) {
        const suffix = entry.locked ? " (locked)" : "";
        fail(
          state,
          `worktree ${canonicalPath}: prunable${suffix}`,
          pruneRemediation(main, canonicalPath, entry.locked),
        );
        continue;
      }
      if (stat.value.type !== "Directory") {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (entry.locked) {
        info(state, `remove-skip ${canonicalPath} locked`);
        continue;
      }
      const worktreeStatusResult = yield* runGit(
        options,
        canonicalPath,
        statusGitArgs,
      );
      if (
        !worktreeStatusResult.ok ||
        worktreeStatusResult.exitCode !== 0
      ) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      const worktreeStatus = parseStatus(worktreeStatusResult.stdout, path);
      if (worktreeStatus.tracked > 0 || worktreeStatus.unrelated > 0) {
        info(state, `remove-skip ${canonicalPath} dirty`);
        continue;
      }
      if (
        entry.detached ||
        entry.branch === null ||
        entry.branch.length === 0
      ) {
        info(state, `remove-skip ${canonicalPath} detached`);
        continue;
      }
      let merged = false;
      if (defaultBranch !== null && entry.head !== null) {
        const refs = [
          `refs/heads/${defaultBranch}`,
          `refs/remotes/origin/${defaultBranch}`,
        ];
        for (const ref of refs) {
          if (!(yield* refExists(options, main, ref))) continue;
          const ancestorArgs = [
            "merge-base",
            "--is-ancestor",
            entry.head,
            ref,
          ];
          const ancestor = yield* runGit(options, main, ancestorArgs);
          if (!ancestor.ok || ancestor.exitCode > 1) {
            reportGitFailure(state, ancestorArgs, ancestor);
            break;
          }
          if (ancestor.exitCode === 0) {
            merged = true;
            break;
          }
        }
      }
      if (!merged) {
        info(state, `remove-skip ${canonicalPath} unmerged`);
        continue;
      }
      const collisionsOk = yield* preflightReportCollisions(
        state,
        options,
        main,
        canonicalPath,
        worktreeStatus.reports,
      );
      if (!collisionsOk) continue;
      if (blockAll || blockedPaths.has(canonicalPath)) continue;
      removable.push({
        canonicalPath,
        entry,
        reports: worktreeStatus.reports,
      });
    }

    const removablePaths = new Set(
      removable.map((item) => item.canonicalPath),
    );
    const reserved = new Map<string, RelinkWorktreeAction[]>();
    const repairs: RelinkWorktreeAction[] = [];
    for (const planned of linkPlan.actions) {
      if (removablePaths.has(planned.worktreePath)) {
        const list = reserved.get(planned.worktreePath) ?? [];
        list.push(planned);
        reserved.set(planned.worktreePath, list);
      } else {
        repairs.push(planned);
      }
    }

    for (const candidate of removable) {
      let relinkFailed = false;
      for (const planned of reserved.get(candidate.canonicalPath) ?? []) {
        action(state, `relink ${planned.target} ${planned.entry}`);
        const applied = yield* applyRelinkAction(planned);
        if (!applied.ok) {
          fail(
            state,
            `relink ${planned.target} ${planned.entry}: ${applied.message ?? "failed"}`,
            "fix the link target and rerun pnpm dev worktree --apply",
          );
          relinkFailed = true;
          break;
        }
      }
      if (relinkFailed) continue;
      const moved = yield* moveWorktreeReports(
        state,
        options,
        main,
        candidate.canonicalPath,
        candidate.reports,
      );
      if (!moved) continue;
      action(state, `remove-worktree ${candidate.canonicalPath}`);
      const removeArgs = ["worktree", "remove", candidate.canonicalPath];
      const removeResult = yield* runGit(options, main, removeArgs);
      if (!removeResult.ok || removeResult.exitCode !== 0) {
        fail(
          state,
          `remove-worktree: ${candidate.canonicalPath} ${reportExitMessage(removeResult)}`,
          "inspect the worktree and rerun pnpm dev worktree --apply",
        );
        continue;
      }
      const branch = candidate.entry.branch ?? "";
      action(state, `delete-branch ${branch}`);
      const deleteArgs = ["branch", "-D", branch];
      const deleteResult = yield* runGit(options, main, deleteArgs);
      if (!deleteResult.ok || deleteResult.exitCode !== 0) {
        fail(
          state,
          `delete-branch: ${branch} ${reportExitMessage(deleteResult)}`,
          `delete or repair branch ${shellQuote(branch)} after confirming merge`,
        );
      }
    }

    for (const planned of repairs) {
      action(state, `relink ${planned.target} ${planned.entry}`);
      const applied = yield* applyRelinkAction(planned);
      if (!applied.ok) {
        fail(
          state,
          `relink ${planned.target} ${planned.entry}: ${applied.message ?? "failed"}`,
          "fix the link target and rerun pnpm dev worktree --apply",
        );
      }
    }

    return { events: state.events, exitCode: state.failures > 0 ? 1 : 0 };
  });

export const removeWorktree = <R = never>(
  options: WorktreeRemoveOptions<R>,
): Effect.Effect<
  WorktreeActionResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const state = mutationState();
    const branch = options.branch;
    const mergedHead = options.mergedHead;
    if (!/^[0-9a-f]{40}$/.test(mergedHead)) {
      fail(
        state,
        "remove-worktree: merged-head must be a full 40-character SHA",
        "pass the reviewed merged commit SHA with --merged-head",
      );
      return { events: state.events, exitCode: 1 };
    }
    if (branch.trim().length === 0) {
      fail(
        state,
        "remove-worktree: branch is required",
        "pass the branch to remove with --remove <branch> --merged-head <sha>",
      );
      return { events: state.events, exitCode: 1 };
    }
    const main = yield* resolveMainCheckout(state, options);
    if (main === null) {
      return { events: state.events, exitCode: 1 };
    }
    info(state, `repository ${main}`);
    const defaultBranch = yield* resolveDefaultBranch(options, main);
    if (defaultBranch === null) {
      fail(
        state,
        "default-branch: unknown",
        `git -C ${shellQuote(main)} remote set-head origin -a`,
      );
    } else {
      info(state, `default-branch ${defaultBranch}`);
    }
    const root = yield* resolveRoot(state, options, main);
    if (state.failures > 0) {
      return { events: state.events, exitCode: 1 };
    }

    const listArgs = ["worktree", "list", "--porcelain"];
    const listResult = yield* runGit(options, main, listArgs);
    if (!listResult.ok || listResult.exitCode !== 0) {
      reportGitFailure(state, listArgs, listResult);
      return { events: state.events, exitCode: 1 };
    }
    const entries = parsePorcelain(listResult.stdout);
    const matched = entries
      .slice(1)
      .find((entry) => entry.branch === branch);
    if (matched === undefined) {
      fail(
        state,
        `remove-worktree: ${branch} not found`,
        `inspect with git -C ${shellQuote(main)} worktree list; run pnpm dev worktree --apply to prune stale metadata`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const resolved = yield* canonicalizePath(
      matched.path,
      true,
      options.onCanonicalize,
    );
    const canonicalPath = resolved.path;
    if (resolved.issue !== null) {
      failUnreadable(
        state,
        `worktree ${canonicalPath}: unreadable`,
        canonicalPath,
      );
      return { events: state.events, exitCode: 1 };
    }
    if (!isInside(canonicalPath, root.canonicalPath, path)) {
      fail(
        state,
        `worktree ${canonicalPath}: outside ${root.canonicalPath}`,
        `inspect with git -C ${shellQuote(main)} worktree list; move the worktree under ${shellQuote(root.canonicalPath)} after preserving its work`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const stat = yield* attempt(fs.lstat(canonicalPath));
    if (!stat.ok) {
      if (stat.error.reason._tag === "NotFound") {
        const suffix = matched.locked ? " (locked)" : "";
        fail(
          state,
          `worktree ${canonicalPath}: missing${suffix}`,
          pruneRemediation(main, canonicalPath, matched.locked),
        );
      } else {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
      }
      return { events: state.events, exitCode: 1 };
    }
    if (matched.prunable) {
      const suffix = matched.locked ? " (locked)" : "";
      fail(
        state,
        `worktree ${canonicalPath}: prunable${suffix}`,
        pruneRemediation(main, canonicalPath, matched.locked),
      );
      return { events: state.events, exitCode: 1 };
    }
    if (stat.value.type !== "Directory") {
      failUnreadable(
        state,
        `worktree ${canonicalPath}: unreadable`,
        canonicalPath,
      );
      return { events: state.events, exitCode: 1 };
    }
    if (matched.locked) {
      fail(
        state,
        `remove-worktree: ${canonicalPath} locked`,
        `git -C ${shellQuote(main)} worktree unlock ${shellQuote(canonicalPath)}`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const actualHead = matched.head ?? "";
    if (actualHead !== mergedHead) {
      fail(
        state,
        `remove-worktree: head ${actualHead} does not match merged-head ${mergedHead}`,
        "verify the reviewed merge head and rerun with the full merged SHA",
      );
      return { events: state.events, exitCode: 1 };
    }
    const targetStatusResult = yield* runGit(
      options,
      canonicalPath,
      statusGitArgs,
    );
    if (!targetStatusResult.ok || targetStatusResult.exitCode !== 0) {
      failUnreadable(
        state,
        `worktree ${canonicalPath}: unreadable`,
        canonicalPath,
      );
      return { events: state.events, exitCode: 1 };
    }
    const targetStatus = parseStatus(targetStatusResult.stdout, path);
    if (targetStatus.tracked > 0) {
      fail(
        state,
        `remove-worktree: ${canonicalPath} tracked changes present`,
        `commit or discard changes in ${shellQuote(canonicalPath)} before cleanup`,
      );
      return { events: state.events, exitCode: 1 };
    }
    if (targetStatus.unrelated > 0) {
      fail(
        state,
        `remove-worktree: ${canonicalPath} unrelated untracked files present`,
        `remove or preserve unrelated files in ${shellQuote(canonicalPath)}`,
      );
      return { events: state.events, exitCode: 1 };
    }

    const removeRelinkRemediation = `fix the link target and rerun pnpm dev worktree --remove ${branch} --merged-head ${mergedHead}`;
    const linkPlan = yield* inspectWorktreeLinks({
      homeDir: options.homeDir,
      mainCheckout: main,
      ...(options.onCanonicalize === undefined
        ? {}
        : { onCanonicalize: options.onCanonicalize }),
      worktreePaths: [canonicalPath],
      worktreeRoot: canonicalPath,
    });
    emitRelinkPlan(state, linkPlan, removeRelinkRemediation);
    const collisionsOk = yield* preflightReportCollisions(
      state,
      options,
      main,
      canonicalPath,
      targetStatus.reports,
    );
    if (linkPlan.errors.length > 0 || !collisionsOk) {
      return { events: state.events, exitCode: 1 };
    }

    for (const planned of linkPlan.actions) {
      action(state, `relink ${planned.target} ${planned.entry}`);
      const applied = yield* applyRelinkAction(planned);
      if (!applied.ok) {
        fail(
          state,
          `relink ${planned.target} ${planned.entry}: ${applied.message ?? "failed"}`,
          removeRelinkRemediation,
        );
        return { events: state.events, exitCode: 1 };
      }
    }
    const moved = yield* moveWorktreeReports(
      state,
      options,
      main,
      canonicalPath,
      targetStatus.reports,
    );
    if (!moved) {
      return { events: state.events, exitCode: 1 };
    }
    action(state, `remove-worktree ${canonicalPath}`);
    const removeArgs = ["worktree", "remove", canonicalPath];
    const removeResult = yield* runGit(options, main, removeArgs);
    if (!removeResult.ok || removeResult.exitCode !== 0) {
      fail(
        state,
        `remove-worktree: ${canonicalPath} ${reportExitMessage(removeResult)}`,
        `inspect the worktree and rerun pnpm dev worktree --remove ${branch} --merged-head ${mergedHead}`,
      );
      return { events: state.events, exitCode: 1 };
    }
    action(state, `delete-branch ${branch}`);
    const deleteArgs = ["branch", "-D", branch];
    const deleteResult = yield* runGit(options, main, deleteArgs);
    if (!deleteResult.ok || deleteResult.exitCode !== 0) {
      fail(
        state,
        `delete-branch: ${branch} ${reportExitMessage(deleteResult)}`,
        `delete or repair branch ${shellQuote(branch)} after confirming merge`,
      );
      return { events: state.events, exitCode: 1 };
    }
    const listAfter = yield* runGit(options, main, listArgs);
    if (!listAfter.ok || listAfter.exitCode !== 0) {
      reportGitFailure(state, listArgs, listAfter);
      return { events: state.events, exitCode: 1 };
    }
    const stale = parsePorcelain(listAfter.stdout)
      .slice(1)
      .some(
        (entry) =>
          path.resolve(entry.path) === canonicalPath ||
          entry.branch === branch,
      );
    if (stale) {
      action(state, "prune-worktrees");
      const pruneArgs = ["worktree", "prune"];
      const pruneResult = yield* runGit(options, main, pruneArgs);
      if (!pruneResult.ok || pruneResult.exitCode !== 0) {
        reportGitFailure(state, pruneArgs, pruneResult);
        return { events: state.events, exitCode: 1 };
      }
    }
    return { events: state.events, exitCode: state.failures > 0 ? 1 : 0 };
  });
