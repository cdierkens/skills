# TODO

Live tracker for the skills library. Options, tradeoffs, and recommendations live in [docs/PLAN.md](docs/PLAN.md).

Last updated: 2027-01-01

## Now

The docs site and README slice is implemented and merged: PR #30 added the generated skill catalog and public README for issue #27; PR #31 added the Effect UI static docs site and check integration for issue #28; PR #32 added the Alchemy Cloudflare.Website.EffectUI stack and deploy/rollback documentation for skills.dierkens.dev. The docs site was deployed to Cloudflare on 2026-12-20 at https://skills.dierkens.dev with `pnpm exec alchemy deploy --stage prod --yes`. Earlier SDLC work remains: PR #5 records stage map and human gates in `docs/SDLC.md`, PR #6 adds `challenge-artifact` and `discover`, PR #7 adds `document` and `write-plan`, PR #8 adds `verify-change` and `integrate-change`, and PR #9 adds `update-knowledge`. The older skill PRs are merged too: PR #10 adds the `setup-repo` AGENTS.md pointer, PR #11 adds `limited-comments`, and PR #12 adds `audit-skills`. OpenCode v2.6.6 model-invoked discovery and the `limited-comments` trigger were smoke-tested with `opencode-go`; other harnesses remain unverified for R16. Next: smoke-test discovery in other accessible harnesses. Risks R11 through R21 are tracked.

## SDLC map

Current map is the eight-stage SDLC in [docs/SDLC.md](docs/SDLC.md) and ADR 0019.

- [x] Write the high-level stage map, adversarial checks, decision overviews, and borrowed patterns
- [x] Build `discover` with ranked candidates and backlog ticket capture
- [x] Build `write-plan` with design-tree grilling, GLOSSARY/ADR writes, and confidence check
- [x] Build `write-spec` as a mechanical code-change spec with test cases
- [x] Build `implement-ticket` with tests-first TDD from the approved spec
- [x] Build `review-change` with four default lenses and a judge
- [x] Build `verify-change` validation and manual QA tracking
- [x] Build `release-change` with repo release contract and readiness check
- [x] Build `production-follow-up` with signals, rollout, flags, and closure
- [x] Retire `document`, `split-tickets`, `integrate-change`, and `update-knowledge`
- [x] Add required stage labels and `blocked` label to setup-repo config and label sync (ADR 0020)
- [x] Add SDLC traceability matrix and behavioral smoke eval report
- [ ] Build an automated LLM eval runner for the full scenario suite
- [ ] Add generated artifact indexes and structured report contract copies

## Effect guardrails

- [x] Port PokeDojo's type-checked ESLint stack and Effect rules
- [x] Block raw try/catch, throw, Promise wrappers, silent recovery, sync Schema decoders, type assertions, console, process.exit, and Node fs/child_process imports in app code
- [x] Refactor core, CLI, skill scripts, and tests to use Effect services and typed errors
- [x] Add `engineering/effect-preflight` skill and eval scenarios
- [x] Add mandatory Effect rules to `AGENTS.md` and record ADR 0010
- [x] Pin TypeScript to 6.x for typescript-eslint compatibility and log R20

## Decision log

