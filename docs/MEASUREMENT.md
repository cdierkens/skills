# Measurement and Confidence

How skills report evidence, uncertainty, and human-review triggers. The types live in `src/core/contracts/`.

## Runtime handoff reports

A skill that hands work to another skill or to a human emits two outputs:

1. The human-facing artifact, such as a spec or review.
2. A structured JSON report that follows `ReportSchema`.

Skills that only answer in chat may skip the report. Skill instructions name where the report is written. The default is a sibling file named `<artifact>.report.json`.

### Report fields

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Starts at `1`. Bump when the envelope shape changes. |
| `skill`, `skillVersion` | Skill ID and the git SHA or content hash of the skill that ran. |
| `subject` | Path or identifier of the artifact being judged. |
| `outcome` | `pass`, `fail`, `partial`, or `blocked`. |
| `recommendation` | `proceed`, `revise`, or `escalate`. |
| `checks` | Named checks with `pass`, `fail`, or `not_run`, plus evidence such as a command, path, or exit code. |
| `findings` | Issues with an ID, severity (`low`, `medium`, `high`, `critical`), summary, evidence, and optional location. |
| `assumptions` | Unverified premises with impact and optional validation step. |
| `openQuestions` | Questions that block confidence or need a human answer. |
| `uncertainty` | Level (`low`, `medium`, `high`), basis, calibration state, and optional probability. |
| `humanReview` | Whether a human must look, with reasons. |
| `metrics` | Numeric, skill-specific measurements. Use namespaced names such as `review.files_covered`. |

### Evidence before confidence

Record objective signals first: commands run, checks passed, files covered, findings with locations. Uncertainty describes what the evidence does not settle.

Fresh-check skills also record a confidence score from 0 to 100 with the evidence tested, risks, missing audits, and what would raise it. The threshold defaults to 80 and allows automatic progression only on a passing check with no missing required audit. Low confidence or missing audits escalate to a human to decide what audits, pattern matching, or evidence would raise confidence. Numeric confidence stays uncalibrated until outcome data exists; thresholds adjust as calibration improves.

A model's self-assessed confidence is not a calibrated probability. Every report starts with `calibration: "uncalibrated"`. A numeric `probability` is only allowed once outcome data exists for that skill version, model, and harness, and the calibration method is documented. Until then use the three-level label plus the basis and the numeric confidence metric.

### Human in the loop

`humanReview.required` starts from policy rules:

- A failed check that the next stage depends on.
- A high or critical finding.
- Missing evidence for a claim the skill is supposed to verify.
- High uncertainty, or an open question that changes the plan.

Thresholds become data-driven after enough reports are paired with human verdicts and downstream outcomes. Calibration is versioned by skill version, model, and harness. Re-check it when any of them changes.

### Example

```json
{
  "schemaVersion": 1,
  "skill": "review-change",
  "skillVersion": "git:abc123",
  "subject": "feature/login",
  "outcome": "partial",
  "recommendation": "revise",
  "checks": [
    {
      "id": "tests",
      "status": "fail",
      "evidence": "pnpm test exited 1; 2 failing in auth.test.ts"
    }
  ],
  "findings": [
    {
      "id": "F1",
      "severity": "high",
      "summary": "Session cookie is set without Secure",
      "evidence": "src/auth/session.ts:42",
      "location": "src/auth/session.ts"
    }
  ],
  "assumptions": [],
  "openQuestions": [],
  "uncertainty": {
    "level": "low",
    "basis": "Failure reproduced locally and source location is direct.",
    "calibration": "uncalibrated"
  },
  "humanReview": {
    "required": true,
    "reasons": ["high-severity finding", "failing check"]
  },
  "metrics": {
    "review.files_covered": 4,
    "review.findings_total": 1
  }
}
```

## Using reports

- The next skill reads both the artifact and its report. It treats failed checks, open questions, and required human review as gates.
- Collection tooling aggregates `metrics`, outcomes, and human verdicts across reports.
- Human verdicts and downstream outcomes become calibration data. They answer whether a "medium uncertainty" report actually needed revision, or how often "high" was wrong.
- Report examples used in skill docs should validate against `ReportSchema` in tests.

## Related docs

- [EVALS.md](EVALS.md) for offline scenarios and paired experiments.
- [SDLC.md](SDLC.md) for the eight-stage map, human stops, and confidence checks.
- [RISKS.md](RISKS.md), risks R7 through R10.
- [ADR 0006](adr/0006-stats-ready-measurement-core.md).
