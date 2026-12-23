---
title: Compact workflow strip code spec
status: superseded
date: 2026-12-23
Supersedes: docs/specs/2026-12-22-improve-sdlc-lifecycle-diagrams-review-1.md
---

# Compact workflow strip code spec

## Source

- Ticket: https://github.com/cdierkens/skills/issues/51
- Plan: `docs/plans/2026-12-23-compact-workflow-strip.md` (status `active`, human-approved 2026-12-23)
- Supersedes: `docs/specs/2026-12-22-improve-sdlc-lifecycle-diagrams-review-1.md` (status `active`); after this spec passes its check and is approved, set that prior spec status to `superseded` and point ticket #51 at this spec.
- Glossary and ADRs: no new terms; ADR 0019 and ADR 0020 context applies.

## Change summary

Replace the tall 404x840 lifecycle state diagram and its Mermaid dependency with one hand-built, generated 1000x168 workflow strip SVG on the Workflow page only. Home restores its text stage line. FAQ returns to prose only. Remove the lifecycle figure helper, two-column grid CSS, loop post-processor, tall asset, and `@dierkens.dev/mermaid-motion`.

## Code touchpoints

### New `site/scripts/workflow-strip.ts`

Exports:

```ts
export class WorkflowStripError extends Schema.TaggedError<WorkflowStripError>()(
  "WorkflowStripError",
  { message: Schema.String },
) {}

export const WORKFLOW_STAGES = [
  "Discover",
  "Plan",
  "Spec",
  "Implement",
  "Review",
  "Validate",
  "Release",
  "Follow-up",
] as const;

export function buildWorkflowStrip(
  stages: readonly string[],
): Effect.Effect<string, WorkflowStripError>
```

Behavior:

1. If `stages.length !== 8`, fail with `WorkflowStripError` message `workflow strip needs exactly 8 stages, got <n>`. Then trim each string; if the trimmed value is empty, fail with message `stage <index> is empty` where `<index>` is 1-based (the second entry gives `stage 2 is empty`). Render the trimmed values. All failures return through the Effect error channel, never throw.
2. Geometry constants: width 1000, height 168, pill width 106, pill height 40, pill top 24, gap 15, first x 23.5; pill `i` x = `23.5 + i * 121`, center y 44. Format coordinates and numbers without trailing zeros (for example `23.5`, `144.5`, `560.5`).
3. Palette and font: pill fill `#edf3ea`, pill stroke `#1f5c45`, text `#1f2421`, line `#5b625d`, note fill `#ffffff`. Font stack string `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`, XML-escaped in the attribute as `&quot;Iowan Old Style&quot;, &quot;Palatino Linotype&quot;, Palatino, Georgia, serif`.
4. Root: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 168" width="1000" height="168" id="workflow-strip" role="img" aria-labelledby="workflow-strip-title" aria-describedby="workflow-strip-desc">`, followed by `<title id="workflow-strip-title">SDLC workflow strip</title>` and `<desc id="workflow-strip-desc">Eight stages from Discover to Follow-up with a review revision loop capped at 3 rounds and escalation to the human when blocked or low confidence.</desc>`.
5. No SVG `<marker>` elements are used, because markers paint from t=0 regardless of `stroke-dashoffset`. Arrowheads are stroked chevrons drawn as their own paths so they animate with their arrows.
6. Each pill group: `<g class="ws-pop-<delay>">` containing `<rect x="<x>" y="24" width="106" height="40" rx="10" fill="#edf3ea" stroke="#1f5c45" stroke-width="1.5"/>` and `<text x="<cx>" y="49" text-anchor="middle" font-size="15" font-family="<escaped font stack>" fill="#1f2421"><n> <stage></text>`, where `<n>` is the 1-based number and delay is `i * 220`.
7. Each straight arrow: `<path class="ws-draw-<delay>" d="M<x1> 44H<x2>" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-dasharray="1" stroke-dashoffset="0"/>` with `x1 = x_i + 108`, `x2 = x_{i+1} - 2`, delay `(i + 1) * 220`, for `i` 0 to 6, immediately followed by the arrowhead chevron `<path class="ws-draw-<delay>" d="M<x2 - 5> 40L<x2> 44L<x2 - 5> 48" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="0"/>` with the same delay.
8. Loop path: `<path class="ws-draw-1620" d="M560.5 64V80Q560.5 86 554.5 86H445.5Q439.5 86 439.5 80V70" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-dasharray="1" stroke-dashoffset="0"/>` followed by the loop arrowhead chevron `<path class="ws-draw-1620" d="M435.5 75L439.5 70L443.5 75" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="0"/>`. Label: `<text class="ws-fade-1800" x="500" y="106" text-anchor="middle" font-size="13" font-family="<escaped font stack>" fill="#5b625d">revise, max 3</text>`.
9. Escalation note group `<g class="ws-fade-1900">` containing `<rect x="23.5" y="122" width="953" height="32" rx="16" fill="#ffffff" stroke="#5b625d" stroke-dasharray="4 4"/>` and `<text x="500" y="143" text-anchor="middle" font-size="13.5" font-family="<escaped font stack>" fill="#1f2421">Blocked or low confidence at any stage: escalate to the human</text>`.
10. Base drawing attributes (stroke, fill, dasharray 1, dashoffset 0) sit on the elements, so under reduced motion the full finished strip renders statically without any animation styles.
11. Timing constants: `CYCLE_MS = 4500`, `FADE_OUT_MS = 300`, `HOLD_END = 93.3333` (computed as `(4500 - 300) / 4500 * 100`). Durations: stage pop 260, straight arrow draw 200, loop draw 300, label fade 260, note fade 300.
12. Percentages format as `(value / 4500) * 100` with `toFixed(4)` and trailing zeros and a trailing dot stripped (`0`, `4.8889`, `5.7778`, `34.2222`, `40`, `42.6667`, `93.3333`).
13. Canonical keyframe formats, one per unique `(effect, delay)` pair in order of first appearance:
    - Pop: `@keyframes ws-pop-<delay>{<offStart>{opacity:0;transform:scale(.9)}<end>%,<hold>%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}` where `<offStart>` is `0%,<start>%` when `start > 0` and `0%` when `start` is 0.
    - Draw: `@keyframes ws-draw-<delay>{<offStart>{stroke-dashoffset:1}<end>%,<hold>%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}` with the same `<offStart>` rule.
    - Fade: `@keyframes ws-fade-<delay>{<offStart>{opacity:0}<end>%,<hold>%{opacity:1}100%{opacity:0}}`.
