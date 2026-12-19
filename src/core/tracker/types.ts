import type { Effect } from "effect";
import type { TrackerConfig } from "./config";

export type CommandOptions = {
  readonly input?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
};

export type CommandResult = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type CommandRunner = (
  command: string,
  args: ReadonlyArray<string>,
  options?: CommandOptions,
) => Effect.Effect<CommandResult>;

export type TrackerErrorCode =
  | "cli_missing"
  | "auth_failed"
  | "rate_limited"
  | "command_failed"
  | "invalid_output"
  | "unsupported";

export type TrackerError = {
  readonly _tag: "TrackerError";
  readonly code: TrackerErrorCode;
  readonly message: string;
  readonly command?: string;
  readonly detail?: string;
};

export type TrackerIssueState = "open" | "closed";

export type TrackerIssue = {
  readonly number: number;
  readonly title: string;
  readonly state: TrackerIssueState;
  readonly labels: ReadonlyArray<string>;
  readonly url: string;
  readonly body: string;
};

export type IssueListOptions = {
  readonly state?: TrackerIssueState | "all";
  readonly labels?: ReadonlyArray<string>;
  readonly limit?: number;
};

export type CreateIssueInput = {
  readonly title: string;
  readonly body: string;
  readonly labels?: ReadonlyArray<string>;
};

export type IssueUpdate = {
  readonly title?: string;
  readonly body?: string;
  readonly addLabels?: ReadonlyArray<string>;
  readonly removeLabels?: ReadonlyArray<string>;
};

export type TrackerCheck = {
  readonly ok: boolean;
  readonly provider: TrackerConfig["provider"];
  readonly command: string;
  readonly found: boolean;
  readonly version?: string;
  readonly minVersion: string;
  readonly versionOk: boolean;
  readonly authOk: boolean;
  readonly remediation: ReadonlyArray<string>;
  readonly detail?: string;
};

export type TrackerAdapter = {
  readonly config: TrackerConfig;
  readonly check: () => Effect.Effect<TrackerCheck>;
  readonly listIssues: (
    options?: IssueListOptions,
  ) => Effect.Effect<ReadonlyArray<TrackerIssue>, TrackerError>;
  readonly getIssue: (issueNumber: number) => Effect.Effect<TrackerIssue, TrackerError>;
  readonly createIssue: (
    input: CreateIssueInput,
  ) => Effect.Effect<TrackerIssue, TrackerError>;
  readonly commentOnIssue: (
    issueNumber: number,
    body: string,
  ) => Effect.Effect<void, TrackerError>;
  readonly updateIssue: (
    issueNumber: number,
    update: IssueUpdate,
  ) => Effect.Effect<TrackerIssue, TrackerError>;
  readonly closeIssue: (issueNumber: number) => Effect.Effect<void, TrackerError>;
};

export function trackerError(
  code: TrackerErrorCode,
  message: string,
  extra?: { command?: string; detail?: string },
): TrackerError {
  return {
    _tag: "TrackerError",
    code,
    message,
    ...(extra?.command !== undefined ? { command: extra.command } : {}),
    ...(extra?.detail !== undefined ? { detail: extra.detail } : {}),
  };
}
