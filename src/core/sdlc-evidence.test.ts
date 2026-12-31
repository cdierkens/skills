import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, PlatformError } from "effect";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  CommandOptions,
  CommandResult,
  CommandRunner,
} from "./tracker/types";

import {
  artifactSha256,
  decodeReport,
  decodeReportText,
  evidenceGitState,
  evidenceOnlyDelta,
  findReportRounds,
  gitChangedPaths,
  gitCommitExists,
  gitCommonDir,
  gitIsAncestor,
  gitRevParseHead,
  gitWorktreeEntries,
  highestRound,
  parseDateIso,
  parseTicketReferenceText,
  reportSha256,
  sha256Hex,
  validateRepoRelativePath,
  validateWorktreePath,
} from "./sdlc-evidence";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

const live = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> => Effect.provide(effect, NodeServices.layer);

const tempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "sdlc-evidence-"));
  tempRoots.push(root);
  return root;
};

const write = (root: string, relative: string, content: string): string => {
  const full = join(root, relative);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content, "utf8");
  return full;
};

interface Call {
  readonly args: readonly string[];
  readonly command: string;
  readonly options?: CommandOptions;
}

const fakeRunner = (
  respond: (args: readonly string[]) => CommandResult,
): { calls: Call[]; run: CommandRunner } => {
  const calls: Call[] = [];
  const run: CommandRunner = (command, args, options) =>
    Effect.sync(() => {
      calls.push({
        args: [...args],
        command,
        ...(options !== undefined ? { options } : {}),
      });
      return respond(args);
    });
  return { calls, run };
};

const ok = (stdout = ""): CommandResult => ({
  exitCode: 0,
  stderr: "",
  stdout,
});

describe("sdlc evidence hashing", () => {
  it("hashes artifacts without status and reports by raw bytes", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const active = "---\ntitle: X\nstatus: active\ndate: 2026-12-30\n---\n\nBody\n";
    const shipped = active.replace("status: active", "status: shipped");
    expect(artifactSha256(active)).toBe(artifactSha256(shipped));
    expect(artifactSha256(active)).toBe(
      artifactSha256(active.replaceAll("\n", "\r\n")),
    );
    expect(artifactSha256(active)).not.toBe(
      artifactSha256(active.replace("Body", "Changed")),
    );
    const report = "{\"a\":1}\n";
    expect(reportSha256(report)).not.toBe(reportSha256(`${report} `));
  });
});

