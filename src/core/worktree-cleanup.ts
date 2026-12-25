import { Effect, FileSystem, Option, Path, type PlatformError } from "effect";

import type { CommandRunner } from "./tracker/types";
import type { StatusSummary, WorktreePorcelainEntry } from "./worktree-types";

import { canonicalizePath, isInside } from "./canonical-path";
import {
  applyRelinkAction,
  inspectWorktreeLinks,
  type RelinkWorktreeAbsent,
  type RelinkWorktreeAction,
  type RelinkWorktreeError,
} from "./link";
import { gitFailureMessage, parsePorcelain, shellQuote } from "./worktree-types";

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
  plan: WorktreeRemovalPlan;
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

export type PlanReportMovesResult =
  | {
      byCandidate: readonly ReportMoveCandidateResult[];
      mainCheckout: string;
      ok: true;
      reportsPath: string;
    }
  | {
      byCandidate: readonly ReportMoveCandidateResult[];
      ok: false;
      reportsDirectoryFailure: WorktreeRemovalFailure;
    };

export interface PreflightRemoveWorktreeInput {
  branch: string;
  classification: ClassifiedWorktree;
  homeDir: string;
  mainCheckout: string;
  mergedHead: string;
  onCanonicalize?: (targetPath: string) => void;
}

export type PreflightRemoveWorktreeResult =
  | {
      absentTargets: readonly RelinkWorktreeAbsent[];
      failures: readonly WorktreeRemovalFailure[];
      ok: false;
    }
  | {
      absentTargets: readonly RelinkWorktreeAbsent[];
      ok: true;
      plan: WorktreeRemovalPlan;
    };

export interface PreStatusDecision {
  failureReason: FailureReason | null;
  needsStatus: boolean;
  skipReason: null | SkipReason;
}

export interface PreStatusInput {
  defaultBranch: null | string;
  entry: WorktreePorcelainEntry;
  headVerified?: boolean;
  locked?: boolean;
  missing?: boolean;
  mode: "apply" | "remove";
  nonDirectory?: boolean;
  outsideRoot?: boolean;
  prunable?: boolean;
  resolutionUnreadable?: boolean;
  statUnreadable?: boolean;
}

