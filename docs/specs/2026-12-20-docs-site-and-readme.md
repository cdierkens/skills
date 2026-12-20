---
title: Public docs site and README entry point
status: active
date: 2026-12-20
---

# Public docs site and README entry point

## Problem

`cdierkens/skills` is a public library of 15 shipped skills with substantial internal documentation, but it has no public docs site and its 62-line README is an internal orientation rather than a complete landing page. A new visitor cannot see prerequisites, a clone-to-link quickstart, a browsable skill catalog, or guided routes to the workflow, commands, evidence model, evals, measurement, and ADRs without exploring the repository. `docs/PLAN.md:243` requires catalogs and README tables to be generated from `skills/**/SKILL.md`, but the README catalog item in `TODO.md:146` is still open and no site exists.

The user asked for a docs site and solid README, referenced Matt Pocock's focused skill setup page, and suggested Effect UI for the site and Alchemy for deployment. They considered `skills.dierkens.dev`, the main `dierkens.dev` site, or simply linking out from the main site. They requested a full planning session before implementation.

## Goals and success signals

- A public docs site built with Effect UI + Vite static prerender and managed for deployment by an Alchemy Cloudflare stack exists in this repo, with `https://skills.dierkens.dev` as canonical URL and a centralized configurable site/base value.
- A new reader can go from landing page to prerequisites, clone/install/link/check quickstart, generated skill catalog, Quick/Full workflow and gates, CLI/layout reference, and FAQ/success checks without reading internal docs first.
- README becomes a solid standalone landing page with prerequisites, quickstart, generated skill catalog, docs-site link, route summary, commands, docs map, and license.
- One deterministic catalog source from `skills/**/SKILL.md` feeds both README and docs site; generated catalog freshness and the docs site build run in `pnpm check`/CI so stale or broken docs fail the required check.
- Live Cloudflare deployment and DNS changes remain explicit, credentialed, approval-gated operations; implementation verifies local build and deploy configuration without touching production resources.

## Users and use cases

- A developer or agent discovering the public repository who needs to understand what the library is, install and link it safely, and find the right workflow skill.
- The maintainer returning after time away who needs a concise map to README, workflow, commands, ADRs, evals, measurement, and risks.
- A contributor running the docs site locally, changing skill source, regenerating catalog content, and verifying docs build and checks.
- A deployer with Cloudflare credentials running the explicit Alchemy deploy later to publish `skills.dierkens.dev`, while `dierkens.dev` simply links to that URL.

## Requirements

1. The docs site source lives in this repository and uses Effect UI from the existing `effect` 4.2.1 dependency with Vite static prerender; no second docs framework such as Astro Starlight is introduced.
2. Repository scripts provide a local docs dev command, a static docs build command, and a docs deploy command or documented Alchemy invocation; the docs build writes self-contained static output and requires no Cloudflare account, network API, or credentials.
3. Site metadata centralizes the canonical URL `https://skills.dierkens.dev`, root base path `/`, and the GitHub repository URL used to build links to internal repo docs; changing the canonical URL later requires editing only the centralized config and README URL.
4. All docs pages are statically prerendered at build time into navigable HTML pages, with shared navigation linking every required page and no backend required to read content.
5. The docs site includes a landing page stating the library purpose, current Quick/Full route summary, primary quickstart action, and links to Getting started and Skills.
6. The docs site includes a Getting started page covering prerequisites, clone/install/link/check commands, default and optional harness targets, project-scope linking, and what success looks like.
7. The docs site includes a Skills catalog page generated from `skills/**/SKILL.md`, grouped by bucket, showing each shipped skill's ID, invocation mode, description, and a path or link to its source.
8. The docs site includes a Workflow & gates page explaining right-sized Quick and Full routes, escalation triggers, H1-H5 gates, artifact challenges, verification/review, and report/evidence model consistent with current `docs/SDLC.md` and ADR 0018.
9. The docs site includes a Reference page covering CLI commands, skill bucket/layout conventions, and links to internal PLAN, SDLC, ADR, measurement, evals, and risk docs built as configured GitHub repository URLs rather than broken relative paths.
10. The docs site includes an FAQ/troubleshooting page with common questions and success checks, including link freshness, repair vs manual collision resolution, harness compatibility, and workflow route choice.
11. A deterministic catalog generator reads `skills/**/SKILL.md` and produces both the README skill catalog block and the docs catalog data/page from the same source without hand-maintained skill descriptions.
12. Generated catalog blocks in README and docs are checked for freshness; stale or manually edited generated content fails the repository check.
13. README contains a clear title and one-line positioning, audience/problem summary, prerequisites, copyable clone/install/link/check quickstart, generated skill catalog, canonical docs-site link, Quick/Full route summary with gate table, install targets/commands summary, documentation map, development commands, and MIT license.
14. README documentation map links to the docs site plus `docs/SDLC.md`, `docs/PLAN.md`, `docs/adr/`, `docs/MEASUREMENT.md`, `docs/EVALS.md`, and `docs/RISKS.md`.
15. `pnpm check` and CI include the docs site build and generated catalog freshness check in addition to existing lint, typecheck, tests, build, validation, and generated-bundle checks.
16. Docs site source TypeScript and any generator code follow the repository's Effect/TypeScript guardrails and pass lint/typecheck under the required check.
17. Automated tests cover catalog generation from skill source, README and docs catalog freshness, required docs page content/sections, canonical link/route rendering, and static build output including all pages and internal links.
18. The Alchemy stack defines the docs site deployment for `skills.dierkens.dev` using `Cloudflare.Website.EffectUI` and exposes a clear deployable output/URL; stack configuration can be typechecked or validated locally without deploying.
19. Live deployment, Cloudflare resource creation, and DNS changes are not run by automated tests or CI during implementation; deployment is a documented manual/approval-gated command using a user-provided Alchemy profile/credentials.
20. Node policy is uniform and truthful: `package.json` `engines.node` is raised to `>=24.11.1` to match Alchemy and the repository/docs tooling, README and contributor docs state `24.11.1+` for repository setup/docs/deploy, and shipped skill script documentation retains its Node 22+ runtime prerequisite.
21. No changes are made to the separate `dierkens.dev` repository; README and docs site provide a link-out URL suitable for the main site to reference later.
22. Documentation covers how to run the site locally, regenerate the catalog, build the site, configure the canonical URL, and deploy with Alchemy, including credential prerequisites and rollback behavior.
23. The site and README contain no unsupported claims about harness testing, live deployment, or generated content; deployment status and unverified credentials are described honestly.