| # | Decision | Status | Choice |
| --- | --- | --- | --- |
| 1 | Canonical source layout | accepted 2026-12-19 | Bucketed `skills/<bucket>/<id>/SKILL.md`; buckets `bootstrap`, `sdlc`, `engineering`, `meta`; placement test and split-when-straddling rule |
| 2 | Shipped boundary and lifecycle of drafts and retired skills | accepted 2026-12-19 | `skills/` is install-safe with promoted buckets only. `drafts/` and `deprecated/` live at repo root. Tooling reads `skills/` only. Risk R1 logged. |
| 3 | Script build and commit model | accepted 2026-12-19 | TS source and tests in `src/skill-scripts/`; tsdown bundles effect and helpers into committed `scripts/<name>.mjs` in skill folders; CI checks bundle freshness and path mappings |
| 4 | Tooling shape | accepted 2026-12-19 | Single root package; thin `src/cli.ts` and `src/commands/` over `src/core/` with repo root and home injected as services. Monorepo split triggers recorded in PLAN. |
| 5 | v0 install targets | accepted 2026-12-19 | Symlink per skill ID. Defaults `~/.claude/skills` and `~/.agents/skills`; optional native targets opencode, copilot, cursor, gemini, codex-legacy via `--target` or `--all-targets`. Project scope uses local equivalents. |
| 6 | Evals and measurement core | accepted 2026-12-19 | Stats-ready core: Effect Schema contracts for runtime handoff reports, eval scenarios, and experiments; tested stats helpers for per-scenario aggregation, paired differences, CIs, and power; scenarios at `evals/<id>/scenarios.json` (3+ per promoted skill); experiments under `evals/<id>/experiments/`; no LLM runner in v0 |
| 7 | License | accepted 2026-12-19 | MIT |
| 8 | GitHub governance | accepted 2026-12-19 | Trunk-based `main` with required CI; short-lived branches and PRs with squash merge; GitHub Issues with `bug`, `idea`, `skill` labels; ADRs for structure; dogfood SDLC skills; defer versions and tags |
| 9 | Code management and issue tracking | accepted 2026-12-19 | GitHub for code; GitHub Issues via a tracker adapter over `gh`; per-repo `docs/agents/issue-tracker.md` config; skills express tracker operations; `gh` is a checked runtime prerequisite behind an injected command runner; local Markdown next, other trackers on demand |
| 10 | Effect guardrails and lint | accepted 2026-12-19 | Port PokeDojo's type-checked ESLint stack; block escape hatches with `no-restricted-syntax` and import rules; require Effect services, typed errors, Schema Effect decoding, and Console; add `effect-preflight` skill; pin TypeScript 6.x |
| 11 | Ticket tracking hardening | accepted 2026-12-19 | Self-host tracker config, issue and PR templates, and labels. Adapter adds label list/create/ensure. `ensure-labels` previews by default and creates only missing labels on `--apply` without overwriting existing ones. See ADR 0011. |
| 12 | SDLC stage skills and artifacts | accepted 2026-12-19 | Four small skills: `write-spec`, `split-tickets`, `implement-ticket`, `review-change`. Specs live in `docs/specs/`; tickets live in GitHub Issues only. Stage-owned boundaries, explicit approval gates, and unattended-run behavior. See ADR 0012. |
| 13 | Challenge artifact and discovery stage | accepted 2026-12-19; cap and stage details superseded in part 2026-12-20 by #21 | One generic `challenge-artifact` skill with per-artifact checklists. Older brief/ticket/knowledge checklists and H1 flow were replaced by the current discovery, plan, spec, and release checklists; current consecutive `revise` cap is 3 rounds and discovery creates backlog tickets. See ADR 0013 and ADR 0019. |
| 14 | Document and plan stage skills | accepted 2026-12-19 | `document` requires an active discovery with H1 selection, writes `docs/briefs/YYYY-MM-DD-<slug>.md` with cited current state, applies routine non-durable current-state fixes, and routes durable decisions/terms to H5 with exact proposed edits. `write-plan` requires an active spec and active brief when present, writes `docs/plans/YYYY-MM-DD-<slug>.md` with tracer-bullet vertical slices, verification commands, docs updates, dependencies, and rollback, then leaves `draft` until a fresh `challenge-artifact` plan pass sets `active`. `split-tickets` requires the challenge-passed active plan and active spec, and plan and tickets share H3. See ADR 0014. |
| 15 | Verify and integrate stage skills | accepted 2026-12-19 | `verify-change` runs exact required repo commands on a clean checkout with matching PR/branch HEAD (ignoring `docs/reports/*.report.json`), records exit codes and outcomes, maps every acceptance criterion pass/fail/not_run, records full `head-match` SHA, and writes `docs/reports/verify-change-<subject-slug>.report.json` with defined `verify.*` metrics. `review-change` propagates a present verification report as `verification-gate`. `integrate-change` requires tracker config, explicit H4 approval from trusted request/handoff, latest review report pass/proceed with head match, passing verification gate, resolved or explicitly waived review human-review/open-question gates, green required checks from known names, mergeable clean PR, and configured operations; merges once via `gh pr merge <number> --squash --delete-branch --match-head-commit <reviewed-sha>`, verifies `state: MERGED`, `mergedAt`, `mergeCommit.oid`, `headRefOid` equal to reviewed SHA, and closed `closingIssuesReferences`/explicitly approved issues, and writes `docs/reports/integrate-change-<subject-slug>.report.json` with `integrate.*` metrics. Tracker config adds match-head merge operation and PR state fields. See ADR 0015. |
| 16 | Update knowledge stage and checklist | accepted 2026-12-19 | `update-knowledge` requires verified merged-change evidence, writes `docs/knowledge/YYYY-MM-DD-<slug>.md` (`draft` then `active`), applies cited routine current-state doc/eval updates in place, routes durable decision, architecture, glossary, and ADR supersession changes through H5 with exact targets and proposed text, never rewrites dated records or accepted ADR bodies, and writes `docs/reports/update-knowledge-YYYY-MM-DD-<slug>.report.json` with `knowledge.*` metrics. `challenge-artifact` adds the `knowledge` checklist and infers `docs/knowledge/` records with the dated stem as key. Handoff from `integrate-change` completes the SDLC stage chain. See ADR 0016. |
| 17 | Discovery pattern matching | accepted 2026-12-19 | `discover` frames the product category and audits 2 to 5 comparable public products when available, recording URLs, access dates, table stakes, strengths, gaps, non-examples, differentiation, and untrusted web safety in `references/pattern-matching.md`. Adds the `pattern-matching` report check, `discover.comparables` metric, and `discovery-patterns` challenge check; records not-applicable or unavailable sources instead of inventing competitor evidence. See ADR 0017. |
| 18 | Right-sized routes and operational authority | accepted 2026-12-20; routes superseded 2026-12-20 by #21 | Quick and Full routes are superseded by the eight-stage SDLC and conditional depth in ADR 0019. Branch, worktree, and local commit authority remain in the current work mechanics. See ADR 0018 and ADR 0019. |
| 19 | Docs site and Cloudflare deploy preparation | accepted 2026-12-20 | Public docs use Effect UI + Vite static prerender under `site/` with centralized canonical/GitHub link config, shared navigation, generated catalog data, and standalone README. `alchemy.run.ts` and `site/src/deploy-config.ts` prepare a `Cloudflare.Website.EffectUI` stack for `site/` at `skills.dierkens.dev` with a `url` output. Live deploy and DNS changes remain explicit, credentialed, approval-gated manual operations; no test or CI invokes deploy. |
| 21 | Personal SDLC with grilling, lenses, and confidence | accepted 2026-12-20 | Replace the previous staged SDLC with eight stages: discover and capture, plan with design-tree grilling and in-session glossary/ADR writes, mechanical spec, TDD implementation, multi-lens review with a judge, other validation, repo-specific release, and production follow-up. Tickets are the unit and gate record. Decision overviews are plain language. Fresh checks return verdict and confidence; low confidence, missing audits, blocked checks, and product or hard-to-reverse decisions escalate. Fix-and-check rounds cap at 3. See ADR 0019. |
| 22 | No auto-close on merge and required stage labels | accepted 2026-12-20 | Pull requests reference tickets without closing keywords; only production-follow-up closes tickets after pass or explicit risk acceptance with CLOSED readback. Required label keys include blocked and all seven stage keys; setup-repo reports missing config keys as blocking remediation and label sync treats required labels as desired state. See ADR 0020. |
| 23 | Substantive decision overviews at human gates | accepted 2026-12-25 | Decision overviews at gates and escalations are self-contained, plain-language, one-screen briefs with situation, what the artifact does, tradeoffs and risks, recommendation and options with costs, check coverage, an explicit read-depth line, consequences, artifact-first links, and the exact question and reply choices; planning round questions stay compact; ReportSchema v1 is unchanged. See ADR 0022. |
| 24 | Periodic architecture audit skill | accepted 2026-12-25 | `audit-architecture` audits managed projects on five axes with static read-only evidence, writes `docs/audits/YYYY-MM-DD-<slug>.md` and an `architecture.*` report, gates selection and ticket capture behind a fresh `challenge-artifact` `audit` checklist check, redacts secrets, confines scope to declared and confirmed targets, and creates backlog tickets only after human selection. `docs/agents/managed-projects.md` is a skill-owned optional config. See ADR 0023. |
| 25 | Ticket-hosted SDLC stage record | accepted 2026-12-30 | Stage record core, `pnpm dev sdlc status/check/record`, route-sdlc skill, PR gate, and stage skill updates. Tickets host hidden JSON state with mirrored labels, evidence hashes, heads, waivers, and worktree state; no local database. See ADR 0025. |
| 26 | UI health audit skill | accepted 2026-12-31 | `audit-ui` statically measures primitive reuse, story and state coverage, token and style drift, override surface, and guardrail counts, writes dated `ui.*` audit and ReportSchema report artifacts, uses optional `docs/agents/ui-audit.md` config with whole-config validation, and stays separate from `audit-architecture` ranking, tickets, and challenge gates. See ADR 0026. |
| 27 | Parser-backed UI audit scanner | accepted 2027-01-01 | `audit-ui` replaces its hand-written lexical scanner with parse-only TypeScript compiler API and `@vue/compiler-sfc` AST analysis bundled into the self-contained skill script, keeps public contracts and metric families, treats parse errors and unsupported Vue blocks as combined evidence-gap partial outcomes, and records R9-6/R9-8/R9-9 fixes. See ADR 0027. |

