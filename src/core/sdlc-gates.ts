import { Effect, FileSystem, Path, Result } from "effect";

import type { Report } from "./contracts/report";
import type { CommandRunner, TrackerIssue } from "./tracker/types";

import {
  artifactSha256,
  decodeReport,
  type EvidenceContext,
  evidenceGitState,
  evidenceOnlyDelta,
  type EvidenceResult,
  findReportRounds,
  fullShaPattern,
  gitIsAncestor,
  gitRevParseHead,
  highestRound,
  parseDateIso,
  reportSha256,
  validateRepoRelativePath,
} from "./sdlc-evidence";
import {
  computeFollowUpState,
  deriveNextSkill,
  gatesThroughStage,
  prGates,
  type SdlcArtifactGate,
  type SdlcBlocked,
  type SdlcCheckFailure,
  type SdlcCheckJson,
  type SdlcCheckPr,
  type SdlcFollowUp,
  type SdlcGate,
  sdlcGates,
  type SdlcGateStatus,
  type SdlcGateStatusJson,
  type SdlcRecord,
  type SdlcStage,
  sdlcStageIndex,
  sdlcStages,
  type SdlcStatusJson,
  type SdlcWaiver,
  type SdlcWarning,
} from "./sdlc-state";

const confidenceThreshold = 80;
const readRemediation = "check the file exists and is readable";
const reportHashRemediation =
  "restore the recorded report bytes or re-record the gate with the current report";
const artifactHashRemediation =
  "restore the approved artifact body or rerun the stage and re-record approval";
const gitHistoryRemediation =
  "fetch full history with git fetch --unshallow or checkout fetch-depth: 0";
const deltaRemediation =
  "rebase on the recorded head and rerun the affected stage or use an evidence-only report commit";
const genericGateRemediation = (gate: SdlcGate): string =>
  `fix evidence for ${gate}, waive ${gate} if allowed, or escalate`;

export interface EvaluatedGate {
  readonly detail: string;
  readonly gate: SdlcGate;
  readonly remediation?: string;
  readonly status: SdlcGateStatus;
}

export interface GateReportExpectation {
  readonly auditsMetric: string;
  readonly confidenceMetric: string;
  readonly gate: SdlcGate;
  readonly pathMode: string;
  readonly skill: string;
  readonly subjectMode: string;
}

export const gateReportExpectations: Readonly<
  Record<SdlcGate, GateReportExpectation>
> = {
  "follow-up": {
    auditsMetric: "followup.audits_missing",
    confidenceMetric: "followup.confidence",
    gate: "follow-up",
    pathMode: "production-follow-up",
    skill: "production-follow-up",
    subjectMode: "ticket",
  },
  implement: {
    auditsMetric: "implement.audits_missing",
    confidenceMetric: "implement.confidence",
    gate: "implement",
    pathMode: "implement-ticket",
    skill: "implement-ticket",
    subjectMode: "ticket-contains",
  },
  plan: {
    auditsMetric: "plan.audits_missing",
    confidenceMetric: "plan.confidence",
    gate: "plan",
    pathMode: "plan-artifact",
    skill: "write-plan",
    subjectMode: "artifact",
  },
  "release-completion": {
    auditsMetric: "release.audits_missing",
    confidenceMetric: "release.confidence",
    gate: "release-completion",
    pathMode: "release-change",
    skill: "release-change",
    subjectMode: "ticket",
  },
  "release-readiness": {
    auditsMetric: "challenge.audits_missing",
    confidenceMetric: "challenge.confidence",
    gate: "release-readiness",
    pathMode: "release-readiness",
    skill: "challenge-artifact",
    subjectMode: "readiness-title",
  },
  review: {
    auditsMetric: "review.audits_missing",
    confidenceMetric: "review.confidence",
    gate: "review",
    pathMode: "review-change",
    skill: "review-change",
    subjectMode: "any",
  },
  spec: {
    auditsMetric: "spec.audits_missing",
    confidenceMetric: "spec.confidence",
    gate: "spec",
    pathMode: "spec-artifact",
    skill: "write-spec",
    subjectMode: "artifact",
  },
  validate: {
    auditsMetric: "verify.audits_missing",
    confidenceMetric: "verify.confidence",
    gate: "validate",
    pathMode: "verify-change",
    skill: "verify-change",
    subjectMode: "ticket",
  },
};

const makePass = (gate: SdlcGate): EvaluatedGate => ({
  detail: `${gate} gate complete`,
  gate,
  status: "pass",
});

const makeMissing = (
  gate: SdlcGate,
  detail: string,
  remediation?: string,
): EvaluatedGate => ({
  detail,
  gate,
  status: "missing",
  ...(remediation !== undefined ? { remediation } : {}),
});

const makeFail = (
  gate: SdlcGate,
  detail: string,
  remediation?: string,
): EvaluatedGate => ({
  detail,
  gate,
  status: "fail",
  ...(remediation !== undefined ? { remediation } : {}),
});

const makeWaived = (gate: SdlcGate, waiver: SdlcWaiver): EvaluatedGate => ({
  detail: `waived: ${waiver.reason} (approved by ${waiver.approvedBy} at ${waiver.approvedAt})`,
  gate,
  status: "waived",
});

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const artifactStem = (artifactPath: string): string => {
  const slash = artifactPath.lastIndexOf("/");
  const base = slash >= 0 ? artifactPath.slice(slash + 1) : artifactPath;
  return base.endsWith(".md") ? base.slice(0, -3) : base;
};

