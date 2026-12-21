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
