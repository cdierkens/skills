---
name: effect-preflight
description: Use before writing or editing any TypeScript file to enforce Effect 4 patterns and block escape hatches like try/catch, throw, Promise, sync Schema decoding, console, or type assertions.
---

# Effect Preflight Checklist

Run this checklist before editing any `.ts` file. If a step does not apply, say why.

## 1. Find the Effect boundary

- All side effects belong in Effect programs (`Effect.gen`, `Effect.map`, and effectful services).
- Exit the Effect world only at an entrypoint: CLI entrypoints, skill scripts, or tests.
- Entrypoints run an Effect with `Effect.runPromise` or `Effect.runPromiseExit` and provide a Layer, such as `NodeServices.layer` in Node code.
- Do not sprinkle `Effect.runSync` or `Effect.runPromise` through domain logic.

## 2. Define typed errors first

Before writing logic, define the failure modes as typed errors. Prefer `Schema.TaggedError` classes or a discriminated error type with `_tag`. Include them in the Effect `E` channel.

| Never do this | Do this instead |
| --- | --- |
| `try { ... } catch (e) { ... }` | Use an Effect service that returns typed errors, or `Effect.try` / `Effect.tryPromise` with an explicit `catch` mapper to a typed error. |
| `throw new Error(...)` | `Effect.fail(new MyError({ ... }))` or `yield* new MyError({ ... })`. |
| `catchAll(() => Effect.succeed(fallback))` | Handle the specific error tag and explain the recovery, or let the caller decide. |
| `Effect.orElseSucceed` | Map or catch a typed error explicitly. Do not hide failures. |

## 3. Stay in the Effect pipeline

- Use `Effect.gen(function* () { ... })` with `yield*` for sequential steps.
- Use `Effect.all([...], { concurrency: ... })` for parallel work.
- Never use `new Promise`, `Promise.all`, `Promise.race`, `Promise.any`, or `async`/`await` inside Effect logic.
- `Effect.tryPromise` is only for wrapping a real external Promise, and its `catch` must return a typed error.

## 4. Use services, not ambient modules

- Use Effect `FileSystem` and `Path` services for files and paths.
- Use `ChildProcess` or `ChildProcessSpawner` for subprocesses.
- Inject services through Layers at the boundary. Do not import `node:fs` or `node:child_process` in application code.
- Keep pure calculations as plain functions. They do not need Effect, but they must not perform side effects or throw on normal invalid input. Return typed data or an Effect failure.

## 5. Validate at every external boundary

- Decode with `Schema.decodeUnknownEffect` or `Schema.decodeUnknown` inside an Effect pipeline, or `Schema.fromJsonString` for raw JSON text.
- Map `SchemaError` to a typed error with a short message.
- Never use `Schema.decodeUnknownSync`, `decodeSync`, or Promise/Either/Exit decoder variants in application code.
- Never use `as` or angle-bracket type assertions. Use Schema or a type guard.
- Do not call `JSON.parse` directly. Decode a JSON string with Schema or wrap parsing in `Effect.try` with a typed catch mapper.

## 6. Output and logging

- Use `Console.log` or `Console.error` inside Effect programs for CLI and script output.
- Do not use `console.*` or `process.exit`.
- Return an exit code from the program and set `process.exitCode` only at the boundary.
- Do not add `eslint-disable` comments for type assertions or banned escape hatches. Fix the underlying design.

## 7. Skill scripts

- Put TypeScript source and tests in `src/skill-scripts/<bucket>/<id>/` and `<name>.test.ts`.
- Build with `pnpm dev build`; the generated `.mjs` bundle lives in the skill's `scripts/` folder and is committed.
- `SKILL.md` tells the agent to run `node scripts/<name>.mjs`, never the TypeScript source.
- Read scripts with `--root <repo-root>` because they run from the skill directory.

## Done when

- No raw `try/catch`, `throw`, `new Promise`, `Promise.*`, `console.*`, `process.exit`, type assertions, sync Schema decoders, or direct JSON parsing remain.
- Every failure is a typed error or a modeled outcome.
- Side effects use Effect services and Layers.
- `pnpm check` passes: lint, typecheck, tests, build, validate, and generated-bundle and diagram freshness.
