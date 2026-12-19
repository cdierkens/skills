import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { defaultGitHubTrackerConfig } from "./config";
import { compareSemver, makeGitHubTracker } from "./github";
import type { CommandOptions, CommandResult, CommandRunner } from "./types";

type Call = {
  command: string;
  args: ReadonlyArray<string>;
  options?: CommandOptions;
};

function fakeRunner(
  respond: (call: Call) => CommandResult,
): { run: CommandRunner; calls: Array<Call> } {
  const calls: Array<Call> = [];
  const run: CommandRunner = (command, args, options) =>
    Effect.sync(() => {
      const call: Call = {
        command,
        args: [...args],
        ...(options !== undefined ? { options } : {}),
      };
      calls.push(call);
      return respond(call);
    });
  return { run, calls };
}

const versionOutput = "gh version 2.103.2 (2026-10-23)\nhttps://github.com/cli/cli/releases/tag/v2.103.2\n";
const authOutput = "github.com\n  ✓ Logged in to github.com account cdierkens (keyring)\n";
const issueJson = {
  number: 12,
  title: "Add setup-repo skill",
  state: "OPEN",
  labels: [{ name: "skill" }, { name: "idea" }],
  url: "https://github.com/cdierkens/skills/issues/12",
  body: "Do the thing.",
};
const ok = (stdout = ""): CommandResult => ({ exitCode: 0, stdout, stderr: "" });

describe("makeGitHubTracker check", () => {
  it.effect("reports ok and passes non-interactive env and cwd", () =>
    Effect.gen(function* () {
      const { run, calls } = fakeRunner((call) => {
        if (call.args[0] === "--version") return ok(versionOutput);
        if (call.args[0] === "auth") return ok(authOutput);
        return { exitCode: 1, stdout: "", stderr: "unexpected" };
      });
      const tracker = makeGitHubTracker({
        config: defaultGitHubTrackerConfig,
        run,
        cwd: "/tmp/project",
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
        stdout: "",
        stderr: "spawn gh ENOENT",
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
        return { exitCode: 1, stdout: "", stderr: "You are not logged into any GitHub hosts." };
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const result = yield* tracker.check();
      expect(result.ok).toBe(false);
      expect(result.found).toBe(true);
      expect(result.versionOk).toBe(false);
      expect(result.authOk).toBe(false);
      expect(result.remediation.join("\n")).toContain("Upgrade gh to version 2.4.0");
      expect(result.remediation.join("\n")).toContain("gh auth login");
    }),
  );
});

describe("makeGitHubTracker issue operations", () => {
  it.effect("lists issues with explicit JSON fields and filters", () =>
    Effect.gen(function* () {
      const { run, calls } = fakeRunner(() => ok(JSON.stringify([issueJson])));
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const issues = yield* tracker.listIssues({ state: "open", labels: ["skill"], limit: 5 });
      expect(issues).toEqual([
        {
          number: 12,
          title: "Add setup-repo skill",
          state: "open",
          labels: ["skill", "idea"],
          url: "https://github.com/cdierkens/skills/issues/12",
          body: "Do the thing.",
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
      const { run, calls } = fakeRunner(() =>
        ok("https://github.com/cdierkens/skills/issues/42\n"),
      );
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      const issue = yield* tracker.createIssue({
        title: "New skill",
        body: "Body text",
        labels: ["skill"],
      });
      expect(issue).toMatchObject({
        number: 42,
        title: "New skill",
        state: "open",
        labels: ["skill"],
        body: "Body text",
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
      const { run, calls } = fakeRunner((call) => {
        if (call.args[1] === "view") return ok(JSON.stringify(issueJson));
        return ok();
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });
      yield* tracker.commentOnIssue(12, "Looks good");
      const updated = yield* tracker.updateIssue(12, {
        title: "Renamed",
        body: "New body",
        addLabels: ["ready"],
        removeLabels: ["idea"],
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

  it.effect("maps auth, rate limit, invalid output, and invalid JSON into typed errors", () =>
    Effect.gen(function* () {
      let mode: "auth" | "rate" | "json" | "schema" = "auth";
      const { run } = fakeRunner(() => {
        if (mode === "auth") {
          return { exitCode: 1, stdout: "", stderr: "To get started with GitHub CLI, run gh auth login" };
        }
        if (mode === "rate") {
          return { exitCode: 1, stdout: "", stderr: "API rate limit exceeded" };
        }
        if (mode === "json") return ok("not json");
        return ok(JSON.stringify({ unexpected: true }));
      });
      const tracker = makeGitHubTracker({ config: defaultGitHubTrackerConfig, run });

      let error = yield* Effect.flip(tracker.listIssues());
      expect(error.code).toBe("auth_failed");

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

describe("compareSemver", () => {
  it("compares dotted numeric versions", () => {
    expect(compareSemver("2.103.2", "2.4.0")).toBe(1);
    expect(compareSemver("2.4.0", "2.4.0")).toBe(0);
    expect(compareSemver("1.9.9", "2.0.0")).toBe(-1);
    expect(compareSemver("2.10.0", "2.9.9")).toBe(1);
  });
});
