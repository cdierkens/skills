---
title: Improve SDLC lifecycle diagrams code spec
status: active
date: 2026-12-22
---

# Improve SDLC lifecycle diagrams code spec

## Source

- Ticket: https://github.com/cdierkens/skills/issues/51
- Plan: `docs/plans/2026-12-22-improve-sdlc-lifecycle-diagrams.md` (status `active`)
- Glossary and ADRs: no new terms; ADR 0019 and ADR 0020 context applies.

## Change summary

Loop the generated lifecycle SVG reveal on one shared cycle with per-element slots, extract the figure into one shared helper used by Home, Workflow, and FAQ, migrate the diagram card CSS to `.lifecycle-diagram` with a two-column layout, and retire the workflow flowchart and its asset. No semantic change to the diagram, the gate table, or `docs/SDLC.md`.

## Code touchpoints

### New `site/scripts/loop-diagram-motion.ts`

Exports:

- `class LoopMotionError extends Schema.TaggedError<LoopMotionError>()("LoopMotionError", { message: Schema.String }) {}`
- `const LOOP_PAUSE_MS = 2000`
- `const LOOP_FADE_OUT_MS = 200`
- `const effectDurations = { draw: 320, marker: 180, pop: 260, rise: 220 } as const` (matching `--mm-edge-duration`, `--mm-marker-duration`, `--mm-node-duration`, `--mm-label-duration`)
- `withLoopingMotion(svg: string): Effect.Effect<string, LoopMotionError>`

Behavior:

1. Extract the keyframe bodies for `mm-draw`, `mm-fade`, `mm-pop`, and `mm-rise` from the SVG style text, capturing the `from{...}` and `to{...}` declarations. Fail with `LoopMotionError` if any is missing.
2. Scan start tags in document order. For each `data-mm="edge"` group, its segment (to the next scanned group) must contain exactly one `class="mm-draw"` child and one `class="marker mm-marker"` child. For each `data-mm="node"` group, exactly one `class="mm-body"` child. For each `data-mm="label"` group, the slot is the group tag itself. Segments with zero or multiple matches, and any other animated class (`mm-line-fade`, `mm-message-*`) or delayed group, fail with `LoopMotionError` naming the group.
3. Build slots `{ effect, delayMs, tagIndex }`, where `tagIndex` is the start offset of the animated tag in the SVG, `delayMs` is a number of milliseconds from the owning group (`--mm-delay` for draw, pop, and rise; `--mm-marker-delay` for marker), and effect is `draw` for `.mm-draw`, `marker` for `.mm-marker` (keyframes from `mm-fade`), `pop` for `.mm-body` (from `mm-pop`), or `rise` for the label group (from `mm-rise`).
4. `maxDelay` is the maximum slot delay; `cycle = maxDelay + effectDurations.draw + LOOP_PAUSE_MS`.
5. Insert ` data-mm-loop="<effect>-<delayMs>"` (leading space) immediately after the tag name of each slot tag. `tagIndex` is the offset immediately after that tag name. Rebuild the SVG left to right with a cursor over slots sorted by `tagIndex`, appending unchanged text up to each index, then the attribute, then continuing from that index.
6. Append one `<style>` before `</svg>`:

```
@media (prefers-reduced-motion: no-preference){
@keyframes mm-loop-<effect>-<delay>{<startStop>%{<from>}<revealEnd>%,<holdEnd>%{<to>}100%{<from>}}
[data-mm-loop="<effect>-<delay>"]{animation-name:mm-loop-<effect>-<delay> !important;animation-delay:0s !important;animation-duration:<cycle>ms !important;animation-iteration-count:infinite !important;animation-fill-mode:both !important;animation-timing-function:cubic-bezier(.2,.8,.2,1) !important}
}
```

Definitions:

- `start = delay / cycle * 100`
- `revealEnd = (delay + effectDurations[effect]) / cycle * 100`
- `holdEnd = 100 - LOOP_FADE_OUT_MS / cycle * 100`
- `startStop` is `0,<start>` when `start > 0`, otherwise `0`, so the template's trailing `%` yields `0%` or `0%,<start>%`.
- Percentages format as `value.toFixed(4)` with trailing zeros and a trailing dot stripped (`2.9289`, `13.3891`, `91.6318`, `0`).
- `<from>` and `<to>` are the extracted declarations verbatim.

