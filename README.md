# Chris's Skills

Personal agent skills library and the tooling that keeps it installable.

For developers and agents who want a repeatable, evidence-backed way to plan, build, verify, and ship software with AI coding assistants. The library ships focused skills for a right-sized SDLC plus an Effect-based CLI that validates, bundles, lists, and links them into local harness directories.

Public docs: [https://skills.dierkens.dev](https://skills.dierkens.dev).

## Prerequisites

- Node.js 24.11.1 or newer (`>=24.11.1`) for repository tooling, docs, and deployment.
- pnpm 11.9.0, declared in `packageManager`.
- Git, plus `gh` 2.72.0 or newer when using GitHub tracker operations.
- Installed skill scripts keep their own Node.js 22 or newer runtime prerequisite. The higher Node floor applies to the repository, docs, and deploy tooling.

## Quickstart

Clone the repository, install dependencies, link the shipped skills into your harness directories, and check the result:

```bash
git clone https://github.com/cdierkens/skills.git
cd skills
pnpm install
pnpm dev link
pnpm dev link --check
pnpm dev validate
```

`pnpm dev link` creates one symlink per shipped skill ID in the default `claude` (`~/.claude/skills`) and `agents` (`~/.agents/skills`) targets. `pnpm dev link --check` is a local-only read-only diagnostic and is not run by `pnpm check` or CI. Run `pnpm dev validate` to validate skill files, frontmatter, links, eval scenarios, and script mappings.

## Skills

This catalog is generated from `skills/**/SKILL.md` by `pnpm dev catalog --write`. Do not edit the block by hand. `pnpm check` runs `pnpm dev catalog --check` and fails when the README catalog or `site/src/generated/skills.json` drifts from skill source.

<!-- skill-catalog:start -->
| ID | Bucket | Invocation | Description |
| --- | --- | --- | --- |
| [`setup-repo`](skills/bootstrap/setup-repo/SKILL.md) | `bootstrap` | user-invoked | Set up a repo for agent work, including issue tracker config, tracker labels, an AGENTS.md pointer, and GitHub CLI prerequisites. |
| [`effect-preflight`](skills/engineering/effect-preflight/SKILL.md) | `engineering` | model-invoked | Use before writing or editing any TypeScript file to enforce Effect 4 patterns and block escape hatches like try/catch, throw, Promise, sync Schema decoding, console, or type assertions. |
| [`limited-comments`](skills/engineering/limited-comments/SKILL.md) | `engineering` | model-invoked | Use when writing, editing, reviewing, or cleaning up code comments. Decides when a comment earns its place and when to delete it or replace it with clearer code. |
| [`audit-skills`](skills/meta/audit-skills/SKILL.md) | `meta` | user-invoked | Audit existing skills against the library's layout, eval, and measurement rules and write a structured audit report. |
| [`write-skill`](skills/meta/write-skill/SKILL.md) | `meta` | user-invoked | Create, revise, or audit a skill in this library. Use when adding a new skill, changing an existing skill's behavior, or checking one against the accepted layout and measurement rules. |
| [`challenge-artifact`](skills/sdlc/challenge-artifact/SKILL.md) | `sdlc` | model-invoked | Run an independent adversarial check on a discovery, brief, specification, plan, ticket drafts, or knowledge update before a gate. Use when an artifact exists and needs a fresh-context challenge. Not for reviewing code diffs, fixing the artifact, or authorizing writes. |
| [`discover`](skills/sdlc/discover/SKILL.md) | `sdlc` | model-invoked | Find and rank evidence-backed candidates for the next unit of work in a repo using repo evidence and comparable-product pattern matching, then stop for H1 focus selection. Use when asked what to work on next, for a discovery pass, or to turn a goal into ranked options. Not for writing specs, plans, tickets, or code. |
| [`document`](skills/sdlc/document/SKILL.md) | `sdlc` | model-invoked | Write an evidence-backed brief for a selected discovery, cite the repo's current state, and route durable changes through H5. Use after discover selects a focus and before write-spec. Not for writing specs, plans, tickets, or code. |
| [`idea-inbox`](skills/sdlc/idea-inbox/SKILL.md) | `sdlc` | model-invoked | Capture, validate, query, and triage repo ideas in IDEAS.md using the local ideas CLI. Use when adding an idea, checking inbox formatting, listing or searching ideas, showing an entry, or moving entries between Inbox, Next, Parked, and Done. Not for creating GitHub issues, tracking approved work, or writing project docs. |
| [`implement-ticket`](skills/sdlc/implement-ticket/SKILL.md) | `sdlc` | model-invoked | Implement one GitHub Issue or clearly scoped Quick-route change against acceptance criteria with tests and a verification pass. Use when picking up a ticket or a clear small change for code work. Not for splitting specs, reviewing existing diffs, or pushing and merging unless asked. |
| [`integrate-change`](skills/sdlc/integrate-change/SKILL.md) | `sdlc` | model-invoked | Merge an approved pull request, close linked issues, and verify the resulting state after explicit H4 approval. Use after a clean review and green checks when integration is authorized. Not for implementing fixes, reviewing changes, or deploying. |
| [`review-change`](skills/sdlc/review-change/SKILL.md) | `sdlc` | model-invoked | Review a diff, branch, or pull request for concrete defects, missing tests, and spec mismatches, returning only evidence-backed findings. Use before merging a change or when asked for code review. Not for implementing fixes, assessing review feedback you received, or applying changes. |
| [`split-tickets`](skills/sdlc/split-tickets/SKILL.md) | `sdlc` | model-invoked | Break an approved spec and its challenge-passed plan into small vertical GitHub Issues with acceptance criteria and dependency order. Use after write-plan when a plan needs actionable tickets. Not for writing specs or plans, implementing tickets, or creating duplicate local backlog files. |
| [`update-knowledge`](skills/sdlc/update-knowledge/SKILL.md) | `sdlc` | model-invoked | Capture verified facts, durable decisions, and glossary terms after a merged change into a cited knowledge update record, current-state docs, ADRs, glossary, and evals, then run an independent knowledge challenge and stop for H5 on durable changes. Use after integrate-change. Not for code changes, deployment, or rewriting dated records. |
| [`verify-change`](skills/sdlc/verify-change/SKILL.md) | `sdlc` | model-invoked | Run deterministic repository checks against a change and map each acceptance criterion to pass, fail, or not_run evidence. Use after implement-ticket and before review-change. Not for code review, fixing failures, or merging. |
| [`write-plan`](skills/sdlc/write-plan/SKILL.md) | `sdlc` | model-invoked | Turn an approved spec into a vertical-slice implementation plan with verification commands, docs updates, and rollback points. Use after write-spec and before split-tickets. Not for changing the spec, writing tickets, implementing code, or reviewing a diff. |
| [`write-spec`](skills/sdlc/write-spec/SKILL.md) | `sdlc` | model-invoked | Turn a rough idea or request into a decision-complete spec in docs/specs/. Use before planning or coding a non-trivial change when requirements, scope, or tradeoffs are unresolved. Not for creating tickets, implementation, or code review. |
<!-- skill-catalog:end -->

## Workflow and gates

Delivery is a chain of small stages. Each stage owns one artifact, an independent adversarial check tries to break that artifact, and human gates sit at decisions that need authority or priority.

```text
Quick: implement -> verify -> review -> integrate
Full:  discover -> document -> spec -> plan -> split-tickets -> implement -> verify -> review -> integrate -> update knowledge
```

Work is right-sized before it starts. Clear, low-risk, reversible changes use the Quick route: implement directly from the issue or request, verify, run a fresh review, then one H4 decision before merge; no discovery, brief, spec, plan, or ticket artifacts. The Full route keeps the chain above for unclear direction, multiple slices, higher risk, cross-repo work, or durable decisions. Escalate from Quick to Full when intent becomes unclear, work spans multiple slices or repos, risk is high or critical, reversibility is low, an accepted decision or glossary term changes, review finds design or scope problems, or the user asks for a spec, plan, or ticket breakdown.

Implementation requests authorize a local short-lived branch, worktree use per declared preference, and local commits without separate permission prompts. See [docs/SDLC.md](docs/SDLC.md) and [ADR 0018](docs/adr/0018-right-sized-routes-and-operational-authority.md).

| Gate | Where | Why |
| --- | --- | --- |
| H1 | After discovery on the Full route | Choose the next thing to work on |
| H2 | After spec on the Full route | Approve problem, scope, and success criteria |
| H3 | Before Full-route ticket creation | Approve plan, slices, dependencies, and public issue creation |
| H4 | Before merge, deploy, or release on every route | Authorize hard-to-reverse actions |
| H5 | After document or knowledge updates that change durable decisions on any route | Approve durable decisions and glossary changes |

Adversarial checks run in a fresh context after each Full-route artifact that has a defined challenge and for code review on every route, and only return evidence-backed findings. They never authorize external side effects.

Gates are risk-based. Quick work skips discovery and planning gates; hard blockers, irreversible or high-risk changes, H4 before merge, H5 for durable decisions, and public ticket creation always need a human. H4 always requires explicit approval on every route.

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
- `site/`: Effect UI docs source, generated catalog data, and Vite static build output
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
pnpm docs:dev
pnpm docs:build
pnpm run typecheck:site
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm check
```

`pnpm check` runs lint, typecheck, site typecheck, docs build, tests, build, validate, catalog freshness, and generated-bundle freshness. Run `pnpm dev catalog --write` after changing shipped skills or their frontmatter, and run `pnpm dev catalog --check` to verify README and site catalog data without writing. See [skills/engineering/effect-preflight/SKILL.md](skills/engineering/effect-preflight/SKILL.md) for the mandatory Effect rules.

## Documentation map

- Public docs site: [https://skills.dierkens.dev](https://skills.dierkens.dev)
- [docs/SDLC.md](docs/SDLC.md): stage map, right-sized routes, adversarial challenges, and human gates
- [docs/PLAN.md](docs/PLAN.md): accepted layout, tooling design, and distribution options
- [docs/adr/](docs/adr/): accepted architecture and process decisions
- [docs/MEASUREMENT.md](docs/MEASUREMENT.md): report schema, evidence, uncertainty, and human-review rules
- [docs/EVALS.md](docs/EVALS.md): acceptance scenarios and paired experiment protocol
- [docs/RISKS.md](docs/RISKS.md): known failure modes and mitigations
- [TODO.md](TODO.md): active work and decision log

## Docs site and deployment

The canonical public docs URL is [https://skills.dierkens.dev](https://skills.dierkens.dev). The docs site lives in `site/` and uses Effect UI with Vite static prerender. Run `pnpm docs:dev` for local preview and `pnpm docs:build` to write static HTML for all six pages into `site/dist`; neither command needs a backend or Cloudflare credentials. `pnpm run typecheck:site` typechecks the site TypeScript, Vite config, and root Alchemy stack.

Canonical URL, root base path `/`, and the GitHub repository URL used for internal doc links live in `site/src/config.ts`. Changing the canonical URL later means editing that config and the README URL. Catalog regeneration writes both the README block above and `site/src/generated/skills.json` from the same shipped skill source, and the site Skills page reads that generated data.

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
