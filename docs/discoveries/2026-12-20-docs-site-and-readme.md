---
title: Public docs site and README entry point
status: active
date: 2026-12-20
---

# Public docs site and README entry point

## Goal and constraints

The user asked for a docs site for this skills library plus a solid README, referencing Matt Pocock's skill setup page at `https://www.aihero.dev/skills-setup-matt-pocock-skills` (accessed 2026-12-20). They also suggested considering Alchemy to manage deployment and Effect UI for the docs site, and mentioned hosting could be `skills.dierkens.dev`, the main `dierkens.dev` site, or simply linking out. They confirmed a full planning session should happen before implementation and that installing packages to evaluate options during planning is acceptable.

Constraints: the repository is public at `https://github.com/cdierkens/skills` with no configured homepage. `docs/PLAN.md:243` requires catalogs and README tables to be generated from `skills/**/SKILL.md`, never hand-maintained. Root tooling is a single TypeScript/Effect package with `pnpm@11.9.0`, Node `>=22`, `effect` `^4.2.1`, strict TypeScript with `exactOptionalPropertyTypes`, and `pnpm check` as the required CI gate. Existing open PRs #10, #11, #12, and #2 are unrelated and excluded. Durable decisions and deployment credentials need explicit approval; this discovery creates no code, config, deploy, or tracker state.

## Signals observed

- Baseline `main` is `f48d0fe` after PR #26, the link freshness rollout. `pnpm check` passed 14 test files with 75 tests, 15 validated skills, and generated-bundle freshness. There are 0 open GitHub issues.
- `README.md` is 62 lines. It explains the library, Quick and Full routes, five human gates, repository layout, commands, link targets, and `pnpm dev link --check`. It has no prerequisites or clone/install quickstart, no skill catalog, no docs-site link, no consolidated docs map, no entry point for `docs/EVALS.md` or `docs/MEASUREMENT.md`, and no explanation of who the library is for. `README.md:5` already links `docs/adr/` and `docs/RISKS.md`, so the gap is not that those files are unreachable.
- The shipped library has 15 skills across four buckets: 12 `sdlc`, 1 `bootstrap`, 1 `engineering`, and 1 `meta`. `pnpm dev list --markdown` already renders a 15-row catalog table with relative links to every `SKILL.md`; `pnpm dev list --json` exposes id, bucket, invocation, description, and path. `docs/PLAN.md:173,243` says `list` feeds README/catalog generation and catalogs must be generated from skill source.
- Existing docs are substantial: `docs/SDLC.md` 312 lines, `docs/PLAN.md` 333 lines, 18 accepted ADRs, `docs/MEASUREMENT.md`, `docs/EVALS.md`, `docs/RISKS.md`, and many discovery/brief/spec/plan/report files. Public docs should route readers instead of copying internal process records.
- The repository has no site directory, docs framework config, Pages/Cloudflare deploy workflow, or homepage URL. `.github/workflows/ci.yml` runs only `pnpm check` on Node 24.
- Effect 4.2.1 already installed in this repo includes Effect UI HTML and server tooling: `node -e` imported `effect/ui/html/HtmlServerVite`, `effect/ui/html/HtmlServerHttp`, `effect/ui/html/MarkdownVite`, and `effect/ui/html` successfully; the launch example (`https://raw.githubusercontent.com/Effect-TS/effect/main/examples/ui/launch/vite.config.ts`, accessed 2026-12-20) and Effect UI introduction (`https://ui.effect.website/`, accessed 2026-12-20) show Vite prerendering and Markdown page support. Effect UI is explicitly public preview/experimental and requires the strict plus `exactOptionalPropertyTypes` settings this repo already has.
- Alchemy is at `2.0.0-beta.88` with `@alchemy.run/cloudflare` and `@alchemy.run/frontend-frameworks` at the same version (`pnpm view` on 2026-12-20). Its docs (`https://alchemy.run/getting-started`, `https://alchemy.run/cloudflare/frontend/effect-ui`, and `https://alchemy.run/cloudflare/frontend/static-site`, accessed 2026-12-20) provide `Cloudflare.Website.EffectUI` for SPAs/SSR/SSG and `Cloudflare.Website.StaticSite` for arbitrary static outputs, plus custom domains, stages, and deploy plans. Alchemy requires Node `24.11.1+`; local Node is `v26.5.0`, while CI pins Node 24 without an exact patch verified. Cloudflare account, zone, and credentials for this repo are unverified.
- The main `dierkens.dev` checkout is a separate monorepo (`/Users/chris/Code/Personal/dierkens.dev`) using its own workspace and apps; linking out avoids coupling this library's docs build to that repo.

