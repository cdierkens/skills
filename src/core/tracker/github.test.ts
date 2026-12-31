import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import type { CommandOptions, CommandResult, CommandRunner } from "./types";

import { defaultGitHubTrackerConfig } from "./config";
import { compareSemver, makeGitHubTracker } from "./github";
import { labelsForConfig } from "./labels";

interface Call {
  args: readonly string[];
  command: string;
  options?: CommandOptions;
}

function fakeRunner(
  respond: (call: Call) => CommandResult,
): { calls: Call[]; run: CommandRunner; } {
  const calls: Call[] = [];
  const run: CommandRunner = (command, args, options) =>
    Effect.sync(() => {
      const call: Call = {
        args: [...args],
        command,
        ...(options !== undefined ? { options } : {}),
      };
      calls.push(call);
      return respond(call);
    });
  return { calls, run };
}

const versionOutput = "gh version 2.103.2 (2026-10-23)\nhttps://github.com/cli/cli/releases/tag/v2.103.2\n";
const authOutput = "github.com\n  ✓ Logged in to github.com account cdierkens (keyring)\n";
const issueJson = {
  body: "Do the thing.",
  labels: [{ name: "skill" }, { name: "idea" }],
  number: 12,
  state: "OPEN",
  title: "Add setup-repo skill",
  url: "https://github.com/cdierkens/skills/issues/12",
};
const ok = (stdout = ""): CommandResult => ({ exitCode: 0, stderr: "", stdout });

describe("makeGitHubTracker check", () => {
  it.effect("reports ok and passes non-interactive env and cwd", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner((call) => {
        if (call.args[0] === "--version") return ok(versionOutput);
        if (call.args[0] === "auth") return ok(authOutput);
        return { exitCode: 1, stderr: "unexpected", stdout: "" };
      });
      const tracker = makeGitHubTracker({
        config: defaultGitHubTrackerConfig,
        cwd: "/tmp/project",
        run,
      });
      const result = yield* tracker.check();
      expect(result.ok).toBe(true);
      expect(result.found).toBe(true);
      expect(result.version).toBe("2.103.2");
      expect(result.versionOk).toBe(true);
      expect(result.authOk).toBe(true);
      expect(result.remediation).toEqual([]);
      expect(calls.every((call) => call.command === "gh")).toBe(true);
      expect(calls.every((call) => call.options?.cwd === "/tmp/project")).toBe(true);
      expect(calls.every((call) => call.options?.env?.GH_PROMPT_DISABLED === "1")).toBe(true);
    }),
  );

  it.effect("reports missing gh with install remediation", () =>
    Effect.gen(function* () {
      const { run } = fakeRunner(() => ({
        exitCode: 127,
        stderr: "spawn gh ENOENT",
        stdout: "",
      }));
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const result = yield* tracker.check();
      expect(result.ok).toBe(false);
      expect(result.found).toBe(false);
      expect(result.remediation.join("\n")).toContain("Install GitHub CLI");
    }),
  );

  it.effect("reports an old version and failed auth with remediation", () =>
    Effect.gen(function* () {
      const { run } = fakeRunner((call) => {
        if (call.args[0] === "--version") {
          return ok("gh version 2.3.0 (2023-01-01)\n");
        }
        return { exitCode: 1, stderr: "You are not logged into any GitHub hosts.", stdout: "" };
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const result = yield* tracker.check();
      expect(result.ok).toBe(false);
      expect(result.found).toBe(true);
      expect(result.versionOk).toBe(false);
      expect(result.authOk).toBe(false);
      expect(result.remediation.join("\n")).toContain("Upgrade gh to version 2.72.0");
      expect(result.remediation.join("\n")).toContain("gh auth login");
    }),
  );
});

