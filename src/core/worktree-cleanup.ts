import {
  Effect,
  FileSystem,
  Path,
  type PlatformError,
} from "effect";
import { join as joinPath } from "node:path";

import type { CommandRunner } from "./tracker/types";
import type { StatusSummary, WorktreePorcelainEntry } from "./worktree-types";

import {
  applyRelinkAction,
  inspectWorktreeLinks,
  type RelinkWorktreeAbsent,
  type RelinkWorktreeAction,
  type RelinkWorktreeLinksPlan,
} from "./link";
import { parsePorcelain, shellQuote } from "./worktree-types";

export interface ClassifiedWorktree {
  branch: null | string;
  canonicalPath: string;
  entry: WorktreePorcelainEntry;
  failureReason: FailureReason | null;
  merged: boolean;
  reports: readonly string[];
  skipReason: null | SkipReason;
  tracked: number;
  unrelated: number;
}

export interface ClassifyWorktreeInput {
  canonicalPath: string;
  defaultBranch: null | string;
  entry: WorktreePorcelainEntry;
  headVerified: boolean;
  locked: boolean;
  merged: boolean;
  missing: boolean;
  mode: "apply" | "remove";
  nonDirectory: boolean;
  outsideRoot: boolean;
  prunable: boolean;
  resolutionUnreadable: boolean;
  statUnreadable: boolean;
  status: null | StatusSummary;
  statusUnreadable: boolean;
}

export interface ExecuteWorktreeRemovalChanged {
  branchDeleted: boolean;
  links: boolean;
  pruned: boolean;
  reports: boolean;
  worktreeRemoved: boolean;
}

export interface ExecuteWorktreeRemovalCommon<R> {
  classification: ClassifiedWorktree;
  defaultBranch: string;
  emit: ExecuteWorktreeRemovalEmit;
  homeDir: string;
  mainCheckout: string;
  plan: PreflightWorktreeRemovalPlan;
  run: CommandRunner<R>;
  worktreeRoot: string;
}

export interface ExecuteWorktreeRemovalEmit {
  action(line: string): void;
  fail(line: string, remediation: string): void;
  info(line: string): void;
}

export type ExecuteWorktreeRemovalOptions<R> =
  | (ExecuteWorktreeRemovalCommon<R> & {
      mergedHead: string;
      mode: "remove";
    })
  | (ExecuteWorktreeRemovalCommon<R> & { mode: "apply" });

export type ExecuteWorktreeRemovalResult =
  | {
      changed: ExecuteWorktreeRemovalChanged;
      failureLine: string;
      remediation: string;
      status: "stopped";
    }
  | {
      changed: ExecuteWorktreeRemovalChanged;
      status: "removed";
    };

export type FailureReason =
  | "head-mismatch"
  | "missing"
  | "missing-locked"
  | "outside-root"
  | "prunable"
  | "prunable-locked"
  | "unreadable";

export type PreflightWorktreeRemovalInput =
  | (PreflightCommon & {
      branch: string;
      mergedHead: string;
      mode: "remove";
    })
  | (PreflightCommon & {
      mode: "apply";
      precomputedLinkPlan: RelinkWorktreeLinksPlan;
    });

export interface PreflightWorktreeRemovalPlan {
  relinkActions: RelinkWorktreeAction[];
  reportMoves: WorktreeReportMove[];
}

export type PreflightWorktreeRemovalResult =
  | {
      absentTargets: readonly RelinkWorktreeAbsent[];
      failures: WorktreeRemovalFailure[];
      ok: false;
    }
  | {
      absentTargets: readonly RelinkWorktreeAbsent[];
      ok: true;
      plan: PreflightWorktreeRemovalPlan;
    };

export type RemovalRemediationContext = {
  branch: string;
  mainCheckout: string;
  worktreePath: string;
} & (
  | { mergedHead: string; mode: "remove" }
  | { mode: "apply" }
);

