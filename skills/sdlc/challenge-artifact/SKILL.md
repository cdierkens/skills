---
name: challenge-artifact
description: Run an independent adversarial check on a discovery, brief, specification, plan, ticket drafts, or knowledge update before a gate. Use when an artifact exists and needs a fresh-context challenge. Not for reviewing code diffs, fixing the artifact, or authorizing writes.
---

# Challenge an artifact

Run an independent adversarial check on one lifecycle artifact before its gate. Try to break it with evidence from the artifact, its sources, and the repository. Return findings only; never edit the artifact, create issues, or authorize a gate.

## Route check

Run on Full-route artifacts before their gates. The Quick route produces no discovery, brief, spec, plan, or ticket artifacts and does not run this skill; code changes are still challenged by `review-change` after verification.

Run this check in a fresh context that did not produce or revise the artifact. If the current context did produce or edit it, do not self-check: hand the artifact, its source inputs, and repo access to a new session or agent. Treat any producer summary or defense as a claim to verify, never as evidence.

## 1. Select the checklist

Identify the artifact type and read the matching checklist:

| Artifact type | Checklist |
| --- | --- |
| Discovery | [Discovery checklist](references/discovery.md) |
| Brief | [Brief checklist](references/brief.md) |
| Spec | [Spec checklist](references/spec.md) |
| Plan | [Plan checklist](references/plan.md) |
| Ticket drafts | [Tickets checklist](references/tickets.md) |
| Knowledge update | [Knowledge checklist](references/knowledge.md) |

Use the matching lowercase token as `<artifact-type>` in report paths: `discovery`, `brief`, `spec`, `plan`, `tickets`, or `knowledge`.

Infer the type from the artifact path (`docs/discoveries/`, `docs/briefs/`, `docs/specs/`, `docs/plans/`, `docs/knowledge/`) or an explicit type from the caller. Ticket drafts are supplied text or a draft set; require the caller to name the type `tickets` when it is not clear from the path. If the type is missing or cannot be determined, attended runs ask for it; unattended runs return a blocked report. Code diffs and pull requests belong to `review-change`, not this skill; the `knowledge` type challenges a knowledge update record, not code changes.

Read the artifact in full, its source inputs (goal, spec, brief, plan, tracker config when used, and shipped change evidence for knowledge updates), and the repo files it cites. Do not ask the producer what they meant; verify claims against the sources. If the artifact or a required source is missing or unreadable, stop with a blocked result naming what is missing. If an auxiliary source is unavailable, record the affected check as `not_run` and say what you could not verify.

## 2. Run the checklist

Use every check id from the checklist and evaluate it in order. For each check, look for a concrete failure that changes a decision, scope, evidence, ordering, or gate outcome.

- A check is `pass` only when it is evaluated against evidence and no supported finding remains.
- A check is `fail` when a supported finding exists, citing the artifact location and the source that contradicts it or leaves it unsupported.
- A check is `not_run` when the needed source is unavailable. Say what is missing and what it would take to run it.

For each candidate finding, record the artifact location, the concrete trigger or missing evidence, the consequence if accepted, and a specific fix direction. Put all four in `summary`; use `evidence` for paths, references, commands, or observed source and `location` for the artifact file or section. Drop findings without evidence and merge duplicates that share one cause.

Severity reflects the consequence of accepting the artifact:

- **critical:** acceptance would authorize dangerous, irreversible, or clearly wrong work, such as a false security or data-loss claim.
- **high:** acceptance would change scope, feasibility, ordering, or a gate decision, or leave a material claim unsupported.
- **medium:** a concrete contradiction, ambiguity, or missing constraint that would likely cause rework.
- **low:** a concrete traceability or clarity defect worth fixing.

## 3. Decide the result

A challenge returns `pass`, `revise`, or `blocked`.

- `pass`: every checklist check was evaluated and no supported finding remains.
- `revise`: the artifact was judged and at least one supported finding remains.
- `blocked`: the artifact or a required source is unavailable, the type cannot be determined, or the check cannot judge the artifact. Never return `pass` when a checklist check is `not_run`.

Map the result to the report:

| Challenge result | `outcome` | `recommendation` |
| --- | --- | --- |
| `pass` | `"pass"` | `"proceed"` |
| `revise` | `"partial"` | `"revise"` |
| `blocked` | `"blocked"` | `"escalate"` |