### `site/scripts/render-diagrams.ts`

- Import `withLoopingMotion` and apply it to the ticket SVG before `withIntrinsicSize`: render, then `const looped = yield* withLoopingMotion(svg);` and write `withIntrinsicSize(looped)`.
- Keep `mode: "load"`, the ticket source, config, and theme. Slice 1 leaves the workflow entry untouched.
- Slice 2: remove the `sdlc-workflow` entry and `workflowSource`, and delete `site/public/diagrams/sdlc-workflow.svg`.

### New `site/src/lifecycle-figure.ts`

```ts
export function LifecycleFigure<M>(h: Html.H<M>) {
  return h.figure.class("lifecycle-diagram").children(
    h.img.attrs({ alt: "...exact alt...", src: "/diagrams/ticket-lifecycle.svg" }),
    h.figcaption("...exact caption..."),
  );
}
```

No return annotation, matching `site/src/github.ts`. Alt: "Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds." Caption: "Ticket lifecycle from backlog to closed. Each owning stage replaces the previous stage label; blocked or low-confidence checks escalate to the human, and the review fix loop caps at 3 rounds."

### Pages

- `site/src/pages/home.ts`: keep the h2 and intro paragraph, replace the `h.pre(h.code(...))` at line 72 with `h.div.class("diagram-grid").children(LifecycleFigure(h), h.div(h.p(...), h.p(...)))` holding the two paragraphs that follow the stage line.
- `site/src/pages/workflow.ts`: remove the `workflow-diagram` figure at 62-67 and the lifecycle paragraph at line 71, then replace the figure and stages section with:
  ```
  h.section.class("diagram-grid").children(
    LifecycleFigure(h),
    h.div(h.h2("Stages"), h.div.class("table-wrap").children(h.table(...))),
  )
  ```
- `site/src/pages/faq.ts`: replace the inline figure at 66-74 with `LifecycleFigure(h)`; keep the intro and success-check paragraphs in order.

### `site/src/styles.css`

- Rename `.workflow-diagram, .faq-diagram` at 183-204 to `.lifecycle-diagram`, and `.faq-diagram figcaption` at 206 to `.lifecycle-diagram figcaption`. Keep the card and caption rules.
- Add:

```css
.diagram-grid {
  align-items: start;
  display: grid;
  gap: 2rem;
  grid-template-columns: 438px minmax(0, 1fr);
  margin-top: 2rem;
}

@media (max-width: 68rem) {
  .diagram-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 30rem) {
  .lifecycle-diagram {
    margin-inline: -1rem;
  }

  .lifecycle-diagram img {
    padding: 0.5rem;
  }
}
```

At 390px this gives 390 - 16 - 2 = 372px of image content, so the 404px SVG renders at about 92%, matching the plan.

### `src/core/docs-site.test.ts`

- Home test around 211: assert `index.html` contains `<figure class="lifecycle-diagram">`, the exact alt, the exact figcaption, and `class="diagram-grid"`, and does not contain `discover/ticket -&gt;`.
- FAQ figure test 476-489: expect class `lifecycle-diagram`; keep the exact alt, caption, and intro/figure/success ordering.
- Workflow test at 505 (slice 1): assert the lifecycle figure, exact alt, and caption, and that the page has no `workflow-diagram` and no `The lifecycle is:`.
- Ticket asset test 563-576: keep `data-mm-mode="load"` and the existing accessibility and dimension assertions; take the last `<style>` element, assert it starts with `@media (prefers-reduced-motion: no-preference){`, brace-match within it, and assert every `mm-loop-` keyframe and rule is inside while the set of `data-mm-loop` attributes in the SVG body equals the set of rule selectors. Add `animation-iteration-count:infinite`, `animation-delay:0s`, and one shared `animation-duration:<cycle>ms` value across all loop rules.
- New `src/core/loop-diagram-motion.test.ts` (vitest includes `src/**/*.test.ts`): fixture SVG with all four keyframes, `<g data-mm="edge" style="--mm-delay:0ms;--mm-marker-delay:70ms"><path class="mm-draw"/><path class="marker mm-marker"/></g>`, `<g data-mm="node" style="--mm-delay:140ms"><g class="mm-body"/></g>`, and `<g data-mm="label" style="--mm-delay:210ms"></g>`. Assert the well-formed start tags `<path data-mm-loop="draw-0" class="mm-draw"/>` and `<path data-mm-loop="marker-70" class="marker mm-marker"/>`, `cycle = 2530ms`, `data-mm-loop` values `draw-0`, `marker-70`, `pop-140`, `rise-210`, and keyframes `mm-loop-draw-0` with `0%{stroke-dashoffset:1}12.6482%,92.0949%{stroke-dashoffset:0}100%{stroke-dashoffset:1}`, `mm-loop-marker-70` with `0%,2.7668%{opacity:0}9.8814%,92.0949%{opacity:1}100%{opacity:0}`, `mm-loop-pop-140` with `0%,5.5336%{opacity:0;transform:scale(.88)}15.8103%,92.0949%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.88)}`, and `mm-loop-rise-210` with `0%,8.3004%{opacity:0;transform:translateY(-4px)}16.996%,92.0949%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-4px)}`; every rule contains `animation-delay:0s !important`, `animation-iteration-count:infinite !important`, and `animation-duration:2530ms !important`, and all rules are inside the media block.
- Slice 2: delete the workflow asset test at 550 and assert `existsSync(join(siteDist, "diagrams", "sdlc-workflow.svg"))` is false.

