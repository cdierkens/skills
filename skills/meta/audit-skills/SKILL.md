---
name: audit-skills
description: Audit existing skills against the library's layout, eval, and measurement rules and write a structured audit report.
disable-model-invocation: true
---

# Audit existing skills

Audit one shipped skill or the full library without changing it. A deterministic script checks the mechanical layout, eval, and report-contract rules. You review the semantic rules the script cannot judge and write one structured audit report.

Do not edit audited skills, references, scripts, evals, docs, or tracker state. The audit report is the only file you write. Do not commit, push, or open a pull request.

## 1. Resolve the scope

Read `docs/PLAN.md`, `docs/EVALS.md`, `docs/MEASUREMENT.md`, and `AGENTS.md`, then read the [audit checklist](references/checklist.md).

The audit covers shipped skills under `skills/`. Pass `--skill <id>` to audit one skill, or omit it to audit every shipped skill. `drafts/` and `deprecated/` are not audited here; `pnpm dev validate` remains the repository gate for them. Never promote, retire, or move a skill during an audit.

The report path is relative to the audited repository root: `docs/reports/audit-skills-<subject>.report.json`. Use the skill ID as `<subject>` for a single-skill audit and `library` when auditing all shipped skills.

## 2. Run the deterministic audit

Run the script from this skill's directory with the audited repository root:

```bash
node scripts/audit-skills.mjs --root <repo-root>
node scripts/audit-skills.mjs --root <repo-root> --skill <id>
```

Read the JSON result from stdout. Exit code 0 means `ok` is true. Exit code 1 with JSON on stdout means findings exist; do not treat that as a script error. A non-zero exit with an error on stderr means the script could not run, such as an unknown skill ID or unreadable root; write a blocked report naming the exact error.

The result has these fields:

- `schemaVersion`: `1`
- `ok`: true only when there are no findings and no failed or not_run checks
- `summary`: `skills`, `checks`, `failedChecks`, `notRunChecks`, `findings`, and `bySeverity`
- `repositoryFindings`: cross-skill findings with `rule`, `severity`, `path`, `message`, and optional `line`
- `skills`: one entry per audited skill with `id`, `bucket`, `path`, `checks`, and `findings`

The script checks these rule groups:

- `layout.path`, `layout.id`, `layout.frontmatter`, `layout.size`: promoted bucket placement, lowercase kebab-case ID, frontmatter fields and limits, and the 500-line limit.
- `layout.structure`, `layout.links`, `layout.portability`, `layout.style`: allowed skill-folder entries, one-level-deep references, valid internal links, no machine-specific paths, and no em dashes.
- `layout.scripts`: referenced `scripts/*.mjs` bundles exist with matching source mappings and generated banners, and no TypeScript leaks into the skill folder. Bundle freshness against TypeScript source stays with the repository `pnpm check` build check; this audit does not compare bundle contents to source.
- `eval.scenarios`, `eval.scenario-fields`, `eval.fixtures`: `evals/<id>/scenarios.json` exists, decodes, has at least three valid scenarios, and every fixture exists under `evals/<id>/fixtures/`.
- `eval.experiments`, `eval.experiment-design`: experiment records decode, reference declared scenarios, conditions, models, and harnesses, pair conditions on the same scenarios, repeat to the planned count, and record skill version and a positive detectable effect.
- `measurement.report-fields`, `measurement.report-policy`: skills that emit reports or hand off work name a `docs/reports/` report path, carry the complete report field shapes and metrics names, and state the calibration and human-review rules.

Each check status is `pass`, `fail`, or `not_run`. A `fail` or `not_run` check needs a finding or missing-evidence note in the report.

## 3. Review the semantic rules

Read each audited `SKILL.md`, its linked references, its scenarios, and its experiments. Evaluate these semantic check IDs against evidence and record them in the report:

- `semantic.placement`: the bucket fits the charter and placement test in `docs/PLAN.md`, and a skill that straddles buckets is split by action.
- `semantic.instructions`: invocation choice matches the risk and intent, the description triggers on the right work, instructions are portable across harnesses, steps and completion criteria are explicit, and unattended behavior is stated when relevant.
- `semantic.eval-design`: scenarios cover the common trigger, an edge or non-trigger case, and a failure mode; rubrics check observable behavior; fixtures are self-contained; acceptance scenarios never claim proof of improvement; experiments plan sample size, pair conditions, repeat and cluster by scenario, report uncertainty, record drift, and keep a holdout set.
- `semantic.measurement-policy`: handoff skills emit both the artifact and the report, evidence comes before confidence, calibration stays uncalibrated without recorded outcome data, numeric probabilities require documented calibration, human-review triggers match the policy, and metrics use skill namespaces.
- `semantic.consistency`: instructions, examples, paths, and claims match `docs/PLAN.md`, `docs/EVALS.md`, `docs/MEASUREMENT.md`, `docs/SDLC.md` when relevant, and `AGENTS.md`, with no internal contradictions.