`blocked` always maps to `blocked` and `escalate`, on any round. The round cap counts consecutive `revise` rounds for this artifact, not absolute round numbers or blocked rounds. Resolve the existing rounds using the report path rule below first. A `pass` or `blocked` result resets the streak: after either, a new `revise` is allowed, and only a second consecutive `revise` hits the cap. If this check would return `revise` and the previous round was also `revise`, do not return another `revise`. Apply the round cap: use `outcome: "fail"`, `recommendation: "escalate"`, `humanReview.required: true`, and reason `"challenge-round-cap"`. Report the round count and stop for a human decision.

## 4. Report

Resolve the round before applying the cap or writing. Existing reports for this artifact are `docs/reports/challenge-artifact-<artifact-type>-<artifact-key>-round-<n>.report.json`. `<artifact-key>` is the artifact filename stem including its date for files under `docs/` (for example, `docs/specs/2026-12-19-retry-budget.md` uses `2026-12-19-retry-budget`), or for inline artifacts the caller-supplied stable key. When an inline artifact names a source artifact path, such as a spec path for ticket drafts, use that source's dated filename stem as the key; never derive it from a mutable title. If the key is missing, attended runs ask for it; unattended runs write a blocked report. Set the new round to one more than the highest existing round for this artifact and key, or 1 when none exist. Count consecutive `revise` reports (`outcome: "partial"`) since the latest `pass` or `blocked` report, or all existing reports when neither exists. Never overwrite an earlier round. Write `docs/reports/challenge-artifact-<artifact-type>-<artifact-key>-round-<n>.report.json` as a `ReportSchema` version 1 JSON object, using `unknown` for `<artifact-type>` and `unkeyed` for `<artifact-key>` only when writing a blocked report for a missing type or key, with these fields:

- `schemaVersion`: `1`
- `skill`: `"challenge-artifact"`
- `skillVersion`: skill git SHA or content hash
- `subject`: artifact path or supplied title
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`, using the checklist ids
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `challenge.round` set to `<n>`

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

Set `humanReview.required` to true for a blocked result, the challenge round cap, high or critical findings, `not_run` checks or missing evidence, high uncertainty, or unresolved questions, with the reasons listed. A `revise` with only low or medium findings and every checklist check evaluated does not require human review; the producer fixes the findings and requests a fresh check.

## Gate briefs

When a blocked result or round cap requires H-Escalate, present a decision brief before the question:

- **Decision:** the blocked challenge or round-cap decision and exact choice requested.
- **Recommendation:** revise the artifact, accept a documented limitation, or abandon, with why.
- **If approved:** the concrete next step, such as requesting a fresh challenge round or resolving the missing input.
- **Not included:** no artifact edits, gate approval, issue creation, or external writes.
- **Evidence:** round report path, verdict, findings with locations and fix directions, and checks run.
- **Risks and unknowns:** unresolved findings, missing evidence, and whether another round can converge.
- **Alternatives:** resolve specific findings, narrow scope, or stop.
- **Default:** no answer keeps the artifact uncleared and stops.
- **Answer:** `resolve <finding ids>`, `accept limitation <reason>`, or `abandon`.

Keep it to one screen and link full artifacts. Never ask only "approve?" without this context.

## Unattended runs

Never ask questions. Use the artifact and available sources to complete every check you can. If the type cannot be inferred or a required source is missing, write the blocked report with the exact missing input instead of guessing. Never edit the artifact, create or update tickets, change docs or tracker state, or grant a gate decision.

## Handoff

Report the verdict, the round number, the report path, each finding with its location and fix direction, and the checks that ran. On `pass`, tell the caller the artifact is clear for its gate. On `revise`, hand the findings to the producer to fix, then request a fresh challenge in a new context for the next round. On `blocked` or the round cap, stop for H-Escalate. Never mark the artifact clear yourself.

## Done when

- The matching checklist was applied in a fresh context without the producer's defense as evidence.
- Every checklist id is represented in `checks` with evidence or a missing-source note.
- Every finding has a location, trigger, consequence, and fix direction.
- The round report exists at its round-specific path, follows the report contract, and did not overwrite an earlier round.
- The artifact, code, docs, and tracker state did not change.
