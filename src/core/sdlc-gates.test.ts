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
  TrackerIssue,
} from "./tracker/types";

import {
  artifactSha256,
  reportSha256,
} from "./sdlc-evidence";
import {
  buildCheckResult,
  buildStatus,
  evaluateGate,
  evaluateGates,
  labelMirrorFailures,
  legacyWarning,
} from "./sdlc-gates";
import {
  type SdlcRecord,
  SdlcRecordSchema,
  type SdlcStage,
} from "./sdlc-state";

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

const writeFile = (root: string, relative: string, content: string): string => {
  const full = join(root, relative);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content, "utf8");
  return full;
};

const git = (root: string, args: readonly string[]): string => {
  const result = runSync("git", args, { cwd: root });
  expect(result.exitCode).toBe(0);
  return result.stdout.trim();
};

const commitAll = (root: string, message: string): string => {
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", message]);
  return git(root, ["rev-parse", "HEAD"]);
};

const timestamp = "2026-12-30T12:00:00Z";
const planPath = "docs/plans/2026-12-30-x.md";
const specPath = "docs/specs/2026-12-30-x.md";
const planReportPath = "docs/reports/write-plan-2026-12-30-x.report.json";
const planChallengePath =
  "docs/reports/challenge-artifact-plan-2026-12-30-x-round-1.report.json";
const specReportPath = "docs/reports/write-spec-2026-12-30-x.report.json";
const specChallengePath =
  "docs/reports/challenge-artifact-spec-2026-12-30-x-round-1.report.json";
const implementReportPath = "docs/reports/implement-ticket-71-x.report.json";
const reviewReportPath = "docs/reports/review-change-71-x-round-1.report.json";
const verifyReportPath = "docs/reports/verify-change-71-x.report.json";
const readinessReportPath =
  "docs/reports/challenge-artifact-release-ticket-71-round-1.report.json";
const releaseReportPath = "docs/reports/release-change-71-x.report.json";
const followupReportPath =
  "docs/reports/production-follow-up-71-x.report.json";

const artifactMarkdown = (status: string, body: string): string =>
  `---\ntitle: X\nstatus: ${status}\ndate: 2026-12-30\n---\n\n${body}\n`;

const reportJson = (
  skill: string,
  subject: string,
  confidenceKey: string,
  auditsKey: string,
  checks: { evidence?: string; id: string; status?: "fail" | "not_run" | "pass"; }[] = [
    { evidence: "ok", id: "ok", status: "pass" },
  ],
  overrides: Record<string, unknown> = {},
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
      ...overrides,
    },
    null,
    2,
  ) + "\n";

interface Fixture {
  readonly heads: {
    readonly cleanup: string;
    readonly implemented: string;
    readonly reviewed: string;
    readonly validated: string;
  };
  readonly root: string;
}