describe("sdlc evidence path validation", () => {
  it.effect("accepts valid repo paths and rejects invalid, missing, and symlinks", () =>
    live(
      Effect.gen(function* () {
        const root = tempRoot();
        write(root, "docs/plans/2026-12-30-x.md", "# Plan\n");
        write(root, "docs/specs/2026-12-30-x-review-1.md", "# Spec\n");
        write(root, "docs/reports/write-plan-2026-12-30-x.report.json", "{}\n");
        for (const [kind, relative] of [
          ["plan", "docs/plans/2026-12-30-x.md"],
          ["spec", "docs/specs/2026-12-30-x-review-1.md"],
          ["report", "docs/reports/write-plan-2026-12-30-x.report.json"],
        ] as const) {
          const result = yield* validateRepoRelativePath({ kind, relative, root });
          expect(result.ok).toBe(true);
        }
        const invalid = [
          ["/abs.md", "path must be repo-relative POSIX"],
          ["docs\\plans\\x.md", "path must be repo-relative POSIX"],
          ["docs//plans/x.md", "path must be repo-relative POSIX"],
          ["docs/./plans/x.md", "path must be repo-relative POSIX"],
          ["docs/../x.md", "path must be repo-relative POSIX"],
          ["docs/other/2026-12-30-x.md", "path pattern mismatch: docs/other/2026-12-30-x.md"],
          ["docs/plans/2026-12-30-x.md", "path pattern mismatch: docs/plans/2026-12-30-x.md"],
        ] as const;
        for (const [relative, expected] of invalid) {
          const result = yield* validateRepoRelativePath({
            kind: "spec",
            relative,
            root,
          });
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.message).toBe(expected);
        }
        const missing = yield* validateRepoRelativePath({
          kind: "plan",
          relative: "docs/plans/2026-12-31-missing.md",
          root,
        });
        expect(missing.ok).toBe(false);
        if (!missing.ok) {
          expect(missing.message).toBe("path is missing");
          expect(missing.remediation).toBe("create or restore docs/plans/2026-12-31-missing.md");
        }
        write(root, "docs/reports/real.report.json", "{}\n");
        symlinkSync(
          join(root, "docs/reports/real.report.json"),
          join(root, "docs/reports/link.report.json"),
        );
        const symlinkFile = yield* validateRepoRelativePath({
          kind: "report",
          relative: "docs/reports/link.report.json",
          root,
        });
        expect(symlinkFile.ok).toBe(false);
        if (!symlinkFile.ok) {
          expect(symlinkFile.message).toBe("path resolves through a symlink");
          expect(symlinkFile.remediation).toBe(
            "replace the symlink with a real file inside docs/reports",
          );
        }
        mkdirSync(join(root, "real-dir"), { recursive: true });
        write(root, "real-dir/file.report.json", "{}\n");
        symlinkSync(join(root, "real-dir"), join(root, "docs/reports/linked-dir"));
        const symlinkDir = yield* validateRepoRelativePath({
          kind: "report",
          relative: "docs/reports/linked-dir/file.report.json",
          root,
        });
        expect(symlinkDir.ok).toBe(false);
        if (!symlinkDir.ok) expect(symlinkDir.message).toBe("path resolves through a symlink");
        mkdirSync(join(root, "docs/reports/locked"), { recursive: true });
        write(root, "docs/reports/locked/file.report.json", "{}\n");
        chmodSync(join(root, "docs/reports/locked"), 0o000);
        const unreadable = yield* validateRepoRelativePath({
          kind: "report",
          relative: "docs/reports/locked/file.report.json",
          root,
        });
        chmodSync(join(root, "docs/reports/locked"), 0o755);
        expect(unreadable.ok).toBe(false);
        if (!unreadable.ok) {
          expect(unreadable.message).toBe(
            "could not read docs/reports/locked/file.report.json",
          );
          expect(unreadable.remediation).toBe(
            "check the file exists and is readable",
          );
        }
        mkdirSync(join(root, "docs/plans/2026-12-31-dir.md"), { recursive: true });
        const directory = yield* validateRepoRelativePath({
          kind: "plan",
          relative: "docs/plans/2026-12-31-dir.md",
          root,
        });
        expect(directory.ok).toBe(false);
        if (!directory.ok) {
          expect(directory.message).toBe("path is missing");
          expect(directory.remediation).toBe("create or restore docs/plans/2026-12-31-dir.md");
        }
      }),
    ),
  );

  it.effect("validates worktree paths under default and custom roots", () =>
    live(
      Effect.gen(function* () {
        const root = tempRoot();
        mkdirSync(join(root, ".worktrees/feat/71"), { recursive: true });
        expect(
          (yield* validateWorktreePath({ relative: ".worktrees/feat/71", root })).ok,
        ).toBe(true);
        writeFileSync(join(root, "file.txt"), "x");
        mkdirSync(join(root, "docs"), { recursive: true });
        const cases: readonly (readonly [string, string])[] = [
          ["/abs", "worktree path must be repo-relative POSIX"],
          ["../escape", "worktree path must be repo-relative POSIX"],
          ["a\\b", "worktree path must be repo-relative POSIX"],
          ["missing", "worktree path is missing"],
          ["file.txt", "worktree path is not a directory"],
          [".worktrees", "worktree path cannot be the worktree root"],
          ["docs", "worktree path must stay under the worktree root .worktrees"],
        ];
        for (const [relative, expected] of cases) {
          const result = yield* validateWorktreePath({ relative, root });
          expect(result.ok).toBe(false);
          if (!result.ok) {
            expect(result.message).toBe(expected);
            expect(result.remediation).toBe(
              "use a directory under .worktrees without symlinks",
            );
          }
        }
        mkdirSync(join(root, "linked-target"), { recursive: true });
        symlinkSync(join(root, "linked-target"), join(root, ".worktrees/link"));
        const linked = yield* validateWorktreePath({
          relative: ".worktrees/link",
          root,
        });
        expect(linked.ok).toBe(false);
        if (!linked.ok) expect(linked.message).toBe("worktree path resolves through a symlink");
        const customRoot = tempRoot();
        write(customRoot, "AGENTS.md", "Worktree root: `worktrees`\n");
        mkdirSync(join(customRoot, "worktrees/feat/71"), { recursive: true });
        mkdirSync(join(customRoot, ".worktrees/feat/71"), { recursive: true });
        expect(
          (yield* validateWorktreePath({ relative: "worktrees/feat/71", root: customRoot })).ok,
        ).toBe(true);
        const outside = yield* validateWorktreePath({
          relative: ".worktrees/feat/71",
          root: customRoot,
        });
        expect(outside.ok).toBe(false);
        if (!outside.ok) {
          expect(outside.message).toBe(
            "worktree path must stay under the worktree root worktrees",
          );
        }
        const invalidConfigs: readonly (readonly [string, string])[] = [
          [
            "Worktree root: one\nWorktree root: two\n",
            "invalid worktree root config: duplicate Worktree root line",
          ],
          [
            "Worktree root:\n",
            "invalid worktree root config: empty Worktree root value",
          ],
          [
            "Worktree root: /tmp\n",
            "invalid worktree root config: absolute path",
          ],
        ];
        for (const [agents, message] of invalidConfigs) {
          const invalidRoot = tempRoot();
          write(invalidRoot, "AGENTS.md", agents);
          mkdirSync(join(invalidRoot, ".worktrees/feat/71"), { recursive: true });
          const invalid = yield* validateWorktreePath({
            relative: ".worktrees/feat/71",
            root: invalidRoot,
          });
          expect(invalid.ok).toBe(false);
          if (!invalid.ok) {
            expect(invalid.message).toBe(message);
            expect(invalid.remediation).toBe(
              "set one 'Worktree root: <repo-relative-path>' line in AGENTS.md",
            );
          }
        }
        const lockedWorktreeRoot = tempRoot();
        mkdirSync(join(lockedWorktreeRoot, ".worktrees/locked/feat/71"), {
          recursive: true,
        });
        chmodSync(join(lockedWorktreeRoot, ".worktrees/locked"), 0o000);
        const lockedWorktree = yield* validateWorktreePath({
          relative: ".worktrees/locked/feat/71",
          root: lockedWorktreeRoot,
        });
        chmodSync(join(lockedWorktreeRoot, ".worktrees/locked"), 0o755);
        expect(lockedWorktree.ok).toBe(false);
        if (!lockedWorktree.ok) {
          expect(lockedWorktree.message).toBe("worktree path is unreadable");
          expect(lockedWorktree.remediation).toBe(
            "use a directory under .worktrees without symlinks",
          );
        }
        const unreadableRoot = tempRoot();
        const unreadableAgents = write(unreadableRoot, "AGENTS.md", "Worktree root: worktrees\n");
        mkdirSync(join(unreadableRoot, "worktrees/feat/71"), { recursive: true });
        chmodSync(unreadableAgents, 0o000);
        const unreadable = yield* validateWorktreePath({
          relative: "worktrees/feat/71",
          root: unreadableRoot,
        });
        chmodSync(unreadableAgents, 0o644);
        expect(unreadable.ok).toBe(false);
        if (!unreadable.ok) {
          expect(unreadable.message).toBe("worktree root config is unreadable");
          expect(unreadable.remediation).toBe(
            "set one 'Worktree root: <repo-relative-path>' line in AGENTS.md",
          );
        }
      }),
    ),
  );
});

