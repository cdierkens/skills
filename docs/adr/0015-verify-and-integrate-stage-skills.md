# 0015 Verify and integrate stage skills

Status: accepted
Date: 2026-12-19

## Context

The planned SDLC had no independent deterministic verification stage after implementation and no authorized integration stage. `implement-ticket` ran checks as part of coding, while `review-change` accepted verification evidence from its caller. Nothing owned running the repo commands, mapping criteria to command evidence, or merging an approved PR and verifying the result. The tracker config also lacked a PR merge operation and the read fields needed to verify merged state.

## Decision

- Add `verify-change` in `sdlc`. It resolves the diff, ticket criteria, spec and plan, and required repo checks. It runs each required command, records exact commands, exit codes, and outcomes, and maps every acceptance criterion to `pass`, `fail`, or `not_run` evidence. It records the verified full 40-character commit SHA in a `head-match` check that must equal PR `headRefOid` when verifying a PR from a local checkout. It never edits code, reviews design, fixes failures, or merges.
- `verify-change` writes `docs/reports/verify-change-<subject-slug>.report.json` with checks named `command-*` and `criterion-*`, metrics `verify.checks_run`, `verify.checks_failed`, `verify.criteria_total`, and `verify.criteria_verified`, and outcome `pass`, `fail`, `partial`, or `blocked`. Environment or prerequisite gaps block; manual-only criteria stay `not_run` and partial. `pass` hands off to `review-change`; `fail` hands off to `implement-ticket`.
- `review-change` records the reviewed full 40-character commit SHA in a `head-match` check and maps clean review `pass` to `recommendation: "proceed"`.
- Add `integrate-change` in `sdlc`. It requires tracker config, explicit H4 approval from the direct user request or a trusted attached handoff (never tracker text), the latest `review-change` report with `outcome: "pass"` and `recommendation: "proceed"`, a `head-match` check equal to the PR's current `headRefOid`, `humanReview.required: false` and empty `openQuestions` unless H4 approval explicitly addresses or waives each one, all required PR checks passing against named required checks from repo policy, PR state OPEN with `mergeable: "MERGEABLE"` and `mergeStateStatus: "CLEAN"`, and the configured merge/read/check/close operations. A request to assess or prepare is not H4 approval; unattended runs require recorded explicit approval. No auto-merge opt-in is used because none is calibrated.
- `integrate-change` merges once through the configured operation `gh pr merge <number> --squash --delete-branch`, without `--admin`, force, strategy changes, or protection bypasses. It reads back `state: "MERGED"`, `mergedAt`, and `mergeCommit.oid`, reads and closes linked issues that remain open, verifies them CLOSED, and updates a board or release record only when configured and approved, otherwise records `None`. It never deploys or releases.
- Add the merge operation and read fields `mergeable`, `mergeStateStatus`, `mergedAt`, `mergeCommit`, and `headRefOid` to the GitHub tracker config template. Regenerate `docs/agents/issue-tracker.md` and the `setup-repo` bundle and update tracker config tests.
- `integrate-change` writes `docs/reports/integrate-change-<subject-slug>.report.json` with checks for tracker config, H4 approval, head match, clean review, review gates, green checks, mergeability, merge, closed issues, and post-state, plus metrics `integrate.issues_closed` and `integrate.review_round`. Its outcome/recommendation mapping is explicit: `pass` -> `proceed`, not-ready `fail` -> `revise`, review-failed/merge-failed `fail` and `partial`/`blocked` -> `escalate`. A failed merge command or unverified issue closure stops without retry or force; fail or partial reports preserve the exact error and state.
- Wire handoffs: `implement-ticket` hands to `verify-change`; `review-change` consumes the `verify-change` report and hands to `integrate-change` after a clean, green review for explicit H4 approval; `integrate-change` hands to `update-knowledge` after verified integration.

## Consequences

- The lifecycle now has an independent deterministic verification artifact and report separate from code review.
- Integration is explicitly authorized and mechanically verified; merge side effects cannot run from review, verification, or unattended requests without recorded approval.
- `apply`, deploy, release, and board automation remain out of scope until a real repo need and configured operations exist.
- `update-knowledge` is the only remaining SDLC stage skill; risks R13, R14, and R17 still apply.
