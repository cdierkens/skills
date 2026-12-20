---
title: Public docs site and README entry point
status: active
date: 2026-12-20
---

# Public docs site and README entry point

## Selected discovery

`docs/discoveries/2026-12-20-docs-site-and-readme.md`, candidate 1: Public docs site built with Effect UI and deployed with Alchemy, plus README overhaul. H1 selected this candidate on 2026-12-20. The discovery challenge passed in round 2 at `docs/reports/challenge-artifact-discovery-2026-12-20-docs-site-and-readme-round-2.report.json`, and the brief challenge passed in round 2 at `docs/reports/challenge-artifact-brief-2026-12-20-docs-site-and-readme-round-2.report.json`.

## Problem and current state

The repository is public and has 15 shipped skills with substantial internal documentation, but it has no public docs site and its root README is only a compact internal orientation. A new visitor can see the Quick/Full route table and some commands, but cannot quickly learn prerequisites, clone and link the library, browse what each skill does, understand the H1-H5 and evidence model from a guided entry point, or find evals, measurement, and design docs in one place. The README links `docs/adr/` and `docs/RISKS.md`, while `docs/EVALS.md` and `docs/MEASUREMENT.md` have no README entry point and there is no consolidated docs map.

The user asked for a docs site plus a solid README, referencing Matt Pocock's skill setup page, and suggested evaluating Alchemy for deployment and Effect UI for the docs site. They mentioned hosting could be `skills.dierkens.dev`, the main `dierkens.dev` site, or simply linking out from the main site. This planning session is full route, so the docs site should include a clear public information architecture, a generated skill catalog sourced from `skills/**/SKILL.md`, a considered Build versus deploy split, and a path that can link out from `dierkens.dev` without coupling the two repos.

## Verified evidence

