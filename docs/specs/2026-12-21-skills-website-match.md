---
title: Make the skills website match the SDLC and skills code spec
status: superseded
date: 2026-12-21
---

# Make the skills website match the SDLC and skills code spec

## Source

- Ticket: #37 direct ticket
- Plan: `docs/plans/2026-12-21-skills-website-match.md`
- Plan challenge: `docs/reports/challenge-artifact-plan-2026-12-21-skills-website-match-round-4.report.json`
- Glossary and ADRs: ADR 0019, ADR 0020

## Change summary

Add generated `deprecatedCount` to `site/src/generated/skills.json`, update site pages and metadata to match the eight-stage SDLC and current repo counts, update catalog/site tests, and align `docs/PLAN.md` and `README.md` wording. No skill behavior changes and no new routes.

## Code touchpoints

- `src/core/catalog.ts`: import/use `discoverSkills` to count records with `tree === "deprecated"`; change `renderCatalogSiteData(skills, deprecatedCount)` to write `{ skills, deprecatedCount }`; pass the count from `runCatalog` for both write and check paths.
- `src/core/catalog.test.ts`: update expected site JSON to include `deprecatedCount`; add cases for one deprecated skill, two deprecated skills, no deprecated directory, an existing empty `deprecated/` directory, and drift when deprecated skills change.
- `src/core/docs-site.test.ts`: add `deprecatedCount: Schema.Number` to `SiteCatalogSchema`; assert getting-started uses `${catalog.deprecatedCount}` in `Validated ${count} skill(s), 0 draft(s), ${deprecatedCount} deprecated.`; assert exact metadata descriptions and page copy listed below and absence of old `right-sized SDLC`/`Quick and Full`/`H1-H5` metadata.
- `site/src/app.ts`: set exact page descriptions: Home `Public docs for Chris's Skills, a personal agent skills library with an eight-stage SDLC workflow, grilling rounds, confidence checks, and decision overviews.`; Workflow `Eight-stage SDLC stages, grilling rounds, confidence checks, multi-lens review, release contract, production follow-up, decision overviews, and human stops.`; FAQ `Troubleshooting and success checks for link freshness, collisions, harness compatibility, and the ticket lifecycle.`; Reference `CLI commands, bucket layout, and links to planning, SDLC, ADR, measurement, eval, risk, and release docs.`
- `site/src/pages/getting-started.ts`: read `deprecatedCount` from `generatedCatalog`; replace hardcoded `0 deprecated` with `${deprecatedCount}`.
- `site/src/pages/home.ts`: update line 60 copy from `product or hard-to-reverse decisions escalate to the human` to `product, scope, behavior, or hard-to-reverse decisions escalate to the human`.
- `site/src/pages/workflow.ts`: add stage-label lifecycle and backlog rule (`stage:plan` through `stage:follow-up`, `blocked`, backlog tickets have no stage label until planning), review-fix spec revision with `Supersedes` and immutable active spec, closure boundary without PR closing keywords and with `CLOSED` readback, follow-up window mention, and ADR 0020 link. Include exact strings `Backlog tickets carry no stage label until pulled into planning`, `new dated revision`, `active spec body stays immutable`, `without closing keywords`, `CLOSED`, `follow-up window`, and all stage labels `stage:plan`, `stage:spec`, `stage:implement`, `stage:review`, `stage:validate`, `stage:release`, `stage:follow-up`, plus `blocked`, and an anchor link to `docs/adr/0020-no-auto-close-on-merge-and-required-stage-labels.md`.
- `site/src/pages/reference.ts`: add `docs/agents/release.md` doc link with exact purpose `Repo release contract: release action, commands, rollback, observability, post-release checks, and follow-up window.`; add copy `Catalog regeneration writes shipped skill entries and deprecatedCount from shared discovery.` in the Docs site section; update `pnpm dev catalog --write` command meaning to `Update the README catalog block from shipped skills and site/src/generated/skills.json with shipped entries plus deprecatedCount from shared discovery.`
- `site/src/pages/faq.ts`: read `deprecatedCount` from `generatedCatalog`; update ticket lifecycle answer to include exact phrases `Backlog tickets have no stage label until planning.`, `Direct tickets skip discovery.`, and `Only production-follow-up closes tickets after follow-up passes or risk is accepted.`; add heading `How are deprecated skills reported?` with dynamically built answer `Validated ${skillCount} skill(s), 0 draft(s), ${deprecatedCount} deprecated. The getting-started page reads deprecatedCount from generated site data.`; update catalog freshness answer to include `deprecated skill added or removed` and `deprecatedCount`.
- `site/src/pages/skills.ts`: add notice text `Catalog entries list shipped skills; generated data also includes deprecatedCount.`
- `docs/PLAN.md`: update line 178 to say `catalog` writes shipped skill entries from `skills/` plus `deprecatedCount` from the same discovery of `deprecated/`; update line 250 to say manifests, catalog entries, and README tables generate shipped entries from `skills/**/SKILL.md`, while `deprecatedCount` comes from `deprecated/` discovery.
- `README.md`: update catalog regeneration wording at lines 33, 124, and 141 to include deprecated count and deprecated skill changes.
- `site/src/generated/skills.json`: regenerate via `pnpm dev catalog --write`.

