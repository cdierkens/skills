---
title: Idea inbox and capture-only follow-up implementation plan
status: active
date: 2026-12-19
---

# Idea inbox and capture-only follow-up implementation plan

## Source

- Spec: `docs/specs/2026-12-19-idea-inbox.md`
- Brief: `docs/briefs/2026-12-19-idea-inbox.md`
- Challenge: `docs/reports/challenge-artifact-plan-2026-12-19-idea-inbox-round-3.report.json`

## Approach and decisions

Build one new `sdlc` skill, `idea-inbox`, and one committed local CLI bundle at `skills/sdlc/idea-inbox/scripts/ideas.mjs` from TypeScript source at `src/skill-scripts/sdlc/idea-inbox/ideas.ts`. Keep the parser, validator, renderer, and command dispatch small and typed, with Effect services at the command boundary and pure helpers for entry grammar so tests can cover rewrite round-trips without external services.

Use a single `IDEAS.md` storage file with strict `### IDEA-NNN` entries, metadata lines, and a blank-line body separator. The parser is fence-aware for Markdown headings. Validation runs before any write, and writes are atomic within the repository file pattern. Agents use capture and query commands only; `move`, `--force`, and `--promoted-to` are documented human-only flags and operations.

Stage integration stays handoff-only: five stage skills emit `## Follow-up candidates` lines with `Title:` and `Source:` fields and never write `IDEAS.md` during gated runs or change `ReportSchema` version 1. The existing other open skill PRs touch unrelated files; this slice avoids `setup-repo` and keeps changes in `skills/sdlc/idea-inbox` and the five named stage skills, `evals/idea-inbox`, `src/skill-scripts/sdlc/idea-inbox`, `src/core/idea-handoff.test.ts`, and repo docs.

## Rejected alternatives

- **Free-form checklist `IDEAS.md` with direct reading.** Rejected because agents would read the whole file, queries would be untyped, duplicates and missing fields would be unvalidated, and body/move writes would be unreliable.
- **JSONL or SQLite as storage now.** Rejected for the first slice because personal idea capture benefits from git-friendly readable Markdown and zero migration; the CLI contract allows swapping storage later without changing agent usage.
- **Hosted tracker or GitHub Issues as the inbox.** Rejected because public issue creation is H3-gated, adds ticket noise, and requires tracker setup.
- **A separate launcher or service.** Rejected because Node 22 is already the repository skill-script runtime; the skill checks `node` availability and the script checks its version.
- **Updating `setup-repo` to scaffold `IDEAS.md`.** Rejected by spec Requirement 18; initialization stays explicit through `ideas init`.

## Repo facts

- Skill scripts map from `src/skill-scripts/<bucket>/<id>/<name>.ts` to `skills/<bucket>/<id>/scripts/<name>.mjs`; tests beside source are ignored by mapping (`src/core/script-mapping.ts:55-100`, `src/core/build.ts:22-80`).
- `pnpm build` builds CLI and skill bundles through `src/core/build.ts`; `pnpm check` runs lint, typecheck, tests, build, validate, and generated freshness (`package.json:20-30`, `AGENTS.md:20-27`).
- Skill scripts use Effect services, typed errors, `Console`, and `runCli` at the boundary; raw try/catch, throw, Promise wrappers, sync Schema decoding, assertions, console, process.exit, and Node fs/child_process imports are lint-blocked (`AGENTS.md:31-43`, `skills/engineering/effect-preflight/SKILL.md`, `src/core/run-cli.ts`).
- Promoted skills need a lowercase kebab-case folder matching frontmatter `name`, a `SKILL.md` under 500 lines, and at least three scenarios at `evals/<id>/scenarios.json` validated by `src/core/validate.ts:246-320`.
- Existing stage skills and their rules: `implement-ticket` follow-up line at `skills/sdlc/implement-ticket/SKILL.md:20,54`; read-only clean-tree rules in `review-change/SKILL.md:13,18`, `verify-change/SKILL.md:13,22`, scoped handoff rules in `integrate-change/SKILL.md:8,22`, and `update-knowledge/SKILL.md:8`.
- Existing skill architecture docs and generated bundle conventions are in `AGENTS.md:47-54`, `docs/PLAN.md:16,47-50`, and `src/core/build.ts:63`.
- The spec is active and the brief is active; both passed challenge rounds and H2/H1 records are in `docs/specs/2026-12-19-idea-inbox.md`, `docs/briefs/2026-12-19-idea-inbox.md`, and `docs/reports/`.

