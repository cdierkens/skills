import { Effect, FileSystem, Path, Result } from "effect";

import type {
  CommandRunner,
  TrackerAdapter,
  TrackerError,
  TrackerIssue,
} from "./tracker/types";

import { SdlcStateError } from "./errors";
import { errorMessage } from "./errors";
import {
  parseSdlcBlock,
  renderSdlcBlock,
  replaceSdlcBlock,
} from "./sdlc-block";
import {
  artifactSha256,
  type EvidenceContext,
  evidenceGitState,
  evidenceOnlyDelta,
  fullShaPattern,
  gitChangedPaths,
  gitCommitExists,
  gitRevParseHead,
  gitWorktreeEntries,
  parseDateIso,
  parseTicketReferenceText,
  reportSha256,
  validateRepoRelativePath,
  validateWorktreePath,
} from "./sdlc-evidence";
import {
  buildCheckResult,
  buildStatus,
  evaluateGate,
  evaluateGates,
  gateReportExpectations,
  genericGateRemediationFor,
  labelMirrorFailures,
  legacyWarning,
  validateFollowupReportEvidence,
} from "./sdlc-gates";
import {
  applyStageTransition,
  computeFollowUpState,
  gateOwnerSkill,
  gatesThroughStage,
  prGates,
  type SdlcCheckJson,
  type SdlcCheckPr,
  type SdlcGate,
  sdlcGates,
  type SdlcRecord,
  type SdlcStage,
  sdlcStageIndex,
  sdlcStages,
  type SdlcStatusAllJson,
  type SdlcStatusJson,
  type SdlcWaiverGate,
  type SdlcWarning,
  waivableGates,
} from "./sdlc-state";
import {
  defaultGitHubTrackerConfig,
  missingTicketBodySections,
  readTrackerConfigDocument,
} from "./tracker/config";
import { makeGitHubTracker } from "./tracker/github";
import { missingRequiredLabelKinds } from "./tracker/labels";

const cliUsageRemediation =
  "pnpm dev sdlc <status|check|record> [options]";
const scriptUsageRemediation =
  "node scripts/sdlc.mjs <status|check|record> [options]";
const deltaRemediation =
  "rebase on the recorded head and rerun the affected stage or use an evidence-only report commit";

const usageRemediationFor = (entry: "cli" | "script"): string =>
  entry === "cli" ? cliUsageRemediation : scriptUsageRemediation;

const cliHelpLines = [
  "Usage: pnpm dev sdlc <status|check|record> [options]",
  "  status --ticket <n> [--json] | --all [--json]",
  "  check --ticket <n> [--head <sha>] [--json] | --pr <n> [--json]",
  "  record --ticket <n> [options]",
];

const scriptHelpLines = [
  "Usage: node scripts/sdlc.mjs <status|check|record> [options]",
  "  status --ticket <n> --root <repo-root> [--json] | --all --root <repo-root> [--json]",
  "  check --ticket <n> --root <repo-root> [--head <sha>] [--json] | --pr <n> --root <repo-root> [--json]",
  "  record --ticket <n> --root <repo-root> [options]",
];

export interface SdlcCommandOptions<R = never> {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly entry: "cli" | "script";
  readonly now?: () => string;
  readonly run: CommandRunner<R>;
  readonly tracker?: TrackerAdapter<R>;
}

export interface SdlcCommandResult {
  readonly events: readonly SdlcEvent[];
  readonly exitCode: number;
  readonly stderr: string;
  readonly stdout: string;
}

export interface SdlcEvent {
  readonly line: string;
  readonly stream: "stderr" | "stdout";
}

interface CheckArgs {
  readonly head?: string;
  readonly json: boolean;
  readonly kind: "check";
  readonly pr?: number;
  readonly ticket?: number;
}

interface HelpArgs {
  readonly kind: "help";
}

type ParsedArgs = CheckArgs | HelpArgs | RecordArgs | StatusArgs;

type ParseResult =
  | { readonly message: string; readonly ok: false; readonly remediation: string }
  | { readonly ok: true; readonly value: ParsedArgs };

interface RecordArgs {
  readonly approvedBy?: string | undefined;
  readonly approvePlan: boolean;
  readonly approveRelease: boolean;
  readonly approveSpec: boolean;
  readonly blocked?: string | undefined;
  readonly branch?: string | undefined;
  readonly cleanup?: string | undefined;
  readonly clearBlocked: boolean;
  readonly complete: boolean;
  readonly followUpDue?: string | undefined;
  readonly followupReport?: string | undefined;
  readonly head?: string | undefined;
  readonly implementReport?: string | undefined;
  readonly kind: "record";
  readonly note?: string | undefined;
  readonly plan?: string | undefined;
  readonly planCheck?: string | undefined;
  readonly planReport?: string | undefined;
  readonly readinessReport?: string | undefined;
  readonly reason?: string | undefined;
  readonly releaseCommit?: string | undefined;
  readonly releaseReport?: string | undefined;
  readonly reviewReport?: string | undefined;
  readonly spec?: string | undefined;
  readonly specCheck?: string | undefined;
  readonly specReport?: string | undefined;
  readonly stage?: SdlcStage | undefined;
  readonly ticket: number;
  readonly verifyReport?: string | undefined;
  readonly waive?: string | undefined;
  readonly worktree?: string | undefined;
  readonly worktreeStatus?: "active" | "cleanup-pending" | "removed" | undefined;
}

interface StatusArgs {
  readonly all: boolean;
  readonly json: boolean;
  readonly kind: "status";
  readonly ticket?: number;
}

const isSdlcStage = (value: string): value is SdlcStage =>
  sdlcStages.some((stage) => stage === value);

const isWaiverGate = (value: string): value is SdlcWaiverGate =>
  waivableGates.some((gate) => gate === value);

const isWorktreeStatus = (
  value: string,
): value is "active" | "cleanup-pending" | "removed" =>
  value === "active" ||
  value === "cleanup-pending" ||
  value === "removed";

const isPositiveInteger = (value: string): boolean =>
  /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));

const parseError = (
  message: string,
  remediation: string,
): ParseResult => ({ message, ok: false, remediation });

const splitOption = (
  arg: string,
): { readonly inline?: string; readonly name: string } => {
  const equals = arg.indexOf("=");
  if (equals === -1) return { name: arg };
  return { inline: arg.slice(equals + 1), name: arg.slice(0, equals) };
};

const parseStatusArgs = (
  args: readonly string[],
  remediation: string,
): ParseResult => {
  let all = false;
  let json = false;
  let ticket: number | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const raw = args[index] ?? "";
    const option = splitOption(raw);
    if (option.name === "--all") {
      if (all) return parseError("duplicate option --all", remediation);
      all = true;
    } else if (option.name === "--json") {
      if (json) return parseError("duplicate option --json", remediation);
      json = true;
    } else if (option.name === "--ticket") {
      if (ticket !== undefined) {
        return parseError("duplicate option --ticket", remediation);
      }
      let value = option.inline;
      if (value === undefined) {
        value = args[index + 1];
        if (value === undefined) {
          return parseError("--ticket requires a value", remediation);
        }
        index += 1;
      }
      if (!isPositiveInteger(value)) {
        return parseError("--ticket must be a positive integer", remediation);
      }
      ticket = Number(value);
    } else if (option.name.startsWith("--")) {
      return parseError(`unknown option ${option.name}`, remediation);
    } else {
      return parseError(`unexpected argument ${raw}`, remediation);
    }
  }
  if (all && ticket !== undefined) {
    return parseError("--all and --ticket cannot be combined", remediation);
  }
  if (!all && ticket === undefined) {
    return parseError("status requires --ticket <n> or --all", remediation);
  }
  return {
    ok: true,
    value: {
      all,
      json,
      kind: "status",
      ...(ticket !== undefined ? { ticket } : {}),
    },
  };
};

const parseCheckArgs = (
  args: readonly string[],
  remediation: string,
): ParseResult => {
  let head: string | undefined;
  let json = false;
  let pr: number | undefined;
  let ticket: number | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const raw = args[index] ?? "";
    const option = splitOption(raw);
    if (option.name === "--json") {
      if (json) return parseError("duplicate option --json", remediation);
      json = true;
    } else if (option.name === "--ticket" || option.name === "--pr") {
      if (option.name === "--ticket" && ticket !== undefined) {
        return parseError("duplicate option --ticket", remediation);
      }
      if (option.name === "--pr" && pr !== undefined) {
        return parseError("duplicate option --pr", remediation);
      }
      let value = option.inline;
      if (value === undefined) {
        value = args[index + 1];
        if (value === undefined) {
          return parseError(`${option.name} requires a value`, remediation);
        }
        index += 1;
      }
      if (!isPositiveInteger(value)) {
        return parseError(
          `${option.name} must be a positive integer`,
          remediation,
        );
      }
      if (option.name === "--ticket") ticket = Number(value);
      else pr = Number(value);
    } else if (option.name === "--head") {
      if (head !== undefined) {
        return parseError("duplicate option --head", remediation);
      }
      let value = option.inline;
      if (value === undefined) {
        value = args[index + 1];
        if (value === undefined) {
          return parseError("--head requires a value", remediation);
        }
        index += 1;
      }
      if (!fullShaPattern.test(value)) {
        return parseError(
          "--head must be a 40-character lowercase hex SHA",
          remediation,
        );
      }
      head = value;
    } else if (option.name.startsWith("--")) {
      return parseError(`unknown option ${option.name}`, remediation);
    } else {
      return parseError(`unexpected argument ${raw}`, remediation);
    }
  }
  if (ticket !== undefined && pr !== undefined) {
    return parseError("--ticket and --pr cannot be combined", remediation);
  }
  if (ticket === undefined && pr === undefined) {
    return parseError("check requires --ticket <n> or --pr <n>", remediation);
  }
  if (head !== undefined && ticket === undefined) {
    return parseError("--head is only allowed with --ticket", remediation);
  }
  return {
    ok: true,
    value: {
      json,
      kind: "check",
      ...(head !== undefined ? { head } : {}),
      ...(pr !== undefined ? { pr } : {}),
      ...(ticket !== undefined ? { ticket } : {}),
    },
  };
};