## Pattern matching

Product category and user job: public documentation for a personal, multi-harness agent skills library. The job is to help a new reader understand what the library does, install and link it safely, choose the right workflow route, browse every available skill, and find reference or design details without reading the repository first.

- `https://www.aihero.dev/skills-setup-matt-pocock-skills` (accessed 2026-12-20; selected as the user's reference page). Observed sections: "What it does", "When to reach for it", "Prerequisites" with a writes/where table, "The three decisions" table, "Common questions" with bold FAQ questions, "It's working if" checklist, and "Where it fits" cross-links. It is a standalone personal-site article for one skill, with direct prose and concrete failure symptoms. Table stakes: clear problem and trigger, prerequisites, decisions, troubleshooting/FAQ, verification checklist, and cross-links. What works: task-focused headings, concrete tables, plain answers to repeated questions, and "It's working if" success checks. Gaps here: no equivalent public read of setup, skill catalog, workflow routes, or link-check success criteria. Do not copy: newsletter and promotional framing, or long single-post duplication of skill instructions. Differentiation: generated catalog from the real skill source, honest Quick/Full route model, and docs built with the same Effect stack as the tooling.
- `https://docs.bmad-method.org/start/how-bmad-works/` (accessed 2026-12-20; selected as a complete skill-library docs site benchmark). Observed: persistent docs sidebar with Start, Clarify, Plan, Build and verify, Learn and adjust, Agents, Existing codebases, Customize, and Reference; "How BMad Works" includes four activities, who does what, pick a route, the ticket tree, size and stakes, example app, and "You Make the Calls". Table stakes: site navigation, getting-started routes, terminology, examples, and reference sections. What works: routes by situation, explicit "ask the agent what's next", small tables, and clear "you make the calls" boundaries. Gaps here: this library has no public docs site, route picker, or glossary page separate from internal `docs/SDLC.md`. Do not copy: enterprise and organizational sign-off sprawl, role/agent marketing, or huge module catalogs for a personal tool. Differentiation: one focused personal library with 15 skills, right-sized Quick/Full routes, and generated skill catalog.
- `https://github.com/obra/superpowers` (raw README accessed 2026-12-19; selected as the closest complete SDLC skill suite). Observed: table of contents, per-harness installation and update sections, "When Something Goes Wrong" diagnosing skill, "What's Inside" skill list, philosophy, contributing, license, and telemetry disclosure. Table stakes: installation per harness, workflow overview, skill list, troubleshooting, and license/telemetry transparency. What works: explicit per-harness install steps, a troubleshooting entry point, and a readable skill index. Gaps here: README carries the whole onboarding burden and this library has no troubleshooting or docs-site entry. Do not copy: the very long per-harness matrix or telemetry companion section. Differentiation: one local `link` command, generated catalog, and a compact README that hands off to docs.
- `https://github.com/anthropics/skills` (raw README accessed 2026-12-19; selected as the official skill-format reference library). Observed: skill definition, repository layout with `skills`, `spec`, and `template` folders, install through Claude plugin marketplace and API, a minimal frontmatter example, and partner links. Table stakes: skill folder concept, name/description frontmatter, examples, and license. What works: minimal frontmatter example and obvious spec/template pointers. Gaps here: no user-facing setup path for this library's own workflow and no route from README to design or evaluation docs. Do not copy: the broad demo and partner catalog or API packaging not needed for personal use. Differentiation: opinionated personal SDLC workflow, evidence and gate model, and a reproducible local CLI.
- `https://github.com/vercel-labs/skills` (raw README accessed 2026-12-19; selected as the CLI docs and README benchmark). Observed: quick start command block, command table with links to detailed docs, lockfile format explanation with test vectors, supported agents, troubleshooting/docs links, and telemetry opt-out. Table stakes: copyable quick start, command reference, install targets, and clear docs links. What works: small command table and separate detailed docs; explicit opt-out and limits. Gaps here: this library only has README commands and internal docs, with no public docs pages for commands, installation targets, or the Quick/Full workflow. Do not copy: 79-agent support matrix, lockfile internals in README, or default telemetry. Differentiation: personal SDLC methodology, few focused commands, and built-in link freshness check.

Cross-comparable table stakes: a quickstart with prerequisites, copyable install commands, clear trigger/use cases, a browsable skill or feature catalog, route or decision tables, troubleshooting or "it's working if" checks, and links to deeper reference docs. What works across them: a short README as landing page plus a deeper docs site for navigation and reference. Non-examples: enterprise sales/process sprawl, broad demo galleries, and giant harness matrices in the README. Pages not audited: live interactive behavior, login-gated or script-rendered pages, individual skill pages beyond the ones named, pricing/newsletter pages, and issue trackers.

## Candidates

### 1. Public docs site built with Effect UI and deployed with Alchemy, plus README overhaul

- **Outcome:** A public docs site (default `skills.dierkens.dev`, base/config configurable for another host) with a landing page, install and link guide, generated skill catalog from `skills/**/SKILL.md`, Quick/Full workflow and gate pages, CLI/reference pages, and links to ADRs/measurement/evals; README becomes a concise, accurate landing page with prerequisites, quickstart, generated catalog, documentation links, and license. Deployment is managed as an Effect stack with Alchemy, while the main `dierkens.dev` site can simply link out.
- **Evidence:** User request 2026-12-20 with Matt page reference and Alchemy/Effect UI suggestions; current README 62 lines lacking prerequisites, catalog, docs link, and audience; public repo `cdierkens/skills` with empty homepage; 15 skills with machine-readable frontmatter and existing `pnpm dev list --markdown`; `docs/PLAN.md:243` generated-catalog rule; installed Effect 4.2.1 exposes Effect UI HTML/SSG/Markdown tooling; Alchemy docs list `Cloudflare.Website.EffectUI` and `StaticSite` with domains and stages; local Node 26.5.0 satisfies Alchemy Node 24.11.1+.
- **Impact:** high. Creates the public entry point for humans and agents to understand, install, and browse the library; aligns docs infrastructure with the repo's Effect stack and gives a concrete deployment path.
- **Confidence:** medium. User direction, repo gaps, and package feasibility are verified. Cloudflare account/zone credentials, exact domain choice, Effect UI public-preview stability, and Alchemy beta deployment behavior are unverified.
- **Effort:** large. Adds site source/build config, content pages, generated catalog integration, README rewrite, docs update, deploy stack/workflow, and tests/checks for docs build and catalog drift.
- **Risk:** medium. Experimental Effect UI APIs and Alchemy beta could create maintenance or deploy surprises; generating catalog at build can fail if source changes; deployment touches Cloudflare and DNS. Fallback to static GitHub Pages/Starlight limits scope if needed.
- **Reversibility:** reversible for site content and deploy stack; custom DNS changes are easy to point back, and an unmerged deploy affects only a new subdomain.
- **Unknowns:** whether Cloudflare is the chosen host and `skills.dierkens.dev` is the target; whether to deploy via Alchemy now or only commit the stack for later; whether Effect UI SSG complexity is worth it versus a conventional docs generator; exact CI Node 24 compatibility with Alchemy; how much content belongs on the site versus linking to repo docs.
- **What would change the ranking:** if the user prefers stable, minimal-maintenance docs tooling over dogfooding Effect UI/Alchemy, candidate 3 rises; if Cloudflare access is unavailable or out of scope, this drops to a static-site or README-first path; if a docs site is needed immediately, README-first candidate 2 can ship first.

### 2. README overhaul and generated skill catalog first, defer the docs site

- **Outcome:** A polished README that explains who the library is for, prerequisites, clone/install/link quickstart, `link --check` verification, Quick/Full routes, a generated skill catalog, bucket layout, documentation map, development commands, and license; readers get a complete landing page before a public site exists.
- **Evidence:** Current README is 62 lines and lacks prerequisites, clone quickstart, skill catalog, and docs map; `pnpm dev list --markdown` already emits the 15-row catalog; `TODO.md:146` keeps README catalog generation open; `docs/PLAN.md:243` says catalogs and README tables must be generated from skill source; pilot site has no config or deploy path yet.
- **Impact:** medium to high. Improves first impression and install success quickly with no hosting dependency, and creates content that can feed the later docs site.
- **Confidence:** high. Gaps and available list output are directly verified; README polish is low-risk.
- **Effort:** small to medium. Rewrite README, add generated catalog marker/test or generator, and link existing docs.
- **Risk:** low. Markdown-only change with easy review; catalog can drift if generation is not checked.
- **Reversibility:** reversible. Text edits can be revised or replaced by later docs content.
- **Unknowns:** whether README should link to a future docs URL before deployment exists; whether to add a `readme` generator command now or keep `list --markdown` manual.
- **What would change the ranking:** if the user wants one cohesive public launch rather than incremental docs work, candidate 1 stays first; if the docs site is uncertain or delayed, this becomes the immediate step.

### 3. Docs site with Astro Starlight on GitHub Pages

- **Outcome:** Same public documentation content and README handoff, implemented with an established docs framework and deployed by GitHub Pages, avoiding Cloudflare credentials and experimental framework APIs.
- **Evidence:** `pnpm view` shows Astro 7.5.2 and Starlight 0.43.3 compatible with each other; GitHub Pages workflow needs no external account; current repo already has GitHub CI. The repo does not currently use Astro, and user suggested Effects/Alchemy, so this trades stack alignment for maturity.
- **Impact:** medium to high. Delivers a polished, low-maintenance docs site quickly without new infrastructure providers.
- **Confidence:** high. Starlight is mature and GitHub Pages deployment is standard; unverified custom-domain setup if `skills.dierkens.dev` is preferred.
- **Effort:** medium. Add Astro/Starlight dependency, author pages, build catalog, deploy workflow, README links.
- **Risk:** low. Adds a separate non-Effect toolchain and dependency weight; custom domain still needs DNS work.
- **Reversibility:** reversible.
- **Unknowns:** whether GitHub Pages custom domain or linking out is desired; whether user prefers Effect UI/Alchemy dogfooding enough to outweigh maturity.
- **What would change the ranking:** if the goal is fastest stable docs, this rises above candidate 1; if keeping the Effect stack is important, it stays below.

### 4. Publish the docs inside the main dierkens.dev site

- **Outcome:** A docs section on the existing `dierkens.dev` site, with this repo's README linking to it, sharing the personal site's navigation and domain.
- **Evidence:** Main `dierkens.dev` is a separate monorepo with apps/packages and its own root packages; this repo has no dependency on it. Matt's reference page lives inside a larger personal site (`aihero.dev`), showing that pattern can work. User said they are thinking about just linking out instead.
- **Impact:** medium. Avoids a new domain and keeps personal content together, but couples docs releases to another repo.
- **Confidence:** medium. The external repo exists and is structured as a site monorepo; its docs conventions, deployment, and ownership boundaries are not inspected in depth.
- **Effort:** medium to large. Cross-repo content pipeline or manual migration, shared navigation/styling, and coordination of releases across repos.
- **Risk:** medium. Cross-repo coupling and stale copies if docs live or generate in two places; harder to dogfood Effect UI/Alchemy in this repo.
- **Reversibility:** reversible, but moving content back after building in the other repo costs work.
- **Unknowns:** whether `dierkens.dev` uses Astro/other framework for docs, whether it should embed or link out, and who owns content updates.
- **What would change the ranking:** if the user wants docs on the main site and wants to maintain shared layout, this rises; if "just linking out" is preferred, it stays a distribution link rather than a candidate.

## Ranking

1. **Public docs site built with Effect UI and deployed with Alchemy, plus README overhaul.** Best fit for the user's explicit docs goal, Effect UI/Alchemy suggestion, existing Effect dependency, and reusable stack. The tradeoff is beta/experimental tooling and unverified Cloudflare/domain setup; plan should include a fallback and a standalone README slice.
2. **README overhaul and generated skill catalog first, defer the docs site.** Small, high-confidence improvement that also produces content reused by candidate 1. Worth doing first if the user wants immediate value before committing to a site stack.
3. **Docs site with Astro Starlight on GitHub Pages.** Mature and low-risk path with no Cloudflare dependency; loses the Effect dogfooding and Alchemy deployment the user expressed interest in.
4. **Publish the docs inside the main dierkens.dev site.** Good personal-brand cohesion if the goal is a shared site, but adds cross-repo coupling and is unnecessary if the user just links out.

## Duplicates and already-solved work

- Issue scan passed on 2026-12-20: `gh issue list --state open` returned 0 open issues. Open PRs #10, #11, #12, and #2 are unrelated and excluded.
- Existing README covers SDLC overview, commands, and `link --check`; not duplicate of the missing prerequisites, catalog, docs-site, and deep reference navigation.
- `TODO.md:146` keeps README catalog generation open, `TODO.md:138` keeps pointer-first doc map open, and `docs/PLAN.md:173,243` describes `list` as catalog input. This discovery directly intersects those items for public docs and README.
- Existing active/historical docs and recent PRs #25/#26 change workflow routes and link rollout; docs site must reflect current Quick/Full routes and link freshness behavior, not earlier internal docs.
- Prior discovery `docs/discoveries/2026-12-19-next-unit-after-idea-inbox.md` candidate 4 already proposed a pointer-first skill catalog and doc map, including README catalog generation. It was not selected and no catalog or docs-site implementation followed, so it is partial prior art for the README/catalog and doc-map pieces; this discovery extends it to public docs and the Effect/Alchemy site choice.
- No existing discovery, brief, spec, or plan addresses a public docs site, and no existing brief, spec, or plan addresses a README overhaul.

## Alternatives and non-goals

- Deploying to GitHub Pages with a plain static output instead of Alchemy/Cloudflare as a fallback path.
- Copying skill instructions into docs pages manually; the catalog and skill content should be generated or linked from source.
- Building a full product marketing site, newsletter, or community catalog; this remains a concise personal library docs site plus strong README.
- Moving skill messages, scheduled jobs, or agent configuration into the docs site; those are unrelated to the documentation goal.
- Migrating `dierkens.dev` site code into this repo or modifying the other repo during planning.

## Assumptions and open questions

- The immediate audience is the user plus occasional outside developers/agents who find the public GitHub repo; documentation should optimize clarity and installability over marketing growth.
- Effect UI and Alchemy are acceptable dependencies to evaluate and potentially ship because the user suggested them; if their beta status blocks a required page or deploy path, fallback to Starlight or static output is acceptable.
- Hosting can default to `skills.dierkens.dev` with configurable site URL/base path. Whether to deploy through Alchemy now, link from `dierkens.dev`, or only prepare the stack is open for the spec and H5/deploy decisions.
- Cloudflare account, zone, DNS, and profile credentials are unverified; deployment to a real domain requires an attended credential step and explicit approval.
- Open questions: none block ranking. Spec should settle docs site framework/deploy choice, page map, generated catalog strategy, domain/link-out decision, and whether README ships in the same slice.

## Selection

H1 selected candidate 1: Public docs site built with Effect UI and deployed with Alchemy, plus README overhaul, on 2026-12-20.