describe("makeGitHubTracker issue operations", () => {
  it.effect("lists issues with explicit JSON fields and filters", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner(() => ok(JSON.stringify([issueJson])));
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const issues = yield* tracker.listIssues({ labels: ["skill"], limit: 5, state: "open" });
      expect(issues).toEqual([
        {
          body: "Do the thing.",
          labels: ["skill", "idea"],
          number: 12,
          state: "open",
          title: "Add setup-repo skill",
          url: "https://github.com/cdierkens/skills/issues/12",
        },
      ]);
      expect(calls[0]?.args).toEqual([
        "issue",
        "list",
        "--json",
        "number,title,state,labels,url,body",
        "--limit",
        "5",
        "--state",
        "open",
        "--label",
        "skill",
      ]);
    }),
  );

  it.effect("reads a single issue and normalizes closed state", () =>
    Effect.gen(function* () {
      const { run } = fakeRunner(() => ok(JSON.stringify({ ...issueJson, state: "CLOSED" })));
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const issue = yield* tracker.getIssue(12);
      expect(issue.state).toBe("closed");
      expect(issue.number).toBe(12);
    }),
  );

  it.effect("creates an issue through stdin and returns its number and URL", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner(() =>
        ok("https://github.com/cdierkens/skills/issues/42\n"),
      );
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const issue = yield* tracker.createIssue({
        body: "Body text",
        labels: ["skill"],
        title: "New skill",
      });
      expect(issue).toMatchObject({
        body: "Body text",
        labels: ["skill"],
        number: 42,
        state: "open",
        title: "New skill",
        url: "https://github.com/cdierkens/skills/issues/42",
      });
      expect(calls[0]?.args).toEqual([
        "issue",
        "create",
        "--title",
        "New skill",
        "--body-file",
        "-",
        "--label",
        "skill",
      ]);
      expect(calls[0]?.options?.input).toBe("Body text");
    }),
  );

  it.effect("comments, updates, and closes issues non-interactively", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner((call) => {
        if (call.args[1] === "view") return ok(JSON.stringify(issueJson));
        return ok();
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      yield* tracker.commentOnIssue(12, "Looks good");
      const updated = yield* tracker.updateIssue(12, {
        addLabels: ["ready"],
        body: "New body",
        removeLabels: ["idea"],
        title: "Renamed",
      });
      yield* tracker.closeIssue(12);
      expect(updated.number).toBe(12);
      expect(calls[0]?.args).toEqual(["issue", "comment", "12", "--body-file", "-"]);
      expect(calls[0]?.options?.input).toBe("Looks good");
      expect(calls[1]?.args).toEqual([
        "issue",
        "edit",
        "12",
        "--title",
        "Renamed",
        "--body-file",
        "-",
        "--add-label",
        "ready",
        "--remove-label",
        "idea",
      ]);
      expect(calls[1]?.options?.input).toBe("New body");
      expect(calls[2]?.args).toEqual(["issue", "view", "12", "--json", "number,title,state,labels,url,body"]);
      expect(calls[3]?.args).toEqual(["issue", "close", "12"]);
    }),
  );

  it.effect("maps auth, forbidden, rate limit, invalid output, and invalid JSON into typed errors", () =>
    Effect.gen(function* () {
      let mode: "auth" | "forbidden" | "json" | "rate" | "schema" = "auth";
      const { run } = fakeRunner(() => {
        if (mode === "auth") {
          return { exitCode: 1, stderr: "To get started with GitHub CLI, run gh auth login", stdout: "" };
        }
        if (mode === "forbidden") {
          return {
            exitCode: 1,
            stderr: "HTTP 403: Resource not accessible by integration",
            stdout: "",
          };
        }
        if (mode === "rate") {
          return { exitCode: 1, stderr: "API rate limit exceeded", stdout: "" };
        }
        if (mode === "json") return ok("not json");
        return ok(JSON.stringify({ unexpected: true }));
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });

      let error = yield* Effect.flip(tracker.listIssues());
      expect(error.code).toBe("auth_failed");

      mode = "forbidden";
      error = yield* Effect.flip(tracker.getIssue(1));
      expect(error.code).toBe("command_failed");

      mode = "rate";
      error = yield* Effect.flip(tracker.getIssue(1));
      expect(error.code).toBe("rate_limited");

      mode = "json";
      error = yield* Effect.flip(tracker.getIssue(1));
      expect(error.code).toBe("invalid_output");

      mode = "schema";
      error = yield* Effect.flip(tracker.getIssue(1));
      expect(error.code).toBe("invalid_output");
    }),
  );
});

