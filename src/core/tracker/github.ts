import { Effect, type PlatformError, Schema } from "effect";

import type { TrackerConfig } from "./config";
import type {
  CommandResult,
  CommandRunner,
  CreateIssueInput,
  EnsureLabelsResult,
  IssueListOptions,
  IssueUpdate,
  TrackerAdapter,
  TrackerCheck,
  TrackerError,
  TrackerIssue,
  TrackerLabel,
  TrackerLabelInput,
  TrackerPullRequest,
} from "./types";

import { errorMessage, firstLine } from "../errors";
import { planLabelSync } from "./labels";
import { trackerError } from "./types";

const issueFields = "number,title,state,labels,url,body";

const GhLabelSchema = Schema.Struct({
  name: Schema.String,
});

const GhLabelDetailSchema = Schema.Struct({
  color: Schema.String,
  description: Schema.String,
  name: Schema.String,
});

const GhLabelListSchema = Schema.Array(GhLabelDetailSchema);

const GhIssueSchema = Schema.Struct({
  body: Schema.String,
  labels: Schema.Array(GhLabelSchema),
  number: Schema.Number,
  state: Schema.String,
  title: Schema.String,
  url: Schema.String,
});

const GhIssueListSchema = Schema.Array(GhIssueSchema);

const GhPullRequestSchema = Schema.Struct({
  body: Schema.String,
  headRefOid: Schema.String,
  labels: Schema.Array(GhLabelSchema),
  number: Schema.Number,
  state: Schema.String,
  title: Schema.String,
  url: Schema.String,
});

const GhRepoViewSchema = Schema.Struct({
  nameWithOwner: Schema.String,
});

const GhApiIssueSchema = Schema.Struct({
  body: Schema.String,
  html_url: Schema.String,
  labels: Schema.Array(GhLabelSchema),
  number: Schema.Number,
  pull_request: Schema.optionalKey(Schema.Unknown),
  state: Schema.String,
  title: Schema.String,
});

const GhApiIssuePagesSchema = Schema.Array(Schema.Array(GhApiIssueSchema));

const ghEnv: Readonly<Record<string, string>> = {
  GH_NO_UPDATE_NOTIFIER: "1",
  GH_PROMPT_DISABLED: "1",
  NO_COLOR: "1",
};

type DecodedGhIssue = typeof GhIssueSchema.Type;