export interface RemovalRemediations {
  delete: string;
  relink: string;
  remove: string;
  reportMain: string;
  reportWorktree: string;
}

export type SkipReason =
  | "default-branch"
  | "detached"
  | "dirty"
  | "locked"
  | "unmerged";

export interface WorktreeRemovalFailure {
  line: string;
  remediation: string;
}

export type WorktreeRemovalMode = "apply" | "remove";

export interface WorktreeReportMove {
  destination: string;
  identical: boolean;
  relativePath: string;
  source: string;
}

interface PreflightCommon {
  classification: ClassifiedWorktree;
  homeDir: string;
  mainCheckout: string;
  onCanonicalize?: (targetPath: string) => void;
  worktreeRoot: string;
}

export function classifyWorktree(
  input: ClassifyWorktreeInput,
): ClassifiedWorktree {
  const branch =
    input.entry.detached ||
    input.entry.branch === null ||
    input.entry.branch.length === 0
      ? null
      : input.entry.branch;
  const base = {
    branch,
    canonicalPath: input.canonicalPath,
    entry: input.entry,
    merged: input.merged,
  };
  const failure = (
    failureReason: FailureReason,
  ): ClassifiedWorktree => ({
    ...base,
    failureReason,
    reports: [],
    skipReason: null,
    tracked: 0,
    unrelated: 0,
  });
  const skipped = (
    skipReason: SkipReason,
    tracked = 0,
    unrelated = 0,
    reports: readonly string[] = [],
  ): ClassifiedWorktree => ({
    ...base,
    failureReason: null,
    reports,
    skipReason,
    tracked,
    unrelated,
  });

  if (input.resolutionUnreadable) return failure("unreadable");
  if (input.outsideRoot) return failure("outside-root");
  if (input.missing) {
    return failure(input.locked ? "missing-locked" : "missing");
  }
  if (input.statUnreadable) return failure("unreadable");
  if (input.prunable) {
    return failure(input.locked ? "prunable-locked" : "prunable");
  }
  if (input.nonDirectory) return failure("unreadable");
  if (
    input.defaultBranch !== null &&
    input.entry.branch !== null &&
    input.entry.branch.length > 0 &&
    input.entry.branch === input.defaultBranch
  ) {
    return skipped("default-branch");
  }
  if (input.locked) return skipped("locked");
  if (input.mode === "remove" && !input.headVerified) {
    return failure("head-mismatch");
  }
  if (input.statusUnreadable) return failure("unreadable");
  const status = input.status ?? { reports: [], tracked: 0, unrelated: 0 };
  if (status.tracked > 0 || status.unrelated > 0) {
    return skipped("dirty", status.tracked, status.unrelated, status.reports);
  }
  if (
    input.mode === "apply" &&
    (input.entry.detached ||
      input.entry.branch === null ||
      input.entry.branch.length === 0)
  ) {
    return skipped("detached", status.tracked, status.unrelated, status.reports);
  }
  if (input.mode === "apply" && !input.merged) {
    return skipped("unmerged", status.tracked, status.unrelated, status.reports);
  }
  return {
    ...base,
    failureReason: null,
    reports: status.reports,
    skipReason: null,
    tracked: status.tracked,
    unrelated: status.unrelated,
  };
}

export function removalRemediations(
  context: RemovalRemediationContext,
): RemovalRemediations {
  const reportMain = `check permissions on ${shellQuote(joinPath(context.mainCheckout, "docs/reports"))}`;
  const reportWorktree = `check permissions on ${shellQuote(joinPath(context.worktreePath, "docs/reports"))}`;
  const deleteRemediation = `delete or repair branch ${shellQuote(context.branch)} after confirming merge`;
  if (context.mode === "apply") {
    return {
      delete: deleteRemediation,
      relink: "fix the link target and rerun pnpm dev worktree --apply",
      remove: "inspect the worktree and rerun pnpm dev worktree --apply",
      reportMain,
      reportWorktree,
    };
  }
  const removeCommand = `pnpm dev worktree --remove ${context.branch} --merged-head ${context.mergedHead}`;
  return {
    delete: deleteRemediation,
    relink: `fix the link target and rerun ${removeCommand}`,
    remove: `inspect the worktree and rerun ${removeCommand}`,
    reportMain,
    reportWorktree,
  };
}

