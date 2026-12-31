import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, PlatformError, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  CommandOptions,
  CommandResult,
  CommandRunner,
  TrackerAdapter,
  TrackerCheck,
  TrackerIssue,
  TrackerPullRequest,
} from "./tracker/types";

import {
  parseSdlcBlock,
  renderSdlcBlock,
  replaceSdlcBlock,
} from "./sdlc-block";
import { runSdlcCommand, type SdlcCommandResult } from "./sdlc-command";
import { artifactSha256 } from "./sdlc-evidence";
import {
  SdlcCheckJsonSchema,
  type SdlcRecord,
  SdlcRecordSchema,
  SdlcStatusJsonSchema,
} from "./sdlc-state";
import {
  defaultGitHubTrackerConfig,
  renderTrackerConfigMarkdown,
  requiredLabelKinds,
  type TrackerConfig,
} from "./tracker/config";
import { trackerError } from "./tracker/types";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

const live = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> => Effect.provide(effect, NodeServices.layer);

const runSync = (
  command: string,
  args: readonly string[],
  options?: CommandOptions,
): CommandResult => {
  const result = spawnSync(command, [...args], {
    cwd: options?.cwd,
    encoding: "utf8",
    env: { ...process.env, ...(options?.env ?? {}) },
  });
  return {
    exitCode: result.status ?? 1,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? "",
  };
};

const gitRunner: CommandRunner = (command, args, options) =>
  Effect.sync(() => runSync(command, args, options));

const git = (root: string, args: readonly string[]): string => {
  const result = runSync("git", args, { cwd: root });
  expect(result.exitCode).toBe(0);
  return result.stdout.trim();
};

const writeFile = (root: string, relative: string, content: string): string => {
  const full = join(root, relative);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content, "utf8");
  return full;
};

