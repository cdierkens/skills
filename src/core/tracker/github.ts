import { Effect, Schema } from "effect";
import type { TrackerConfig } from "./config";
import type {
  CommandResult,
  CommandRunner,
  CreateIssueInput,
  IssueListOptions,
  IssueUpdate,
  TrackerAdapter,
  TrackerCheck,
  TrackerError,
  TrackerIssue,
} from "./types";
import { trackerError } from "./types";

const issueFields = "number,title,state,labels,url,body";

const GhLabelSchema = Schema.Struct({
  name: Schema.String,
});

const GhIssueSchema = Schema.Struct({
  number: Schema.Number,
  title: Schema.String,
  state: Schema.String,
  labels: Schema.Array(GhLabelSchema),
  url: Schema.String,
  body: Schema.String,
});

const GhIssueListSchema = Schema.Array(GhIssueSchema);

const ghEnv: Readonly<Record<string, string>> = {
  GH_PROMPT_DISABLED: "1",
  GH_NO_UPDATE_NOTIFIER: "1",
  NO_COLOR: "1",
};

export function makeGitHubTracker(options: {
  config: TrackerConfig;
  run: CommandRunner;
  cwd?: string;
}): TrackerAdapter {
  const { config, run, cwd } = options;

  const runGh = (
    args: ReadonlyArray<string>,
    input?: string,
  ): Effect.Effect<CommandResult> =>
    run("gh", args, {
      env: ghEnv,
      ...(cwd !== undefined ? { cwd } : {}),
      ...(input !== undefined ? { input } : {}),
    });

  const failure = (result: CommandResult, args: ReadonlyArray<string>): TrackerError => {
    const detail = (result.stderr || result.stdout).trim().slice(0, 500);
    const lower = `${result.stderr}\n${result.stdout}`.toLowerCase();
    const command = `gh ${args.join(" ")}`;
    if (result.exitCode === 127 || lower.includes("command not found") || lower.includes("enoent")) {
      return trackerError("cli_missing", "GitHub CLI (gh) is not installed or not on PATH.", {
        command,
        detail,
      });
    }
    if (
      lower.includes("not logged into") ||
      lower.includes("authentication") ||
      lower.includes("gh auth login") ||
      lower.includes("no oauth token") ||
      lower.includes("bad credentials") ||
      lower.includes("http 401")
    ) {
      return trackerError("auth_failed", "GitHub CLI is not authenticated.", { command, detail });
    }
    if (lower.includes("rate limit") || lower.includes("api rate limit") || lower.includes("http 403")) {
      return trackerError("rate_limited", "GitHub API rate limit reached.", { command, detail });
    }
    return trackerError("command_failed", `gh command failed with exit code ${result.exitCode}.`, {
      command,
      detail,
    });
  };

  const decodeIssue = (value: unknown): TrackerIssue => {
    const decoded = Schema.decodeUnknownSync(GhIssueSchema)(value);
    return mapIssue(decoded);
  };

  const ghJson = (
    args: ReadonlyArray<string>,
    input?: string,
  ): Effect.Effect<unknown, TrackerError> =>
    Effect.gen(function* () {
      const result = yield* runGh(args, input);
      if (result.exitCode !== 0) return yield* Effect.fail(failure(result, args));
      try {
        return JSON.parse(result.stdout) as unknown;
      } catch (error) {
        return yield* Effect.fail(
          trackerError("invalid_output", "gh returned invalid JSON.", {
            command: `gh ${args.join(" ")}`,
            detail: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    });

  const check = (): Effect.Effect<TrackerCheck> =>
    Effect.gen(function* () {
      const remediation: Array<string> = [];
      const versionResult = yield* runGh(["--version"]);
      if (versionResult.exitCode !== 0) {
        const detail = (versionResult.stderr || versionResult.stdout).trim().slice(0, 300);
        return {
          ok: false,
          provider: config.provider,
          command: config.cli,
          found: false,
          minVersion: config.minVersion,
          versionOk: false,
          authOk: false,
          remediation: ["Install GitHub CLI: brew install gh (or https://cli.github.com/)."],
          ...(detail !== "" ? { detail } : {}),
        };
      }
      const versionMatch = versionResult.stdout.match(/\bgh version (\d+\.\d+\.\d+)/);
      const version = versionMatch?.[1];
      const versionOk = version !== undefined && compareSemver(version, config.minVersion) >= 0;
      if (version === undefined) {
        remediation.push("Could not parse the gh version. Reinstall GitHub CLI.");
      } else if (!versionOk) {
        remediation.push(`Upgrade gh to version ${config.minVersion} or newer.`);
      }
      const authResult = yield* runGh(["auth", "status"]);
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
        ok: versionOk && authOk,
        provider: config.provider,
        command: config.cli,
        found: true,
        ...(version !== undefined ? { version } : {}),
        minVersion: config.minVersion,
        versionOk,
        authOk,
        remediation,
        ...(detail !== "" ? { detail } : {}),
      };
    });

  const listIssues = (
    listOptions: IssueListOptions = {},
  ): Effect.Effect<ReadonlyArray<TrackerIssue>, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "list", "--json", issueFields, "--limit", String(listOptions.limit ?? 30)];
      if (listOptions.state !== undefined) {
        args.push("--state", listOptions.state);
      }
      for (const label of listOptions.labels ?? []) {
        args.push("--label", label);
      }
      const data = yield* ghJson(args);
      try {
        const decoded = Schema.decodeUnknownSync(GhIssueListSchema)(data);
        return decoded.map(mapIssue);
      } catch (error) {
        return yield* Effect.fail(
          trackerError("invalid_output", "Could not decode gh issue list output.", {
            command: `gh ${args.join(" ")}`,
            detail: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    });

  const getIssue = (issueNumber: number): Effect.Effect<TrackerIssue, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "view", String(issueNumber), "--json", issueFields];
      const data = yield* ghJson(args);
      try {
        return decodeIssue(data);
      } catch (error) {
        return yield* Effect.fail(
          trackerError("invalid_output", "Could not decode gh issue output.", {
            command: `gh ${args.join(" ")}`,
            detail: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    });

  const createIssue = (
    input: CreateIssueInput,
  ): Effect.Effect<TrackerIssue, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "create", "--title", input.title, "--body-file", "-"];
      for (const label of input.labels ?? []) args.push("--label", label);
      const result = yield* runGh(args, input.body);
      if (result.exitCode !== 0) return yield* Effect.fail(failure(result, args));
      const issueNumber = parseIssueNumber(result.stdout);
      if (issueNumber === undefined) {
        return yield* Effect.fail(
          trackerError("invalid_output", "Could not find an issue number in gh issue create output.", {
            command: `gh ${args.join(" ")}`,
            detail: result.stdout.trim().slice(0, 300),
          }),
        );
      }
      const url = result.stdout.trim().split(/\s+/)[0] ?? "";
      return {
        number: issueNumber,
        title: input.title,
        state: "open",
        labels: input.labels ?? [],
        url,
        body: input.body,
      };
    });

  const commentOnIssue = (
    issueNumber: number,
    body: string,
  ): Effect.Effect<void, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "comment", String(issueNumber), "--body-file", "-"];
      const result = yield* runGh(args, body);
      if (result.exitCode !== 0) return yield* Effect.fail(failure(result, args));
      return undefined;
    });

  const updateIssue = (
    issueNumber: number,
    update: IssueUpdate,
  ): Effect.Effect<TrackerIssue, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "edit", String(issueNumber)];
      if (update.title !== undefined) args.push("--title", update.title);
      if (update.body !== undefined) args.push("--body-file", "-");
      for (const label of update.addLabels ?? []) args.push("--add-label", label);
      for (const label of update.removeLabels ?? []) args.push("--remove-label", label);
      if (args.length === 3) {
        return yield* getIssue(issueNumber);
      }
      const result = yield* runGh(args, update.body);
      if (result.exitCode !== 0) return yield* Effect.fail(failure(result, args));
      return yield* getIssue(issueNumber);
    });

  const closeIssue = (issueNumber: number): Effect.Effect<void, TrackerError> =>
    Effect.gen(function* () {
      const args = ["issue", "close", String(issueNumber)];
      const result = yield* runGh(args);
      if (result.exitCode !== 0) return yield* Effect.fail(failure(result, args));
      return undefined;
    });

  return {
    config,
    check,
    listIssues,
    getIssue,
    createIssue,
    commentOnIssue,
    updateIssue,
    closeIssue,
  };
}

type DecodedGhIssue = typeof GhIssueSchema.Type;

function mapIssue(issue: DecodedGhIssue): TrackerIssue {
  return {
    number: issue.number,
    title: issue.title,
    state: issue.state.toLowerCase() === "closed" ? "closed" : "open",
    labels: issue.labels.map((label) => label.name),
    url: issue.url,
    body: issue.body,
  };
}

function parseIssueNumber(output: string): number | undefined {
  const match = output.match(/\/issues\/(\d+)/);
  if (!match?.[1]) return undefined;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function compareSemver(left: string, right: string): number {
  const parse = (value: string): Array<number> =>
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