14. Exact keyframes for the test: `@keyframes ws-pop-0{0%{opacity:0;transform:scale(.9)}5.7778%,93.3333%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}`, `@keyframes ws-pop-1540{0%,34.2222%{opacity:0;transform:scale(.9)}40%,93.3333%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}`, `@keyframes ws-draw-1620{0%,36%{stroke-dashoffset:1}42.6667%,93.3333%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}`.
15. One rule per `(effect, delay)`: `.ws-pop-<delay>{animation-name:ws-pop-<delay>;animation-duration:4500ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both;transform-box:fill-box;transform-origin:center}`, `.ws-draw-<delay>{animation-name:ws-draw-<delay>;animation-duration:4500ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both}`, and `.ws-fade-<delay>{animation-name:ws-fade-<delay>;animation-duration:4500ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both}`.
16. All keyframes and rules go in one `<style>@media (prefers-reduced-motion: no-preference){...}</style>` placed before `</svg>` after all shapes. Output is deterministic with no I/O, randomness, or `Date`.

### `site/scripts/render-diagrams.ts`

- Remove the Mermaid import, `ticketLifecycleSource`, `themeVariables`, `diagrams`, `withIntrinsicSize`, `DiagramRenderError`, and the `withLoopingMotion` import.
- Program: resolve the output dir, create it, run `const svg = yield* buildWorkflowStrip(WORKFLOW_STAGES);`, write `workflow-strip.svg`. Keep `Effect.runPromiseExit` and exit code 1 on failure, printing `Cause.pretty`.

### Delete

- `site/scripts/loop-diagram-motion.ts`
- `site/src/lifecycle-figure.ts`
- `site/public/diagrams/ticket-lifecycle.svg`
- `src/core/loop-diagram-motion.test.ts`

### `site/src/pages/workflow.ts`

- Remove the `LifecycleFigure` import.
- After the lede paragraph, add:
  ```ts
  h.figure.class("workflow-strip").children(
    h.img.attrs({
      alt: "SDLC workflow strip: eight stages in a row, numbered 1 to 8: Discover, Plan, Spec, Implement, Review, Validate, Release, Follow-up. A review revision loop returns from Review to Implement and caps at 3 rounds. Blocked or low-confidence checks at any stage escalate to the human.",
      src: "/diagrams/workflow-strip.svg",
    }),
    h.figcaption("Eight stages from Discover to Follow-up. Review can send a ticket back to Implement up to 3 times; blocked or low-confidence checks escalate to the human."),
  ),
  ```
