import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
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
  preflightReports,
  preflightWorktreeRemoval,
  type PreflightWorktreeRemovalInput,
  type PreStatusInput,
  removalRemediations,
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

describe("preflightWorktreeRemoval", () => {
  it.effect("plans apply reports and owned relinks with zero mutation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/feat-demo");
      const other = join(main, ".worktrees/other");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(worktree, "skills/meta/alpha"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      writeFileSync(
        join(worktree, "docs/reports/r.report.json"),
        '{"ok":true}\n',
        "utf8",
      );
      const reports = ["docs/reports/r.report.json"];
      const owned = relinkAction({
        linkPath: join(home, ".claude/skills/alpha"),
        sourcePath: join(main, "skills/meta/alpha"),
        targetPath: join(worktree, "skills/meta/alpha"),
        worktreePath: worktree,
      });
      const otherAction = relinkAction({
        entry: "beta",
        worktreePath: other,
      });
      const before = {
        home: snapshotTree(home),
        main: snapshotTree(main),
        worktree: snapshotTree(worktree),
      };
      const input: PreflightWorktreeRemovalInput = {
        classification: classification(worktree, { reports }),
        homeDir: home,
        mainCheckout: main,
        mode: "apply",
        precomputedLinkPlan: {
          absentTargets: [{ dir: join(home, ".claude/skills"), target: "claude" }],
          actions: [owned, otherAction],
          errors: [],
        },
        worktreeRoot: join(main, ".worktrees"),
      };
      const result = yield* live(preflightWorktreeRemoval(input));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.absentTargets).toEqual([]);
      expect(result.plan.relinkActions).toEqual([owned]);
      expect(result.plan.reportMoves).toEqual([
        {
          destination: join(main, "docs/reports/r.report.json"),
          identical: false,
          relativePath: "docs/reports/r.report.json",
          source: join(worktree, "docs/reports/r.report.json"),
        },
      ]);
      expect({
        home: snapshotTree(home),
        main: snapshotTree(main),
        worktree: snapshotTree(worktree),
      }).toEqual(before);
    }),
  );

  it.effect("marks identical report collisions as satisfied without mutation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-identical-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/same.report.json";
      writeFileSync(join(worktree, relativePath), "same\n", "utf8");
      writeFileSync(join(main, relativePath), "same\n", "utf8");
      const result = yield* live(
        preflightWorktreeRemoval({
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mode: "apply",
          precomputedLinkPlan: { absentTargets: [], actions: [], errors: [] },
          worktreeRoot: join(main, ".worktrees"),
        }),
      );
      expect(result).toEqual({
        absentTargets: [],
        ok: true,
        plan: {
          relinkActions: [],
          reportMoves: [
            {
              destination: join(main, relativePath),
              identical: true,
              relativePath,
              source: join(worktree, relativePath),
            },
          ],
        },
      });
    }),
  );

  it.effect("reports apply report collisions and preflight failures with exact lines", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-collision-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/conflict.report.json";
      writeFileSync(join(worktree, relativePath), "old\n", "utf8");
      writeFileSync(join(main, relativePath), "new\n", "utf8");
      const reportMain = `resolve the conflicting report in ${join(main, "docs/reports")} before cleanup`;
      const result = yield* live(
        preflightWorktreeRemoval({
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mode: "apply",
          precomputedLinkPlan: { absentTargets: [], actions: [], errors: [] },
          worktreeRoot: join(main, ".worktrees"),
        }),
      );
      expect(result).toEqual({
        absentTargets: [],
        failures: [
          {
            line: `report-collision: ${relativePath}`,
            remediation: reportMain,
          },
        ],
        ok: false,
      });

      chmodSync(join(worktree, relativePath), 0o000);
      const unreadable = yield* live(
        preflightWorktreeRemoval({
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mode: "apply",
          precomputedLinkPlan: { absentTargets: [], actions: [], errors: [] },
          worktreeRoot: join(main, ".worktrees"),
        }),
      );
      chmodSync(join(worktree, relativePath), 0o644);
      expect(unreadable.ok).toBe(false);
      if (unreadable.ok) return;
      expect(unreadable.failures).toHaveLength(1);
      expect(unreadable.failures[0]?.line.startsWith(`move-report: ${relativePath} `)).toBe(true);
      expect(unreadable.failures[0]?.remediation).toBe(
        `check permissions on ${join(main, "docs/reports")}`,
      );
    }),
  );

  it.effect("reports apply destination read and lstat failures with reportMain remediation", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-dest-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      const reportsDir = join(main, "docs/reports");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(reportsDir, { recursive: true });
      mkdirSync(home, { recursive: true });
      const relativePath = "docs/reports/dest.report.json";
      writeFileSync(join(worktree, relativePath), "same\n", "utf8");
      writeFileSync(join(main, relativePath), "same\n", "utf8");
      const reportMain = `check permissions on ${reportsDir}`;

      chmodSync(join(main, relativePath), 0o000);
      const destUnreadable = yield* live(
        preflightWorktreeRemoval({
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mode: "apply",
          precomputedLinkPlan: { absentTargets: [], actions: [], errors: [] },
          worktreeRoot: join(main, ".worktrees"),
        }),
      );
      chmodSync(join(main, relativePath), 0o644);
      expect(destUnreadable.ok).toBe(false);
      if (!destUnreadable.ok) {
        expect(destUnreadable.failures[0]?.line.startsWith(`move-report: ${relativePath} `)).toBe(true);
        expect(destUnreadable.failures[0]?.remediation).toBe(reportMain);
      }

      chmodSync(reportsDir, 0o000);
      const destLstat = yield* live(
        preflightWorktreeRemoval({
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mode: "apply",
          precomputedLinkPlan: { absentTargets: [], actions: [], errors: [] },
          worktreeRoot: join(main, ".worktrees"),
        }),
      );
      chmodSync(reportsDir, 0o755);
      expect(destLstat.ok).toBe(false);
      if (!destLstat.ok) {
        expect(destLstat.failures[0]?.line.startsWith(`move-report: ${relativePath} `)).toBe(true);
        expect(destLstat.failures[0]?.remediation).toBe(reportMain);
      }
    }),
  );

  it.effect("scopes remove inspection to the target worktree and reports absent targets", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-remove-");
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
        preflightWorktreeRemoval({
          branch: "feat/demo",
          classification: classification(worktree, { branch: "feat/demo" }),
          homeDir: home,
          mainCheckout: main,
          mergedHead: "a".repeat(40),
          mode: "remove",
          worktreeRoot: worktree,
        }),
      );
      expect(snapshotTree(home)).toEqual(before);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.absentTargets.map((item) => item.target)).toContain(
        "cursor",
      );
      expect(result.absentTargets.map((item) => item.target)).not.toContain(
        "claude",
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
        preflightWorktreeRemoval({
          branch: "feat/demo",
          classification: classification(worktree, { reports: [relativePath] }),
          homeDir: home,
          mainCheckout: main,
          mergedHead,
          mode: "remove",
          worktreeRoot: worktree,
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
        mode: "remove" as const,
        worktreeRoot: worktree,
      };
      const targetFailure = yield* live(preflightWorktreeRemoval(input));
      expect(targetFailure.ok).toBe(false);
      if (!targetFailure.ok) {
        expect(targetFailure.failures[0]).toEqual({
          line: `link-target claude ${join(home, ".claude/skills")}: unreadable`,
          remediation: `check permissions on ${join(home, ".claude/skills")}`,
        });
      }

      chmodSync(join(main, "skills"), 0o000);
      const shippedFailure = yield* live(preflightWorktreeRemoval(input));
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

  it.effect("uses raw link paths in lines and shell-quoted paths in removals remediations", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-special-");
      const main = join(root, "repo space 'q'");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home space 'q'");
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      addSkill(main, "alpha");
      mkdirSync(join(home, ".claude"), { recursive: true });
      writeFileSync(join(home, ".claude/skills"), "file\n", "utf8");
      const input = {
        branch: "feat/demo",
        classification: classification(worktree),
        homeDir: home,
        mainCheckout: main,
        mergedHead: "a".repeat(40),
        mode: "remove" as const,
        worktreeRoot: worktree,
      };
      const targetDir = join(home, ".claude/skills");
      const targetFailure = yield* live(preflightWorktreeRemoval(input));
      expect(targetFailure.ok).toBe(false);
      if (!targetFailure.ok) {
        expect(targetFailure.failures[0]).toEqual({
          line: `link-target claude ${targetDir}: unreadable`,
          remediation: `check permissions on ${shellQuote(targetDir)}`,
        });
        expect(targetFailure.failures[0]?.remediation).toContain("'");
      }
      chmodSync(join(main, "skills"), 0o000);
      const shippedFailure = yield* live(preflightWorktreeRemoval(input));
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
});

describe("preflightReports", () => {
  it.effect("records missing-destination moves, identical moves, and mismatched collisions", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-reports-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      const reportMain = "passed reportMain remediation";
      const remediation = { reportMain };
      const relativeMissing = "docs/reports/missing.report.json";
      const relativeSame = "docs/reports/same.report.json";
      const relativeConflict = "docs/reports/conflict.report.json";
      writeFileSync(
        join(worktree, relativeMissing),
        "missing-destination\n",
        "utf8",
      );
      writeFileSync(join(worktree, relativeSame), "same\n", "utf8");
      writeFileSync(join(main, relativeSame), "same\n", "utf8");
      writeFileSync(join(worktree, relativeConflict), "new\n", "utf8");
      writeFileSync(join(main, relativeConflict), "old\n", "utf8");

      const missing = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [relativeMissing],
          worktreePath: worktree,
        }),
      );
      expect(missing).toEqual({
        moves: [
          {
            destination: join(main, relativeMissing),
            identical: false,
            relativePath: relativeMissing,
            source: join(worktree, relativeMissing),
          },
        ],
        ok: true,
      });
      expect(existsSync(join(main, relativeMissing))).toBe(false);

      const identical = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [relativeSame],
          worktreePath: worktree,
        }),
      );
      expect(identical).toEqual({
        moves: [
          {
            destination: join(main, relativeSame),
            identical: true,
            relativePath: relativeSame,
            source: join(worktree, relativeSame),
          },
        ],
        ok: true,
      });

      const conflict = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [relativeConflict],
          worktreePath: worktree,
        }),
      );
      expect(conflict).toEqual({
        failures: [
          {
            line: `report-collision: ${relativeConflict}`,
            remediation: `resolve the conflicting report in ${shellQuote(join(main, "docs/reports"))} before cleanup`,
          },
        ],
        ok: false,
      });
    }),
  );

  it.effect("classifies nonregular report sources before destination collisions", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-nonregular-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      const reportMain = "passed reportMain remediation";
      const relativeDir = "docs/reports/a.report.json";
      const relativeLink = "docs/reports/b.report.json";
      const relativeFifo = "docs/reports/c.report.json";
      mkdirSync(join(worktree, relativeDir));
      const external = join(root, "external.report.json");
      writeFileSync(external, "external\n", "utf8");
      symlinkSync(external, join(worktree, relativeLink));
      execFileSync("mkfifo", [join(worktree, relativeFifo)]);
      for (const relativePath of [
        relativeDir,
        relativeLink,
        relativeFifo,
      ]) {
        writeFileSync(join(main, relativePath), "main\n", "utf8");
      }
      const result = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation: { reportMain },
          reports: [relativeFifo, relativeLink, relativeDir],
          worktreePath: worktree,
        }),
      );
      expect(result).toEqual({
        failures: [relativeDir, relativeLink, relativeFifo].map(
          (relativePath) => ({
            line: `move-report: ${relativePath} source is not a regular file`,
            remediation:
              "replace the source report entry with a regular file or remove it before cleanup",
          }),
        ),
        ok: false,
      });
      expect(readFileSync(external, "utf8")).toBe("external\n");
      for (const relativePath of [
        relativeDir,
        relativeLink,
        relativeFifo,
      ]) {
        expect(readFileSync(join(main, relativePath), "utf8")).toBe("main\n");
      }
    }),
  );

  it.effect("reports missing source, source lstat, missing-destination read, and destination failures", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-preflight-report-errors-");
      const main = join(root, "repo");
      const worktree = join(main, ".worktrees/wt");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      mkdirSync(join(main, "docs/reports"), { recursive: true });
      const reportMain = "passed reportMain remediation";
      const remediation = { reportMain };

      const missingSource = "docs/reports/missing-source.report.json";
      writeFileSync(join(main, missingSource), "main\n", "utf8");
      const missing = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [missingSource],
          worktreePath: worktree,
        }),
      );
      expect(missing.ok).toBe(false);
      if (!missing.ok) {
        expect(missing.failures).toHaveLength(1);
        expect(
          missing.failures[0]?.line.startsWith(
            `move-report: ${missingSource} `,
          ),
        ).toBe(true);
        expect(missing.failures[0]?.remediation).toBe(reportMain);
      }

      const unreadableRead = "docs/reports/unreadable.report.json";
      writeFileSync(join(worktree, unreadableRead), "bytes\n", "utf8");
      chmodSync(join(worktree, unreadableRead), 0o000);
      const readFailure = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [unreadableRead],
          worktreePath: worktree,
        }),
      );
      chmodSync(join(worktree, unreadableRead), 0o644);
      expect(readFailure.ok).toBe(false);
      if (!readFailure.ok) {
        expect(
          readFailure.failures[0]?.line.startsWith(
            `move-report: ${unreadableRead} `,
          ),
        ).toBe(true);
        expect(readFailure.failures[0]?.remediation).toBe(reportMain);
        expect(existsSync(join(main, unreadableRead))).toBe(false);
      }

      const directoryDestination = "docs/reports/dir-dest.report.json";
      writeFileSync(join(worktree, directoryDestination), "bytes\n", "utf8");
      mkdirSync(join(main, directoryDestination));
      const nonFileDestination = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [directoryDestination],
          worktreePath: worktree,
        }),
      );
      expect(nonFileDestination).toEqual({
        failures: [
          {
            line: `report-collision: ${directoryDestination}`,
            remediation: `resolve the conflicting report in ${shellQuote(join(main, "docs/reports"))} before cleanup`,
          },
        ],
        ok: false,
      });

      const unreadableDestination = "docs/reports/dest-unreadable.report.json";
      writeFileSync(join(worktree, unreadableDestination), "same\n", "utf8");
      writeFileSync(join(main, unreadableDestination), "same\n", "utf8");
      chmodSync(join(main, unreadableDestination), 0o000);
      const destinationReadFailure = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [unreadableDestination],
          worktreePath: worktree,
        }),
      );
      chmodSync(join(main, unreadableDestination), 0o644);
      expect(destinationReadFailure.ok).toBe(false);
      if (!destinationReadFailure.ok) {
        expect(
          destinationReadFailure.failures[0]?.line.startsWith(
            `move-report: ${unreadableDestination} `,
          ),
        ).toBe(true);
        expect(destinationReadFailure.failures[0]?.remediation).toBe(reportMain);
      }

      chmodSync(join(worktree, "docs/reports"), 0o000);
      const sourceLstatFailure = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [unreadableRead],
          worktreePath: worktree,
        }),
      );
      chmodSync(join(worktree, "docs/reports"), 0o755);
      expect(sourceLstatFailure.ok).toBe(false);
      if (!sourceLstatFailure.ok) {
        expect(
          sourceLstatFailure.failures[0]?.line.startsWith(
            `move-report: ${unreadableRead} `,
          ),
        ).toBe(true);
        expect(sourceLstatFailure.failures[0]?.remediation).toBe(reportMain);
      }

      chmodSync(join(main, "docs/reports"), 0o000);
      const destinationLstatFailure = yield* live(
        preflightReports({
          mainCheckout: main,
          remediation,
          reports: [unreadableRead],
          worktreePath: worktree,
        }),
      );
      chmodSync(join(main, "docs/reports"), 0o755);
      expect(destinationLstatFailure.ok).toBe(false);
      if (!destinationLstatFailure.ok) {
        expect(
          destinationLstatFailure.failures[0]?.line.startsWith(
            `move-report: ${unreadableRead} `,
          ),
        ).toBe(true);
        expect(destinationLstatFailure.failures[0]?.remediation).toBe(reportMain);
      }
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
    plan: {
      relinkActions: RelinkWorktreeAction[];
      reportMoves: {
        destination: string;
        identical: boolean;
        relativePath: string;
        source: string;
      }[];
    };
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
          writeFile: (targetPath, bytes) =>
            targetPath === destination
              ? fs.writeFile(targetPath, new TextEncoder().encode("corrupted\n"))
              : fs.writeFile(targetPath, bytes),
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