const recordBooleanFlags = new Set([
  "--approve-plan",
  "--approve-release",
  "--approve-spec",
  "--clear-blocked",
  "--complete",
]);

const recordValueFlags = new Set([
  "--approved-by",
  "--blocked",
  "--branch",
  "--cleanup",
  "--follow-up-due",
  "--followup-report",
  "--head",
  "--implement-report",
  "--note",
  "--plan",
  "--plan-check",
  "--plan-report",
  "--readiness-report",
  "--reason",
  "--release-commit",
  "--release-report",
  "--review-report",
  "--spec",
  "--spec-check",
  "--spec-report",
  "--stage",
  "--ticket",
  "--verify-report",
  "--waive",
  "--worktree",
  "--worktree-status",
]);

const parseRecordArgs = (
  args: readonly string[],
  remediation: string,
): ParseResult => {
  const values = new Map<string, string>();
  const booleans = new Set<string>();
  for (let index = 0; index < args.length; index += 1) {
    const raw = args[index] ?? "";
    const option = splitOption(raw);
    if (recordBooleanFlags.has(option.name)) {
      if (option.inline !== undefined) {
        return parseError(
          `${option.name} does not take a value`,
          remediation,
        );
      }
      if (booleans.has(option.name)) {
        return parseError(`duplicate option ${option.name}`, remediation);
      }
      booleans.add(option.name);
      continue;
    }
    if (recordValueFlags.has(option.name)) {
      if (values.has(option.name)) {
        return parseError(`duplicate option ${option.name}`, remediation);
      }
      let value = option.inline;
      if (value === undefined) {
        value = args[index + 1];
        if (value === undefined) {
          return parseError(`${option.name} requires a value`, remediation);
        }
        index += 1;
      }
      values.set(option.name, value);
      continue;
    }
    if (option.name.startsWith("--")) {
      return parseError(`unknown option ${option.name}`, remediation);
    }
    return parseError(`unexpected argument ${raw}`, remediation);
  }
  const ticketRaw = values.get("--ticket");
  if (ticketRaw === undefined) {
    return parseError("--ticket is required", remediation);
  }
  if (!isPositiveInteger(ticketRaw)) {
    return parseError("--ticket must be a positive integer", remediation);
  }
  const stageRaw = values.get("--stage");
  let stage: SdlcStage | undefined;
  if (stageRaw !== undefined) {
    if (!isSdlcStage(stageRaw)) {
      return parseError(`invalid stage: ${stageRaw}`, remediation);
    }
    stage = stageRaw;
  }
  const worktreeStatusRaw = values.get("--worktree-status");
  let worktreeStatus: "active" | "cleanup-pending" | "removed" | undefined;
  if (worktreeStatusRaw !== undefined) {
    if (!isWorktreeStatus(worktreeStatusRaw)) {
      return parseError(
        `invalid worktree status: ${worktreeStatusRaw}`,
        remediation,
      );
    }
    worktreeStatus = worktreeStatusRaw;
  }
  const head = values.get("--head");
  if (head !== undefined && !fullShaPattern.test(head)) {
    return parseError(
      "--head must be a 40-character lowercase hex SHA",
      remediation,
    );
  }
  const releaseCommit = values.get("--release-commit");
  if (releaseCommit !== undefined && !fullShaPattern.test(releaseCommit)) {
    return parseError(
      "--release-commit must be a 40-character hex SHA",
      remediation,
    );
  }
  const cleanup = values.get("--cleanup");
  if (cleanup?.trim().length === 0) {
    return parseError("--cleanup requires non-empty text", remediation);
  }
  const get = (name: string): string | undefined => values.get(name);
  const record: RecordArgs = {
    approvePlan: booleans.has("--approve-plan"),
    approveRelease: booleans.has("--approve-release"),
    approveSpec: booleans.has("--approve-spec"),
    clearBlocked: booleans.has("--clear-blocked"),
    complete: booleans.has("--complete"),
    kind: "record",
    ticket: Number(ticketRaw),
    ...(get("--approved-by") !== undefined
      ? { approvedBy: get("--approved-by") }
      : {}),
    ...(get("--blocked") !== undefined ? { blocked: get("--blocked") } : {}),
    ...(get("--branch") !== undefined ? { branch: get("--branch") } : {}),
    ...(cleanup !== undefined ? { cleanup } : {}),
    ...(get("--follow-up-due") !== undefined
      ? { followUpDue: get("--follow-up-due") }
      : {}),
    ...(get("--followup-report") !== undefined
      ? { followupReport: get("--followup-report") }
      : {}),
    ...(head !== undefined ? { head } : {}),
    ...(get("--implement-report") !== undefined
      ? { implementReport: get("--implement-report") }
      : {}),
    ...(get("--note") !== undefined ? { note: get("--note") } : {}),
    ...(get("--plan") !== undefined ? { plan: get("--plan") } : {}),
    ...(get("--plan-check") !== undefined
      ? { planCheck: get("--plan-check") }
      : {}),
    ...(get("--plan-report") !== undefined
      ? { planReport: get("--plan-report") }
      : {}),
    ...(get("--readiness-report") !== undefined
      ? { readinessReport: get("--readiness-report") }
      : {}),
    ...(get("--reason") !== undefined ? { reason: get("--reason") } : {}),
    ...(releaseCommit !== undefined ? { releaseCommit } : {}),
    ...(get("--release-report") !== undefined
      ? { releaseReport: get("--release-report") }
      : {}),
    ...(get("--review-report") !== undefined
      ? { reviewReport: get("--review-report") }
      : {}),
    ...(get("--spec") !== undefined ? { spec: get("--spec") } : {}),
    ...(get("--spec-check") !== undefined
      ? { specCheck: get("--spec-check") }
      : {}),
    ...(get("--spec-report") !== undefined
      ? { specReport: get("--spec-report") }
      : {}),
    ...(stage !== undefined ? { stage } : {}),
    ...(get("--verify-report") !== undefined
      ? { verifyReport: get("--verify-report") }
      : {}),
    ...(get("--waive") !== undefined ? { waive: get("--waive") } : {}),
    ...(get("--worktree") !== undefined
      ? { worktree: get("--worktree") }
      : {}),
    ...(worktreeStatus !== undefined ? { worktreeStatus } : {}),
  };
  return { ok: true, value: record };
};

export const parseSdlcArgs = (
  args: readonly string[],
  entry: "cli" | "script",
): ParseResult => {
  const remediation = usageRemediationFor(entry);
  const command = args[0];
  if (command === undefined) {
    return parseError("sdlc requires a command", remediation);
  }
  if (command === "--help" || command === "-h" || command === "help") {
    if (args.length > 1) {
      return parseError(`${command} takes no arguments`, remediation);
    }
    return { ok: true, value: { kind: "help" } };
  }
  if (command === "status") {
    return parseStatusArgs(args.slice(1), remediation);
  }
  if (command === "check") {
    return parseCheckArgs(args.slice(1), remediation);
  }
  if (command === "record") {
    return parseRecordArgs(args.slice(1), remediation);
  }
  return parseError(`unknown sdlc command "${command}"`, remediation);
};

const resultFromEvents = (
  events: readonly SdlcEvent[],
  exitCode: number,
): SdlcCommandResult => {
  const stdout = events
    .filter((event) => event.stream === "stdout")
    .map((event) => event.line)
    .join("\n");
  const stderr = events
    .filter((event) => event.stream === "stderr")
    .map((event) => event.line)
    .join("\n");
  return { events, exitCode, stderr, stdout };
};

const errorResult = (message: string, remediation: string): SdlcCommandResult =>
  resultFromEvents(
    [
      { line: `error: ${message}`, stream: "stderr" },
      { line: `remediation: ${remediation}`, stream: "stderr" },
    ],
    1,
  );

const outputResult = (lines: readonly string[], exitCode = 0): SdlcCommandResult =>
  resultFromEvents(
    lines.map((line) => ({ line, stream: "stdout" as const })),
    exitCode,
  );

const fail = (message: string, remediation: string) =>
  Effect.fail(new SdlcStateError({ message, remediation }));

