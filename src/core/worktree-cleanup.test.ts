import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path, PlatformError } from "effect";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { RelinkWorktreeAction } from "./link";
import type { CommandResult, CommandRunner } from "./tracker/types";
import type { StatusSummary, WorktreePorcelainEntry } from "./worktree-types";

import { canonicalizePath, resolvePathWithSymlinks } from "./canonical-path";
import {
  type ClassifiedWorktree,
  classifyWorktree,
  decidePreStatus,
  executeWorktreeRemoval,
  formatRelinkFailure,
  needsWorktreeStatus,
  planReportMoves,
  preflightRemoveWorktree,
  type PreflightRemoveWorktreeInput,
  type PreStatusInput,
  readFileAllNoFollow,
  removalRemediations,
  validateReportsDirectory,
  type WorktreeRemovalPlan,
  type WorktreeReportMove,
} from "./worktree-cleanup";
import { firstNonEmptyLine, gitFailureMessage, shellQuote } from "./worktree-types";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

interface ClassifyInput {
  branch?: null | string;
  canonicalPath?: string;
  defaultBranch?: null | string;
  detached?: boolean;
  entry?: WorktreePorcelainEntry;
  headVerified?: boolean;
  locked?: boolean;
  merged?: boolean;
  missing?: boolean;
  mode?: "apply" | "remove";
  nonDirectory?: boolean;
  outsideRoot?: boolean;
  prunable?: boolean;
  reports?: readonly string[];
  resolutionUnreadable?: boolean;
  statUnreadable?: boolean;
  status?: null | StatusSummary;
  statusUnreadable?: boolean;
  tracked?: number;
  unrelated?: number;
}

function classify(overrides: ClassifyInput = {}) {
  const entryValue = overrides.entry ?? entry({
    branch: overrides.branch === undefined ? "feat/demo" : overrides.branch,
    detached: overrides.detached ?? false,
    locked: overrides.locked ?? false,
  });
  const status =
    overrides.status === undefined
      ? {
          reports: [...(overrides.reports ?? [])],
          tracked: overrides.tracked ?? 0,
          unrelated: overrides.unrelated ?? 0,
        }
      : overrides.status;
  return classifyWorktree({
    canonicalPath: overrides.canonicalPath ?? "/repo/.worktrees/demo",
    defaultBranch:
      overrides.defaultBranch === undefined ? "main" : overrides.defaultBranch,
    entry: entryValue,
    headVerified: overrides.headVerified ?? true,
    locked: overrides.locked ?? false,
    merged: overrides.merged ?? true,
    missing: overrides.missing ?? false,
    mode: overrides.mode ?? "apply",
    nonDirectory: overrides.nonDirectory ?? false,
    outsideRoot: overrides.outsideRoot ?? false,
    prunable: overrides.prunable ?? false,
    resolutionUnreadable: overrides.resolutionUnreadable ?? false,
    statUnreadable: overrides.statUnreadable ?? false,
    status,
    statusUnreadable: overrides.statusUnreadable ?? false,
  });
}

function entry(
  overrides: Partial<WorktreePorcelainEntry> = {},
): WorktreePorcelainEntry {
  return {
    branch: "feat/demo",
    detached: false,
    head: "a".repeat(40),
    locked: false,
    lockReason: null,
    path: "/repo/.worktrees/demo",
    prunable: false,
    prunableReason: null,
    ...overrides,
  };
}

function expectedAbsentTargets(home: string) {
  const all = [
    { dir: join(home, ".agents", "skills"), target: "agents" },
    { dir: join(home, ".claude", "skills"), target: "claude" },
    { dir: join(home, ".codex", "skills"), target: "codex-legacy" },
    { dir: join(home, ".copilot", "skills"), target: "copilot" },
    { dir: join(home, ".cursor", "skills"), target: "cursor" },
    { dir: join(home, ".gemini", "skills"), target: "gemini" },
    { dir: join(home, ".config", "opencode", "skills"), target: "opencode" },
  ];
  return all;
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function liveWithFileSystem<A, E>(
  wrap: (fs: FileSystem.FileSystem) => FileSystem.FileSystem,
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return effect.pipe(
    Effect.updateService(FileSystem.FileSystem, wrap),
    Effect.provide(NodeServices.layer),
  );
}

function platformError(
  method: string,
  targetPath: string,
  description: string,
  tag: "AlreadyExists" | "NotFound" | "PermissionDenied" = "PermissionDenied",
): PlatformError.PlatformError {
  return PlatformError.systemError({
    _tag: tag,
    description,
    method,
    module: "FileSystem",
    pathOrDescriptor: targetPath,
  });
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return realpathSync(dir);
}

describe("classifyWorktree", () => {
  it("classifies failures in documented precedence order", () => {
    const allBad = classify({
      missing: true,
      nonDirectory: true,
      outsideRoot: true,
      prunable: true,
      resolutionUnreadable: true,
      statUnreadable: true,
      statusUnreadable: true,
    });
    expect(allBad.failureReason).toBe("unreadable");
    expect(allBad.skipReason).toBeNull();

    const outside = classify({
      missing: true,
      nonDirectory: true,
      outsideRoot: true,
      prunable: true,
      resolutionUnreadable: false,
      statUnreadable: true,
      statusUnreadable: true,
    });
    expect(outside.failureReason).toBe("outside-root");

    const missingLocked = classify({
      locked: true,
      missing: true,
      nonDirectory: true,
      outsideRoot: false,
      prunable: true,
    });
    expect(missingLocked.failureReason).toBe("missing-locked");
    const missing = classify({ missing: true });
    expect(missing.failureReason).toBe("missing");
    expect(missing.failureReason).not.toBe("missing-locked");

    const statBad = classify({
      missing: false,
      nonDirectory: true,
      prunable: true,
      statUnreadable: true,
    });
    expect(statBad.failureReason).toBe("unreadable");

    const prunableLocked = classify({ locked: true, prunable: true });
    expect(prunableLocked.failureReason).toBe("prunable-locked");
    const prunable = classify({ prunable: true });
    expect(prunable.failureReason).toBe("prunable");

    const nonDir = classify({ nonDirectory: true });
    expect(nonDir.failureReason).toBe("unreadable");
  });

  it("applies default-branch before locked and locks before status checks", () => {
    const defaultLockedDirty = classify({
      branch: "main",
      locked: true,
      statusUnreadable: true,
      tracked: 2,
      unrelated: 1,
    });
    expect(defaultLockedDirty.skipReason).toBe("default-branch");
    expect(defaultLockedDirty.failureReason).toBeNull();

    const lockedShortCircuit = classify({
      locked: true,
      status: {
        reports: ["docs/reports/r.report.json"],
        tracked: 3,
        unrelated: 2,
      },
      statusUnreadable: true,
    });
    expect(lockedShortCircuit.skipReason).toBe("locked");
    expect(lockedShortCircuit.tracked).toBe(0);
    expect(lockedShortCircuit.unrelated).toBe(0);
    expect(lockedShortCircuit.reports).toEqual([]);

    const headVsLocked = classify({
      headVerified: false,
      locked: true,
      mode: "remove",
    });
    expect(headVsLocked.skipReason).toBe("locked");

    const headVsStatus = classify({
      headVerified: false,
      mode: "remove",
      statusUnreadable: true,
    });
    expect(headVsStatus.failureReason).toBe("head-mismatch");

    const statusBad = classify({ statusUnreadable: true });
    expect(statusBad.failureReason).toBe("unreadable");
  });

  it("classifies dirty, detached, unmerged, and branchless entries", () => {
    const tracked = classify({ tracked: 1 });
    expect(tracked.skipReason).toBe("dirty");
    expect(tracked.tracked).toBe(1);
    const unrelated = classify({ unrelated: 1 });
    expect(unrelated.skipReason).toBe("dirty");
    expect(unrelated.unrelated).toBe(1);

    const detached = classify({ detached: true });
    expect(detached.skipReason).toBe("detached");
    expect(detached.branch).toBeNull();

    const branchless = classify({ branch: "" });
    expect(branchless.skipReason).toBe("detached");
    expect(branchless.branch).toBeNull();
    const nullBranch = classify({
      entry: entry({ branch: null, detached: false }),
    });
    expect(nullBranch.skipReason).toBe("detached");
    expect(nullBranch.branch).toBeNull();

    const unmerged = classify({ merged: false });
    expect(unmerged.skipReason).toBe("unmerged");
    const accepted = classify({ merged: true });
    expect(accepted.skipReason).toBeNull();
    expect(accepted.failureReason).toBeNull();
    expect(accepted.branch).toBe("feat/demo");

    const reports = classify({ reports: ["docs/reports/a.report.json"] });
    expect(reports.reports).toEqual(["docs/reports/a.report.json"]);

    const nullStatus = classify({ status: null });
    expect(nullStatus.tracked).toBe(0);
    expect(nullStatus.unrelated).toBe(0);
    expect(nullStatus.reports).toEqual([]);
  });

  it("disables default-branch protection and independent apply skips when default is null", () => {
    const nullDefaultMain = classify({
      branch: "main",
      defaultBranch: null,
      merged: false,
    });
    expect(nullDefaultMain.skipReason).toBe("unmerged");

    const nullDefaultCleanMerged = classify({
      defaultBranch: null,
      merged: false,
    });
    expect(nullDefaultCleanMerged.skipReason).toBe("unmerged");
  });

  it("classifies remove squash-merged accepted state without detached or unmerged skips", () => {
    const accepted = classify({
      headVerified: true,
      merged: true,
      mode: "remove",
    });
    expect(accepted.skipReason).toBeNull();
    expect(accepted.failureReason).toBeNull();
    expect(accepted.branch).toBe("feat/demo");

    const detachedRemove = classify({
      detached: true,
      headVerified: true,
      merged: true,
      mode: "remove",
    });
    expect(detachedRemove.skipReason).toBeNull();
    expect(detachedRemove.failureReason).toBeNull();
    expect(detachedRemove.branch).toBeNull();

    const dirtyRemove = classify({
      mode: "remove",
      tracked: 1,
    });
    expect(dirtyRemove.skipReason).toBe("dirty");
    expect(dirtyRemove.failureReason).toBeNull();
  });
});

describe("decidePreStatus and needsWorktreeStatus", () => {
  const base = (): {
    defaultBranch: null | string;
    entry: WorktreePorcelainEntry;
    mode: "apply" | "remove";
  } => ({
    defaultBranch: "main",
    entry: entry({ branch: "feat/demo" }),
    mode: "apply",
  });

  it("returns exact pre-status decisions in precedence order", () => {
    const cases: readonly {
      expected: ReturnType<typeof decidePreStatus>;
      input: PreStatusInput;
    }[] = [
      {
        expected: {
          failureReason: "unreadable",
          needsStatus: false,
          skipReason: null,
        },
        input: {
          ...base(),
          outsideRoot: true,
          resolutionUnreadable: true,
        },
      },
      {
        expected: {
          failureReason: "outside-root",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), missing: true, outsideRoot: true },
      },
      {
        expected: {
          failureReason: "missing-locked",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), locked: true, missing: true },
      },
      {
        expected: {
          failureReason: "missing",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), missing: true },
      },
      {
        expected: {
          failureReason: "unreadable",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), statUnreadable: true },
      },
      {
        expected: {
          failureReason: "prunable-locked",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), locked: true, prunable: true },
      },
      {
        expected: {
          failureReason: "prunable",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), prunable: true },
      },
      {
        expected: {
          failureReason: "unreadable",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), nonDirectory: true },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: true,
          skipReason: null,
        },
        input: { ...base() },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: false,
          skipReason: "default-branch",
        },
        input: {
          ...base(),
          defaultBranch: "main",
          entry: entry({ branch: "main" }),
          locked: true,
        },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: false,
          skipReason: "locked",
        },
        input: {
          ...base(),
          defaultBranch: null,
          entry: entry({ branch: "main" }),
          locked: true,
        },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: false,
          skipReason: "locked",
        },
        input: {
          ...base(),
          headVerified: false,
          locked: true,
          mode: "remove",
        },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: true,
          skipReason: null,
        },
        input: { ...base(), mode: "remove" },
      },
      {
        expected: {
          failureReason: "head-mismatch",
          needsStatus: false,
          skipReason: null,
        },
        input: { ...base(), headVerified: false, mode: "remove" },
      },
      {
        expected: {
          failureReason: null,
          needsStatus: true,
          skipReason: null,
        },
        input: {
          ...base(),
          defaultBranch: null,
          headVerified: true,
          mode: "remove",
        },
      },
    ];
    for (const item of cases) {
      const decision = decidePreStatus(item.input);
      expect(decision).toEqual(item.expected);
      expect(needsWorktreeStatus(item.input)).toBe(decision.needsStatus);
      const classified = classifyWorktree({
        canonicalPath: "/repo/.worktrees/demo",
        defaultBranch: item.input.defaultBranch,
        entry: item.input.entry,
        headVerified: item.input.headVerified ?? true,
        locked: item.input.locked ?? false,
        merged: true,
        missing: item.input.missing ?? false,
        mode: item.input.mode,
        nonDirectory: item.input.nonDirectory ?? false,
        outsideRoot: item.input.outsideRoot ?? false,
        prunable: item.input.prunable ?? false,
        resolutionUnreadable: item.input.resolutionUnreadable ?? false,
        statUnreadable: item.input.statUnreadable ?? false,
        status: { reports: [], tracked: 0, unrelated: 0 },
        statusUnreadable: false,
      });
      expect(classified.failureReason).toBe(decision.failureReason);
      expect(classified.skipReason).toBe(decision.skipReason);
    }
  });

  it("defaults optional booleans to false and headVerified to true", () => {
    expect(
      decidePreStatus({
        defaultBranch: "main",
        entry: entry({ branch: "feat/demo" }),
        mode: "remove",
      }),
    ).toEqual({
      failureReason: null,
      needsStatus: true,
      skipReason: null,
    });
  });
});

describe("removalRemediations", () => {
  it.effect("returns exact apply and remove context strings", () =>
    live(Effect.gen(function* () {
      const path = yield* Path.Path;
      const mainCheckout = "/repo/root";
      const worktreePath = "/repo/root/.worktrees/feat/demo";
      expect(
        removalRemediations({
          branch: "feat/demo",
          mainCheckout,
          mode: "apply",
          path,
          worktreePath,
        }),
      ).toEqual({
        delete: "delete or repair branch feat/demo after confirming merge",
        relink: "fix the link target and rerun pnpm dev worktree --apply",
        remove: "inspect the worktree and rerun pnpm dev worktree --apply",
        reportMain: "check permissions on /repo/root/docs/reports",
        reportWorktree:
          "check permissions on /repo/root/.worktrees/feat/demo/docs/reports",
      });

      const mergedHead = "b".repeat(40);
      expect(
        removalRemediations({
          branch: "feat/$x",
          mainCheckout,
          mergedHead,
          mode: "remove",
          path,
          worktreePath,
        }),
      ).toEqual({
        delete: "delete or repair branch 'feat/$x' after confirming merge",
        relink: `fix the link target and rerun pnpm dev worktree --remove feat/$x --merged-head ${mergedHead}`,
        remove: `inspect the worktree and rerun pnpm dev worktree --remove feat/$x --merged-head ${mergedHead}`,
        reportMain: "check permissions on /repo/root/docs/reports",
        reportWorktree:
          "check permissions on /repo/root/.worktrees/feat/demo/docs/reports",
      });
    })));
});