export function compareSemver(left: string, right: string): number {
  const parse = (value: string): number[] =>
    value
      .replace(/^v/, "")
      .split("-")[0]
      ?.split(".")
      .map((part) => Number.parseInt(part, 10))
      .map((part) => (Number.isFinite(part) ? part : 0)) ?? [];
  const a = parse(left);
  const b = parse(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function makeGitHubTracker<R = never>(options: {
  config: TrackerConfig;
  cwd?: string;
  run: CommandRunner<R>;
}): TrackerAdapter<R> {
  const { config, cwd, run } = options;

  const runGh = (
    args: readonly string[],
    input?: string,
  ): Effect.Effect<CommandResult, TrackerError, R> =>
    run("gh", args, {
      env: ghEnv,
      ...(cwd !== undefined ? { cwd } : {}),
      ...(input !== undefined ? { input } : {}),
    }).pipe(Effect.mapError((error) => platformFailure(error, args)));

  const check = (): Effect.Effect<TrackerCheck, never, R> =>
    Effect.gen(function* () {
      const remediation: string[] = [];
      const missingGh: CommandResult = {
        exitCode: 127,
        stderr: "gh command failed",
        stdout: "",
      };
      const versionResult = yield* runGh(["--version"]).pipe(
        Effect.catch((error) => Effect.succeed({ ...missingGh, stderr: error.message })),
      );
      if (versionResult.exitCode !== 0) {
        const detail = (versionResult.stderr || versionResult.stdout)
          .trim()
          .slice(0, 300);
        return {
          authOk: false,
          command: config.cli,
          ...(detail !== "" ? { detail } : {}),
          found: false,
          minVersion: config.minVersion,
          ok: false,
          provider: config.provider,
          remediation: [
            "Install GitHub CLI: brew install gh (or https://cli.github.com/).",
          ],
          versionOk: false,
        };
      }
      const versionMatch = /\bgh version (\d+\.\d+\.\d+)/.exec(versionResult.stdout);
      const version = versionMatch?.[1];
      const versionOk =
        version !== undefined && compareSemver(version, config.minVersion) >= 0;
      if (version === undefined) {
        remediation.push("Could not parse the gh version. Reinstall GitHub CLI.");
      } else if (!versionOk) {
        remediation.push(
          `Upgrade gh to version ${config.minVersion} or newer.`,
        );
      }
      const authResult = yield* runGh(["auth", "status"]).pipe(
        Effect.catch((error) =>
          Effect.succeed({
            exitCode: 1,
            stderr: error.message,
            stdout: "",
          }),
        ),
      );
      const authOk = authResult.exitCode === 0;
      if (!authOk) {
        remediation.push("Run gh auth login, or set GH_TOKEN in automation.");
      }
      const detailParts = [
        versionResult.stdout.trim(),
        authOk ? "" : (authResult.stderr || authResult.stdout).trim(),
      ].filter((part) => part !== "");
      const detail = detailParts.join("\n").slice(0, 500);
      return {
        authOk,
        command: config.cli,
        ...(detail !== "" ? { detail } : {}),
        found: true,
        minVersion: config.minVersion,
        ok: versionOk && authOk,
        provider: config.provider,
        remediation,
        ...(version !== undefined ? { version } : {}),
        versionOk,
      };
    });

  const listIssues = (
    listOptions: IssueListOptions = {},
  ): Effect.Effect<readonly TrackerIssue[], TrackerError, R> =>
    Effect.gen(function* () {
      const args = [
        "issue",
        "list",
        "--json",
        issueFields,
        "--limit",
        String(listOptions.limit ?? 30),
      ];
      if (listOptions.state !== undefined) {
        args.push("--state", listOptions.state);
      }
      for (const label of listOptions.labels ?? []) {
        args.push("--label", label);
      }
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhIssueListSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError(
            "invalid_output",
            "Could not decode gh issue list output.",
            {
              command: `gh ${args.join(" ")}`,
              detail: firstLine(errorMessage(error)),
            },
          ),
        ),
      );
      return decoded.map(mapIssue);
    });

  const getIssue = (
    issueNumber: number,
  ): Effect.Effect<TrackerIssue, TrackerError, R> =>
    Effect.gen(function* () {
      const args = [
        "issue",
        "view",
        String(issueNumber),
        "--json",
        issueFields,
      ];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhIssueSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError("invalid_output", "Could not decode gh issue output.", {
            command: `gh ${args.join(" ")}`,
            detail: firstLine(errorMessage(error)),
          }),
        ),
      );
      return mapIssue(decoded);
    });

  const getPullRequest = (
    pullRequestNumber: number,
  ): Effect.Effect<TrackerPullRequest, TrackerError, R> =>
    Effect.gen(function* () {
      const args = [
        "pr",
        "view",
        String(pullRequestNumber),
        "--json",
        "number,title,body,labels,headRefOid,state,url",
      ];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhPullRequestSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError("invalid_output", "Could not decode gh pr view output.", {
            command: `gh ${args.join(" ")}`,
            detail: firstLine(errorMessage(error)),
          }),
        ),
      );
      return {
        body: decoded.body,
        headRefOid: decoded.headRefOid,
        labels: decoded.labels.map((label) => label.name),
        number: decoded.number,
        state: decoded.state.toLowerCase(),
        title: decoded.title,
        url: decoded.url,
      };
    });

  const getRepoNameWithOwner = (): Effect.Effect<string, TrackerError, R> =>
    Effect.gen(function* () {
      const args = ["repo", "view", "--json", "nameWithOwner"];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhRepoViewSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError("invalid_output", "Could not decode gh repo view output.", {
            command: `gh ${args.join(" ")}`,
            detail: firstLine(errorMessage(error)),
          }),
        ),
      );
      return decoded.nameWithOwner;
    });

  const listOpenIssuesAll = (): Effect.Effect<readonly TrackerIssue[], TrackerError, R> =>
    Effect.gen(function* () {
      const repo = yield* getRepoNameWithOwner();
      const args = [
        "api",
        "--paginate",
        "--slurp",
        `repos/${repo}/issues?state=open&per_page=100`,
      ];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const pages = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhApiIssuePagesSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError("invalid_output", "Could not decode gh api issue pages.", {
            command: `gh ${args.join(" ")}`,
            detail: firstLine(errorMessage(error)),
          }),
        ),
      );
      return pages
        .flat()
        .filter((issue) => issue.pull_request === undefined)
        .map((issue) => ({
          body: issue.body,
          labels: issue.labels.map((label) => label.name),
          number: issue.number,
          state: issue.state.toLowerCase() === "closed" ? "closed" : "open",
          title: issue.title,
          url: issue.html_url,
        }));
    });

  const createIssue = (
    input: CreateIssueInput,
  ): Effect.Effect<TrackerIssue, TrackerError, R> =>
    Effect.gen(function* () {
      const args = [
        "issue",
        "create",
        "--title",
        input.title,
        "--body-file",
        "-",
      ];
      for (const label of input.labels ?? []) args.push("--label", label);
      const result = yield* runGh(args, input.body);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const issueNumber = parseIssueNumber(result.stdout);
      if (issueNumber === undefined) {
        return yield* Effect.fail(
          trackerError(
            "invalid_output",
            "Could not find an issue number in gh issue create output.",
            {
              command: `gh ${args.join(" ")}`,
              detail: result.stdout.trim().slice(0, 300),
            },
          ),
        );
      }
      const url = result.stdout.trim().split(/\s+/)[0] ?? "";
      return {
        body: input.body,
        labels: input.labels ?? [],
        number: issueNumber,
        state: "open",
        title: input.title,
        url,
      };
    });

  const commentOnIssue = (
    issueNumber: number,
    body: string,
  ): Effect.Effect<void, TrackerError, R> =>
    Effect.gen(function* () {
      const args = [
        "issue",
        "comment",
        String(issueNumber),
        "--body-file",
        "-",
      ];
      const result = yield* runGh(args, body);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      return undefined;
    });

  const updateIssue = (
    issueNumber: number,
    update: IssueUpdate,
  ): Effect.Effect<TrackerIssue, TrackerError, R> =>
    Effect.gen(function* () {
      const args = ["issue", "edit", String(issueNumber)];
      if (update.title !== undefined) args.push("--title", update.title);
      if (update.body !== undefined) args.push("--body-file", "-");
      for (const label of update.addLabels ?? []) {
        args.push("--add-label", label);
      }
      for (const label of update.removeLabels ?? []) {
        args.push("--remove-label", label);
      }
      if (args.length === 3) {
        return yield* getIssue(issueNumber);
      }
      const result = yield* runGh(args, update.body);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      return yield* getIssue(issueNumber);
    });

  const closeIssue = (
    issueNumber: number,
  ): Effect.Effect<void, TrackerError, R> =>
    Effect.gen(function* () {
      const args = ["issue", "close", String(issueNumber)];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      return undefined;
    });

  const listLabels = (): Effect.Effect<
    readonly TrackerLabel[],
    TrackerError,
    R
  > =>
    Effect.gen(function* () {
      const args = [
        "label",
        "list",
        "--json",
        "name,description,color",
        "--limit",
        "1000",
      ];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(GhLabelListSchema),
      )(result.stdout).pipe(
        Effect.mapError((error) =>
          trackerError(
            "invalid_output",
            "Could not decode gh label list output.",
            {
              command: `gh ${args.join(" ")}`,
              detail: firstLine(errorMessage(error)),
            },
          ),
        ),
      );
      return decoded.map((label) => ({
        color: label.color,
        description: label.description,
        name: label.name,
      }));
    });

  const createLabel = (
    label: TrackerLabelInput,
  ): Effect.Effect<void, TrackerError, R> =>
    Effect.gen(function* () {
      const args = ["label", "create", label.name];
      if (label.description !== undefined) {
        args.push("--description", label.description);
      }
      if (label.color !== undefined) {
        args.push("--color", label.color);
      }
      const result = yield* runGh(args);
      if (result.exitCode !== 0) {
        return yield* Effect.fail(failure(result, args));
      }
      return undefined;
    });

  const ensureLabels = (
    labels: readonly TrackerLabelInput[],
  ): Effect.Effect<EnsureLabelsResult, TrackerError, R> =>
    Effect.gen(function* () {
      const current = yield* listLabels();
      const plan = planLabelSync(labels, current);
      const created: string[] = [];
      for (const label of plan.missing) {
        yield* createLabel(label);
        created.push(label.name);
      }
      return { created, existing: plan.existing };
    });

  return {
    check,
    closeIssue,
    commentOnIssue,
    config,
    createIssue,
    createLabel,
    ensureLabels,
    getIssue,
    getPullRequest,
    getRepoNameWithOwner,
    listIssues,
    listLabels,
    listOpenIssuesAll,
    updateIssue,
  };
}

