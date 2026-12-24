---
title: Improve SDLC lifecycle diagrams
status: superseded
date: 2026-12-22
---

# Improve SDLC lifecycle diagrams

## Ticket

- Ticket: https://github.com/cdierkens/skills/issues/51 (follow-up to #49)
- Problem: the ticket lifecycle diagram animates once on load, so a reader who scrolls to it only catches the tail. The lifecycle also appears three different ways (Home text line, Workflow flowchart, FAQ state diagram), and the tall narrow diagrams leave most horizontal space unused.
- Intended outcome: one lifecycle treatment across Home, Workflow, and FAQ with a repeating reveal, a capped figure placed beside prose or the gate table, and the redundant workflow flowchart retired.
- Done criteria: all three pages show the same looping lifecycle figure; labels stay readable at natural size on wide viewports and at about 92% scale on 390px; `pnpm check` is green; browser QA shows the reveal repeating with a pause and reduced motion showing the finished diagram; README and release-contract references match the single remaining diagram asset.

## Scope and non-goals

- In scope: a build-time CSS loop for the generated diagram, a shared lifecycle figure helper, Home, Workflow, and FAQ adoption, two-column layout CSS, removal of the workflow flowchart source and `site/public/diagrams/sdlc-workflow.svg`, docs-site tests, README, and the release contract's diagram wording.
- Non-goals: scroll-driven reveal (not possible in `<img>` without inline SVG or client JavaScript), inline SVG delivery, client JavaScript, changing `docs/SDLC.md` rules or the diagram's semantic content (stage names, escalation, 3-round cap), a general diagram registry, the Workflow gate table content, and the release contract's commands or environments.

## Behavior and systems model

- Actors: a docs reader scrolling any of the three pages.
- Figure: one generated SVG at `site/public/diagrams/ticket-lifecycle.svg` (`id="ticket-lifecycle"`, native `<title>`/`<desc>` with derived ids) referenced by a shared helper with one alt text and one caption. Alt: "Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds." Caption: "Ticket lifecycle from backlog to closed. Each owning stage replaces the previous stage label; blocked or low-confidence checks escalate to the human, and the review fix loop caps at 3 rounds."
- Pages: Home replaces the `<pre><code>` stage line in "How work moves"; Workflow replaces the flowchart figure above the stage table and drops its duplicate lifecycle text line; FAQ keeps its figure in the SDLC section.
- Animation: mermaid-motion `mode: "load"`, then a build-time post-process that rewrites the animated elements onto one shared cycle. Phase model: every element gets `animation-delay: 0`, `animation-duration: <cycle>`, and `animation-iteration-count: infinite`, with its original slot baked into per-element keyframe percentages (hidden before the slot, reveal over a short fraction, hold, pause, hidden at 100%), so all elements restart together. Under `prefers-reduced-motion: reduce` the diagram renders finished and static, and the loop rules stay inside the `no-preference` media query.
- Layout: Home and Workflow sections become a two-column grid with a 438px figure track (404px SVG plus 1rem padding each side and a 1px border) and `minmax(0, 1fr)` for prose or table, gap 2rem. The combined minimum is 438 + 32 + 512 = 982px (about 61.4rem), so the grid collapses below 68rem with slack for the 32rem gate table. FAQ stays single column (intro, figure and caption, success check).
- DOM order: Home is `section(h2, intro paragraph, grid(figure, div(two paragraphs)))`; Workflow is `section(grid(figure, div(h2 Stages, paragraph, table)))`; FAQ keeps `section(h2, intro, figure with caption, success check)`. Stacked order equals DOM order, so the figure comes before the paired prose or table in Home and Workflow, and after the intro on FAQ.
- Removal path: with the Workflow flowchart gone, `render-diagrams.ts` keeps one diagram definition, `sdlc-workflow.svg` is deleted, and every current-state reference points at the single asset.
- Failure paths: if a clean loop with a pause cannot be produced by CSS post-processing, stop and escalate rather than shipping a flickering diagram; if a browser hides the diagram or ignores the loop, stop; if the two-column layout squeezes the figure below 100% scale, fall back to a single capped column.

## Approach and tradeoffs

Keep the static `<img>` pipeline and loop the timed reveal. Scroll mode is not viable inside `<img>`: a pixel-identical crop of the scroll-mode SVG is unchanged at outer scroll positions 0, 150, and 300, because the image document has no outer scroll container; inline SVG does track scroll but would require rebuilding the complex generated SVG through Effect UI's SVG element tree. Looping is the only no-JavaScript way to make the reveal grab attention on arrival.

