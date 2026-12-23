---
title: Compact workflow strip replacing the tall lifecycle diagram
status: active
date: 2026-12-23
Supersedes: docs/plans/2026-12-22-improve-sdlc-lifecycle-diagrams.md
---

# Compact workflow strip replacing the tall lifecycle diagram

## Ticket

- Ticket: https://github.com/cdierkens/skills/issues/51 (follow-up to #49)
- Problem: the tall state diagram (404x840) added in the earlier #51 work reads as bulky. On Home it sits beside two short paragraphs leaving half the column blank. On Workflow it repeats the eight-row stage table beside it. On FAQ it interrupts a Q&A list whose prose already states the stages and rules. The value audit is `docs/discoveries/2026-12-23-lifecycle-diagram-value-audit.md`.
- Intended outcome: one compact, wide, looping workflow strip on the Workflow page only, above the Stages table. Home restores its compact text stage line. FAQ returns to prose only. The tall diagram is retired.
- Done criteria: only Workflow shows a diagram; it is a single-row strip 1000x168 rendering at 100% on 1280px with labels of about 13.18px or more down to the 62rem hide breakpoint; `pnpm check` is green; browser checks show the looping reveal, the reduced-motion static state, and no diagram on Home or FAQ; the tall state diagram and Mermaid dependency are gone.
- Supersedes: `docs/plans/2026-12-22-improve-sdlc-lifecycle-diagrams.md` (currently `active`); set its status to `superseded` and point ticket #51 at this plan after approval.

## Scope and non-goals

- In scope: a hand-built generated SVG strip in `site/scripts`, Workflow page placement, removal of the tall diagram from Home and FAQ, removal of the shared figure helper, the two-column grid CSS, the Mermaid loop post-processor, the tall `ticket-lifecycle.svg`, and `@dierkens.dev/mermaid-motion`; tests and docs updates.
- Non-goals: changing the Workflow stage table, the Home or FAQ prose, `docs/SDLC.md` rules, the release contract's commands, inline SVG, client JavaScript, or other site pages.

## Behavior and systems model

- Actor: a Workflow reader scanning the lifecycle shape before reading the stage table.
- Strip content: eight numbered pills in one horizontal row matching the table rows: 1 Discover, 2 Plan, 3 Spec, 4 Implement, 5 Review, 6 Validate, 7 Release, 8 Follow-up. Arrows between adjacent pills. A curved loop arrow beneath from Review back to Implement labeled `revise, max 3`. One dashed note beneath the row: `Blocked or low confidence at any stage: escalate to the human`.
- Dimensions: viewBox `0 0 1000 168`; pills 106x40 starting at x=20 with 15px gaps; text 15px in the site serif stack; loop arrow at y 86-100 with label at y 112; escalation note at y 126-158.
- Rendered size: the image card adds 1rem padding each side and a 1px border each side (34px). The figure box is capped at 1034px (1000 + 34), so at 1280px (inner content width 1056px) the SVG renders at exactly 1000px and 15px labels stay 15px. At 1024px the figure box is 942px, the SVG content 908px, a 0.908 scale, and labels 13.6px. At 992px (62rem) the scale is 0.879 and labels 13.18px. The minimum accepted rendered label size is 13px, which the scale crosses near 979px, so the 62rem hide breakpoint is conservative by about one rem.
- Accessibility: SVG root `id="workflow-strip"`, native `<title id="workflow-strip-title">` and `<desc id="workflow-strip-desc">`, `aria-labelledby` and `aria-describedby`, `role="img"`. Page `<img>` alt: "SDLC workflow strip: eight stages in a row, numbered 1 to 8: Discover, Plan, Spec, Implement, Review, Validate, Release, Follow-up. A review revision loop returns from Review to Implement and caps at 3 rounds. Blocked or low-confidence checks at any stage escalate to the human." Caption: "Eight stages from Discover to Follow-up. Review can send a ticket back to Implement up to 3 times; blocked or low-confidence checks escalate to the human."
- Animation: one 4500ms cycle built with CSS keyframes inside the SVG. Pill i (0 to 7) begins at `i*220ms` and pops over 260ms, so the last pill finishes at 1800ms. Arrows draw with their targets. The loop arrow starts at 1620ms over 300ms and its label starts at 1800ms over 260ms. The escalation note starts at 1900ms over 300ms. Reveal completes at 2200ms, holds 2000ms, fades out over 300ms, then repeats with `animation-iteration-count: infinite` and `animation-delay: 0s`. Every animation rule sits inside `@media (prefers-reduced-motion: no-preference)`; under reduce the strip renders finished and static.
- Placement: Workflow is h1, lede, figure (border-box width capped at 1034px), then the Stages section and the rest of the page full width. No two-column grid.
- Narrow screens: below 62rem (992px) the figure is hidden; the stage table remains the tablet and mobile view. At the 62rem boundary the figure box is 912.6px and labels render at 13.18px; the 13px floor crosses near 979px, so 62rem is a conservative hide point.
- Removal path: `ticket-lifecycle.svg`, `loop-diagram-motion.ts`, `lifecycle-figure.ts`, `.diagram-grid` and `.lifecycle-diagram` rules, and the `@dierkens.dev/mermaid-motion` dependency leave the repo; the render script builds only the strip.

