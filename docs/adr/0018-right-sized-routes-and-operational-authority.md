# 0018 Right-sized routes and operational authority

Status: accepted
Date: 2026-12-20

## Context

The SDLC chain applied discovery, brief, spec, plan, ticket, and knowledge artifacts with adversarial challenges and human gates H1 through H5 to every change. Separate rules also required explicit permission for branch creation, worktrees, local commits, review-fix commits, and pushes. A small two-ticket tooling change on 2026-12-20 needed eight explicit user approvals and six spec interview answers, including four operational permissions that were not product decisions.

Comparable skill libraries right-size their workflow and treat process steps as agent calls. Superpowers asks for design approval, execution choice, and integration choice, then branches, commits, and runs independent reviews without pausing. Matt Pocock's implement skill commits work and review fixes directly. BMAD sends small changes straight to build and reserves formal organizational sign-offs for the team path. Reports were already challenged automatically, but this repo still turned every artifact and operational step into a human stop.

## Decision

- Define two routes in `docs/SDLC.md`: Quick and Full. Route choice is a process decision recorded in the handoff or issue note, not a human gate.
- **Quick route:** use for clear, low-risk, reversible changes in one repo or surface that do not change accepted decisions, architecture rules, or glossary terms. Use the existing issue or request plus `Done when` criteria as the brief. Skip `discover`, `document`, `write-spec`, `write-plan`, `split-tickets`, and pre-implementation `challenge-artifact`. Run `implement-ticket`, `verify-change`, fresh `review-change`, the fix loop, and H4.
- **Full route:** keep the existing `discover -> document -> spec -> plan -> split-tickets` chain with artifact challenges and H1, H2, H3, then implementation, verification, review, H4, integration, and `update-knowledge` with H5 for durable changes. Escalate from Quick to Full when intent becomes unclear, work spans multiple slices or repos, risk is high or critical, reversibility is low, a durable decision or glossary change appears, review finds design-scope problems, or the user asks for a spec, plan, or tickets.
- **Operational authority:** an implementation request authorizes creating or switching to a short-lived branch when on the default branch, using an existing or declared-preference isolated worktree, and making local commits at coherent checkpoints including review fixes. A merged-change knowledge update request authorizes the same short-lived branch and local commits for its record, current-state docs, and eval updates. Stages that own file updates do not ask for branch, worktree, or local commit permission; read-only stages such as verification and review stay read-only. Never edit the default branch directly. Push, PR creation, merging, publishing, closing issues, moving boards, and editing labels still require explicit authorization or a gate.
- **Gate scope:** H1, H2, and H3 belong to the Full route. H3 remains always human whenever public issues are created. H4 before merge or other irreversible integration, H5 for durable decisions or terms, and H-Escalate for blockers apply on every route. Quick route records skipped Full-route gates in its handoff or report assumptions instead of inventing empty artifacts.
- Update the stage skills, eval scenarios, `README.md`, `AGENTS.md`, and `TODO.md` decision log to match this policy. `ReportSchema` version 1 stays unchanged.

## Consequences

- Small, clear, reversible work needs one integration decision instead of a discovery-to-tickets approval chain, while verification and fresh review remain mandatory.
- The Full route and all hard blockers keep their existing evidence, challenge, and human gate protections.
- Agents may create local branches and commits without asking. Humans retain control of public issue creation, pushes, merges, destructive actions, and durable decisions, and should expect at most a bundled integration decision for routine Quick work.
- Route misclassification can skip useful discovery or planning. Escalation triggers and the requirement to record the route and skipped gates make that visible and reversible.
- Existing active or historical stage artifacts remain untouched; this decision changes future routing only.
