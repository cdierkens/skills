---
title: Make the skills website match the SDLC and skills
status: active
date: 2026-12-21
---

# Make the skills website match the SDLC and skills

## Ticket

Direct ticket #37: Make the skills website match the SDLC and skills. Problem: page metadata and content still describe the old routes and validation output, and the live site was deployed before PR #36 merged. Intended outcome: site source, generated catalog, tests, and released live site match the current eight-stage SDLC and 15 shipped skills with 4 deprecated skills. Done criteria: pages, metadata, generated data, tests, and deploy follow the current docs and release contract.

## Scope and non-goals

In scope:

- Update `site/src` page content, metadata, and tests to match `docs/SDLC.md`, ADR 0019, and ADR 0020; update `docs/PLAN.md` and `README.md` wording that says site catalog data comes only from shipped skills.
- Generate shipped and deprecated counts in `site/src/generated/skills.json` from catalog discovery and use them on the getting-started page and tests.
- Run release-change after checks and review: release readiness and explicit release approval before push, PR, merge, or deploy; merge to main with reviewed commit pinned; verify merged main; deploy `skills.dierkens.dev`; verify live pages and follow-up.
- Verify the live pages and run the full production follow-up window for ticket #37.

Non-goals:

- Redesigning styles, navigation, or adding new routes or pages.
- Changing shipped skill behavior or SDLC rules.
- Changing DNS, the separate dierkens.dev site, or deploying unrelated Cloudflare resources.

## Behavior and systems model

The site is an Effect UI static build under `site/` prerendered by Vite. The skills catalog data comes from `pnpm dev catalog --write`, which reads the repo skill trees and writes `site/src/generated/skills.json`. Today catalog generation writes only shipped skills. Adding a generated deprecated count from the same discovery lets the getting-started success check and tests reflect retired skills without hardcoding `0`.

Page metadata in `site/src/app.ts` describes the home and workflow pages to search engines and browsers. Page bodies in `site/src/pages` describe the lifecycle, commands, and success checks. The live site is served from Cloudflare by the Alchemy stack using `docs/agents/release.md`. Release deploys after explicit approval; follow-up verifies all six pages return HTTP 200 and show current SDLC and retired-skill evidence.

Failure paths:

- A deprecated skill is added or removed: generated count changes, catalog drift check fails until `pnpm dev catalog --write` is run, and tests use the generated value.
- Site content and metadata diverge from `docs/SDLC.md`: tests check current SDLC terms and retired count.
- Release approval, credentials, or deploy fails: stop blocked and report without claiming live verification.
- Deployed page missing or stale: follow-up reports partial/blocked and reopens work instead of closing ticket #37.

## Approach and tradeoffs

Keep six pages and update them in place. Extend catalog site data with `deprecatedCount` from the same skill discovery used by validation, so counts cannot drift from repo state. Cover both local built output and live pages after an approved deploy. The tradeoff is one more generated-data field and small catalog test updates in exchange for accurate success checks and no hardcoded counts.

## Decisions

- Human decision: include the production deploy path in this ticket; release-change requires explicit release approval before any outward action: push, PR creation, merge, or deploy.
- Human decision: keep the existing six-page site structure and update pages in place.
- Human decision: generate deprecated counts dynamically rather than hardcoding 4.
- Agent decision: add `deprecatedCount` to `site/src/generated/skills.json` and generate it from the same discovery as validation; no new page; update docs and site wording that describe catalog data as shipped-only.
- Agent decision: add `docs/agents/release.md` and ADR 0019/0020 links where they help Reference and Workflow pages; no content outside the site source, docs/PLAN.md, README.md, and required tests.
- Agent decision: provisioning all required GitHub labels (`blocked` plus all seven stage labels) with user approval was a prerequisite before spec/implement stage work; it is complete. If any required label is missing later, stop before spec/implement stage actions and report the blocker.
- Ticket contract update: pre-release local manual QA is the Manual QA checklist item for validation; the post-deploy six-page HTTP/content check is a Follow-up checklist item for production-follow-up.