## Approach and tradeoffs

Build the strip as a generated SVG from a stage list in TypeScript. A hand-built SVG gives a 1000px width at 15px text, readable at 100% on a 1280px screen, where a Mermaid horizontal flowchart measured 1322px without the loop and 1416-1543px with it, scaling text to 12-13px. A hand-built strip also needs no Mermaid runtime and no post-processing parser, so the loop CSS is authored directly.

Keep it to one looping reveal with the timings above. That preserves the attention behavior the human asked for earlier, on a shape that does not dominate the page, and uses a hold and pause long enough to read.

Use one escalation note instead of seven arrows. That is the part that made the tall diagram tall and wide; the caption and table carry the detail.

Show the strip only on wide screens. The table already serves narrow screens; shrinking a horizontal strip to phone width defeats readability.

## Decisions

1. One compact strip on Workflow only; Home and FAQ revert to their prior prose (human, 2026-12-23, choosing option 2 of the value audit).
2. Hand-built generated SVG, not a Mermaid flowchart (human, 2026-12-23).
3. Looping reveal with hold and pause (human, 2026-12-23).
4. One escalation note, not an arrow from every stage (human, 2026-12-23).
5. Strip above the Stages table, full width, grid removed (human, 2026-12-23).
6. Asset name `site/public/diagrams/workflow-strip.svg`, id and CSS class `workflow-strip` (agent; avoids colliding with the retired `sdlc-workflow` guards).
7. Strip hidden below 62rem with a 1034px border-box cap and 13px minimum rendered label size (agent; derived from the content and card padding math).
8. Remove `@dierkens.dev/mermaid-motion` and the Mermaid post-processor once no Mermaid diagram remains (agent; no unused dependency).
9. Stage pills carry numbers to tie to the table rows; text labels use short names (agent).
10. Exact alt and caption strings above (agent; tested on the Workflow page).

## Rejected alternatives

- Keep the tall Mermaid state diagram on Workflow only: still 404x840 and duplicates the table.
- Mermaid horizontal flowchart: too wide, small text at content width, and 7 escalation edges add height.
- Inline SVG for the strip: no need with a capped `<img>` and no scrolling effect required.
- Show a scaled strip on phones: text becomes unreadable.
- Keep the two-column grid: only existed to make the tall diagram fit; the strip is full width.
- Reuse the `sdlc-workflow.svg` and `.workflow-diagram` names: existing docs-site guards at `src/core/docs-site.test.ts:520,561-565,679-683` check that the retired name is absent from pages and dist.

## Repo facts

