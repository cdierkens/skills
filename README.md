# Chris's Skills

Personal agent skills library and the tooling that keeps it installable.

The layout and core tooling are scaffolded. First skills are next. Decisions live in [docs/PLAN.md](docs/PLAN.md), accepted choices in [docs/adr/](docs/adr/), active work in [TODO.md](TODO.md), and known failure modes in [docs/RISKS.md](docs/RISKS.md).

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