const setupRepo = (): Fixture => {
  const root = mkdtempSync(join(tmpdir(), "sdlc-gates-"));
  tempRoots.push(root);
  git(root, ["init", "-q", "-b", "main"]);
  git(root, ["config", "user.email", "test@example.com"]);
  git(root, ["config", "user.name", "Test User"]);
  git(root, ["config", "commit.gpgsign", "false"]);
  writeFile(root, planPath, artifactMarkdown("active", "# Plan\n\nBody"));
  writeFile(root, specPath, artifactMarkdown("active", "# Spec\n\nBody"));
  writeFile(root, planReportPath, reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
  writeFile(
    root,
    planChallengePath,
    reportJson("challenge-artifact", planPath, "challenge.confidence", "challenge.audits_missing"),
  );
  writeFile(root, specReportPath, reportJson("write-spec", specPath, "spec.confidence", "spec.audits_missing"));
  writeFile(
    root,
    specChallengePath,
    reportJson("challenge-artifact", specPath, "challenge.confidence", "challenge.audits_missing"),
  );
  writeFile(root, "src/a.ts", "export const a = 1;\n");
  const implemented = commitAll(root, "base");
  writeFile(
    root,
    implementReportPath,
    reportJson(
      "implement-ticket",
      "ticket #71",
      "implement.confidence",
      "implement.audits_missing",
      [
        { evidence: `head ${implemented}`, id: "head-match", status: "pass" },
        {
          evidence: `${specPath} ${artifactSha256(artifactMarkdown("active", "# Spec\n\nBody"))}`,
          id: "spec-prerequisites",
          status: "pass",
        },
      ],
    ),
  );
  const reviewed = commitAll(root, "implement report");
  writeFile(
    root,
    reviewReportPath,
    reportJson("review-change", "feat/71 feature", "review.confidence", "review.audits_missing", [
      { evidence: `reviewed ${reviewed}`, id: "head-match", status: "pass" },
    ]),
  );
  const validated = commitAll(root, "review report");
  writeFile(
    root,
    verifyReportPath,
    reportJson("verify-change", "ticket #71", "verify.confidence", "verify.audits_missing", [
      { evidence: "qa done", id: "manual-qa", status: "pass" },
      { evidence: `validated ${validated}`, id: "head-match", status: "pass" },
    ]),
  );
  commitAll(root, "verify report");
  return {
    heads: { cleanup: validated, implemented, reviewed, validated },
    root,
  };
};

const rawRecord = (
  fixture: Fixture,
  stage: SdlcStage = "plan",
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => {
  const planRaw = artifactMarkdown("active", "# Plan\n\nBody");
  const specRaw = artifactMarkdown("active", "# Spec\n\nBody");
  const planReportRaw = reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing");
  const planChallengeRaw = reportJson("challenge-artifact", planPath, "challenge.confidence", "challenge.audits_missing");
  const specReportRaw = reportJson("write-spec", specPath, "spec.confidence", "spec.audits_missing");
  const specChallengeRaw = reportJson("challenge-artifact", specPath, "challenge.confidence", "challenge.audits_missing");
  const implementRaw = reportJson(
    "implement-ticket",
    "ticket #71",
    "implement.confidence",
    "implement.audits_missing",
    [
      { evidence: `head ${fixture.heads.implemented}`, id: "head-match", status: "pass" },
      {
        evidence: `${specPath} ${artifactSha256(specRaw)}`,
        id: "spec-prerequisites",
        status: "pass",
      },
    ],
  );
  const reviewRaw = reportJson("review-change", "feat/71 feature", "review.confidence", "review.audits_missing", [
    { evidence: `reviewed ${fixture.heads.reviewed}`, id: "head-match", status: "pass" },
  ]);
  const verifyRaw = reportJson("verify-change", "ticket #71", "verify.confidence", "verify.audits_missing", [
    { evidence: "qa done", id: "manual-qa", status: "pass" },
    { evidence: `validated ${fixture.heads.validated}`, id: "head-match", status: "pass" },
  ]);
  const readinessRaw = reportJson(
    "challenge-artifact",
    "Release readiness for ticket #71",
    "challenge.confidence",
    "challenge.audits_missing",
  );
  const releaseRaw = reportJson("release-change", "ticket #71", "release.confidence", "release.audits_missing", [
    { evidence: "released", id: "release-result", status: "pass" },
  ]);
  const followupRaw = reportJson(
    "production-follow-up",
    "ticket #71",
    "followup.confidence",
    "followup.audits_missing",
    [{ evidence: "closed", id: "ticket-closed", status: "pass" }],
  );
  const base: Record<string, unknown> = {
    approvals: {
      plan: { approvedAt: timestamp, approvedBy: "Chris" },
      release: { approvedAt: timestamp, approvedBy: "Chris" },
      spec: { approvedAt: timestamp, approvedBy: "Chris" },
    },
    createdAt: timestamp,
    followUpDueAt: "2027-01-05T00:00:00Z",
    gates: {
      implement: { reportPath: implementReportPath, reportSha256: reportSha256(implementRaw) },
      plan: {
        artifactPath: planPath,
        artifactSha256: artifactSha256(planRaw),
        challengePath: planChallengePath,
        challengeSha256: reportSha256(planChallengeRaw),
        reportPath: planReportPath,
        reportSha256: reportSha256(planReportRaw),
      },
      releaseCompletion: {
        preMergeVerifiedAt: timestamp,
        releaseCommit: fixture.heads.implemented,
        reportPath: releaseReportPath,
        reportSha256: reportSha256(releaseRaw),
      },
      releaseReadiness: {
        reportPath: readinessReportPath,
        reportSha256: reportSha256(readinessRaw),
      },
      review: { reportPath: reviewReportPath, reportSha256: reportSha256(reviewRaw) },
      spec: {
        artifactPath: specPath,
        artifactSha256: artifactSha256(specRaw),
        challengePath: specChallengePath,
        challengeSha256: reportSha256(specChallengeRaw),
        reportPath: specReportPath,
        reportSha256: reportSha256(specReportRaw),
      },
      validate: { reportPath: verifyReportPath, reportSha256: reportSha256(verifyRaw) },
      ...(stage === "follow-up"
        ? { followUp: { reportPath: followupReportPath, reportSha256: reportSha256(followupRaw) } }
        : {}),
    },
    heads: fixture.heads,
    schemaVersion: 1,
    stage,
    ticket: 71,
    updatedAt: timestamp,
    waivers: [],
    worktree: {
      branch: "feat/71",
      cleanup: "none",
      path: ".worktrees/feat/71",
      status: "active",
      updatedAt: timestamp,
    },
    ...(stage === "follow-up" ? { completedAt: timestamp } : {}),
    ...overrides,
  };
  return base;
};

const decodeRecord = (
  fixture: Fixture,
  stage: SdlcStage = "plan",
  overrides: Record<string, unknown> = {},
): Effect.Effect<SdlcRecord> =>
  Schema.decodeUnknownEffect(SdlcRecordSchema)(
    stripUndefined(rawRecord(fixture, stage, overrides)),
  ).pipe(
    Effect.map((record) => record),
    Effect.orDie,
  );

const stripUndefined = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) result[key] = stripUndefined(item);
    }
    return result;
  }
  return value;
};