## Rejected alternatives

- Separate deploy ticket: rejected; the live site would remain stale after source changes.
- New route or site redesign: rejected; current six pages cover the needed content and no navigation change is requested.
- Hardcoded deprecated count or static success text: rejected; it drifts when skills are retired.

## Repo facts

- `site/src/app.ts:29,33` still describes "right-sized SDLC" and "Quick and Full routes, escalation triggers, H1-H5 gates".
- `site/src/pages/getting-started.ts:98` hardcodes `0 deprecated`; `pnpm dev validate` reports `Validated 15 skill(s), 0 draft(s), 4 deprecated.`
- `site/src/generated/skills.json` has 15 shipped skills and no deprecated count.
- `src/core/catalog.ts` writes site data from `listSkills`, which returns shipped skills only.
- `src/core/docs-site.test.ts` asserts current site copy and generated catalog structure, including the old `0 deprecated` string.
- `docs/PLAN.md:178` says catalog walks `skills/` only, and `README.md:141` says catalog regeneration writes site JSON from shipped skill source; both need wording for the new generated deprecated count.
- `docs/reports/manual-validation-live-deploy.md` records the live deploy from `1c33109`; PR #36 merged at `0731e91`.
- `docs/agents/release.md` specifies release action as deploying the docs site and merging approved changes to main, repository checks `pnpm check` on the merged commit, deploy command `pnpm exec alchemy deploy --stage prod`, post-release checks for updated site and unrelated site unchanged, and a follow-up window of immediate post-deploy check plus one business-day health check. The six-page HTTP check is manual QA from ticket #37 and `docs/reports/manual-validation-live-deploy.md`; noninteractive `--yes` is documented in that manual validation report, not in release.md.
- GitHub labels were missing from the repo. User approved provisioning; on 2026-12-21 `ensure-labels.mjs --apply` created `blocked`, `stage:follow-up`, `stage:implement`, `stage:plan`, `stage:release`, `stage:review`, `stage:spec`, and `stage:validate`; `bug`, `idea`, and `skill` already existed; ticket #37 carries `stage:plan`.
- `site/src/pages/workflow.ts`, `reference.ts`, `faq.ts`, and `home.ts` were already partly updated in PR #36 but need review against `docs/SDLC.md`.

## Slices

### Slice 1: Dynamic counts and current site content

- **Value:** local docs site build and tests show current eight-stage SDLC, 15 shipped skills, 4 deprecated skills, and current metadata/docs links.
- **Scope:** `src/core/catalog.ts`, `src/core/catalog.test.ts`, `src/core/docs-site.test.ts`, `site/src/app.ts`, `site/src/pages/getting-started.ts`, `site/src/pages/workflow.ts`, `site/src/pages/reference.ts`, `site/src/pages/faq.ts`, `site/src/pages/home.ts`, `README.md`, `docs/PLAN.md`, and regenerated `site/src/generated/skills.json`.
- **Behavior and failure paths:** catalog writes `deprecatedCount` even when zero; generated count matches discovery; tests fail when site copy or generated data drifts; missing/empty deprecated tree reports 0.
- **Acceptance criteria:** `site/src/generated/skills.json` includes deprecated count 4; getting-started prints `Validated 15 skill(s), 0 draft(s), 4 deprecated.` using generated count; app metadata describes the eight-stage SDLC and confidence/decision overviews; workflow/reference/faq reflect current SDLC details including backlog stage-label rule, review-fix spec revisions, release contract, closure boundary, and ADR 0019/0020 links; docs/PLAN.md and README.md wording matches the new generated deprecated count behavior; docs-site and catalog tests pass.
- **Verification:** `pnpm dev catalog --write`; `pnpm dev catalog --check`; `pnpm test`; `pnpm docs:build`; `pnpm check`.
- **Docs updates:** generated `site/src/generated/skills.json`; tests; site pages; `docs/PLAN.md`; `README.md`. No skill behavior docs changed.
- **Depends on:** None.
- **Rollback or stop:** revert slice and rerun catalog write; stop if site tests contradict `docs/SDLC.md` or catalog data shape cannot represent counts cleanly.