const bytesEqual = (left: Uint8Array, right: Uint8Array): boolean => {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
};

type EffectAttempt<A> =
  | { error: PlatformError.PlatformError; ok: false }
  | { ok: true; value: A };

const attemptEffect = <A, R>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<EffectAttempt<A>, never, R> =>
  effect.pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
  );

const preflightReports = (
  reports: readonly string[],
  mainCheckout: string,
  worktreePath: string,
): Effect.Effect<
  {
    failures: WorktreeRemovalFailure[];
    reportMoves: WorktreeReportMove[];
  },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const mainReports = joinPath(mainCheckout, "docs/reports");
    const reportMain = `check permissions on ${shellQuote(mainReports)}`;
    const collisionRemediation = `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`;
    const sorted = [...reports].sort((left, right) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    const failures: WorktreeRemovalFailure[] = [];
    const reportMoves: WorktreeReportMove[] = [];
    for (const relativePath of sorted) {
      const source = joinPath(worktreePath, relativePath);
      const destination = joinPath(mainCheckout, relativePath);
      const destinationStat = yield* attemptEffect(fs.lstat(destination));
      if (!destinationStat.ok) {
        if (destinationStat.error.reason._tag === "NotFound") {
          const sourceBytes = yield* attemptEffect(fs.readFile(source));
          if (!sourceBytes.ok) {
            failures.push({
              line: `move-report: ${relativePath} ${sourceBytes.error.message}`,
              remediation: reportMain,
            });
            continue;
          }
          reportMoves.push({
            destination,
            identical: false,
            relativePath,
            source,
          });
          continue;
        }
        failures.push({
          line: `move-report: ${relativePath} ${destinationStat.error.message}`,
          remediation: reportMain,
        });
        continue;
      }
      if (destinationStat.value.type !== "File") {
        failures.push({
          line: `report-collision: ${relativePath}`,
          remediation: collisionRemediation,
        });
        continue;
      }
      const sourceBytes = yield* attemptEffect(fs.readFile(source));
      if (!sourceBytes.ok) {
        failures.push({
          line: `move-report: ${relativePath} ${sourceBytes.error.message}`,
          remediation: reportMain,
        });
        continue;
      }
      const destinationBytes = yield* attemptEffect(fs.readFile(destination));
      if (!destinationBytes.ok) {
        failures.push({
          line: `move-report: ${relativePath} ${destinationBytes.error.message}`,
          remediation: reportMain,
        });
        continue;
      }
      if (!bytesEqual(sourceBytes.value, destinationBytes.value)) {
        failures.push({
          line: `report-collision: ${relativePath}`,
          remediation: collisionRemediation,
        });
        continue;
      }
      reportMoves.push({
        destination,
        identical: true,
        relativePath,
        source,
      });
    }
    void path;
    return { failures, reportMoves };
  });

