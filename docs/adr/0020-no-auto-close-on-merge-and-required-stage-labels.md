# 0020 No auto-close on merge and required stage labels

Status: accepted
Date: 2026-12-20
Supersedes in part: [0011](0011-ticket-tracking-hardening.md)

## Context

The eight-stage SDLC in ADR 0019 closes tickets in `production-follow-up` only after health and success signals pass or the human explicitly accepts remaining risk. PR closing keywords would close tickets at merge and bypass validation, release, production follow-up, and readback verification. Separately, stage labels are machine-readable ticket state, but existing tracker configs created before ADR 0019 can omit the stage and `blocked` label keys, silently disabling stage tracking.

## Decision

- Pull requests reference tickets without closing keywords. Remove `Closes #` from the PR template and remove closing-keyword instructions from tracker config and rules.
- Only `production-follow-up` closes tickets, after pass or explicit human risk acceptance is recorded and the ticket readback state is `CLOSED`.
- Required label kinds are `blocked` plus `stage-plan`, `stage-spec`, `stage-implement`, `stage-review`, `stage-validate`, `stage-release`, and `stage-follow-up`.
- Repo setup validates that `docs/agents/issue-tracker.md` declares every required label kind and reports missing keys as blocking remediation. The label script includes required labels in desired state even when an older config omits them, and reports missing config keys.
- Tests and traceability checks assert no closing-keyword instruction remains in generated or checked-in tracker config, the PR template, or the implement stage.

## Consequences

- Merging a PR no longer auto-closes linked tickets; production follow-up owns closure.
- Older tracker configs missing stage keys are reported as incomplete until updated, and the label script still knows the required labels.
- The closing-keyword and label-provisioning portions of ADR 0011 are superseded; its adapter and label sync decisions remain.
