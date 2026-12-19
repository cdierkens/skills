---
name: write-skill
description: Create, revise, or audit a skill in this library. Use when adding a new skill, changing an existing skill's behavior, or checking one against the accepted layout and measurement rules.
disable-model-invocation: true
---

# Write a Skill

Create or revise one skill at a time. Keep it small, testable, and portable across harnesses.

## 1. Decide the placement

Read the bucket charters in `docs/PLAN.md`. Use the placement test in order:

1. One-time setup, install, or vendoring in a target repo: `bootstrap`.
2. Authoring, auditing, or maintaining skills or agent docs: `meta`.
3. A workflow that moves a work item through a lifecycle stage: `sdlc`.
4. Craft rules used inside any stage: `engineering`.

If one skill wants two buckets, split it by action. Put experiments in `drafts/<id>/`, not in `skills/`.

## 2. Write the acceptance scenarios first

Create `evals/<id>/scenarios.json` before expanding the instructions. Include at least three scenarios that cover:

- The common case that should trigger the skill.
- A case that should not trigger it, or an edge case the skill must handle.
- A failure mode where the skill must stop, revise, or ask for human review.

Each scenario needs `id`, `skill`, `title`, `prompt`, `rubric`, and `tags`. The skill ID must match the folder name.

## 3. Pick invocation

- Model-invoked: omit `disable-model-invocation`. The description is read by the model, so state what the skill does, when to use it, and the trigger branches.
- User-invoked: set `disable-model-invocation: true`. Keep the description as a short human-facing summary. Use this for setup, destructive, release, and other explicit commands.

## 4. Write SKILL.md

Use `skills/<bucket>/<id>/SKILL.md`:

- `name` is lowercase kebab-case, matches the folder name, and is at most 64 characters.
- `description` is non-empty, at most 1024 characters, and has no XML tags.
- Keep the body under 500 lines. Put reference material in `references/` and link it directly from `SKILL.md`; keep links one level deep.
- State explicit steps, completion criteria, and output expectations. Prefer the positive behavior over prohibitions.
- Use relative forward-slash paths. Never use an absolute path into this repo.
- No em dashes in prose.

If the skill hands work to another skill or a human, define its structured handoff report using the contract in `docs/MEASUREMENT.md`. Record evidence first. Leave `uncertainty.calibration` as `uncalibrated` unless outcome data exists for that skill version, model, and harness. Set `humanReview.required` and reasons when checks fail, findings are high severity, or evidence is missing.

## 5. Add scripts only when deterministic code earns its place

- Source and tests live in `src/skill-scripts/<bucket>/<id>/<name>.ts` and `<name>.test.ts`, written in TypeScript with Effect.
- Run `pnpm dev build` to produce `skills/<bucket>/<id>/scripts/<name>.mjs`. The bundle inlines Effect and shared helpers.
- Tell the agent to run `node scripts/<name>.mjs` from the skill directory, never the `.ts` source.
- Never edit a generated `.mjs` by hand.
- Put templates and files copied into outputs in `assets/`.

## 6. Promote and verify

- Move a draft into place with `git mv drafts/<id> skills/<bucket>/<id>`.
- Retire a skill with `git mv skills/<bucket>/<id> deprecated/<id>` and add a dated line with the reason to `deprecated/README.md`.
- Run `pnpm dev build`, `pnpm dev validate`, and `pnpm check`. Fix every reported issue.
- Test the skill in a fresh session against its scenarios and report what you observed.

## Done when

- The skill sits in the right bucket and its frontmatter passes validation.
- At least three acceptance scenarios exist and were run in a fresh session.
- Any script has source, tests, and a fresh committed bundle.
- Reports follow the measurement contract when the skill hands work off.
- `pnpm check` passes.