## Acceptance criteria

- [ ] `pnpm docs:build` exits 0 and writes static HTML for landing, Getting started, Skills catalog, Workflow & gates, Reference, and FAQ pages, with no Cloudflare/network credentials required.
- [ ] Built output is produced with Effect UI from the root `effect` 4.2.1 dependency and Vite static prerender; no Astro Starlight or second docs framework dependency or config is added.
- [ ] Built HTML for every required page contains shared navigation links to the other required pages, and links to internal repo docs use configured GitHub repository URLs that resolve from the canonical site rather than broken relative `docs/` paths.
- [ ] A local docs dev/preview command exists and is documented; page content is readable without a backend service.
- [ ] Canonical site URL `https://skills.dierkens.dev`, base `/`, and the GitHub docs link base come from one shared config, and README links to the canonical URL.
- [ ] Landing page renders purpose, Quick/Full route summary, quickstart call to action, and links to Getting started and Skills in built HTML.
- [ ] Getting started page includes prerequisites, clone/install/link/check commands, target flags table, project scope, and success checks in built HTML.
- [ ] Skills catalog page is generated from `skills/**/SKILL.md`, grouped by bucket, shows all 15 currently shipped skill IDs with invocation and descriptions, and includes source links.
- [ ] Workflow & gates page includes Quick/Full routes, escalation triggers, H1-H5 gates, artifact challenges, verification/review, and evidence/report concepts matching current `docs/SDLC.md` and ADR 0018.
- [ ] Reference page includes CLI commands, bucket/layout explanation, and links to PLAN, SDLC, ADRs, measurement, evals, and risks.
- [ ] FAQ/troubleshooting page includes link freshness/repair, collision handling, harness compatibility, and route choice questions with success checks.
- [ ] One generator produces README catalog and docs catalog data from skill source; tests verify both outputs equal current `skills/**/SKILL.md` data and fail on drift.
- [ ] README includes positioning, prerequisites, clone/install/link/check quickstart, generated skill catalog, docs-site URL, route/gate summary, install targets/commands, docs map, development commands, and MIT license, with no hand-maintained catalog drift.
- [ ] Docs site source and generator code pass `pnpm lint`, `pnpm typecheck`, and `pnpm check` with no lint disable escape hatches.
- [ ] `pnpm check` runs docs build plus catalog freshness and fails when a required docs page is missing/broken or a generated catalog becomes stale; CI uses the same command on Node 24.
- [ ] Automated tests assert required page content, all built pages and internal links exist, catalog covers every shipped skill, and test fixtures do not depend on real home directories or network.
- [ ] Alchemy stack file/config declares `Cloudflare.Website.EffectUI` for the docs deployment with custom domain `skills.dierkens.dev`, exports a deployable URL/output, and passes local config/type checks without applying cloud changes.
- [ ] No tests or CI steps run `alchemy deploy`, create Cloudflare resources, or change DNS; deploy documentation names the credential prerequisite and manual command.
- [ ] `package.json` `engines.node` is `>=24.11.1`, README and contributor docs state Node `24.11.1+` for repo/docs/deploy setup, and shipped skill script docs retain their Node 22+ runtime prerequisite.
- [ ] No files or configuration are changed in the separate `dierkens.dev` repo, and README/site expose the canonical link-out URL.
- [ ] README or docs explain local docs dev, catalog regeneration, site build, canonical URL config, deploy/rollback steps, and unverified credentials/status honestly.