## Research and constraints

- [x] Read the Anthropic skill guide and skill authoring best practices
- [x] Read OpenCode skills documentation
- [x] Read Copilot Studio skill creation docs
- [x] Inspect `mattpocock/skills` layout, manifests, scripts, and conventions
- [x] Verify local toolchain and current package versions (Effect, Vitest, tsdown)

## Decisions

- [x] Canonical source layout: `skills/<bucket>/<id>/SKILL.md`
- [x] Shipped boundary: `skills/` ships, `drafts/` and `deprecated/` live at repo root
- [x] Bucket names: `bootstrap`, `sdlc`, `engineering`, `meta`
- [x] Script model: TS source and tests under `src/skill-scripts/`, committed `.mjs` bundles under each skill's `scripts/`
- [x] Tooling shape: single root package with an Effect-based `skills` CLI
- [x] v0 install targets and symlink behavior
- [ ] Project-level bootstrap and vendoring layout (separate experiment once the vendor skill exists)
- [x] Evals and measurement core: stats-ready structured scenarios, experiments, runtime reports, and stats helpers
- [x] License: MIT
- [x] GitHub governance: trunk-based main, PRs with short-lived branches, issues, ADRs, no release ceremony yet

## Planning

- [x] List layout options and tradeoffs
- [x] Write recommended repo tree and skill anatomy
- [x] Define tooling MVP commands and validation rules
- [x] Record distribution paths and defer points
- [x] Review plan with Chris and resolve open decisions
- [x] Convert accepted decisions into ADRs under `docs/adr/`