const gatesOf = (
  fixture: Fixture,
  stage: SdlcStage = "plan",
): Record<string, unknown> => {
  const raw = rawRecord(fixture, stage);
  const gates = raw.gates;
  if (gates === null || typeof gates !== "object") return {};
  return Object.fromEntries(Object.entries(gates));
};

const issue: TrackerIssue = {
  body: "body",
  labels: ["stage:plan"],
  number: 71,
  state: "open",
  title: "Stage record",
  url: "https://github.com/owner/repo/issues/71",
};

const evaluate = (
  fixture: Fixture,
  stage: SdlcStage,
  gate: Parameters<typeof evaluateGate>[0]["gate"],
  overrides: Record<string, unknown> = {},
  extra: {
    completing?: boolean;
    expectedHead?: string;
    issue?: TrackerIssue;
    mode?: "check" | "pr" | "status";
  } = {},
) =>
  Effect.gen(function* () {
    const record = yield* decodeRecord(fixture, stage, overrides);
    return yield* evaluateGate({
      gate,
      issue: extra.issue ?? issue,
      mode: extra.mode ?? "status",
      record,
      root: fixture.root,
      run: gitRunner,
      ...(extra.completing !== undefined ? { completing: extra.completing } : {}),
      ...(extra.expectedHead !== undefined ? { expectedHead: extra.expectedHead } : {}),
    });
  });

