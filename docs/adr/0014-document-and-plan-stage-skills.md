# 0014 Document and plan stage skills

Status: accepted
Date: 2026-12-19

## Context

The SDLC map defines briefs before specs and plans after approved specs. After `discover` and `challenge-artifact`, the pre-ticket stages for documenting current state and planning vertical slices were still gaps. `split-tickets` consumed only specs, and `write-spec`, `implement-ticket`, and `review-change` had no plan input. The stages need small stage-owned artifacts, explicit challenge handoffs, statuses, H5 routing, and no duplicate plan approval gate.

## Decision

- Add `document` in `sdlc`. It requires an active discovery with a recorded H1 selection, writes `docs/briefs/YYYY-MM-DD-<slug>.md`, and cites every material claim. It updates current-state docs in place only when a cited non-durable fact is stale or false and never rewrites active, shipped, superseded, or abandoned dated records (only a `draft` brief may be updated with consent). It lists durable decision, architecture rule, or glossary changes under `## Durable changes (H5)` with exact target files and proposed text.
- `document` does not apply durable changes until H5 approval. It challenges the draft brief with the exact proposed durable changes first. After challenge pass and explicit H5 approval, it applies the approved current-state doc and glossary edits and records the approval; if the approved edits differ materially from the challenged proposal, it runs another fresh challenge before activation. After challenge pass and any required H5 approval, a follow-up update sets the brief `status: active` and hands off to `write-spec`. Non-blocking unknowns and unverified claims recorded in the brief do not block activation once those checks pass. It never writes specs, plans, tickets, or code.
- `write-plan` requires an active spec with no blocking open questions, requires an active brief when a brief is present, and writes `docs/plans/YYYY-MM-DD-<slug>.md`. It records the approach, material user decisions, rejected alternatives, cited repo facts, tracer-bullet vertical slices with value, scope, likely touches, acceptance criteria, verification commands, docs updates, dependencies, and rollback or stop points, plus risks and out of scope. The first slice is the smallest useful end-to-end proof, with 1 to 8 slices.
- `write-plan` leaves the plan `draft` while challenge findings or blocking open questions remain; non-blocking assumptions or open questions recorded in the plan do not block activation. A follow-up update records the passing challenge report path and sets `status: active`. It does not stop for a separate plan approval: plan and ticket drafts share H3. It never sets `shipped`.
- `split-tickets` now requires an active approved spec and an active plan whose latest challenge report `docs/reports/challenge-artifact-plan-<plan-key>-round-<n>.report.json` has `outcome: "pass"` and `recommendation: "proceed"`. It starts from plan slices, traces drafts to spec and plan, preserves H3 approval, runs the `tickets` challenge with the spec filename stem as stable key, and never creates issues before H3.
- Update handoffs: `discover` names `document` after H1; `write-spec` requires an active brief when one is provided and hands to `write-plan` after H2; `implement-ticket` reads a linked plan; `review-change` already consumes a plan when present; `split-tickets` points to `write-plan` or `challenge-artifact` when the plan prerequisite is missing.
- Both new skills write canonical reports at `docs/reports/{document,write-plan}-YYYY-MM-DD-<slug>.report.json` with inline `ReportSchema` fields, uncalibrated calibration by default, explicit checks, metrics (`document.citations`, `plan.slices`), and unattended behavior. `document` blocks without H1 selection and routes H5; `write-plan` blocks without an active spec or feasible approach and records assumptions.

## Consequences

- The pre-ticket chain through `split-tickets` is implemented; `verify-change`, `integrate-change`, and `update-knowledge` remain.
- Briefs become target-state input to specs and plans, while finalized dated records remain immutable.
- Plans are challenge-gated before ticketing and ticket drafts trace to plan slices and spec requirements.
- `split-tickets` evals and fixtures now require active challenge-passed plans; `discover`, `write-spec`, and `implement-ticket` evals cover the new handoffs.
- Risks R13 and R14 apply when `document` reads issues or pull requests; the trust boundary is unchanged.