describe("firstNonEmptyLine and gitFailureMessage", () => {
  it("extracts the first trimmed line and falls back to exit code", () => {
    expect(firstNonEmptyLine("\n  fatal: bad \r\nsecond\n")).toBe("fatal: bad");
    expect(firstNonEmptyLine(" \n\t\n")).toBeNull();
    expect(
      gitFailureMessage({ exitCode: 1, stderr: "\nfatal: locked\nmore\n" }),
    ).toBe("fatal: locked");
    expect(gitFailureMessage({ exitCode: 128, stderr: "  \n" })).toBe(
      "exit 128",
    );
  });
});

describe("formatRelinkFailure", () => {
  it("uses raw paths in lines and shell-quoted paths only in remediations", () => {
    const skillsPath = "/repo space/skills 'quoted'";
    const targetDir = "/home space/.claude/skills 'quoted'";
    expect(
      formatRelinkFailure(
        {
          entry: null,
          kind: "shipped-skills",
          linkPath: null,
          message: "unreadable",
          skillsPath,
          target: null,
          targetDir: null,
          worktreePath: null,
        },
        "ignored remediation",
      ),
    ).toEqual({
      line: `link-target shipped-skills ${skillsPath}: unreadable`,
      remediation: `check permissions on ${shellQuote(skillsPath)}`,
    });
    expect(shellQuote(skillsPath)).not.toBe(skillsPath);
    expect(
      formatRelinkFailure(
        {
          entry: null,
          kind: "target",
          linkPath: null,
          message: "unreadable",
          target: "claude",
          targetDir,
          worktreePath: null,
        },
        "ignored remediation",
      ),
    ).toEqual({
      line: `link-target claude ${targetDir}: unreadable`,
      remediation: `check permissions on ${shellQuote(targetDir)}`,
    });
    expect(
      formatRelinkFailure(
        {
          entry: "alpha",
          kind: "entry",
          linkPath: null,
          message: "unreadable",
          target: "claude",
          targetDir,
          worktreePath: null,
        },
        "passed remediation",
      ),
    ).toEqual({
      line: "relink claude alpha: unreadable",
      remediation: "passed remediation",
    });
  });
});

function addSkill(main: string, id: string): void {
  const dir = join(main, "skills/meta", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${id}\ndescription: Demo skill for tests.\n---\n\n# Demo\n`,
    "utf8",
  );
}

function classification(
  canonicalPath: string,
  overrides: Partial<ClassifiedWorktree> = {},
): ClassifiedWorktree {
  return {
    branch: "feat/demo",
    canonicalPath,
    entry: entry({ path: canonicalPath }),
    failureReason: null,
    merged: true,
    reports: [],
    skipReason: null,
    tracked: 0,
    unrelated: 0,
    ...overrides,
  };
}

function relinkAction(
  overrides: Partial<RelinkWorktreeAction> = {},
): RelinkWorktreeAction {
  return {
    entry: "alpha",
    linkPath: "/home/.claude/skills/alpha",
    sourcePath: "/repo/skills/meta/alpha",
    target: "claude",
    targetPath: "/repo/.worktrees/wt/skills/meta/alpha",
    worktreePath: "/repo/.worktrees/wt",
    ...overrides,
  };
}

function snapshotTree(root: string): string[] {
  const lines: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir).sort((left, right) =>
      left.localeCompare(right),
    );
    for (const name of entries) {
      const full = join(dir, name);
      const relative = full.slice(root.length + 1);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        lines.push(`link ${relative} -> ${readlinkSync(full)}`);
      } else if (stat.isDirectory()) {
        lines.push(`dir ${relative}`);
        walk(full);
      } else {
        lines.push(`file ${relative} ${readFileSync(full).toString("base64")}`);
      }
    }
  };
  if (existsSync(root)) walk(root);
  return lines;
}

describe("validateReportsDirectory", () => {
  it.effect("accepts missing and real docs/reports without creating directories", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-validate-reports-");
      const realMain = join(root, "repo");
      mkdirSync(realMain, { recursive: true });
      const missing = yield* live(validateReportsDirectory(realMain));
      expect(missing).toEqual({
        mainCheckout: realMain,
        ok: true,
        path: join(realMain, "docs", "reports"),
      });
      expect(existsSync(join(realMain, "docs"))).toBe(false);

      mkdirSync(join(realMain, "docs", "reports"), { recursive: true });
      const real = yield* live(validateReportsDirectory(realMain));
      expect(real).toEqual({
        mainCheckout: realMain,
        ok: true,
        path: join(realMain, "docs", "reports"),
      });
    }),
  );

  it.effect("rejects symlink components and non-directory docs entries", () =>
    Effect.gen(function* () {
      for (const kind of ["docs-symlink", "reports-symlink"] as const) {
        const root = tempDir(`chris-skills-validate-${kind}-`);
        const realMain = join(root, "repo");
        const outside = join(root, "outside");
        mkdirSync(realMain, { recursive: true });
        mkdirSync(outside, { recursive: true });
        if (kind === "docs-symlink") {
          symlinkSync(outside, join(realMain, "docs"), "dir");
        } else {
          mkdirSync(join(realMain, "docs"), { recursive: true });
          symlinkSync(outside, join(realMain, "docs", "reports"), "dir");
        }
        const result = yield* live(validateReportsDirectory(realMain));
        expect(result).toEqual({
          ok: false,
          reason: "symlink component",
          reportPath: join(realMain, "docs", "reports"),
        });
      }

      for (const kind of ["docs-file", "reports-file"] as const) {
        const root = tempDir(`chris-skills-validate-${kind}-`);
        const realMain = join(root, "repo");
        mkdirSync(realMain, { recursive: true });
        if (kind === "docs-file") {
          writeFileSync(join(realMain, "docs"), "file\n", "utf8");
        } else {
          mkdirSync(join(realMain, "docs"), { recursive: true });
          writeFileSync(join(realMain, "docs", "reports"), "file\n", "utf8");
        }
        const result = yield* live(validateReportsDirectory(realMain));
        expect(result).toEqual({
          ok: false,
          reason: "not a directory",
          reportPath: join(realMain, "docs", "reports"),
        });
      }
    }),
  );

  it.effect("maps lstat and canonicalize failures to unreadable and escapes to containment failure", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-validate-unreadable-");
      const realMain = join(root, "repo");
      mkdirSync(realMain, { recursive: true });
      const reportPath = join(realMain, "docs", "reports");
      const denied = platformError("lstat", realMain, "lstat denied");

      const mainFailure = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === realMain
              ? Effect.fail(denied)
              : fs.lstat(targetPath),
        }),
        validateReportsDirectory(realMain),
      );
      expect(mainFailure).toEqual({
        ok: false,
        reason: "unreadable",
        reportPath,
      });

      const docsFailure = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === join(realMain, "docs")
              ? Effect.fail(denied)
              : fs.lstat(targetPath),
        }),
        validateReportsDirectory(realMain),
      );
      expect(docsFailure).toEqual({
        ok: false,
        reason: "unreadable",
        reportPath,
      });

      mkdirSync(reportPath, { recursive: true });
      let reportCalls = 0;
      const canonicalizeFailure = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) => {
            if (targetPath === reportPath) {
              reportCalls += 1;
              if (reportCalls > 1) return Effect.fail(denied);
            }
            return fs.lstat(targetPath);
          },
        }),
        validateReportsDirectory(realMain),
      );
      expect(canonicalizeFailure).toEqual({
        ok: false,
        reason: "unreadable",
        reportPath,
      });

      const outside = join(root, "outside-reports");
      let escapeCalls = 0;
      const escapes = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) => {
            if (targetPath === reportPath) {
              escapeCalls += 1;
              if (escapeCalls > 1) {
                return fs.lstat(targetPath).pipe(
                  Effect.map((info) => ({ ...info, type: "SymbolicLink" as const })),
                );
              }
            }
            return fs.lstat(targetPath);
          },
          readLink: (targetPath) =>
            targetPath === reportPath
              ? Effect.succeed(outside)
              : fs.readLink(targetPath),
        }),
        validateReportsDirectory(realMain),
      );
      expect(escapes).toEqual({
        ok: false,
        reason: "escapes main checkout",
        reportPath,
      });
    }),
  );
});

describe("readFileAllNoFollow", () => {
  it.effect("reads with no-follow and maps open and readAlloc failures", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-read-nofollow-");
      const filePath = join(root, "report.json");
      writeFileSync(filePath, "hello\n", "utf8");
      const read = yield* live(readFileAllNoFollow(filePath));
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(Array.from(read.bytes)).toEqual(
          Array.from(new TextEncoder().encode("hello\n")),
        );
      }

      const openDenied = platformError("open", filePath, "open denied");
      const openFailed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            targetPath === filePath
              ? Effect.fail(openDenied)
              : fs.open(targetPath, options),
        }),
        readFileAllNoFollow(filePath),
      );
      expect(openFailed).toEqual({
        message: openDenied.message,
        ok: false,
      });

      const readDenied = platformError("readAlloc", filePath, "read denied");
      const readFailed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            fs.open(targetPath, options).pipe(
              Effect.map((file) => ({
                ...file,
                readAlloc: (size: number) =>
                  targetPath === filePath
                    ? Effect.fail(readDenied)
                    : file.readAlloc(size),
              })),
            ),
        }),
        readFileAllNoFollow(filePath),
      );
      expect(readFailed).toEqual({
        message: readDenied.message,
        ok: false,
      });

      const opens: { flag: string | undefined; noFollow: boolean | undefined; path: string }[] = [];
      const inspect = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            opens.push({
              flag: options?.flag,
              noFollow: options?.noFollow,
              path: targetPath,
            });
            return fs.open(targetPath, options);
          },
        }),
        readFileAllNoFollow(filePath),
      );
      expect(inspect.ok).toBe(true);
      expect(opens).toEqual([
        { flag: "r", noFollow: true, path: filePath },
      ]);
    }),
  );
});