const artifactStatus = (raw: string): string => {
  const normalized = raw.replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---(?=\n|$)/.exec(normalized);
  if (match === null) return "missing";
  for (const line of (match[1] ?? "").split("\n")) {
    if (line.startsWith("status:")) {
      return line.slice("status:".length).trim();
    }
  }
  return "missing";
};

const ticketNumbersInSubject = (subject: string): number[] => {
  const numbers = new Set<number>();
  for (const match of subject.matchAll(/#(\d+)\b/g)) {
    const value = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(value)) numbers.add(value);
  }
  for (const match of subject.matchAll(/\/issues\/(\d+)\b/g)) {
    const value = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(value)) numbers.add(value);
  }
  return [...numbers].sort((left, right) => left - right);
};

const readText = (
  root: string,
  relative: string,
): Effect.Effect<
  EvidenceResult<string>,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const read = yield* Effect.result(
      fs.readFileString(path.join(root, relative)),
    );
    if (Result.isFailure(read)) {
      return {
        message: `could not read ${relative}`,
        ok: false,
        remediation: readRemediation,
      };
    }
    return { ok: true, value: read.success };
  });

type LoadedReport = LoadedReportFailure | LoadedReportSuccess;

interface LoadedReportFailure {
  readonly ok: false;
  readonly result: EvaluatedGate;
}

interface LoadedReportSuccess {
  readonly ok: true;
  readonly report: Report;
}

const loadReport = <R = never>(input: {
  readonly gate: SdlcGate;
  readonly missingKind: "challenge" | "report";
  readonly path: string;
  readonly recordedSha: string | undefined;
  readonly requireTracked: boolean;
  readonly root: string;
  readonly run: CommandRunner<R>;
}): Effect.Effect<
  LoadedReport,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const { gate, missingKind, path: relative, recordedSha, requireTracked, root, run } = input;
    const validated = yield* validateRepoRelativePath({
      kind: "report",
      relative,
      root,
    });
    if (!validated.ok) {
      if (validated.message === "path is missing") {
        const detail =
          missingKind === "challenge"
            ? `missing challenge report ${relative}`
            : `missing report ${relative}`;
        return {
          ok: false as const,
          result: makeMissing(gate, detail, validated.remediation),
        };
      }
      return {
        ok: false as const,
        result: makeFail(gate, validated.message, validated.remediation),
      };
    }
    const evidenceCtx: EvidenceContext<R> = { root, run };
    const gitState = yield* evidenceGitState(evidenceCtx, relative, requireTracked);
    if (!gitState.ok) {
      return {
        ok: false as const,
        result: makeFail(gate, gitState.message, gitState.remediation),
      };
    }
    const rawResult = yield* readText(root, relative);
    if (!rawResult.ok) {
      return {
        ok: false as const,
        result: makeFail(gate, rawResult.message, rawResult.remediation),
      };
    }
    const raw = rawResult.value;
    if (recordedSha === undefined || reportSha256(raw) !== recordedSha) {
      return {
        ok: false as const,
        result: makeFail(
          gate,
          `report hash mismatch for ${relative}`,
          reportHashRemediation,
        ),
      };
    }
    const decoded = yield* decodeReport({ relative, root });
    if (!decoded.ok) {
      return {
        ok: false as const,
        result: makeFail(gate, decoded.message, decoded.remediation),
      };
    }
    return { ok: true as const, report: decoded.value };
  });

interface ReportCriteria {
  readonly auditsMetric: string;
  readonly confidenceMetric: string;
  readonly expectedSkill: string;
  readonly pathOk: (path: string) => boolean;
  readonly reportPath: string;
  readonly subjectMode:
    | { readonly artifactPath: string; readonly kind: "artifact"; }
    | { readonly expected: string; readonly kind: "exact"; }
    | { readonly kind: "any" }
    | { readonly kind: "ticket"; readonly ticket: number }
    | { readonly kind: "ticket-contains"; readonly ticket: number };
}

const validateReportCriteria = (
  gate: SdlcGate,
  report: Report,
  criteria: ReportCriteria,
): EvaluatedGate | null => {
  if (!criteria.pathOk(criteria.reportPath)) {
    return makeFail(gate, `report path mismatch: ${criteria.reportPath}`);
  }
  if (report.skill !== criteria.expectedSkill) {
    return makeFail(
      gate,
      `report skill mismatch: expected ${criteria.expectedSkill} got ${report.skill}`,
    );
  }
  if (report.outcome !== "pass") {
    return makeFail(gate, `report outcome not pass: ${report.outcome}`);
  }
  if (report.recommendation !== "proceed") {
    return makeFail(
      gate,
      `report recommendation not proceed: ${report.recommendation}`,
    );
  }
  const confidence = report.metrics[criteria.confidenceMetric];
  if (confidence === undefined || confidence < confidenceThreshold) {
    return makeFail(gate, "report confidence below 80");
  }
  const audits = report.metrics[criteria.auditsMetric];
  if (audits === undefined || audits !== 0) {
    return makeFail(gate, "report missing audits");
  }
  if (report.checks.length === 0) {
    return makeFail(gate, "report checks missing");
  }
  for (const check of report.checks) {
    if (check.status !== "pass") {
      return makeFail(gate, `report check failed: ${check.id}`);
    }
  }
  const subject = report.subject;
  if (criteria.subjectMode.kind === "artifact") {
    if (subject !== criteria.subjectMode.artifactPath) {
      return makeFail(
        gate,
        `subject mismatch for ${criteria.reportPath}: expected ${criteria.subjectMode.artifactPath} got ${subject}`,
      );
    }
  } else if (criteria.subjectMode.kind === "exact") {
    if (subject !== criteria.subjectMode.expected) {
      return makeFail(
        gate,
        `subject mismatch for ${criteria.reportPath}: expected ${criteria.subjectMode.expected} got ${subject}`,
      );
    }
  } else if (criteria.subjectMode.kind === "ticket") {
    const expected = `ticket #${criteria.subjectMode.ticket}`;
    if (subject !== expected) {
      return makeFail(
        gate,
        `subject mismatch for ${criteria.reportPath}: expected ${expected} got ${subject}`,
      );
    }
  } else if (criteria.subjectMode.kind === "ticket-contains") {
    const numbers = ticketNumbersInSubject(subject);
    const expected = `ticket #${criteria.subjectMode.ticket}`;
    if (
      numbers.length !== 1 ||
      numbers[0] !== criteria.subjectMode.ticket
    ) {
      return makeFail(
        gate,
        `subject mismatch for ${criteria.reportPath}: expected ${expected} got ${subject}`,
      );
    }
  }
  return null;
};

