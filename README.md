# Chris's Skills

Personal agent skills library and the tooling that keeps it installable.

The layout, core tooling, tracker setup, and first skills are in place, and the SDLC map is being filled in stage by stage. Decisions live in [docs/PLAN.md](docs/PLAN.md), accepted choices in [docs/adr/](docs/adr/), active work in [TODO.md](TODO.md), and known failure modes in [docs/RISKS.md](docs/RISKS.md).

## SDLC

Delivery is a chain of small stages. Each stage owns one artifact, an independent adversarial check tries to break that artifact, and human gates sit at decisions that need authority or priority.

```text
discover -> document -> spec -> plan -> split-tickets -> implement -> verify -> review -> integrate -> update knowledge
```

| Gate | Where | Why |
| --- | --- | --- |
| H1 | After discovery | Choose the next thing to work on |
| H2 | After spec | Approve problem, scope, and success criteria |
| H3 | Before ticket creation | Approve plan, slices, dependencies, and public issue creation |
| H4 | Before merge, deploy, or release | Authorize hard-to-reverse actions |
| H5 | After document or knowledge updates that change durable decisions | Approve durable decisions and glossary changes |

Adversarial checks run in a fresh context after each produced artifact that has a defined challenge, and only return evidence-backed findings. They never authorize external side effects.

Gates are risk-based. Hard blockers, irreversible or high-risk changes, missing evidence, choosing focus, and public ticket creation always need a human. Small, low-risk, reversible work can skip optional spec or integration gates only after confidence is calibrated from outcomes and the repo opts in.

The full stage map, smallest-step breakdown, borrowed planning patterns, open decisions, and suggested build order live in [docs/SDLC.md](docs/SDLC.md).

## Layout

- `skills/<bucket>/<id>/SKILL.md`: shipped skills in `bootstrap`, `sdlc`, `engineering`, and `meta`
- `drafts/<id>/`: experiments, never installed
- `deprecated/<id>/`: retired skills with history in `deprecated/README.md`
- `src/core/`: discovery, validation, install targets, tracker adapter, contracts, guardrails, and stats helpers
- `src/skill-scripts/`: TypeScript sources for skill scripts, bundled to `skills/.../scripts/*.mjs`
- `evals/<id>/`: eval scenarios and experiment records
- `docs/`: plan, risks, measurement and eval protocols, ADRs

## Commands

```bash
pnpm install
pnpm dev validate
pnpm dev list
pnpm dev link
pnpm lint
pnpm check
```

`pnpm check` runs lint, typecheck, tests, build, validate, and generated-bundle freshness. See [skills/engineering/effect-preflight/SKILL.md](skills/engineering/effect-preflight/SKILL.md) for the mandatory Effect rules.

Link targets default to `~/.claude/skills` and `~/.agents/skills`. Use `--target opencode`, `--target copilot`, `--target cursor`, `--target gemini`, or `--target codex-legacy` for native directories, or `--project` for repo-local links.

## License

MIT