- Current Workflow page at 004e149 uses `.diagram-grid` with the stage table and `LifecycleFigure`; Home has the figure after a paragraph; FAQ has it between prose and the success check.
- `site/src/styles.css`: `.content` has `max-width: 72rem; padding: clamp(1rem, 4vw, 3rem);` with border-box sizing, so the inner width is 1056px at 1280px (padding capped at 3rem), 942px at 1024px, 912.6px at 992px, and 707px at 768px. The card adds 34px horizontal padding and border, so SVG content width is figure box minus 34.
- `site/src/styles.css` has `.lifecycle-diagram`, `.diagram-grid`, and 30rem rules from the earlier work.
- `site/scripts/render-diagrams.ts` renders only the Mermaid state diagram through `renderMermaidMotion` and `withLoopingMotion` (`site/scripts/loop-diagram-motion.ts`).
- `src/core/loop-diagram-motion.test.ts` tests the post-processor; `src/core/docs-site.test.ts` asserts the tall asset, slot counts, captions, layout, and the retired `sdlc-workflow` absence guards.
- `package.json:47` pins `@dierkens.dev/mermaid-motion`; `pnpm-workspace.yaml:7` pins `@dierkens.dev/mermaid-motion@0.1.0` under `minimumReleaseAgeExclude`.
- `README.md:124,148` mention the generated SDLC lifecycle diagram and `@dierkens.dev/mermaid-motion`.
- Measured with `@dierkens.dev/mermaid-motion` 0.1.0: flowchart LR short labels 1322x47 compact; with loop 1416-1484 wide; with pooled escalation 1493-1543x109.
- Baseline: `pnpm check` green at 004e149 with 22 test files and 185 tests.
- The Workflow table rows are `stages` in `site/src/pages/workflow.ts`: Discover and capture, Plan, Spec, Implement, Multi-lens review, Other validation, Release, Production follow-up.

## Slices

### Slice 1: Compact looping workflow strip on the Workflow page

- **Value:** the Workflow page opens with a readable one-row map of the lifecycle instead of an 840px diagram.
- **Scope:** new `site/scripts/workflow-strip.ts` exporting `class WorkflowStripError extends Schema.TaggedError<WorkflowStripError>()("WorkflowStripError", { message: Schema.String }) {}` and `buildWorkflowStrip(stages): Effect.Effect<string, WorkflowStripError>` returning the SVG string for the 1000x168 strip with pills, arrows, loop, escalation note, accessibility elements, and 4500ms loop CSS; it fails with `WorkflowStripError` when the stage list is not exactly eight entries or has an empty label; rewrite `site/scripts/render-diagrams.ts` to run `buildWorkflowStrip` on the stage list and write `site/public/diagrams/workflow-strip.svg` (remove the Mermaid import and loop post-processor call); Workflow page places the new figure between the lede and the Stages section, table full width, no `.diagram-grid`; `site/src/styles.css` adds `.workflow-strip` card rules with the figure box capped at 1034px and hides `.workflow-strip` below 62rem; update `src/core/docs-site.test.ts` for the new figure, alt, caption, layout rules, and the existing retired-name guards.
- **Behavior and failure paths:** reduce shows static finished strip; looping reveal holds and pauses; narrow screens hide the figure; a bad stage list fails through the Effect error channel with `WorkflowStripError` (no throw), which the script surfaces as its typed non-zero exit.
- **Acceptance criteria:** `workflow-strip.svg` has `id="workflow-strip"`, `title` and `desc` with aria references, viewBox `0 0 1000 168`, eight numbered stage labels, `revise, max 3`, the escalation note, no `<script`, keyframes with `animation-duration:4500ms` and `animation-iteration-count:infinite`, and all animation CSS inside the reduced-motion media query; Workflow HTML has exactly one figure with the exact alt and caption above the Stages section; CSS caps the figure box at 1034px and hides `.workflow-strip` below 62rem; a unit test flips `buildWorkflowStrip` with seven stages and sees `WorkflowStripError`.
- **Verification:** `pnpm docs:diagram`; focused vitest; headless Chrome at 1280 showing 15px labels with no clipping, at 1024 showing about 13.6px labels, at the 992px boundary shown and readable (about 13.18px), at 991px hidden, captures at two times showing reveal and hold, a reduced-motion capture, and layout at 390.
- **Docs updates:** none yet.
- **Depends on:** none.
- **Rollback or stop:** revert the slice; stop if labels wrap or clip at 100% on 1280px or at the 992px (62rem) boundary where labels render at about 13.18px.