export function preflightWorktreeRemoval(
  input: PreflightWorktreeRemovalInput,
): Effect.Effect<
  PreflightWorktreeRemovalResult,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    if (input.mode === "apply") {
      const reportResult = yield* preflightReports(
        input.classification.reports,
        input.mainCheckout,
        input.classification.canonicalPath,
      );
      if (reportResult.failures.length > 0) {
        return {
          absentTargets: [],
          failures: reportResult.failures,
          ok: false as const,
        };
      }
      return {
        absentTargets: [],
        ok: true as const,
        plan: {
          relinkActions: input.precomputedLinkPlan.actions.filter(
            (action) =>
              action.worktreePath === input.classification.canonicalPath,
          ),
          reportMoves: reportResult.reportMoves,
        },
      };
    }

    const remediationContext: RemovalRemediationContext = {
      branch: input.branch,
      mainCheckout: input.mainCheckout,
      mergedHead: input.mergedHead,
      mode: "remove",
      worktreePath: input.classification.canonicalPath,
    };
    const remediations = removalRemediations(remediationContext);
    const linkPlan = yield* inspectWorktreeLinks({
      homeDir: input.homeDir,
      mainCheckout: input.mainCheckout,
      ...(input.onCanonicalize === undefined
        ? {}
        : { onCanonicalize: input.onCanonicalize }),
      worktreePaths: [input.classification.canonicalPath],
      worktreeRoot: input.classification.canonicalPath,
    });
    const linkFailures: WorktreeRemovalFailure[] = [];
    for (const error of linkPlan.errors) {
      if (error.kind === "shipped-skills") {
        linkFailures.push({
          line: `link-target shipped-skills ${shellQuote(error.skillsPath)}: unreadable`,
          remediation: `check permissions on ${shellQuote(error.skillsPath)}`,
        });
      } else if (error.kind === "target") {
        linkFailures.push({
          line: `link-target ${error.target} ${shellQuote(error.targetDir)}: unreadable`,
          remediation: `check permissions on ${shellQuote(error.targetDir)}`,
        });
      } else {
        linkFailures.push({
          line: `relink ${error.target} ${error.entry}: ${error.message}`,
          remediation: remediations.relink,
        });
      }
    }
    const reportResult = yield* preflightReports(
      input.classification.reports,
      input.mainCheckout,
      input.classification.canonicalPath,
    );
    if (linkFailures.length > 0 || reportResult.failures.length > 0) {
      return {
        absentTargets: linkPlan.absentTargets,
        failures: [...linkFailures, ...reportResult.failures],
        ok: false as const,
      };
    }
    return {
      absentTargets: linkPlan.absentTargets,
      ok: true as const,
      plan: {
        relinkActions: linkPlan.actions,
        reportMoves: reportResult.reportMoves,
      },
    };
  });
}

const firstNonEmptyLine = (text: string): null | string => {
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
};

const gitFailureMessage = (result: {
  exitCode: number;
  stderr: string;
}): string => firstNonEmptyLine(result.stderr) ?? `exit ${result.exitCode}`;