- Session request 2026-12-20: user asked for a docs site and solid README, referenced `https://www.aihero.dev/skills-setup-matt-pocock-skills`, suggested Alchemy for deploy and Effect UI for the site, mentioned `skills.dierkens.dev` or the main site, leaned toward linking out, and asked for a full planning session with package installs allowed for planning.
- `README.md:1-62` is 62 lines covering library summary, Quick/Full routes, gate table, layout, commands, link targets, `link --check`, and MIT license; it has no prerequisites, clone/install quickstart, skill catalog, docs-site URL, or consolidated docs map.
- `README.md:5` already links `docs/PLAN.md`, `docs/adr/`, `TODO.md`, and `docs/RISKS.md`; `docs/EVALS.md` and `docs/MEASUREMENT.md` are not linked from the README.
- `README.md:16` and `docs/SDLC.md` describe the right-sized Quick and Full routes and ADR 0018; public docs should match that model rather than older SDLC text.
- `README.md:34-58` lists layout and commands, including `pnpm dev link` and `pnpm dev link --check`, but does not show installation requirements, example harness targets, or a per-skill catalog.
- `pnpm dev list --markdown` on 2026-12-20 rendered a 15-row table with `ID`, `Bucket`, `Invocation`, and `Description` columns and relative links to every `skills/<bucket>/<id>/SKILL.md`; `pnpm dev list --json` exposes the same records as structured data.
- The shipped tree has 15 skills across 4 buckets: 12 `sdlc`, 1 `bootstrap`, 1 `engineering`, and 1 `meta`. `docs/PLAN.md:173,243` says `list` feeds README catalog generation and catalogs must be generated from `skills/**/SKILL.md`, never hand-maintained.
- `TODO.md:138` keeps a pointer-first doc map open, `TODO.md:146` keeps README catalog generation open, and the prior discovery `docs/discoveries/2026-12-19-next-unit-after-idea-inbox.md` candidate 4 proposed a pointer-first catalog/doc map that was not selected or built.
- Existing docs total substantial guidance: `docs/SDLC.md` 312 lines, `docs/PLAN.md` 333 lines, 18 accepted ADRs, `docs/MEASUREMENT.md`, `docs/EVALS.md`, `docs/RISKS.md`, plus dated discovery, brief, spec, plan, knowledge, and report artifacts.
- `package.json:8-25` declares `pnpm@11.9.0`, Node `>=22`, and scripts for `dev`, `skills`, `build`, `validate`, `list`, `link`, `test`, `lint`, `typecheck`, `check:generated`, and `check`; `package.json:27-40` includes `effect` `^4.2.1`, `@effect/platform-node` `^4.2.1`, `yaml`, and TypeScript 6.0.3.
- `tsconfig.json` sets `strict: true` and `exactOptionalPropertyTypes: true`, matching Effect UI's declared requirements.
- `node -e` import verification on 2026-12-20 succeeded for `effect/ui/html/HtmlServerVite` (`plugin`), `effect/ui/html/HtmlServerHttp` (`layerHttp`), `effect/ui/html/MarkdownVite` (`markdown`), and `effect/ui/html` exports using the installed `effect` 4.2.1.
- Effect UI's public introduction at `https://ui.effect.website/` (accessed 2026-12-20) calls it a public preview and shows Vite SSR/prerender + Markdown page support; its launch example `https://raw.githubusercontent.com/Effect-TS/effect/main/examples/ui/launch/vite.config.ts` (accessed 2026-12-20) uses `HtmlServerVite` and `MarkdownVite`.
- `pnpm view` on 2026-12-20 shows `alchemy` `2.0.0-beta.88`, `@alchemy.run/cloudflare` `2.0.0-beta.88`, and `@alchemy.run/frontend-frameworks` `2.0.0-beta.88`, with peer `effect ~4.2.0` and Vite `^7 || ^8`; Alchemy docs require Node `24.11.1+`, and local Node is `v26.5.0`.
- Alchemy docs at `https://alchemy.run/getting-started`, `https://alchemy.run/cloudflare/frontend/effect-ui`, and `https://alchemy.run/cloudflare/frontend/static-site` (accessed 2026-12-20) document `Cloudflare.Website.EffectUI` for SPA/SSR/SSG and `Cloudflare.Website.StaticSite` for arbitrary static build output, including domains, stages, local dev, and deploy plans.
- `pnpm view` on 2026-12-20 shows Astro `7.5.2` and `@astrojs/starlight` `0.43.3` compatible as a conventional fallback; this repo currently does not use Astro or Starlight.
- `.github/workflows/ci.yml` has one job on Node `24` that runs `pnpm install --frozen-lockfile` and `pnpm check`, with no Pages or Cloudflare deployment workflow.
- `pnpm check` on `main` at `f48d0fe` passed 14 test files with 75 tests, the ESLint rule test, building the CLI and 4 skill bundles, validating 15 skills, and generated-bundle freshness.
- GitHub repo `cdierkens/skills` is public with a description and empty homepage URL; 0 open issues; open PRs #10, #11, #12, and #2 are unrelated in-flight work.
- Matt Pocock's reference page (`https://www.aihero.dev/skills-setup-matt-pocock-skills`, accessed 2026-12-20) uses "What it does", "When to reach for it", a prerequisites table, a decisions table, "Common questions", an "It's working if" checklist, and cross-links on a personal site, with no multi-skill catalog or repo README handoff shown.
- The main `dierkens.dev` checkout is a separate monorepo with its own workspace, apps, packages, and lockfile; `skills.dierkens.dev` can be configured independently, and link-out avoids cross-repo build coupling.

## Callers, dependencies, and prior art

Callers are new visitors to the public GitHub repo, the maintainer returning after time away, and agents pointed at the docs URL or README. They need a quickstart that gets from zero to linked skills, a route by situation (Quick versus Full), a browsable catalog with invocation mode, and deeper reference routes for gates, reports, evals, measurement, ADRs, and risks.

The docs site depends on the existing `skills/**/SKILL.md` source and `list` command for catalog data. If Effect UI is chosen, it reuses the already installed `effect` 4.2.1 package with Vite and a static/prerender build; the sibling launch example demonstrates server prerender and Markdown content. If Alchemy is chosen for deploy, it adds a Cloudflare stack that depends on confirming account access, a DNS zone, and credentials for the target domain; none of those hosting credentials are verified in this repo. The site can remain a standalone build artifact if deployment is deferred. README and docs should link to the owning docs instead of copying long internal process records.

Prior art includes the README/catalog generation rule in `docs/PLAN.md:243`, the open pointer-first doc-map item in `TODO.md:138`, prior discovery candidate 4 for a skill catalog/doc map, and the existing `pnpm dev list --markdown` command. Matt's setup page shows the value of a concise "What it does / prerequisites / decisions / common questions / it's working if / where it fits" shape for skill help. BMAD docs show persistent navigation, route-by-situation tables, terminology, and reference sections; Superpowers shows per-harness install/troubleshooting and skill listing; Anthropic shows frontmatter/template basics; Vercel CLI docs show copyable command blocks and separate reference pages. None is a direct personal multi-harness SDLC library docs site.

