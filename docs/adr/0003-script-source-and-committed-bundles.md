# 0003 Script source and committed bundles

Status: accepted
Date: 2026-12-19

## Context

Skill scripts must be TypeScript with Effect, testable through a build step, and runnable from a skill folder copied into any repo or harness. Raw folder installers such as skills.sh and plugin bundles do not run a build or install dependencies. Keeping TypeScript source and tests beside the skill also clutters the installed folder and the harness file sample.

## Decision

- Source and tests live under `src/skill-scripts/<bucket>/<id>/<name>.ts` and `<name>.test.ts`.
- Each non-test source bundles with `tsdown` to `skills/<bucket>/<id>/scripts/<name>.mjs`. Effect and shared helpers are inlined so the target only needs Node.
- `SKILL.md` always instructs the agent to run `node scripts/<name>.mjs`, never the `.ts` source.
- Generated `.mjs` bundles are committed and carry a generated-file banner.
- Drafts with scripts follow the same split under `src/skill-scripts/drafts/<id>/`, building to `drafts/<id>/scripts/`. Deprecated skills are frozen snapshots; their bundles travel with the folder and their source leaves `src/`.
- CI rebuilds and fails if committed bundles differ. Validation checks both directions: every source maps to an existing skill directory, every referenced script has a bundle, and no orphan source remains.
- Script output is deterministic. Machine-readable output goes to stdout as JSON when an agent consumes it; exit codes carry success or failure; errors go to stderr.

## Consequences

- Installed skill folders contain only runtime artifacts and instructions, not TypeScript tests or source.
- A clone can run any skill without installing package dependencies for that skill.
- Moving or renaming a skill must move its source directory too; tooling and validation enforce this.
- The repo stores generated bundles, and CI catches drift.
