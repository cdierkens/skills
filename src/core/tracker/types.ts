import type { Effect, PlatformError } from "effect";

import type { TrackerConfig } from "./config";

export interface CommandOptions {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly input?: string;
}

export interface CommandResult {
  readonly exitCode: number;
  readonly stderr: string;
  readonly stdout: string;
}

export type CommandRunner<R = never> = (
  command: string,
  args: readonly string[],
  options?: CommandOptions,
) => Effect.Effect<CommandResult, PlatformError.PlatformError, R>;

export interface CreateIssueInput {
  readonly body: string;
  readonly labels?: readonly string[];
  readonly title: string;
}

export interface EnsureLabelsResult {
  readonly created: readonly string[];
  readonly existing: readonly string[];
}

export interface IssueListOptions {
  readonly labels?: readonly string[];
  readonly limit?: number;
  readonly state?: "all" | TrackerIssueState;
}

export interface IssueUpdate {
  readonly addLabels?: readonly string[];
  readonly body?: string;
  readonly removeLabels?: readonly string[];
  readonly title?: string;
}

export interface TrackerAdapter<R = never> {
  readonly check: () => Effect.Effect<TrackerCheck, never, R>;
  readonly closeIssue: (issueNumber: number) => Effect.Effect<void, TrackerError, R>;
  readonly commentOnIssue: (
    issueNumber: number,
    body: string,
  ) => Effect.Effect<void, TrackerError, R>;
  readonly config: TrackerConfig;
  readonly createIssue: (
    input: CreateIssueInput,
  ) => Effect.Effect<TrackerIssue, TrackerError, R>;
  readonly createLabel: (
    label: TrackerLabelInput,
  ) => Effect.Effect<void, TrackerError, R>;
  readonly ensureLabels: (
    labels: readonly TrackerLabelInput[],
  ) => Effect.Effect<EnsureLabelsResult, TrackerError, R>;
  readonly getIssue: (
    issueNumber: number,
  ) => Effect.Effect<TrackerIssue, TrackerError, R>;
  readonly getPullRequest: (
    pullRequestNumber: number,
  ) => Effect.Effect<TrackerPullRequest, TrackerError, R>;
  readonly getRepoNameWithOwner: () => Effect.Effect<string, TrackerError, R>;
  readonly listIssues: (
    options?: IssueListOptions,
  ) => Effect.Effect<readonly TrackerIssue[], TrackerError, R>;
  readonly listLabels: () => Effect.Effect<readonly TrackerLabel[], TrackerError, R>;
  readonly listOpenIssuesAll: () => Effect.Effect<readonly TrackerIssue[], TrackerError, R>;
  readonly updateIssue: (
    issueNumber: number,
    update: IssueUpdate,
  ) => Effect.Effect<TrackerIssue, TrackerError, R>;
}

export interface TrackerCheck {
  readonly authOk: boolean;
  readonly command: string;
  readonly detail?: string;
  readonly found: boolean;
  readonly minVersion: string;
  readonly ok: boolean;
  readonly provider: TrackerConfig["provider"];
  readonly remediation: readonly string[];
  readonly version?: string;
  readonly versionOk: boolean;
}

export interface TrackerError {
  readonly _tag: "TrackerError";
  readonly code: TrackerErrorCode;
  readonly command?: string;
  readonly detail?: string;
  readonly message: string;
}

export type TrackerErrorCode =
  | "auth_failed"
  | "cli_missing"
  | "command_failed"
  | "invalid_output"
  | "rate_limited"
  | "unsupported";

export interface TrackerIssue {
  readonly body: string;
  readonly labels: readonly string[];
  readonly number: number;
  readonly state: TrackerIssueState;
  readonly title: string;
  readonly url: string;
}

export type TrackerIssueState = "closed" | "open";

export interface TrackerLabel {
  readonly color: string;
  readonly description: string;
  readonly name: string;
}

export interface TrackerLabelInput {
  readonly color?: string;
  readonly description?: string;
  readonly name: string;
}

export interface TrackerPullRequest {
  readonly body: string;
  readonly headRefOid: string;
  readonly labels: readonly string[];
  readonly number: number;
  readonly state: string;
  readonly title: string;
  readonly url: string;
}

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