## Constraints and accepted decisions

- `docs/PLAN.md:243` requires catalogs and README tables to be generated from `skills/**/SKILL.md`, never hand-maintained; `README.md` and site catalog should derive from skill source and avoid drift.
- ADR 0004 keeps this repository a single private root package with thin CLI commands over core modules; adding docs tooling must respect that boundary or explicitly justify a new package/workspace decision through H5.
- ADR 0005 keeps the v0 install model symlink-only and `link` local-only; docs should accurately explain `pnpm dev link`, `pnpm dev link --check`, target flags, and no automatic repair from check mode.
- ADR 0018 defines right-sized Quick/Full routes and operational authority; docs must avoid overstating permissions or describing the old always-full gate model.
- `AGENTS.md` requires TypeScript/Effect tooling, `@effect/vitest` tests, generated bundles committed from source, no em dashes in prose, and `main` green on short-lived branches with PRs.
- `pnpm check` is the CI gate on Node 24. Any docs build or deploy config must keep existing checks green or clearly separate deploy commands; CI compatibility with Alchemy's Node `24.11.1+` requirement needs verification.
- `package.json:9-11` declares Node `>=22`, while Alchemy requires Node `24.11.1+`. If docs or deploy scripts join the root package, either raise the documented engine/prerequisite floor to match or isolate deploy tooling so the library's existing Node `>=22` tooling contract remains accurate.
- Public docs and README should use relative or repository links where possible, avoid leaking personal home paths or secrets, and keep deployment credentials out of the repo.
- The user prefers the `skills.dierkens.dev` or main `dierkens.dev` hosting options but is leaning toward linking out; a standalone docs site with configurable domain/base path fits either path and avoids cross-repo coupling in this slice.
- Repo content is MIT licensed; public docs should include license and attribution and link to the repository.

## Unknowns and unverified claims

- Whether the docs site should use Effect UI + Vite for a static/prerendered site or use the already stable Astro/Starlight HTML output; Effect UI is marked public preview/experimental and the launch example is more complex than a typical docs theme.
- Whether Alchemy deployment should be implemented and run in this slice or only prepared for later; Cloudflare account, zone ownership for `dierkens.dev`, `skills.dierkens.dev` DNS, Alchemy profile credentials, and local/CI auth are not verified. DNS resolves `dierkens.dev` through Cloudflare nameservers and the sibling repo describes Cloudflare serving, but account access and credentials for this repo remain unverified.
- Whether `skills.dierkens.dev` is the final domain or the site will be linked from `dierkens.dev`; DNS and Cloudflare domain configuration are outside the repo and need user action.
- Exact CI Node 24 patch version with Alchemy's Node `24.11.1+` requirement is unverified; local Node is v26.5.0. The root `engines.node` floor of `>=22` also needs reconciling with any deploy tooling that requires `24.11.1+`.
- The exact public information architecture and page depth are undecided: landing, getting started, generated skill catalog, Quick/Full workflow, evidence/measurement, command reference, ADR/risk links, FAQ.
- Whether the generated catalog is built at docs build time, via an existing CLI command, or via a new `readme`/`docs` generator; README needs a sync strategy to avoid hand-maintained drift.
- Whether to include an AI/agent discovery page or a compact machine-readable skill index beyond the generated catalog; not required by the current request.
- No analytics, search, newsletter, or public package distribution requirements are stated.

## Current-state doc updates

`None`. The README accurately describes the current SDLC and commands but is incomplete for the new public docs role; the TODO and PLAN items for catalog generation and doc map remain open and accurate. No cited non-durable claim is false before implementation, and this brief does not edit docs, code, config, or tracker state.

## Durable changes (H5)

`None` changing accepted decisions. The chosen Effect UI/Alchemy docs implementation should respect ADR 0004 and ADR 0018; if planning concludes that a new workspace/package boundary, deployment architecture, or docs policy requires an ADR or glossary change, list the exact proposal for H5 before applying it. A new ADR for the docs site architecture can be captured after implementation through `update-knowledge` once facts are verified.

## Open questions

None blocking the brief. `write-spec` should settle with the user: Effect UI + Alchemy versus Astro Starlight fallback; whether Alchemy is built/deployed now or only prepped; target domain/link-out setup; public page map and content depth; generated catalog and README sync mechanism; whether README ships in the first slice; and how docs verification fits into `pnpm check`/CI.