Keep the vertical orientation. Left-to-right is 1729x215 with the repo config, and the site content is at most 1152px wide, so labels would shrink to about 67% (roughly 11px). Two columns recover the horizontal space without shrinking text.

Keep all seven escalation edges. With the repo config they cost both width and height (full 404x840, one escalation edge 298x689, none 182x673), but removing them would misrepresent that any stage can block; the human kept them knowing the cost.

Retire the workflow flowchart. The lifecycle state diagram carries more information (stage labels, blocked paths, review loop) and the gate table already holds the per-stage detail, so keeping both flow visuals on one page is duplication.

## Decisions

1. Loop the reveal with a pause, instead of scroll-driven (human, 2026-12-22, after the `<img>` limitation was measured).
2. Same lifecycle diagram on Home, Workflow, and FAQ (human, 2026-12-22).
3. Keep all escalation edges; cap the figure and use a two-column section rather than horizontal orientation (human, 2026-12-22, after the 1729px horizontal measurement).
4. Retire the workflow flowchart and `sdlc-workflow.svg` (human, 2026-12-22).
5. Shared figure helper with identical alt text and caption everywhere (agent; keeps one treatment literal).
6. Home replaces its text stage line with the figure, and Workflow drops its duplicate lifecycle text line (agent; follows decisions 2 and 4).
7. Delivery stays `<img>` with build-time SVG, no inline SVG or client JavaScript (agent; preserves the #49 constraints and the no-JS property).
8. FAQ stays single column; Home and Workflow get the two-column grid (agent; FAQ has no substantial side content).
9. Figure track 438px and a 68rem breakpoint, derived from the measured widths (agent).
10. Tests assert the figure on all three pages, the exact alt and caption, the loop keyframes, accessible naming, reduced-motion media, dimensions, and no script (agent).
11. Phase model: one shared cycle with slots baked into per-element keyframes, delay 0, infinite iterations (agent; resolves the round 3 contradiction that delays only apply once).
12. Migrate the shared card and caption selectors from `.workflow-diagram`/`.faq-diagram` to `.lifecycle-diagram` (agent).
13. Below 30rem, reduce the figure padding to 0.5rem so the 390px layout renders at about 92% instead of 80% (agent).

## Rejected alternatives

- Scroll-driven reveal: does not work inside `<img>`, and inline SVG is a large SVG-tree spike.
- Replay on viewport entry with JavaScript: breaks the no-client-JavaScript property.
- Keep the one-shot animation: misses the reader's attention goal.
- Loop with no pause: constant motion is more distracting and harder to read.
- Horizontal orientation: unreadable at page width (1729px against 1152px).
- Two responsive assets via `<picture>`: most work and two generated files to keep fresh.
- Keep the workflow flowchart alongside: duplicate flow treatments on one page.
- Trim escalation edges: it does shrink the diagram (840 to 673), but loses the any-stage escalation meaning.

## Repo facts

- `site/scripts/render-diagrams.ts` defines both diagrams, uses `mode: "load"` (line 124), and writes `ticket-lifecycle.svg` plus `sdlc-workflow.svg`.
- `site/src/pages/home.ts:72` holds the text stage line; `site/src/pages/workflow.ts:62-67` embeds the flowchart and line 71 repeats the lifecycle text above the stage table; `site/src/pages/faq.ts:66-74` embeds the state diagram with caption.
- `site/src/styles.css:183-213` holds the shared card and caption styles; content max width is 72rem (line 128) and the gate table has a 32rem min width (line 307).
- `src/core/docs-site.test.ts`: home stage-summary assertion around 211, FAQ figure assertions 476-489, workflow image at 505, workflow asset at 550, ticket lifecycle asset at 563-576.
- `README.md:124` says "generated SDLC diagrams" and `README.md:148` names both assets; `docs/agents/release.md:15` refers to both diagram assets.
- `package.json:21-22` wires `docs:diagram` and `docs:build`; `check:generated` covers `site/public/diagrams`.
- Measured with the installed `@dierkens.dev/mermaid-motion` 0.1.0 and the repo's Mermaid source and config: vertical 404x840, horizontal 1729x215, one escalation edge 298x689, escalation edges removed but Blocked kept 242x712, no Blocked node at all 182x673.
- Measured delivery fact: the view() timeline tracks scroll in inline SVG but not inside `<img>`; the scroll-mode SVG is pixel-identical for the same image region at outer scroll 0, 150, and 300.
- Measured loop fact: a naive `animation-iteration-count: infinite` override keeps moving but overlaps redraws, because nodes, edges, labels, and markers have different durations and drift apart across cycles (captured at 1s, 2s, 3s, 4s, and 6s in headless Chrome). A clean loop needs a generated shared-cycle keyframe set with a short reveal fraction, per element type, plus a hold and pause.
- Baseline: `pnpm check` green at `92ed646` with 21 test files and 172 tests.

## Slices

### Slice 1: Looping shared lifecycle figure on three pages

- **Value:** the reveal repeats so a reader arriving mid-page still sees it, and the same lifecycle treatment appears on Home, Workflow, and FAQ.
- **Scope:** keep `mode: "load"` and add a post-process in `render-diagrams.ts` that generates per-element keyframes on one shared cycle (slot baked in, delay 0, short reveal fraction, hold, pause) and rewrites the animated elements to infinite iterations; add `site/src/lifecycle-figure.ts` exporting the figure with the shared alt and caption recorded above; use it in `home.ts`, `workflow.ts`, and `faq.ts` (Home replaces the text stage line, Workflow replaces the flowchart figure and removes line 71); migrate the shared card and caption selectors at `styles.css:183-213` to `.lifecycle-diagram` and add the two-column grid, capped figure, and narrow-screen padding; update `src/core/docs-site.test.ts` for the affected assertions (home stage-summary around 211, FAQ figure 476-489, workflow image 505 now lifecycle) and add figure-on-all-three-pages, exact-copy, and loop assertions (shared duration, iteration count, zero delay, rules inside the reduced-motion media query). The workflow asset test at 550 stays until slice 2 deletes it.
- **Behavior and failure paths:** reduced motion shows the finished diagram; one figure per page keeps ids unique; below 68rem the figure stacks in DOM order; the shared cycle restarts every element together after the pause.
- **Acceptance criteria:** all three pages contain `<figure class="lifecycle-diagram">` with `src="/diagrams/ticket-lifecycle.svg"` and the exact alt and caption; the asset keeps `data-mm-mode="load"`, has a loop with one shared duration and infinite iterations, title/desc with aria references, reduced-motion media containing the loop rules, no `<script>`, and 404x840 dimensions; the figure track is 438px and the section is two columns at or above 68rem; at 390px the figure renders at about 92%; Workflow has no lifecycle text line.
- **Verification:** `pnpm docs:diagram`; `pnpm vitest run src/core/docs-site.test.ts`; headless Chrome captures at two times showing the reveal restart, plus reduced motion; layout screenshots at 1280px, 1024px, and 390px.
- **Docs updates:** none yet.
- **Depends on:** none.
- **Rollback or stop:** revert the slice; stop if the CSS-only loop is not clean, if a supported browser ignores it, or if the diagram is hidden.

### Slice 2: Retire the workflow flowchart

- **Value:** one flow treatment across the site and a shorter Workflow section.
- **Scope:** remove the workflow definition and its `sdlc-workflow.svg` write from `render-diagrams.ts`; delete `site/public/diagrams/sdlc-workflow.svg`; drop the workflow image and asset tests (505, 550); update `README.md:124,148` and `docs/agents/release.md:15` to the single diagram asset.
- **Behavior and failure paths:** `pnpm docs:diagram` regenerates only the lifecycle SVG; `check:generated` still covers the directory; no page references a missing asset.
- **Acceptance criteria:** no current-state source or doc references `sdlc-workflow.svg`; Workflow shows only the lifecycle figure; `pnpm check` green.
- **Verification:** `pnpm check`; `git grep sdlc-workflow` matches only historical records (`docs/reports`, `docs/plans`, `docs/specs`, `docs/discoveries`); browser check of Workflow.
- **Docs updates:** `README.md`, `docs/agents/release.md`.
- **Depends on:** slice 1.
- **Rollback or stop:** revert the slice; stop if another current-state file needs the old asset.

## Risks and stop points

- A looping animation can distract or burn CPU. Keep the pause long, respect reduced motion, and stop if the loop cannot be made calm.
- The loop is a CSS post-process over generated output. If a mermaid-motion upgrade changes the animation structure, the loop may silently break; the docs-site test asserts the override and browser QA checks the repeat.
- Browser support for the override in SVG `<img>` documents is verified in Chrome first; stop if Safari or Firefox ignores it.
- Two-column layout can squeeze the diagram at mid-size widths; the 68rem breakpoint keeps the gate table above its 32rem min width, `max-width: 100%` guards the figure, and QA checks 1280px, 1024px, and 390px.
- Removing `sdlc-workflow.svg` touches the release contract that was just made change-relative; keep the wording general (diagram assets) so it does not go stale again.
- The diagram SVG is deterministic on this machine only; CI on the PR exercises Linux.

## Open questions

None.