const commitAll = (root: string, message: string): string => {
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const planPath = "docs/plans/2026-12-30-x.md";
const planReportPath = "docs/reports/write-plan-2026-12-30-x.report.json";
const planChallengePath =
  "docs/reports/challenge-artifact-plan-2026-12-30-x-round-1.report.json";

const report = (
  skill: string,
  subject: string,
  confidenceKey: string,
  auditsKey: string,
): string =>
  JSON.stringify(
    {
      assumptions: [],
      checks: [{ evidence: "ok", id: "ok", status: "pass" }],
      findings: [],
      humanReview: { reasons: [], required: false },
      metrics: { [auditsKey]: 0, [confidenceKey]: 90 },
      openQuestions: [],
      outcome: "pass",
      recommendation: "proceed",
      schemaVersion: 1,
      skill,
      skillVersion: `sha256:${"a".repeat(64)}`,
      subject,
      uncertainty: { basis: "test", calibration: "uncalibrated", level: "low" },
    },
    null,
    2,
  ) + "\n";

const planArtifact = (status: string): string =>
  `---\ntitle: Plan\nstatus: ${status}\ndate: 2026-12-30\n---\n\n# Plan\n`;

interface Harness {
  readonly calls: {
    getIssue: number;
    getPullRequest: number;
    getRepoNameWithOwner: number;
    listIssues: number;
    listOpenIssuesAll: number;
    updateIssue: number;
  };
  setIssue: (issue: TrackerIssue) => void;
  setOpenIssues: (issues: readonly TrackerIssue[]) => void;
  setPullRequest: (pr: TrackerPullRequest) => void;
  readonly tracker: TrackerAdapter;
}

const makeHarness = (initial: TrackerIssue): Harness => {
  let issue = initial;
  let openIssues: readonly TrackerIssue[] | undefined;
  let pullRequest: TrackerPullRequest = {
    body: "",
    headRefOid: "a".repeat(40),
    labels: [],
    number: 12,
    state: "open",
    title: "PR",
    url: "https://github.com/owner/repo/pull/12",
  };
  const calls = {
    getIssue: 0,
    getPullRequest: 0,
    getRepoNameWithOwner: 0,
    listIssues: 0,
    listOpenIssuesAll: 0,
    updateIssue: 0,
  };
  const config: TrackerConfig = defaultGitHubTrackerConfig;
  const check: TrackerCheck = {
    authOk: true,
    command: "gh",
    found: true,
    minVersion: "2.72.0",
    ok: true,
    provider: "github",
    remediation: [],
    version: "2.100.0",
    versionOk: true,
  };
  const tracker: TrackerAdapter = {
    check: () => Effect.succeed(check),
    closeIssue: (_issueNumber) => Effect.void,
    commentOnIssue: (_issueNumber, _body) => Effect.void,
    config,
    createIssue: (_input) =>
      Effect.fail(trackerError("unsupported", "unsupported")),
    createLabel: (_label) => Effect.void,
    ensureLabels: () => Effect.succeed({ created: [], existing: [] }),
    getIssue: () =>
      Effect.sync(() => {
        calls.getIssue += 1;
        return issue;
      }),
    getPullRequest: () =>
      Effect.sync(() => {
        calls.getPullRequest += 1;
        return pullRequest;
      }),
    getRepoNameWithOwner: () =>
      Effect.sync(() => {
        calls.getRepoNameWithOwner += 1;
        return "owner/repo";
      }),
    listIssues: () =>
      Effect.sync(() => {
        calls.listIssues += 1;
        return [issue];
      }),
    listLabels: () => Effect.succeed([]),
    listOpenIssuesAll: () =>
      Effect.sync(() => {
        calls.listOpenIssuesAll += 1;
        return openIssues ?? [issue];
      }),
    updateIssue: (_issueNumber, update) =>
      Effect.sync(() => {
        calls.updateIssue += 1;
        const labels = [...issue.labels];
        for (const label of update.removeLabels ?? []) {
          const index = labels.indexOf(label);
          if (index >= 0) labels.splice(index, 1);
        }
        for (const label of update.addLabels ?? []) {
          if (!labels.includes(label)) labels.push(label);
        }
        issue = {
          ...issue,
          ...(update.body !== undefined ? { body: update.body } : {}),
          labels,
        };
        return issue;
      }),
  };
  return {
    calls,
    setIssue: (next) => {
      issue = next;
    },
    setOpenIssues: (issues) => {
      openIssues = issues;
    },
    setPullRequest: (next) => {
      pullRequest = next;
    },
    tracker,
  };
};

const setupRepo = (): string => {
  const root = mkdtempSync(join(tmpdir(), "sdlc-command-"));
  tempRoots.push(root);
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "Test User"]);
  git(root, ["config", "commit.gpgsign", "false"]);
  writeFile(root, planPath, planArtifact("active"));
  writeFile(root, planReportPath, report("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
  writeFile(
    root,
    planChallengePath,
    report(
      "challenge-artifact",
      planPath,
      "challenge.confidence",
      "challenge.audits_missing",
    ),
  );
  writeFile(root, "src/a.ts", "export const a = 1;\n");
  commitAll(root, "base");
  mkdirSync(join(root, ".worktrees/feat/71"), { recursive: true });
  return root;
};

const run = (
  root: string,
  harness: Harness,
  args: readonly string[],
  now = "2026-12-31T00:00:00.000Z",
  runner: CommandRunner = gitRunner,
): Effect.Effect<SdlcCommandResult> =>
  live(
    runSdlcCommand({
      args,
      cwd: root,
      entry: "cli",
      now: () => now,
      run: runner,
      tracker: harness.tracker,
    }),
  );

const issueBody = "## Problem\n\nBody\n";

const expectResult = (result: SdlcCommandResult) => ({
  stderr: result.stderr,
  stdout: result.stdout,
});

describe("sdlc command", () => {
  it.effect("handles help, unknown commands, and script root parsing", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const help = yield* run(root, harness, ["--help"]);
      expect(help.exitCode).toBe(0);
      expect(help.stdout).toContain("Usage: pnpm dev sdlc <status|check|record> [options]");
      expect(harness.calls.getIssue).toBe(0);
      const bad = yield* run(root, harness, ["--bad"]);
      expect(bad.exitCode).toBe(1);
      expect(expectResult(bad).stderr).toBe(
        'error: unknown sdlc command "--bad"\nremediation: pnpm dev sdlc <status|check|record> [options]',
      );
      const missing = yield* run(root, harness, []);
      expect(expectResult(missing).stderr).toContain(
        "error: sdlc requires a command",
      );
    }),
  );

  it.effect("creates and updates a plan record, status, and check", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const create = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ]);
      expect(create.exitCode).toBe(0);
      expect(create.stdout).toBe("recorded ticket #71 stage plan");
      expect(harness.calls.updateIssue).toBe(1);
      const issue = yield* harness.tracker.getIssue(71);
      expect(issue.labels).toEqual(["skill", "stage:plan"]);
      expect(issue.body).toContain("<!-- sdlc-state:start -->");

      const evidence = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        planPath,
        "--plan-report",
        planReportPath,
        "--plan-check",
        planChallengePath,
        "--approve-plan",
        "--approved-by",
        "Chris",
      ]);
      expect(evidence.exitCode).toBe(0);
      const statusResult = yield* run(root, harness, [
        "status",
        "--ticket",
        "71",
        "--json",
      ]);
      expect(statusResult.exitCode).toBe(0);
      const status = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(statusResult.stdout);
      expect(status.stage).toBe("plan");
      expect(status.hasRecord).toBe(true);
      expect(status.gates.find((gate) => gate.gate === "plan")).toEqual({
        detail: "plan gate complete",
        gate: "plan",
        status: "pass",
      });
      expect(status.nextSkill).toBe("write-spec");
      expect(status.nextReason).toBe("gate-complete:plan");

      const checkResult = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--json",
      ]);
      expect(checkResult.exitCode).toBe(0);
      const check = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(checkResult.stdout);
      expect(check.ok).toBe(true);
      expect(check.failures).toEqual([]);

      const textStatus = yield* run(root, harness, ["status", "--ticket", "71"]);
      expect(textStatus.stdout).toContain("ticket #71: Ticket");
      expect(textStatus.stdout).toContain("stage: plan");
      expect(textStatus.stdout).toContain("gate plan: pass plan gate complete");
      expect(textStatus.stdout).toContain("next skill: write-spec (gate-complete:plan)");

      const block = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--blocked",
        "waiting",
      ]);
      expect(block.exitCode).toBe(0);
      const blockedCheck = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--json",
      ]);
      expect(blockedCheck.exitCode).toBe(1);
      const blockedJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(blockedCheck.stdout);
      expect(blockedJson.ok).toBe(false);
      expect(blockedJson.failures[0]).toEqual({
        gate: "record",
        message: "record is blocked: waiting",
        remediation: "clear blocked after the human resolves waiting",
      });
      const clear = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--clear-blocked",
      ]);
      expect(clear.exitCode).toBe(0);
    }),
  );

  it.effect("rejects invalid transitions and non-pass report evidence without writing", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ]);
      const before = harness.calls.updateIssue;
      const skip = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "spec",
      ]);
      expect(skip.exitCode).toBe(1);
      expect(skip.stderr).toContain("previous gate plan is not complete");
      expect(harness.calls.updateIssue).toBe(before);
      const badReason = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--reason",
        "not backward",
      ]);
      expect(badReason.exitCode).toBe(1);
      expect(badReason.stderr).toContain(
        "reason is only allowed for backward stage transitions",
      );
      const badBranch = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--branch",
        "other",
      ]);
      expect(badBranch.exitCode).toBe(1);
      const noSpecWaiver = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--waive",
        "spec",
        "--reason",
        "legacy",
        "--approved-by",
        "Chris",
      ]);
      // spec waiver recorded at plan stage with no spec artifact fails.
      expect(noSpecWaiver.exitCode).toBe(1);
      expect(noSpecWaiver.stderr).toContain("spec waiver requires --spec <path>");
      expect(harness.calls.updateIssue).toBe(before);
      // Create a non-pass review report and move through gates would be required;
      // verify direct evidence rejection on plan stage instead.
      const partial = report("write-plan", planPath, "plan.confidence", "plan.audits_missing")
        .replace('"outcome": "pass"', '"outcome": "partial"');
      writeFile(root, planReportPath, partial);
      commitAll(root, "partial");
      const rejected = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        planPath,
        "--plan-report",
        planReportPath,
        "--plan-check",
        planChallengePath,
      ]);
      expect(rejected.exitCode).toBe(1);
      expect(rejected.stderr).toContain("error: report outcome not pass: partial");
      expect(harness.calls.updateIssue).toBe(before);
      const waivedInvalid = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        "/etc/passwd",
        "--plan-report",
        "/tmp/a",
        "--plan-check",
        "/tmp/b",
        "--waive",
        "plan",
        "--reason",
        "legacy",
        "--approved-by",
        "Chris",
      ]);
      expect(waivedInvalid.exitCode).toBe(1);
      expect(waivedInvalid.stderr).toContain("error: path must be repo-relative POSIX");
      expect(harness.calls.updateIssue).toBe(before);
      const specPath = "docs/specs/2026-12-30-x.md";
      writeFile(root, specPath, planArtifact("draft"));
      commitAll(root, "add spec for waiver");
      const partialSpecWaiver = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--waive",
        "spec",
        "--spec",
        specPath,
        "--reason",
        "legacy spec",
        "--approved-by",
        "Chris",
      ]);
      expect(partialSpecWaiver.exitCode).toBe(0);
      const afterWaiver = yield* run(root, harness, ["status", "--ticket", "71", "--json"]);
      const waiverStatus = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(afterWaiver.stdout);
      expect(waiverStatus.artifacts.spec?.path).toBe(specPath);
      expect(waiverStatus.artifacts.spec?.sha256).toBe(artifactSha256(planArtifact("draft")));
      expect(waiverStatus.waivers[0]?.gate).toBe("spec");
      const beforeUntracked = harness.calls.updateIssue;
      const untrackedReport = "docs/reports/write-plan-2026-12-31-untracked.report.json";
      writeFile(root, untrackedReport, report("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
      const untrackedWaived = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        planPath,
        "--plan-report",
        untrackedReport,
        "--plan-check",
        planChallengePath,
        "--waive",
        "plan",
        "--reason",
        "legacy",
        "--approved-by",
        "Chris",
      ]);
      expect(untrackedWaived.exitCode).toBe(1);
      expect(untrackedWaived.stderr).toContain(
        `error: evidence ${untrackedReport} is not tracked`,
      );
      expect(harness.calls.updateIssue).toBe(beforeUntracked);
      const directoryPlan = "docs/plans/2026-12-31-dir.md";
      mkdirSync(join(root, directoryPlan), { recursive: true });
      const directoryWaived = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        directoryPlan,
        "--plan-report",
        planReportPath,
        "--plan-check",
        planChallengePath,
        "--waive",
        "plan",
        "--reason",
        "legacy",
        "--approved-by",
        "Chris",
      ]);
      expect(directoryWaived.exitCode).toBe(1);
      expect(directoryWaived.stderr).toContain(
        `error: path is missing`,
      );
      expect(directoryWaived.stderr).toContain(`remediation: create or restore ${directoryPlan}`);
      expect(harness.calls.updateIssue).toBe(beforeUntracked);
      const cleanFakeGit: CommandRunner = () =>
        Effect.succeed({ exitCode: 0, stderr: "", stdout: "" });
      chmodSync(join(root, planReportPath), 0o000);
      const unreadableWaived = yield* run(
        root,
        harness,
        [
          "record",
          "--ticket",
          "71",
          "--stage",
          "plan",
          "--plan",
          planPath,
          "--plan-report",
          planReportPath,
          "--plan-check",
          planChallengePath,
          "--waive",
          "plan",
          "--reason",
          "legacy",
          "--approved-by",
          "Chris",
        ],
        "2026-12-31T00:00:00.000Z",
        cleanFakeGit,
      );
      chmodSync(join(root, planReportPath), 0o644);
      expect(unreadableWaived.exitCode).toBe(1);
      expect(unreadableWaived.stderr).toContain(`error: could not read ${planReportPath}`);
      expect(unreadableWaived.stderr).toContain(
        "remediation: check the file exists and is readable",
      );
      expect(harness.calls.updateIssue).toBe(beforeUntracked);
    }),
  );

  it.effect("handles PR skip, unresolved references, and prerequisite failures", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["stage:plan"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      harness.setPullRequest({
        body: "No refs",
        headRefOid: "a".repeat(40),
        labels: ["no-ticket"],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const skipped = yield* run(root, harness, [
        "check",
        "--pr",
        "12",
        "--json",
      ]);
      expect(skipped.exitCode).toBe(0);
      const skipJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(skipped.stdout);
      expect(skipJson.ok).toBe(true);
      expect(skipJson.nextReason).toBe("no-ticket");
      expect(skipJson.pr?.noTicket).toBe(true);
      expect(skipJson.ticket).toBeNull();
      expect(skipJson.gates).toEqual([]);

      const noTicketText = yield* run(root, harness, ["check", "--pr", "12"]);
      expect(noTicketText.stdout).toBe("no-ticket label no-ticket: skipped");

      harness.setPullRequest({
        body: "No refs",
        headRefOid: "a".repeat(40),
        labels: [],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const missingRef = yield* run(root, harness, ["check", "--pr", "12"]);
      expect(missingRef.exitCode).toBe(1);
      expect(missingRef.stdout).toContain("check pr #12: fail");
      expect(missingRef.stdout).toContain("fail ticket-ref: missing ticket reference");
      expect(missingRef.stdout).toContain("remediation: add Ticket: #<number> or label no-ticket");

      harness.setPullRequest({
        body: "Closes owner/repo#71",
        headRefOid: "a".repeat(40),
        labels: [],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const qualified = yield* run(root, harness, ["check", "--pr", "12"]);
      expect(qualified.exitCode).toBe(1);
      expect(qualified.stdout).toContain(
        'fail ticket-ref: qualified ticket reference "owner/repo#71" is not supported',
      );
      expect(qualified.stdout).toContain("remediation: use #71 for this repo");

      harness.setPullRequest({
        body: "Ticket: #71",
        headRefOid: "a".repeat(40),
        labels: [],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const beforeRelease = yield* run(root, harness, [
        "check",
        "--pr",
        "12",
        "--json",
      ]);
      expect(beforeRelease.exitCode).toBe(1);
      const beforeJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(beforeRelease.stdout);
      expect(beforeJson.ok).toBe(false);
      expect(beforeJson.failures).toEqual([
        {
          gate: "record",
          message: "missing stage record",
          remediation: "create the stage record at plan or repair the state block",
        },
      ]);
    }),
  );

  it.effect("reports status --all legacy warnings and stale worktree warnings", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["stage:spec"],
        number: 55,
        state: "open",
        title: "Legacy",
        url: "https://github.com/owner/repo/issues/55",
      });
      const all = yield* run(root, harness, ["status", "--all", "--json"]);
      expect(all.exitCode).toBe(0);
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            schemaVersion: Schema.Literal(1),
            tickets: Schema.Array(SdlcStatusJsonSchema),
            worktreeWarnings: Schema.Array(
              Schema.Struct({
                kind: Schema.Literal("stale-worktree"),
                message: Schema.String,
                path: Schema.String,
              }),
            ),
          }),
        ),
      )(all.stdout);
      expect(harness.calls.listOpenIssuesAll).toBe(1);
      expect(harness.calls.listIssues).toBe(0);
      expect(decoded.tickets[0]?.warnings[0]).toMatchObject({
        kind: "legacy-ticket",
        ticket: 55,
      });
      expect(decoded.tickets[0]?.nextReason).toBe("legacy-missing-record");
    }),
  );
  it.effect("records the full release, worktree cleanup, and follow-up lifecycle", () =>
    Effect.gen(function* () {
      const root = mkdtempSync(join(tmpdir(), "sdlc-command-full-"));
      tempRoots.push(root);
      git(root, ["init", "-q", "-b", "main"]);
      git(root, ["config", "user.email", "test@example.com"]);
      git(root, ["config", "user.name", "Test User"]);
      git(root, ["config", "commit.gpgsign", "false"]);
      const specPath = "docs/specs/2026-12-30-x.md";
      const specReportPath = "docs/reports/write-spec-2026-12-30-x.report.json";
      const specChallengePath =
        "docs/reports/challenge-artifact-spec-2026-12-30-x-round-1.report.json";
      const implementPath = "docs/reports/implement-ticket-71-x.report.json";
      const reviewPath = "docs/reports/review-change-71-x-round-1.report.json";
      const verifyPath = "docs/reports/verify-change-71-x.report.json";
      const readinessPath =
        "docs/reports/challenge-artifact-release-ticket-71-round-1.report.json";
      const releasePath = "docs/reports/release-change-71-x.report.json";
      const followupPath =
        "docs/reports/production-follow-up-71-x.report.json";
      const makeReport = (
        skill: string,
        subject: string,
        confidenceKey: string,
        auditsKey: string,
        checks: readonly { evidence?: string; id: string; status?: string; }[] = [
          { evidence: "ok", id: "ok", status: "pass" },
        ],
      ): string =>
        JSON.stringify(
          {
            assumptions: [],
            checks: checks.map((check) => ({
              evidence: check.evidence ?? "",
              id: check.id,
              status: check.status ?? "pass",
            })),
            findings: [],
            humanReview: { reasons: [], required: false },
            metrics: { [auditsKey]: 0, [confidenceKey]: 90 },
            openQuestions: [],
            outcome: "pass",
            recommendation: "proceed",
            schemaVersion: 1,
            skill,
            skillVersion: `sha256:${"a".repeat(64)}`,
            subject,
            uncertainty: {
              basis: "test",
              calibration: "uncalibrated",
              level: "low",
            },
          },
          null,
          2,
        ) + "\n";
      writeFile(root, planPath, planArtifact("active"));
      writeFile(root, planReportPath, report("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
      writeFile(root, planChallengePath, report("challenge-artifact", planPath, "challenge.confidence", "challenge.audits_missing"));
      writeFile(root, specPath, planArtifact("active"));
      writeFile(root, specReportPath, makeReport("write-spec", specPath, "spec.confidence", "spec.audits_missing"));
      writeFile(root, specChallengePath, makeReport("challenge-artifact", specPath, "challenge.confidence", "challenge.audits_missing"));
      writeFile(root, "src/a.ts", "export const a = 1;\n");
      const codeHead = commitAll(root, "base");
      mkdirSync(join(root, ".worktrees/feat/71"), { recursive: true });
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Full flow",
        url: "https://github.com/owner/repo/issues/71",
      });
      const now = "2026-12-31T00:00:00.000Z";
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ], now)).exitCode).toBe(0);
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        planPath,
        "--plan-report",
        planReportPath,
        "--plan-check",
        planChallengePath,
        "--approve-plan",
        "--approved-by",
        "Chris",
      ], now)).exitCode).toBe(0);
      const specHash = artifactSha256(planArtifact("active"));
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "spec",
        "--spec",
        specPath,
        "--spec-report",
        specReportPath,
        "--spec-check",
        specChallengePath,
        "--approve-spec",
        "--approved-by",
        "Chris",
      ], now)).exitCode).toBe(0);
      writeFile(root, implementPath, makeReport(
        "implement-ticket",
        "ticket #71",
        "implement.confidence",
        "implement.audits_missing",
        [
          { evidence: `code head ${codeHead}`, id: "head-match", status: "pass" },
          { evidence: `${specPath} ${specHash}`, id: "spec-prerequisites", status: "pass" },
        ],
      ));
      commitAll(root, "implement report");
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "implement",
        "--implement-report",
        implementPath,
        "--head",
        codeHead,
      ], now)).exitCode).toBe(0);
      const implementCheckHead = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--head",
        codeHead,
        "--json",
      ], now);
      expect(implementCheckHead.exitCode).toBe(0);
      const implementCheckJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(implementCheckHead.stdout);
      expect(implementCheckJson.ok).toBe(true);
      const invalidHeadUsage = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--head",
        "not-a-sha",
      ], now);
      expect(invalidHeadUsage.exitCode).toBe(1);
      expect(invalidHeadUsage.stderr).toContain(
        "error: --head must be a 40-character lowercase hex SHA",
      );
      writeFile(root, reviewPath, makeReport(
        "review-change",
        "feat/71 full flow",
        "review.confidence",
        "review.audits_missing",
        [{ evidence: `reviewed ${codeHead}`, id: "head-match", status: "pass" }],
      ));
      commitAll(root, "review report");
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "review",
        "--review-report",
        reviewPath,
        "--head",
        codeHead,
      ], now)).exitCode).toBe(0);
      writeFile(root, verifyPath, makeReport(
        "verify-change",
        "ticket #71",
        "verify.confidence",
        "verify.audits_missing",
        [
          { evidence: "done", id: "manual-qa", status: "pass" },
          { evidence: `validated ${codeHead}`, id: "head-match", status: "pass" },
        ],
      ));
      commitAll(root, "verify report");
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "validate",
        "--verify-report",
        verifyPath,
        "--head",
        codeHead,
      ], now)).exitCode).toBe(0);
      writeFile(root, readinessPath, makeReport(
        "challenge-artifact",
        "Release readiness for ticket #71",
        "challenge.confidence",
        "challenge.audits_missing",
      ));
      commitAll(root, "readiness report");
      const releaseRecord = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "release",
        "--readiness-report",
        readinessPath,
        "--approve-release",
        "--approved-by",
        "Chris",
        "--follow-up-due",
        "2027-01-05T00:00:00Z",
      ], now);
      expect(releaseRecord.exitCode).toBe(0);
      const releaseHead = git(root, ["rev-parse", "HEAD"]);
      harness.setPullRequest({
        body: "Ticket: #71",
        headRefOid: releaseHead,
        labels: [],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const prPass = yield* run(root, harness, ["check", "--pr", "12", "--json"], now);
      expect(prPass.exitCode).toBe(0);
      const prPassJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(prPass.stdout);
      expect(prPassJson.ok).toBe(true);
      const readinessOriginal = readFileSync(join(root, readinessPath), "utf8");
      writeFile(root, readinessPath, `${readinessOriginal} `);
      const prDirtyEvidence = yield* run(
        root,
        harness,
        ["check", "--pr", "12", "--json"],
        now,
      );
      expect(prDirtyEvidence.exitCode).toBe(1);
      const prDirtyJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(prDirtyEvidence.stdout);
      expect(prDirtyJson.failures).toContainEqual({
        gate: "release-readiness",
        message: `evidence ${readinessPath} has uncommitted changes`,
        remediation: `commit or restore ${readinessPath} before recording or checking`,
      });
      writeFile(root, readinessPath, readinessOriginal);
      writeFile(root, readinessPath, `${readinessOriginal} `);
      commitAll(root, "tampered readiness report");
      const prTampered = yield* run(
        root,
        harness,
        ["check", "--pr", "12", "--json"],
        now,
      );
      expect(prTampered.exitCode).toBe(1);
      const prTamperedJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(prTampered.stdout);
      expect(prTamperedJson.failures).toContainEqual({
        gate: "release-readiness",
        message: `report hash mismatch for ${readinessPath}`,
        remediation:
          "restore the recorded report bytes or re-record the gate with the current report",
      });
      git(root, ["reset", "--hard", releaseHead]);
      git(root, ["rm", "--cached", "--quiet", readinessPath]);
      const prUntracked = yield* run(
        root,
        harness,
        ["check", "--pr", "12", "--json"],
        now,
      );
      expect(prUntracked.exitCode).toBe(1);
      const prUntrackedJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(prUntracked.stdout);
      expect(prUntrackedJson.failures).toContainEqual({
        gate: "release-readiness",
        message: `evidence ${readinessPath} is not tracked`,
        remediation: `commit or restore ${readinessPath} before recording or checking`,
      });
      rmSync(join(root, readinessPath), { force: true });
      git(root, ["reset", "--hard", releaseHead]);
      const issueWithRecord = yield* harness.tracker.getIssue(71);
      const parsedReleaseRecord = yield* parseSdlcBlock(issueWithRecord.body, 71);
      expect(parsedReleaseRecord.kind).toBe("ok");
      if (parsedReleaseRecord.kind === "ok") {
        const { release: _release, ...approvalsWithoutRelease } =
          parsedReleaseRecord.record.approvals;
        const noApprovalRecord: SdlcRecord = {
          ...parsedReleaseRecord.record,
          approvals: approvalsWithoutRelease,
        };
        const noApprovalBody = yield* replaceSdlcBlock(
          issueWithRecord.body,
          noApprovalRecord,
          "update",
        ).pipe(Effect.orDie);
        harness.setIssue({ ...issueWithRecord, body: noApprovalBody });
        const prNoApproval = yield* run(
          root,
          harness,
          ["check", "--pr", "12", "--json"],
          now,
        );
        expect(prNoApproval.exitCode).toBe(1);
        const prNoApprovalJson = yield* Schema.decodeUnknownEffect(
          Schema.fromJsonString(SdlcCheckJsonSchema),
        )(prNoApproval.stdout);
        expect(prNoApprovalJson.failures).toContainEqual({
          gate: "release-readiness",
          message: "missing release approval",
          remediation:
            "fix evidence for release-readiness, waive release-readiness if allowed, or escalate",
        });
        const prNoApprovalText = yield* run(
          root,
          harness,
          ["check", "--pr", "12"],
          now,
        );
        expect(prNoApprovalText.stdout).toContain(
          "fail release-readiness: missing release approval",
        );
        expect(prNoApprovalText.stdout).toContain(
          "remediation: fix evidence for release-readiness, waive release-readiness if allowed, or escalate",
        );
        harness.setIssue(issueWithRecord);
      }
      writeFile(root, releasePath, makeReport(
        "release-change",
        "ticket #71",
        "release.confidence",
        "release.audits_missing",
        [{ evidence: "deployed", id: "release-result", status: "pass" }],
      ));
      const invalidFollowupExisting =
        "docs/reports/production-follow-up-71-invalid.report.json";
      writeFile(root, invalidFollowupExisting, makeReport(
        "production-follow-up",
        "ticket #999",
        "followup.confidence",
        "followup.audits_missing",
        [{ evidence: "closed", id: "ticket-closed", status: "pass" }],
      ));
      const updatesBeforeBranchFailure = harness.calls.updateIssue;
      const missingBranch = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--release-report",
        releasePath,
        "--release-commit",
        codeHead,
      ], now);
      expect(missingBranch.exitCode).toBe(1);
      expect(missingBranch.stderr).toContain(
        "error: missing worktree branch head feat/71",
      );
      expect(missingBranch.stderr).toContain(
        "remediation: record release completion before worktree cleanup",
      );
      expect(harness.calls.updateIssue).toBe(updatesBeforeBranchFailure);
      git(root, ["branch", "feat/71", codeHead]);
      const platformBranchFailure: CommandRunner = (command, args, options) => {
        if (
          command === "git" &&
          args[0] === "rev-parse" &&
          args[1] === "refs/heads/feat/71"
        ) {
          return Effect.fail(
            PlatformError.systemError({
              _tag: "Unknown",
              description: "boom",
              method: "spawn",
              module: "ChildProcess",
            }),
          );
        }
        return gitRunner(command, args, options);
      };
      const platformBranch = yield* run(
        root,
        harness,
        [
          "record",
          "--ticket",
          "71",
          "--stage",
          "follow-up",
          "--release-report",
          releasePath,
          "--release-commit",
          codeHead,
        ],
        now,
        platformBranchFailure,
      );
      expect(platformBranch.exitCode).toBe(1);
      expect(platformBranch.stderr).toContain(
        "error: git command failed:",
      );
      expect(platformBranch.stderr).toContain("boom");
      expect(platformBranch.stderr).toContain(
        "remediation: check git is installed and retry",
      );
      expect(harness.calls.updateIssue).toBe(updatesBeforeBranchFailure);
      // Main advances with a squash merge commit after the branch head.
      writeFile(root, "src/b.ts", "export const b = 2;\n");
      const mainHead = commitAll(root, "squash merge");
      const staleHeadCheck = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--json",
      ], now);
      expect(staleHeadCheck.exitCode).toBe(1);
      const staleHeadJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(staleHeadCheck.stdout);
      expect(
        staleHeadJson.failures.some(
          (failure) =>
            failure.gate === "head" &&
            failure.message.includes("changes outside docs/reports") &&
            failure.message.includes("src/b.ts"),
        ),
      ).toBe(true);
      const overridePass = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--head",
        codeHead,
        "--json",
      ], now);
      expect(overridePass.exitCode).toBe(0);
      const overridePassJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(overridePass.stdout);
      expect(overridePassJson.ok).toBe(true);
      expect(overridePassJson.failures).toEqual([]);
      const planReportOriginal = readFileSync(join(root, planReportPath), "utf8");
      writeFile(root, planReportPath, `${planReportOriginal} `);
      const dirtyCheck = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--head",
        codeHead,
        "--json",
      ], now);
      expect(dirtyCheck.exitCode).toBe(1);
      const dirtyCheckJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(dirtyCheck.stdout);
      expect(dirtyCheckJson.failures).toContainEqual({
        gate: "plan",
        message: `evidence ${planReportPath} has uncommitted changes`,
        remediation: `commit or restore ${planReportPath} before recording or checking`,
      });
      expect(
        dirtyCheckJson.failures.some((failure) => failure.gate === "head"),
      ).toBe(false);
      writeFile(root, planReportPath, planReportOriginal);
      const untrackedPlanRunner: CommandRunner = (command, args, options) => {
        if (
          command === "git" &&
          args[0] === "ls-files" &&
          args.includes(planReportPath)
        ) {
          return Effect.succeed({ exitCode: 1, stderr: "", stdout: "" });
        }
        return gitRunner(command, args, options);
      };
      const untrackedCheck = yield* run(
        root,
        harness,
        ["check", "--ticket", "71", "--head", codeHead, "--json"],
        now,
        untrackedPlanRunner,
      );
      expect(untrackedCheck.exitCode).toBe(1);
      const untrackedCheckJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(untrackedCheck.stdout);
      expect(untrackedCheckJson.failures).toContainEqual({
        gate: "plan",
        message: `evidence ${planReportPath} is not tracked`,
        remediation: `commit or restore ${planReportPath} before recording or checking`,
      });
      expect(
        untrackedCheckJson.failures.some((failure) => failure.gate === "head"),
      ).toBe(false);
      harness.setPullRequest({
        body: "Ticket: #71",
        headRefOid: mainHead,
        labels: [],
        number: 12,
        state: "open",
        title: "PR",
        url: "https://github.com/owner/repo/pull/12",
      });
      const prHeadOutsideDelta = yield* run(root, harness, [
        "check",
        "--pr",
        "12",
        "--json",
      ], now);
      expect(prHeadOutsideDelta.exitCode).toBe(1);
      const prHeadFailures = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(prHeadOutsideDelta.stdout);
      expect(prHeadFailures.ok).toBe(false);
      expect(
        prHeadFailures.failures.some(
          (failure) =>
            failure.gate === "head" &&
            failure.message.includes("changes outside docs/reports") &&
            failure.message.includes("src/b.ts"),
        ),
      ).toBe(true);
      const updatesBeforeInvalidCompletion = harness.calls.updateIssue;
      const invalidFollowupTransition = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--release-report",
        releasePath,
        "--release-commit",
        codeHead,
        "--followup-report",
        "docs/reports/production-follow-up-missing.report.json",
      ], now);
      expect(invalidFollowupTransition.exitCode).toBe(1);
      expect(invalidFollowupTransition.stderr).toContain(
        "error: path is missing",
      );
      expect(harness.calls.updateIssue).toBe(updatesBeforeInvalidCompletion);
      const invalidExistingTransition = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--release-report",
        releasePath,
        "--release-commit",
        codeHead,
        "--followup-report",
        invalidFollowupExisting,
      ], now);
      expect(invalidExistingTransition.exitCode).toBe(1);
      expect(invalidExistingTransition.stderr).toContain(
        `error: subject mismatch for ${invalidFollowupExisting}: expected ticket #71 got ticket #999`,
      );
      expect(harness.calls.updateIssue).toBe(updatesBeforeInvalidCompletion);
      const completion = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--release-report",
        releasePath,
        "--release-commit",
        codeHead,
      ], now);
      expect(completion.exitCode).toBe(0);
      const afterCompletion = yield* harness.tracker.getIssue(71);
      const statusJson1 = yield* run(root, harness, ["status", "--ticket", "71", "--json"], now);
      const status1 = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(statusJson1.stdout);
      expect(status1.stage).toBe("follow-up");
      expect(status1.heads.cleanup).toBe(codeHead);
      expect(status1.gates.find((gate) => gate.gate === "follow-up")).toMatchObject({
        detail: "completion not recorded",
        status: "fail",
      });
      expect(status1.nextSkill).toBe("production-follow-up");
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--worktree-status",
        "cleanup-pending",
        "--cleanup",
        "pending: worktree busy",
      ], now)).exitCode).toBe(0);
      const cleanupStatusResult = yield* run(root, harness, [
        "status",
        "--ticket",
        "71",
        "--json",
      ], now);
      const cleanupStatus = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(cleanupStatusResult.stdout);
      expect(cleanupStatus.worktree).toEqual({
        branch: "feat/71",
        cleanup: "pending: worktree busy",
        path: ".worktrees/feat/71",
        status: "cleanup-pending",
      });
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--worktree-status",
        "removed",
        "--cleanup",
        "removed",
      ], now)).exitCode).toBe(0);
      const removedStatusResult = yield* run(root, harness, [
        "status",
        "--ticket",
        "71",
        "--json",
      ], now);
      const removedStatus = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(removedStatusResult.stdout);
      expect(removedStatus.worktree?.status).toBe("removed");
      expect(removedStatus.worktree?.cleanup).toBe("removed");
      const updatesBeforeInvalidFollowup = harness.calls.updateIssue;
      const invalidExistingSameStage = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--followup-report",
        invalidFollowupExisting,
      ], now);
      expect(invalidExistingSameStage.exitCode).toBe(1);
      expect(invalidExistingSameStage.stderr).toContain(
        `error: subject mismatch for ${invalidFollowupExisting}: expected ticket #71 got ticket #999`,
      );
      expect(harness.calls.updateIssue).toBe(updatesBeforeInvalidFollowup);
      const invalidFollowup = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--followup-report",
        "docs/reports/production-follow-up-missing.report.json",
      ], now);
      expect(invalidFollowup.exitCode).toBe(1);
      expect(harness.calls.updateIssue).toBe(updatesBeforeInvalidFollowup);
      writeFile(root, followupPath, makeReport(
        "production-follow-up",
        "ticket #71",
        "followup.confidence",
        "followup.audits_missing",
        [{ evidence: "closed", id: "ticket-closed", status: "pass" }],
      ));
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--followup-report",
        followupPath,
      ], now)).exitCode).toBe(0);
      harness.setIssue({ ...afterCompletion, labels: afterCompletion.labels, state: "closed" });
      const complete = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "follow-up",
        "--followup-report",
        followupPath,
        "--complete",
      ], now);
      expect(complete.exitCode).toBe(0);
      const completedStatus = yield* run(root, harness, ["status", "--ticket", "71", "--json"], now);
      const status2 = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(completedStatus.stdout);
      expect(status2.nextSkill).toBeNull();
      expect(status2.nextReason).toBe("completed");
      expect(status2.followUp.state).toBe("completed");
      expect(mainHead.length).toBe(40);
      const freshHead = "e".repeat(40);
      const freshCalls: (readonly string[])[] = [];
      const freshRunner: CommandRunner = (command, args) =>
        Effect.sync(() => {
          freshCalls.push([...args]);
          if (command !== "git") return { exitCode: 1, stderr: "unexpected", stdout: "" };
          if (args[0] === "rev-parse" && args[1] === "HEAD") {
            return { exitCode: 0, stderr: "", stdout: `${freshHead}\n` };
          }
          if (args[0] === "ls-files" || args[0] === "diff" || args[0] === "merge-base") {
            return { exitCode: 0, stderr: "", stdout: "" };
          }
          return { exitCode: 128, stderr: "missing old commit", stdout: "" };
        });
      const fresh = yield* run(
        root,
        harness,
        ["check", "--ticket", "71", "--json"],
        now,
        freshRunner,
      );
      expect(fresh.exitCode).toBe(0);
      expect(freshCalls.some((args) => args[0] === "cat-file")).toBe(false);
      expect(freshCalls.filter((args) => args[0] === "merge-base")).toEqual([
        ["merge-base", "--is-ancestor", codeHead, freshHead],
      ]);
      const shallowRunner: CommandRunner = (command, args) =>
        Effect.sync(() => {
          if (command !== "git") return { exitCode: 1, stderr: "unexpected", stdout: "" };
          if (args[0] === "ls-files" || args[0] === "diff") {
            return { exitCode: 0, stderr: "", stdout: "" };
          }
          return { exitCode: 128, stderr: "fatal: shallow repository", stdout: "" };
        });
      const shallowJson = yield* run(
        root,
        harness,
        ["check", "--ticket", "71", "--json"],
        now,
        shallowRunner,
      );
      expect(shallowJson.exitCode).toBe(1);
      const shallowDecoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(shallowJson.stdout);
      expect(
        shallowDecoded.failures.some(
          (failure) =>
            failure.gate === "head" &&
            failure.message === "missing git history for HEAD" &&
            failure.remediation ===
              "fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
        ),
      ).toBe(true);
      const shallowText = yield* run(
        root,
        harness,
        ["check", "--ticket", "71"],
        now,
        shallowRunner,
      );
      expect(shallowText.stdout).toContain("fail head: missing git history for HEAD");
      expect(shallowText.stdout).toContain(
        "remediation: fetch full history with git fetch --unshallow or checkout fetch-depth: 0",
      );
      const checkOriginalIssue = yield* harness.tracker.getIssue(71);
      const checkParsed = yield* parseSdlcBlock(checkOriginalIssue.body, 71);
      expect(checkParsed.kind).toBe("ok");
      if (checkParsed.kind === "ok") {
        const completedRecord = checkParsed.record;
        const releaseGate = completedRecord.gates.releaseCompletion;
        if (releaseGate !== undefined) {
          const { preMergeVerifiedAt: _preMerge, ...withoutPreMerge } = releaseGate;
          const withoutPreMergeRecord: SdlcRecord = {
            ...completedRecord,
            gates: {
              ...completedRecord.gates,
              releaseCompletion: withoutPreMerge,
            },
          };
          const withoutPreMergeBody = yield* replaceSdlcBlock(
            checkOriginalIssue.body,
            withoutPreMergeRecord,
            "update",
          ).pipe(Effect.orDie);
          harness.setIssue({
            ...checkOriginalIssue,
            body: withoutPreMergeBody,
          });
          const withoutPreMergeResult = yield* run(root, harness, [
            "check",
            "--ticket",
            "71",
            "--json",
          ], now);
          expect(withoutPreMergeResult.exitCode).toBe(1);
          const withoutPreMergeJson = yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(SdlcCheckJsonSchema),
          )(withoutPreMergeResult.stdout);
          expect(
            withoutPreMergeJson.failures.some(
              (failure) =>
                failure.gate === "release-completion" &&
                failure.message === "missing pre-merge verification timestamp",
            ),
          ).toBe(true);
          expect(
            withoutPreMergeJson.failures.some(
              (failure) =>
                failure.gate === "follow-up" &&
                failure.message === "missing pre-merge verification timestamp",
            ),
          ).toBe(true);
          const { cleanup: _cleanup, ...withoutCleanup } = completedRecord.heads;
          const withoutCleanupRecord: SdlcRecord = {
            ...completedRecord,
            heads: withoutCleanup,
          };
          const withoutCleanupBody = yield* replaceSdlcBlock(
            checkOriginalIssue.body,
            withoutCleanupRecord,
            "update",
          ).pipe(Effect.orDie);
          harness.setIssue({
            ...checkOriginalIssue,
            body: withoutCleanupBody,
          });
          const withoutCleanupResult = yield* run(root, harness, [
            "check",
            "--ticket",
            "71",
            "--json",
          ], now);
          expect(withoutCleanupResult.exitCode).toBe(1);
          const withoutCleanupJson = yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(SdlcCheckJsonSchema),
          )(withoutCleanupResult.stdout);
          expect(
            withoutCleanupJson.failures.some(
              (failure) =>
                failure.gate === "release-completion" &&
                failure.message === "missing cleanup head",
            ),
          ).toBe(true);
          harness.setIssue({ ...checkOriginalIssue, state: "open" });
          const openCompleted = yield* run(root, harness, [
            "check",
            "--ticket",
            "71",
            "--json",
          ], now);
          expect(openCompleted.exitCode).toBe(1);
          const openCompletedJson = yield* Schema.decodeUnknownEffect(
            Schema.fromJsonString(SdlcCheckJsonSchema),
          )(openCompleted.stdout);
          expect(
            openCompletedJson.failures.some(
              (failure) =>
                failure.gate === "follow-up" &&
                failure.message === "issue is not closed",
            ),
          ).toBe(true);
          harness.setIssue(checkOriginalIssue);
        }
      }
    }),
  );

  it.effect("rejects status --all malformed blocks and reports paginated warnings", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const malformed = makeHarness({
        body: `${"## Problem\n\nBody\n"}\n<!-- sdlc-state:start -->\nbody`,
        labels: ["stage:spec"],
        number: 71,
        state: "open",
        title: "Malformed",
        url: "https://github.com/owner/repo/issues/71",
      });
      const malformedResult = yield* run(root, malformed, ["status", "--all", "--json"]);
      expect(malformedResult.exitCode).toBe(1);
      expect(malformedResult.stderr).toContain(
        "error: sdlc state block markers are incomplete or out of order",
      );
      expect(malformedResult.stderr).toContain(
        "remediation: repair or remove the sdlc state block markers in the issue body",
      );

      const timestamp = "2026-12-31T00:00:00Z";
      const recordBlock = (input: {
        completedAt?: string;
        path: string;
        stage: "follow-up" | "plan";
        ticket: number;
      }) =>
        Effect.gen(function* () {
          const record = yield* Schema.decodeUnknownEffect(SdlcRecordSchema)({
            approvals: {},
            ...(input.completedAt !== undefined
              ? { completedAt: input.completedAt }
              : {}),
            createdAt: timestamp,
            gates: {},
            heads: {},
            schemaVersion: 1,
            stage: input.stage,
            ticket: input.ticket,
            updatedAt: timestamp,
            waivers: [],
            worktree: {
              branch: `feat/${input.ticket}`,
              cleanup: input.completedAt === undefined ? "none" : "removed",
              path: input.path,
              status: input.completedAt === undefined ? "active" : "removed",
              updatedAt: timestamp,
            },
          }).pipe(Effect.orDie);
          return renderSdlcBlock(record);
        });
      const activeBody = `## Problem\n\nBody\n\n${yield* recordBlock({
        path: ".worktrees/feat/29",
        stage: "plan",
        ticket: 29,
      })}`;
      const completedBody = `## Problem\n\nBody\n\n${yield* recordBlock({
        completedAt: timestamp,
        path: ".worktrees/completed",
        stage: "follow-up",
        ticket: 30,
      })}`;
      const closedBody = `## Problem\n\nBody\n\n${yield* recordBlock({
        path: ".worktrees/closed",
        stage: "plan",
        ticket: 31,
      })}`;
      const openIssues: TrackerIssue[] = [];
      for (let number = 1; number <= 28; number += 1) {
        openIssues.push({
          body: "## Problem\n\nBacklog\n",
          labels: [],
          number,
          state: "open",
          title: `Backlog ${number}`,
          url: `https://github.com/owner/repo/issues/${number}`,
        });
      }
      openIssues.push(
        {
          body: activeBody,
          labels: ["stage:plan"],
          number: 29,
          state: "open",
          title: "Active",
          url: "https://github.com/owner/repo/issues/29",
        },
        {
          body: completedBody,
          labels: ["stage:follow-up"],
          number: 30,
          state: "open",
          title: "Completed",
          url: "https://github.com/owner/repo/issues/30",
        },
        {
          body: closedBody,
          labels: ["stage:plan"],
          number: 31,
          state: "closed",
          title: "Closed",
          url: "https://github.com/owner/repo/issues/31",
        },
        {
          body: "## Problem\n\nLegacy\n",
          labels: ["stage:spec"],
          number: 32,
          state: "open",
          title: "Legacy",
          url: "https://github.com/owner/repo/issues/32",
        },
      );
      const harness = makeHarness(openIssues[0] ?? {
        body: "",
        labels: [],
        number: 1,
        state: "open",
        title: "Backlog",
        url: "https://github.com/owner/repo/issues/1",
      });
      harness.setOpenIssues(openIssues);
      const worktreeRunner: CommandRunner = (command, args) =>
        Effect.sync(() => {
          if (
            command === "git" &&
            args[0] === "worktree" &&
            args[1] === "list"
          ) {
            return {
              exitCode: 0,
              stderr: "",
              stdout: [
                "worktree /repo",
                "HEAD aaaaa",
                "branch refs/heads/main",
                "",
                "worktree /repo/.worktrees/feat/29",
                "HEAD aaaaa",
                "branch refs/heads/feat/29",
                "",
                "worktree /repo/.worktrees/completed",
                "HEAD aaaaa",
                "branch refs/heads/feat/30",
                "",
                "worktree /repo/.worktrees/closed",
                "HEAD aaaaa",
                "branch refs/heads/feat/31",
                "",
                "worktree /repo/.worktrees/stale",
                "HEAD aaaaa",
                "branch refs/heads/stale",
                "",
              ].join("\n"),
            };
          }
          return { exitCode: 1, stderr: "unexpected", stdout: "" };
        });
      const result = yield* run(
        root,
        harness,
        ["status", "--all", "--json"],
        timestamp,
        worktreeRunner,
      );
      expect(result.exitCode).toBe(0);
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            schemaVersion: Schema.Literal(1),
            tickets: Schema.Array(SdlcStatusJsonSchema),
            worktreeWarnings: Schema.Array(
              Schema.Struct({
                kind: Schema.Literal("stale-worktree"),
                message: Schema.String,
                path: Schema.String,
              }),
            ),
          }),
        ),
      )(result.stdout);
      expect(harness.calls.listOpenIssuesAll).toBe(1);
      expect(harness.calls.listIssues).toBe(0);
      expect(decoded.tickets).toHaveLength(32);
      expect(decoded.tickets[31]?.warnings[0]).toMatchObject({
        kind: "legacy-ticket",
        ticket: 32,
      });
      expect(decoded.tickets[31]?.nextReason).toBe("legacy-missing-record");
      expect(decoded.worktreeWarnings.map((warning) => warning.path)).toEqual([
        ".worktrees/closed",
        ".worktrees/completed",
        ".worktrees/stale",
      ]);
    }),
  );

  it.effect("aborts on concurrent issue changes and readback drift without extra writes", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const initial: TrackerIssue = {
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      };
      const harness = makeHarness(initial);
      const args = [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ];
      let reads = 0;
      const concurrentTracker: TrackerAdapter = {
        ...harness.tracker,
        getIssue: () =>
          Effect.sync(() => {
            reads += 1;
            return reads === 1
              ? initial
              : { ...initial, body: `${issueBody}\nchanged` };
          }),
      };
      const concurrent = yield* live(
        runSdlcCommand({
          args,
          cwd: root,
          entry: "cli",
          now: () => "2026-12-31T00:00:00.000Z",
          run: gitRunner,
          tracker: concurrentTracker,
        }),
      );
      expect(concurrent.exitCode).toBe(1);
      expect(concurrent.stderr).toContain("error: issue changed before update");
      expect(harness.calls.updateIssue).toBe(0);
      const brokenTracker: TrackerAdapter = {
        ...harness.tracker,
        updateIssue: () => Effect.succeed(initial),
      };
      const readback = yield* live(
        runSdlcCommand({
          args,
          cwd: root,
          entry: "cli",
          now: () => "2026-12-31T00:00:00.000Z",
          run: gitRunner,
          tracker: brokenTracker,
        }),
      );
      expect(readback.exitCode).toBe(1);
      expect(readback.stderr).toContain("error: readback mismatch");
    }),
  );

  it.effect("maps missing config and tracker failures and runs the CLI smoke path", () =>
    Effect.gen(function* () {
      const emptyRoot = mkdtempSync(join(tmpdir(), "sdlc-command-empty-"));
      tempRoots.push(emptyRoot);
      const missingConfig = yield* live(
        runSdlcCommand({
          args: ["status", "--ticket", "71"],
          cwd: emptyRoot,
          entry: "cli",
          run: gitRunner,
        }),
      );
      expect(missingConfig.exitCode).toBe(1);
      expect(missingConfig.stderr).toContain(
        "error: tracker config is missing or invalid:",
      );
      expect(missingConfig.stderr).toContain(
        "remediation: run setup-repo to create or refresh docs/agents/issue-tracker.md",
      );
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: [],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const errorMappings = [
        ["cli_missing", "gh CLI is missing or not on PATH", "install GitHub CLI and run gh auth login or set GH_TOKEN"],
        ["auth_failed", "gh is not authenticated", "run gh auth login or set GH_TOKEN"],
        ["rate_limited", "gh rate limit reached", "retry later or use GH_TOKEN with available quota"],
        ["invalid_output", "invalid gh output", "check gh version and try again"],
        ["command_failed", "gh command failed", "check the command detail and retry"],
        ["unsupported", "unsupported tracker operation", "use a supported GitHub tracker config"],
      ] as const;
      for (const [code, message, remediation] of errorMappings) {
        const failing: TrackerAdapter = {
          ...harness.tracker,
          getIssue: () => Effect.fail(trackerError(code, "failure")),
        };
        const result = yield* live(
          runSdlcCommand({
            args: ["status", "--ticket", "71"],
            cwd: root,
            entry: "cli",
            run: gitRunner,
            tracker: failing,
          }),
        );
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toBe(`error: ${message}\nremediation: ${remediation}`);
      }
      const missingKeysRoot = mkdtempSync(join(tmpdir(), "sdlc-command-keys-"));
      tempRoots.push(missingKeysRoot);
      writeFile(
        missingKeysRoot,
        "docs/agents/issue-tracker.md",
        renderTrackerConfigMarkdown({
          ...defaultGitHubTrackerConfig,
          labels: { bug: "bug" },
        }),
      );
      const missingKeys = yield* live(
        runSdlcCommand({
          args: ["status", "--ticket", "71"],
          cwd: missingKeysRoot,
          entry: "cli",
          run: gitRunner,
        }),
      );
      expect(missingKeys.exitCode).toBe(1);
      expect(missingKeys.stderr).toContain(
        `error: tracker config missing required label keys: ${[...requiredLabelKinds].sort().join(", ")}`,
      );
      expect(missingKeys.stderr).toContain(
        "remediation: run setup-repo to refresh docs/agents/issue-tracker.md and ensure labels",
      );
      const missingSectionRoot = mkdtempSync(join(tmpdir(), "sdlc-command-sections-"));
      tempRoots.push(missingSectionRoot);
      writeFile(
        missingSectionRoot,
        "docs/agents/issue-tracker.md",
        renderTrackerConfigMarkdown().replace("## Manual QA\n", ""),
      );
      const missingSections = yield* live(
        runSdlcCommand({
          args: ["status", "--ticket", "71"],
          cwd: missingSectionRoot,
          entry: "cli",
          run: gitRunner,
        }),
      );
      expect(missingSections.exitCode).toBe(1);
      expect(missingSections.stderr).toContain(
        "error: tracker config missing required ticket body sections: ## Manual QA",
      );
      expect(missingSections.stderr).toContain(
        "remediation: run setup-repo to refresh docs/agents/issue-tracker.md and ensure labels",
      );
      const spawn = spawnSync(
        process.execPath,
        ["--import", "tsx", "src/cli.ts", "sdlc", "--bad"],
        { cwd: process.cwd(), encoding: "utf8" },
      );
      expect(spawn.status).toBe(1);
      expect(spawn.stderr.trim()).toBe(
        'error: unknown sdlc command "--bad"\nremediation: pnpm dev sdlc <status|check|record> [options]',
      );
      expect(spawn.stderr).not.toContain("at ");
    }),
  );

  it.effect("records a backward-to-spec partial spec waiver", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const specPath = "docs/specs/2026-12-30-x.md";
      const specReportPath = "docs/reports/write-spec-2026-12-30-x.report.json";
      const specChallengePath =
        "docs/reports/challenge-artifact-spec-2026-12-30-x-round-1.report.json";
      writeFile(root, specPath, planArtifact("active"));
      writeFile(root, specReportPath, report("write-spec", specPath, "spec.confidence", "spec.audits_missing"));
      writeFile(root, specChallengePath, report("challenge-artifact", specPath, "challenge.confidence", "challenge.audits_missing"));
      commitAll(root, "spec files");
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const now = "2026-12-31T00:00:00.000Z";
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ], now);
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--plan",
        planPath,
        "--plan-report",
        planReportPath,
        "--plan-check",
        planChallengePath,
        "--approve-plan",
        "--approved-by",
        "Chris",
      ], now);
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "spec",
        "--spec",
        specPath,
        "--spec-report",
        specReportPath,
        "--spec-check",
        specChallengePath,
        "--approve-spec",
        "--approved-by",
        "Chris",
      ], now);
      expect((yield* run(root, harness, ["record", "--ticket", "71", "--stage", "implement"], now)).exitCode).toBe(0);
      const backward = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "spec",
        "--reason",
        "review route",
        "--waive",
        "spec",
        "--spec",
        specPath,
        "--approved-by",
        "Chris",
      ], now);
      expect(backward.exitCode).toBe(0);
      const statusResult = yield* run(root, harness, ["status", "--ticket", "71", "--json"], now);
      const status = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )(statusResult.stdout);
      expect(status.stage).toBe("spec");
      expect(status.artifacts.spec?.path).toBe(specPath);
      expect(status.waivers[0]?.gate).toBe("spec");
    }),
  );

  it.effect("maps cleanup-pending updates and production-follow-up retry commands", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const timestamp = "2026-12-31T00:00:00.000Z";
      const record = yield* Schema.decodeUnknownEffect(SdlcRecordSchema)({
        approvals: {},
        createdAt: timestamp,
        gates: {},
        heads: {},
        schemaVersion: 1,
        stage: "follow-up",
        ticket: 71,
        updatedAt: timestamp,
        waivers: [],
        worktree: {
          branch: "feat/71",
          cleanup: "pending: first try",
          path: ".worktrees/feat/71",
          status: "cleanup-pending",
          updatedAt: timestamp,
        },
      }).pipe(Effect.orDie);
      const block = renderSdlcBlock(record);
      const harness = makeHarness({
        body: `## Problem\\n\\nBody\\n\\n${block}`,
        labels: ["stage:follow-up"],
        number: 71,
        state: "open",
        title: "Cleanup retry",
        url: "https://github.com/owner/repo/issues/71",
      });
      const now = "2026-12-31T00:00:00.000Z";
      const updated = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--worktree-status",
        "cleanup-pending",
        "--cleanup",
        "pending: still busy",
      ], now);
      expect(updated.exitCode).toBe(0);
      const pendingStatus = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )((yield* run(root, harness, ["status", "--ticket", "71", "--json"], now)).stdout);
      expect(pendingStatus.worktree).toEqual({
        branch: "feat/71",
        cleanup: "pending: still busy",
        path: ".worktrees/feat/71",
        status: "cleanup-pending",
      });
      const removed = yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--worktree-status",
        "removed",
        "--cleanup",
        "removed",
      ], now);
      expect(removed.exitCode).toBe(0);
      const removedStatus = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcStatusJsonSchema),
      )((yield* run(root, harness, ["status", "--ticket", "71", "--json"], now)).stdout);
      expect(removedStatus.worktree?.status).toBe("removed");
      expect(removedStatus.worktree?.cleanup).toBe("removed");
      const releaseSkill = readFileSync(
        join(process.cwd(), "skills/sdlc/release-change/SKILL.md"),
        "utf8",
      );
      const followupSkill = readFileSync(
        join(process.cwd(), "skills/sdlc/production-follow-up/SKILL.md"),
        "utf8",
      );
      const releaseEval = readFileSync(
        join(process.cwd(), "evals/release-change/scenarios.json"),
        "utf8",
      );
      const followupEval = readFileSync(
        join(process.cwd(), "evals/production-follow-up/scenarios.json"),
        "utf8",
      );
      const writePlanEval = readFileSync(
        join(process.cwd(), "evals/write-plan/scenarios.json"),
        "utf8",
      );
      const writeSpecEval = readFileSync(
        join(process.cwd(), "evals/write-spec/scenarios.json"),
        "utf8",
      );
      const implementEval = readFileSync(
        join(process.cwd(), "evals/implement-ticket/scenarios.json"),
        "utf8",
      );
      for (const content of [releaseSkill, followupSkill]) {
        expect(content).toContain("pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>");
        expect(content).toContain("--worktree-status removed --cleanup removed");
        expect(content).toContain('--worktree-status cleanup-pending --cleanup "pending: <one-line evidence>"');
      }
      expect(followupSkill).toContain(
        "when the branch and path are valid and `heads.cleanup` is a full 40-hex SHA; otherwise run `pnpm dev worktree --apply`",
      );
      for (const content of [releaseEval, followupEval]) {
        expect(content).toContain("heads.cleanup");
        expect(content).toContain("cleanup-pending");
        expect(content).toContain("removed");
        expect(content).toContain("worktree --remove");
      }
      expect(followupEval).toContain("worktree --apply");
      for (const content of [releaseSkill, releaseEval, followupEval]) {
        expect(content).not.toContain("with the reviewed head");
        expect(content).not.toContain("stage label to");
        expect(content).not.toContain("reviewed head");
      }
      expect(writePlanEval).not.toContain("Writes the ticket ## Worktree section");
      expect(writeSpecEval).not.toContain("Updates the ticket with stage:spec");
      expect(writeSpecEval).not.toContain("ticket Worktree record");
      expect(implementEval).not.toContain("Verifies the ticket Worktree record");
      expect(writePlanEval).not.toContain("stage label to");
      expect(writeSpecEval).not.toContain("stage label to");
      expect(implementEval).not.toContain("stage label to");
      expect(releaseSkill).not.toContain("pnpm dev worktree --apply");
      expect(releaseEval).not.toContain("worktree --apply");
    }),
  );

  it.effect("fails status --all on worktree failure and maps common-dir failures", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const statusHarness = makeHarness({
        body: issueBody,
        labels: [],
        number: 71,
        state: "open",
        title: "Status",
        url: "https://github.com/owner/repo/issues/71",
      });
      const failingWorktreeRunner: CommandRunner = (command, args) =>
        Effect.sync(() => {
          if (
            command === "git" &&
            args[0] === "worktree" &&
            args[1] === "list"
          ) {
            return { exitCode: 1, stderr: "git error", stdout: "" };
          }
          return { exitCode: 1, stderr: "unexpected", stdout: "" };
        });
      const worktreeFailure = yield* run(
        root,
        statusHarness,
        ["status", "--all", "--json"],
        "2026-12-31T00:00:00.000Z",
        failingWorktreeRunner,
      );
      expect(worktreeFailure.exitCode).toBe(1);
      expect(worktreeFailure.stderr).toContain(
        "error: could not read git worktree list",
      );
      expect(worktreeFailure.stderr).toContain(
        "remediation: run git worktree list --porcelain to inspect worktrees",
      );

      const sub = join(root, "nested-dir");
      mkdirSync(sub, { recursive: true });
      const createArgs = [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ];
      const emptyHarness = makeHarness({
        body: issueBody,
        labels: [],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const emptyRunner: CommandRunner = () =>
        Effect.succeed({ exitCode: 0, stderr: "", stdout: "" });
      const emptyCommon = yield* run(
        sub,
        emptyHarness,
        createArgs,
        "2026-12-31T00:00:00.000Z",
        emptyRunner,
      );
      expect(emptyCommon.exitCode).toBe(1);
      expect(emptyCommon.stderr).toContain("error: git common dir is empty");
      expect(emptyCommon.stderr).toContain(
        "remediation: run git rev-parse --git-common-dir to inspect the repository",
      );
      expect(emptyHarness.calls.updateIssue).toBe(0);
      const platformHarness = makeHarness({
        body: issueBody,
        labels: [],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const platformRunner: CommandRunner = () =>
        Effect.fail(
          PlatformError.systemError({
            _tag: "Unknown",
            description: "boom",
            method: "spawn",
            module: "ChildProcess",
          }),
        );
      const platformCommon = yield* run(
        sub,
        platformHarness,
        createArgs,
        "2026-12-31T00:00:00.000Z",
        platformRunner,
      );
      expect(platformCommon.exitCode).toBe(1);
      expect(platformCommon.stderr).toContain("error: git command failed:");
      expect(platformCommon.stderr).toContain(
        "remediation: check git is installed and retry",
      );
      expect(platformHarness.calls.updateIssue).toBe(0);
      const successHarness = makeHarness({
        body: issueBody,
        labels: [],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const fallbackSuccess = yield* run(
        sub,
        successHarness,
        createArgs,
        "2026-12-31T00:00:00.000Z",
      );
      expect(fallbackSuccess.exitCode).toBe(0);
      expect(successHarness.calls.updateIssue).toBe(1);
    }),
  );

  it.effect("reports check label mirror drift with exact failures", () =>
    Effect.gen(function* () {
      const root = setupRepo();
      const harness = makeHarness({
        body: issueBody,
        labels: ["skill"],
        number: 71,
        state: "open",
        title: "Ticket",
        url: "https://github.com/owner/repo/issues/71",
      });
      const now = "2026-12-31T00:00:00.000Z";
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--stage",
        "plan",
        "--branch",
        "feat/71",
        "--worktree",
        ".worktrees/feat/71",
      ], now);
      const current = yield* harness.tracker.getIssue(71);
      harness.setIssue({
        ...current,
        labels: ["skill", "stage:spec", "blocked"],
      });
      const drifted = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--json",
      ], now);
      expect(drifted.exitCode).toBe(1);
      const driftedJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(drifted.stdout);
      const labelFailures = driftedJson.failures.filter(
        (failure) => failure.gate === "labels",
      );
      expect(labelFailures.map((failure) => failure.message)).toEqual([
        "missing stage label stage:plan",
        "unexpected stage label stage:spec",
        "unexpected blocked label blocked",
      ]);
      expect(
        labelFailures.every(
          (failure) =>
            failure.remediation ===
            "run pnpm dev sdlc record to rewrite labels from the state block",
        ),
      ).toBe(true);
      const driftText = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
      ], now);
      expect(driftText.stdout).toContain(
        "fail labels: missing stage label stage:plan",
      );
      expect(driftText.stdout).toContain(
        "fail labels: unexpected stage label stage:spec",
      );
      expect(driftText.stdout).toContain(
        "fail labels: unexpected blocked label blocked",
      );
      harness.setIssue(current);
      yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--blocked",
        "waiting",
      ], now);
      const blockedIssue = yield* harness.tracker.getIssue(71);
      harness.setIssue({
        ...blockedIssue,
        labels: ["skill", "stage:plan"],
      });
      const missingBlocked = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
        "--json",
      ], now);
      expect(missingBlocked.exitCode).toBe(1);
      const missingBlockedJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SdlcCheckJsonSchema),
      )(missingBlocked.stdout);
      expect(missingBlockedJson.failures).toContainEqual({
        gate: "labels",
        message: "missing blocked label blocked",
        remediation:
          "run pnpm dev sdlc record to rewrite labels from the state block",
      });
      const missingBlockedText = yield* run(root, harness, [
        "check",
        "--ticket",
        "71",
      ], now);
      expect(missingBlockedText.stdout).toContain(
        "fail labels: missing blocked label blocked",
      );
    }),
  );

});