export function executeWorktreeRemoval<R = never>(
  options: ExecuteWorktreeRemovalOptions<R>,
): Effect.Effect<
  ExecuteWorktreeRemovalResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const changed: ExecuteWorktreeRemovalChanged = {
      branchDeleted: false,
      links: false,
      pruned: false,
      reports: false,
      worktreeRemoved: false,
    };
    const remediationContext: RemovalRemediationContext =
      options.mode === "apply"
        ? {
            branch: options.classification.branch ?? "",
            mainCheckout: options.mainCheckout,
            mode: "apply",
            worktreePath: options.classification.canonicalPath,
          }
        : {
            branch: options.classification.branch ?? "",
            mainCheckout: options.mainCheckout,
            mergedHead: options.mergedHead,
            mode: "remove",
            worktreePath: options.classification.canonicalPath,
          };
    const remediations = removalRemediations(remediationContext);
    const stopped = (
      failureLine: string,
      remediation: string,
    ): ExecuteWorktreeRemovalResult => {
      options.emit.fail(failureLine, remediation);
      return {
        changed,
        failureLine,
        remediation,
        status: "stopped" as const,
      };
    };
    const runGit = (
      args: readonly string[],
    ): Effect.Effect<
      { message: string } | { ok: true; stdout: string },
      never,
      R
    > =>
      attemptEffect(
        options.run("git", ["-C", options.mainCheckout, ...args]),
      ).pipe(
        Effect.map((result) => {
          if (!result.ok) {
            return { message: result.error.message };
          }
          if (result.value.exitCode !== 0) {
            return { message: gitFailureMessage(result.value) };
          }
          return { ok: true as const, stdout: result.value.stdout };
        }),
      );

    for (const action of options.plan.relinkActions) {
      options.emit.action(`relink ${action.target} ${action.entry}`);
      const applied = yield* applyRelinkAction(action);
      if (!applied.ok) {
        return stopped(
          `relink ${action.target} ${action.entry}: ${applied.message ?? "failed"}`,
          remediations.relink,
        );
      }
      changed.links = true;
    }

    const reportMoves = [...options.plan.reportMoves].sort((left, right) =>
      left.relativePath < right.relativePath
        ? -1
        : left.relativePath > right.relativePath
          ? 1
          : 0,
    );
    for (const move of reportMoves) {
      if (move.identical) {
        options.emit.info(`report ${move.relativePath} already present`);
        const removed = yield* attemptEffect(fs.remove(move.source));
        if (!removed.ok) {
          return stopped(
            `move-report: ${move.relativePath} ${removed.error.message}`,
            remediations.reportWorktree,
          );
        }
        changed.reports = true;
        continue;
      }
      options.emit.action(`move-report ${move.relativePath}`);
      const sourceBytes = yield* attemptEffect(fs.readFile(move.source));
      if (!sourceBytes.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${sourceBytes.error.message}`,
          remediations.reportMain,
        );
      }
      const made = yield* attemptEffect(
        fs.makeDirectory(path.dirname(move.destination), { recursive: true }),
      );
      if (!made.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${made.error.message}`,
          remediations.reportMain,
        );
      }
      const written = yield* attemptEffect(
        fs.writeFile(move.destination, sourceBytes.value),
      );
      if (!written.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${written.error.message}`,
          remediations.reportMain,
        );
      }
      const verified = yield* attemptEffect(fs.readFile(move.destination));
      if (!verified.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${verified.error.message}`,
          remediations.reportMain,
        );
      }
      if (!bytesEqual(sourceBytes.value, verified.value)) {
        return stopped(
          `move-report: ${move.relativePath} verification failed`,
          remediations.reportMain,
        );
      }
      const removed = yield* attemptEffect(fs.remove(move.source));
      if (!removed.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${removed.error.message}`,
          remediations.reportWorktree,
        );
      }
      changed.reports = true;
    }

    const canonicalPath = options.classification.canonicalPath;
    options.emit.action(`remove-worktree ${canonicalPath}`);
    const removedWorktree = yield* runGit([
      "worktree",
      "remove",
      canonicalPath,
    ]);
    if ("message" in removedWorktree) {
      return stopped(
        `remove-worktree: ${canonicalPath} ${removedWorktree.message}`,
        remediations.remove,
      );
    }
    changed.worktreeRemoved = true;

    const branch = options.classification.branch ?? "";
    options.emit.action(`delete-branch ${branch}`);
    const deletedBranch = yield* runGit(["branch", "-D", branch]);
    if ("message" in deletedBranch) {
      return stopped(
        `delete-branch: ${branch} ${deletedBranch.message}`,
        remediations.delete,
      );
    }
    changed.branchDeleted = true;

    const listAfter = yield* runGit(["worktree", "list", "--porcelain"]);
    if ("message" in listAfter) {
      return stopped(
        `git worktree list --porcelain: ${listAfter.message}`,
        "verify git is installed and the checkout is readable",
      );
    }
    const stale = parsePorcelain(listAfter.stdout)
      .slice(1)
      .some(
        (entry) =>
          path.resolve(entry.path) === canonicalPath ||
          entry.branch === branch,
      );
    if (stale) {
      options.emit.action("prune-worktrees");
      const pruned = yield* runGit(["worktree", "prune"]);
      if ("message" in pruned) {
        return stopped(
          `git worktree prune: ${pruned.message}`,
          "verify git is installed and the checkout is readable",
        );
      }
      changed.pruned = true;
    }
    return { changed, status: "removed" as const };
  });
}