const findCheck = (
  report: Report,
  id: string,
): null | { readonly evidence: string } => {
  const check = report.checks.find((item) => item.id === id);
  if (check === undefined) return null;
  return { evidence: check.evidence ?? "" };
};

const isActiveOrShipped = (status: string): boolean =>
  status === "active" || status === "shipped";

const evaluateArtifactGate = <R = never>(
  gate: "plan" | "spec",
  input: GateInput<R>,
): Effect.Effect<
  EvaluatedGate,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const { record, root, run } = input;
    if (record === null) return makeMissing(gate, "no record");
    if (gate === "spec") {
      const planGate = yield* evaluateGateInternal("plan", input);
      if (planGate.status !== "pass" && planGate.status !== "waived") {
        return makeFail("spec", "previous gate plan is not complete");
      }
    }
    const approval = record.approvals[gate];
    if (approval === undefined) {
      return makeFail(gate, `missing ${gate} approval`);
    }
    const waiver = record.waivers.find((item) => item.gate === gate);
    if (waiver !== undefined) {
      if (gate === "spec") {
        const specGate = record.gates.spec;
        if (
          specGate === undefined ||
          specGate.artifactPath.length === 0 ||
          specGate.artifactSha256.length === 0
        ) {
          return makeFail("spec", "missing spec artifact");
        }
      }
      return makeWaived(gate, waiver);
    }
    const evidence = record.gates[gate];
    if (evidence === undefined) return makeMissing(gate, "missing gate evidence");
    const artifactPath = evidence.artifactPath;
    const artifactValidation = yield* validateRepoRelativePath({
      kind: gate,
      relative: artifactPath,
      root,
    });
    if (!artifactValidation.ok) {
      if (artifactValidation.message === "path is missing") {
        return makeMissing(
          gate,
          `missing artifact ${artifactPath}`,
          artifactValidation.remediation,
        );
      }
      return makeFail(gate, artifactValidation.message, artifactValidation.remediation);
    }
    const evidenceCtx: EvidenceContext<R> = { root, run };
    const artifactGitState = yield* evidenceGitState(
      evidenceCtx,
      artifactPath,
      true,
    );
    if (!artifactGitState.ok) {
      return makeFail(gate, artifactGitState.message, artifactGitState.remediation);
    }
    const artifactRaw = yield* readText(root, artifactPath);
    if (!artifactRaw.ok) {
      return makeFail(gate, artifactRaw.message, artifactRaw.remediation);
    }
    const status = artifactStatus(artifactRaw.value);
    if (!isActiveOrShipped(status)) {
      return makeFail(
        gate,
        `invalid artifact status for ${artifactPath}: ${status}`,
      );
    }
    if (artifactSha256(artifactRaw.value) !== evidence.artifactSha256) {
      return makeFail(
        gate,
        `artifact hash mismatch for ${artifactPath}`,
        artifactHashRemediation,
      );
    }
    const stem = artifactStem(artifactPath);
    const expectedReportPath = `docs/reports/${gate === "plan" ? "write-plan" : "write-spec"}-${stem}.report.json`;
    if (evidence.reportPath === undefined) {
      return makeMissing(gate, "missing gate evidence");
    }
    const reportPath = evidence.reportPath;
    const loadedReport = yield* loadReport({
      gate,
      missingKind: "report",
      path: reportPath,
      recordedSha: evidence.reportSha256,
      requireTracked: true,
      root,
      run,
    });
    if (!loadedReport.ok) return loadedReport.result;
    const reportFailure = validateReportCriteria(gate, loadedReport.report, {
      auditsMetric: `${gate}.audits_missing`,
      confidenceMetric: `${gate}.confidence`,
      expectedSkill: gate === "plan" ? "write-plan" : "write-spec",
      pathOk: (candidate) => candidate === expectedReportPath,
      reportPath,
      subjectMode: { artifactPath, kind: "artifact" },
    });
    if (reportFailure !== null) return reportFailure;
    if (evidence.challengePath === undefined) {
      return makeMissing(gate, "missing gate evidence");
    }
    const challengePath = evidence.challengePath;
    const prefix = `challenge-artifact-${gate}-${stem}-`;
    const challengePattern = new RegExp(
      `^docs/reports/${escapeRegExp(prefix)}round-(\\d+)\\.report\\.json$`,
    );
    const challengeMatch = challengePattern.exec(challengePath);
    if (challengeMatch === null) {
      return makeFail(gate, `report path mismatch: ${challengePath}`);
    }
    const recordedRound = Number.parseInt(challengeMatch[1] ?? "", 10);
    const rounds = yield* findReportRounds({ prefix, root });
    const highest = highestRound(rounds);
    if (!Number.isFinite(recordedRound) || recordedRound !== highest) {
      return makeFail(
        gate,
        `latest round mismatch for ${stem}: recorded ${recordedRound} highest ${highest}`,
      );
    }
    const loadedChallenge = yield* loadReport({
      gate,
      missingKind: "challenge",
      path: challengePath,
      recordedSha: evidence.challengeSha256,
      requireTracked: true,
      root,
      run,
    });
    if (!loadedChallenge.ok) return loadedChallenge.result;
    const challengeFailure = validateReportCriteria(
      gate,
      loadedChallenge.report,
      {
        auditsMetric: "challenge.audits_missing",
        confidenceMetric: "challenge.confidence",
        expectedSkill: "challenge-artifact",
        pathOk: (candidate) => candidate === challengePath,
        reportPath: challengePath,
        subjectMode: { artifactPath, kind: "artifact" },
      },
    );
    if (challengeFailure !== null) return challengeFailure;
    return makePass(gate);
  });