const mapTrackerError = (error: TrackerError): SdlcStateError => {
  switch (error.code) {
    case "auth_failed":
      return new SdlcStateError({
        message: "gh is not authenticated",
        remediation: "run gh auth login or set GH_TOKEN",
      });
    case "cli_missing":
      return new SdlcStateError({
        message: "gh CLI is missing or not on PATH",
        remediation: "install GitHub CLI and run gh auth login or set GH_TOKEN",
      });
    case "command_failed":
      return new SdlcStateError({
        message: "gh command failed",
        remediation: "check the command detail and retry",
      });
    case "invalid_output":
      return new SdlcStateError({
        message: "invalid gh output",
        remediation: "check gh version and try again",
      });
    case "rate_limited":
      return new SdlcStateError({
        message: "gh rate limit reached",
        remediation: "retry later or use GH_TOKEN with available quota",
      });
    case "unsupported":
      return new SdlcStateError({
        message: "unsupported tracker operation",
        remediation: "use a supported GitHub tracker config",
      });
  }
};

const stageLabelsFor = (config: TrackerAdapter["config"]): string[] =>
  sdlcStages.map((stage) => {
    const label = config.labels[`stage-${stage}`];
    return label !== undefined && label.trim().length > 0
      ? label.trim()
      : `stage:${stage}`;
  });

const blockedLabelFor = (config: TrackerAdapter["config"]): string => {
  const label = config.labels.blocked;
  return label !== undefined && label.trim().length > 0
    ? label.trim()
    : "blocked";
};

const noTicketLabelFor = (config: TrackerAdapter["config"]): string => {
  const label = config.labels["no-ticket"];
  return label !== undefined && label.trim().length > 0
    ? label.trim()
    : "no-ticket";
};

const getIssueOrFail = <R>(
  tracker: TrackerAdapter<R>,
  ticket: number,
): Effect.Effect<TrackerIssue, SdlcStateError, R> =>
  tracker.getIssue(ticket).pipe(Effect.mapError(mapTrackerError));

const renderStatusLines = (status: SdlcStatusJson): string[] => {
  const lines: string[] = [];
  const ticket =
    status.ticket === null ? "?" : String(status.ticket);
  lines.push(`ticket #${ticket}: ${status.title ?? "no title"}`);
  lines.push(`stage: ${status.stage ?? "none"}`);
  if (status.blocked !== null) {
    lines.push(`blocked: ${status.blocked.reason}`);
  }
  if (status.worktree !== null) {
    lines.push(
      `worktree: ${status.worktree.branch} ${status.worktree.path} ${status.worktree.status} cleanup ${status.worktree.cleanup}`,
    );
  }
  for (const gate of status.gates) {
    lines.push(`gate ${gate.gate}: ${gate.status} ${gate.detail}`);
  }
  for (const waiver of status.waivers) {
    lines.push(
      `waiver ${waiver.gate}: ${waiver.reason} (approved by ${waiver.approvedBy} at ${waiver.approvedAt})`,
    );
  }
  lines.push(
    `follow-up: ${status.followUp.state} ${status.followUp.dueAt ?? "none"}`,
  );
  lines.push(
    `next skill: ${status.nextSkill ?? "none"} (${status.nextReason})`,
  );
  for (const warning of status.warnings) {
    if (warning.kind === "legacy-ticket") {
      lines.push(
        `warning legacy-ticket #${warning.ticket ?? ticket}: ${warning.message}`,
      );
    } else {
      lines.push(
        `warning stale-worktree ${warning.path ?? ""}: ${warning.message}`,
      );
    }
  }
  return lines;
};

const emptyNoTicketCheck = (
  pr: {
    readonly headRefOid: string;
    readonly labels: readonly string[];
    readonly number: number;
  },
): SdlcCheckJson => ({
  approvals: { plan: null, release: null, spec: null },
  artifacts: { plan: null, spec: null },
  blocked: null,
  failures: [],
  followUp: { dueAt: null, state: "none" },
  gates: [],
  hasRecord: false,
  heads: {
    cleanup: null,
    implemented: null,
    reviewed: null,
    validated: null,
  },
  issueState: null,
  nextReason: "no-ticket",
  nextSkill: null,
  ok: true,
  pr: {
    headRefOid: pr.headRefOid,
    labels: [...pr.labels],
    noTicket: true,
    number: pr.number,
  },
  schemaVersion: 1,
  stage: null,
  ticket: null,
  title: null,
  waivers: [],
  warnings: [],
  worktree: null,
});

const unresolvedPrCheck = (
  pr: {
    readonly headRefOid: string;
    readonly labels: readonly string[];
    readonly number: number;
  },
  failure: { readonly message: string; readonly remediation?: string },
): SdlcCheckJson => ({
  approvals: { plan: null, release: null, spec: null },
  artifacts: { plan: null, spec: null },
  blocked: null,
  failures: [
    {
      gate: "ticket-ref",
      message: failure.message,
      remediation: failure.remediation ?? "fix the ticket reference",
    },
  ],
  followUp: { dueAt: null, state: "none" },
  gates: [],
  hasRecord: false,
  heads: {
    cleanup: null,
    implemented: null,
    reviewed: null,
    validated: null,
  },
  issueState: null,
  nextReason: "ticket-reference-error",
  nextSkill: null,
  ok: false,
  pr: {
    headRefOid: pr.headRefOid,
    labels: [...pr.labels],
    noTicket: false,
    number: pr.number,
  },
  schemaVersion: 1,
  stage: null,
  ticket: null,
  title: null,
  waivers: [],
  warnings: [],
  worktree: null,
});

const normalizeRelativePath = (relative: string): string =>
  relative.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");

const runStatus = <R>(
  args: StatusArgs,
  tracker: TrackerAdapter<R>,
  root: string,
  run: CommandRunner<R>,
  now: string,
): Effect.Effect<SdlcCommandResult, SdlcStateError, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const stageLabels = stageLabelsFor(tracker.config);
    if (args.all) {
      const issues = yield* tracker
        .listOpenIssuesAll()
        .pipe(Effect.mapError(mapTrackerError));
      const tickets: SdlcStatusJson[] = [];
      const activePaths = new Set<string>();
      for (const issue of issues) {
        const block = yield* parseSdlcBlock(issue.body, issue.number);
        if (block.kind === "error") {
          return yield* fail(block.message, block.remediation);
        }
        const record = block.kind === "ok" ? block.record : null;
        const gates = yield* evaluateGates({
          issue,
          mode: "status",
          record,
          root,
          run,
        });
        const warning = legacyWarning({ issue, record, stageLabels });
        const status = buildStatus({
          extraWarnings: warning === null ? [] : [warning],
          gates: gates.gates,
          issue,
          now,
          record,
          stageLabels,
        });
        tickets.push(status);
        if (
          record !== null &&
          issue.state === "open" &&
          !(record.stage === "follow-up" && record.completedAt !== undefined)
        ) {
          activePaths.add(normalizeRelativePath(record.worktree.path));
        }
      }
      const worktreeWarnings: SdlcWarning[] = [];
      const entries = yield* gitWorktreeEntries({ root, run });
      if (entries.ok) {
        const path = yield* Path.Path;
        const mainEntry = entries.value[0];
        const mainResolved = path.resolve(mainEntry?.path ?? root);
        for (const [index, entry] of entries.value.entries()) {
          if (index === 0) continue;
          const entryResolved = path.resolve(entry.path);
          if (entryResolved === mainResolved) continue;
          const relative = normalizeRelativePath(
            path.relative(mainResolved, entryResolved),
          );
          if (activePaths.has(relative)) continue;
          worktreeWarnings.push({
            kind: "stale-worktree",
            message:
              "worktree is not referenced by an active open ticket record",
            path: relative,
          });
        }
        worktreeWarnings.sort((left, right) =>
          (left.path ?? "").localeCompare(right.path ?? ""),
        );
      }
      if (args.json) {
        const output: SdlcStatusAllJson = {
          schemaVersion: 1,
          tickets,
          worktreeWarnings,
        };
        return outputResult([JSON.stringify(output, null, 2)]);
      }
      const lines: string[] = [];
      for (const ticket of tickets) {
        lines.push(...renderStatusLines(ticket));
      }
      for (const warning of worktreeWarnings) {
        lines.push(
          `warning stale-worktree ${warning.path ?? ""}: ${warning.message}`,
        );
      }
      return outputResult(lines);
    }
    if (args.ticket === undefined) {
      return outputResult([], 1);
    }
    const issue = yield* getIssueOrFail(tracker, args.ticket);
    const block = yield* parseSdlcBlock(issue.body, args.ticket);
    if (block.kind === "error") {
      return yield* fail(block.message, block.remediation);
    }
    const record = block.kind === "ok" ? block.record : null;
    const gates = yield* evaluateGates({
      issue,
      mode: "status",
      record,
      root,
      run,
    });
    const warning = legacyWarning({ issue, record, stageLabels });
    const status = buildStatus({
      extraWarnings: warning === null ? [] : [warning],
      gates: gates.gates,
      issue,
      now,
      record,
      stageLabels,
    });
    if (args.json) {
      return outputResult([JSON.stringify(status, null, 2)]);
    }
    return outputResult(renderStatusLines(status));
  });

const checkLines = (
  header: string,
  check: SdlcCheckJson,
): string[] => {
  const lines = [header];
  if (!check.ok) {
    for (const failure of check.failures) {
      lines.push(`fail ${failure.gate}: ${failure.message}`);
      lines.push(`remediation: ${failure.remediation}`);
    }
  }
  return lines;
};

