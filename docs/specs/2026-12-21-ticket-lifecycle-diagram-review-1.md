---
title: Animated ticket lifecycle diagram on the FAQ code spec review 1
status: active
date: 2026-12-21
Supersedes: docs/specs/2026-12-21-ticket-lifecycle-diagram.md
---

# Animated ticket lifecycle diagram on the FAQ code spec review 1

## Source

- Ticket: https://github.com/cdierkens/skills/issues/49
- Plan: `docs/plans/2026-12-21-ticket-lifecycle-diagram.md` (status `active`)
- Original spec: `docs/specs/2026-12-21-ticket-lifecycle-diagram.md`
- Review report: `docs/reports/review-change-ticket-49-round-1.report.json`
- Accepted finding: F1 (medium, fix): generated diagram assets have no freshness enforcement, so committed `site/public/diagrams/*.svg` can drift from render source while `pnpm check` passes.
- Glossary and ADRs: no new terms or ADRs; accepted decisions in ADR 0019 and ADR 0020 apply.

## Change summary

Apply only review finding F1 within the approved plan behavior: extend the existing `check:generated` repository check to include `site/public/diagrams`, so `pnpm check` (and CI, which runs `pnpm check`) fails when `docs:build` regenerates a diagram asset whose committed bytes differ from the render source. Add one docs-site test asserting the check wiring and update every current-state `pnpm check` description that enumerates its coverage (README, AGENTS.md, docs/PLAN.md, the public Reference command table, and the effect-preflight skill). No diagram content, FAQ copy, layout, script behavior, or original spec behavior changes.

## Code touchpoints

- `package.json:29`: change `check:generated` from `test -z "$(git status --porcelain -- skills drafts)"` to `test -z "$(git status --porcelain -- skills drafts site/public/diagrams)"`. Keep `check` order unchanged (`pnpm docs:build` runs before `pnpm check:generated`, so stale committed diagram bytes are regenerated and then detected as a tracked diff).
- `README.md:148`: change the sentence `pnpm check runs lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated-bundle freshness.` to `pnpm check runs lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated-bundle and diagram freshness.`
- `AGENTS.md:40`: change the same `pnpm check runs ...` sentence to end `catalog freshness, and generated-bundle and diagram freshness.`
- `docs/PLAN.md:181`: change `and a clean-diff check for generated bundles.` to `and a clean-diff check for generated bundles and diagrams.`
- `site/src/pages/reference.ts:22`: change the `pnpm check` meaning string to `Run lint, typecheck, tests, site build, CLI build, validate, catalog freshness, and generated-bundle and diagram freshness.`
- `skills/engineering/effect-preflight/SKILL.md:69`: change `generated-bundle freshness.` to `generated-bundle and diagram freshness.`
- `src/core/docs-site.test.ts`: add the test case below near the other package/docs-site tests. No other test files, script files, site pages, CSS, or generated assets change.
- No change to `.github/workflows/ci.yml`; CI already runs `pnpm check`.

## Data and interface shapes

- `package.json` script `check:generated` command string covers paths `skills`, `drafts`, and `site/public/diagrams`.
- `package.json` script `check` still orders `pnpm docs:build` before `pnpm check:generated` and ends with `pnpm check:generated`.
- No schema, CLI, API, file format, or generated SVG changes.

## Test cases

1. **Repo check enforces diagram asset freshness.** In `src/core/docs-site.test.ts`, add an Effect test that reads `package.json` and decodes its `scripts` as `Schema.Record(Schema.String, Schema.String)` using `Schema.decodeUnknownEffect` and `Schema.fromJsonString`. Assert:
   - `parsed.scripts["check:generated"]` equals `test -z "$(git status --porcelain -- skills drafts site/public/diagrams)"`
   - `parsed.scripts["check"]` contains `pnpm docs:build` and `pnpm check:generated`
   - the index of `pnpm docs:build` in `parsed.scripts["check"]` is greater than or equal to 0 and less than the index of `pnpm check:generated`
   This fails before the package change because `check:generated` only covers `skills drafts`, and it locks the ordering that makes the freshness check work.
2. **Existing diagram tests remain green.** The existing FAQ figure test, ticket lifecycle asset test, and workflow asset test in `src/core/docs-site.test.ts` stay unchanged and pass; focused suite passes 15 tests after the new test. This proves the freshness wiring did not alter diagram rendering or markup.
3. **Workflow asset remains byte-identical.** Run `pnpm docs:diagram` and `git diff --exit-code site/public/diagrams/sdlc-workflow.svg`; both diagram files remain unchanged after generation.

## Verification commands

- `pnpm vitest run src/core/docs-site.test.ts` passes 15 tests.
- `pnpm docs:diagram` exits 0 and `git status --porcelain -- site/public/diagrams` is empty.
- `pnpm test` passes.
- `pnpm check` exits 0 and its final `check:generated` step covers `skills drafts site/public/diagrams`.
- Manual negative check: in a temporary worktree or after temporarily making an output-affecting edit to the render source (for example `site/scripts/render-diagrams.ts` diagram text) without committing the regenerated SVG, `pnpm check` fails at `check:generated` with a modified `site/public/diagrams/*.svg` entry. Editing only the committed SVG in the working tree does not trigger failure because `docs:build` regenerates it before `check:generated`. Restore the temporary edit and regenerate the asset afterward. Do not commit any drift.

## Docs and generated updates

- Updated: `package.json:29`, `README.md:148`, `AGENTS.md:40`, `docs/PLAN.md:181`, `site/src/pages/reference.ts:22`, `skills/engineering/effect-preflight/SKILL.md:69`, `src/core/docs-site.test.ts`.
- No generated SVG changes; `site/public/diagrams/sdlc-workflow.svg` and `site/public/diagrams/ticket-lifecycle.svg` stay byte-identical.

## Rollback and stop points

Revert the `check:generated` path addition, documentation sentence updates, and new test. Stop and route back to planning if the freshness check requires changing `docs:build` behavior, adding a new CLI command, changing generated diagram bytes, or expanding scope beyond `check:generated`, its test, and the check-description updates. Stop if `pnpm check` mutates tracked files on a clean checkout or if the negative drift check from an output-affecting source edit does not fail.

## Open gaps

None.
