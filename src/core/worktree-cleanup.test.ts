import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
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
  executeWorktreeRemoval,
  preflightWorktreeRemoval,
  type PreflightWorktreeRemovalInput,
  removalRemediations,
} from "./worktree-cleanup";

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

describe("removalRemediations", () => {
  it("returns exact apply and remove context strings", () => {
    const mainCheckout = "/repo/root";
    const worktreePath = "/repo/root/.worktrees/feat/demo";
    expect(
      removalRemediations({
        branch: "feat/demo",
        mainCheckout,
        mode: "apply",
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
  it("plans apply reports and owned relinks with zero mutation", () =>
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

  it("marks identical report collisions as satisfied without mutation", () =>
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

  it("reports apply report collisions and preflight failures with exact lines", () =>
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

  it("reports apply destination read and lstat failures with reportMain remediation", () =>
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

  it("scopes remove inspection to the target worktree and reports absent targets", () =>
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

  it("returns remove scoped link errors and report failures without mutation", () =>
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

  it("reports shipped-skills and target inspect failures in remove preflight", () =>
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
  it("moves reports, removes non-force, deletes branch, and skips prune without stale metadata", () =>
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
        ["-C", main, "branch", "-D", "feat/demo"],
        ["-C", main, "worktree", "list", "--porcelain"],
      ]);
    }),
  );

  it("replaces relink actions and reports identical report presence", () =>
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

  it("stops on relink replacement failure after partial link success", () =>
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

  it("stops on report copy and unlink failures with mode-specific remediation", () =>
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

  it("stops on non-force remove and delete-branch failures", () =>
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
              run: fakeRunner((args) =>
                args.includes("branch") && args.includes("-D")
                  ? failure("branch locked\n")
                  : success(),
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
    }),
  );

  it("handles post-delete list failure, stale prune success, and prune failure", () =>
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
      const staleList = `worktree ${worktree}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/feat/demo\n\n`;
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
      expect(
        callsStale.some((call) => call.includes("prune")),
      ).toBe(true);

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