## Non-goals

- No live Cloudflare deployment, DNS record changes, or `skills.dierkens.dev` cutover until explicitly approved later with credentials.
- No changes to the `dierkens.dev` repository; linking out from the main site is a later action.
- No Astro Starlight or second docs framework; Effect UI + Vite is the selected implementation.
- No copying full internal PLAN, SDLC, ADR, measurement, or report history onto the public site; reference pages link to owning docs.
- No analytics, search service, newsletter, auth, comments, or telemetry.
- No new workspace/package boundary unless forced by a blocker and routed through H5; site tooling stays compatible with the root package model.
- No public skill distribution, npm package, release workflow, or marketplace install changes in this slice.
- No Python-specific tooling or unrelated repository cleanup.

## Decisions

- **Effect UI + Vite static prerender.** Confirmed by user interview and supported by installed `effect` 4.2.1 Effect UI HTML/server/Markdown modules and existing strict tsconfig; static output keeps Alchemy deployment replaceable and testable without credentials.
- **Alchemy stack prepared, live deploy deferred.** The stack target is Cloudflare and `skills.dierkens.dev`, but implementation validates build/config locally and does not deploy or change DNS without explicit later approval.
- **Canonical domain, internal doc links, and link-out.** `https://skills.dierkens.dev` with root base `/` is the canonical URL, centralized with a GitHub repository URL helper; site links to internal repo docs use those GitHub blob URLs, README links locally and to the canonical site, and `dierkens.dev` is untouched except for a later manual link-out.
- **Focused public content, not internal docs mirror.** Landing, Getting started, generated Skills catalog, Workflow & gates, Reference, and FAQ/troubleshooting are the initial site scope; deeper docs stay in `docs/` and are linked through configured GitHub repo URLs.
- **One generated catalog source.** A deterministic generator reads `skills/**/SKILL.md` and feeds README and docs catalog outputs; `pnpm check` enforces freshness and docs build so content cannot silently drift.
- **Check integration.** Docs site build and catalog freshness join existing `pnpm check`/CI; deployment remains separate and approval-gated.
- **Root package compatibility and Node prerequisite.** Site and deploy tooling prefer the existing single root package shape; `package.json` `engines.node` is raised to `>=24.11.1` to match Alchemy and repository/docs tooling, while installed skill scripts keep their documented Node 22+ runtime requirement.
- **Alchemy resource.** The deploy stack uses `Cloudflare.Website.EffectUI` with the docs site as its root and custom domain `skills.dierkens.dev`; local validation checks the config and outputs without deploying.
- **README remains standalone.** README includes a complete quickstart, route/gate summary, generated catalog, and docs map while handing detailed guides to the docs site.

## Open questions

None. User interview settled stack (Effect UI + Alchemy), deploy scope (prepared stack with live deploy deferred), content scope (focused public site plus README), check integration (catalog freshness and docs build in `pnpm check`), and domain/link-out (`skills.dierkens.dev` with root base and no `dierkens.dev` changes). Credentials and actual deploy remain deferred operational prerequisites.

## Risks and rollback

- **Effect UI public-preview API changes or SSG friction.** Mitigate with a minimal Vite prerender setup, focused page components, and build tests; if a required page cannot be produced with Effect UI, stop and escalate to H-Escalate rather than silently swapping frameworks.
- **Alchemy beta config or Node requirement drift.** Keep stack code isolated, validate configuration locally without applying, document Node `24.11.1+` for deploy, and leave static build output deployable by other means as fallback.
- **Generated catalog or README drift.** One generator plus freshness tests and `pnpm check` detection prevent manual edits from passing CI.
- **Stale public content versus internal docs.** Write concise summaries with links to owning docs, test required page sections and route terms, and update docs alongside SDLC changes.
- **Accidental cloud deployment during tests.** No `alchemy deploy` in tests or CI; no credentials in repo; deployment requires explicit manual command and approval.
- **Rollback:** revert the site/build/README/docs changes on the feature branch and remove the Alchemy stack; no production deploy occurs during implementation, and any later deploy can be destroyed/reset through Alchemy with explicit approval. README edits are reversible text changes.