## Slices

### Slice 1: Initialize, capture, and validate an idea inbox

- **Value:** A user or agent can initialize `IDEAS.md`, append an idea with one command, and validate or reject malformed files with actionable file and line errors. The skill validates and has an initial acceptance suite.
- **Scope:**
  - Create `skills/sdlc/idea-inbox/SKILL.md` with skill overview, runtime check, format example, legacy normalization example, permissions for implemented commands, and command documentation.
  - Create `src/skill-scripts/sdlc/idea-inbox/ideas.ts` with typed entry model, fence-aware parser/renderer, injectable version guard helper, `init`, `add`, and `check` commands, including `--root`, `--force`, metadata/body grammar, body validation, title/source single-line validation, duplicate rules, offline reference validation, JSON/text check shape, `--root` validation, and atomic writes. Startup uses the pure version guard so tests can fake Node versions.
  - Add `src/skill-scripts/sdlc/idea-inbox/ideas.test.ts` with checked-in temp-dir tests for valid entries, init force behavior, add requirements, missing-file refusal, malformed-file add refusal and no write, body boundary round-trip, metadata-like body lines, duplicate and empty rules, malformed IDs, legacy errors, reference forms including promoted_to URL rejection, version guard helper for old/supported versions, invalid `--root` diagnostics, offline/no-`gh`/no-network behavior with a PATH lacking `gh` and syntax-only tracker references, exit codes, and JSON diagnostics.
  - Add `evals/idea-inbox/scenarios.json` and fixtures with at least three initial scenarios: capture/init/check happy path, agent refuses `--force` or `--promoted-to`, and malformed/duplicate/legacy diagnostics.
  - Build and commit `skills/sdlc/idea-inbox/scripts/ideas.mjs`.
- **Touches:** `skills/sdlc/idea-inbox/SKILL.md`, `src/skill-scripts/sdlc/idea-inbox/ideas.ts`, `src/skill-scripts/sdlc/idea-inbox/ideas.test.ts`, `evals/idea-inbox/scenarios.json`, `evals/idea-inbox/fixtures/`, generated `skills/sdlc/idea-inbox/scripts/ideas.mjs`.
- **Acceptance criteria:** Spec Requirements 1-6, 10-11, 17, and the local-only behavior in Requirement 19 pass for `init`, `add`, and `check`; implemented command permissions under Requirement 12 and CLI interface under Requirement 14 pass for those commands; the skill docs cover the implemented format, runtime, legacy normalization example, and permissions; at least three eval scenarios exist and validate. `list`, `show`, `search`, `move`, stage handoff convention, and full scenario coverage are intentionally deferred.
- **Verification:**
  - `pnpm exec vitest run src/skill-scripts/sdlc/idea-inbox/ideas.test.ts` passes.
  - `pnpm lint && pnpm typecheck` pass with no Effect-rule exceptions.
  - `pnpm build && pnpm dev validate` produce the committed bundle and validate the skill with at least three scenarios and zero issues.
  - `pnpm check` passes after committing generated bundle changes.
- **Docs updates:** Initial idea-inbox skill documentation and initial eval scenarios; no ADR or durable docs in this slice.
- **Depends on:** None.
- **Rollback or stop:** Remove the new skill/source/tests/evals/bundle if parser or write semantics fail; stop if Effect guardrails or validator path mapping cannot represent the script layout.