const evaluateHeadRelation = <R = never>(
  input: GateInput<R>,
  label: string,
  earlier: string,
  later: string,
): Effect.Effect<EvaluatedGate | null, never, R> =>
  Effect.gen(function* () {
    if (earlier === later) return null;
    const ctx: EvidenceContext<R> = { root: input.root, run: input.run };
    const delta = yield* evidenceOnlyDelta(ctx, earlier, later);
    if (delta.ok) return null;
    if (delta.message.startsWith("commit ")) {
      return makeFail(
        input.gate,
        `head mismatch: ${label} expected ${earlier} got ${later}`,
      );
    }
    return makeFail(input.gate, delta.message, delta.remediation);
  });

interface GateInput<R = never> {
  readonly completing?: boolean;
  readonly expectedHead?: string;
  readonly gate: SdlcGate;
  readonly issue: TrackerIssue;
  readonly mode: "check" | "pr" | "status";
  readonly record: null | SdlcRecord;
  readonly root: string;
  readonly run: CommandRunner<R>;
}

const skipPreMergeHeadChecks = <R = never>(input: GateInput<R>): boolean =>
  input.mode !== "pr" && input.record?.stage === "follow-up";

const evaluateGateInternal = <R = never>(
  gate: SdlcGate,
  input: GateInput<R>,
): Effect.Effect<
  EvaluatedGate,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const { issue, record, root, run } = input;
    if (record === null) return makeMissing(gate, "no record");
    if (!gatesThroughStage[record.stage].includes(gate)) {
      return makeMissing(gate, "not reached");
    }
    if (gate === "plan" || gate === "spec") {
      return yield* evaluateArtifactGate(gate, input);
    }
    if (gate === "implement") {
      const implemented = record.heads.implemented;
      if (implemented === undefined) {
        return makeFail("implement", "missing implemented head");
      }
      const waiver = record.waivers.find((item) => item.gate === "implement");
      if (waiver !== undefined) return makeWaived("implement", waiver);
      const specGate = record.gates.spec;
      if (
        specGate === undefined ||
        specGate.artifactPath.length === 0 ||
        specGate.artifactSha256.length === 0
      ) {
        return makeFail("implement", "missing spec artifact");
      }
      const evidence = record.gates.implement;
      if (evidence === undefined) {
        return makeMissing("implement", "missing gate evidence");
      }
      const reportPath = evidence.reportPath;
      const loaded = yield* loadReport({
        gate: "implement",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: true,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria(
        "implement",
        loaded.report,
        {
          auditsMetric: "implement.audits_missing",
          confidenceMetric: "implement.confidence",
          expectedSkill: "implement-ticket",
          pathOk: (candidate) =>
            /^docs\/reports\/implement-ticket-[a-z0-9][a-z0-9-]*\.report\.json$/.test(
              candidate,
            ),
          reportPath,
          subjectMode: { kind: "ticket-contains", ticket: record.ticket },
        },
      );
      if (reportFailure !== null) return reportFailure;
      const headMatch = findCheck(loaded.report, "head-match");
      if (headMatch === null) {
        return makeFail("implement", "missing check head-match");
      }
      if (!headMatch.evidence.includes(implemented)) {
        return makeFail(
          "implement",
          `head-match evidence does not contain ${implemented}`,
        );
      }
      const specPrereq = findCheck(loaded.report, "spec-prerequisites");
      if (specPrereq === null) {
        return makeFail("implement", "missing check spec-prerequisites");
      }
      const specPath = specGate.artifactPath;
      const specSha = specGate.artifactSha256;
      if (
        !specPrereq.evidence.includes(specPath) ||
        !specPrereq.evidence.includes(specSha)
      ) {
        return makeFail(
          "implement",
          `spec-prerequisites evidence does not contain ${specPath} ${specSha}`,
        );
      }
      return makePass("implement");
    }
    if (gate === "review") {
      const reviewed = record.heads.reviewed;
      if (reviewed === undefined) {
        return makeFail("review", "missing reviewed head");
      }
      const implemented = record.heads.implemented;
      if (implemented === undefined) {
        return makeFail("review", "missing implemented head");
      }
      if (!skipPreMergeHeadChecks(input)) {
        const relation = yield* evaluateHeadRelation(
          input,
          "reviewed",
          implemented,
          reviewed,
        );
        if (relation !== null) return relation;
      }
      const waiver = record.waivers.find((item) => item.gate === "review");
      if (waiver !== undefined) return makeWaived("review", waiver);
      const evidence = record.gates.review;
      if (evidence === undefined) {
        return makeMissing("review", "missing gate evidence");
      }
      const reportPath = evidence.reportPath;
      const reviewPattern =
        /^docs\/reports\/review-change-([a-z0-9][a-z0-9-]*)-round-(\d+)\.report\.json$/;
      const pathMatch = reviewPattern.exec(reportPath);
      if (pathMatch === null) {
        return makeFail("review", `report path mismatch: ${reportPath}`);
      }
      const slug = pathMatch[1] ?? "";
      const recordedRound = Number.parseInt(pathMatch[2] ?? "", 10);
      const rounds = yield* findReportRounds({
        prefix: `review-change-${slug}-`,
        root,
      });
      const highest = highestRound(rounds);
      if (!Number.isFinite(recordedRound) || recordedRound !== highest) {
        return makeFail(
          "review",
          `latest round mismatch for ${slug}: recorded ${recordedRound} highest ${highest}`,
        );
      }
      const loaded = yield* loadReport({
        gate: "review",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: true,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria("review", loaded.report, {
        auditsMetric: "review.audits_missing",
        confidenceMetric: "review.confidence",
        expectedSkill: "review-change",
        pathOk: (candidate) => reviewPattern.test(candidate),
        reportPath,
        subjectMode: { kind: "any" },
      });
      if (reportFailure !== null) return reportFailure;
      const headMatch = findCheck(loaded.report, "head-match");
      if (headMatch === null) {
        return makeFail("review", "missing check head-match");
      }
      if (!headMatch.evidence.includes(reviewed)) {
        return makeFail(
          "review",
          `head-match evidence does not contain ${reviewed}`,
        );
      }
      return makePass("review");
    }
    if (gate === "validate") {
      const validated = record.heads.validated;
      if (validated === undefined) {
        return makeFail("validate", "missing validated head");
      }
      const reviewed = record.heads.reviewed;
      if (reviewed === undefined) {
        return makeFail("validate", "missing reviewed head");
      }
      if (!skipPreMergeHeadChecks(input)) {
        const relation = yield* evaluateHeadRelation(
          input,
          "validated",
          reviewed,
          validated,
        );
        if (relation !== null) return relation;
      }
      const waiver = record.waivers.find((item) => item.gate === "validate");
      if (waiver !== undefined) return makeWaived("validate", waiver);
      const evidence = record.gates.validate;
      if (evidence === undefined) {
        return makeMissing("validate", "missing gate evidence");
      }
      const reportPath = evidence.reportPath;
      const loaded = yield* loadReport({
        gate: "validate",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: true,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria(
        "validate",
        loaded.report,
        {
          auditsMetric: "verify.audits_missing",
          confidenceMetric: "verify.confidence",
          expectedSkill: "verify-change",
          pathOk: (candidate) =>
            /^docs\/reports\/verify-change-[a-z0-9][a-z0-9-]*\.report\.json$/.test(
              candidate,
            ),
          reportPath,
          subjectMode: { kind: "ticket", ticket: record.ticket },
        },
      );
      if (reportFailure !== null) return reportFailure;
      const manualQa = findCheck(loaded.report, "manual-qa");
      if (manualQa === null) {
        return makeFail("validate", "missing check manual-qa");
      }
      const headMatch = findCheck(loaded.report, "head-match");
      if (headMatch === null) {
        return makeFail("validate", "missing check head-match");
      }
      if (!headMatch.evidence.includes(validated)) {
        return makeFail(
          "validate",
          `head-match evidence does not contain ${validated}`,
        );
      }
      return makePass("validate");
    }
    if (gate === "release-readiness") {
      const validateGate = yield* evaluateGateInternal("validate", input);
      if (validateGate.status !== "pass" && validateGate.status !== "waived") {
        return makeFail(
          "release-readiness",
          "previous gate validate is not complete",
        );
      }
      const approval = record.approvals.release;
      if (approval === undefined) {
        return makeFail("release-readiness", "missing release approval");
      }
      const due = record.followUpDueAt;
      if (due === undefined) {
        return makeFail("release-readiness", "invalid follow-up due");
      }
      const parsedDue = parseDateIso(due);
      if (!parsedDue.ok) {
        return makeFail("release-readiness", "invalid follow-up due");
      }
      if (Date.parse(due) <= Date.parse(approval.approvedAt)) {
        return makeFail("release-readiness", "invalid follow-up due");
      }
      const waiver = record.waivers.find(
        (item) => item.gate === "release-readiness",
      );
      if (waiver !== undefined) return makeWaived("release-readiness", waiver);
      const evidence = record.gates.releaseReadiness;
      if (evidence === undefined) {
        return makeMissing("release-readiness", "missing gate evidence");
      }
      const reportPath = evidence.reportPath;
      const readinessPattern =
        /^docs\/reports\/challenge-artifact-release-ticket-(\d+)-round-(\d+)\.report\.json$/;
      const pathMatch = readinessPattern.exec(reportPath);
      if (pathMatch?.[1] !== String(record.ticket)) {
        return makeFail(
          "release-readiness",
          `report path mismatch: ${reportPath}`,
        );
      }
      const recordedRound = Number.parseInt(pathMatch[2] ?? "", 10);
      const key = `ticket-${record.ticket}`;
      const rounds = yield* findReportRounds({
        prefix: `challenge-artifact-release-${key}-`,
        root,
      });
      const highest = highestRound(rounds);
      if (!Number.isFinite(recordedRound) || recordedRound !== highest) {
        return makeFail(
          "release-readiness",
          `latest round mismatch for ${key}: recorded ${recordedRound} highest ${highest}`,
        );
      }
      const loaded = yield* loadReport({
        gate: "release-readiness",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: true,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria(
        "release-readiness",
        loaded.report,
        {
          auditsMetric: "challenge.audits_missing",
          confidenceMetric: "challenge.confidence",
          expectedSkill: "challenge-artifact",
          pathOk: (candidate) =>
            readinessPattern.exec(candidate)?.[1] === String(record.ticket),
          reportPath,
          subjectMode: {
            expected: `Release readiness for ticket #${record.ticket}`,
            kind: "exact",
          },
        },
      );
      if (reportFailure !== null) return reportFailure;
      return makePass("release-readiness");
    }
    if (gate === "release-completion") {
      const readiness = yield* evaluateGateInternal("release-readiness", input);
      if (readiness.status !== "pass" && readiness.status !== "waived") {
        return makeFail(
          "release-completion",
          "previous gate release-readiness is not complete",
        );
      }
      const approval = record.approvals.release;
      if (approval === undefined) {
        return makeFail("release-completion", "missing release approval");
      }
      const evidence = record.gates.releaseCompletion;
      if (evidence === undefined) {
        return makeMissing("release-completion", "missing gate evidence");
      }
      if (
        !fullShaPattern.test(evidence.releaseCommit) ||
        evidence.releaseCommit.length !== 40
      ) {
        return makeFail("release-completion", "invalid release commit");
      }
      if (evidence.preMergeVerifiedAt === undefined) {
        return makeFail(
          "release-completion",
          "missing pre-merge verification timestamp",
        );
      }
      if (record.heads.cleanup === undefined) {
        return makeMissing("release-completion", "missing cleanup head");
      }
      const reportPath = evidence.reportPath;
      const loaded = yield* loadReport({
        gate: "release-completion",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: false,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria(
        "release-completion",
        loaded.report,
        {
          auditsMetric: "release.audits_missing",
          confidenceMetric: "release.confidence",
          expectedSkill: "release-change",
          pathOk: (candidate) =>
            /^docs\/reports\/release-change-[a-z0-9][a-z0-9-]*\.report\.json$/.test(
              candidate,
            ),
          reportPath,
          subjectMode: { kind: "ticket", ticket: record.ticket },
        },
      );
      if (reportFailure !== null) return reportFailure;
      const releaseCheck = findCheck(loaded.report, "release-result");
      if (releaseCheck === null) {
        return makeFail("release-completion", "missing check release-result");
      }
      return makePass("release-completion");
    }
    if (gate === "follow-up") {
      if (!input.completing && record.completedAt === undefined) {
        return makeFail("follow-up", "completion not recorded");
      }
      if (issue.state !== "closed") {
        return makeFail("follow-up", "issue is not closed");
      }
      const releaseCompletion = record.gates.releaseCompletion;
      const preMerge = releaseCompletion?.preMergeVerifiedAt;
      if (preMerge === undefined) {
        return makeFail(
          "follow-up",
          "missing pre-merge verification timestamp",
        );
      }
      if (record.heads.cleanup === undefined) {
        return makeMissing("follow-up", "missing cleanup head");
      }
      const releaseCommit = releaseCompletion?.releaseCommit;
      if (
        releaseCommit === undefined ||
        !fullShaPattern.test(releaseCommit) ||
        releaseCommit.length !== 40
      ) {
        return makeFail("follow-up", "invalid release commit");
      }
      if (input.mode !== "pr") {
        let head = input.expectedHead;
        if (head === undefined) {
          const ctx: EvidenceContext<R> = { root, run };
          const headResult = yield* gitRevParseHead(ctx);
          if (!headResult.ok) {
            return makeFail(
              "follow-up",
              headResult.message,
              headResult.remediation,
            );
          }
          head = headResult.value;
        }
        const ctx: EvidenceContext<R> = { root, run };
        const ancestry = yield* gitIsAncestor(ctx, releaseCommit, head);
        if (!ancestry.ok) {
          return makeFail(
            "follow-up",
            ancestry.message,
            ancestry.remediation,
          );
        }
        if (!ancestry.value.ancestor) {
          return makeFail(
            "follow-up",
            `release commit not ancestor of ${head}`,
          );
        }
      }
      const evidence = record.gates.followUp;
      if (evidence === undefined) {
        return makeMissing("follow-up", "missing gate evidence");
      }
      const reportPath = evidence.reportPath;
      const loaded = yield* loadReport({
        gate: "follow-up",
        missingKind: "report",
        path: reportPath,
        recordedSha: evidence.reportSha256,
        requireTracked: false,
        root,
        run,
      });
      if (!loaded.ok) return loaded.result;
      const reportFailure = validateReportCriteria(
        "follow-up",
        loaded.report,
        {
          auditsMetric: "followup.audits_missing",
          confidenceMetric: "followup.confidence",
          expectedSkill: "production-follow-up",
          pathOk: (candidate) =>
            /^docs\/reports\/production-follow-up-[a-z0-9][a-z0-9-]*\.report\.json$/.test(
              candidate,
            ),
          reportPath,
          subjectMode: { kind: "ticket", ticket: record.ticket },
        },
      );
      if (reportFailure !== null) return reportFailure;
      const closedCheck = findCheck(loaded.report, "ticket-closed");
      if (closedCheck === null) {
        return makeFail("follow-up", "missing check ticket-closed");
      }
      return makePass("follow-up");
    }
    return makeMissing(gate, "no record");
  });

export const validateFollowupReportEvidence = <R = never>(input: {
  readonly record: SdlcRecord;
  readonly root: string;
  readonly run: CommandRunner<R>;
}): Effect.Effect<
  EvaluatedGate,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const gate = "follow-up" as const;
    const evidence = input.record.gates.followUp;
    if (evidence === undefined) {
      return makeMissing(gate, "missing gate evidence");
    }
    const loaded = yield* loadReport({
      gate,
      missingKind: "report",
      path: evidence.reportPath,
      recordedSha: evidence.reportSha256,
      requireTracked: false,
      root: input.root,
      run: input.run,
    });
    if (!loaded.ok) return loaded.result;
    const reportFailure = validateReportCriteria(gate, loaded.report, {
      auditsMetric: "followup.audits_missing",
      confidenceMetric: "followup.confidence",
      expectedSkill: "production-follow-up",
      pathOk: (candidate) =>
        /^docs\/reports\/production-follow-up-[a-z0-9][a-z0-9-]*\.report\.json$/.test(
          candidate,
        ),
      reportPath: evidence.reportPath,
      subjectMode: { kind: "ticket", ticket: input.record.ticket },
    });
    if (reportFailure !== null) return reportFailure;
    const closedCheck = findCheck(loaded.report, "ticket-closed");
    if (closedCheck === null) {
      return makeFail(gate, "missing check ticket-closed");
    }
    return makePass(gate);
  });

export const evaluateGate = <R = never>(input: {
  readonly completing?: boolean;
  readonly expectedHead?: string;
  readonly gate: SdlcGate;
  readonly issue: TrackerIssue;
  readonly mode: "check" | "pr" | "status";
  readonly record: null | SdlcRecord;
  readonly root: string;
  readonly run: CommandRunner<R>;
}): Effect.Effect<
  EvaluatedGate,
  never,
  FileSystem.FileSystem | Path.Path | R
> => evaluateGateInternal(input.gate, input);

export interface EvaluateGatesResult {
  readonly gates: readonly EvaluatedGate[];
  readonly ok: boolean;
}

export const evaluateGates = <R = never>(input: {
  readonly completing?: boolean;
  readonly expectedHead?: string;
  readonly issue: TrackerIssue;
  readonly mode: "check" | "pr" | "status";
  readonly record: null | SdlcRecord;
  readonly root: string;
  readonly run: CommandRunner<R>;
}): Effect.Effect<
  EvaluateGatesResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const gates: EvaluatedGate[] = [];
    for (const gate of sdlcGates) {
      const result = yield* evaluateGateInternal(gate, {
        ...input,
        gate,
      });
      gates.push(result);
    }
    const record = input.record;
    if (record === null || record.blocked !== undefined) {
      return { gates, ok: false };
    }
    if (input.mode === "pr") {
      const eligible = record.stage === "release" || record.stage === "follow-up";
      const gatesOk = prGates.every((gate) => {
        const result = gates.find((item) => item.gate === gate);
        return result?.status === "pass" || result?.status === "waived";
      });
      return { gates, ok: eligible && gatesOk };
    }
    const through = gatesThroughStage[record.stage];
    const ok = through.every((gate) => {
      const result = gates.find((item) => item.gate === gate);
      return result?.status === "pass" || result?.status === "waived";
    });
    return { gates, ok };
  });

const gateStatusJson = (gates: readonly EvaluatedGate[]): SdlcGateStatusJson[] =>
  gates.map((gate) => ({
    detail: gate.detail,
    gate: gate.gate,
    status: gate.status,
  }));

export interface BuildStatusInput {
  readonly extraWarnings?: readonly SdlcWarning[];
  readonly gates: readonly EvaluatedGate[];
  readonly issue: TrackerIssue;
  readonly now: string;
  readonly record: null | SdlcRecord;
  readonly stageLabels: readonly string[];
}

export const buildStatus = (input: BuildStatusInput): SdlcStatusJson => {
  const { extraWarnings, gates, issue, now, record, stageLabels } = input;
  const gateStatuses = gateStatusJson(gates);
  const next = deriveNextSkill({
    gateStatuses,
    issue,
    record,
    stageLabels,
  });
  const followUp: SdlcFollowUp = computeFollowUpState({
    ...(record?.completedAt !== undefined
      ? { completedAt: record.completedAt }
      : {}),
    ...(record?.followUpDueAt !== undefined
      ? { dueAt: record.followUpDueAt }
      : {}),
    now,
  });
  const title =
    record?.title ?? (issue.title.length > 0 ? issue.title : null);
  const blocked: null | SdlcBlocked =
    record?.blocked !== undefined
      ? { at: record.blocked.at, reason: record.blocked.reason }
      : null;
  const planGate = record?.gates.plan;
  const specGate = record?.gates.spec;
  const artifactRef = (
    gate: SdlcArtifactGate | undefined,
  ): null | { path: string; sha256: string } =>
    gate === undefined
      ? null
      : { path: gate.artifactPath, sha256: gate.artifactSha256 };
  return {
    approvals: {
      plan: record?.approvals.plan ?? null,
      release: record?.approvals.release ?? null,
      spec: record?.approvals.spec ?? null,
    },
    artifacts: {
      plan: artifactRef(planGate),
      spec: artifactRef(specGate),
    },
    blocked,
    followUp,
    gates: gateStatuses,
    hasRecord: record !== null,
    heads: {
      cleanup: record?.heads.cleanup ?? null,
      implemented: record?.heads.implemented ?? null,
      reviewed: record?.heads.reviewed ?? null,
      validated: record?.heads.validated ?? null,
    },
    issueState: issue.state,
    nextReason: next.nextReason,
    nextSkill: next.nextSkill,
    schemaVersion: 1,
    stage: record?.stage ?? null,
    ticket: issue.number,
    title,
    waivers: record?.waivers ?? [],
    warnings: [...(extraWarnings ?? [])],
    worktree:
      record === null
        ? null
        : {
            branch: record.worktree.branch,
            cleanup: record.worktree.cleanup,
            path: record.worktree.path,
            status: record.worktree.status,
          },
  };
};

export interface LabelMirrorFailure {
  readonly message: string;
  readonly remediation: string;
}

export const labelMirrorFailures = (input: {
  readonly blockedLabel: string;
  readonly issueLabels: readonly string[];
  readonly record: SdlcRecord;
  readonly stageLabels: readonly string[];
}): LabelMirrorFailure[] => {
  const { blockedLabel, issueLabels, record, stageLabels } = input;
  const failures: LabelMirrorFailure[] = [];
  const remediation =
    "run pnpm dev sdlc record to rewrite labels from the state block";
  const desired =
    stageLabels[sdlcStageIndex(record.stage)] ??
    stageLabels.find(() => true) ??
    "";
  if (desired.length > 0 && !issueLabels.includes(desired)) {
    failures.push({
      message: `missing stage label ${desired}`,
      remediation,
    });
  }
  const unexpected = stageLabels
    .filter((label) => label !== desired && issueLabels.includes(label))
    .sort((left, right) => left.localeCompare(right));
  for (const label of unexpected) {
    failures.push({
      message: `unexpected stage label ${label}`,
      remediation,
    });
  }
  if (record.blocked !== undefined) {
    if (!issueLabels.includes(blockedLabel)) {
      failures.push({
        message: `missing blocked label ${blockedLabel}`,
        remediation,
      });
    }
  } else if (issueLabels.includes(blockedLabel)) {
    failures.push({
      message: `unexpected blocked label ${blockedLabel}`,
      remediation,
    });
  }
  return failures;
};

export const legacyWarning = (input: {
  readonly issue: TrackerIssue;
  readonly record: null | SdlcRecord;
  readonly stageLabels: readonly string[];
}): null | SdlcWarning => {
  const { issue, record, stageLabels } = input;
  if (record !== null || issue.state !== "open") return null;
  const label = issue.labels.find((candidate) => {
    const lower = candidate.toLowerCase();
    return stageLabels.some((stageLabel) => stageLabel.toLowerCase() === lower);
  });
  if (label === undefined) return null;
  return {
    kind: "legacy-ticket",
    message: `open ticket carries stage label ${label} without a stage record`,
    ticket: issue.number,
  };
};

export interface BuildCheckResultInput {
  readonly gates: readonly EvaluatedGate[];
  readonly headFailures?: readonly LabelMirrorFailure[];
  readonly issue: TrackerIssue;
  readonly labelFailures?: readonly LabelMirrorFailure[];
  readonly mode: "check" | "pr";
  readonly now: string;
  readonly pr?: SdlcCheckPr;
  readonly record: null | SdlcRecord;
  readonly recordFailures?: readonly LabelMirrorFailure[];
  readonly stageLabels: readonly string[];
  readonly ticketRefFailures?: readonly LabelMirrorFailure[];
  readonly warnings?: readonly SdlcWarning[];
}

export const buildCheckResult = (
  input: BuildCheckResultInput,
): SdlcCheckJson => {
  const {
    gates,
    headFailures,
    issue,
    labelFailures,
    mode,
    now,
    pr,
    record,
    recordFailures,
    stageLabels,
    ticketRefFailures,
    warnings,
  } = input;
  const failures: SdlcCheckFailure[] = [];
  for (const failure of recordFailures ?? []) {
    failures.push({
      gate: "record",
      message: failure.message,
      remediation: failure.remediation,
    });
  }
  if (record === null && (recordFailures ?? []).length === 0) {
    failures.push({
      gate: "record",
      message: "missing stage record",
      remediation: "create the stage record at plan or repair the state block",
    });
  }
  if (record?.blocked !== undefined) {
    failures.push({
      gate: "record",
      message: `record is blocked: ${record.blocked.reason}`,
      remediation: `clear blocked after the human resolves ${record.blocked.reason}`,
    });
  }
  for (const failure of labelFailures ?? []) {
    failures.push({
      gate: "labels",
      message: failure.message,
      remediation: failure.remediation,
    });
  }
  const blockingGates: readonly SdlcGate[] =
    mode === "pr"
      ? prGates
      : record === null
        ? []
        : gatesThroughStage[record.stage];
  const suppressGateFailures =
    mode === "pr" &&
    (record === null ||
      record.blocked !== undefined ||
      (recordFailures ?? []).length > 0);
  for (const gate of sdlcGates) {
    if (suppressGateFailures || !blockingGates.includes(gate)) continue;
    const evaluated = gates.find((item) => item.gate === gate);
    if (
      evaluated === undefined ||
      evaluated.status === "pass" ||
      evaluated.status === "waived"
    ) {
      continue;
    }
    failures.push({
      gate,
      message: evaluated.detail,
      remediation: evaluated.remediation ?? genericGateRemediation(gate),
    });
  }
  for (const failure of headFailures ?? []) {
    failures.push({
      gate: "head",
      message: failure.message,
      remediation: failure.remediation,
    });
  }
  for (const failure of ticketRefFailures ?? []) {
    failures.push({
      gate: "ticket-ref",
      message: failure.message,
      remediation: failure.remediation,
    });
  }
  const status = buildStatus({
    gates,
    issue,
    now,
    record,
    stageLabels,
    ...(warnings !== undefined ? { extraWarnings: warnings } : {}),
  });
  const ok =
    failures.length === 0 &&
    record !== null &&
    record.blocked === undefined;
  return {
    ...status,
    failures,
    ok,
    ...(pr !== undefined ? { pr } : {}),
  };
};

export const genericGateRemediationFor = genericGateRemediation;
export const deltaRemediationText = deltaRemediation;
export const gitHistoryRemediationText = gitHistoryRemediation;
export const sdlcStageOrder = sdlcStages;
export type StageString = SdlcStage;