## Data and interface shapes

- `site/src/generated/skills.json` top-level object: existing `skills` array plus `deprecatedCount: number` (currently `4` from deprecated skills `document`, `integrate-change`, `split-tickets`, `update-knowledge`).
- `renderCatalogSiteData(skills: readonly ListedSkill[], deprecatedCount: number): string` emits deterministic 2-space JSON with trailing newline.
- `SiteCatalogSchema` in docs-site tests accepts `deprecatedCount` as required number.
- No changes to `ReportSchema`, CLI command shapes, skill frontmatter, or deploy config.

## Test cases

1. Catalog writes `deprecatedCount: 1` in the sample repo containing one deprecated skill and still writes the three shipped skill entries.
2. Catalog writes `deprecatedCount: 2` after a second deprecated `SKILL.md` is added.
3. Catalog writes `deprecatedCount: 0` for a repo with no `deprecated/` directory.
4. Catalog writes `deprecatedCount: 0` for a repo with an existing empty `deprecated/` directory.
5. `catalog --check` fails on site data drift when a deprecated skill is added after the last write.
6. Docs-site catalog decode succeeds with `deprecatedCount` as a number, and getting-started HTML contains `Validated 15 skill(s), 0 draft(s), 4 deprecated.` from generated counts.
7. Page meta descriptions equal the exact Home, Workflow, FAQ, and Reference strings specified in `site/src/app.ts`, containing `eight-stage SDLC`, `confidence checks`, `decision overviews`, `human stops`, `ticket lifecycle`, and `release docs`, and none contain `right-sized SDLC`, `Quick and Full`, or `H1-H5`.
8. Home HTML contains `product, scope, behavior, or hard-to-reverse decisions escalate to the human` and does not contain `product or hard-to-reverse decisions escalate`.
9. Workflow HTML contains all seven stage labels `stage:plan`, `stage:spec`, `stage:implement`, `stage:review`, `stage:validate`, `stage:release`, `stage:follow-up`, plus `blocked`, `Backlog tickets carry no stage label until pulled into planning`, `new dated revision`, `active spec body stays immutable`, `Supersedes`, `without closing keywords`, `CLOSED`, `follow-up window`, and an anchor href for `docs/adr/0020-no-auto-close-on-merge-and-required-stage-labels.md`.
10. Reference HTML contains the full purpose `Repo release contract: release action, commands, rollback, observability, post-release checks, and follow-up window.`, the anchor href for `docs/agents/release.md`, `Catalog regeneration writes shipped skill entries and deprecatedCount from shared discovery.`, and the updated `pnpm dev catalog --write` meaning text.
11. FAQ HTML contains `How are deprecated skills reported?`, the rendered template `Validated ${count} skill(s), 0 draft(s), ${deprecatedCount} deprecated. The getting-started page reads deprecatedCount from generated site data.` using decoded catalog count and deprecatedCount, `Backlog tickets have no stage label until planning.`, `Direct tickets skip discovery.`, `Only production-follow-up closes tickets after follow-up passes or risk is accepted.`, and the catalog freshness answer containing `deprecated skill added or removed` and `deprecatedCount`.
12. Skills HTML contains `Catalog entries list shipped skills; generated data also includes deprecatedCount.`

## Verification commands

- `pnpm dev catalog --write` updates `site/src/generated/skills.json`.
- `pnpm dev catalog --check` exits 0 with Catalog is up to date.
- `pnpm docs:build` exits 0.
- `pnpm test` exits 0 with updated catalog and docs-site tests.
- `pnpm check` exits 0.

## Docs and generated updates

- Generated `site/src/generated/skills.json`.
- Current-state docs `docs/PLAN.md` (lines 178 and 250) and `README.md` catalog wording (lines 33, 124, 141).
- Site pages and tests listed above.
- No skill files or SDLC docs changed.

## Rollback and stop points

Revert the slice changes and rerun `pnpm dev catalog --write`. Stop if generated count cannot be derived from shared discovery, if site tests contradict `docs/SDLC.md`, or if a required page says something outside current docs.

## Open gaps

None.
