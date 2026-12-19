# 0010 Effect guardrails and lint policy

Status: accepted
Date: 2026-12-19

## Context

The first tracker implementation used raw `try/catch`, thrown errors, synchronous Schema decoders, type assertions, `console`, `process.exit`, Node `fs` and `child_process` directly, and Promise wrappers. That defeats Effect's typed error channel and service model. The PokeDojo repo already proved a lint-based guardrail approach: a shared type-checked ESLint config with `no-restricted-syntax` selectors that reject escape hatches, a zero type-assertion policy, AGENTS.md standards, and an `effect-preflight` skill.

This repo runs Effect 4 and must keep the same enforcement strength without copying Effect 3-specific advice.

## Decision

- Port the PokeDojo guardrail stack: type-checked `typescript-eslint`, `eslint-plugin-perfectionist`, `no-console`, `consistent-type-assertions: never`, and `no-restricted-syntax` rules that reject:
  - raw `try/catch`
  - `throw`
  - `new Promise`
  - `Promise.all/race/any/allSettled`
  - silent `catchAll*` recovery returning `Effect.succeed`, `succeedNone`, `void`, or `sync`, including block-bodied handlers, enforced by a tested local ESLint rule (`eslint-rules/no-silent-recovery.js`)
  - `Effect.orElseSucceed`
  - `Effect.runSync` / `Effect.runSyncExit`
  - synchronous, Either, Promise, and Exit Schema decoders
  - direct `JSON.parse`
  - `process.exit`
- Restrict `node:fs` and `node:child_process` imports in non-test `src/**/*.ts`; use Effect `FileSystem`, `Path`, and `ChildProcess` services with Layers at the boundary.
- Add `pnpm lint` to `pnpm check`, so CI blocks violations.
- Add the `engineering/effect-preflight` skill for agents working in this repo and in target repos.
- Add the mandatory Effect rules to `AGENTS.md`.
- Refactor existing tooling and scripts to pass the rules with no eslint-disable comments.
- Pin TypeScript to the latest 6.x line because `typescript-eslint` 8.x does not support TypeScript 7 yet. Revisit when typescript-eslint supports TS 7.

## Consequences

- Escape hatches fail locally and in CI before review.
- Every failure is typed in the Effect channel or modeled as a result.
- File, path, and subprocess work goes through injectable services, which keeps tests offline and deterministic.
- Code is slightly more verbose at boundaries, and all contributors must learn the Effect service patterns.
- TypeScript stays on 6.x until tooling supports 7.x.