const runCheck = <R>(
  args: CheckArgs,
  tracker: TrackerAdapter<R>,
  root: string,
  run: CommandRunner<R>,
  now: string,
): Effect.Effect<SdlcCommandResult, SdlcStateError, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const stageLabels = stageLabelsFor(tracker.config);
    const blockedLabel = blockedLabelFor(tracker.config);
    const noTicketLabel = noTicketLabelFor(tracker.config);
    if (args.pr !== undefined) {
      const pr = yield* tracker
        .getPullRequest(args.pr)
        .pipe(Effect.mapError(mapTrackerError));
      if (
        pr.labels.some(
          (label) => label.toLowerCase() === noTicketLabel.toLowerCase(),
        )
      ) {
        const check = emptyNoTicketCheck(pr);
        if (args.json) return outputResult([JSON.stringify(check, null, 2)]);
        return outputResult([`no-ticket label ${noTicketLabel}: skipped`]);
      }
      const currentRepo = yield* tracker
        .getRepoNameWithOwner()
        .pipe(Effect.mapError(mapTrackerError));
      const referenceResult = parseTicketReferenceText(
        `${pr.title}\n${pr.body}`,
        { currentRepo },
      );
      if (!referenceResult.ok) {
        const check = unresolvedPrCheck(pr, referenceResult);
        if (args.json) return outputResult([JSON.stringify(check, null, 2)], 1);
        return outputResult(
          checkLines(`check pr #${pr.number}: fail`, check),
          1,
        );
      }
      if (referenceResult.value.length === 0) {
        const check = unresolvedPrCheck(pr, {
          message: "missing ticket reference",
          remediation: "add Ticket: #<number> or label no-ticket",
        });
        if (args.json) return outputResult([JSON.stringify(check, null, 2)], 1);
        return outputResult(
          checkLines(`check pr #${pr.number}: fail`, check),
          1,
        );
      }
      if (referenceResult.value.length > 1) {
        const check = unresolvedPrCheck(pr, {
          message: `ambiguous ticket references ${referenceResult.value.map((number) => `#${number}`).join(", ")}`,
          remediation: "name one ticket in the pull request",
        });
        if (args.json) return outputResult([JSON.stringify(check, null, 2)], 1);
        return outputResult(
          checkLines(`check pr #${pr.number}: fail`, check),
          1,
        );
      }
      const ticket = referenceResult.value[0];
      if (ticket === undefined) {
        return yield* fail("missing ticket reference", "add Ticket: #<number> or label no-ticket");
      }
      const issue = yield* getIssueOrFail(tracker, ticket);
      const block = yield* parseSdlcBlock(issue.body, ticket);
      const recordFailures: { message: string; remediation: string }[] = [];
      let record: null | SdlcRecord = null;
      if (block.kind === "absent") {
        recordFailures.push({
          message: "missing stage record",
          remediation:
            "create the stage record at plan or repair the state block",
        });
      } else if (block.kind === "error") {
        recordFailures.push({
          message: block.message,
          remediation: block.remediation,
        });
      } else {
        record = block.record;
        if (record.stage !== "release" && record.stage !== "follow-up") {
          recordFailures.push({
            message: `record stage ${record.stage} is before release`,
            remediation:
              "complete plan, spec, implement, review, validate, and release readiness before opening a release PR",
          });
        }
      }
      const gates = yield* evaluateGates({
        expectedHead: pr.headRefOid,
        issue,
        mode: "pr",
        record,
        root,
        run,
      });
      const headFailures: { message: string; remediation: string }[] = [];
      if (record !== null) {
        const ctx: EvidenceContext<R> = { root, run };
        for (const [laterLabel, laterHead, earlierHead] of [
          ["reviewed", record.heads.reviewed, record.heads.implemented],
          ["validated", record.heads.validated, record.heads.reviewed],
        ] as const) {
          if (laterHead === undefined || earlierHead === undefined) continue;
          if (laterHead === earlierHead) continue;
          const chainDelta = yield* evidenceOnlyDelta(ctx, earlierHead, laterHead);
          if (chainDelta.ok) continue;
          if (chainDelta.message.startsWith("commit ")) {
            headFailures.push({
              message: `head mismatch: ${laterLabel} expected ${earlierHead} got ${laterHead}`,
              remediation: deltaRemediation,
            });
          } else {
            headFailures.push({
              message: chainDelta.message,
              remediation: chainDelta.remediation ?? deltaRemediation,
            });
          }
        }
        for (const [label, head] of [
          ["reviewed", record.heads.reviewed],
          ["validated", record.heads.validated],
        ] as const) {
          if (head === undefined) continue;
          if (head === pr.headRefOid) continue;
          const delta = yield* evidenceOnlyDelta(ctx, head, pr.headRefOid);
          if (delta.ok) continue;
          if (delta.message.startsWith("commit ")) {
            headFailures.push({
              message: `head mismatch: ${label} expected ${pr.headRefOid} got ${head}`,
              remediation: deltaRemediation,
            });
          } else {
            headFailures.push({
              message: delta.message,
              remediation: delta.remediation ?? deltaRemediation,
            });
          }
        }
      }
      const warning = legacyWarning({ issue, record, stageLabels });
      const prInfo: SdlcCheckPr = {
        headRefOid: pr.headRefOid,
        labels: [...pr.labels],
        noTicket: false,
        number: pr.number,
        ticket,
      };
      const check = buildCheckResult({
        gates: gates.gates,
        headFailures,
        issue,
        mode: "pr",
        now,
        pr: prInfo,
        record,
        recordFailures,
        stageLabels,
        warnings: warning === null ? [] : [warning],
      });
      if (args.json) {
        return outputResult([JSON.stringify(check, null, 2)], check.ok ? 0 : 1);
      }
      return outputResult(
        checkLines(
          `check pr #${pr.number} ticket #${ticket}: ${check.ok ? "pass" : "fail"}`,
          check,
        ),
        check.ok ? 0 : 1,
      );
    }
    if (args.ticket === undefined) {
      return outputResult([], 1);
    }
    const ticket = args.ticket;
    const issue = yield* getIssueOrFail(tracker, ticket);
    const block = yield* parseSdlcBlock(issue.body, ticket);
    const recordFailures: { message: string; remediation: string }[] = [];
    let record: null | SdlcRecord = null;
    if (block.kind === "error") {
      recordFailures.push({
        message: block.message,
        remediation: block.remediation,
      });
    } else if (block.kind === "ok") {
      record = block.record;
    }
    const ctx: EvidenceContext<R> = { root, run };
    const headFailures: { message: string; remediation: string }[] = [];
    let expectedHead: string | undefined = args.head;
    const needsHead =
      record !== null &&
      (record.stage === "implement" ||
        record.stage === "review" ||
        record.stage === "validate" ||
        record.stage === "release" ||
        record.stage === "follow-up");
    if (expectedHead === undefined && needsHead) {
      const headResult = yield* gitRevParseHead(ctx);
      if (headResult.ok) {
        expectedHead = headResult.value;
      } else {
        headFailures.push({
          message: headResult.message,
          remediation:
            headResult.remediation ??
            "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
        });
      }
    }
    const gates = yield* evaluateGates({
      ...(expectedHead !== undefined ? { expectedHead } : {}),
      issue,
      mode: "check",
      record,
      root,
      run,
    });
    const labelFailures =
      record === null
        ? []
        : labelMirrorFailures({
            blockedLabel,
            issueLabels: issue.labels,
            record,
            stageLabels,
          });
    const headChainFailure = (
      label: string,
      expectedHeadValue: string,
      head: string,
      deltaMessage: string,
      remediation: string | undefined,
    ): { message: string; remediation: string } => {
      if (deltaMessage.startsWith("commit ")) {
        return {
          message: `head mismatch: ${label} expected ${expectedHeadValue} got ${head}`,
          remediation: deltaRemediation,
        };
      }
      return {
        message: deltaMessage,
        remediation: remediation ?? deltaRemediation,
      };
    };
    if (
      record !== null &&
      expectedHead !== undefined &&
      (record.stage === "implement" ||
        record.stage === "review" ||
        record.stage === "validate" ||
        record.stage === "release")
    ) {
      const stageIndex = sdlcStageIndex(record.stage);
      const heads: readonly (readonly [string, string | undefined])[] =
        stageIndex >= sdlcStageIndex("validate")
          ? [
              ["implemented", record.heads.implemented],
              ["reviewed", record.heads.reviewed],
              ["validated", record.heads.validated],
            ]
          : stageIndex >= sdlcStageIndex("review")
            ? [
                ["implemented", record.heads.implemented],
                ["reviewed", record.heads.reviewed],
              ]
            : [["implemented", record.heads.implemented]];
      for (const [label, head] of heads) {
        if (head === undefined) continue;
        if (head === expectedHead) continue;
        const delta = yield* evidenceOnlyDelta(ctx, head, expectedHead);
        if (delta.ok) continue;
        headFailures.push(
          headChainFailure(
            label,
            expectedHead,
            head,
            delta.message,
            delta.remediation,
          ),
        );
      }
      const chain: readonly (readonly [string, string | undefined, string])[] =
        stageIndex >= sdlcStageIndex("validate")
          ? [
              ["reviewed", record.heads.reviewed, "implemented"],
              ["validated", record.heads.validated, "reviewed"],
            ]
          : stageIndex >= sdlcStageIndex("review")
            ? [["reviewed", record.heads.reviewed, "implemented"]]
            : [];
      for (const [laterLabel, laterHead, earlierLabel] of chain) {
        if (laterHead === undefined) continue;
        const earlierHead =
          earlierLabel === "implemented"
            ? record.heads.implemented
            : record.heads.reviewed;
        if (earlierHead === undefined) continue;
        if (earlierHead === laterHead) continue;
        const delta = yield* evidenceOnlyDelta(ctx, earlierHead, laterHead);
        if (delta.ok) continue;
        headFailures.push(
          headChainFailure(
            laterLabel,
            earlierHead,
            laterHead,
            delta.message,
            delta.remediation,
          ),
        );
      }
    }
    const warning = legacyWarning({ issue, record, stageLabels });
    const check = buildCheckResult({
      gates: gates.gates,
      headFailures,
      issue,
      labelFailures,
      mode: "check",
      now,
      record,
      recordFailures,
      stageLabels,
      warnings: warning === null ? [] : [warning],
    });
    if (args.json) {
      return outputResult([JSON.stringify(check, null, 2)], check.ok ? 0 : 1);
    }
    return outputResult(
      checkLines(
        `check ticket #${ticket}: ${check.ok ? "pass" : "fail"}`,
        check,
      ),
      check.ok ? 0 : 1,
    );
  });

