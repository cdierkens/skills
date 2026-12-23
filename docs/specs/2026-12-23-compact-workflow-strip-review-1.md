---
title: Compact workflow strip code spec review 1
status: active
date: 2026-12-23
Supersedes: docs/specs/2026-12-23-compact-workflow-strip.md
---

# Compact workflow strip code spec review 1

## Source

- Ticket: https://github.com/cdierkens/skills/issues/51
- Plan: `docs/plans/2026-12-23-compact-workflow-strip.md` (status `active`)
- Original spec: `docs/specs/2026-12-23-compact-workflow-strip.md`
- Review report: `docs/reports/review-change-ticket-51-compact-strip-round-1.report.json` (revise, confidence 88)
- Accepted findings: F1 motion rules test evadable, F2 FAQ absence checks section-scoped, F3 duplicated motion schedule and unused duration. Rejected AM-2, AM-3, TESTS-3 stay out of scope.
- Glossary and ADRs: no new terms; ADR 0019 and ADR 0020 context applies.

## Change summary

Apply only accepted findings F1-F3 within approved plan behavior. Tighten the two SVG animation-containment test blocks, make the FAQ no-diagram guard page-wide, and refactor `workflow-strip.ts` so one timing table and one schedule feed both element classes and generated keyframes/rules. No visible SVG, page, or CSS output changes.

## Code touchpoints

### `site/scripts/workflow-strip.ts`

- Replace `effectDurations` and scattered literals with one timing table:
  ```ts
  const TIMING = {
    staggerMs: 220,
    popMs: 260,
    arrowMs: 200,
    loopDelayMs: 1620,
    loopMs: 300,
    labelDelayMs: 1800,
    labelMs: 260,
    noteDelayMs: 1900,
    noteMs: 300,
  } as const;
  ```
- Replace `addMotion` calls with a schedule map keyed by role: `stage-0`..`stage-7` (`pop`, delay `i * staggerMs`, `popMs`), `arrow-0`..`arrow-6` (`draw`, delay `(i+1) * staggerMs`, `arrowMs`), `loop` (`draw`, `loopDelayMs`, `loopMs`), `label` (`fade`, `labelDelayMs`, `labelMs`), `note` (`fade`, `noteDelayMs`, `noteMs`).
- One helper `className(motion)` returns `ws-${effect}-${delay}`. Pill groups, arrows, chevrons, loop paths, label, and escalation group take their class from the schedule entries; keyframe/rule generation iterates unique motions from the same schedule. No class literal with a delay remains outside the schedule.
- Output must remain byte-identical to the committed `workflow-strip.svg`.

### `src/core/workflow-strip.test.ts` and `src/core/docs-site.test.ts`

- In both style-block checks, in addition to the existing brace match, assert:
  - `style.slice(close + 1)` matches none of `/@keyframes/i`, `/animation/i`, or `/\.ws-[a-z]+-\d+\s*\{/i` (covers case-varied longhand, shorthand `animation:`, whitespace before `{`, and rule selectors);
  - the SVG text before the last `<style>` matches none of `/@keyframes/i`, `/animation/i`, or `/style=/i`, so no earlier `<style>` or inline `style` carries animation;
  - the count of `/@keyframes\s/gi` in the whole `style` equals the count inside the media block;
  - the count of `/animation(?:-name)?\s*:/gi` in the whole `style` equals the count inside the media block;
  - the count of `/\.ws-[a-z]+-\d+\s*\{/gi` in the whole `style` equals the count inside the media block.
- In `workflow-strip.test.ts`, assert the unique `ws-` classes whose names start with `ws-pop-`, `ws-draw-`, or `ws-fade-` in the SVG body equal the `.ws-...` rule selectors inside the media block, and each class has both a rule and a matching `@keyframes` name.
- In the FAQ docs-site test, move the three absence assertions (`lifecycle-diagram`, `workflow-strip`, `ticket-lifecycle.svg`) from `section` to `html` and assert `html` has no `<figure`; keep the SDLC prose assertions section-scoped.

## Data and interface shapes

- `buildWorkflowStrip(stages)` signature and `WorkflowStripError` unchanged.
- `site/public/diagrams/workflow-strip.svg` byte-identical after the refactor.

## Test cases

1. **Containment cannot be evaded.** Appending `.ws-draw-1620{animation-name:nope;animation-duration:1ms}`, `.ws-draw-1620{animation:ws-draw-1620 1ms}`, or `.ws-draw-1620{ANIMATION-DURATION:1ms}` (case-varied or with whitespace before `{`) after the media block, adding an earlier `<style>` or inline `style="animation:..."` before the last style, or moving a rule out of the block all fail the new checks.
2. **No orphan classes or rules.** The body class set equals the rule set and every rule has a keyframe.
3. **FAQ page-wide absence.** Adding any `<figure` tag or the named `lifecycle-diagram`, `workflow-strip`, or `ticket-lifecycle.svg` references anywhere in `faq.html` fails.
4. **Output unchanged.** Existing keyframe, rule, label, and asset assertions pass without edits and the regenerated SVG matches the committed bytes.

## Verification commands

- `pnpm docs:diagram` exits 0 and `git status --porcelain -- site/public/diagrams` is empty.
- `pnpm vitest run src/core/workflow-strip.test.ts src/core/docs-site.test.ts` passes.
- `pnpm check` exits 0.

## Docs and generated updates

- None; no generated SVG change.

## Rollback and stop points

Revert the review-fix commit. Stop and route back to planning if the refactor changes any generated SVG byte or requires altering the schedule.

## Open gaps

None.