- Replace `h.section.class("diagram-grid")` with `h.section`; the inner `h.div(h.h2("Stages"), ...)` becomes direct `h.h2("Stages")` and `h.div.class("table-wrap")` children of the section. Keep the table rows and the rest of the page unchanged.

### `site/src/pages/home.ts`

- Remove the `LifecycleFigure` import.
- Replace the `h.div.class("diagram-grid")` block with the original stage line before the two paragraphs:
  ```ts
  h.pre(
    h.code(
      "discover/ticket -> plan -> spec -> implement -> multi-lens review\n-> other validation -> release -> production follow-up",
    ),
  ),
  ```
  followed by the existing planning paragraph and workflow link paragraph as before.

### `site/src/pages/faq.ts`

- Remove the `LifecycleFigure` import and the `LifecycleFigure(h),` line. Keep the section prose, success check, and ordering.

### `site/src/styles.css`

- Replace the `.lifecycle-diagram`, `.diagram-grid`, 68rem, and 30rem blocks at lines 183-235 with:
  ```css
  .workflow-strip {
    margin: 2rem 0;
    text-align: center;
  }

  .workflow-strip img {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 0.9rem;
    box-sizing: border-box;
    display: inline-block;
    height: auto;
    max-width: 100%;
    padding: 1rem;
    width: min(100%, 1034px);
  }

  .workflow-strip figcaption {
    color: var(--muted);
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 0.9rem;
    margin: 0.75rem auto 0;
    max-width: 60ch;
    text-align: center;
  }

  @media (width < 62rem) {
    .workflow-strip {
      display: none;
    }
  }
  ```

### `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`