### Slice 2: Query compactly and move entries safely

- **Value:** Agents can list and search compact inbox data and humans can move entries between sections without reading or corrupting the file.
- **Scope:**
  - Add `list`, `show`, `search`, and `move` commands to `ideas.ts` with status filters, default formats, exact JSON shapes, case-insensitive plain substring search across title, source, and body for all entries including Done, destination duplicate checks against non-Done entries in Inbox/Next/Parked, preservation of IDs/fields/bodies, and body-aware output.
  - Extend `ideas.test.ts` for list defaults/status filters, compact fields, JSON shapes for list/show/search/check, show full body and unknown IDs, search match rules across title/source/body and Done inclusion, move success and Done-to-Next duplicate refusal, query and move refusal on malformed/legacy files, invalid `--root` diagnostics for query/move commands, and offline/no-network behavior for query/move paths.
  - Add query and human-movement scenarios to `evals/idea-inbox/scenarios.json` and fixtures, keeping at least three total scenarios.
  - Update `SKILL.md` command examples and permission notes for all commands; regenerate `ideas.mjs`.
- **Touches:** `src/skill-scripts/sdlc/idea-inbox/ideas.ts`, `ideas.test.ts`, generated `ideas.mjs`, `skills/sdlc/idea-inbox/SKILL.md`, `evals/idea-inbox/scenarios.json`, `evals/idea-inbox/fixtures/`.
- **Acceptance criteria:** Spec Requirements 7-10, 12, 14, and 19 pass for all commands, including exact JSON keys/defaults/null-empty fields, search semantics, move collision rules, malformed-file refusals, and local-only query/move behavior; movement and promotion scenarios exist alongside the initial scenarios.
- **Verification:**
  - `pnpm exec vitest run src/skill-scripts/sdlc/idea-inbox/ideas.test.ts` covers all commands, failure paths, JSON shapes, and malformed-file refusals.
  - `pnpm lint && pnpm typecheck && pnpm build && pnpm dev validate`.
  - `pnpm check` passes after committing regenerated bundle changes.
- **Docs updates:** Complete idea-inbox command and permission docs; add movement/query eval scenarios; no durable ADR changes.
- **Depends on:** Slice 1.
- **Rollback or stop:** Revert slice 2 command additions and keep slice 1 capture/check behavior if a query format conflicts with the spec; stop if JSON or move semantics require changing the spec.

### Slice 3: Wire stage handoffs, complete evals, and completion docs

- **Value:** The whole workflow is visible in the library: agents know how to capture follow-up candidates in handoffs, the idea-inbox skill has full scenario coverage and docs, and docs record the convention without touching `setup-repo` or `ReportSchema`.
- **Scope:**
  - Add a `## Follow-up candidates` handoff section to `skills/sdlc/implement-ticket/SKILL.md`, `review-change/SKILL.md`, `verify-change/SKILL.md`, `integrate-change/SKILL.md`, and `update-knowledge/SKILL.md` with the exact candidate line format `- Title: <single-line title> | Source: <single-line source>`; state that gated runs never write `IDEAS.md`, read-only stages keep no-edit and clean-tree rules, and `ReportSchema` v1 stays unchanged.
  - Add `src/core/idea-handoff.test.ts` as a deterministic check that reads the five stage skill files and asserts the `## Follow-up candidates` section, exact candidate line template, no-write rule text, and preservation of their existing no-edit/clean-tree sentinel rules.
  - Finish `skills/sdlc/idea-inbox/SKILL.md` with the `## Follow-up candidates` convention, runtime check reporting missing `node`, human-only flags/operations, legacy normalization example, command/permission summary, and stage handoff use; keep it under 500 lines.
  - Add missing-runtime, bad-root, and stage-handoff eval scenarios/fixtures to `evals/idea-inbox/`; ensure its scenario set covers all required topics.
  - Add a checked-in legacy fixture under `evals/idea-inbox/fixtures/` and prove manual normalization preservation in `src/skill-scripts/sdlc/idea-inbox/ideas.test.ts`; do not claim dierkens.dev as automated evidence.
  - Update `TODO.md` current work/status entries as routine current-state docs; leave any durable decision or ADR to `update-knowledge` and H5. Do not edit `skills/bootstrap/setup-repo/` or `ReportSchema`.
  - Run and record manual validation on a copy of dierkens.dev's existing `IDEAS.md` and a copy of the legacy fixture in `docs/reports/manual-validation-idea-inbox.md` outside automated checks.