### Slice 2: Remove the tall lifecycle diagram from Home and FAQ

- **Value:** Home and FAQ return to their concise prose; no duplicate lifecycle visuals.
- **Scope:** delete `site/public/diagrams/ticket-lifecycle.svg`, `site/scripts/loop-diagram-motion.ts`, `site/src/lifecycle-figure.ts`, and `src/core/loop-diagram-motion.test.ts`; Home restores its `<pre><code>` stage line; FAQ removes the figure; remove `.lifecycle-diagram` and `.diagram-grid` rules from `site/src/styles.css`; update `src/core/docs-site.test.ts` to assert Home's text line, no figure on Home or FAQ, the `workflow-strip` asset structure, and the 62rem hide rule.
- **Behavior and failure paths:** `pnpm docs:diagram` writes only `workflow-strip.svg`; `check:generated` still covers the directory; no site source or asset references `ticket-lifecycle.svg`.
- **Acceptance criteria:** Home contains the text stage line and no figure; FAQ contains no figure; no site source, stylesheet, or asset references `ticket-lifecycle.svg`, `.diagram-grid`, or `.lifecycle-diagram`; `pnpm check` green.
- **Verification:** `pnpm check`; `git grep` for retired names in `site/` and `src/` returns nothing; browser check of the three pages.
- **Docs updates:** none yet (README is updated in slice 3 so the tree stays consistent across slices; slice 2's acceptance covers site sources and assets only).
- **Depends on:** slice 1.
- **Rollback or stop:** revert the slice; stop if another page needs the shared helper.

### Slice 3: Drop the Mermaid dependency and update docs

- **Value:** no unused dependency or stale docs.
- **Scope:** remove `@dierkens.dev/mermaid-motion` from `package.json`, the lockfile, and `pnpm-workspace.yaml:7`; update `README.md:124,148` to name `site/public/diagrams/workflow-strip.svg` and describe it without Mermaid; leave `docs/agents/release.md` wording general as already authored.
- **Behavior and failure paths:** `pnpm install --frozen-lockfile` stays consistent; `pnpm docs:diagram` and `pnpm check` pass without the package.
- **Acceptance criteria:** no current-state source, config, or doc mentions `@dierkens.dev/mermaid-motion` or `ticket-lifecycle.svg` outside historical records; `pnpm check` green; lockfile and workspace config include no Mermaid packages.
- **Verification:** `pnpm install --frozen-lockfile`; `pnpm check`; `git grep mermaid-motion` and `git grep ticket-lifecycle`.
- **Docs updates:** `README.md`, lockfile, `pnpm-workspace.yaml`.
- **Depends on:** slice 2.
- **Rollback or stop:** revert the slice; stop if Mermaid remains imported anywhere current.

## Risks and stop points

- Hand-built SVG text metrics depend on the font stack; the 1000px width must be checked in a real browser at 1280 with the site serif font, and stop if labels wrap or clip. Label scale is derived from 15px and a 1.5px-per-pill safety margin inside each 106px pill.
- The loop CSS is hand-authored; verify reduced motion hides and static-renders correctly and that the hold is visible between reveals.
- Hiding the figure below 62rem must not leave an empty gap or broken layout.
- Removing a dependency touches the lockfile and workspace exclude list; CI on the PR exercises the frozen install.
- The concurrent session committed a feedback-link change to the site app earlier; this work stays in its own branch and must not revert it.

## Open questions

None.