- Remove `@dierkens.dev/mermaid-motion` from `devDependencies` and update the lockfile (`pnpm install`).
- Remove `'@dierkens.dev/mermaid-motion@0.1.0'` from `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.
- Keep the `docs:diagram` and `docs:build` scripts unchanged.

### `README.md`

- Line 124: change `generated SDLC lifecycle diagram` to `generated SDLC workflow strip`.
- Line 148: change the first sentence to: `` `pnpm docs:diagram` regenerates the animated workflow strip at `site/public/diagrams/workflow-strip.svg`; `pnpm docs:build` runs it before the Vite build. `` Keep the rest unchanged.

### Tests

`src/core/workflow-strip.test.ts` (new):

- `buildWorkflowStrip(WORKFLOW_STAGES)` yields an SVG containing `id="workflow-strip"`, `<title id="workflow-strip-title">SDLC workflow strip</title>`, `aria-labelledby="workflow-strip-title"`, `viewBox="0 0 1000 168"`, `width="1000"`, `height="168"`, each pill label `>1 Discover<` through `>8 Follow-up<`, `revise, max 3`, `Blocked or low confidence at any stage: escalate to the human`, `rx="10"`, `stroke-width="1.5"`, `stroke-dasharray="1"`, no `<marker`, no `marker-end`, and no `<script`.
- Padding/trimming: `buildWorkflowStrip(["Discover", "  Plan  ", "Spec", "Implement", "Review", "Validate", "Release", "Follow-up"])` contains `>2 Plan<` and does not contain `  Plan  `.
- Exact keyframes: the three strings in item 14, plus the exact rules `.ws-pop-0{animation-name:ws-pop-0;animation-duration:4500ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both;transform-box:fill-box;transform-origin:center}` and `.ws-draw-220{animation-name:ws-draw-220;animation-duration:4500ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both}`.
- All keyframes and animation rules lie inside the final `<style>@media (prefers-reduced-motion: no-preference){...}</style>` block (brace-matched); the SVG text before that block contains no `@keyframes` and no `animation-` declaration.
- Failure cases via `Effect.flip` on `buildWorkflowStrip`: `WORKFLOW_STAGES.slice(0, 7)` gives `WorkflowStripError` with message exactly `workflow strip needs exactly 8 stages, got 7`; `[...WORKFLOW_STAGES.slice(0, 1), "  ", ...WORKFLOW_STAGES.slice(2)]` gives message exactly `stage 2 is empty`.

`src/core/docs-site.test.ts`:

- Home test: assert `index.html` contains `discover/ticket -&gt; plan -&gt; spec -&gt; implement` and does not contain `workflow-strip`, `lifecycle-diagram`, or `<figure`.
- FAQ test: assert `faq.html` does not contain `lifecycle-diagram`, `workflow-strip`, or `ticket-lifecycle.svg`; keep the SDLC prose assertions.
- Workflow test: assert exactly one `<figure class="workflow-strip">`, `src="/diagrams/workflow-strip.svg"`, the exact alt and figcaption above, and that the figure index is after the lede text and before `<h2>Stages</h2>`.
- Asset tests: `existsSync` false for `diagrams/ticket-lifecycle.svg` and `diagrams/sdlc-workflow.svg`; `diagrams/workflow-strip.svg` has the id, title, desc, aria references, `width="1000"`, `height="168"`, `viewBox="0 0 1000 168"`, all eight stage labels, `revise, max 3`, the escalation text, `animation-duration:4500ms`, `animation-iteration-count:infinite`, no `<script`, and every `ws-` keyframe inside the last style's media block. Remove the old slot, caption, and lifecycle assertions.
- Layout test: read `styles.css`, slice the `.workflow-strip img {` block (brace-matched) and assert it contains `width: min(100%, 1034px);`; slice `@media (width < 62rem) {` and assert it contains `.workflow-strip {` with `display: none;`; assert the CSS has no `.lifecycle-diagram`, `.diagram-grid`, `438px`, `68rem`, or `30rem`.
- Retired asset guard: assert built pages contain neither `sdlc-workflow` nor `ticket-lifecycle`.
- Remove the `lifecycleCaption` import.

## Data and interface shapes

- `buildWorkflowStrip` input is a readonly array of 8 stage names; output is a complete SVG string; failure is `WorkflowStripError` in the Effect error channel.
- SVG ids: `workflow-strip`, `workflow-strip-title`, `workflow-strip-desc`, all unique on the Workflow page. No marker id.
- Authored files: `site/public/diagrams/workflow-strip.svg`; deleted `site/public/diagrams/ticket-lifecycle.svg`.

## Test cases

1. **Strip structure and copy.** The workflow-strip unit test fails before the module exists and passes after, proving eight numbered pills, loop label, escalation note, accessibility ids, pinned geometry attributes, and no script.
2. **Loop timing and reduced motion.** Exact keyframe and rule strings prove the 4500ms cycle, the 220ms stagger slots, the combined hold stop at `93.3333%`, and the 300ms fade; the brace-matched style block proves every animation rule sits inside `prefers-reduced-motion: no-preference`.
3. **Input validation.** Seven stages and an empty second stage each fail through the Effect channel with exact `WorkflowStripError` messages; no throw.
4. **Workflow page.** One `workflow-strip` figure with exact alt and caption between the lede and the Stages heading; the stage table remains.
5. **Home and FAQ regression.** Home shows the text stage line and no figure; FAQ shows no figure and keeps its prose.
6. **Layout CSS.** The image width is `min(100%, 1034px)` and the strip is hidden below 62rem via `@media (width < 62rem)`; old grid and lifecycle rules are gone.
7. **Generated assets and retired files.** `workflow-strip.svg` is built; `ticket-lifecycle.svg` and `sdlc-workflow.svg` are absent from dist and no page references them.
8. **No Mermaid.** `pnpm check` passes with the dependency removed from `package.json`, the lockfile, and `pnpm-workspace.yaml`.

## Verification commands

- `pnpm install --frozen-lockfile` exits 0 after the dependency removal.
- `pnpm docs:diagram` exits 0; `git status --porcelain -- site/public/diagrams` is empty.
- `pnpm vitest run src/core/workflow-strip.test.ts src/core/docs-site.test.ts` passes.
- `pnpm check` exits 0.
- `git grep -nE "mermaid-motion|ticket-lifecycle|lifecycle-diagram|diagram-grid|loop-diagram-motion|lifecycle-figure" -- site README.md package.json pnpm-lock.yaml pnpm-workspace.yaml` returns no matches. Test files under `src/core` may name retired identifiers only as deliberate absence guards.
- Headless Chrome QA: Workflow at 1280 shows the strip at 1000px width with 15px labels unclipped; at 1024 labels about 13.6px; at 992 the strip is visible and readable (about 13.18px); at 991 it is hidden; at 390 it is hidden. Two timed captures show the reveal and the hold. A reduced-motion capture shows the finished static strip. Home and FAQ show no figure.

## Docs and generated updates

- `site/public/diagrams/workflow-strip.svg` generated; `site/public/diagrams/ticket-lifecycle.svg` deleted.
- `README.md`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`.
- `docs/specs/2026-12-22-improve-sdlc-lifecycle-diagrams-review-1.md` frontmatter status changes to `superseded` after this spec is approved and active.

## Rollback and stop points

Revert the commits. Stop and route back to planning if the strip labels wrap or clip at 1000px on a real 1280px render, if the 62rem boundary leaves unreadable labels, if the looping CSS fails under reduced motion, or if removing the dependency breaks the install.

## Open gaps

None.