- **Touches:** five stage skill markdown files, `src/core/idea-handoff.test.ts`, `src/skill-scripts/sdlc/idea-inbox/ideas.test.ts`, `skills/sdlc/idea-inbox/SKILL.md`, `evals/idea-inbox/`, `TODO.md`, `docs/reports/manual-validation-idea-inbox.md`.
- **Acceptance criteria:** Spec Requirements 12-18 and related acceptance criteria pass, including skill handoff docs and stage no-write rules; `pnpm dev validate` reports 15 skills with at least three idea-inbox scenarios; deterministic handoff test proves exact `Title:`/`Source:` line grammar and no gated `IDEAS.md` writes; `setup-repo` diff is empty; `ReportSchema` v1 unchanged.
- **Verification:**
  - `pnpm exec vitest run src/core/idea-handoff.test.ts` passes.
  - `pnpm exec vitest run src/skill-scripts/sdlc/idea-inbox/ideas.test.ts` proves legacy fixture normalization preservation and all CLI behavior.
  - `pnpm check` passes after committing all skill/eval/bundle/test changes.
  - `git diff --exit-code main...HEAD -- skills/bootstrap/setup-repo src/core/contracts/report.ts` exits 0.
  - `pnpm dev validate` reports 15 skills and 0 issues.
  - Manual validation note exists and names both targets and observed counts.
- **Docs updates:** Stage skill handoff sections, idea-inbox skill docs, eval fixtures/scenarios, TODO current-state note, manual validation report. Durable ADR/decision capture is deferred to `update-knowledge`/H5.
- **Depends on:** Slice 2.
- **Rollback or stop:** Revert stage skill handoff notes, deterministic test, and eval scenarios without touching the CLI; stop if validation requires changing `ReportSchema` or `setup-repo`, or if manual validation reveals data loss.

## Risks and stop points

- Parser or renderer data loss: stop if any round-trip test changes body bytes, metadata, or entry order; keep fixture tests before generating bundle.
- Fence-aware heading parsing edge cases: stop if `###` inside fences or `####` body headings fail round-trip; expand tests in Slice 1 before writing files.
- Effect/TypeScript constraints: no raw fs, try/catch, throw, Promise wrappers, sync decoding, assertions, console, or process.exit; stop and redesign if guardrails fail.
- Existing parallel PRs touch `skills`, `evals`, and docs; keep this branch limited to idea-inbox files and the five named stage skills, and stop if a merge conflict requires deciding another PR's content.
- Node runtime absence or old Node: skill must report missing runtime; script must fail its version guard clearly; stop if tests assume unavailable runtime.
- Manual validation on dierkens.dev copy: do not edit the other repo's working file; use a copy and record observations, stop if original ideas would be lost.
- H3 gate: no GitHub issues or tracker state changes in this plan; split-tickets will create issue drafts only after H3.

## Out of scope

- No database, JSONL, SQLite, or hosted service migration.
- No automatic promotion, GitHub Issue creation, or tracker sync.
- No `setup-repo` changes, `ReportSchema` v1 changes, stage gate policy changes, or durable ADR creation in implementation slices.
- No cross-repo dashboard, background daemon, or agent permission to move or promote entries.