const requireEvidenceHash = <R = never>(
  root: string,
  run: CommandRunner<R>,
  relative: string,
  kind: "plan" | "report" | "spec",
  hash: (raw: string) => string,
  requireTracked: boolean,
): Effect.Effect<string, SdlcStateError, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const validated = yield* validateRepoRelativePath({
      kind,
      relative,
      root,
    });
    if (!validated.ok) {
      return yield* fail(
        validated.message,
        validated.remediation ?? "use a valid repo-relative path",
      );
    }
    const gitState = yield* evidenceGitState(
      { root, run },
      relative,
      requireTracked,
    );
    if (!gitState.ok) {
      return yield* fail(
        gitState.message,
        gitState.remediation ?? `commit or restore ${relative} before recording or checking`,
      );
    }
    const fs = yield* FileSystem.FileSystem;
    const read = yield* Effect.result(fs.readFileString(validated.value.absolutePath));
    if (Result.isFailure(read)) {
      return yield* fail(
        `could not read ${relative}`,
        "check the file exists and is readable",
      );
    }
    return hash(read.success);
  });

const labelsMirrorOk = (input: {
  readonly blockedLabel: string;
  readonly labels: readonly string[];
  readonly record: SdlcRecord;
  readonly stageLabels: readonly string[];
}): boolean => {
  const { blockedLabel, labels, record, stageLabels } = input;
  const desired = stageLabels[sdlcStageIndex(record.stage)];
  if (desired === undefined || !labels.includes(desired)) return false;
  for (const label of stageLabels) {
    if (label !== desired && labels.includes(label)) return false;
  }
  if (record.blocked !== undefined) {
    return labels.includes(blockedLabel);
  }
  return !labels.includes(blockedLabel);
};

const writeRecord = <R>(
  tracker: TrackerAdapter<R>,
  firstIssue: TrackerIssue,
  firstRecord: null | SdlcRecord,
  finalRecordInput: SdlcRecord,
  stageLabels: readonly string[],
  blockedLabel: string,
  now: string,
): Effect.Effect<SdlcCommandResult, SdlcStateError, R> =>
  Effect.gen(function* () {
    const finalRecord: SdlcRecord = { ...finalRecordInput, updatedAt: now };
    const blockResult = yield* replaceSdlcBlock(
      firstIssue.body,
      finalRecord,
      firstRecord === null ? "create" : "update",
    ).pipe(
      Effect.catch((error) =>
        Effect.fail(
          new SdlcStateError({
            message: error.message,
            ...(error.remediation !== undefined
              ? { remediation: error.remediation }
              : {}),
          }),
        ),
      ),
    );
    const desiredStage = stageLabels[sdlcStageIndex(finalRecord.stage)];
    const addLabels: string[] = [];
    const removeLabels: string[] = [];
    if (desiredStage !== undefined && !firstIssue.labels.includes(desiredStage)) {
      addLabels.push(desiredStage);
    }
    for (const label of stageLabels) {
      if (
        label !== desiredStage &&
        firstIssue.labels.includes(label)
      ) {
        removeLabels.push(label);
      }
    }
    if (finalRecord.blocked !== undefined) {
      if (!firstIssue.labels.includes(blockedLabel)) addLabels.push(blockedLabel);
    } else if (firstIssue.labels.includes(blockedLabel)) {
      removeLabels.push(blockedLabel);
    }
    const secondIssue = yield* getIssueOrFail(tracker, finalRecord.ticket);
    const firstLabelsSorted = [...firstIssue.labels].sort().join("\n");
    const secondLabelsSorted = [...secondIssue.labels].sort().join("\n");
    if (
      secondIssue.body !== firstIssue.body ||
      secondLabelsSorted !== firstLabelsSorted
    ) {
      return yield* fail(
        "issue changed before update",
        "re-read the issue and rerun the record command",
      );
    }
    const updated = yield* tracker
      .updateIssue(finalRecord.ticket, {
        body: blockResult,
        ...(addLabels.length > 0 ? { addLabels } : {}),
        ...(removeLabels.length > 0 ? { removeLabels } : {}),
      })
      .pipe(Effect.mapError(mapTrackerError));
    const parsed = yield* parseSdlcBlock(updated.body, finalRecord.ticket);
    if (parsed.kind !== "ok") {
      return yield* fail(
        "readback mismatch",
        "re-read the issue and verify the state block and labels",
      );
    }
    if (
      parsed.record.ticket !== finalRecord.ticket ||
      renderSdlcBlock(parsed.record) !== renderSdlcBlock(finalRecord)
    ) {
      return yield* fail(
        "readback mismatch",
        "re-read the issue and verify the state block and labels",
      );
    }
    if (
      !labelsMirrorOk({
        blockedLabel,
        labels: updated.labels,
        record: finalRecord,
        stageLabels,
      })
    ) {
      return yield* fail(
        "readback mismatch",
        "re-read the issue and verify the state block and labels",
      );
    }
    return outputResult([
      `recorded ticket #${finalRecord.ticket} stage ${finalRecord.stage}`,
    ]);
  });