describe("git evidence helpers", () => {
  it.effect("runs exact git commands and reports typed failures", () =>
    Effect.gen(function* () {
      const root = "/repo";
      const { calls, run } = fakeRunner((args) => {
        if (args[0] === "ls-files") return ok("docs/reports/a.report.json\n");
        if (args[0] === "diff" && args[1] === "--name-only") {
          return args.includes("--no-renames")
            ? ok("docs/reports/a.report.json\0src/a.ts\0")
            : ok("docs/reports/a.report.json\0");
        }
        if (args[0] === "rev-parse" && args[1] === "HEAD") return ok(`${"a".repeat(40)}\n`);
        if (args[0] === "cat-file") {
          return { exitCode: 128, stderr: "missing", stdout: "" };
        }
        if (args[0] === "merge-base") {
          return ok();
        }
        if (args[0] === "worktree") {
          return ok("worktree /repo\nHEAD aaaaa\nbranch refs/heads/main\n\n");
        }
        return ok();
      });
      const ctx = { root, run };
      const clean = yield* evidenceGitState(ctx, "docs/reports/a.report.json", true);
      expect(clean.ok).toBe(true);
      expect(calls[0]).toEqual({
        args: ["ls-files", "--error-unmatch", "--", "docs/reports/a.report.json"],
        command: "git",
        options: { cwd: root },
      });
      expect(calls[1]?.args).toEqual(["diff", "--quiet", "--", "docs/reports/a.report.json"]);
      expect(calls[2]?.args).toEqual(["diff", "--cached", "--quiet", "--", "docs/reports/a.report.json"]);

      const head = yield* gitRevParseHead(ctx);
      expect(head.ok).toBe(true);
      if (head.ok) expect(head.value).toBe("a".repeat(40));
      const exists = yield* gitCommitExists(ctx, "b".repeat(40));
      expect(exists.ok).toBe(false);
      if (!exists.ok) expect(exists.message).toBe(`missing git history for ${"b".repeat(40)}`);
      const ancestor = yield* gitIsAncestor(ctx, "a".repeat(40), "b".repeat(40));
      expect(ancestor.ok && ancestor.value.ancestor).toBe(true);
      const changed = yield* gitChangedPaths(ctx, "a".repeat(40), "b".repeat(40));
      expect(changed.ok).toBe(true);
      if (changed.ok) {
        expect(changed.value).toEqual(["docs/reports/a.report.json", "src/a.ts"]);
      }
      expect(calls.find((call) => call.args[1] === "--name-only")?.args).toEqual([
        "diff",
        "--name-only",
        "-z",
        "--no-renames",
        "a".repeat(40),
        "b".repeat(40),
      ]);
      const entries = yield* gitWorktreeEntries(ctx);
      expect(entries.ok).toBe(true);
      if (entries.ok) expect(entries.value[0]?.path).toBe("/repo");

      const move = yield* evidenceOnlyDelta(ctx, "a".repeat(40), "b".repeat(40));
      expect(move.ok).toBe(false);
      if (!move.ok) {
        expect(move.message).toBe(
          "changes outside docs/reports: docs/reports/a.report.json, src/a.ts",
        );
        expect(move.remediation).toBe(
          "rebase on the recorded head and rerun the affected stage or use an evidence-only report commit",
        );
      }
    }),
  );

  it.effect("reports evidence state failures and deltas", () =>
    Effect.gen(function* () {
      const root = "/repo";
      const untracked = fakeRunner((args) =>
        args[0] === "ls-files" ? { exitCode: 1, stderr: "", stdout: "" } : ok(),
      );
      const pre = yield* evidenceGitState(
        { root, run: untracked.run },
        "docs/reports/a.report.json",
        true,
      );
      expect(pre.ok).toBe(false);
      if (!pre.ok) {
        expect(pre.message).toBe("evidence docs/reports/a.report.json is not tracked");
        expect(pre.remediation).toBe(
          "commit or restore docs/reports/a.report.json before recording or checking",
        );
      }
      const post = yield* evidenceGitState(
        { root, run: untracked.run },
        "docs/reports/a.report.json",
        false,
      );
      expect(post.ok).toBe(true);
      const dirty = fakeRunner((args) => {
        if (args[0] === "ls-files") return ok();
        if (args[0] === "diff" && args[1] === "--quiet") {
          return { exitCode: 1, stderr: "", stdout: "" };
        }
        return ok();
      });
      const modified = yield* evidenceGitState(
        { root, run: dirty.run },
        "docs/reports/a.report.json",
        true,
      );
      expect(modified.ok).toBe(false);
      if (!modified.ok) {
        expect(modified.message).toBe(
          "evidence docs/reports/a.report.json has uncommitted changes",
        );
      }
      const postDirty = yield* evidenceGitState(
        { root, run: dirty.run },
        "docs/reports/a.report.json",
        false,
      );
      expect(postDirty.ok).toBe(false);
      if (!postDirty.ok) {
        expect(postDirty.message).toBe(
          "evidence docs/reports/a.report.json has uncommitted changes",
        );
      }
      const staged = fakeRunner((args) => {
        if (args[0] === "ls-files") return ok();
        if (args[0] === "diff" && args[2] === "--quiet") {
          return { exitCode: 1, stderr: "", stdout: "" };
        }
        return ok();
      });
      const stagedResult = yield* evidenceGitState(
        { root, run: staged.run },
        "docs/reports/a.report.json",
        true,
      );
      expect(stagedResult.ok).toBe(false);
      if (!stagedResult.ok) {
        expect(stagedResult.message).toBe(
          "evidence docs/reports/a.report.json has staged changes",
        );
      }
      const equal = yield* evidenceOnlyDelta(
        { root, run: untracked.run },
        "c".repeat(40),
        "c".repeat(40),
      );
      expect(equal.ok).toBe(true);
      const reportOnly = fakeRunner((args) => {
        if (args[0] === "merge-base") return ok();
        if (args[0] === "diff") return ok("docs/reports/a.report.json\n");
        return ok();
      });
      const reportDelta = yield* evidenceOnlyDelta(
        { root, run: reportOnly.run },
        "c".repeat(40),
        "d".repeat(40),
      );
      expect(reportDelta.ok).toBe(true);
      const nonAncestor = fakeRunner((args) =>
        args[0] === "merge-base"
          ? { exitCode: 1, stderr: "", stdout: "" }
          : ok(),
      );
      const nonAncestorResult = yield* evidenceOnlyDelta(
        { root, run: nonAncestor.run },
        "c".repeat(40),
        "d".repeat(40),
      );
      expect(nonAncestorResult.ok).toBe(false);
      if (!nonAncestorResult.ok) {
        expect(nonAncestorResult.message).toBe(
          `commit ${"d".repeat(40)} is not a descendant of ${"c".repeat(40)}`,
        );
      }
      const invalidHead = fakeRunner(() => ok("short\n"));
      const badHead = yield* gitRevParseHead({ root, run: invalidHead.run });
      expect(badHead.ok).toBe(false);
      if (!badHead.ok) expect(badHead.message).toBe("missing git history for HEAD");
      const catSuccess = fakeRunner(() => ok());
      const commitOk = yield* gitCommitExists(
        { root, run: catSuccess.run },
        "b".repeat(40),
      );
      expect(commitOk.ok).toBe(true);
      expect(catSuccess.calls[0]?.args).toEqual([
        "cat-file",
        "-e",
        `${"b".repeat(40)}^{commit}`,
      ]);
      const ancestorFalse = fakeRunner(() => ({
        exitCode: 1,
        stderr: "",
        stdout: "",
      }));
      const falseResult = yield* gitIsAncestor(
        { root, run: ancestorFalse.run },
        "c".repeat(40),
        "d".repeat(40),
      );
      expect(falseResult).toEqual({ ok: true, value: { ancestor: false } });
      const ancestorError = fakeRunner(() => ({
        exitCode: 128,
        stderr: "bad",
        stdout: "",
      }));
      const errorResult = yield* gitIsAncestor(
        { root, run: ancestorError.run },
        "c".repeat(40),
        "d".repeat(40),
      );
      expect(errorResult.ok).toBe(false);
      const worktreeError = fakeRunner(() => ({
        exitCode: 1,
        stderr: "bad",
        stdout: "",
      }));
      expect((yield* gitWorktreeEntries({ root, run: worktreeError.run })).ok).toBe(false);
      const changedError = fakeRunner(() => ({
        exitCode: 128,
        stderr: "bad",
        stdout: "",
      }));
      expect(
        (yield* gitChangedPaths({ root, run: changedError.run }, "c".repeat(40), "d".repeat(40))).ok,
      ).toBe(false);
      const spawnFailure: CommandRunner = () =>
        Effect.fail(
          PlatformError.systemError({
            _tag: "Unknown",
            description: "spawn git ENOENT",
            method: "spawn",
            module: "ChildProcess",
          }),
        );
      const spawnAncestor = yield* gitIsAncestor(
        { root, run: spawnFailure },
        "c".repeat(40),
        "d".repeat(40),
      );
      expect(spawnAncestor.ok).toBe(false);
      if (!spawnAncestor.ok) {
        expect(spawnAncestor.message).toContain("git command failed:");
      }
      for (const badPath of ["src/a.ts", "docs/plans/a.md", " docs/reports/evil.ts"]) {
        const single = fakeRunner((args) => {
          if (args[0] === "merge-base") return ok();
          if (args[0] === "diff") return ok(`${badPath}\0`);
          return ok();
        });
        const singleDelta = yield* evidenceOnlyDelta(
          { root, run: single.run },
          "c".repeat(40),
          "d".repeat(40),
        );
        expect(singleDelta.ok).toBe(false);
        if (!singleDelta.ok) {
          expect(singleDelta.message).toBe(`changes outside docs/reports: ${badPath}`);
        }
      }
    }),
  );
});