function failure(
  result: CommandResult,
  args: readonly string[],
): TrackerError {
  const detail = (result.stderr || result.stdout).trim().slice(0, 500);
  const lower = `${result.stderr}\n${result.stdout}`.toLowerCase();
  const command = `gh ${args.join(" ")}`;
  if (
    result.exitCode === 127 ||
    lower.includes("command not found") ||
    lower.includes("enoent")
  ) {
    return trackerError(
      "cli_missing",
      "GitHub CLI (gh) is not installed or not on PATH.",
      { command, detail },
    );
  }
  if (
    lower.includes("not logged into") ||
    lower.includes("authentication") ||
    lower.includes("gh auth login") ||
    lower.includes("no oauth token") ||
    lower.includes("bad credentials") ||
    lower.includes("http 401")
  ) {
    return trackerError("auth_failed", "GitHub CLI is not authenticated.", {
      command,
      detail,
    });
  }
  if (lower.includes("rate limit") || lower.includes("abuse detection")) {
    return trackerError("rate_limited", "GitHub API rate limit reached.", {
      command,
      detail,
    });
  }
  return trackerError(
    "command_failed",
    `gh command failed with exit code ${result.exitCode}.`,
    { command, detail },
  );
}

function mapIssue(issue: DecodedGhIssue): TrackerIssue {
  return {
    body: issue.body,
    labels: issue.labels.map((label) => label.name),
    number: issue.number,
    state: issue.state.toLowerCase() === "closed" ? "closed" : "open",
    title: issue.title,
    url: issue.url,
  };
}

function parseIssueNumber(output: string): number | undefined {
  const match = /\/issues\/(\d+)/.exec(output);
  if (!match?.[1]) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function platformFailure(
  error: PlatformError.PlatformError,
  args: readonly string[],
): TrackerError {
  const command = `gh ${args.join(" ")}`;
  const detail = error.message.trim().slice(0, 500);
  if (error.reason._tag === "NotFound") {
    return trackerError(
      "cli_missing",
      "GitHub CLI (gh) is not installed or not on PATH.",
      { command, detail },
    );
  }
  return trackerError(
    "command_failed",
    `Could not run gh: ${firstLine(error.message)}`,
    { command, detail },
  );
}