describe("sdlc gate evaluation", () => {
  it.effect("evaluates plan and spec gates with hashes, status, rounds, and git state", () =>
    live(
      Effect.gen(function* () {
        const fixture = setupRepo();
        const planPass = yield* evaluate(fixture, "plan", "plan");
        expect(planPass).toMatchObject({
          detail: "plan gate complete",
          status: "pass",
        });
        const noApproval = yield* evaluate(fixture, "plan", "plan", { approvals: {} });
        expect(noApproval.detail).toBe("missing plan approval");
        const shipped = artifactMarkdown("shipped", "# Plan\n\nBody");
        writeFile(fixture.root, planPath, shipped);
        commitAll(fixture.root, "shipped");
        expect((yield* evaluate(fixture, "plan", "plan")).status).toBe("pass");
        const draft = artifactMarkdown("draft", "# Plan\n\nBody");
        writeFile(fixture.root, planPath, draft);
        commitAll(fixture.root, "draft");
        const draftResult = yield* evaluate(fixture, "plan", "plan");
        expect(draftResult.status).toBe("fail");
        expect(draftResult.detail).toBe(
          `invalid artifact status for ${planPath}: draft`,
        );
        writeFile(fixture.root, planPath, shipped);
        commitAll(fixture.root, "restore shipped");
        writeFile(
          fixture.root,
          planChallengePath.replace("round-1", "round-2"),
          reportJson(
            "challenge-artifact",
            planPath,
            "challenge.confidence",
            "challenge.audits_missing",
            [{ evidence: "ok", id: "ok", status: "pass" }],
            { outcome: "partial", recommendation: "revise" },
          ),
        );
        commitAll(fixture.root, "later challenge");
        const staleRound = yield* evaluate(fixture, "plan", "plan");
        expect(staleRound.status).toBe("fail");
        expect(staleRound.detail).toBe(
          "latest round mismatch for 2026-12-30-x: recorded 1 highest 2",
        );
        rmSync(join(fixture.root, planChallengePath.replace("round-1", "round-2")));
        commitAll(fixture.root, "remove later challenge");
        writeFile(fixture.root, planReportPath, `${reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing")} `);
        // Commit is skipped on purpose: modified worktree evidence must fail.
        const dirty = yield* evaluate(fixture, "plan", "plan");
        expect(dirty.status).toBe("fail");
        expect(dirty.detail).toBe(
          `evidence ${planReportPath} has uncommitted changes`,
        );
        commitAll(fixture.root, "tampered report");
        const tampered = yield* evaluate(fixture, "plan", "plan");
        expect(tampered.status).toBe("fail");
        expect(tampered.detail).toBe(`report hash mismatch for ${planReportPath}`);
        expect(tampered.remediation).toBe(
          "restore the recorded report bytes or re-record the gate with the current report",
        );
        writeFile(fixture.root, planReportPath, reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
        commitAll(fixture.root, "restore report");
        const badOutcome = reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing", undefined, {
          outcome: "partial",
          recommendation: "revise",
        });
        writeFile(fixture.root, planReportPath, badOutcome);
        commitAll(fixture.root, "partial report");
        const partial = yield* evaluate(fixture, "plan", "plan", {
          gates: {
            plan: {
              artifactPath: planPath,
              artifactSha256: artifactSha256(shipped),
              challengePath: planChallengePath,
              challengeSha256: reportSha256(
                reportJson("challenge-artifact", planPath, "challenge.confidence", "challenge.audits_missing"),
              ),
              reportPath: planReportPath,
              reportSha256: reportSha256(badOutcome),
            },
          },
        });
        expect(partial.detail).toBe("report outcome not pass: partial");
        writeFile(fixture.root, planReportPath, reportJson("write-plan", planPath, "plan.confidence", "plan.audits_missing"));
        commitAll(fixture.root, "restore report 2");
        const missingSpecPlanGate = yield* evaluate(fixture, "spec", "spec", {
          approvals: { spec: { approvedAt: timestamp, approvedBy: "Chris" } },
          gates: { spec: gatesOf(fixture, "spec").spec },
        });
        expect(missingSpecPlanGate.detail).toBe("previous gate plan is not complete");
        const specPass = yield* evaluate(fixture, "spec", "spec");
        expect(specPass.status).toBe("pass");
        const specNoApproval = yield* evaluate(fixture, "spec", "spec", {
          approvals: { plan: { approvedAt: timestamp, approvedBy: "Chris" } },
        });
        expect(specNoApproval.detail).toBe("missing spec approval");
        const missingFile = yield* evaluate(fixture, "plan", "plan", {
          gates: {
            plan: {
              artifactPath: planPath,
              artifactSha256: artifactSha256(shipped),
              challengePath: planChallengePath,
              challengeSha256: "a".repeat(64),
              reportPath: "docs/reports/write-plan-2026-12-31-missing.report.json",
              reportSha256: "a".repeat(64),
            },
          },
        });
        expect(missingFile.status).toBe("missing");
        expect(missingFile.detail).toBe(
          "missing report docs/reports/write-plan-2026-12-31-missing.report.json",
        );
      }),
    ),
  );

  it.effect("evaluates implement, review, and validate gates", () =>
    live(
      Effect.gen(function* () {
        const fixture = setupRepo();
        const implement = yield* evaluate(fixture, "implement", "implement");
        expect(implement.detail).toBe("implement gate complete");
        const wrongHead = yield* evaluate(fixture, "implement", "implement", {
          heads: { ...fixture.heads, implemented: "f".repeat(40) },
        });
        expect(wrongHead.detail).toBe(
          `head-match evidence does not contain ${"f".repeat(40)}`,
        );
        const missingHead = yield* evaluate(fixture, "implement", "implement", {
          heads: {},
        });
        expect(missingHead.detail).toBe("missing implemented head");
        const badSubject = yield* evaluate(fixture, "implement", "implement", {
          gates: {
            ...gatesOf(fixture, "implement"),
            implement: {
              reportPath: implementReportPath,
              reportSha256: reportSha256(
                reportJson(
                  "implement-ticket",
                  "ticket #999",
                  "implement.confidence",
                  "implement.audits_missing",
                  [
                    { evidence: fixture.heads.implemented, id: "head-match", status: "pass" },
                    { evidence: `${specPath} ${artifactSha256(artifactMarkdown("active", "# Spec\n\nBody"))}`, id: "spec-prerequisites", status: "pass" },
                  ],
                ),
              ),
            },
          },
        });
        // The committed report bytes no longer match the overridden hash.
        expect(badSubject.status).toBe("fail");
        const review = yield* evaluate(fixture, "review", "review", {}, {
          expectedHead: fixture.heads.reviewed,
        });
        expect(review.detail).toBe("review gate complete");
        const reviewWrongRelation = yield* evaluate(fixture, "review", "review", {
          heads: { ...fixture.heads, implemented: fixture.heads.validated },
        });
        expect(reviewWrongRelation.status).toBe("fail");
        expect(reviewWrongRelation.detail).toBe(
          `head mismatch: reviewed expected ${fixture.heads.validated} got ${fixture.heads.reviewed}`,
        );
        const validate = yield* evaluate(fixture, "validate", "validate");
        expect(validate.detail).toBe("validate gate complete");
        const noQa = yield* evaluate(fixture, "validate", "validate", {
          gates: {
            ...gatesOf(fixture, "validate"),
            validate: {
              reportPath: verifyReportPath,
              reportSha256: reportSha256(
                reportJson("verify-change", "ticket #71", "verify.confidence", "verify.audits_missing", [
                  { evidence: "missing", id: "manual-qa", status: "not_run" },
                  { evidence: fixture.heads.validated, id: "head-match", status: "pass" },
                ]),
              ),
            },
          },
        });
        expect(noQa.status).toBe("fail");
        const wrongSubject = yield* evaluate(fixture, "validate", "validate", {
          gates: {
            ...gatesOf(fixture, "validate"),
            validate: {
              reportPath: verifyReportPath,
              reportSha256: reportSha256(
                reportJson("verify-change", "ticket #999", "verify.confidence", "verify.audits_missing", [
                  { evidence: "done", id: "manual-qa", status: "pass" },
                  { evidence: fixture.heads.validated, id: "head-match", status: "pass" },
                ]),
              ),
            },
          },
        });
        expect(wrongSubject.status).toBe("fail");
      }),
    ),
  );

  it.effect("evaluates readiness, release completion, follow-up, and PR mode", () =>
    live(
      Effect.gen(function* () {
        const fixture = setupRepo();
        // Create untracked post-merge reports; hashes come from rawRecord fixtures.
        writeFile(fixture.root, releaseReportPath, reportJson("release-change", "ticket #71", "release.confidence", "release.audits_missing", [
          { evidence: "released", id: "release-result", status: "pass" },
        ]));
        writeFile(fixture.root, followupReportPath, reportJson("production-follow-up", "ticket #71", "followup.confidence", "followup.audits_missing", [
          { evidence: "closed", id: "ticket-closed", status: "pass" },
        ]));
        writeFile(fixture.root, readinessReportPath, reportJson("challenge-artifact", "Release readiness for ticket #71", "challenge.confidence", "challenge.audits_missing"));
        commitAll(fixture.root, "readiness");
        // Release readiness gate requires its report to be tracked/clean; commit.
        const readiness = yield* evaluate(fixture, "release", "release-readiness");
        expect(readiness.detail).toBe("release-readiness gate complete");
        const releaseApprovalMissing = yield* evaluate(fixture, "release", "release-readiness", {
          approvals: { plan: { approvedAt: timestamp, approvedBy: "Chris" }, spec: { approvedAt: timestamp, approvedBy: "Chris" } },
        });
        expect(releaseApprovalMissing.detail).toBe("missing release approval");
        const badDue = yield* evaluate(fixture, "release", "release-readiness", {
          followUpDueAt: "2026-12-29T00:00:00Z",
        });
        expect(badDue.detail).toBe("invalid follow-up due");
        const releaseCompletion = yield* evaluate(fixture, "follow-up", "release-completion");
        expect(releaseCompletion.detail).toBe("release-completion gate complete");
        const noPreMerge = yield* evaluate(fixture, "follow-up", "release-completion", {
          gates: {
            ...gatesOf(fixture, "follow-up"),
            releaseCompletion: {
              releaseCommit: fixture.heads.implemented,
              reportPath: releaseReportPath,
              reportSha256: reportSha256(reportJson("release-change", "ticket #71", "release.confidence", "release.audits_missing", [
                { evidence: "released", id: "release-result", status: "pass" },
              ])),
            },
          },
        });
        expect(noPreMerge.detail).toBe("missing pre-merge verification timestamp");
        const noCleanup = yield* evaluate(fixture, "follow-up", "release-completion", {
          heads: { ...fixture.heads, cleanup: undefined },
        });
        expect(noCleanup.detail).toBe("missing cleanup head");
        const closed: TrackerIssue = { ...issue, state: "closed" };
        const followup = yield* evaluate(fixture, "follow-up", "follow-up", {}, { issue: closed });
        expect(followup.detail).toBe("follow-up gate complete");
        const openIssue = yield* evaluate(fixture, "follow-up", "follow-up", {}, { issue });
        expect(openIssue.detail).toBe("issue is not closed");
        const notComplete = yield* evaluate(fixture, "follow-up", "follow-up", {
          completedAt: undefined,
        }, { issue: closed });
        expect(notComplete.detail).toBe("completion not recorded");
        const completing = yield* evaluate(fixture, "follow-up", "follow-up", {
          completedAt: undefined,
        }, { completing: true, issue: closed });
        expect(completing.detail).toBe("follow-up gate complete");
        const nonAncestor = yield* evaluate(fixture, "follow-up", "follow-up", {}, {
          expectedHead: fixture.heads.implemented === fixture.heads.reviewed ? fixture.heads.validated : "f".repeat(40),
          issue: closed,
        });
        expect(nonAncestor.status).toBe("fail");
        // PR mode ignores release ancestry and lets follow-up without completedAt pass prGates.
        const followRecordNoComplete = yield* decodeRecord(fixture, "follow-up", {
          completedAt: undefined,
          heads: { ...fixture.heads, reviewed: fixture.heads.reviewed, validated: fixture.heads.validated },
        });
        const prGatesNoComplete = yield* evaluateGates({
          expectedHead: fixture.heads.reviewed,
          issue: closed,
          mode: "pr",
          record: followRecordNoComplete,
          root: fixture.root,
          run: gitRunner,
        });
        expect(prGatesNoComplete.ok).toBe(true);
        const followupStatus = prGatesNoComplete.gates.find((gate) => gate.gate === "follow-up");
        expect(followupStatus?.status).toBe("fail");
        expect(followupStatus?.detail).toBe("completion not recorded");
        const check = buildCheckResult({
          gates: prGatesNoComplete.gates,
          issue: closed,
          mode: "pr",
          now: timestamp,
          pr: { headRefOid: fixture.heads.reviewed, labels: [], noTicket: false, number: 12, ticket: 71 },
          record: followRecordNoComplete,
          stageLabels: ["stage:plan", "stage:spec", "stage:implement", "stage:review", "stage:validate", "stage:release", "stage:follow-up"],
        });
        expect(check.ok).toBe(true);
        expect(check.failures).toEqual([]);
        const freshCloneOk = yield* evaluateGates({
          issue: closed,
          mode: "status",
          record: followRecordNoComplete,
          root: fixture.root,
          run: gitRunner,
        });
        expect(freshCloneOk.ok).toBe(false);
      }),
    ),
  );

  it.effect("evaluates waivers and build status/check helpers", () =>
    live(
      Effect.gen(function* () {
        const fixture = setupRepo();
        const planWaiver = yield* evaluate(fixture, "plan", "plan", {
          waivers: [
            {
              approvedAt: timestamp,
              approvedBy: "Chris",
              gate: "plan",
              reason: "legacy plan",
            },
          ],
        });
        expect(planWaiver).toMatchObject({
          detail: `waived: legacy plan (approved by Chris at ${timestamp})`,
          status: "waived",
        });
        const specWaiverNoPlan = yield* evaluate(fixture, "spec", "spec", {
          approvals: { spec: { approvedAt: timestamp, approvedBy: "Chris" } },
          gates: {},
          waivers: [
            {
              approvedAt: timestamp,
              approvedBy: "Chris",
              gate: "spec",
              reason: "inherited",
            },
          ],
        });
        expect(specWaiverNoPlan.detail).toBe("previous gate plan is not complete");
        const readinessWaiverNoValidate = yield* evaluate(fixture, "release", "release-readiness", {
          approvals: { release: { approvedAt: timestamp, approvedBy: "Chris" } },
          gates: {},
          waivers: [
            {
              approvedAt: timestamp,
              approvedBy: "Chris",
              gate: "release-readiness",
              reason: "manual",
            },
          ],
        });
        expect(readinessWaiverNoValidate.detail).toBe(
          "previous gate validate is not complete",
        );
        const record = yield* decodeRecord(fixture, "plan");
        const status = buildStatus({
          gates: [{ detail: "plan gate complete", gate: "plan", status: "pass" }],
          issue,
          now: timestamp,
          record,
          stageLabels: ["stage:plan", "stage:spec", "stage:implement", "stage:review", "stage:validate", "stage:release", "stage:follow-up"],
        });
        expect(status.stage).toBe("plan");
        expect(status.nextSkill).toBe("write-spec");
        expect(status.nextReason).toBe("gate-complete:plan");
        expect(
          legacyWarning({
            issue,
            record: null,
            stageLabels: ["stage:plan"],
          }),
        ).toMatchObject({ kind: "legacy-ticket", ticket: 71 });
        expect(
          legacyWarning({
            issue: { ...issue, labels: ["skill"] },
            record: null,
            stageLabels: ["stage:plan"],
          }),
        ).toBeNull();
        expect(
          legacyWarning({
            issue: { ...issue, state: "closed" },
            record: null,
            stageLabels: ["stage:plan"],
          }),
        ).toBeNull();
        const drift = labelMirrorFailures({
          blockedLabel: "blocked",
          issueLabels: ["stage:spec", "skill"],
          record,
          stageLabels: ["stage:plan", "stage:spec"],
        });
        expect(drift.map((item) => item.message)).toEqual([
          "missing stage label stage:plan",
          "unexpected stage label stage:spec",
        ]);
      }),
    ),
  );
});