const runRecord = <R>(
  args: RecordArgs,
  tracker: TrackerAdapter<R>,
  root: string,
  run: CommandRunner<R>,
  now: string,
): Effect.Effect<SdlcCommandResult, SdlcStateError, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const config = tracker.config;
    const stageLabels = stageLabelsFor(config);
    const blockedLabel = blockedLabelFor(config);
    const firstIssue = yield* getIssueOrFail(tracker, args.ticket);
    const block = yield* parseSdlcBlock(firstIssue.body, args.ticket);
    if (block.kind === "error") {
      return yield* fail(block.message, block.remediation);
    }
    const existing = block.kind === "ok" ? block.record : null;
    if (existing === null) {
      if (args.stage !== "plan") {
        return yield* fail(
          "new stage record must start at plan",
          "record --stage plan --branch <branch> --worktree <path>",
        );
      }
      if (args.branch === undefined || args.branch.trim().length === 0) {
        return yield* fail(
          "--branch is required when creating a record",
          "record --stage plan --branch <branch> --worktree <path>",
        );
      }
      if (/\s/.test(args.branch)) {
        return yield* fail(
          "--branch must not contain whitespace",
          "record --stage plan --branch <branch> --worktree <path>",
        );
      }
      if (args.worktree === undefined) {
        return yield* fail(
          "--worktree is required when creating a record",
          "record --stage plan --branch <branch> --worktree <path>",
        );
      }
      const hasExtra =
        args.plan !== undefined ||
        args.planReport !== undefined ||
        args.planCheck !== undefined ||
        args.spec !== undefined ||
        args.specReport !== undefined ||
        args.specCheck !== undefined ||
        args.implementReport !== undefined ||
        args.reviewReport !== undefined ||
        args.verifyReport !== undefined ||
        args.readinessReport !== undefined ||
        args.releaseReport !== undefined ||
        args.followupReport !== undefined ||
        args.head !== undefined ||
        args.releaseCommit !== undefined ||
        args.reason !== undefined ||
        args.waive !== undefined ||
        args.approvePlan ||
        args.approveSpec ||
        args.approveRelease ||
        args.approvedBy !== undefined ||
        args.note !== undefined ||
        args.followUpDue !== undefined ||
        args.blocked !== undefined ||
        args.clearBlocked ||
        args.complete ||
        args.worktreeStatus !== undefined ||
        args.cleanup !== undefined;
      if (hasExtra) {
        return yield* fail(
          "only --stage plan --branch and --worktree are allowed when creating a record",
          "record --stage plan --branch <branch> --worktree <path>",
        );
      }
      let worktreeValidation = yield* validateWorktreePath({
        relative: args.worktree,
        root,
      });
      if (!worktreeValidation.ok) {
        const commonDirResult = yield* run(
          "git",
          ["rev-parse", "--git-common-dir"],
          { cwd: root },
        ).pipe(
          Effect.result,
          Effect.map((result) =>
            Result.isSuccess(result)
              ? result.success
              : { exitCode: 1, stderr: "", stdout: "" },
          ),
        );
        if (commonDirResult.exitCode === 0) {
          const path = yield* Path.Path;
          const commonDir = path.resolve(root, commonDirResult.stdout.trim());
          const mainRoot = path.dirname(commonDir);
          if (mainRoot !== root) {
            worktreeValidation = yield* validateWorktreePath({
              relative: args.worktree,
              root: mainRoot,
            });
          }
        }
      }
      if (!worktreeValidation.ok) {
        return yield* fail(
          worktreeValidation.message,
          worktreeValidation.remediation ??
            "use a directory under .worktrees without symlinks",
        );
      }
      const created: SdlcRecord = {
        approvals: {},
        createdAt: now,
        gates: {},
        heads: {},
        schemaVersion: 1,
        stage: "plan",
        ticket: args.ticket,
        ...(firstIssue.title.length > 0 ? { title: firstIssue.title } : {}),
        updatedAt: now,
        waivers: [],
        worktree: {
          branch: args.branch,
          cleanup: "none",
          path: args.worktree,
          status: "active",
          updatedAt: now,
        },
      };
      return yield* writeRecord(
        tracker,
        firstIssue,
        null,
        created,
        stageLabels,
        blockedLabel,
        now,
      );
    }

    if (args.branch !== undefined || args.worktree !== undefined) {
      return yield* fail(
        "--branch and --worktree are only allowed when creating a record",
        "remove --branch and --worktree from an existing record update",
      );
    }
    const hasBlocked = args.blocked !== undefined;
    const clearBlocked = args.clearBlocked;
    if (hasBlocked && clearBlocked) {
      return yield* fail(
        "--blocked and --clear-blocked cannot be combined",
        "--blocked <reason> and --clear-blocked are mutually exclusive",
      );
    }
    if (hasBlocked && (args.blocked ?? "").trim().length === 0) {
      return yield* fail(
        "--blocked requires non-empty text",
        "pass --blocked \"<reason>\"",
      );
    }
    const targetStage = args.stage ?? existing.stage;
    const targetIndex = sdlcStageIndex(targetStage);
    const currentIndex = sdlcStageIndex(existing.stage);
    const stageMove = targetStage !== existing.stage;
    const forward = targetIndex > currentIndex;
    const backward = targetIndex < currentIndex;
    const hasEvidence =
      args.plan !== undefined ||
      args.planReport !== undefined ||
      args.planCheck !== undefined ||
      args.spec !== undefined ||
      args.specReport !== undefined ||
      args.specCheck !== undefined ||
      args.implementReport !== undefined ||
      args.reviewReport !== undefined ||
      args.verifyReport !== undefined ||
      args.readinessReport !== undefined ||
      args.releaseReport !== undefined ||
      args.followupReport !== undefined;
    const hasApproval = args.approvePlan || args.approveSpec || args.approveRelease;
    const hasWaiver = args.waive !== undefined;
    if (existing.blocked !== undefined) {
      const hasOther =
        stageMove ||
        hasEvidence ||
        hasApproval ||
        hasWaiver ||
        args.head !== undefined ||
        args.releaseCommit !== undefined ||
        args.followUpDue !== undefined ||
        args.complete ||
        args.reason !== undefined ||
        args.note !== undefined ||
        hasBlocked;
      if (hasOther) {
        return yield* fail(
          `record is blocked: ${existing.blocked.reason}`,
          "clear blocked with --clear-blocked before changing stage or evidence",
        );
      }
    } else {
      if (clearBlocked) {
        return yield* fail(
          "record is not blocked",
          "only use --clear-blocked when the record is blocked",
        );
      }
      if (hasBlocked) {
        const hasOther =
          stageMove ||
          hasEvidence ||
          hasApproval ||
          hasWaiver ||
          args.head !== undefined ||
          args.releaseCommit !== undefined ||
          args.followUpDue !== undefined ||
          args.complete ||
          args.reason !== undefined ||
          args.note !== undefined;
        if (hasOther) {
          return yield* fail(
            "--blocked cannot be combined with stage, evidence, approval, waiver, or completion changes",
            "record --blocked <reason> without other changes",
          );
        }
      }
    }
    if (hasWaiver) {
      const waiver = args.waive ?? "";
      if (!isWaiverGate(waiver)) {
        return yield* fail(
          `gate ${waiver} cannot be waived`,
          "waive only plan, spec, implement, review, validate, or release-readiness",
        );
      }
      if ((args.reason ?? "").trim().length === 0) {
        return yield* fail(
          "--reason is required with --waive",
          "--waive <gate> --reason <text> --approved-by <human>",
        );
      }
      if ((args.approvedBy ?? "").trim().length === 0) {
        return yield* fail(
          "--approved-by is required with approval or waiver",
          "pass --approved-by <human> with --waive or --approve-*",
        );
      }
      if (existing.waivers.some((item) => item.gate === waiver)) {
        return yield* fail(
          `waiver for ${waiver} already exists`,
          "record each gate waiver once",
        );
      }
    } else if (args.reason !== undefined) {
      if (args.reason.trim().length === 0) {
        return yield* fail(
          "--reason requires non-empty text",
          "pass --reason \"<explanation>\" for a backward transition",
        );
      }
      if (!(backward && stageMove)) {
        return yield* fail(
          "reason is only allowed for backward stage transitions",
          "remove --reason or use --waive <gate> --reason <text>",
        );
      }
    }
    if (hasApproval) {
      if ((args.approvedBy ?? "").trim().length === 0) {
        return yield* fail(
          "--approved-by is required with approval or waiver",
          "pass --approved-by <human> with --waive or --approve-*",
        );
      }
    }
    if (args.note !== undefined && !hasApproval) {
      return yield* fail(
        "--note is only allowed with an approval",
        "pass --note with --approve-plan, --approve-spec, or --approve-release",
      );
    }
    const approvalFlags = [
      args.approvePlan ? "plan" : null,
      args.approveSpec ? "spec" : null,
      args.approveRelease ? "release" : null,
    ].filter((value): value is "plan" | "release" | "spec" => value !== null);
    if (approvalFlags.length > 1) {
      return yield* fail(
        "only one approval gate may be recorded at a time",
        "record approvals separately at their owning stages",
      );
    }
    const approvalGate = approvalFlags[0];
    if (approvalGate !== undefined && approvalGate !== targetStage) {
      return yield* fail(
        `approval for ${approvalGate} is only allowed at stage ${approvalGate}`,
        `record ${approvalGate} approval at stage ${approvalGate}`,
      );
    }
    if (args.followUpDue !== undefined) {
      if (targetStage !== "release") {
        return yield* fail(
          "--follow-up-due is only allowed at release stage",
          "pass --follow-up-due at stage release",
        );
      }
      const parsedDue = parseDateIso(args.followUpDue);
      if (!parsedDue.ok) {
        return yield* fail(
          parsedDue.message,
          parsedDue.remediation ??
            "use an ISO-8601 timestamp with timezone and valid calendar date",
        );
      }
      if (args.approveRelease && Date.parse(args.followUpDue) <= Date.parse(now)) {
        return yield* fail(
          "invalid follow-up due",
          "set --follow-up-due later than the release approval time",
        );
      }
    }
    if (args.approveRelease) {
      const due = args.followUpDue ?? existing.followUpDueAt;
      if (due === undefined) {
        return yield* fail(
          "follow-up due is required for release approval",
          "pass --follow-up-due <ISO-8601 timestamp>",
        );
      }
      if (Date.parse(due) <= Date.parse(now)) {
        return yield* fail(
          "invalid follow-up due",
          "set --follow-up-due later than the release approval time",
        );
      }
    }
    if (args.head !== undefined && args.implementReport === undefined && args.reviewReport === undefined && args.verifyReport === undefined) {
      return yield* fail(
        "--head is only allowed with implement, review, or validate evidence",
        "pass --head with --implement-report, --review-report, or --verify-report",
      );
    }
    if (args.releaseCommit !== undefined && args.releaseReport === undefined) {
      return yield* fail(
        "--release-commit is only allowed with --release-report",
        "pass --release-commit <sha> with --release-report",
      );
    }
    const evidenceOwners: readonly (readonly [string, string | undefined, SdlcStage])[] = [
      ["--plan", args.plan, "plan"],
      ["--plan-report", args.planReport, "plan"],
      ["--plan-check", args.planCheck, "plan"],
      ["--spec", args.spec, "spec"],
      ["--spec-report", args.specReport, "spec"],
      ["--spec-check", args.specCheck, "spec"],
      ["--implement-report", args.implementReport, "implement"],
      ["--review-report", args.reviewReport, "review"],
      ["--verify-report", args.verifyReport, "validate"],
      ["--readiness-report", args.readinessReport, "release"],
      ["--release-report", args.releaseReport, "follow-up"],
      ["--followup-report", args.followupReport, "follow-up"],
    ];
    const partialSpecWaiverRequested =
      args.waive === "spec" &&
      args.spec !== undefined &&
      args.specReport === undefined &&
      args.specCheck === undefined;
    for (const [flag, value, owner] of evidenceOwners) {
      if (value !== undefined && owner !== targetStage) {
        if (flag === "--spec" && partialSpecWaiverRequested) continue;
        return yield* fail(
          `${flag} is only allowed at stage ${owner}`,
          `record ${flag} at stage ${owner}`,
        );
      }
    }
    if (args.worktreeStatus !== undefined || args.cleanup !== undefined) {
      if (stageMove) {
        return yield* fail(
          "worktree updates are only allowed without a stage change",
          "update worktree state without --stage or with the current stage",
        );
      }
    }

    let draft = existing;
    if (stageMove) {
      if (forward && targetIndex === currentIndex + 1) {
        const previousGate: SdlcGate =
          existing.stage === "plan"
            ? "plan"
            : existing.stage === "spec"
              ? "spec"
              : existing.stage === "implement"
                ? "implement"
                : existing.stage === "review"
                  ? "review"
                  : existing.stage === "validate"
                    ? "validate"
                    : "release-readiness";
        const gateResult = yield* evaluateGate({
          gate: previousGate,
          issue: firstIssue,
          mode: "status",
          record: existing,
          root,
          run,
        });
        if (gateResult.status !== "pass" && gateResult.status !== "waived") {
          return yield* fail(
            `previous gate ${previousGate} is not complete`,
            `complete or waive ${previousGate} before moving to ${targetStage}`,
          );
        }
      }
      const transition = applyStageTransition(
        existing,
        targetStage,
        args.reason,
      );
      if (!transition.ok || transition.record === undefined) {
        return yield* fail(
          transition.error?.message ?? "stage transition failed",
          transition.error?.remediation ?? "fix the stage transition",
        );
      }
      draft = transition.record;
    }
    if (args.worktreeStatus !== undefined || args.cleanup !== undefined) {
      draft = {
        ...draft,
        worktree: {
          ...draft.worktree,
          ...(args.worktreeStatus !== undefined
            ? { status: args.worktreeStatus }
            : {}),
          ...(args.cleanup !== undefined ? { cleanup: args.cleanup } : {}),
          updatedAt: now,
        },
      };
    }
    if (clearBlocked && existing.blocked !== undefined) {
      const { blocked: _blocked, ...rest } = draft;
      draft = rest;
    }
    if (hasBlocked && existing.blocked === undefined) {
      draft = {
        ...draft,
        blocked: { at: now, reason: args.blocked ?? "" },
      };
    }
    const gateKeys: SdlcGate[] = [];
    const suppliedApprovalGate: "plan" | "release" | "spec" | undefined =
      approvalGate;
    if (args.approvePlan || args.approveSpec || args.approveRelease) {
      const key = args.approvePlan ? "plan" : args.approveSpec ? "spec" : "release";
      draft = {
        ...draft,
        approvals: {
          ...draft.approvals,
          [key]: {
            approvedAt: now,
            approvedBy: args.approvedBy ?? "",
            ...(args.note !== undefined ? { note: args.note } : {}),
          },
        },
      };
      if (suppliedApprovalGate !== undefined) {
        gateKeys.push(
          suppliedApprovalGate === "release"
            ? "release-readiness"
            : suppliedApprovalGate,
        );
      }
    }
    let specPartialWaiverApplied = false;
    if (args.waive !== undefined) {
      const waiverGate = args.waive;
      if (isWaiverGate(waiverGate)) {
        draft = {
          ...draft,
          waivers: [
            ...draft.waivers,
            {
              approvedAt: now,
              approvedBy: args.approvedBy ?? "",
              gate: waiverGate,
              reason: args.reason ?? "",
            },
          ],
        };
        if (waiverGate === "spec" && draft.gates.spec === undefined) {
          if (args.spec === undefined) {
            return yield* fail(
              "spec waiver requires --spec <path>",
              "record the spec artifact with --spec and --waive spec",
            );
          }
          if (args.specReport === undefined && args.specCheck === undefined) {
            const specHash = yield* requireEvidenceHash(
              root,
              run,
              args.spec,
              "spec",
              artifactSha256,
              true,
            );
            draft = {
              ...draft,
              gates: {
                ...draft.gates,
                spec: {
                  artifactPath: args.spec,
                  artifactSha256: specHash,
                },
              },
            };
            specPartialWaiverApplied = true;
          }
        }
      }
    }
    if (args.followUpDue !== undefined) {
      draft = { ...draft, followUpDueAt: args.followUpDue };
    }
    if (args.plan !== undefined || args.planReport !== undefined || args.planCheck !== undefined) {
      if (
        args.plan === undefined ||
        args.planReport === undefined ||
        args.planCheck === undefined
      ) {
        return yield* fail(
          "plan evidence requires --plan, --plan-report, and --plan-check",
          "pass --plan <path> --plan-report <path> --plan-check <path>",
        );
      }
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          plan: {
            artifactPath: args.plan,
            artifactSha256: yield* requireEvidenceHash(
              root,
              run,
              args.plan,
              "plan",
              artifactSha256,
              true,
            ),
            challengePath: args.planCheck,
            challengeSha256: yield* requireEvidenceHash(
              root,
              run,
              args.planCheck,
              "report",
              reportSha256,
              true,
            ),
            reportPath: args.planReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.planReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
      };
      gateKeys.push("plan");
    }
    const specPartialWaiver = specPartialWaiverApplied;
    if (
      (args.spec !== undefined ||
        args.specReport !== undefined ||
        args.specCheck !== undefined) &&
      !specPartialWaiver
    ) {
      if (
        args.spec === undefined ||
        args.specReport === undefined ||
        args.specCheck === undefined
      ) {
        if (
          args.waive === "spec" &&
          draft.gates.spec === undefined &&
          args.spec === undefined
        ) {
          return yield* fail(
            "spec waiver requires --spec <path>",
            "record the spec artifact with --spec and --waive spec",
          );
        }
        return yield* fail(
          "spec evidence requires --spec, --spec-report, and --spec-check",
          "pass --spec <path> --spec-report <path> --spec-check <path>",
        );
      }
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          spec: {
            artifactPath: args.spec,
            artifactSha256: yield* requireEvidenceHash(
              root,
              run,
              args.spec,
              "spec",
              artifactSha256,
              true,
            ),
            challengePath: args.specCheck,
            challengeSha256: yield* requireEvidenceHash(
              root,
              run,
              args.specCheck,
              "report",
              reportSha256,
              true,
            ),
            reportPath: args.specReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.specReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
      };
      gateKeys.push("spec");
    }
    if (args.implementReport !== undefined) {
      let head = args.head;
      if (head === undefined) {
        const ctx: EvidenceContext<R> = { root, run };
        const headResult = yield* gitRevParseHead(ctx);
        if (!headResult.ok) {
          return yield* fail(
            headResult.message,
            headResult.remediation ??
              "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
          );
        }
        head = headResult.value;
      }
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          implement: {
            reportPath: args.implementReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.implementReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
        heads: { ...draft.heads, implemented: head },
      };
      gateKeys.push("implement");
    }
    if (args.reviewReport !== undefined) {
      let head = args.head;
      if (head === undefined) {
        const ctx: EvidenceContext<R> = { root, run };
        const headResult = yield* gitRevParseHead(ctx);
        if (!headResult.ok) {
          return yield* fail(
            headResult.message,
            headResult.remediation ??
              "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
          );
        }
        head = headResult.value;
      }
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          review: {
            reportPath: args.reviewReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.reviewReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
        heads: { ...draft.heads, reviewed: head },
      };
      gateKeys.push("review");
    }
    if (args.verifyReport !== undefined) {
      let head = args.head;
      if (head === undefined) {
        const ctx: EvidenceContext<R> = { root, run };
        const headResult = yield* gitRevParseHead(ctx);
        if (!headResult.ok) {
          return yield* fail(
            headResult.message,
            headResult.remediation ??
              "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
          );
        }
        head = headResult.value;
      }
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          validate: {
            reportPath: args.verifyReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.verifyReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
        heads: { ...draft.heads, validated: head },
      };
      gateKeys.push("validate");
    }
    if (args.readinessReport !== undefined) {
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          releaseReadiness: {
            reportPath: args.readinessReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.readinessReport,
              "report",
              reportSha256,
              true,
            ),
          },
        },
      };
      gateKeys.push("release-readiness");
    }
    if (args.releaseReport !== undefined) {
      if (args.releaseCommit === undefined) {
        return yield* fail(
          "--release-commit is required with --release-report",
          "pass --release-commit <40-hex-sha> with --release-report",
        );
      }
      if (!(existing.stage === "release" && targetStage === "follow-up")) {
        gateKeys.push("release-completion");
      }
      const existingRelease = existing.gates.releaseCompletion;
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          releaseCompletion: {
            ...(existingRelease?.preMergeVerifiedAt !== undefined
              ? { preMergeVerifiedAt: existingRelease.preMergeVerifiedAt }
              : {}),
            releaseCommit: args.releaseCommit,
            reportPath: args.releaseReport,
            reportSha256: yield* requireEvidenceHash(
              root,
              run,
              args.releaseReport,
              "report",
              reportSha256,
              false,
            ),
          },
        },
      };
    }
    if (args.followupReport !== undefined) {
      const followupHash = yield* requireEvidenceHash(
        root,
        run,
        args.followupReport,
        "report",
        reportSha256,
        false,
      );
      draft = {
        ...draft,
        gates: {
          ...draft.gates,
          followUp: {
            reportPath: args.followupReport,
            reportSha256: followupHash,
          },
        },
      };
      const followupCheck = yield* validateFollowupReportEvidence({
        record: draft,
        root,
        run,
      });
      if (followupCheck.status !== "pass" && followupCheck.status !== "waived") {
        return yield* fail(
          followupCheck.detail,
          followupCheck.remediation ??
            genericGateRemediationFor("follow-up"),
        );
      }
    }
    const releaseCompletionTransition =
      existing.stage === "release" && targetStage === "follow-up";
    if (releaseCompletionTransition) {
      if (
        args.releaseReport === undefined ||
        args.releaseCommit === undefined
      ) {
        return yield* fail(
          "release completion requires --release-report and --release-commit",
          "pass --release-report <path> --release-commit <40-hex-sha>",
        );
      }
      const implemented = draft.heads.implemented;
      const reviewed = draft.heads.reviewed;
      const validated = draft.heads.validated;
      if (implemented === undefined) {
        return yield* fail(
          "missing implemented head",
          "record the implement stage head before release completion",
        );
      }
      if (reviewed === undefined) {
        return yield* fail(
          "missing reviewed head",
          "record the review stage head before release completion",
        );
      }
      if (validated === undefined) {
        return yield* fail(
          "missing validated head",
          "record the validate stage head before release completion",
        );
      }
      const ctx: EvidenceContext<R> = { root, run };
      for (const [label, head] of [
        ["implemented", implemented],
        ["reviewed", reviewed],
        ["validated", validated],
      ] as const) {
        const exists = yield* gitCommitExists(ctx, head);
        if (!exists.ok) {
          return yield* fail(
            exists.message,
            exists.remediation ??
              "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
          );
        }
        void label;
      }
      const relation = (
        label: string,
        earlier: string,
        later: string,
      ): Effect.Effect<null | SdlcStateError, never, R> =>
        Effect.gen(function* () {
          if (earlier === later) return null;
          const delta = yield* evidenceOnlyDelta(ctx, earlier, later);
          if (delta.ok) return null;
          if (delta.message.startsWith("commit ")) {
            return new SdlcStateError({
              message: `head mismatch: ${label} expected ${earlier} got ${later}`,
              remediation: deltaRemediation,
            });
          }
          return new SdlcStateError({
            message: delta.message,
            remediation: delta.remediation ?? deltaRemediation,
          });
        });
      const reviewedRelation = yield* relation("reviewed", implemented, reviewed);
      if (reviewedRelation !== null) {
        return yield* Effect.fail(reviewedRelation);
      }
      const validatedRelation = yield* relation("validated", reviewed, validated);
      if (validatedRelation !== null) {
        return yield* Effect.fail(validatedRelation);
      }
      const branchHeadOutcome = yield* Effect.result(
        run("git", ["rev-parse", `refs/heads/${draft.worktree.branch}`], {
          cwd: root,
        }),
      );
      if (Result.isFailure(branchHeadOutcome)) {
        return yield* fail(
          `git command failed: ${branchHeadOutcome.failure.message}`,
          "check git is installed and retry",
        );
      }
      const branchHeadResult = branchHeadOutcome.success;
      const cleanupHead = branchHeadResult.stdout.trim();
      if (
        branchHeadResult.exitCode !== 0 ||
        !fullShaPattern.test(cleanupHead)
      ) {
        return yield* fail(
          `missing worktree branch head ${draft.worktree.branch}`,
          "record release completion before worktree cleanup",
        );
      }
      const cleanupRelation = yield* relation(
        "cleanup",
        validated,
        cleanupHead,
      );
      if (cleanupRelation !== null) {
        return yield* Effect.fail(cleanupRelation);
      }
      const releaseGate = draft.gates.releaseCompletion;
      if (releaseGate !== undefined) {
        draft = {
          ...draft,
          gates: {
            ...draft.gates,
            releaseCompletion: {
              ...releaseGate,
              preMergeVerifiedAt: now,
            },
          },
          heads: { ...draft.heads, cleanup: cleanupHead },
        };
      }
    }
    const uniqueGateKeys = [...new Set(gateKeys)];
    for (const gate of uniqueGateKeys) {
      const approvalKey =
        gate === "plan"
          ? "plan"
          : gate === "spec"
            ? "spec"
            : gate === "release-readiness"
              ? "release"
              : undefined;
      const approvalMissing =
        approvalKey !== undefined && draft.approvals[approvalKey] === undefined;
      let probe = draft;
      if (approvalMissing && approvalKey !== undefined) {
        probe = {
          ...probe,
          approvals: {
            ...probe.approvals,
            [approvalKey]: { approvedAt: now, approvedBy: "validation" },
          },
        };
      }
      if (
        gate === "release-readiness" &&
        probe.followUpDueAt === undefined
      ) {
        probe = {
          ...probe,
          followUpDueAt: new Date(Date.parse(now) + 86_400_000).toISOString(),
        };
      }
      const result = yield* evaluateGate({
        gate,
        issue: firstIssue,
        mode: "status",
        record: probe,
        root,
        run,
      });
      if (result.status !== "pass" && result.status !== "waived") {
        return yield* fail(
          result.detail,
          result.remediation ?? genericGateRemediationFor(gate),
        );
      }
    }
    if (releaseCompletionTransition) {
      const through = [
        "plan",
        "spec",
        "implement",
        "review",
        "validate",
        "release-readiness",
        "release-completion",
      ] as const;
      for (const gate of through) {
        const result = yield* evaluateGate({
          gate,
          issue: firstIssue,
          mode: "status",
          record: draft,
          root,
          run,
        });
        if (result.status !== "pass" && result.status !== "waived") {
          return yield* fail(
            result.detail,
            result.remediation ?? genericGateRemediationFor(gate),
          );
        }
      }
    }
    if (args.complete) {
      if (draft.stage !== "follow-up") {
        return yield* fail(
          "--complete is only allowed at follow-up",
          "record follow-up completion at stage follow-up",
        );
      }
      if (existing.completedAt !== undefined) {
        return yield* fail(
          "record is already complete",
          "do not pass --complete for a completed follow-up",
        );
      }
      if (draft.gates.followUp === undefined) {
        return yield* fail(
          "completion requires a follow-up report",
          "pass --followup-report <path> with --complete",
        );
      }
      const followupGate = yield* evaluateGate({
        completing: true,
        gate: "follow-up",
        issue: firstIssue,
        mode: "status",
        record: draft,
        root,
        run,
      });
      if (followupGate.status !== "pass" && followupGate.status !== "waived") {
        return yield* fail(
          followupGate.detail,
          followupGate.remediation ??
            genericGateRemediationFor("follow-up"),
        );
      }
      draft = { ...draft, completedAt: now };
    }
    return yield* writeRecord(
      tracker,
      firstIssue,
      existing,
      draft,
      stageLabels,
      blockedLabel,
      now,
    );
  });

