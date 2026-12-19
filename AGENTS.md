# AGENTS.md

Guidance for agents working in this repo.

## Read first

- [docs/PLAN.md](docs/PLAN.md) for the accepted layout and tooling design.
- [TODO.md](TODO.md) for active work and the decision log.
- [docs/adr/](docs/adr/) for accepted decisions and their consequences.
- [docs/RISKS.md](docs/RISKS.md) for known failure modes and mitigations.

## Commands

```bash
pnpm install
pnpm dev validate
pnpm dev list
pnpm dev link
pnpm test
pnpm typecheck
pnpm check
```

`pnpm check` runs typecheck, tests, build, validate, and the generated-bundle freshness check. It must pass before a change is committed.

## Rules

- Tooling and skill scripts are TypeScript with Effect. Tests use `@effect/vitest` beside the source.
- Skill script source lives in `src/skill-scripts/`. Built `.mjs` bundles live in the skill's `scripts/` folder and are committed. Never edit a generated bundle by hand; change the source and run `pnpm dev build`.
- `skills/` is the install-safe shipped tree. It holds only the four promoted buckets. `drafts/` and `deprecated/` live at the repo root and tooling never installs them.
- Skill IDs are lowercase kebab-case, match frontmatter `name`, and are unique across the repo.
- A promoted skill needs at least three scenarios at `evals/<id>/scenarios.json`.
- Skills that hand work to another skill or a human emit a structured report following the contract in `src/core/contracts/`. Runtime uncertainty is uncalibrated unless outcome data backs it.
- No em dashes in repo prose, skill instructions, comments, or commit messages. Use a period, comma, colon, or parentheses instead.
- Keep `main` green. Work on a short-lived branch and open a PR.