describe("git common dir and report decode helpers", () => {
  it.effect("returns typed common-dir successes and failures", () =>
    Effect.gen(function* () {
      const root = "/repo";
      const commonRun = fakeRunner(() => ok("/repo/.git\n"));
      const success = yield* gitCommonDir({ root, run: commonRun.run });
      expect(success).toEqual({ ok: true, value: "/repo/.git" });
      expect(commonRun.calls[0]?.args).toEqual(["rev-parse", "--git-common-dir"]);
      const failed = fakeRunner(() => ({
        exitCode: 128,
        stderr: "not a repo",
        stdout: "",
      }));
      const failedResult = yield* gitCommonDir({ root, run: failed.run });
      expect(failedResult.ok).toBe(false);
      if (!failedResult.ok) {
        expect(failedResult.message).toBe("cannot resolve git common dir");
        expect(failedResult.remediation).toBe(
          "run git rev-parse --git-common-dir to inspect the repository",
        );
      }
      const empty = fakeRunner(() => ok(""));
      const emptyResult = yield* gitCommonDir({ root, run: empty.run });
      expect(emptyResult.ok).toBe(false);
      if (!emptyResult.ok) expect(emptyResult.message).toBe("git common dir is empty");
      const platformFail: CommandRunner = () =>
        Effect.fail(
          PlatformError.systemError({
            _tag: "Unknown",
            description: "spawn git ENOENT",
            method: "spawn",
            module: "ChildProcess",
          }),
        );
      const platformResult = yield* gitCommonDir({ root, run: platformFail });
      expect(platformResult.ok).toBe(false);
      if (!platformResult.ok) {
        expect(platformResult.message).toContain("git command failed:");
        expect(platformResult.remediation).toBe("check git is installed and retry");
      }
    }),
  );

  it.effect("reports decode read and invalid report errors", () =>
    live(
      Effect.gen(function* () {
        const root = tempRoot();
        write(root, "docs/reports/bad.report.json", "{ not json\n");
        const missing = yield* decodeReport({
          relative: "docs/reports/missing.report.json",
          root,
        });
        expect(missing.ok).toBe(false);
        if (!missing.ok) {
          expect(missing.message).toBe(
            "could not read docs/reports/missing.report.json",
          );
          expect(missing.remediation).toBe("check the file exists and is readable");
        }
        const invalid = yield* decodeReportText(
          "{ not json",
          "docs/reports/bad.report.json",
        );
        expect(invalid.ok).toBe(false);
        if (!invalid.ok) {
          expect(invalid.message).toContain(
            "invalid report docs/reports/bad.report.json:",
          );
        }
      }),
    ),
  );
});

