# Dierkens Agent Skills

Personal agent skills library and the tooling that keeps it installable.

For developers and agents who want a repeatable, evidence-backed way to plan, build, verify, and ship software with AI coding assistants. The library ships focused skills for an eight-stage SDLC plus an Effect-based CLI that validates, bundles, lists, and links them into local harness directories.

Public docs: [https://skills.dierkens.dev](https://skills.dierkens.dev).

## Prerequisites

- Node.js with npx and network access for direct installation through the `skills` CLI.
- Node.js 24.11.1 or newer (`>=24.11.1`) for repository tooling, docs, and deployment.
- pnpm 11.9.0, declared in `packageManager`.
- Git, plus `gh` 2.72.0 or newer when using GitHub tracker operations.
- Installed skill scripts keep their own Node.js 22 or newer runtime prerequisite. The higher Node floor applies to the repository, docs, and deploy tooling.

## Quickstart

### Install for use

Install the shipped skills without cloning this repository using the community `skills` CLI. This path needs Node.js with npx and network access.

```bash
npx skills add cdierkens/skills
npx skills add -g cdierkens/skills
npx skills add cdierkens/skills --list
```

Project installs are the default. With `-a opencode`, project installs write `./.agents/skills/` and global installs write `~/.agents/skills/`; with `-a claude-code`, the paths are `./.claude/skills/` and `~/.claude/skills/`. Other agents use their own CLI target directories. Project installs record source, commit, and content hash in `skills-lock.json`; global installs use the CLI's global lock.

Use `-a <agent>` to choose an agent, `--skill <name>` or `--skill '*'` to select skills, `--list` to preview available skills, and `--copy` to force copied files at every target instead of links. Single-target explicit installs (`-a opencode` or `-a claude-code`) write copied files into that agent's directory by default. Multi-target or detected-agent installs create canonical copies under `.agents/skills/` and symlink other target directories to them. The CLI detects installed agents when no agent is specified. Use `-y` only for trusted sources or automation because it skips all confirmation prompts, including security-risk warnings; without `-y`, critical security findings fail closed in non-interactive runs.

Manage installed skills with `npx skills list`, `npx skills check`, `npx skills update`, and `npx skills remove <skill>`. `list` and `remove` default to project scope; add `-g` for global installs (`npx skills list -g`, `npx skills remove -g <skill>`). `check` and `update` auto-detect scope when no flag is given: non-interactive runs use project scope when project skills exist and otherwise global, while interactive `update` prompts for scope. Use `-p` to force project scope or `-g` to force global scope (`npx skills check -p`, `npx skills check -g`, `npx skills update -p`, `npx skills update -g`).

The `skills` CLI sends anonymous usage telemetry by default. `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1` disable both anonymous telemetry and skills.sh security-audit requests. For a telemetry-only opt-out that keeps security audits enabled, pass `--no-telemetry` to `add`, `check`, `update`, or `remove`; `list` rejects `--no-telemetry` (listing performs no audit request), so use the environment variables or omit the flag for `list`.

As of 2026-12-21, this repository does not appear in skills.sh search; install directly from GitHub. Only OpenCode model-invoked discovery has been smoke-tested in this repository; other harnesses remain unverified (R16). See [docs/reports/manual-validation-skills-cli-install.md](docs/reports/manual-validation-skills-cli-install.md) for the tested CLI version and scope.

### Local development

Clone the repository, install dependencies, link the shipped skills into your harness directories, and check the result:

```bash
git clone https://github.com/cdierkens/skills.git
cd skills
pnpm install
pnpm dev link
pnpm dev link --check
pnpm dev worktree --check
pnpm dev validate
```

`pnpm dev link` creates one symlink per shipped skill ID in the default `claude` (`~/.claude/skills`) and `agents` (`~/.agents/skills`) targets. `pnpm dev link --check` is a local-only read-only diagnostic and is not run by `pnpm check` or CI. `pnpm dev worktree --check` is a local-only read-only worktree audit of the main checkout branch and dirt, the `.worktrees/` root or a literal `Worktree root: <relative-path>` override in `AGENTS.md`, linked worktrees, exact `docs/reports/*.report.json` report artifacts, and global shipped-skill links pointing into worktrees. Clean, dirty, locked, and merged worktree state and exact untracked report artifacts are informational and exit 0; off-default main checkout branch, tracked or unrelated dirt, invalid or unignored root, nonstandard, missing, or unreadable worktrees, unreadable link targets or shipped skills, and links into worktrees fail and exit 1. Read errors and usage errors go to stderr. It accepts `--target <name>` and is not run by `pnpm check` or CI. `pnpm dev worktree --create <branch>` creates and prepares a ticket worktree under the ignored root, copies gitignored files declared by literal `Worktree include: <relative-path>` lines in `AGENTS.md`, and runs the detected package-manager install, optional `codegen`, and optional `typecheck` baseline. `pnpm dev worktree --apply` repairs safe worktree drift, relinks worktree-bound shipped-skill links, and removes ancestor-merged clean worktrees. `pnpm dev worktree --remove <branch> --merged-head <sha>` removes a verified merged ticket worktree and its local branch after moving exact reports and relinking affected links. `pnpm dev sdlc status --ticket <n> [--json]` and `status --all [--json]` read the ticket-hosted stage record and warnings; `pnpm dev sdlc check --ticket <n> [--head <sha>] [--json]` and `check --pr <n> [--json]` validate gates and evidence; `pnpm dev sdlc record --ticket <n> [options]` creates or updates the record and mirrors stage labels. CI runs `pnpm dev sdlc check --pr <number>` on pull requests. The read-only `route-sdlc` skill routes tickets from the same status JSON.

Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release. Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main. Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing.

Run `pnpm dev validate` to validate skill files, frontmatter, links, eval scenarios, and script mappings.

## Skills

This catalog is generated from `skills/**/SKILL.md` by `pnpm dev catalog --write`; site catalog data also includes `deprecatedCount` from `deprecated/` discovery. Do not edit the block by hand. `pnpm check` runs `pnpm dev catalog --check` and fails when the README catalog or `site/src/generated/skills.json` drifts from skill source.

<!-- skill-catalog:start -->
| ID | Bucket | Invocation | Description |
| --- | --- | --- | --- |
| [`setup-repo`](skills/bootstrap/setup-repo/SKILL.md) | `bootstrap` | user-invoked | Set up a repo for agent work, including issue tracker config, tracker labels, an AGENTS.md pointer, a repo release contract, and GitHub CLI prerequisites. |
| [`effect-preflight`](skills/engineering/effect-preflight/SKILL.md) | `engineering` | model-invoked | Use before writing or editing any TypeScript file to enforce Effect 4 patterns and block escape hatches like try/catch, throw, Promise, sync Schema decoding, console, or type assertions. |
| [`limited-comments`](skills/engineering/limited-comments/SKILL.md) | `engineering` | model-invoked | Use when writing, editing, reviewing, or cleaning up code comments. Decides when a comment earns its place and when to delete it or replace it with clearer code. |
| [`audit-skills`](skills/meta/audit-skills/SKILL.md) | `meta` | user-invoked | Audit existing skills against the library's layout, eval, and measurement rules and write a structured audit report. |
| [`write-skill`](skills/meta/write-skill/SKILL.md) | `meta` | user-invoked | Create, revise, or audit a skill in this library. Use when adding a new skill, changing an existing skill's behavior, or checking one against the accepted layout and measurement rules. |
| [`audit-architecture`](skills/sdlc/audit-architecture/SKILL.md) | `sdlc` | user-invoked | Audit managed sites and web apps for architectural health and write an evidence-backed improvement backlog for human selection. |
| [`audit-ui`](skills/sdlc/audit-ui/SKILL.md) | `sdlc` | user-invoked | Audit one repository's UI health with deterministic static metrics for primitive reuse, story and state coverage, token and style drift, override surface, and guardrail counts, and write a dated audit and ReportSchema report. |
| [`challenge-artifact`](skills/sdlc/challenge-artifact/SKILL.md) | `sdlc` | model-invoked | Run an independent adversarial check on a discovery, plan, spec, audit, or release readiness before its human gate or next stage. Returns findings, a verdict, and a confidence score with tested evidence and missing audits. Use in a fresh context. Not for code review, fixing the artifact, or authorizing writes. |
| [`discover`](skills/sdlc/discover/SKILL.md) | `sdlc` | model-invoked | Rank evidence-backed candidates for the next unit of work with comparable-product pattern matching, present a human decision overview, and create backlog tickets for the selected candidates. Use when you do not know what to work on. Not for planning, implementation, or reviewing code. |
| [`idea-inbox`](skills/sdlc/idea-inbox/SKILL.md) | `sdlc` | model-invoked | Capture, validate, query, and triage repo ideas in IDEAS.md using the local ideas CLI. Use when adding an idea, checking inbox formatting, listing or searching ideas, showing an entry, or moving entries between Inbox, Next, Parked, and Done. Not for creating GitHub issues, tracking approved work, or writing project docs. |
| [`implement-ticket`](skills/sdlc/implement-ticket/SKILL.md) | `sdlc` | model-invoked | Implement an approved spec mechanically with TDD. Write failing tests from the spec first, then code to pass them. Use after spec approval. Not for planning, choosing behavior, writing the spec, or reviewing the diff. |
| [`production-follow-up`](skills/sdlc/production-follow-up/SKILL.md) | `sdlc` | model-invoked | Verify a released change in its real environment against success and health signals, track rollout and feature flag cleanup, open linked tickets for production issues, and close the ticket when follow-up passes or risk is accepted. Use after release-change. Not for implementing fixes or deploying. |
| [`release-change`](skills/sdlc/release-change/SKILL.md) | `sdlc` | model-invoked | Release a validated change using the repo release contract. Run the release-readiness check, stop for explicit human release approval, then merge, deploy or publish, and turn on flags as the repo requires. Use after validation passes. Not for implementing fixes, reviewing code, or production follow-up. |
| [`review-change`](skills/sdlc/review-change/SKILL.md) | `sdlc` | model-invoked | Run four default fresh-context review lenses against a change and hand their findings to a judge that sets severity from confidence and impact. Returns evidence-backed findings and one verdict. Use before validation and release. Not for implementing fixes, changing the spec, or merging. |
| [`route-sdlc`](skills/sdlc/route-sdlc/SKILL.md) | `sdlc` | user-invoked | Read-only SDLC status routing. Use when the user asks where a ticket stands, which stage skill to run next, whether a stage is blocked or overdue, or how to route a ticket through the SDLC. Never edits files, state, labels, or tracker data. |
| [`verify-change`](skills/sdlc/verify-change/SKILL.md) | `sdlc` | model-invoked | Validate the built result against the plan acceptance criteria through repository checks, acceptance and end-to-end tests, migration dry runs, and manual QA asks. Use after multi-lens review passes and before release. Not for code review, fixing failures, or deploying. |
| [`write-plan`](skills/sdlc/write-plan/SKILL.md) | `sdlc` | model-invoked | Plan behavior and systems for one ticket through design-tree grilling rounds, select task-surface planning lenses for UI, API, and data to inventory existing pieces and turn missing shared ones into early slices, capture settled terms and ADRs, run an adversarial confidence check, and stop for plan approval before spec. Use after a ticket is pulled into planning. Not for writing code, specs, or implementation. |
| [`write-spec`](skills/sdlc/write-spec/SKILL.md) | `sdlc` | model-invoked | Turn an approved plan into a mechanical code-change spec with concrete touchpoints, interfaces, data shapes, test cases, and verification commands. Stops on behavior or scope gaps instead of deciding them. Use after plan approval and before implementation. Not for planning, coding, or reviewing a diff. |
<!-- skill-catalog:end -->

## SDLC stages and gates

Delivery is a chain of stages that moves one ticket from discovery to production follow-up.

```text
discover/ticket -> plan -> spec -> implement -> multi-lens review -> other validation -> release -> production follow-up
```

- **Plan** is a behavior and systems thinking session: design-tree grilling rounds with recommended answers, task-surface planning lenses for UI, API, and data that inventory existing pieces and map missing shared ones to early slices, glossary terms in `GLOSSARY.md` and qualifying ADRs written during the session, and a human plan approval after a fresh confidence check.
- **Spec** turns the approved plan into a mechanical code-change plan with exact tests and verification commands. It stops on behavior gaps instead of deciding them. Human spec approval is separate from plan approval.
- **Implement** writes failing tests from the spec first, then code to pass them.
- **Multi-lens review** runs behavior and plan conformance, architecture and maintainability, tests and edge cases, and security and data safety lenses in fresh contexts. A judge dedupes findings and sets severity from confidence and impact. Accepted findings route through the spec before implementation and the fix loop caps at 3 rounds.
- **Other validation** runs commands, acceptance and end-to-end tests, migration dry runs, and manual QA asks recorded in the ticket.
- **Release** reads the repo's `docs/agents/release.md` contract, runs a release-readiness check, stops for human release approval, and performs merge, deploy, publish, and flag actions.
- **Production follow-up** verifies health and success signals, tracks rollout and flag cleanup, opens linked tickets for production issues, and closes the ticket when follow-up passes or risk is accepted.
- **Periodic architecture audits** run `audit-architecture` beside the stage chain across managed sites or web apps: static five-axis audit, cross-project comparison, fresh challenge check, and a human-selected improvement backlog that becomes backlog tickets only after selection.

Every stage emits a structured report under `docs/reports/` with evidence, findings, confidence, and missing audits. Adversarial checks at plan, spec, review/diff, release, and periodic audit gates return pass, revise, or blocked plus confidence; low confidence, missing audits, and blocked checks escalate to the human. Decision overviews at every gate or escalation are a self-contained, one-screen brief in plain language: the situation, what the artifact does, the tradeoffs and risks, the recommendation and options with their costs, what the check covered, an explicit read-depth line saying whether at-a-glance is enough or which sections to open, the consequences, and artifact-first links, ending with the exact question and reply choices.

Human stops are plan approval, spec approval, release approval, manual QA, production decisions, and escalations. Tickets are the unit of work, status, and gate record with stage labels, approval records, overviews, report links, manual QA, and follow-up checklists. See [docs/SDLC.md](docs/SDLC.md), [ADR 0019](docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md), [ADR 0022](docs/adr/0022-substantive-decision-overviews.md), and [ADR 0023](docs/adr/0023-periodic-architecture-audits.md).

## Install targets

`pnpm dev link` defaults to `claude` and `agents`. Use `--target <name>` (repeatable or comma-separated) for native harness directories, `--all-targets` to select every known target, or `--project` for repo-local links. `--force` replaces a symlink that points outside this repo. `--check` is read-only, uses the same targets and defaults as `link`, cannot be combined with `--force`, and never creates target directories or changes files or symlinks.

| Target | Flag | Global path | Project path (`--project`) |
| --- | --- | --- | --- |
| `claude` | `--target claude` | `~/.claude/skills` | `.claude/skills` |
| `agents` | `--target agents` | `~/.agents/skills` | `.agents/skills` |
| `opencode` | `--target opencode` | `~/.config/opencode/skills` | `.opencode/skills` |
| `copilot` | `--target copilot` | `~/.copilot/skills` | `.github/skills` |
| `cursor` | `--target cursor` | `~/.cursor/skills` | `.cursor/skills` |
| `gemini` | `--target gemini` | `~/.gemini/skills` | `.gemini/skills` |
| `codex-legacy` | `--target codex-legacy` | `~/.codex/skills` | `.codex/skills` |

OpenCode model-invoked skill discovery and the `limited-comments` trigger were smoke-tested on 2026-12-20 with `opencode-go`; other harnesses remain unverified (R16). See [docs/reports/manual-validation-opencode-smoke.md](docs/reports/manual-validation-opencode-smoke.md).

`pnpm dev link --check` prints one summary line per selected target in the shape `claude ~/.claude/skills: <count> current, 0 missing, 0 mismatched, 0 stale, 0 collisions`, followed immediately by `missing <id> at <path>`, `mismatched <id> at <path>`, `stale <id> at <path>`, or `collision <id> at <path>: <reason>` detail lines for non-current entries. Detail lines follow category order `missing`, `mismatched`, `stale`, `collision`, sorted by ID within category; read errors go to stderr. Check exits 0 only when every selected target is clean and exits 1 for missing, mismatched, or stale entries, collisions, missing target directories, or read errors. Run `pnpm dev link` to repair missing, mismatched, or stale repo-owned links, resolve collisions by hand at the conflicting path, and clear read errors before re-running the check.

## Layout

- `skills/<bucket>/<id>/SKILL.md`: shipped skills in `bootstrap`, `sdlc`, `engineering`, and `meta`
- `drafts/<id>/`: experiments, never installed
- `deprecated/<id>/`: retired skills with history in `deprecated/README.md`
- `src/core/`: discovery, validation, install targets, tracker adapter, contracts, guardrails, stats helpers, and catalog generation
- `src/skill-scripts/`: TypeScript sources for skill scripts, bundled to `skills/.../scripts/*.mjs`
- `evals/<id>/`: eval scenarios and experiment records
- `site/`: Effect UI docs source, generated catalog data, the generated SDLC workflow strip, and Vite static build output
- `docs/`: plan, SDLC map, risks, measurement and eval protocols, ADRs

## Commands

```bash
pnpm install
pnpm dev validate
pnpm dev list [--json | --markdown]
pnpm dev catalog --write
pnpm dev catalog --check
pnpm dev link [--target <name>]... [--all-targets] [--project] [--force]
pnpm dev link --check
pnpm dev worktree --check [--target <name>]...
pnpm dev worktree --create <branch>
pnpm dev worktree --apply
pnpm dev worktree --remove <branch> --merged-head <sha>
pnpm docs:diagram
pnpm docs:dev
pnpm docs:build
pnpm run typecheck:site
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check
```

`pnpm docs:diagram` regenerates the animated workflow strip at `site/public/diagrams/workflow-strip.svg`; `pnpm docs:build` runs it before the Vite build. `pnpm check` runs lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated-bundle and diagram freshness. Run `pnpm dev catalog --write` after changing shipped skills or their frontmatter, or after adding or removing deprecated skills, and run `pnpm dev catalog --check` to verify README and site catalog data without writing. See [skills/engineering/effect-preflight/SKILL.md](skills/engineering/effect-preflight/SKILL.md) for the mandatory Effect rules.

## Documentation map

- Public docs site: [https://skills.dierkens.dev](https://skills.dierkens.dev)
- [docs/SDLC.md](docs/SDLC.md): eight-stage SDLC map, grilling, confidence checks, and human stops
- [docs/PLAN.md](docs/PLAN.md): accepted layout, tooling design, and distribution options
- [docs/adr/](docs/adr/): accepted architecture and process decisions
- [docs/MEASUREMENT.md](docs/MEASUREMENT.md): report schema, evidence, uncertainty, and human-review rules
- [docs/EVALS.md](docs/EVALS.md): acceptance scenarios and paired experiment protocol
- [docs/RISKS.md](docs/RISKS.md): known failure modes and mitigations
- [TODO.md](TODO.md): active work and decision log

## Docs site and deployment

The canonical public docs URL is [https://skills.dierkens.dev](https://skills.dierkens.dev). The docs site lives in `site/` and uses Effect UI with Vite static prerender. Run `pnpm docs:dev` for local preview and `pnpm docs:build` to write static HTML for all seven pages into `site/dist`; neither command needs a backend or Cloudflare credentials. `pnpm run typecheck:site` typechecks the site TypeScript, Vite config, and root Alchemy stack.

Canonical URL, root base path `/`, and the GitHub repository URL used for internal doc links live in `site/src/config.ts`. Changing the canonical URL later means editing that config and the README URL. Catalog regeneration writes both the README block above from shipped skills and `site/src/generated/skills.json` with shipped entries plus `deprecatedCount` from shared discovery, and the site Skills page reads that generated data.

### Deployment

The Alchemy stack in `alchemy.run.ts` and `site/src/deploy-config.ts` declares `Cloudflare.Website.EffectUI` for the `site/` directory with custom domain `skills.dierkens.dev` and returns a `url` stack output. Status: deployed to Cloudflare on 2026-12-20 at https://skills.dierkens.dev with `pnpm exec alchemy deploy --stage prod --yes`. Later deploys remain explicit, credentialed, approval-gated manual operations.

Prerequisites: Node.js 24.11.1 or newer, a Cloudflare account with access to the `dierkens.dev` zone, and an Alchemy Cloudflare profile. Sign in locally with `pnpm exec alchemy profile edit --add Cloudflare`. Credentials stay in your Alchemy profile outside this repository and must never be committed.

Run the manual deploy command with explicit approval and credentials:

```bash
pnpm exec alchemy deploy --stage prod
```

In a non-interactive shell, review `pnpm exec alchemy plan --stage prod` first and then add `--yes`. On a new account, the first credentialed plan or deploy also bootstraps the Cloudflare state store. The stack targets custom domain `skills.dierkens.dev` and expects the existing `dierkens.dev` zone. The separate `dierkens.dev` site is untouched and can link out to `https://skills.dierkens.dev`. No test, CI job, or package script invokes deploy or changes DNS. See [docs/reports/manual-validation-live-deploy.md](docs/reports/manual-validation-live-deploy.md).

### Rollback and destroy

Before the live deploy, rollback was local: revert the site or stack changes. Now that the site is deployed, rollback is to redeploy a reverted revision, or remove the prod stage resources with the destroy command after explicit approval and review of the plan:

```bash
pnpm exec alchemy destroy --stage prod
```

## License

MIT