## Scaffold

- [x] Initialize git repo
- [x] Add `package.json`, pnpm lockfile, `tsconfig.json`, Vitest and tsdown config
- [x] Add `AGENTS.md`, `README.md` skeleton, `.gitignore`, `LICENSE`
- [x] Add `src/cli.ts` with Effect and `validate`, `build`, `link`, `list`
- [x] Add modules for skill discovery, frontmatter parsing, script bundling, and install targets
- [x] Add `src/core/contracts/` Effect Schemas for reports, scenarios, and experiments
- [x] Add `src/core/stats/` helpers for per-scenario aggregation, paired differences, CIs, and power
- [x] Add `docs/MEASUREMENT.md` and `docs/EVALS.md` protocols
- [x] Add unit tests with `@effect/vitest`
- [x] Add first skill skeleton and verify build, link, validate
- [x] Add GitHub Actions CI running `pnpm check`

## First skills

- [x] Bootstrap skill: `setup-repo` initial GitHub tracker slice (gh check and issue-tracker config)
- [x] Bootstrap skill: expand `setup-repo` with label setup
- [x] Bootstrap skill: expand `setup-repo` with an `AGENTS.md` pointer
- [ ] Bootstrap skill: vendor upstream skills or repos with pinned source and provenance
- [x] Engineering rule skill: limited comments
- [x] Engineering rule skill: `effect-preflight` with lint-backed Effect guardrails
- [x] SDLC slice: `write-spec`, `split-tickets`, `implement-ticket`, `review-change`
- [x] Meta skill: `write-skill` initial version with acceptance scenarios
- [x] Meta skill: audit existing skills against layout, eval, and measurement rules

## Tracker and CLI dependencies

Accepted in ADR 0009. Risks R13 and R14 track untrusted tracker content and CLI drift.

- [x] Confirm GitHub Issues via `gh` as the default tracker and record an ADR
- [x] Define the per-repo tracker config convention (provider and supported operations)
- [x] Wrap `gh` calls in a tracker adapter with an injected command runner and fake tests
- [x] Add `gh` availability and auth checks plus setup guidance to the bootstrap setup skill
- [ ] Add a local Markdown tracker fallback for repos without GitHub
- [ ] Add a GitLab adapter only when a real target repo needs it
- [x] Add issue templates and labels once the repo is public

## Follow-ups from confidence review

- [x] Create a GitHub remote, push `feat/tracker-adapter-setup-repo`, verify CI on Node 24, then enable branch protection and short-lived branches (R15)
- [x] Smoke-test OpenCode model-invoked discovery and `limited-comments` trigger with `opencode-go` (R16)
- [ ] Smoke-test skill discovery in Claude Code, Codex, and one compatibility harness (R16)
- [ ] Decide whether agent work needs a narrower fine-grained `gh` token than the current auth (R18)
- [x] Decide how specs and tickets map onto GitHub Issues before building the SDLC skills

## Context and docs compaction (backlog)

Tracked as R11 and R12 in [docs/RISKS.md](docs/RISKS.md). Do not derail the initial scaffold for this.

- [x] Prototype a pointer-first doc map for skills, docs, and ADRs: catalog with one-line descriptions, TOC pointers, smallest-file navigation
- [ ] Measure context cost of shipped skills and docs, then set budgets
- [ ] Design ADR statuses and compaction: active-decisions summary, supersession links, archived history
- [ ] Add a periodic docs and ADR compaction workflow for long-running codebases

## Hardening and distribution

- [x] Add stats-ready eval scenarios for each promoted skill
- [x] Add README catalog generation
- [x] Document and add the direct skills CLI install path (`npx skills add cdierkens/skills`)
- [ ] Decide whether to add a native Claude plugin manifest or an OpenCode catalog
- [ ] Add release and tag workflow if distribution needs versions
- [ ] Add contribution guide and PR expectations once the repo is public
