# 0004 Single package with Effect CLI

Status: accepted
Date: 2026-12-19

## Context

The repo needs validated skill discovery, script bundling, symlink installation, and catalog listing. Package boundaries pay off when code is consumed, versioned, or released independently. Today there is one owner, one consumer, one runtime, and one CI check. A workspace would add manifests, build order, version policy, and cross-package bundling before any external consumer exists.

## Decision

- Use one private root package with pnpm, one lockfile, and no workspace.
- Expose tooling through one Effect-based CLI invoked as `pnpm skills`.
- Keep `src/cli.ts` and `src/commands/` thin. Put discovery, frontmatter parsing, validation, path mapping, contracts, stats, and target resolution in `src/core/`.
- Inject the repo root and home directory as services so tests run in temp directories.
- Ship commands `validate`, `build`, `link`, and `list`. `pnpm check` runs typecheck, tests, build, validate, and committed-bundle freshness.
- Write tests with `@effect/vitest` and Vitest.
- Revisit a workspace only when a trigger fires: another repo needs the CLI or core as a versioned dependency, the CLI is published, a second consumer needs different dependencies or runtime, independent release cadences appear, build cost hurts, or a second maintainer owns part of the tooling.
- On a split, create `packages/core` and `packages/cli`; keep root `skills/`, `drafts/`, and `deprecated/` as content.

## Consequences

- Setup and CI stay small.
- The directory seams already match the future package split.
- Publishing the CLI later requires an explicit extraction step, kept mechanical by the core boundary and injected services.