### Slice 2: Review, release, and live follow-up for ticket #37

- **Value:** `https://skills.dierkens.dev` serves the merged site content and ticket #37 is verified and closed after the full follow-up window or explicit human risk acceptance.
- **Scope:** fresh review and validation of slice 1 including pre-release local manual QA, release readiness, explicit release approval, then push branch and open PR referencing #37 without closing keywords, merge to main with reviewed commit pinned, verify `pnpm check` green on merged commit, deploy from merged main, verify the six live pages as follow-up checks, run the one-business-day health check, and complete production follow-up.
- **Behavior and failure paths:** missing release approval blocks push, PR, merge, and deploy; missing labels block stage transitions before spec/implement work; deploy failure stops with rollback decision; any live page non-200 or missing new content keeps ticket open and reports partial/blocked; one-business-day health check stays pending as partial until it runs or human explicitly accepts early closure risk.
- **Acceptance criteria:** clean review with adequate confidence; validation and `pnpm check` pass with ticket pre-release local Manual QA confirmed by human; release readiness confirms `docs/agents/release.md`; explicit release approval recorded before push, PR, merge, and deploy; PR opens referencing #37 without closing keywords; merge pinned to reviewed SHA; merged commit SHA recorded and `pnpm check` green on merged main; deploy runs from merged main and succeeds; all six live pages return 200 and show current SDLC/retired count evidence; post-deploy six-page check is recorded in the ticket Follow-up checklist; one business-day health check runs with evidence, or human explicitly accepts early closure risk; follow-up report with CLOSED readback; ticket closed after follow-up passes or accepted risk.
- **Verification:** in order: `pnpm check`; ticket pre-release local Manual QA confirmation recorded; release-change readiness report; recorded explicit release approval; `gh pr create`; `gh pr checks`; `gh pr merge --match-head-commit`; `git rev-parse origin/main`; `pnpm check` on merged main; `pnpm exec alchemy plan --stage prod`; approved `pnpm exec alchemy deploy --stage prod` (with reviewed plan and `--yes` in noninteractive shell per manual validation report); `curl -sS -o /dev/null -w '%{http_code}'` for `/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, `/faq`; content checks for current SDLC and retired count; ticket Follow-up checklist updates; delayed one-business-day URL and check verification; `gh issue view 37`; `gh issue view 37 --json labels`.
- **Docs updates:** `docs/reports/manual-validation-live-deploy.md` or a new release report under `docs/reports/`; ticket #37 stage/approval/report records; ticket Manual QA and Follow-up checklist updates.
- **Depends on:** Slice 1.
- **Rollback or stop:** stop before outward actions if approval, labels, or readiness fail; after deploy failure use rollback path from `docs/agents/release.md` (redeploy reverted commit or explicit destroy only with approval); stop follow-up as partial if delayed health check fails or cannot be scheduled.

## Risks and stop points

- Cloudflare credentials or release approval missing: stop before push, PR, merge, or deploy, leave site unchanged, report blocker.
- Required GitHub labels (`blocked` and all stage labels) missing: stop before spec/implement stage actions, record blocker in ticket/report, do not invent labels or proceed with partial stage records.
- `site/src/generated/skills.json` shape change breaks catalog or docs-site tests: update schema/tests together; stop if counts cannot be derived from discovery.
- Live deploy succeeds but CDN/cache serves stale pages: verify content with curl, treat stale content as failed follow-up and stop for correction.
- One-business-day health check cannot be scheduled or fails: keep ticket open partial or stop for human risk acceptance.
- No DNS changes are authorized; only the existing skills.dierkens.dev deploy path is used.

## Open questions

None.