describe("date, rounds, and ticket references", () => {
  it.effect("parses dates strictly and finds report rounds", () =>
    live(
      Effect.gen(function* () {
        for (const value of [
          "2026-12-31",
          "2026-12-31T00:00:00",
          "2027-02-30T00:00:00Z",
          "2026-04-31T00:00:00Z",
        ]) {
          const result = parseDateIso(value);
          expect(result.ok).toBe(false);
          if (!result.ok) {
            expect(result.message).toBe(`invalid ISO-8601 timestamp: ${value}`);
            expect(result.remediation).toBe(
              "use an ISO-8601 timestamp with timezone and valid calendar date",
            );
          }
        }
        expect(parseDateIso("2024-02-29T12:00:00Z").ok).toBe(true);
        expect(parseDateIso("2026-12-31T00:00:00Z").ok).toBe(true);
        const root = tempRoot();
        write(root, "docs/reports/challenge-artifact-plan-x-round-1.report.json", "{}");
        write(root, "docs/reports/challenge-artifact-plan-x-round-10.report.json", "{}");
        write(root, "docs/reports/challenge-artifact-plan-x-round-2.report.json", "{}");
        write(root, "docs/reports/other.report.json", "{}");
        const rounds = yield* findReportRounds({
          prefix: "challenge-artifact-plan-x-",
          root,
        });
        expect(rounds).toEqual([1, 2, 10]);
        expect(highestRound(rounds)).toBe(10);
        expect(highestRound([])).toBe(0);
      }),
    ),
  );

  it("parses ticket references and rejects wrong scopes", () => {
    expect(parseTicketReferenceText("#71").ok).toBe(true);
    expect(parseTicketReferenceText("#71")).toEqual({ ok: true, value: [71] });
    expect(parseTicketReferenceText("``#99``")).toEqual({ ok: true, value: [] });
    expect(
      parseTicketReferenceText("https://github.com/owner/repo/issues/71abc", {
        currentRepo: "owner/repo",
      }),
    ).toEqual({ ok: true, value: [] });
    const dedup = parseTicketReferenceText("#71 #71");
    expect(dedup).toEqual({ ok: true, value: [71] });
    const multi = parseTicketReferenceText("#71 #12");
    expect(multi).toEqual({ ok: true, value: [12, 71] });
    const current = parseTicketReferenceText(
      "https://github.com/owner/repo/issues/71",
      { currentRepo: "owner/repo" },
    );
    expect(current).toEqual({ ok: true, value: [71] });
    const other = parseTicketReferenceText(
      "https://github.com/other/repo/issues/71",
      { currentRepo: "owner/repo" },
    );
    expect(other.ok).toBe(false);
    if (!other.ok) {
      expect(other.message).toBe(
        'issue URL "https://github.com/other/repo/issues/71" is not from the current repository',
      );
      expect(other.remediation).toBe("use #71 for this repo");
    }
    const qualified = parseTicketReferenceText("owner/repo#71");
    expect(qualified.ok).toBe(false);
    if (!qualified.ok) {
      expect(qualified.message).toBe(
        'qualified ticket reference "owner/repo#71" is not supported',
      );
      expect(qualified.remediation).toBe("use #71 for this repo");
    }
    expect(parseTicketReferenceText("`#99` and\n```\n#98\n```")).toEqual({
      ok: true,
      value: [],
    });
    expect(parseTicketReferenceText("no refs")).toEqual({ ok: true, value: [] });
  });
});