describe("planReportMoves", () => {
  it.effect("plans empty and no-report candidates without mutation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-empty-");
      const main = join(root, "repo");
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      const empty = yield* live(
        planReportMoves({ candidates: [], mainCheckout: main }),
      );
      expect(empty).toEqual({
        byCandidate: [],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const worktree = join(main, ".worktrees/wt");
      mkdirSync(worktree, { recursive: true });
      const noReport = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [] }],
          mainCheckout: main,
        }),
      );
      expect(noReport).toEqual({
        byCandidate: [{ canonicalPath: worktree, failures: [], moves: [] }],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const missingMain = join(root, "missing-main");
      mkdirSync(missingMain, { recursive: true });
      const missing = yield* live(
        planReportMoves({ candidates: [], mainCheckout: missingMain }),
      );
      expect(missing).toEqual({
        byCandidate: [],
        mainCheckout: missingMain,
        ok: true,
        reportsPath: join(missingMain, "docs", "reports"),
      });
      expect(existsSync(join(missingMain, "docs"))).toBe(false);
    }),
  );

  it.effect("records missing and identical moves and blocks destination collisions", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-basic-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      const reportMain = `check permissions on ${shellQuote(join(main, "docs", "reports"))}`;
      const collision = `resolve the conflicting report in ${shellQuote(join(main, "docs", "reports"))} before cleanup`;
      const missingPath = "docs/reports/missing.report.json";
      const samePath = "docs/reports/same.report.json";
      const differentPath = "docs/reports/different.report.json";
      const dirPath = "docs/reports/dir.report.json";
      const linkPath = "docs/reports/link.report.json";
      writeFileSync(join(worktree, missingPath), "missing\n", "utf8");
      writeFileSync(join(worktree, samePath), "same\n", "utf8");
      writeFileSync(join(main, samePath), "same\n", "utf8");
      writeFileSync(join(worktree, differentPath), "new\n", "utf8");
      writeFileSync(join(main, differentPath), "old\n", "utf8");
      writeFileSync(join(worktree, dirPath), "dir\n", "utf8");
      mkdirSync(join(main, dirPath));
      const external = join(root, "external.json");
      writeFileSync(external, "external\n", "utf8");
      writeFileSync(join(worktree, linkPath), "link\n", "utf8");
      symlinkSync(external, join(main, linkPath));

      const missing = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [missingPath] }],
          mainCheckout: main,
        }),
      );
      expect(missing).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [],
            moves: [
              {
                destination: join(main, missingPath),
                identical: false,
                relativePath: missingPath,
                source: join(worktree, missingPath),
              },
            ],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
      expect(existsSync(join(main, missingPath))).toBe(false);

      const same = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [samePath] }],
          mainCheckout: main,
        }),
      );
      expect(same).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [],
            moves: [
              {
                destination: join(main, samePath),
                identical: true,
                relativePath: samePath,
                source: join(worktree, samePath),
              },
            ],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      for (const relativePath of [differentPath, dirPath, linkPath]) {
        const conflict = yield* live(
          planReportMoves({
            candidates: [{ canonicalPath: worktree, reports: [relativePath] }],
            mainCheckout: main,
          }),
        );
        expect(conflict).toEqual({
          byCandidate: [
            {
              canonicalPath: worktree,
              failures: [
                {
                  line: `report-collision: ${relativePath}`,
                  remediation: collision,
                },
              ],
              moves: [],
            },
          ],
          mainCheckout: main,
          ok: true,
          reportsPath: join(main, "docs", "reports"),
        });
      }
      expect(readFileSync(join(main, differentPath), "utf8")).toBe("old\n");
      expect(readlinkSync(join(main, linkPath))).toBe(external);
      expect(readFileSync(external, "utf8")).toBe("external\n");
      expect(reportMain).toContain(join(main, "docs", "reports"));
    }),
  );

  it.effect("sorts candidate, report, move, and failure ordering", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-order-");
      const main = join(root, "repo");
      const first = join(main, ".worktrees/a");
      const second = join(main, ".worktrees/b");
      mkdirSync(join(first, "docs", "reports"), { recursive: true });
      mkdirSync(join(second, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      const zPath = "docs/reports/z.report.json";
      const aPath = "docs/reports/a.report.json";
      writeFileSync(join(first, zPath), "z\n", "utf8");
      writeFileSync(join(first, aPath), "a\n", "utf8");
      const result = yield* live(
        planReportMoves({
          candidates: [
            { canonicalPath: second, reports: [] },
            { canonicalPath: first, reports: [zPath, aPath] },
          ],
          mainCheckout: main,
        }),
      );
      expect(result).toEqual({
        byCandidate: [
          {
            canonicalPath: first,
            failures: [],
            moves: [
              {
                destination: join(main, aPath),
                identical: false,
                relativePath: aPath,
                source: join(first, aPath),
              },
              {
                destination: join(main, zPath),
                identical: false,
                relativePath: zPath,
                source: join(first, zPath),
              },
            ],
          },
          { canonicalPath: second, failures: [], moves: [] },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
    }),
  );

  it.effect("reports non-regular sources and source/destination I/O failures", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-errors-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      const reportMain = `check permissions on ${shellQuote(join(main, "docs", "reports"))}`;
      const sourceRemediation =
        "replace the source report entry with a regular file or remove it before cleanup";
      const dirPath = "docs/reports/a-dir.report.json";
      const linkPath = "docs/reports/b-link.report.json";
      const fifoPath = "docs/reports/c-fifo.report.json";
      mkdirSync(join(worktree, dirPath));
      const external = join(root, "external.report.json");
      writeFileSync(external, "external\n", "utf8");
      symlinkSync(external, join(worktree, linkPath));
      execFileSync("mkfifo", [join(worktree, fifoPath)]);
      const nonRegular = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [fifoPath, linkPath, dirPath] }],
          mainCheckout: main,
        }),
      );
      expect(nonRegular).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [dirPath, linkPath, fifoPath].map((relativePath) => ({
              line: `move-report: ${relativePath} source is not a regular file`,
              remediation: sourceRemediation,
            })),
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const missingPath = "docs/reports/missing-source.report.json";
      const missing = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [missingPath] }],
          mainCheckout: main,
        }),
      );
      expect(missing.ok).toBe(true);
      if (missing.ok) {
        const failures = missing.byCandidate[0]?.failures ?? [];
        expect(failures).toHaveLength(1);
        expect(failures[0]?.line.startsWith(`move-report: ${missingPath} `)).toBe(true);
        expect(failures[0]?.remediation).toBe(reportMain);
        expect(missing.byCandidate[0]?.moves).toEqual([]);
      }

      const unreadableSource = "docs/reports/unreadable-source.report.json";
      writeFileSync(join(worktree, unreadableSource), "bytes\n", "utf8");
      chmodSync(join(worktree, unreadableSource), 0o000);
      const sourceRead = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [unreadableSource] }],
          mainCheckout: main,
        }),
      );
      chmodSync(join(worktree, unreadableSource), 0o644);
      expect(sourceRead.ok).toBe(true);
      if (sourceRead.ok) {
        const failure = sourceRead.byCandidate[0]?.failures[0];
        expect(failure?.line.startsWith(`move-report: ${unreadableSource} `)).toBe(true);
        expect(failure?.remediation).toBe(reportMain);
        expect(sourceRead.byCandidate[0]?.moves).toEqual([]);
      }

      const sourceLstatError = platformError("lstat", "source", "source lstat denied");
      const sourceLstat = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath.endsWith(unreadableSource)
              ? Effect.fail(sourceLstatError)
              : fs.lstat(targetPath),
        }),
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [unreadableSource] }],
          mainCheckout: main,
        }),
      );
      expect(sourceLstat).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [
              {
                line: `move-report: ${unreadableSource} ${sourceLstatError.message}`,
                remediation: reportMain,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const destinationLstatError = platformError("lstat", "dest", "destination lstat denied");
      const opens: string[] = [];
      const destinationLstat = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === join(main, unreadableSource)
              ? Effect.fail(destinationLstatError)
              : fs.lstat(targetPath),
          open: (targetPath, options) => {
            opens.push(targetPath);
            return fs.open(targetPath, options);
          },
        }),
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [unreadableSource] }],
          mainCheckout: main,
        }),
      );
      expect(destinationLstat).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [
              {
                line: `move-report: ${unreadableSource} ${destinationLstatError.message}`,
                remediation: reportMain,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
      expect(opens).toEqual([]);

      const existingPath = "docs/reports/existing.report.json";
      writeFileSync(join(worktree, existingPath), "same\n", "utf8");
      writeFileSync(join(main, existingPath), "same\n", "utf8");
      const destinationReadError = platformError("open", "dest-read", "destination read denied");
      const destinationRead = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            targetPath === join(main, existingPath)
              ? Effect.fail(destinationReadError)
              : fs.open(targetPath, options),
        }),
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [existingPath] }],
          mainCheckout: main,
        }),
      );
      expect(destinationRead).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [
              {
                line: `move-report: ${existingPath} ${destinationReadError.message}`,
                remediation: reportMain,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
    }),
  );

  it.effect("resolves shared report destinations and excludes failing candidates", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-shared-");
      const main = join(root, "repo");
      const first = join(main, ".worktrees/a");
      const second = join(main, ".worktrees/b");
      mkdirSync(join(first, "docs", "reports"), { recursive: true });
      mkdirSync(join(second, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      const sharedPath = "docs/reports/shared.report.json";
      const collision = `resolve the conflicting report in ${shellQuote(join(main, "docs", "reports"))} before cleanup`;

      writeFileSync(join(first, sharedPath), "same\n", "utf8");
      writeFileSync(join(second, sharedPath), "same\n", "utf8");
      const same = yield* live(
        planReportMoves({
          candidates: [
            { canonicalPath: second, reports: [sharedPath] },
            { canonicalPath: first, reports: [sharedPath] },
          ],
          mainCheckout: main,
        }),
      );
      expect(same).toEqual({
        byCandidate: [
          {
            canonicalPath: first,
            failures: [],
            moves: [
              {
                destination: join(main, sharedPath),
                identical: false,
                relativePath: sharedPath,
                source: join(first, sharedPath),
              },
            ],
          },
          {
            canonicalPath: second,
            failures: [],
            moves: [
              {
                destination: join(main, sharedPath),
                identical: true,
                relativePath: sharedPath,
                source: join(second, sharedPath),
              },
            ],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
      expect(existsSync(join(main, sharedPath))).toBe(false);

      writeFileSync(join(second, sharedPath), "different\n", "utf8");
      const different = yield* live(
        planReportMoves({
          candidates: [
            { canonicalPath: second, reports: [sharedPath] },
            { canonicalPath: first, reports: [sharedPath] },
          ],
          mainCheckout: main,
        }),
      );
      expect(different).toEqual({
        byCandidate: [
          {
            canonicalPath: first,
            failures: [
              {
                line: `report-collision: ${sharedPath}`,
                remediation: collision,
              },
            ],
            moves: [],
          },
          {
            canonicalPath: second,
            failures: [
              {
                line: `report-collision: ${sharedPath}`,
                remediation: collision,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const badPath = "docs/reports/0-bad.report.json";
      mkdirSync(join(first, badPath));
      writeFileSync(join(second, sharedPath), "same\n", "utf8");
      const excluded = yield* live(
        planReportMoves({
          candidates: [
            { canonicalPath: first, reports: [badPath, sharedPath] },
            { canonicalPath: second, reports: [sharedPath] },
          ],
          mainCheckout: main,
        }),
      );
      expect(excluded).toEqual({
        byCandidate: [
          {
            canonicalPath: first,
            failures: [
              {
                line: `move-report: ${badPath} source is not a regular file`,
                remediation:
                  "replace the source report entry with a regular file or remove it before cleanup",
              },
            ],
            moves: [],
          },
          {
            canonicalPath: second,
            failures: [],
            moves: [
              {
                destination: join(main, sharedPath),
                identical: false,
                relativePath: sharedPath,
                source: join(second, sharedPath),
              },
            ],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });

      const zero = yield* live(
        planReportMoves({
          candidates: [
            { canonicalPath: first, reports: [] },
            { canonicalPath: second, reports: [badPath] },
          ],
          mainCheckout: main,
        }),
      );
      expect(zero.ok).toBe(true);
      if (zero.ok) {
        expect(zero.byCandidate[0]).toEqual({
          canonicalPath: first,
          failures: [],
          moves: [],
        });
        expect(zero.byCandidate[1]?.moves).toEqual([]);
        expect(zero.byCandidate[1]?.failures).toHaveLength(1);
      }
    }),
  );

  it.effect("returns exact reports-directory failures with no candidates", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-report-dir-fail-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const outside = join(root, "outside");
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs"), { recursive: true });
      mkdirSync(outside, { recursive: true });
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      symlinkSync(outside, join(main, "docs", "reports"), "dir");
      const reportsPath = join(main, "docs", "reports");
      const result = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [relativePath] }],
          mainCheckout: main,
        }),
      );
      expect(result).toEqual({
        byCandidate: [],
        ok: false,
        reportsDirectoryFailure: {
          line: `report-directory: ${shellQuote(reportsPath)} symlink component`,
          remediation: `replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
        },
      });
      expect(readdirSync(outside)).toEqual([]);
      expect(readFileSync(join(worktree, relativePath), "utf8")).toBe("r\n");
    }),
  );

  it.effect("checks destination collisions before reading unreadable sources", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-dest-first-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      writeFileSync(join(worktree, relativePath), "secret\n", "utf8");
      mkdirSync(join(main, relativePath));
      chmodSync(join(worktree, relativePath), 0o000);
      const opens: string[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            opens.push(targetPath);
            return fs.open(targetPath, options);
          },
        }),
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [relativePath] }],
          mainCheckout: main,
        }),
      );
      chmodSync(join(worktree, relativePath), 0o644);
      expect(result).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [
              {
                line: `report-collision: ${relativePath}`,
                remediation: `resolve the conflicting report in ${shellQuote(join(main, "docs", "reports"))} before cleanup`,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
      expect(opens).toEqual([]);
    }),
  );

  it.effect("checks destination lstat I/O before reading sources and reports missing-destination source read errors", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-plan-lstat-first-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs", "reports"), { recursive: true });
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      const reportMain = `check permissions on ${shellQuote(join(main, "docs", "reports"))}`;
      const destinationError = platformError("lstat", relativePath, "destination lstat denied");
      const opens: string[] = [];
      const destLstat = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === join(main, relativePath)
              ? Effect.fail(destinationError)
              : fs.lstat(targetPath),
          open: (targetPath, options) => {
            opens.push(targetPath);
            return fs.open(targetPath, options);
          },
        }),
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [relativePath] }],
          mainCheckout: main,
        }),
      );
      expect(destLstat).toEqual({
        byCandidate: [
          {
            canonicalPath: worktree,
            failures: [
              {
                line: `move-report: ${relativePath} ${destinationError.message}`,
                remediation: reportMain,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: main,
        ok: true,
        reportsPath: join(main, "docs", "reports"),
      });
      expect(opens).toEqual([]);

      const unreadablePath = "docs/reports/unreadable.report.json";
      writeFileSync(join(worktree, unreadablePath), "bytes\n", "utf8");
      chmodSync(join(worktree, unreadablePath), 0o000);
      const sourceRead = yield* live(
        planReportMoves({
          candidates: [{ canonicalPath: worktree, reports: [unreadablePath] }],
          mainCheckout: main,
        }),
      );
      chmodSync(join(worktree, unreadablePath), 0o644);
      expect(sourceRead.ok).toBe(true);
      if (sourceRead.ok) {
        const failure = sourceRead.byCandidate[0]?.failures[0];
        expect(failure?.line.startsWith(`move-report: ${unreadablePath} `)).toBe(true);
        expect(failure?.remediation).toBe(reportMain);
        expect(sourceRead.byCandidate[0]?.moves).toEqual([]);
      }
    }),
  );
});

describe("preflightRemoveWorktree", () => {
  it.effect("plans remove scoped links, reports, and exact absent targets without mutation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-valid-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(worktree, "skills/meta/alpha"), { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      const before = snapshotTree(main);
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
        }),
      );
      expect(result).toEqual({
        absentTargets: expectedAbsentTargets(home),
        ok: true,
        plan: {
          relinkActions: [],
          reportMoves: [
            {
              destination: join(main, relativePath),
              identical: false,
              relativePath,
              source: join(worktree, relativePath),
            },
          ],
        },
      });
      expect(snapshotTree(main)).toEqual(before);
    }),
  );

  it.effect("scopes remove inspection to the target worktree and reports absent targets", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-scope-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const sibling = join(main, ".worktrees/sibling");
      const home = join(root, "home");
      mkdirSync(join(worktree, "skills/meta/alpha"), { recursive: true });
      mkdirSync(join(sibling, "skills/meta/beta"), { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      addSkill(main, "beta");
      mkdirSync(join(home, ".claude/skills"), { recursive: true });
      mkdirSync(join(home, ".agents/skills"), { recursive: true });
      const linkPath = join(home, ".claude/skills/alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), linkPath, "dir");
      const siblingLink = join(home, ".agents/skills/beta");
      symlinkSync(join(sibling, "skills/meta/beta"), siblingLink, "dir");
      const before = snapshotTree(home);
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree, { branch: "feat/demo" }),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
        }),
      );
      expect(snapshotTree(home)).toEqual(before);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.absentTargets).toEqual(
        expectedAbsentTargets(home).filter(
          (item) => item.target !== "claude" && item.target !== "agents",
        ),
      );
      expect(result.plan.relinkActions).toEqual([
        relinkAction({
          linkPath,
          sourcePath: join(main, "skills/meta/alpha"),
          targetPath: join(worktree, "skills/meta/alpha"),
          worktreePath: worktree,
        }),
      ]);
    }),
  );

  it.effect("orders reports-directory failure before link errors and keeps absent targets", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-report-dir-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      const outside = join(root, "outside");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(join(main, "docs"), { recursive: true });
      mkdirSync(outside, { recursive: true });
      mkdirSync(join(home, ".claude"), { recursive: true });
      writeFileSync(join(home, ".claude/skills"), "file\n", "utf8");
      symlinkSync(outside, join(main, "docs", "reports"), "dir");
      const reportsPath = join(main, "docs", "reports");
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
        }),
      );
      expect(result).toEqual({
        absentTargets: expectedAbsentTargets(home).filter(
          (item) => item.target !== "claude",
        ),
        failures: [
          {
            line: `report-directory: ${shellQuote(reportsPath)} symlink component`,
            remediation: `replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
          },
          {
            line: `link-target claude ${join(home, ".claude/skills")}: unreadable`,
            remediation: `check permissions on ${join(home, ".claude/skills")}`,
          },
        ],
        ok: false,
      });
    }),
  );

  it.effect("reports reports-directory failure alone with full absent targets", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-dir-only-");
      const realMain = realpathSync(tempDir("chris-skills-preflight-real-main-"));
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(join(main, "docs"), { recursive: true });
      mkdirSync(join(realMain, "outside"), { recursive: true });
      mkdirSync(home, { recursive: true });
      symlinkSync(join(realMain, "outside"), join(main, "docs", "reports"), "dir");
      const reportsPath = join(main, "docs", "reports");
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
        }),
      );
      expect(result).toEqual({
        absentTargets: expectedAbsentTargets(home),
        failures: [
          {
            line: `report-directory: ${shellQuote(reportsPath)} symlink component`,
            remediation: `replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
          },
        ],
        ok: false,
      });
    }),
  );

  it.effect("returns remove scoped link errors and report failures without mutation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-errors-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      mkdirSync(join(home, ".claude/skills"), { recursive: true });
      symlinkSync("alpha", join(home, ".claude/skills/alpha"));
      const relativePath = "docs/reports/x.report.json";
      writeFileSync(join(worktree, relativePath), "work\n", "utf8");
      writeFileSync(join(main, relativePath), "main\n", "utf8");
      const mergedHead = "a".repeat(40);
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mergedHead,
        }),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.failures).toEqual([
        {
          line: "relink claude alpha: unreadable",
          remediation: `fix the link target and rerun pnpm dev worktree --remove feat/demo --merged-head ${mergedHead}`,
        },
        {
          line: `report-collision: ${relativePath}`,
          remediation: `resolve the conflicting report in ${join(main, "docs/reports")} before cleanup`,
        },
      ]);
    }),
  );

  it.effect("reports shipped-skills and target inspect failures in remove preflight", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-target-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(join(home, ".claude"), { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      writeFileSync(join(home, ".claude/skills"), "file\n", "utf8");
      const input = {
        branch: "feat/demo",
        classification: classification(worktree),
        homeDir: home,
        mainCheckout: main,
        mergedHead: "a".repeat(40),
      };
      const targetFailure = yield* live(preflightRemoveWorktree(input));
      expect(targetFailure).toEqual({
        absentTargets: expectedAbsentTargets(home).filter(
          (item) => item.target !== "claude",
        ),
        failures: [
          {
            line: `link-target claude ${join(home, ".claude/skills")}: unreadable`,
            remediation: `check permissions on ${join(home, ".claude/skills")}`,
          },
        ],
        ok: false,
      });

      chmodSync(join(main, "skills"), 0o000);
      const shippedFailure = yield* live(preflightRemoveWorktree(input));
      chmodSync(join(main, "skills"), 0o755);
      expect(shippedFailure.ok).toBe(false);
      if (!shippedFailure.ok) {
        expect(shippedFailure.failures[0]).toEqual({
          line: `link-target shipped-skills ${join(main, "skills")}: unreadable`,
          remediation: `check permissions on ${join(main, "skills")}`,
        });
      }
    }),
  );

  it.effect("uses raw link paths in lines and shell-quoted paths in remediations", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-special-");
      const main = join(root, "repo space 'q'");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home space 'q'");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      mkdirSync(join(home, ".claude"), { recursive: true });
      writeFileSync(join(home, ".claude/skills"), "file\n", "utf8");
      const input: PreflightRemoveWorktreeInput = {
        branch: "feat/demo",
        classification: classification(worktree),
        homeDir: home,
        mainCheckout: main,
        mergedHead: "a".repeat(40),
      };
      const targetDir = join(home, ".claude/skills");
      const targetFailure = yield* live(preflightRemoveWorktree(input));
      expect(targetFailure.ok).toBe(false);
      if (!targetFailure.ok) {
        expect(targetFailure.failures[0]).toEqual({
          line: `link-target claude ${targetDir}: unreadable`,
          remediation: `check permissions on ${shellQuote(targetDir)}`,
        });
        expect(targetFailure.failures[0]?.remediation).toContain("'");
      }
      chmodSync(join(main, "skills"), 0o000);
      const shippedFailure = yield* live(preflightRemoveWorktree(input));
      chmodSync(join(main, "skills"), 0o755);
      expect(shippedFailure.ok).toBe(false);
      if (!shippedFailure.ok) {
        const skillsPath = join(main, "skills");
        expect(shippedFailure.failures[0]).toEqual({
          line: `link-target shipped-skills ${skillsPath}: unreadable`,
          remediation: `check permissions on ${shellQuote(skillsPath)}`,
        });
      }
    }),
  );

  it.effect("forwards onCanonicalize to link inspection when provided", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-canonicalize-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      const calls: string[] = [];
      const result = yield* live(
        preflightRemoveWorktree({
          branch: "feat/demo",
          classification: classification(worktree),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
          onCanonicalize: (targetPath) => calls.push(targetPath),
        }),
      );
      expect(result.ok).toBe(true);
      expect(calls).toContain(main);
      expect(calls).toContain(worktree);
    }),
  );
});
interface ExecuteRecorder {
  actions: string[];
  fails: { line: string; remediation: string }[];
  infos: string[];
}

function executeOptions(
  base: {
    classification: ClassifiedWorktree;
    homeDir: string;
    main: string;
    plan: WorktreeRemovalPlan;
    rec: ExecuteRecorder;
    root: string;
    run: CommandRunner<never>;
    worktreeRoot: string;
  },
  mode: "apply" | { mergedHead: string } = "apply",
) {
  const emit = {
    action: (line: string) => {
      base.rec.actions.push(line);
    },
    fail: (line: string, remediation: string) => {
      base.rec.fails.push({ line, remediation });
    },
    info: (line: string) => {
      base.rec.infos.push(line);
    },
  };
  if (mode === "apply") {
    return {
      classification: base.classification,
      defaultBranch: "main",
      emit,
      homeDir: base.homeDir,
      mainCheckout: base.main,
      mode: "apply" as const,
      plan: base.plan,
      run: base.run,
      worktreeRoot: base.worktreeRoot,
    };
  }
  return {
    classification: base.classification,
    defaultBranch: "main",
    emit,
    homeDir: base.homeDir,
    mainCheckout: base.main,
    mergedHead: mode.mergedHead,
    mode: "remove" as const,
    plan: base.plan,
    run: base.run,
    worktreeRoot: base.worktreeRoot,
  };
}

function failure(stderr: string, exitCode = 1): CommandResult {
  return { exitCode, stderr, stdout: "" };
}

function fakeRunner(
  handler: (args: readonly string[]) => CommandResult | undefined,
  calls: (readonly string[])[] = [],
): CommandRunner<never> {
  return (command, args) => {
    calls.push([command, ...args]);
    const custom = handler(args);
    if (custom !== undefined) return Effect.succeed(custom);
    return Effect.succeed({ exitCode: 0, stderr: "", stdout: "" });
  };
}

function recorder(): ExecuteRecorder {
  return { actions: [], fails: [], infos: [] };
}

function success(stdout = ""): CommandResult {
  return { exitCode: 0, stderr: "", stdout };
}

describe("executeWorktreeRemoval", () => {
  it.effect("moves reports, removes non-force, deletes branch, and skips prune without stale metadata", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "report\n", "utf8");
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const run = fakeRunner((args) => {
        if (args.includes("list")) {
          return success(
            `worktree ${main}\nHEAD abc\nbranch refs/heads/main\n\n`,
          );
        }
        return success();
      }, calls);
      const plan = {
        relinkActions: [],
        reportMoves: [
          {
            destination: join(main, relativePath),
            identical: false,
            relativePath,
            source: join(worktree, relativePath),
          },
        ],
      };
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan,
              rec,
              root,
              run,
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead: "a".repeat(40) },
          ),
        ),
      );
      expect(result).toEqual({
        changed: {
          branchDeleted: true,
          links: false,
          pruned: false,
          reports: true,
          worktreeRemoved: true,
        },
        status: "removed",
      });
      expect(rec.actions).toEqual([
        `move-report ${relativePath}`,
        `remove-worktree ${worktree}`,
        "delete-branch feat/demo",
      ]);
      expect(rec.fails).toEqual([]);
      expect(existsSync(join(main, relativePath))).toBe(true);
      expect(existsSync(join(worktree, relativePath))).toBe(false);
      expect(calls.map((call) => call.slice(1))).toEqual([
        ["-C", main, "worktree", "remove", worktree],
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          "a".repeat(40),
        ],
        ["-C", main, "worktree", "list", "--porcelain"],
      ]);
      expect(
        calls.some((call) => {
          const logical = call.slice(1)[0] === "-C" ? call.slice(3) : call.slice(1);
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );

  it.effect("replaces relink actions and reports identical report presence", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-links-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(join(home, ".claude/skills"), { recursive: true });
      mkdirSync(join(main, "skills/meta/alpha"), { recursive: true });
      writeFileSync(
        join(main, "skills/meta/alpha/SKILL.md"),
        "---\nname: alpha\ndescription: Demo.\n---\n\n# Demo\n",
        "utf8",
      );
      const linkPath = join(home, ".claude/skills/alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), linkPath, "dir");
      const relativePath = "docs/reports/same.report.json";
      writeFileSync(join(worktree, relativePath), "same\n", "utf8");
      writeFileSync(join(main, relativePath), "same\n", "utf8");
      const rec = recorder();
      const run = fakeRunner((args) => {
        if (args.includes("list")) {
          return success(
            `worktree ${main}\nHEAD abc\nbranch refs/heads/main\n\n`,
          );
        }
        return success();
      });
      const action = relinkAction({
        linkPath,
        sourcePath: join(main, "skills/meta/alpha"),
        targetPath: join(worktree, "skills/meta/alpha"),
        worktreePath: worktree,
      });
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: {
                relinkActions: [action],
                reportMoves: [
                  {
                    destination: join(main, relativePath),
                    identical: true,
                    relativePath,
                    source: join(worktree, relativePath),
                  },
                ],
              },
              rec,
              root,
              run,
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead: "a".repeat(40) },
          ),
        ),
      );
      expect(result.status).toBe("removed");
      expect(result.changed.links).toBe(true);
      expect(result.changed.reports).toBe(true);
      expect(rec.actions).toEqual([
        "relink claude alpha",
        `remove-worktree ${worktree}`,
        "delete-branch feat/demo",
      ]);
      expect(rec.infos).toEqual([`report ${relativePath} already present`]);
      expect(readlinkSync(linkPath)).toBe(join(main, "skills/meta/alpha"));
      expect(existsSync(join(worktree, relativePath))).toBe(false);
      expect(readFileSync(join(main, relativePath), "utf8")).toBe("same\n");
    }),
  );

  it.effect("stops on relink replacement failure after partial link success", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-relink-fail-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(home, ".claude/skills"), { recursive: true });
      mkdirSync(join(main, "skills/meta/alpha"), { recursive: true });
      mkdirSync(join(main, "skills/meta/beta"), { recursive: true });
      const firstLink = join(home, ".claude/skills/alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), firstLink, "dir");
      const missingLink = join(home, ".claude/skills/beta");
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const run = fakeRunner(() => success(), calls);
      const mergedHead = "a".repeat(40);
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: {
                relinkActions: [
                  relinkAction({
                    linkPath: firstLink,
                    sourcePath: join(main, "skills/meta/alpha"),
                    targetPath: join(worktree, "skills/meta/alpha"),
                    worktreePath: worktree,
                  }),
                  relinkAction({
                    entry: "beta",
                    linkPath: missingLink,
                    sourcePath: join(main, "skills/meta/beta"),
                    targetPath: join(worktree, "skills/meta/beta"),
                    worktreePath: worktree,
                  }),
                ],
                reportMoves: [
                  {
                    destination: join(main, relativePath),
                    identical: false,
                    relativePath,
                    source: join(worktree, relativePath),
                  },
                ],
              },
              rec,
              root,
              run,
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead },
          ),
        ),
      );
      expect(result.status).toBe("stopped");
      if (result.status === "stopped") {
        expect(result.failureLine.startsWith("relink claude beta: ")).toBe(true);
        expect(result.remediation).toBe(
          `fix the link target and rerun pnpm dev worktree --remove feat/demo --merged-head ${mergedHead}`,
        );
      }
      expect(result.changed).toEqual({
        branchDeleted: false,
        links: true,
        pruned: false,
        reports: false,
        worktreeRemoved: false,
      });
      expect(rec.fails).toHaveLength(1);
      expect(rec.actions).toEqual(["relink claude alpha", "relink claude beta"]);
      expect(readlinkSync(firstLink)).toBe(join(main, "skills/meta/alpha"));
      expect(existsSync(join(worktree, relativePath))).toBe(true);
      expect(calls).toEqual([]);
    }),
  );

  it.effect("stops on report copy and unlink failures with mode-specific remediation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-report-fail-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "report\n", "utf8");
      const reportMain = `check permissions on ${join(main, "docs/reports")}`;
      const reportWorktree = `check permissions on ${join(worktree, "docs/reports")}`;

      chmodSync(join(main, "docs/reports"), 0o555);
      const recCopy = recorder();
      const callsCopy: (readonly string[])[] = [];
      const copyResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: classification(worktree),
            homeDir: home,
            main,
            plan: {
              relinkActions: [],
              reportMoves: [
                {
                  destination: join(main, relativePath),
                  identical: false,
                  relativePath,
                  source: join(worktree, relativePath),
                },
              ],
            },
            rec: recCopy,
            root,
            run: fakeRunner(() => success(), callsCopy),
            worktreeRoot: join(main, ".worktrees"),
          }),
        ),
      );
      chmodSync(join(main, "docs/reports"), 0o755);
      expect(copyResult.status).toBe("stopped");
      if (copyResult.status === "stopped") {
        expect(copyResult.failureLine.startsWith(`move-report: ${relativePath} `)).toBe(true);
        expect(copyResult.remediation).toBe(reportMain);
      }
      expect(copyResult.changed.reports).toBe(false);
      expect(recCopy.fails).toHaveLength(1);
      expect(recCopy.actions).toEqual([`move-report ${relativePath}`]);
      expect(callsCopy).toEqual([]);

      chmodSync(join(worktree, "docs/reports"), 0o555);
      const recUnlink = recorder();
      const callsUnlink: (readonly string[])[] = [];
      const unlinkResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: classification(worktree),
            homeDir: home,
            main,
            plan: {
              relinkActions: [],
              reportMoves: [
                {
                  destination: join(main, relativePath),
                  identical: false,
                  relativePath,
                  source: join(worktree, relativePath),
                },
              ],
            },
            rec: recUnlink,
            root,
            run: fakeRunner(() => success(), callsUnlink),
            worktreeRoot: join(main, ".worktrees"),
          }),
        ),
      );
      chmodSync(join(worktree, "docs/reports"), 0o755);
      expect(unlinkResult.status).toBe("stopped");
      if (unlinkResult.status === "stopped") {
        expect(unlinkResult.failureLine.startsWith(`move-report: ${relativePath} `)).toBe(true);
        expect(unlinkResult.remediation).toBe(reportWorktree);
      }
      expect(unlinkResult.changed.reports).toBe(false);
      expect(existsSync(join(main, relativePath))).toBe(true);
      expect(existsSync(join(worktree, relativePath))).toBe(true);
      expect(callsUnlink).toEqual([]);
    }),
  );

  it.effect("stops on non-force remove and delete-branch failures", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-git-fail-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      const mergedHead = "a".repeat(40);
      const removeRemediation = `inspect the worktree and rerun pnpm dev worktree --remove feat/demo --merged-head ${mergedHead}`;

      const recRemove = recorder();
      const removeResult = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: { relinkActions: [], reportMoves: [] },
              rec: recRemove,
              root,
              run: fakeRunner((args) =>
                args.includes("remove") && args.includes("worktree")
                  ? failure("remove failed\n")
                  : success(),
              ),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead },
          ),
        ),
      );
      expect(removeResult.status).toBe("stopped");
      if (removeResult.status === "stopped") {
        expect(removeResult.failureLine).toBe(
          `remove-worktree: ${worktree} remove failed`,
        );
        expect(removeResult.remediation).toBe(removeRemediation);
      }
      expect(removeResult.changed).toEqual({
        branchDeleted: false,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: false,
      });
      expect(recRemove.fails).toHaveLength(1);

      const recDelete = recorder();
      const deleteCalls: (readonly string[])[] = [];
      const deleteResult = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: { relinkActions: [], reportMoves: [] },
              rec: recDelete,
              root,
              run: fakeRunner(
                (args) =>
                  args.includes("update-ref") && args.includes("-d")
                    ? failure("branch locked\n")
                    : success(),
                deleteCalls,
              ),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead },
          ),
        ),
      );
      expect(deleteResult.status).toBe("stopped");
      if (deleteResult.status === "stopped") {
        expect(deleteResult.failureLine).toBe(
          "delete-branch: feat/demo branch locked",
        );
        expect(deleteResult.remediation).toBe(
          "delete or repair branch feat/demo after confirming merge",
        );
      }
      expect(deleteResult.changed).toEqual({
        branchDeleted: false,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: true,
      });
      expect(recDelete.fails).toHaveLength(1);
      expect(deleteCalls.map((call) => call.slice(1))).toEqual([
        ["-C", main, "worktree", "remove", worktree],
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          mergedHead,
        ],
      ]);
      expect(
        deleteCalls.some((call) => {
          const args = call.slice(1);
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );

  it.effect("handles post-delete list failure, stale prune success, and prune failure", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-prune-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      const mergedHead = "a".repeat(40);
      const baseInput = {
        classification: classification(worktree),
        homeDir: home,
        main,
        plan: { relinkActions: [], reportMoves: [] },
        root,
        worktreeRoot: join(main, ".worktrees"),
      };

      const recList = recorder();
      const listFail = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              ...baseInput,
              rec: recList,
              run: fakeRunner((args) =>
                args.includes("list") ? failure("list failed\n") : success(),
              ),
            },
            { mergedHead },
          ),
        ),
      );
      expect(listFail.status).toBe("stopped");
      if (listFail.status === "stopped") {
        expect(listFail.failureLine).toBe(
          "git worktree list --porcelain: list failed",
        );
        expect(listFail.remediation).toBe(
          "verify git is installed and the checkout is readable",
        );
      }
      expect(listFail.changed).toEqual({
        branchDeleted: true,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: true,
      });
      expect(recList.fails).toHaveLength(1);

      const recStale = recorder();
      const callsStale: (readonly string[])[] = [];
      const staleList = `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\nworktree ${worktree}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/feat/demo\n\n`;
      const pruneSuccess = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              ...baseInput,
              rec: recStale,
              run: fakeRunner((args) => {
                if (args.includes("list")) return success(staleList);
                if (args.includes("prune")) return success();
                return success();
              }, callsStale),
            },
            { mergedHead },
          ),
        ),
      );
      expect(pruneSuccess.status).toBe("removed");
      expect(pruneSuccess.changed.pruned).toBe(true);
      expect(recStale.actions).toEqual([
        `remove-worktree ${worktree}`,
        "delete-branch feat/demo",
        "prune-worktrees",
      ]);
      expect(callsStale.map((call) => call.slice(1))).toEqual([
        ["-C", main, "worktree", "remove", worktree],
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          mergedHead,
        ],
        ["-C", main, "worktree", "list", "--porcelain"],
        ["-C", main, "worktree", "prune"],
      ]);
      expect(
        callsStale.some((call) => {
          const args = call.slice(1);
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);

      const recPruneFail = recorder();
      const pruneFail = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              ...baseInput,
              rec: recPruneFail,
              run: fakeRunner((args) => {
                if (args.includes("list")) return success(staleList);
                if (args.includes("prune")) return failure("prune failed\n");
                return success();
              }),
            },
            { mergedHead },
          ),
        ),
      );
      expect(pruneFail.status).toBe("stopped");
      if (pruneFail.status === "stopped") {
        expect(pruneFail.failureLine).toBe(
          "git worktree prune: prune failed",
        );
        expect(pruneFail.remediation).toBe(
          "verify git is installed and the checkout is readable",
        );
      }
      expect(pruneFail.changed).toEqual({
        branchDeleted: true,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: true,
      });
      expect(recPruneFail.fails).toHaveLength(1);
    }),
  );

  it.effect("refuses nonregular report sources before any report action or write", () =>
    Effect.gen(function* () {
      for (const kind of ["directory", "symlink", "fifo"] as const) {
        const root = tempDir(`chris-skills-execute-nonregular-${kind}-`);
        const main = join(root, "repo");
        const worktree = join(main, ".worktrees/wt");
        const home = join(root, "home");
        mkdirSync(join(worktree, "docs/reports"), { recursive: true });
        mkdirSync(join(main, "docs/reports"), { recursive: true });
        mkdirSync(home, { recursive: true });
        const relativePath = "docs/reports/nonregular.report.json";
        const source = join(worktree, relativePath);
        const destination = join(main, relativePath);
        writeFileSync(destination, "destination\n", "utf8");
        if (kind === "directory") {
          mkdirSync(source);
        } else if (kind === "symlink") {
          const external = join(root, "external.report.json");
          writeFileSync(external, "external\n", "utf8");
          symlinkSync(external, source);
        } else {
          execFileSync("mkfifo", [source]);
        }
        const rec = recorder();
        const calls: (readonly string[])[] = [];
        const result = yield* live(
          executeWorktreeRemoval(
            executeOptions(
              {
                classification: classification(worktree),
                homeDir: home,
                main,
                plan: {
                  relinkActions: [],
                  reportMoves: [
                    {
                      destination,
                      identical: false,
                      relativePath,
                      source,
                    },
                  ],
                },
                rec,
                root,
                run: fakeRunner(() => success(), calls),
                worktreeRoot: join(main, ".worktrees"),
              },
              { mergedHead: "a".repeat(40) },
            ),
          ),
        );
        expect(result.status).toBe("stopped");
        if (result.status === "stopped") {
          expect(result.failureLine).toBe(
            `move-report: ${relativePath} source is not a regular file`,
          );
          expect(result.remediation).toBe(
            "replace the source report entry with a regular file or remove it before cleanup",
          );
        }
        expect(result.changed).toEqual({
          branchDeleted: false,
          links: false,
          pruned: false,
          reports: false,
          worktreeRemoved: false,
        });
        expect(rec.actions).toEqual([]);
        expect(rec.infos).toEqual([]);
        expect(rec.fails).toEqual([
          {
            line: `move-report: ${relativePath} source is not a regular file`,
            remediation:
              "replace the source report entry with a regular file or remove it before cleanup",
          },
        ]);
        expect(calls).toEqual([]);
        expect(readFileSync(destination, "utf8")).toBe("destination\n");
        expect(lstatSync(source, { throwIfNoEntry: false })).toBeDefined();
      }
    }),
  );

  it.effect("reports report lstat failure with reportWorktree remediation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-report-lstat-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/missing.report.json";
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: {
                relinkActions: [],
                reportMoves: [
                  {
                    destination: join(main, relativePath),
                    identical: false,
                    relativePath,
                    source: join(worktree, relativePath),
                  },
                ],
              },
              rec,
              root,
              run: fakeRunner(() => success(), calls),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead: "a".repeat(40) },
          ),
        ),
      );
      expect(result.status).toBe("stopped");
      if (result.status === "stopped") {
        expect(
          result.failureLine.startsWith(`move-report: ${relativePath} `),
        ).toBe(true);
        expect(result.remediation).toBe(
          `check permissions on ${join(worktree, "docs/reports")}`,
        );
      }
      expect(rec.actions).toEqual([]);
      expect(rec.infos).toEqual([]);
      expect(rec.fails).toHaveLength(1);
      expect(calls).toEqual([]);
      expect(result.changed.reports).toBe(false);
    }),
  );

  it.effect("uses reportMain for read, write, and verify failures", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-report-io-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/io.report.json";
      const source = join(worktree, relativePath);
      const destination = join(main, relativePath);
      const reportMain = `check permissions on ${join(main, "docs/reports")}`;
      const plan = {
        relinkActions: [],
        reportMoves: [
          {
            destination,
            identical: false,
            relativePath,
            source,
          },
        ],
      };

      writeFileSync(source, "bytes\n", "utf8");
      chmodSync(source, 0o000);
      const recRead = recorder();
      const readCalls: (readonly string[])[] = [];
      const readResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: classification(worktree),
            homeDir: home,
            main,
            plan,
            rec: recRead,
            root,
            run: fakeRunner(() => success(), readCalls),
            worktreeRoot: join(main, ".worktrees"),
          }),
        ),
      );
      chmodSync(source, 0o644);
      expect(readResult.status).toBe("stopped");
      if (readResult.status === "stopped") {
        expect(
          readResult.failureLine.startsWith(`move-report: ${relativePath} `),
        ).toBe(true);
        expect(readResult.remediation).toBe(reportMain);
      }
      expect(recRead.actions).toEqual([`move-report ${relativePath}`]);
      expect(recRead.infos).toEqual([]);
      expect(recRead.fails).toHaveLength(1);
      expect(readCalls).toEqual([]);
      expect(existsSync(destination)).toBe(false);
      expect(existsSync(source)).toBe(true);

      const recVerify = recorder();
      const verifyCalls: (readonly string[])[] = [];
      const verifyResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            fs.open(targetPath, options).pipe(
              Effect.map((file) =>
                targetPath === destination && options?.flag === "wx"
                  ? {
                      ...file,
                      writeAll: () =>
                        file.writeAll(new TextEncoder().encode("corrupted\n")),
                    }
                  : file,
              ),
            ),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: classification(worktree),
            homeDir: home,
            main,
            plan,
            rec: recVerify,
            root,
            run: fakeRunner(() => success(), verifyCalls),
            worktreeRoot: join(main, ".worktrees"),
          }),
        ),
      );
      expect(verifyResult.status).toBe("stopped");
      if (verifyResult.status === "stopped") {
        expect(verifyResult.failureLine).toBe(
          `move-report: ${relativePath} verification failed`,
        );
        expect(verifyResult.remediation).toBe(reportMain);
      }
      expect(recVerify.actions).toEqual([`move-report ${relativePath}`]);
      expect(recVerify.infos).toEqual([]);
      expect(recVerify.fails).toHaveLength(1);
      expect(verifyCalls).toEqual([]);
      expect(readFileSync(destination, "utf8")).toBe("corrupted\n");
      expect(existsSync(source)).toBe(true);
    }),
  );

  it.effect("orders multi-report moves and handles identical and nonidentical entries", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-report-order-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const first = "docs/reports/a.report.json";
      const second = "docs/reports/b.report.json";
      writeFileSync(join(worktree, first), "same\n", "utf8");
      writeFileSync(join(main, first), "same\n", "utf8");
      writeFileSync(join(worktree, second), "moved\n", "utf8");
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: {
                relinkActions: [],
                reportMoves: [
                  {
                    destination: join(main, second),
                    identical: false,
                    relativePath: second,
                    source: join(worktree, second),
                  },
                  {
                    destination: join(main, first),
                    identical: true,
                    relativePath: first,
                    source: join(worktree, first),
                  },
                ],
              },
              rec,
              root,
              run: fakeRunner(
                (args) =>
                  args.includes("list")
                    ? success(
                        `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
                      )
                    : undefined,
                calls,
              ),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead: "a".repeat(40) },
          ),
        ),
      );
      expect(result.status).toBe("removed");
      expect(result.changed.reports).toBe(true);
      expect(rec.infos).toEqual([`report ${first} already present`]);
      expect(rec.actions).toEqual([
        `move-report ${second}`,
        `remove-worktree ${worktree}`,
        "delete-branch feat/demo",
      ]);
      expect(existsSync(join(worktree, first))).toBe(false);
      expect(existsSync(join(worktree, second))).toBe(false);
      expect(readFileSync(join(main, second), "utf8")).toBe("moved\n");
      expect(readFileSync(join(main, first), "utf8")).toBe("same\n");
      expect(
        calls.some((call) => {
          const args = call.slice(1);
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );

  it.effect("requires an apply head and uses the remove merged head for compare-and-delete", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-heads-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      const mergedHead = "a".repeat(40);
      const entryHead = "b".repeat(40);

      for (const badHead of [null, "", "abc"] as const) {
        const rec = recorder();
        const calls: (readonly string[])[] = [];
        const result = yield* live(
          executeWorktreeRemoval(
            executeOptions({
              classification: classification(worktree, {
                entry: entry({ head: badHead }),
              }),
              homeDir: home,
              main,
              plan: { relinkActions: [], reportMoves: [] },
              rec,
              root,
              run: fakeRunner(() => success(), calls),
              worktreeRoot: join(main, ".worktrees"),
            }),
          ),
        );
        expect(result.status).toBe("stopped");
        if (result.status === "stopped") {
          expect(result.failureLine).toBe(
            "delete-branch: feat/demo missing expected head",
          );
          expect(result.remediation).toBe(
            "verify the worktree head and rerun pnpm dev worktree --apply",
          );
        }
        expect(result.changed).toEqual({
          branchDeleted: false,
          links: false,
          pruned: false,
          reports: false,
          worktreeRemoved: true,
        });
        expect(rec.actions).toEqual([
          `remove-worktree ${worktree}`,
          "delete-branch feat/demo",
        ]);
        expect(rec.fails).toHaveLength(1);
        expect(calls.map((call) => call.slice(1))).toEqual([
          ["-C", main, "worktree", "remove", worktree],
        ]);
      }

      const recRemove = recorder();
      const removeCalls: (readonly string[])[] = [];
      const removeResult = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree, {
                entry: entry({ head: entryHead }),
              }),
              homeDir: home,
              main,
              plan: { relinkActions: [], reportMoves: [] },
              rec: recRemove,
              root,
              run: fakeRunner(
                (args) =>
                  args.includes("list")
                    ? success(
                        `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
                      )
                    : undefined,
                removeCalls,
              ),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead },
          ),
        ),
      );
      expect(removeResult.status).toBe("removed");
      expect(removeResult.changed.branchDeleted).toBe(true);
      expect(removeCalls.map((call) => call.slice(1))).toEqual([
        ["-C", main, "worktree", "remove", worktree],
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          mergedHead,
        ],
        ["-C", main, "worktree", "list", "--porcelain"],
      ]);
      expect(
        removeCalls.some((call) => {
          const args = call.slice(1);
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );

  it.effect("reports advanced-branch compare-and-delete refusal with branch remedation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-refusal-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      const mergedHead = "a".repeat(40);
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const refusal = `fatal: cannot lock ref 'refs/heads/feat/demo': is at ${"c".repeat(40)} but expected ${mergedHead}\n`;
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions(
            {
              classification: classification(worktree),
              homeDir: home,
              main,
              plan: { relinkActions: [], reportMoves: [] },
              rec,
              root,
              run: fakeRunner(
                (args) => (args.includes("update-ref") ? failure(refusal) : success()),
                calls,
              ),
              worktreeRoot: join(main, ".worktrees"),
            },
            { mergedHead },
          ),
        ),
      );
      expect(result.status).toBe("stopped");
      if (result.status === "stopped") {
        expect(result.failureLine).toBe(
          `delete-branch: feat/demo fatal: cannot lock ref 'refs/heads/feat/demo': is at ${"c".repeat(40)} but expected ${mergedHead}`,
        );
        expect(result.remediation).toBe(
          "delete or repair branch feat/demo after confirming merge",
        );
      }
      expect(result.changed).toEqual({
        branchDeleted: false,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: true,
      });
      expect(rec.fails).toHaveLength(1);
      expect(calls.map((call) => call.slice(1))).toEqual([
        ["-C", main, "worktree", "remove", worktree],
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          mergedHead,
        ],
      ]);
    }),
  );
});

function executeReportFixture(prefix: string) {
  const root = tempDir(prefix);
  const main = join(root, "repo");
  const worktree = join(main, ".worktrees/wt");
  const home = join(root, "home");
  mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
  mkdirSync(join(main, "docs", "reports"), { recursive: true });
  mkdirSync(home, { recursive: true });
  const relativePath = "docs/reports/r.report.json";
  const source = join(worktree, relativePath);
  const destination = join(main, relativePath);
  const mainReports = join(main, "docs", "reports");
  const worktreeReports = join(worktree, "docs", "reports");
  const reportMain = `check permissions on ${shellQuote(mainReports)}`;
  const reportWorktree = `check permissions on ${shellQuote(worktreeReports)}`;
  const collision = `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`;
  const makePlan = (identical: boolean): WorktreeRemovalPlan => ({
    relinkActions: [],
    reportMoves: [
      reportMove(relativePath, source, destination, identical),
    ],
  });
  const run = (calls: (readonly string[])[] = []) =>
    fakeRunner(
      (args) =>
        args.includes("list")
          ? success(
              `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
            )
          : undefined,
      calls,
    );
  return {
    classificationValue: classification(worktree),
    collision,
    destination,
    home,
    main,
    mainReports,
    makePlan,
    relativePath,
    reportMain,
    reportWorktree,
    root,
    run,
    source,
    worktree,
    worktreeReports,
  };
}

function noncanonicalFixture(
  setup: "existing-different" | "missing" | "real" | "symlink",
) {
  const root = tempDir("chris-skills-noncanonical-");
  const home = join(root, "home");
  mkdirSync(home, { recursive: true });
  const outsideDir = join(root, "outside-reports");
  mkdirSync(outsideDir, { recursive: true });
  const repo = join(root, "repo");
  mkdirSync(join(repo, ".worktrees/wt/docs/reports"), { recursive: true });
  writeFileSync(
    join(repo, ".worktrees/wt/docs/reports/r.report.json"),
    "r\n",
    "utf8",
  );
  const realMain = realpathSync(repo);
  const mainLink = join(root, "main");
  symlinkSync(realMain, mainLink, "dir");
  if (setup === "symlink") {
    mkdirSync(join(realMain, "docs"), { recursive: true });
    symlinkSync(outsideDir, join(realMain, "docs", "reports"), "dir");
  } else if (setup === "real" || setup === "existing-different") {
    mkdirSync(join(realMain, "docs", "reports"), { recursive: true });
  }
  if (setup === "existing-different") {
    writeFileSync(
      join(realMain, "docs", "reports", "r.report.json"),
      "different\n",
      "utf8",
    );
  }
  const canonicalWorktree = join(realMain, ".worktrees/wt");
  const relativePath = "docs/reports/r.report.json";
  const candidate = {
    canonicalPath: canonicalWorktree,
    reports: [relativePath],
  };
  const classificationValue: ClassifiedWorktree = {
    branch: "feat/x",
    canonicalPath: canonicalWorktree,
    entry: entry({
      branch: "feat/x",
      detached: false,
      head: "a".repeat(40),
      locked: false,
      lockReason: null,
      path: canonicalWorktree,
      prunable: false,
      prunableReason: null,
    }),
    failureReason: null,
    merged: true,
    reports: [relativePath],
    skipReason: null,
    tracked: 0,
    unrelated: 0,
  };
  return {
    candidate,
    canonicalWorktree,
    classificationValue,
    home,
    mainLink,
    outsideDir,
    realMain,
    relativePath,
    root,
  };
}

function reportMove(
  relativePath: string,
  source: string,
  destination: string,
  identical: boolean,
): WorktreeReportMove {
  return { destination, identical, relativePath, source };
}

describe("executeWorktreeRemoval report safety", () => {
  it.effect("validates the reports directory before relinks and report moves", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-execute-invalid-reports-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      const outside = join(root, "outside");
      mkdirSync(join(worktree, "docs", "reports"), { recursive: true });
      mkdirSync(join(main, "docs"), { recursive: true });
      mkdirSync(outside, { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/r.report.json";
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      symlinkSync(outside, join(main, "docs", "reports"), "dir");
      const linkTarget = join(root, "link-target");
      mkdirSync(linkTarget, { recursive: true });
      const linkPath = join(home, "alpha-link");
      symlinkSync(linkTarget, linkPath, "dir");
      const reportsPath = join(main, "docs", "reports");
      const failureLine = `report-directory: ${shellQuote(reportsPath)} symlink component`;
      const remediation = `replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`;
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const result = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: classification(worktree),
            homeDir: home,
            main,
            plan: {
              relinkActions: [
                relinkAction({
                  linkPath,
                  worktreePath: worktree,
                }),
              ],
              reportMoves: [
                reportMove(
                  relativePath,
                  join(worktree, relativePath),
                  join(main, relativePath),
                  false,
                ),
              ],
            },
            rec,
            root,
            run: fakeRunner(() => success(), calls),
            worktreeRoot: join(main, ".worktrees"),
          }),
        ),
      );
      expect(result).toEqual({
        changed: {
          branchDeleted: false,
          links: false,
          pruned: false,
          reports: false,
          worktreeRemoved: false,
        },
        failureLine,
        remediation,
        status: "stopped",
      });
      expect(rec.actions).toEqual([]);
      expect(rec.infos).toEqual([]);
      expect(rec.fails).toEqual([{ line: failureLine, remediation }]);
      expect(calls).toEqual([]);
      expect(readlinkSync(linkPath)).toBe(linkTarget);
      expect(existsSync(join(main, relativePath))).toBe(false);
      expect(existsSync(join(worktree, relativePath))).toBe(true);
      expect(readdirSync(outside)).toEqual([]);
    }),
  );

  it.effect("refuses identical destination collisions without info, action, or unlink", () =>
    Effect.gen(function* () {
      for (const kind of ["missing", "directory", "symlink", "different"] as const) {
        const fixture = executeReportFixture(
          `chris-skills-execute-identical-${kind}-`,
        );
        writeFileSync(fixture.source, "same\n", "utf8");
        let external: null | string = null;
        if (kind === "directory") {
          mkdirSync(fixture.destination);
        } else if (kind === "symlink") {
          external = join(fixture.root, "external.report.json");
          writeFileSync(external, "same\n", "utf8");
          symlinkSync(external, fixture.destination);
        } else if (kind === "different") {
          writeFileSync(fixture.destination, "different\n", "utf8");
        }
        const rec = recorder();
        const calls: (readonly string[])[] = [];
        const result = yield* live(
          executeWorktreeRemoval(
            executeOptions({
              classification: fixture.classificationValue,
              homeDir: fixture.home,
              main: fixture.main,
              plan: fixture.makePlan(true),
              rec,
              root: fixture.root,
              run: fixture.run(calls),
              worktreeRoot: join(fixture.main, ".worktrees"),
            }),
          ),
        );
        expect(result.status).toBe("stopped");
        if (result.status === "stopped") {
          expect(result.failureLine).toBe(
            `report-collision: ${fixture.relativePath}`,
          );
          expect(result.remediation).toBe(fixture.collision);
        }
        expect(result.changed).toEqual({
          branchDeleted: false,
          links: false,
          pruned: false,
          reports: false,
          worktreeRemoved: false,
        });
        expect(rec.actions).toEqual([]);
        expect(rec.infos).toEqual([]);
        expect(rec.fails).toEqual([
          {
            line: `report-collision: ${fixture.relativePath}`,
            remediation: fixture.collision,
          },
        ]);
        expect(calls).toEqual([]);
        expect(existsSync(fixture.source)).toBe(true);
        if (kind === "missing") {
          expect(existsSync(fixture.destination)).toBe(false);
        } else if (kind === "directory") {
          expect(lstatSync(fixture.destination).isDirectory()).toBe(true);
        } else if (kind === "symlink" && external !== null) {
          expect(readlinkSync(fixture.destination)).toBe(external);
        } else {
          expect(readFileSync(fixture.destination, "utf8")).toBe("different\n");
        }
      }
    }),
  );

  it.effect("maps identical lstat/read failures and checks destination before reading source", () =>
    Effect.gen(function* () {
      const lstatFixture = executeReportFixture("chris-skills-execute-identical-lstat-");
      writeFileSync(lstatFixture.source, "same\n", "utf8");
      writeFileSync(lstatFixture.destination, "same\n", "utf8");
      const lstatError = platformError(
        "lstat",
        lstatFixture.destination,
        "destination lstat denied",
      );
      const recLstat = recorder();
      const lstatResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === lstatFixture.destination
              ? Effect.fail(lstatError)
              : fs.lstat(targetPath),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: lstatFixture.classificationValue,
            homeDir: lstatFixture.home,
            main: lstatFixture.main,
            plan: lstatFixture.makePlan(true),
            rec: recLstat,
            root: lstatFixture.root,
            run: lstatFixture.run(),
            worktreeRoot: join(lstatFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(lstatResult.status).toBe("stopped");
      if (lstatResult.status === "stopped") {
        expect(lstatResult.failureLine).toBe(
          `move-report: ${lstatFixture.relativePath} ${lstatError.message}`,
        );
        expect(lstatResult.remediation).toBe(lstatFixture.reportMain);
      }
      expect(lstatResult.changed).toEqual({
        branchDeleted: false,
        links: false,
        pruned: false,
        reports: false,
        worktreeRemoved: false,
      });
      expect(recLstat.actions).toEqual([]);
      expect(recLstat.infos).toEqual([]);
      expect(existsSync(lstatFixture.source)).toBe(true);

      const readFixture = executeReportFixture("chris-skills-execute-identical-read-");
      writeFileSync(readFixture.source, "same\n", "utf8");
      writeFileSync(readFixture.destination, "same\n", "utf8");
      const readError = platformError(
        "open",
        readFixture.destination,
        "destination read denied",
      );
      const recRead = recorder();
      const readResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            targetPath === readFixture.destination && options?.flag === "r"
              ? Effect.fail(readError)
              : fs.open(targetPath, options),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: readFixture.classificationValue,
            homeDir: readFixture.home,
            main: readFixture.main,
            plan: readFixture.makePlan(true),
            rec: recRead,
            root: readFixture.root,
            run: readFixture.run(),
            worktreeRoot: join(readFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(readResult.status).toBe("stopped");
      if (readResult.status === "stopped") {
        expect(readResult.failureLine).toBe(
          `move-report: ${readFixture.relativePath} ${readError.message}`,
        );
        expect(readResult.remediation).toBe(readFixture.reportMain);
      }
      expect(recRead.actions).toEqual([]);
      expect(recRead.infos).toEqual([]);
      expect(existsSync(readFixture.source)).toBe(true);
      expect(readFileSync(readFixture.destination, "utf8")).toBe("same\n");

      const combined = executeReportFixture("chris-skills-execute-identical-combined-");
      writeFileSync(combined.source, "same\n", "utf8");
      mkdirSync(combined.destination);
      chmodSync(combined.source, 0o000);
      const recCombined = recorder();
      const opens: string[] = [];
      const combinedResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            opens.push(targetPath);
            return fs.open(targetPath, options);
          },
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: combined.classificationValue,
            homeDir: combined.home,
            main: combined.main,
            plan: combined.makePlan(true),
            rec: recCombined,
            root: combined.root,
            run: combined.run(),
            worktreeRoot: join(combined.main, ".worktrees"),
          }),
        ),
      );
      chmodSync(combined.source, 0o644);
      expect(combinedResult.status).toBe("stopped");
      if (combinedResult.status === "stopped") {
        expect(combinedResult.failureLine).toBe(
          `report-collision: ${combined.relativePath}`,
        );
        expect(combinedResult.remediation).toBe(combined.collision);
      }
      expect(opens).toEqual([]);
      expect(recCombined.actions).toEqual([]);
      expect(recCombined.infos).toEqual([]);
      expect(existsSync(combined.source)).toBe(true);
      expect(lstatSync(combined.destination).isDirectory()).toBe(true);
    }),
  );

  it.effect("handles nonidentical source read errors and destination AlreadyExists nonregular entries", () =>
    Effect.gen(function* () {
      const unreadable = executeReportFixture("chris-skills-execute-nonident-unreadable-");
      writeFileSync(unreadable.source, "bytes\n", "utf8");
      chmodSync(unreadable.source, 0o000);
      mkdirSync(unreadable.destination);
      const recUnreadable = recorder();
      const callsUnreadable: (readonly string[])[] = [];
      const unreadableResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: unreadable.classificationValue,
            homeDir: unreadable.home,
            main: unreadable.main,
            plan: unreadable.makePlan(false),
            rec: recUnreadable,
            root: unreadable.root,
            run: unreadable.run(callsUnreadable),
            worktreeRoot: join(unreadable.main, ".worktrees"),
          }),
        ),
      );
      chmodSync(unreadable.source, 0o644);
      expect(unreadableResult.status).toBe("stopped");
      if (unreadableResult.status === "stopped") {
        expect(
          unreadableResult.failureLine.startsWith(
            `move-report: ${unreadable.relativePath} `,
          ),
        ).toBe(true);
        expect(unreadableResult.remediation).toBe(unreadable.reportMain);
      }
      expect(recUnreadable.actions).toEqual([
        `move-report ${unreadable.relativePath}`,
      ]);
      expect(recUnreadable.infos).toEqual([]);
      expect(recUnreadable.fails).toHaveLength(1);
      expect(callsUnreadable).toEqual([]);
      expect(lstatSync(unreadable.destination).isDirectory()).toBe(true);
      expect(existsSync(unreadable.source)).toBe(true);

      for (const kind of ["directory", "symlink"] as const) {
        const fixture = executeReportFixture(
          `chris-skills-execute-already-nonregular-${kind}-`,
        );
        writeFileSync(fixture.source, "bytes\n", "utf8");
        let external: null | string = null;
        if (kind === "directory") {
          mkdirSync(fixture.destination);
        } else {
          external = join(fixture.root, "external.report.json");
          writeFileSync(external, "external\n", "utf8");
          symlinkSync(external, fixture.destination);
        }
        const alreadyExists = platformError(
          "open",
          fixture.destination,
          "already exists",
          "AlreadyExists",
        );
        const rec = recorder();
        const calls: (readonly string[])[] = [];
        const result = yield* liveWithFileSystem(
          (fs) => ({
            ...fs,
            open: (targetPath, options) =>
              targetPath === fixture.destination && options?.flag === "wx"
                ? Effect.fail(alreadyExists)
                : fs.open(targetPath, options),
          }),
          executeWorktreeRemoval(
            executeOptions({
              classification: fixture.classificationValue,
              homeDir: fixture.home,
              main: fixture.main,
              plan: fixture.makePlan(false),
              rec,
              root: fixture.root,
              run: fixture.run(calls),
              worktreeRoot: join(fixture.main, ".worktrees"),
            }),
          ),
        );
        expect(result.status).toBe("stopped");
        if (result.status === "stopped") {
          expect(result.failureLine).toBe(
            `report-collision: ${fixture.relativePath}`,
          );
          expect(result.remediation).toBe(fixture.collision);
        }
        expect(rec.actions).toEqual([`move-report ${fixture.relativePath}`]);
        expect(rec.infos).toEqual([]);
        expect(rec.fails).toEqual([
          {
            line: `report-collision: ${fixture.relativePath}`,
            remediation: fixture.collision,
          },
        ]);
        expect(calls).toEqual([]);
        expect(existsSync(fixture.source)).toBe(true);
        if (kind === "directory") {
          expect(lstatSync(fixture.destination).isDirectory()).toBe(true);
        } else if (external !== null) {
          expect(readlinkSync(fixture.destination)).toBe(external);
          expect(readFileSync(external, "utf8")).toBe("external\n");
        }
      }

      const readErrorFixture = executeReportFixture(
        "chris-skills-execute-already-read-error-",
      );
      writeFileSync(readErrorFixture.source, "bytes\n", "utf8");
      writeFileSync(readErrorFixture.destination, "same\n", "utf8");
      const alreadyExists = platformError(
        "open",
        readErrorFixture.destination,
        "already exists",
        "AlreadyExists",
      );
      const readDenied = platformError(
        "open",
        readErrorFixture.destination,
        "existing read denied",
      );
      const recReadError = recorder();
      const readErrorResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            if (targetPath === readErrorFixture.destination) {
              if (options?.flag === "wx") return Effect.fail(alreadyExists);
              if (options?.flag === "r") return Effect.fail(readDenied);
            }
            return fs.open(targetPath, options);
          },
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: readErrorFixture.classificationValue,
            homeDir: readErrorFixture.home,
            main: readErrorFixture.main,
            plan: readErrorFixture.makePlan(false),
            rec: recReadError,
            root: readErrorFixture.root,
            run: readErrorFixture.run(),
            worktreeRoot: join(readErrorFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(readErrorResult.status).toBe("stopped");
      if (readErrorResult.status === "stopped") {
        expect(readErrorResult.failureLine).toBe(
          `move-report: ${readErrorFixture.relativePath} ${readDenied.message}`,
        );
        expect(readErrorResult.remediation).toBe(readErrorFixture.reportMain);
      }
      expect(recReadError.actions).toEqual([
        `move-report ${readErrorFixture.relativePath}`,
      ]);
      expect(recReadError.infos).toEqual([]);
      expect(existsSync(readErrorFixture.source)).toBe(true);
      expect(readFileSync(readErrorFixture.destination, "utf8")).toBe("same\n");
    }),
  );

  it.effect("handles AlreadyExists comparisons and races", () =>
    Effect.gen(function* () {
      const different = executeReportFixture("chris-skills-execute-already-different-");
      writeFileSync(different.source, "new\n", "utf8");
      writeFileSync(different.destination, "old\n", "utf8");
      const recDifferent = recorder();
      const differentResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: different.classificationValue,
            homeDir: different.home,
            main: different.main,
            plan: different.makePlan(false),
            rec: recDifferent,
            root: different.root,
            run: different.run(),
            worktreeRoot: join(different.main, ".worktrees"),
          }),
        ),
      );
      expect(differentResult.status).toBe("stopped");
      if (differentResult.status === "stopped") {
        expect(differentResult.failureLine).toBe(
          `report-collision: ${different.relativePath}`,
        );
        expect(differentResult.remediation).toBe(different.collision);
      }
      expect(recDifferent.actions).toEqual([
        `move-report ${different.relativePath}`,
      ]);
      expect(recDifferent.infos).toEqual([]);
      expect(existsSync(different.source)).toBe(true);
      expect(readFileSync(different.destination, "utf8")).toBe("old\n");

      const same = executeReportFixture("chris-skills-execute-already-same-");
      writeFileSync(same.source, "same\n", "utf8");
      writeFileSync(same.destination, "same\n", "utf8");
      const recSame = recorder();
      const sameCalls: (readonly string[])[] = [];
      const sameResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: same.classificationValue,
            homeDir: same.home,
            main: same.main,
            plan: same.makePlan(false),
            rec: recSame,
            root: same.root,
            run: same.run(sameCalls),
            worktreeRoot: join(same.main, ".worktrees"),
          }),
        ),
      );
      expect(sameResult).toEqual({
        changed: {
          branchDeleted: true,
          links: false,
          pruned: false,
          reports: true,
          worktreeRemoved: true,
        },
        status: "removed",
      });
      expect(recSame.actions).toEqual([
        `move-report ${same.relativePath}`,
        `remove-worktree ${same.worktree}`,
        "delete-branch feat/demo",
      ]);
      expect(recSame.infos).toEqual([
        `report ${same.relativePath} already present`,
      ]);
      expect(recSame.fails).toEqual([]);
      expect(existsSync(same.source)).toBe(false);
      expect(readFileSync(same.destination, "utf8")).toBe("same\n");

      for (const race of ["same", "different"] as const) {
        const fixture = executeReportFixture(
          `chris-skills-execute-already-race-${race}-`,
        );
        const sourceBytes = race === "same" ? "same\n" : "worktree\n";
        const raceBytes = race === "same" ? "same\n" : "different\n";
        writeFileSync(fixture.source, sourceBytes, "utf8");
        const alreadyExists = platformError(
          "open",
          fixture.destination,
          "already exists",
          "AlreadyExists",
        );
        const rec = recorder();
        const calls: (readonly string[])[] = [];
        const result = yield* liveWithFileSystem(
          (fs) => ({
            ...fs,
            open: (targetPath, options) => {
              if (
                targetPath === fixture.destination &&
                options?.flag === "wx"
              ) {
                writeFileSync(fixture.destination, raceBytes, "utf8");
                return Effect.fail(alreadyExists);
              }
              return fs.open(targetPath, options);
            },
          }),
          executeWorktreeRemoval(
            executeOptions({
              classification: fixture.classificationValue,
              homeDir: fixture.home,
              main: fixture.main,
              plan: fixture.makePlan(false),
              rec,
              root: fixture.root,
              run: fixture.run(calls),
              worktreeRoot: join(fixture.main, ".worktrees"),
            }),
          ),
        );
        if (race === "same") {
          expect(result.status).toBe("removed");
          expect(result.changed.reports).toBe(true);
          expect(rec.actions).toEqual([
            `move-report ${fixture.relativePath}`,
            `remove-worktree ${fixture.worktree}`,
            "delete-branch feat/demo",
          ]);
          expect(rec.infos).toEqual([
            `report ${fixture.relativePath} already present`,
          ]);
          expect(existsSync(fixture.source)).toBe(false);
          expect(readFileSync(fixture.destination, "utf8")).toBe(raceBytes);
        } else {
          expect(result.status).toBe("stopped");
          if (result.status === "stopped") {
            expect(result.failureLine).toBe(
              `report-collision: ${fixture.relativePath}`,
            );
            expect(result.remediation).toBe(fixture.collision);
          }
          expect(rec.actions).toEqual([
            `move-report ${fixture.relativePath}`,
          ]);
          expect(rec.infos).toEqual([]);
          expect(existsSync(fixture.source)).toBe(true);
          expect(readFileSync(fixture.destination, "utf8")).toBe(raceBytes);
        }
      }
    }),
  );

  it.effect("maps makeDirectory and write failures with cleanup semantics", () =>
    Effect.gen(function* () {
      const makeDirFixture = executeReportFixture(
        "chris-skills-execute-makedir-fail-",
      );
      writeFileSync(makeDirFixture.source, "bytes\n", "utf8");
      const makeDirError = platformError(
        "makeDirectory",
        makeDirFixture.mainReports,
        "make directory denied",
      );
      const recMakeDir = recorder();
      const callsMakeDir: (readonly string[])[] = [];
      const makeDirResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          makeDirectory: (targetPath, options) =>
            targetPath === makeDirFixture.mainReports
              ? Effect.fail(makeDirError)
              : fs.makeDirectory(targetPath, options),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: makeDirFixture.classificationValue,
            homeDir: makeDirFixture.home,
            main: makeDirFixture.main,
            plan: makeDirFixture.makePlan(false),
            rec: recMakeDir,
            root: makeDirFixture.root,
            run: makeDirFixture.run(callsMakeDir),
            worktreeRoot: join(makeDirFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(makeDirResult.status).toBe("stopped");
      if (makeDirResult.status === "stopped") {
        expect(makeDirResult.failureLine).toBe(
          `move-report: ${makeDirFixture.relativePath} ${makeDirError.message}`,
        );
        expect(makeDirResult.remediation).toBe(makeDirFixture.reportMain);
      }
      expect(recMakeDir.actions).toEqual([
        `move-report ${makeDirFixture.relativePath}`,
      ]);
      expect(recMakeDir.infos).toEqual([]);
      expect(existsSync(makeDirFixture.destination)).toBe(false);
      expect(existsSync(makeDirFixture.source)).toBe(true);
      expect(callsMakeDir).toEqual([]);

      const writeFixture = executeReportFixture("chris-skills-execute-write-fail-");
      writeFileSync(writeFixture.source, "bytes\n", "utf8");
      const writeError = platformError(
        "writeAll",
        writeFixture.destination,
        "write denied",
      );
      const recWrite = recorder();
      const writeOpens: { flag: string | undefined; path: string }[] = [];
      const writeResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            writeOpens.push({ flag: options?.flag, path: targetPath });
            if (targetPath === writeFixture.destination && options?.flag === "wx") {
              return fs.open(targetPath, options).pipe(
                Effect.map((file) => ({
                  ...file,
                  writeAll: () => Effect.fail(writeError),
                })),
              );
            }
            return fs.open(targetPath, options);
          },
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: writeFixture.classificationValue,
            homeDir: writeFixture.home,
            main: writeFixture.main,
            plan: writeFixture.makePlan(false),
            rec: recWrite,
            root: writeFixture.root,
            run: writeFixture.run(),
            worktreeRoot: join(writeFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(writeResult.status).toBe("stopped");
      if (writeResult.status === "stopped") {
        expect(writeResult.failureLine).toBe(
          `move-report: ${writeFixture.relativePath} ${writeError.message}`,
        );
        expect(writeResult.remediation).toBe(writeFixture.reportMain);
      }
      expect(recWrite.actions).toEqual([
        `move-report ${writeFixture.relativePath}`,
      ]);
      expect(recWrite.infos).toEqual([]);
      expect(existsSync(writeFixture.destination)).toBe(false);
      expect(existsSync(writeFixture.source)).toBe(true);
      expect(
        writeOpens.some(
          (open) =>
            open.path === writeFixture.destination && open.flag === "r",
        ),
      ).toBe(false);

      const cleanupFixture = executeReportFixture(
        "chris-skills-execute-write-cleanup-fail-",
      );
      writeFileSync(cleanupFixture.source, "bytes\n", "utf8");
      const cleanupWriteError = platformError(
        "writeAll",
        cleanupFixture.destination,
        "write denied",
      );
      const cleanupError = platformError(
        "remove",
        cleanupFixture.destination,
        "cleanup denied",
      );
      const recCleanup = recorder();
      const cleanupOpens: { flag: string | undefined; path: string }[] = [];
      const cleanupResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            cleanupOpens.push({ flag: options?.flag, path: targetPath });
            if (
              targetPath === cleanupFixture.destination &&
              options?.flag === "wx"
            ) {
              return fs.open(targetPath, options).pipe(
                Effect.map((file) => ({
                  ...file,
                  writeAll: () => Effect.fail(cleanupWriteError),
                })),
              );
            }
            return fs.open(targetPath, options);
          },
          remove: (targetPath, options) =>
            targetPath === cleanupFixture.destination
              ? Effect.fail(cleanupError)
              : fs.remove(targetPath, options),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: cleanupFixture.classificationValue,
            homeDir: cleanupFixture.home,
            main: cleanupFixture.main,
            plan: cleanupFixture.makePlan(false),
            rec: recCleanup,
            root: cleanupFixture.root,
            run: cleanupFixture.run(),
            worktreeRoot: join(cleanupFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(cleanupResult.status).toBe("stopped");
      if (cleanupResult.status === "stopped") {
        expect(cleanupResult.failureLine).toBe(
          `move-report: ${cleanupFixture.relativePath} ${cleanupWriteError.message}; cleanup failed: ${cleanupError.message}`,
        );
        expect(cleanupResult.remediation).toBe(cleanupFixture.reportMain);
      }
      expect(recCleanup.actions).toEqual([
        `move-report ${cleanupFixture.relativePath}`,
      ]);
      expect(recCleanup.infos).toEqual([]);
      expect(existsSync(cleanupFixture.destination)).toBe(true);
      expect(existsSync(cleanupFixture.source)).toBe(true);
      expect(
        cleanupOpens.some(
          (open) =>
            open.path === cleanupFixture.destination && open.flag === "r",
        ),
      ).toBe(false);
    }),
  );

  it.effect("maps verification lstat and read failures without unlinking sources", () =>
    Effect.gen(function* () {
      const lstatNotFoundFixture = executeReportFixture(
        "chris-skills-execute-verify-lstat-missing-",
      );
      writeFileSync(lstatNotFoundFixture.source, "bytes\n", "utf8");
      const notFound = platformError(
        "lstat",
        lstatNotFoundFixture.destination,
        "missing after write",
        "NotFound",
      );
      const recNotFound = recorder();
      const notFoundResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === lstatNotFoundFixture.destination
              ? Effect.fail(notFound)
              : fs.lstat(targetPath),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: lstatNotFoundFixture.classificationValue,
            homeDir: lstatNotFoundFixture.home,
            main: lstatNotFoundFixture.main,
            plan: lstatNotFoundFixture.makePlan(false),
            rec: recNotFound,
            root: lstatNotFoundFixture.root,
            run: lstatNotFoundFixture.run(),
            worktreeRoot: join(lstatNotFoundFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(notFoundResult.status).toBe("stopped");
      if (notFoundResult.status === "stopped") {
        expect(notFoundResult.failureLine).toBe(
          `move-report: ${lstatNotFoundFixture.relativePath} verification failed`,
        );
        expect(notFoundResult.remediation).toBe(lstatNotFoundFixture.reportMain);
      }
      expect(recNotFound.actions).toEqual([
        `move-report ${lstatNotFoundFixture.relativePath}`,
      ]);
      expect(recNotFound.infos).toEqual([]);
      expect(existsSync(lstatNotFoundFixture.source)).toBe(true);
      expect(readFileSync(lstatNotFoundFixture.destination, "utf8")).toBe("bytes\n");

      const lstatErrorFixture = executeReportFixture(
        "chris-skills-execute-verify-lstat-error-",
      );
      writeFileSync(lstatErrorFixture.source, "bytes\n", "utf8");
      const lstatError = platformError(
        "lstat",
        lstatErrorFixture.destination,
        "verify lstat denied",
      );
      const recLstatError = recorder();
      const lstatErrorResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === lstatErrorFixture.destination
              ? Effect.fail(lstatError)
              : fs.lstat(targetPath),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: lstatErrorFixture.classificationValue,
            homeDir: lstatErrorFixture.home,
            main: lstatErrorFixture.main,
            plan: lstatErrorFixture.makePlan(false),
            rec: recLstatError,
            root: lstatErrorFixture.root,
            run: lstatErrorFixture.run(),
            worktreeRoot: join(lstatErrorFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(lstatErrorResult.status).toBe("stopped");
      if (lstatErrorResult.status === "stopped") {
        expect(lstatErrorResult.failureLine).toBe(
          `move-report: ${lstatErrorFixture.relativePath} ${lstatError.message}`,
        );
        expect(lstatErrorResult.remediation).toBe(lstatErrorFixture.reportMain);
      }
      expect(recLstatError.infos).toEqual([]);
      expect(existsSync(lstatErrorFixture.source)).toBe(true);
      expect(readFileSync(lstatErrorFixture.destination, "utf8")).toBe("bytes\n");

      const readErrorFixture = executeReportFixture(
        "chris-skills-execute-verify-read-error-",
      );
      writeFileSync(readErrorFixture.source, "bytes\n", "utf8");
      const readError = platformError(
        "open",
        readErrorFixture.destination,
        "verify read denied",
      );
      const recReadError = recorder();
      const readErrorResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            targetPath === readErrorFixture.destination && options?.flag === "r"
              ? Effect.fail(readError)
              : fs.open(targetPath, options),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: readErrorFixture.classificationValue,
            homeDir: readErrorFixture.home,
            main: readErrorFixture.main,
            plan: readErrorFixture.makePlan(false),
            rec: recReadError,
            root: readErrorFixture.root,
            run: readErrorFixture.run(),
            worktreeRoot: join(readErrorFixture.main, ".worktrees"),
          }),
        ),
      );
      expect(readErrorResult.status).toBe("stopped");
      if (readErrorResult.status === "stopped") {
        expect(readErrorResult.failureLine).toBe(
          `move-report: ${readErrorFixture.relativePath} ${readError.message}`,
        );
        expect(readErrorResult.remediation).toBe(readErrorFixture.reportMain);
      }
      expect(recReadError.actions).toEqual([
        `move-report ${readErrorFixture.relativePath}`,
      ]);
      expect(recReadError.infos).toEqual([]);
      expect(existsSync(readErrorFixture.source)).toBe(true);
      expect(readFileSync(readErrorFixture.destination, "utf8")).toBe("bytes\n");
    }),
  );

  it.effect("uses exclusive no-follow opens and handle writes without writeFile", () =>
    Effect.gen(function* () {
      const fixture = executeReportFixture("chris-skills-execute-exclusive-");
      writeFileSync(fixture.source, "bytes\n", "utf8");
      const rec = recorder();
      const calls: (readonly string[])[] = [];
      const opens: {
        flag: string | undefined;
        mode: number | undefined;
        noFollow: boolean | undefined;
        path: string;
      }[] = [];
      const writes: Uint8Array[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            opens.push({
              flag: options?.flag,
              mode: options?.mode,
              noFollow: options?.noFollow,
              path: targetPath,
            });
            return fs.open(targetPath, options).pipe(
              Effect.map((file) =>
                options?.flag === "wx"
                  ? {
                      ...file,
                      writeAll: (bytes: Uint8Array) => {
                        writes.push(bytes);
                        return file.writeAll(bytes);
                      },
                    }
                  : file,
              ),
            );
          },
          writeFile: (targetPath) =>
            Effect.fail(
              platformError(
                "writeFile",
                targetPath,
                "writeFile should not be used",
              ),
            ),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: fixture.classificationValue,
            homeDir: fixture.home,
            main: fixture.main,
            plan: fixture.makePlan(false),
            rec,
            root: fixture.root,
            run: fixture.run(calls),
            worktreeRoot: join(fixture.main, ".worktrees"),
          }),
        ),
      );
      expect(result).toEqual({
        changed: {
          branchDeleted: true,
          links: false,
          pruned: false,
          reports: true,
          worktreeRemoved: true,
        },
        status: "removed",
      });
      expect(rec.actions).toEqual([
        `move-report ${fixture.relativePath}`,
        `remove-worktree ${fixture.worktree}`,
        "delete-branch feat/demo",
      ]);
      expect(rec.fails).toEqual([]);
      expect(opens).toEqual([
        { flag: "r", mode: undefined, noFollow: true, path: fixture.source },
        {
          flag: "wx",
          mode: 0o644,
          noFollow: true,
          path: fixture.destination,
        },
        {
          flag: "r",
          mode: undefined,
          noFollow: true,
          path: fixture.destination,
        },
      ]);
      expect(writes).toHaveLength(1);
      expect(Array.from(writes[0] ?? new Uint8Array())).toEqual(
        Array.from(new TextEncoder().encode("bytes\n")),
      );
      expect(readFileSync(fixture.destination, "utf8")).toBe("bytes\n");
      expect(existsSync(fixture.source)).toBe(false);
    }),
  );
});