### Docs

- `README.md:124`: "generated SDLC diagrams" to "generated SDLC diagram".
- `README.md:148`: the diagram sentence names only `site/public/diagrams/ticket-lifecycle.svg`.
- `docs/agents/release.md:15`: "both diagram assets" to "the diagram assets the ticket changes"; keep the rollback readback general.

## Data and interface shapes

- `withLoopingMotion` takes and returns complete SVG strings with error channel `LoopMotionError`.
- The SVG root id, title, desc, aria attributes, 404x840 dimensions, and `data-mm-mode="load"` stay unchanged.
- `LifecycleFigure` returns the same markup on every page; each page embeds one figure, so per-document ids stay unique.

## Test cases

1. **Loop CSS is generated on one shared cycle.** The unit test above fails before the module exists and passes after, proving zero delay, the 2530ms cycle across four effect types, slot start percentages, preserved from/to declarations, the inserted slot attributes, and the 100% hidden reset.
2. **Loop rules stay inside reduced-motion protection.** In the real `ticket-lifecycle.svg`, the last `<style>` starts with the media opening, brace-matching stays within it, every `mm-loop-` keyframe and rule is inside, and the body's `data-mm-loop` values equal the rule selectors.
3. **The asset keeps accessibility and dimensions.** Existing id, title, desc, aria, 404x840, and no-script assertions stay green.
4. **One figure on three pages.** Home, Workflow, and FAQ each contain exactly one `<figure class="lifecycle-diagram">` with the exact alt and caption; after slice 2 no page references `sdlc-workflow.svg`.
5. **Layout contract.** CSS contains `grid-template-columns: 438px minmax(0, 1fr)`, the 68rem collapse, and the 30rem full-bleed and padding rules.
6. **Workflow cleanup.** Workflow has no `workflow-diagram` figure and no `The lifecycle is:` paragraph.
7. **Workflow asset removed.** Slice 2 asserts `join(siteDist, "diagrams", "sdlc-workflow.svg")` does not exist; the historical-only `git grep` check is in the verification commands.

## Verification commands

- `pnpm docs:diagram` exits 0 and `git status --porcelain -- site/public/diagrams` is empty.
- `pnpm vitest run src/core/docs-site.test.ts src/core/loop-diagram-motion.test.ts` passes.
- `pnpm check` exits 0.
- `git grep -l sdlc-workflow` (after slice 2) matches only historical records under `docs/reports`, `docs/plans`, `docs/specs`, and `docs/discoveries`.
- Browser QA with headless Chrome: captures at two times show the reveal cycling, a reduced-motion capture shows the finished diagram, and layout captures at 1280px, 1024px, and 390px show the two-column and stacked states with readable labels.

## Docs and generated updates

- `site/public/diagrams/ticket-lifecycle.svg` regenerated with loop CSS.
- `site/public/diagrams/sdlc-workflow.svg` deleted.
- `README.md` and `docs/agents/release.md` updated as above.

## Rollback and stop points

Revert the commits per slice. Stop and route back to planning if the shared-cycle loop is not clean, a supported browser hides the diagram or ignores the loop, the two-column layout drops the figure below readable width, or removing the workflow asset needs changes beyond the named files.

## Open gaps

None.