export const runSdlcCommand = <R = never>(
  options: SdlcCommandOptions<R>,
): Effect.Effect<
  SdlcCommandResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const now = options.now?.() ?? new Date().toISOString();
    const root = options.cwd;
    const parsed = parseSdlcArgs(options.args, options.entry);
    if (!parsed.ok) {
      return errorResult(parsed.message, parsed.remediation);
    }
    if (parsed.value.kind === "help") {
      return outputResult(
        options.entry === "cli" ? cliHelpLines : scriptHelpLines,
      );
    }
    const parsedValue = parsed.value;
    const program = Effect.gen(function* () {
      let tracker = options.tracker;
      if (tracker === undefined) {
        const configResult = yield* Effect.result(
          readTrackerConfigDocument(root),
        );
        if (Result.isFailure(configResult)) {
          return yield* fail(
            `tracker config is missing or invalid: ${errorMessage(configResult.failure)}`,
            "run setup-repo to create or refresh docs/agents/issue-tracker.md",
          );
        }
        const document = configResult.success;
        const missingLabels = [...missingRequiredLabelKinds(document.config)].sort();
        if (missingLabels.length > 0) {
          return yield* fail(
            `tracker config missing required label keys: ${missingLabels.join(", ")}`,
            "run setup-repo to refresh docs/agents/issue-tracker.md and ensure labels",
          );
        }
        const missingSections = [...missingTicketBodySections(document.markdown)].sort();
        if (missingSections.length > 0) {
          return yield* fail(
            `tracker config missing required ticket body sections: ${missingSections.join(", ")}`,
            "run setup-repo to refresh docs/agents/issue-tracker.md and ensure labels",
          );
        }
        tracker = makeGitHubTracker({
          config: document.config,
          cwd: root,
          run: options.run,
        });
      }
      const activeTracker = tracker;
      if (activeTracker === undefined) {
        return yield* fail(
          "tracker config is missing or invalid: unavailable tracker",
          "run setup-repo to create or refresh docs/agents/issue-tracker.md",
        );
      }
      if (parsedValue.kind === "status") {
        return yield* runStatus(parsedValue, activeTracker, root, options.run, now);
      }
      if (parsedValue.kind === "check") {
        return yield* runCheck(parsedValue, activeTracker, root, options.run, now);
      }
      return yield* runRecord(parsedValue, activeTracker, root, options.run, now);
    });
    return yield* program.pipe(
      Effect.catch((error) =>
        Effect.succeed(errorResult(error.message, error.remediation ?? "fix and retry")),
      ),
    );
  });

export {
  computeFollowUpState,
  defaultGitHubTrackerConfig,
  gateOwnerSkill,
  gateReportExpectations,
  gatesThroughStage,
  gitChangedPaths,
  prGates,
  sdlcGates,
};