describe("noncanonical mainCheckout", () => {
  it.effect("handles symlinked noncanonical mainCheckout canonically", () =>
    Effect.gen(function* () {
      const real = noncanonicalFixture("real");
      expect(
        yield* live(validateReportsDirectory(real.mainLink)),
      ).toEqual({
        mainCheckout: real.realMain,
        ok: true,
        path: join(real.realMain, "docs", "reports"),
      });

      const symlink = noncanonicalFixture("symlink");
      expect(
        yield* live(validateReportsDirectory(symlink.mainLink)),
      ).toEqual({
        ok: false,
        reason: "symlink component",
        reportPath: join(symlink.realMain, "docs", "reports"),
      });

      const missing = noncanonicalFixture("missing");
      const planned = yield* live(
        planReportMoves({
          candidates: [missing.candidate],
          mainCheckout: missing.mainLink,
        }),
      );
      expect(planned).toEqual({
        byCandidate: [
          {
            canonicalPath: missing.canonicalWorktree,
            failures: [],
            moves: [
              {
                destination: join(missing.realMain, missing.relativePath),
                identical: false,
                relativePath: missing.relativePath,
                source: join(
                  missing.realMain,
                  ".worktrees/wt",
                  missing.relativePath,
                ),
              },
            ],
          },
        ],
        mainCheckout: missing.realMain,
        ok: true,
        reportsPath: join(missing.realMain, "docs", "reports"),
      });
      expect(existsSync(join(missing.realMain, "docs"))).toBe(false);

      const invalidPlan = yield* live(
        planReportMoves({
          candidates: [symlink.candidate],
          mainCheckout: symlink.mainLink,
        }),
      );
      expect(invalidPlan).toEqual({
        byCandidate: [],
        ok: false,
        reportsDirectoryFailure: {
          line: `report-directory: ${shellQuote(join(symlink.realMain, "docs", "reports"))} symlink component`,
          remediation: `replace ${shellQuote(join(symlink.realMain, "docs", "reports"))} with a real directory inside the main checkout`,
        },
      });

      const existing = noncanonicalFixture("existing-different");
      const collision = `resolve the conflicting report in ${shellQuote(join(existing.realMain, "docs", "reports"))} before cleanup`;
      const existingPlan = yield* live(
        planReportMoves({
          candidates: [existing.candidate],
          mainCheckout: existing.mainLink,
        }),
      );
      expect(existingPlan).toEqual({
        byCandidate: [
          {
            canonicalPath: existing.canonicalWorktree,
            failures: [
              {
                line: `report-collision: ${existing.relativePath}`,
                remediation: collision,
              },
            ],
            moves: [],
          },
        ],
        mainCheckout: existing.realMain,
        ok: true,
        reportsPath: join(existing.realMain, "docs", "reports"),
      });

      const executeExisting = noncanonicalFixture("existing-different");
      const recExisting = recorder();
      const callsExisting: (readonly string[])[] = [];
      const existingResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: executeExisting.classificationValue,
            homeDir: executeExisting.home,
            main: executeExisting.mainLink,
            plan: {
              relinkActions: [],
              reportMoves: [
                reportMove(
                  executeExisting.relativePath,
                  join(
                    executeExisting.realMain,
                    ".worktrees/wt",
                    executeExisting.relativePath,
                  ),
                  join(executeExisting.realMain, executeExisting.relativePath),
                  false,
                ),
              ],
            },
            rec: recExisting,
            root: executeExisting.root,
            run: fakeRunner(() => success(), callsExisting),
            worktreeRoot: join(executeExisting.realMain, ".worktrees"),
          }),
        ),
      );
      const existingCollision = `resolve the conflicting report in ${shellQuote(join(executeExisting.realMain, "docs", "reports"))} before cleanup`;
      expect(existingResult.status).toBe("stopped");
      if (existingResult.status === "stopped") {
        expect(existingResult.failureLine).toBe(
          `report-collision: ${executeExisting.relativePath}`,
        );
        expect(existingResult.remediation).toBe(existingCollision);
      }
      expect(callsExisting).toEqual([]);
      expect(readFileSync(join(executeExisting.realMain, executeExisting.relativePath), "utf8")).toBe("different\n");
      expect(
        existsSync(
          join(
            executeExisting.realMain,
            ".worktrees/wt",
            executeExisting.relativePath,
          ),
        ),
      ).toBe(true);

      const executeUnreadable = noncanonicalFixture("real");
      const unreadableSource = join(
        executeUnreadable.realMain,
        ".worktrees/wt",
        executeUnreadable.relativePath,
      );
      chmodSync(unreadableSource, 0o000);
      const recUnreadable = recorder();
      const callsUnreadable: (readonly string[])[] = [];
      const unreadableResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: executeUnreadable.classificationValue,
            homeDir: executeUnreadable.home,
            main: executeUnreadable.mainLink,
            plan: {
              relinkActions: [],
              reportMoves: [
                reportMove(
                  executeUnreadable.relativePath,
                  unreadableSource,
                  join(executeUnreadable.realMain, executeUnreadable.relativePath),
                  false,
                ),
              ],
            },
            rec: recUnreadable,
            root: executeUnreadable.root,
            run: fakeRunner(() => success(), callsUnreadable),
            worktreeRoot: join(executeUnreadable.realMain, ".worktrees"),
          }),
        ),
      );
      chmodSync(unreadableSource, 0o644);
      expect(unreadableResult.status).toBe("stopped");
      if (unreadableResult.status === "stopped") {
        expect(
          unreadableResult.failureLine.startsWith(
            `move-report: ${executeUnreadable.relativePath} `,
          ),
        ).toBe(true);
        expect(unreadableResult.remediation).toBe(
          `check permissions on ${shellQuote(join(executeUnreadable.realMain, "docs", "reports"))}`,
        );
      }
      expect(existsSync(unreadableSource)).toBe(true);
      expect(
        existsSync(join(executeUnreadable.realMain, executeUnreadable.relativePath)),
      ).toBe(false);
      expect(callsUnreadable).toEqual([]);

      const executeLstat = noncanonicalFixture("real");
      writeFileSync(
        join(executeLstat.realMain, executeLstat.relativePath),
        "r\n",
        "utf8",
      );
      const lstatError = platformError(
        "lstat",
        join(executeLstat.realMain, executeLstat.relativePath),
        "destination lstat denied",
      );
      const recLstat = recorder();
      const lstatResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          lstat: (targetPath) =>
            targetPath === join(executeLstat.realMain, executeLstat.relativePath)
              ? Effect.fail(lstatError)
              : fs.lstat(targetPath),
        }),
        executeWorktreeRemoval(
          executeOptions({
            classification: executeLstat.classificationValue,
            homeDir: executeLstat.home,
            main: executeLstat.mainLink,
            plan: {
              relinkActions: [],
              reportMoves: [
                reportMove(
                  executeLstat.relativePath,
                  join(
                    executeLstat.realMain,
                    ".worktrees/wt",
                    executeLstat.relativePath,
                  ),
                  join(executeLstat.realMain, executeLstat.relativePath),
                  true,
                ),
              ],
            },
            rec: recLstat,
            root: executeLstat.root,
            run: fakeRunner(() => success()),
            worktreeRoot: join(executeLstat.realMain, ".worktrees"),
          }),
        ),
      );
      expect(lstatResult.status).toBe("stopped");
      if (lstatResult.status === "stopped") {
        expect(lstatResult.failureLine).toBe(
          `move-report: ${executeLstat.relativePath} ${lstatError.message}`,
        );
        expect(lstatResult.remediation).toBe(
          `check permissions on ${shellQuote(join(executeLstat.realMain, "docs", "reports"))}`,
        );
      }
      expect(recLstat.infos).toEqual([]);
      expect(existsSync(join(executeLstat.realMain, ".worktrees/wt", executeLstat.relativePath))).toBe(true);

      const preflightInvalid = noncanonicalFixture("symlink");
      const preflightResult = yield* live(
        preflightRemoveWorktree({
          branch: "feat/x",
          classification: preflightInvalid.classificationValue,
          homeDir: preflightInvalid.home,
          mainCheckout: preflightInvalid.mainLink,
          mergedHead: "a".repeat(40),
        }),
      );
      expect(preflightResult).toEqual({
        absentTargets: expectedAbsentTargets(preflightInvalid.home),
        failures: [
          {
            line: `report-directory: ${shellQuote(join(preflightInvalid.realMain, "docs", "reports"))} symlink component`,
            remediation: `replace ${shellQuote(join(preflightInvalid.realMain, "docs", "reports"))} with a real directory inside the main checkout`,
          },
        ],
        ok: false,
      });

      const executeInvalid = noncanonicalFixture("symlink");
      const recInvalid = recorder();
      const failureLine = `report-directory: ${shellQuote(join(executeInvalid.realMain, "docs", "reports"))} symlink component`;
      const remediation = `replace ${shellQuote(join(executeInvalid.realMain, "docs", "reports"))} with a real directory inside the main checkout`;
      const invalidResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: executeInvalid.classificationValue,
            homeDir: executeInvalid.home,
            main: executeInvalid.mainLink,
            plan: {
              relinkActions: [],
              reportMoves: [
                reportMove(
                  executeInvalid.relativePath,
                  join(
                    executeInvalid.realMain,
                    ".worktrees/wt",
                    executeInvalid.relativePath,
                  ),
                  join(executeInvalid.realMain, executeInvalid.relativePath),
                  false,
                ),
              ],
            },
            rec: recInvalid,
            root: executeInvalid.root,
            run: fakeRunner(() => success(), []),
            worktreeRoot: join(executeInvalid.realMain, ".worktrees"),
          }),
        ),
      );
      expect(invalidResult).toEqual({
        changed: {
          branchDeleted: false,
          links: false,
          pruned: false,
          reports: false,
          worktreeRemoved: false,
        },
        failureLine,
        remediation,
        status: "stopped",
      });
      expect(recInvalid.fails).toEqual([{ line: failureLine, remediation }]);
      expect(readdirSync(executeInvalid.outsideDir)).toEqual([]);

      const validExecute = noncanonicalFixture("real");
      const recValid = recorder();
      const callsValid: (readonly string[])[] = [];
      const validResult = yield* live(
        executeWorktreeRemoval(
          executeOptions({
            classification: validExecute.classificationValue,
            homeDir: validExecute.home,
            main: validExecute.mainLink,
            plan: {
              relinkActions: [],
              reportMoves: [
                reportMove(
                  validExecute.relativePath,
                  join(
                    validExecute.realMain,
                    ".worktrees/wt",
                    validExecute.relativePath,
                  ),
                  join(validExecute.realMain, validExecute.relativePath),
                  false,
                ),
              ],
            },
            rec: recValid,
            root: validExecute.root,
            run: fakeRunner(
              (args) =>
                args.includes("list")
                  ? success(
                      `worktree ${validExecute.realMain}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
                    )
                  : undefined,
              callsValid,
            ),
            worktreeRoot: join(validExecute.realMain, ".worktrees"),
          }),
        ),
      );
      expect(validResult.status).toBe("removed");
      expect(existsSync(join(validExecute.realMain, validExecute.relativePath))).toBe(true);
      expect(readFileSync(join(validExecute.realMain, validExecute.relativePath), "utf8")).toBe("r\n");
      expect(existsSync(join(validExecute.realMain, ".worktrees/wt", validExecute.relativePath))).toBe(false);
    }),
  );
});

describe("shared worktree path helpers re-export", () => {
  it.effect("canonical path and containment helpers stay available for cleanup", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-canonical-");
      const child = join(root, "child");
      mkdirSync(child);
      const resolved = yield* live(resolvePathWithSymlinks(root, "child", true));
      expect(resolved.issue).toBeNull();
      const canonical = yield* live(canonicalizePath(child));
      expect(canonical.path).toBe(child);
    }),
  );
});
