import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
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

import { runSdlcCommand, type SdlcCommandResult } from "./sdlc-command";
import { artifactSha256 } from "./sdlc-evidence";
import { SdlcCheckJsonSchema, SdlcStatusJsonSchema } from "./sdlc-state";
import {
  defaultGitHubTrackerConfig,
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
  setPullRequest: (pr: TrackerPullRequest) => void;
  readonly tracker: TrackerAdapter;
}

const makeHarness = (initial: TrackerIssue): Harness => {
  let issue = initial;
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
        return [issue];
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
): Effect.Effect<SdlcCommandResult> =>
  live(
    runSdlcCommand({
      args,
      cwd: root,
      entry: "cli",
      now: () => now,
      run: gitRunner,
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
      git(root, ["branch", "feat/71", codeHead]);
      // Main advances with a squash merge commit after the branch head.
      writeFile(root, "src/b.ts", "export const b = 2;\n");
      const mainHead = commitAll(root, "squash merge");
      writeFile(root, releasePath, makeReport(
        "release-change",
        "ticket #71",
        "release.confidence",
        "release.audits_missing",
        [{ evidence: "deployed", id: "release-result", status: "pass" }],
      ));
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
      expect((yield* run(root, harness, [
        "record",
        "--ticket",
        "71",
        "--worktree-status",
        "removed",
        "--cleanup",
        "removed",
      ], now)).exitCode).toBe(0);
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
    }),
  );

});