describe("makeGitHubTracker label operations", () => {
  it.effect("lists labels and creates only missing ones without overwriting", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner((call) => {
        if (call.args[1] === "list") {
          return ok(
            JSON.stringify([
              {
                color: "d73a4a",
                description: "Something isn't working",
                name: "bug",
              },
            ]),
          );
        }
        return ok();
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const current = yield* tracker.listLabels();
      expect(current).toEqual([
        {
          color: "d73a4a",
          description: "Something isn't working",
          name: "bug",
        },
      ]);
      const result = yield* tracker.ensureLabels(
        labelsForConfig(defaultGitHubTrackerConfig),
      );
      expect(result).toEqual({
        created: [
          "blocked",
          "idea",
          "no-ticket",
          "skill",
          "stage:follow-up",
          "stage:implement",
          "stage:plan",
          "stage:release",
          "stage:review",
          "stage:spec",
          "stage:validate",
        ],
        existing: ["bug"],
      });
      expect(calls[0]?.args).toEqual([
        "label",
        "list",
        "--json",
        "name,description,color",
        "--limit",
        "1000",
      ]);
      expect(calls[1]?.args).toEqual([
        "label",
        "list",
        "--json",
        "name,description,color",
        "--limit",
        "1000",
      ]);
      expect(calls[2]?.args).toEqual([
        "label",
        "create",
        "blocked",
        "--description",
        "Blocked or escalated for a human decision",
        "--color",
        "b60205",
      ]);
      expect(calls[3]?.args).toEqual([
        "label",
        "create",
        "idea",
        "--description",
        "New idea or improvement",
        "--color",
        "1d76db",
      ]);
      expect(calls[4]?.args).toEqual([
        "label",
        "create",
        "no-ticket",
        "--description",
        "Pull request has no SDLC ticket",
        "--color",
        "1d76db",
      ]);
      expect(calls[5]?.args).toEqual([
        "label",
        "create",
        "skill",
        "--description",
        "New or updated skill",
        "--color",
        "5319e7",
      ]);
      expect(calls.every((call) => !call.args.includes("--force"))).toBe(true);
    }),
  );

  it.effect("maps label command failures and invalid label JSON into typed errors", () =>
    Effect.gen(function* () {
      let mode: "failed" | "invalid" = "invalid";
      const { run } = fakeRunner(() => {
        if (mode === "invalid") return ok("not json");
        return {
          exitCode: 1,
          stderr: "HTTP 403: Resource not accessible by integration",
          stdout: "",
        };
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      let error = yield* Effect.flip(tracker.listLabels());
      expect(error.code).toBe("invalid_output");
      mode = "failed";
      error = yield* Effect.flip(
        tracker.createLabel({ name: "idea" }),
      );
      expect(error.code).toBe("command_failed");
    }),
  );
});

describe("compareSemver", () => {
  it("compares dotted numeric versions", () => {
    expect(compareSemver("2.103.2", "2.4.0")).toBe(1);
    expect(compareSemver("2.4.0", "2.4.0")).toBe(0);
    expect(compareSemver("1.9.9", "2.0.0")).toBe(-1);
    expect(compareSemver("2.10.0", "2.9.9")).toBe(1);
  });
});

describe("makeGitHubTracker pull request and repository reads", () => {
  it.effect("reads a pull request with exact fields and maps labels", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner((call) => {
        if (call.args[1] === "view") {
          return ok(
            JSON.stringify({
              body: "Ticket: #71",
              headRefOid: "a".repeat(40),
              labels: [{ name: "no-ticket" }, { name: "skill" }],
              number: 12,
              state: "OPEN",
              title: "PR title",
              url: "https://github.com/owner/repo/pull/12",
            }),
          );
        }
        return { exitCode: 1, stderr: "unexpected", stdout: "" };
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const pr = yield* tracker.getPullRequest(12);
      expect(pr).toEqual({
        body: "Ticket: #71",
        headRefOid: "a".repeat(40),
        labels: ["no-ticket", "skill"],
        number: 12,
        state: "open",
        title: "PR title",
        url: "https://github.com/owner/repo/pull/12",
      });
      expect(calls[0]).toMatchObject({
        args: [
          "pr",
          "view",
          "12",
          "--json",
          "number,title,body,labels,headRefOid,state,url",
        ],
        command: "gh",
      });
    }),
  );

  it.effect("reads repository identity and paginates all open issues", () =>
    Effect.gen(function* () {
      const { calls, run } = fakeRunner((call) => {
        if (call.args[0] === "repo" && call.args[1] === "view") {
          return ok(JSON.stringify({ nameWithOwner: "owner/repo" }));
        }
        if (call.args[0] === "api") {
          const firstPage: unknown[] = Array.from({ length: 31 }, (_, index) => ({
            body: "Body",
            html_url: `https://github.com/owner/repo/issues/${index + 1}`,
            labels: [{ name: "skill" }],
            number: index + 1,
            state: "open",
            title: `Issue ${index + 1}`,
          }));
          firstPage.push({
            body: "PR body",
            html_url: "https://github.com/owner/repo/pull/99",
            labels: [],
            number: 99,
            pull_request: {},
            state: "open",
            title: "A PR",
          });
          return ok(JSON.stringify([firstPage, [
            {
              body: "Body 2",
              html_url: "https://github.com/owner/repo/issues/32",
              labels: [],
              number: 32,
              state: "OPEN",
              title: "Issue 32",
            },
          ]]));
        }
        return { exitCode: 1, stderr: "unexpected", stdout: "" };
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      expect(yield* tracker.getRepoNameWithOwner()).toBe("owner/repo");
      const issues = yield* tracker.listOpenIssuesAll();
      expect(issues).toHaveLength(32);
      expect(issues.some((issue) => issue.number === 99)).toBe(false);
      expect(issues.find((issue) => issue.number === 32)?.state).toBe("open");
      expect(calls[1]?.args).toEqual([
        "repo",
        "view",
        "--json",
        "nameWithOwner",
      ]);
      expect(calls[2]?.args).toEqual([
        "api",
        "--paginate",
        "--slurp",
        "repos/owner/repo/issues?state=open&per_page=100",
      ]);
    }),
  );

  it.effect("maps pull request read failures and invalid output to typed errors", () =>
    Effect.gen(function* () {
      const failed = fakeRunner(() => ({
        exitCode: 1,
        stderr: "HTTP 401: Bad credentials",
        stdout: "",
      }));
      const tracker = makeGitHubTracker({
        config: defaultGitHubTrackerConfig,
        run: failed.run,
      });
      const error = yield* Effect.flip(tracker.getPullRequest(12));
      expect(error.code).toBe("auth_failed");
      const invalid = fakeRunner(() => ok("not json"));
      const invalidTracker = makeGitHubTracker({
        config: defaultGitHubTrackerConfig,
        run: invalid.run,
      });
      const invalidError = yield* Effect.flip(invalidTracker.getPullRequest(12));
      expect(invalidError.code).toBe("invalid_output");
    }),
  );
  it.effect("maps repo identity and pagination failures and invalid output", () =>
    Effect.gen(function* () {
      const repoFailure = fakeRunner((call) =>
        call.args[0] === "repo"
          ? { exitCode: 1, stderr: "HTTP 401: Bad credentials", stdout: "" }
          : ok("{}"),
      );
      const repoError = yield* Effect.flip(
        makeGitHubTracker({
          config: defaultGitHubTrackerConfig,
          run: repoFailure.run,
        }).getRepoNameWithOwner(),
      );
      expect(repoError.code).toBe("auth_failed");
      const invalidRepo = fakeRunner((call) =>
        call.args[0] === "repo" ? ok("{}") : ok("{}"),
      );
      const invalidRepoError = yield* Effect.flip(
        makeGitHubTracker({
          config: defaultGitHubTrackerConfig,
          run: invalidRepo.run,
        }).getRepoNameWithOwner(),
      );
      expect(invalidRepoError.code).toBe("invalid_output");

      const apiFailure = fakeRunner((call) => {
        if (call.args[0] === "repo") {
          return ok(JSON.stringify({ nameWithOwner: "owner/repo" }));
        }
        return { exitCode: 1, stderr: "HTTP 403: rate limit", stdout: "" };
      });
      const apiError = yield* Effect.flip(
        makeGitHubTracker({
          config: defaultGitHubTrackerConfig,
          run: apiFailure.run,
        }).listOpenIssuesAll(),
      );
      expect(apiError.code).toBe("rate_limited");

      const invalidPages = fakeRunner((call) => {
        if (call.args[0] === "repo") {
          return ok(JSON.stringify({ nameWithOwner: "owner/repo" }));
        }
        return ok(JSON.stringify({ not: "pages" }));
      });
      const invalidError = yield* Effect.flip(
        makeGitHubTracker({
          config: defaultGitHubTrackerConfig,
          run: invalidPages.run,
        }).listOpenIssuesAll(),
      );
      expect(invalidError.code).toBe("invalid_output");
    }),
  );

});