Record only findings you can support with a file path and section, quoted instruction, or observed script result. Drop unsupported preferences. Merge findings with one root cause. Each finding needs a concrete trigger or missing evidence, the consequence, and a specific fix direction.

Severity reflects the consequence of leaving the skill as it is:

- **critical:** the skill could authorize dangerous or irreversible work, fabricate evidence, or bypass a human gate.
- **high:** a hard layout, eval, or measurement rule fails, a report contract or required scenario or fixture is missing, or instructions contradict measurement policy.
- **medium:** a concrete convention, experiment-design, or clarity defect that will likely cause rework or weak evidence.
- **low:** a small traceability or style defect worth fixing.

## 4. Decide the outcome

| Situation | `outcome` | `recommendation` |
| --- | --- | --- |
| Script `ok` is true, every check passed, and no supported semantic finding remains | `pass` | `proceed` |
| Supported findings remain, all are low or medium, and every check was evaluated | `partial` | `revise` |
| Any high or critical finding remains | `fail` | `revise` |
| The script could not run, the target skill is missing, or core skill or eval files cannot be read | `blocked` | `escalate` |

Set `humanReview.required` to true for a blocked audit, any high or critical finding, any `not_run` check, missing evidence, high uncertainty, or an unresolved open question, and list the reasons. A partial audit with only low or medium findings and every check evaluated may set `humanReview.required` to false.

## 5. Write the report

Write `<repo-root>/docs/reports/audit-skills-<subject>.report.json` as a `ReportSchema` version 1 JSON object. Use these fields:

- `schemaVersion`: `1`
- `skill`: `"audit-skills"`
- `skillVersion`: skill git SHA or content hash
- `subject`: the skill ID or `"library"`
- `outcome`: `"pass" | "fail" | "partial" | "blocked"`
- `recommendation`: `"proceed" | "revise" | "escalate"`
- `checks`: array of `{ "id": string, "status": "pass" | "fail" | "not_run", "evidence"?: string }`. Include every script check, prefixed as `<skill-id>/<check-id>` when auditing all shipped skills and `<check-id>` for a single-skill audit. Add one `repository/<rule>` check per distinct `repositoryFindings` rule with status `fail` and the finding path and message as evidence. Add one entry for each semantic check ID with evidence naming the file and section inspected. For a blocked script run, include `audit-script` with status `not_run` and the exact error as evidence.
- `findings`: array of `{ "id": string, "severity": "low" | "medium" | "high" | "critical", "summary": string, "evidence": string, "location"?: string }`. Number findings `F1`, `F2`, and so on in deterministic order. Copy script findings with their rule severity and path or line, and add supported semantic findings. Put the trigger, consequence, and fix direction in `summary`; put paths, lines, script output, or quoted text in `evidence`; put the file path or section in `location`.
- `assumptions`: array of `{ "text": string, "impact": "low" | "medium" | "high", "validation"?: string }`
- `openQuestions`: string array
- `uncertainty`: `{ "level": "low" | "medium" | "high", "basis": string, "calibration": "uncalibrated" | "calibrated", "probability"?: number }` where `probability` is `0` to `1`
- `humanReview`: `{ "required": boolean, "reasons": string[] }`
- `metrics`: object mapping namespaced strings to numbers, including `audit.skills`, `audit.checks_total`, `audit.checks_failed`, `audit.checks_not_run`, `audit.findings_total`, `audit.findings_high_critical`, `audit.findings_medium`, and `audit.findings_low`

Set `uncertainty.calibration` to `"uncalibrated"` unless documented calibration records exist for this exact skill version, model, and harness; if calibrated, cite those records in `uncertainty.basis`. `probability` is allowed only when calibrated. Set uncertainty level from the evidence: low when the script ran cleanly and every audited file was read, medium when a semantic finding rests on partial or interpretive evidence, and high for a blocked audit. When a blocking open question exists, include it in `openQuestions` and set `humanReview.required` to true with reason `"blocking-open-question"`.

## Unattended runs

Never ask questions. Run the script and audit every available file. If the script fails, the target skill does not exist, or a required file is unreadable, write the blocked report naming the missing input and do not guess check results. Change only the report file.

## Handoff

Report the report path, outcome, recommendation, summary counts, findings by severity with rule and location, any not_run checks, and the semantic verdict. On `pass`, the audited scope is clear. On `partial` or `fail`, hand the report to `write-skill` to fix the findings, then re-run a fresh audit. On `blocked`, stop for a human decision. Never fix the audited skills yourself.

## Done when

- The deterministic script ran for the chosen scope, and every finding or script error is recorded.
- Every semantic check ID has a status with evidence.
- The report exists at its path, follows the report contract, and keeps calibration uncalibrated unless records justify otherwise.
- No skill, eval, reference, script, doc, or tracker file changed except the report.
- Every finding has a location, concrete evidence, and a fix direction.
