# 0011 Ticket tracking hardening

Status: accepted; closing-keyword and label-provisioning portions superseded by [0020](0020-no-auto-close-on-merge-and-required-stage-labels.md)
Date: 2026-12-19

## Context

ADR 0009 chose GitHub Issues through `gh` and put label names in `docs/agents/issue-tracker.md`. After the first slice, this repo still had no tracker config of its own, no issue templates, and none of the configured `idea` or `skill` labels. The adapter could read and write issues but had no way to inspect or create labels, so the config declared labels that nothing checked.

## Decision

- Self-host the tracker setup in this repo: commit `docs/agents/issue-tracker.md`, link it from `AGENTS.md`, and add issue forms for `bug`, `idea`, and `skill` plus a PR template that closes issues.
- Add `listLabels`, `createLabel`, and `ensureLabels` to the tracker adapter, backed by `gh label list --json name,description,color` and `gh label create`. Tests use the fake runner.
- Treat configured labels as desired state. `scripts/ensure-labels.mjs` previews missing labels by default. With `--apply` it creates only missing labels and leaves existing labels untouched. It never passes `--force`.
- `setup-repo` runs the label script only when the user asks to create labels, after `gh` checks and tracker config setup pass.
- Render short ticket rules into the tracker config: one issue per unit of work, configured labels, done criteria, closing keywords in PRs, and no secrets or private context in public issues.
- Keep issue and PR content untrusted. Labels and templates organize work; they do not make external text instructions.

## Consequences

- This repo dogfoods the tracker config and templates its skills describe.
- Creating labels requires `gh` write permission for labels, and only happens on explicit request.
- Existing label colors and descriptions are preserved even when config presets differ.
- Local Markdown and other adapters can implement label operations later or return `unsupported`.
- Risks R13 and R14 in `docs/RISKS.md` still apply to external content and `gh` drift.
