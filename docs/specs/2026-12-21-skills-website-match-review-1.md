---
title: Make the skills website match review fixes
status: active
date: 2026-12-21
Supersedes: docs/specs/2026-12-21-skills-website-match.md
---

# Make the skills website match review fixes

## Source

- Ticket: #37 direct ticket
- Plan: `docs/plans/2026-12-21-skills-website-match.md`
- Prior spec: `docs/specs/2026-12-21-skills-website-match.md`
- Review findings: `docs/reports/review-change-skills-website-match-round-1.report.json`

## Change summary

Address review round 1 findings F1-F4 inside the approved plan behavior and scope. No source changes beyond FAQ copy and site tests; no new human approval needed.

## Code touchpoints

- `site/src/pages/faq.ts`: add explicit `deprecatedCount` mention to the `Why did catalog freshness fail?` answer, including the exact phrase `deprecated skill added or removed`.
- `src/core/docs-site.test.ts`:
  - scope FAQ catalog-freshness assertions to that section with `sectionFor(faqHtml, "Why did catalog freshness fail?")`; assert `deprecated skill added or removed` and `deprecatedCount` there; remove page-wide `deprecatedCount` check.
  - replace `expect(catalog.deprecatedCount).toBeGreaterThan(0)` with `expect(catalog.deprecatedCount).toBeGreaterThanOrEqual(0)` while keeping integer check.
  - assert each Home, Workflow, FAQ, and Reference page HTML contains the exact rendered meta prefix `<meta name="description" content="..."` with its own description (Effect UI adds the stable `data-eui` suffix) instead of concatenating pages; keep old-term absence checks.
  - bind Workflow stage-label assertion to the exact sentence `Stage labels are stage:plan, stage:spec, stage:implement, stage:review, stage:validate, stage:release, stage:follow-up, and blocked when escalated.` instead of a standalone `blocked` substring.

## Data and interface shapes

No interface or generated-data changes. `site/src/generated/skills.json` stays `{ deprecatedCount, skills }`; tests allow `deprecatedCount` of 0.

## Test cases

1. FAQ HTML section `Why did catalog freshness fail?` contains `deprecatedCount` and `deprecated skill added or removed`.
2. Docs-site catalog test accepts `catalog.deprecatedCount` as any non-negative integer, including 0.
3. Metadata test asserts each exact rendered meta prefix `<meta name="description" content="..."` against its own page file: Home, Workflow, FAQ, and Reference.
4. Workflow HTML contains the exact full stage-label sentence including all seven stage labels and `blocked when escalated`.
5. Existing FAQ deprecated skills sentence, getting-started dynamic count, Skills notice, and Reference release link assertions remain passing.

## Verification commands

- `pnpm test` exits 0 with updated docs-site tests.
- `pnpm check` exits 0.

## Docs and generated updates

None beyond FAQ copy and docs-site tests; no generated data change.

## Rollback and stop points

Revert the review-fix commit if tests fail; stop if a finding would require behavior or scope outside the approved plan.

## Open gaps

None.