export type RemovalRemediationContext = {
  branch: string;
  mainCheckout: string;
  path: Path.Path;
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

export interface ReportMoveCandidate {
  canonicalPath: string;
  reports: readonly string[];
}

export interface ReportMoveCandidateResult {
  canonicalPath: string;
  failures: readonly WorktreeRemovalFailure[];
  moves: readonly WorktreeReportMove[];
}

export type ReportsDirectoryReason =
  | "escapes main checkout"
  | "not a directory"
  | "symlink component"
  | "unreadable";

export type ReportsDirectoryResult =
  | { mainCheckout: string; ok: true; path: string }
  | { ok: false; reason: ReportsDirectoryReason; reportPath: string };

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

export interface WorktreeRemovalPlan {
  relinkActions: readonly RelinkWorktreeAction[];
  reportMoves: readonly WorktreeReportMove[];
}

export interface WorktreeReportMove {
  destination: string;
  identical: boolean;
  relativePath: string;
  source: string;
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

  const preStatus = decidePreStatus({
    defaultBranch: input.defaultBranch,
    entry: input.entry,
    headVerified: input.headVerified,
    locked: input.locked,
    missing: input.missing,
    mode: input.mode,
    nonDirectory: input.nonDirectory,
    outsideRoot: input.outsideRoot,
    prunable: input.prunable,
    resolutionUnreadable: input.resolutionUnreadable,
    statUnreadable: input.statUnreadable,
  });
  if (preStatus.failureReason !== null) {
    return failure(preStatus.failureReason);
  }
  if (preStatus.skipReason !== null) {
    return skipped(preStatus.skipReason);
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

export function decidePreStatus(input: PreStatusInput): PreStatusDecision {
  const locked = input.locked ?? false;
  const headVerified = input.headVerified ?? true;
  const failure = (failureReason: FailureReason): PreStatusDecision => ({
    failureReason,
    needsStatus: false,
    skipReason: null,
  });
  const skip = (skipReason: SkipReason): PreStatusDecision => ({
    failureReason: null,
    needsStatus: false,
    skipReason,
  });
  if (input.resolutionUnreadable === true) return failure("unreadable");
  if (input.outsideRoot === true) return failure("outside-root");
  if (input.missing === true) {
    return failure(locked ? "missing-locked" : "missing");
  }
  if (input.statUnreadable === true) return failure("unreadable");
  if (input.prunable === true) {
    return failure(locked ? "prunable-locked" : "prunable");
  }
  if (input.nonDirectory === true) return failure("unreadable");
  if (
    input.defaultBranch !== null &&
    input.entry.branch !== null &&
    input.entry.branch.length > 0 &&
    input.entry.branch === input.defaultBranch
  ) {
    return skip("default-branch");
  }
  if (locked) return skip("locked");
  if (input.mode === "remove" && !headVerified) {
    return failure("head-mismatch");
  }
  return { failureReason: null, needsStatus: true, skipReason: null };
}

export function formatRelinkFailure(
  error: RelinkWorktreeError,
  remediation: string,
): WorktreeRemovalFailure {
  if (error.kind === "shipped-skills") {
    return {
      line: `link-target shipped-skills ${error.skillsPath}: unreadable`,
      remediation: `check permissions on ${shellQuote(error.skillsPath)}`,
    };
  }
  if (error.kind === "target") {
    return {
      line: `link-target ${error.target} ${error.targetDir}: unreadable`,
      remediation: `check permissions on ${shellQuote(error.targetDir)}`,
    };
  }
  return {
    line: `relink ${error.target} ${error.entry}: ${error.message}`,
    remediation,
  };
}

export function needsWorktreeStatus(input: PreStatusInput): boolean {
  return decidePreStatus(input).needsStatus;
}

export function removalRemediations(
  context: RemovalRemediationContext,
): RemovalRemediations {
  const reportMain = `check permissions on ${shellQuote(context.path.join(context.mainCheckout, "docs/reports"))}`;
  const reportWorktree = `check permissions on ${shellQuote(context.path.join(context.worktreePath, "docs/reports"))}`;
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

const sourceNotRegularRemediation =
  "replace the source report entry with a regular file or remove it before cleanup";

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

interface PendingReportEntry {
  bytes: Uint8Array;
  destination: string;
  destinationExists: boolean;
  relativePath: string;
  source: string;
  state: ReportCandidateState;
}

interface ReportCandidateState {
  canonicalPath: string;
  failures: { failure: WorktreeRemovalFailure; relativePath: string }[];
  moves: WorktreeReportMove[];
}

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
    const validation = yield* validateReportsDirectory(options.mainCheckout);
    if (!validation.ok) {
      return stopped(
        `report-directory: ${shellQuote(validation.reportPath)} ${validation.reason}`,
        `replace ${shellQuote(validation.reportPath)} with a real directory inside the main checkout`,
      );
    }
    const canonicalMain = validation.mainCheckout;
    const mainReports = validation.path;
    const reportMain = `check permissions on ${shellQuote(mainReports)}`;
    const collisionRemediation = `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`;
    const remediationContext: RemovalRemediationContext =
      options.mode === "apply"
        ? {
            branch: options.classification.branch ?? "",
            mainCheckout: canonicalMain,
            mode: "apply",
            path,
            worktreePath: options.classification.canonicalPath,
          }
        : {
            branch: options.classification.branch ?? "",
            mainCheckout: canonicalMain,
            mergedHead: options.mergedHead,
            mode: "remove",
            path,
            worktreePath: options.classification.canonicalPath,
          };
    const remediations = {
      ...removalRemediations(remediationContext),
      reportMain,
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
      const destination = path.join(canonicalMain, move.relativePath);
      const source = move.source;
      const sourceStat = yield* attemptEffect(fs.lstat(source));
      if (!sourceStat.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${sourceStat.error.message}`,
          remediations.reportWorktree,
        );
      }
      if (sourceStat.value.type !== "File") {
        return stopped(
          `move-report: ${move.relativePath} source is not a regular file`,
          sourceNotRegularRemediation,
        );
      }
      if (move.identical) {
        const destinationStat = yield* attemptEffect(fs.lstat(destination));
        if (!destinationStat.ok) {
          if (destinationStat.error.reason._tag === "NotFound") {
            return stopped(
              `report-collision: ${move.relativePath}`,
              collisionRemediation,
            );
          }
          return stopped(
            `move-report: ${move.relativePath} ${destinationStat.error.message}`,
            remediations.reportMain,
          );
        }
        if (destinationStat.value.type !== "File") {
          return stopped(
            `report-collision: ${move.relativePath}`,
            collisionRemediation,
          );
        }
        const sourceBytes = yield* readFileAllNoFollow(source);
        if (!sourceBytes.ok) {
          return stopped(
            `move-report: ${move.relativePath} ${sourceBytes.message}`,
            remediations.reportMain,
          );
        }
        const destinationBytes = yield* readFileAllNoFollow(destination);
        if (!destinationBytes.ok) {
          return stopped(
            `move-report: ${move.relativePath} ${destinationBytes.message}`,
            remediations.reportMain,
          );
        }
        if (!bytesEqual(sourceBytes.bytes, destinationBytes.bytes)) {
          return stopped(
            `report-collision: ${move.relativePath}`,
            collisionRemediation,
          );
        }
        options.emit.info(`report ${move.relativePath} already present`);
        const removed = yield* attemptEffect(fs.remove(source));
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
      const sourceBytes = yield* readFileAllNoFollow(source);
      if (!sourceBytes.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${sourceBytes.message}`,
          remediations.reportMain,
        );
      }
      const made = yield* attemptEffect(
        fs.makeDirectory(path.dirname(destination), { recursive: true }),
      );
      if (!made.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${made.error.message}`,
          remediations.reportMain,
        );
      }
      const openedResult = yield* Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* attemptEffect(
            fs.open(destination, {
              flag: "wx",
              mode: 0o644,
              noFollow: true,
            }),
          );
          if (!opened.ok) {
            if (opened.error.reason._tag === "AlreadyExists") {
              return { kind: "already-exists" as const };
            }
            return {
              kind: "open-error" as const,
              message: opened.error.message,
            };
          }
          const written = yield* attemptEffect(
            opened.value.writeAll(sourceBytes.bytes),
          );
          if (!written.ok) {
            return {
              kind: "write-error" as const,
              message: written.error.message,
            };
          }
          return { kind: "ok" as const };
        }),
      );
      if (openedResult.kind === "open-error") {
        return stopped(
          `move-report: ${move.relativePath} ${openedResult.message}`,
          remediations.reportMain,
        );
      }
      if (openedResult.kind === "write-error") {
        const cleaned = yield* attemptEffect(fs.remove(destination));
        const failureLine = cleaned.ok
          ? `move-report: ${move.relativePath} ${openedResult.message}`
          : `move-report: ${move.relativePath} ${openedResult.message}; cleanup failed: ${cleaned.error.message}`;
        return stopped(failureLine, remediations.reportMain);
      }
      if (openedResult.kind === "already-exists") {
        const destinationStat = yield* attemptEffect(fs.lstat(destination));
        if (!destinationStat.ok) {
          if (destinationStat.error.reason._tag === "NotFound") {
            return stopped(
              `report-collision: ${move.relativePath}`,
              collisionRemediation,
            );
          }
          return stopped(
            `move-report: ${move.relativePath} ${destinationStat.error.message}`,
            remediations.reportMain,
          );
        }
        if (destinationStat.value.type !== "File") {
          return stopped(
            `report-collision: ${move.relativePath}`,
            collisionRemediation,
          );
        }
        const destinationBytes = yield* readFileAllNoFollow(destination);
        if (!destinationBytes.ok) {
          return stopped(
            `move-report: ${move.relativePath} ${destinationBytes.message}`,
            remediations.reportMain,
          );
        }
        if (!bytesEqual(sourceBytes.bytes, destinationBytes.bytes)) {
          return stopped(
            `report-collision: ${move.relativePath}`,
            collisionRemediation,
          );
        }
        options.emit.info(`report ${move.relativePath} already present`);
        const removed = yield* attemptEffect(fs.remove(source));
        if (!removed.ok) {
          return stopped(
            `move-report: ${move.relativePath} ${removed.error.message}`,
            remediations.reportWorktree,
          );
        }
        changed.reports = true;
        continue;
      }
      const verifiedStat = yield* attemptEffect(fs.lstat(destination));
      if (!verifiedStat.ok) {
        if (verifiedStat.error.reason._tag === "NotFound") {
          return stopped(
            `move-report: ${move.relativePath} verification failed`,
            remediations.reportMain,
          );
        }
        return stopped(
          `move-report: ${move.relativePath} ${verifiedStat.error.message}`,
          remediations.reportMain,
        );
      }
      if (verifiedStat.value.type !== "File") {
        return stopped(
          `move-report: ${move.relativePath} verification failed`,
          remediations.reportMain,
        );
      }
      const verifiedBytes = yield* readFileAllNoFollow(destination);
      if (!verifiedBytes.ok) {
        return stopped(
          `move-report: ${move.relativePath} ${verifiedBytes.message}`,
          remediations.reportMain,
        );
      }
      if (!bytesEqual(sourceBytes.bytes, verifiedBytes.bytes)) {
        return stopped(
          `move-report: ${move.relativePath} verification failed`,
          remediations.reportMain,
        );
      }
      const removed = yield* attemptEffect(fs.remove(source));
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
    const expectedHead =
      options.mode === "remove"
        ? options.mergedHead
        : options.classification.entry.head;
    if (expectedHead === null || !/^[0-9a-f]{40}$/.test(expectedHead)) {
      return stopped(
        `delete-branch: ${branch} missing expected head`,
        "verify the worktree head and rerun pnpm dev worktree --apply",
      );
    }
    const deletedBranch = yield* runGit([
      "update-ref",
      "-d",
      `refs/heads/${branch}`,
      expectedHead,
    ]);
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

export function readFileAllNoFollow(
  filePath: string,
): Effect.Effect<
  { bytes: Uint8Array; ok: true } | { message: string; ok: false },
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const opened = yield* attemptEffect(
        fs.open(filePath, { flag: "r", noFollow: true }),
      );
      if (!opened.ok) {
        return { message: opened.error.message, ok: false as const };
      }
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const chunk = yield* attemptEffect(opened.value.readAlloc(65536));
        if (!chunk.ok) {
          return { message: chunk.error.message, ok: false as const };
        }
        if (Option.isNone(chunk.value)) break;
        chunks.push(chunk.value.value);
        total += chunk.value.value.length;
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      return { bytes, ok: true as const };
    }),
  );
}

export function validateReportsDirectory(
  mainCheckout: string,
): Effect.Effect<
  ReportsDirectoryResult,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const rawReportPath = path.join(
      path.resolve(mainCheckout),
      "docs",
      "reports",
    );
    const mainResolved = yield* canonicalizePath(mainCheckout, true);
    if (mainResolved.issue !== null) {
      return {
        ok: false as const,
        reason: "unreadable" as const,
        reportPath: rawReportPath,
      };
    }
    const canonicalMain = mainResolved.path;
    const mainReports = path.join(canonicalMain, "docs", "reports");
    const docsPath = path.join(canonicalMain, "docs");
    const docsStat = yield* attemptEffect(fs.lstat(docsPath));
    if (!docsStat.ok) {
      if (docsStat.error.reason._tag === "NotFound") {
        return {
          mainCheckout: canonicalMain,
          ok: true as const,
          path: mainReports,
        };
      }
      return {
        ok: false as const,
        reason: "unreadable" as const,
        reportPath: mainReports,
      };
    }
    if (docsStat.value.type === "SymbolicLink") {
      return {
        ok: false as const,
        reason: "symlink component" as const,
        reportPath: mainReports,
      };
    }
    if (docsStat.value.type !== "Directory") {
      return {
        ok: false as const,
        reason: "not a directory" as const,
        reportPath: mainReports,
      };
    }
    const reportsStat = yield* attemptEffect(fs.lstat(mainReports));
    if (!reportsStat.ok) {
      if (reportsStat.error.reason._tag === "NotFound") {
        return {
          mainCheckout: canonicalMain,
          ok: true as const,
          path: mainReports,
        };
      }
      return {
        ok: false as const,
        reason: "unreadable" as const,
        reportPath: mainReports,
      };
    }
    if (reportsStat.value.type === "SymbolicLink") {
      return {
        ok: false as const,
        reason: "symlink component" as const,
        reportPath: mainReports,
      };
    }
    if (reportsStat.value.type !== "Directory") {
      return {
        ok: false as const,
        reason: "not a directory" as const,
        reportPath: mainReports,
      };
    }
    const reportsResolved = yield* canonicalizePath(mainReports, true);
    if (reportsResolved.issue !== null) {
      return {
        ok: false as const,
        reason: "unreadable" as const,
        reportPath: mainReports,
      };
    }
    if (!isInside(reportsResolved.path, canonicalMain, path)) {
      return {
        ok: false as const,
        reason: "escapes main checkout" as const,
        reportPath: mainReports,
      };
    }
    return {
      mainCheckout: canonicalMain,
      ok: true as const,
      path: reportsResolved.path,
    };
  });
}

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

export function planReportMoves(options: {
  candidates: readonly ReportMoveCandidate[];
  mainCheckout: string;
}): Effect.Effect<
  PlanReportMovesResult,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const validation = yield* validateReportsDirectory(options.mainCheckout);
    if (!validation.ok) {
      return {
        byCandidate: [],
        ok: false as const,
        reportsDirectoryFailure: {
          line: `report-directory: ${shellQuote(validation.reportPath)} ${validation.reason}`,
          remediation: `replace ${shellQuote(validation.reportPath)} with a real directory inside the main checkout`,
        },
      };
    }
    const canonicalMain = validation.mainCheckout;
    const mainReports = validation.path;
    const reportMain = `check permissions on ${shellQuote(mainReports)}`;
    const collisionRemediation = `resolve the conflicting report in ${shellQuote(mainReports)} before cleanup`;
    const sortedCandidates = [...options.candidates].sort((left, right) =>
      compareStrings(left.canonicalPath, right.canonicalPath),
    );
    const states: ReportCandidateState[] = sortedCandidates.map(
      (candidate) => ({
        canonicalPath: candidate.canonicalPath,
        failures: [],
        moves: [],
      }),
    );
    const groups = new Map<string, PendingReportEntry[]>();
    for (let index = 0; index < sortedCandidates.length; index += 1) {
      const candidate = sortedCandidates[index];
      const state = states[index];
      if (candidate === undefined || state === undefined) continue;
      const reports = [...candidate.reports].sort(compareStrings);
      for (const relativePath of reports) {
        const source = path.join(candidate.canonicalPath, relativePath);
        const destination = path.join(canonicalMain, relativePath);
        const sourceStat = yield* attemptEffect(fs.lstat(source));
        if (!sourceStat.ok) {
          state.failures.push({
            failure: {
              line: `move-report: ${relativePath} ${sourceStat.error.message}`,
              remediation: reportMain,
            },
            relativePath,
          });
          continue;
        }
        if (sourceStat.value.type !== "File") {
          state.failures.push({
            failure: {
              line: `move-report: ${relativePath} source is not a regular file`,
              remediation: sourceNotRegularRemediation,
            },
            relativePath,
          });
          continue;
        }
        const destinationStat = yield* attemptEffect(fs.lstat(destination));
        let destinationExists = false;
        if (!destinationStat.ok) {
          if (destinationStat.error.reason._tag !== "NotFound") {
            state.failures.push({
              failure: {
                line: `move-report: ${relativePath} ${destinationStat.error.message}`,
                remediation: reportMain,
              },
              relativePath,
            });
            continue;
          }
        } else {
          if (destinationStat.value.type !== "File") {
            state.failures.push({
              failure: {
                line: `report-collision: ${relativePath}`,
                remediation: collisionRemediation,
              },
              relativePath,
            });
            continue;
          }
          destinationExists = true;
        }
        const sourceBytes = yield* readFileAllNoFollow(source);
        if (!sourceBytes.ok) {
          state.failures.push({
            failure: {
              line: `move-report: ${relativePath} ${sourceBytes.message}`,
              remediation: reportMain,
            },
            relativePath,
          });
          continue;
        }
        if (destinationExists) {
          const destinationBytes = yield* readFileAllNoFollow(destination);
          if (!destinationBytes.ok) {
            state.failures.push({
              failure: {
                line: `move-report: ${relativePath} ${destinationBytes.message}`,
                remediation: reportMain,
              },
              relativePath,
            });
            continue;
          }
          if (!bytesEqual(sourceBytes.bytes, destinationBytes.bytes)) {
            state.failures.push({
              failure: {
                line: `report-collision: ${relativePath}`,
                remediation: collisionRemediation,
              },
              relativePath,
            });
            continue;
          }
        }
        const entry: PendingReportEntry = {
          bytes: sourceBytes.bytes,
          destination,
          destinationExists,
          relativePath,
          source,
          state,
        };
        const existingGroup = groups.get(relativePath);
        if (existingGroup === undefined) {
          groups.set(relativePath, [entry]);
        } else {
          existingGroup.push(entry);
        }
      }
    }
    const collisionGroups = new Set<string>();
    for (const [relativePath, entries] of groups) {
      const first = entries[0];
      if (first === undefined) continue;
      if (entries.some((entry) => !bytesEqual(first.bytes, entry.bytes))) {
        collisionGroups.add(relativePath);
        for (const entry of entries) {
          entry.state.failures.push({
            failure: {
              line: `report-collision: ${relativePath}`,
              remediation: collisionRemediation,
            },
            relativePath,
          });
        }
      }
    }
    for (const [relativePath, entries] of groups) {
      if (collisionGroups.has(relativePath)) continue;
      const eligible = entries.filter(
        (entry) => entry.state.failures.length === 0,
      );
      const existing = eligible.filter((entry) => entry.destinationExists);
      existing.sort((left, right) =>
        compareStrings(left.state.canonicalPath, right.state.canonicalPath),
      );
      for (const entry of existing) {
        entry.state.moves.push({
          destination: entry.destination,
          identical: true,
          relativePath,
          source: entry.source,
        });
      }
      const missing = eligible
        .filter((entry) => !entry.destinationExists)
        .sort((left, right) =>
          compareStrings(left.state.canonicalPath, right.state.canonicalPath),
        );
      for (let index = 0; index < missing.length; index += 1) {
        const entry = missing[index];
        if (entry === undefined) continue;
        entry.state.moves.push({
          destination: entry.destination,
          identical: index !== 0,
          relativePath,
          source: entry.source,
        });
      }
    }
    const byCandidate: ReportMoveCandidateResult[] = states.map((state) => {
      const failures = [...state.failures].sort((left, right) =>
        compareStrings(left.relativePath, right.relativePath),
      );
      const moves = [...state.moves].sort((left, right) =>
        compareStrings(left.relativePath, right.relativePath),
      );
      return {
        canonicalPath: state.canonicalPath,
        failures: failures.map((item) => item.failure),
        moves,
      };
    });
    return {
      byCandidate,
      mainCheckout: canonicalMain,
      ok: true as const,
      reportsPath: mainReports,
    };
  });
}

export function preflightRemoveWorktree(
  input: PreflightRemoveWorktreeInput,
): Effect.Effect<
  PreflightRemoveWorktreeResult,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const path = yield* Path.Path;
    const remediations = removalRemediations({
      branch: input.branch,
      mainCheckout: input.mainCheckout,
      mergedHead: input.mergedHead,
      mode: "remove",
      path,
      worktreePath: input.classification.canonicalPath,
    });
    const linkPlan = yield* inspectWorktreeLinks({
      homeDir: input.homeDir,
      mainCheckout: input.mainCheckout,
      ...(input.onCanonicalize === undefined
        ? {}
        : { onCanonicalize: input.onCanonicalize }),
      worktreePaths: [input.classification.canonicalPath],
      worktreeRoot: input.classification.canonicalPath,
    });
    const linkFailures = linkPlan.errors.map((error) =>
      formatRelinkFailure(error, remediations.relink),
    );
    const plan = yield* planReportMoves({
      candidates: [
        {
          canonicalPath: input.classification.canonicalPath,
          reports: input.classification.reports,
        },
      ],
      mainCheckout: input.mainCheckout,
    });
    if (!plan.ok) {
      return {
        absentTargets: linkPlan.absentTargets,
        failures: [plan.reportsDirectoryFailure, ...linkFailures],
        ok: false as const,
      };
    }
    const candidate = plan.byCandidate[0];
    const candidateFailures = candidate?.failures ?? [];
    const failures = [...linkFailures, ...candidateFailures];
    if (failures.length > 0) {
      return {
        absentTargets: linkPlan.absentTargets,
        failures,
        ok: false as const,
      };
    }
    return {
      absentTargets: linkPlan.absentTargets,
      ok: true as const,
      plan: {
        relinkActions: linkPlan.actions,
        reportMoves: candidate?.moves ?? [],
      },
    };
  });
}
