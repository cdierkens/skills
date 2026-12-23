---
title: Improve SDLC lifecycle diagrams code spec review 1
status: superseded
date: 2026-12-22
Supersedes: docs/specs/2026-12-22-improve-sdlc-lifecycle-diagrams.md
---

# Improve SDLC lifecycle diagrams code spec review 1

## Source

- Ticket: https://github.com/cdierkens/skills/issues/51
- Plan: `docs/plans/2026-12-22-improve-sdlc-lifecycle-diagrams.md` (status `active`, human-approved 2026-12-22)
- Original spec: `docs/specs/2026-12-22-improve-sdlc-lifecycle-diagrams.md`
- Review report: `docs/reports/review-change-ticket-51-round-1.report.json` (`revise`, confidence 86)
- Accepted findings: F1 release-contract wording, F2 loop guard accepts unmodeled animation, F3 unnamed groups in errors, F4 missing layout test, F5 slot equality passes for the wrong reason, F6 caption prefixes, F7 no page guard for the retired asset. Advisory: F8 error-path tests, F9 rule-to-keyframe link, F10 duplicate `.lifecycle-diagram` margins.
- Glossary and ADRs: no new terms; ADR 0019 and ADR 0020 context applies.

## Change summary

Fix only the accepted review findings and the three advisories within the approved plan behavior. The loop post-processor becomes strict about unmodeled mermaid-motion output and names the failing group; the tests gain the layout contract, body-only slot equality, exact captions, a page-level retired-asset guard, error-path cases, and a rule-to-keyframe link; the duplicated `.lifecycle-diagram` block is merged and its margins scoped out of the grid; the release contract's rollback readback stops naming two assets. No change to the diagram content, the shared figure copy, the loop phase model, or the page structure.

## Code touchpoints

### `site/scripts/loop-diagram-motion.ts`

- Group scanning: match every `<g ... data-mm="<kind>" ...>` in document order. Accept only `edge`, `node`, and `label`; any other kind fails with `LoopMotionError` `group <data-id>: unsupported data-mm <kind>`.
- Group identity: read `data-id="<value>"` from the group tag for messages, falling back to `group <index>`.
- Child matching: in each segment, count occurrences of the required class marker. Fail unless the count is exactly one, with `group <id>: expected one <class>, found <n>`.
- Node effects: read `data-mm-effect`; fail unless it is `pop`, with `group <id>: unsupported node effect <effect>`.
- Label segments: run the animated-class check with an allowed set of none before returning, so a child such as `mm-message-text` fails with `group <id>: unmapped animated class <class>`.
- Keep the existing keyframe, delay, duplicate-tag, and zero-slot errors, each prefixed with the group id where a group is involved.

### `site/src/styles.css`

- Merge the two `.lifecycle-diagram` blocks into one: `margin: 2rem 0; text-align: center;` (the bottom margin keeps the FAQ spacing).
- Add `.diagram-grid .lifecycle-diagram { margin-block: 0; }` only, so the 30rem `margin-inline: -1rem` full-bleed still applies inside the grid.
- Keep the image, caption, `.diagram-grid`, 68rem, and 30rem rules unchanged.

### `docs/agents/release.md:15`

- Change the rollback clause `curl all six pages and both diagram assets after redeploy` to `curl all six pages and the diagram assets the ticket changes after redeploy`.

### `src/core/docs-site.test.ts`

- Home, Workflow, and FAQ caption assertions: import `lifecycleCaption` from `../../site/src/lifecycle-figure` and assert `<figcaption>${lifecycleCaption}</figcaption>`; also assert exactly one `class="lifecycle-diagram"` on each of the three pages.
- Slot equality: slice the SVG before the last `<style>` for body slots, extract rule selectors from the appended style, and assert sorted unique set equality in both directions plus equal unique counts (the asset has 46 body attributes deduplicated to 30 slots and 30 rules). Also assert the raw body occurrence count is 46, so deleting one occurrence of a duplicated slot value still fails.
- Layout contract test: read `site/src/styles.css` and assert the `.diagram-grid` block contains `grid-template-columns: 438px minmax(0, 1fr);`, the `@media (max-width: 68rem)` block contains a `.diagram-grid` rule with `grid-template-columns: minmax(0, 1fr);`, the `@media (max-width: 30rem)` block contains `margin-inline: -1rem;` and `padding: 0.5rem;`, the grid figure reset is exactly `margin-block: 0;` (never `margin: 0;`), and the track equals the SVG root width 404 plus 32 plus 2.
- Retired asset page guard: for each built page, assert the HTML does not contain `sdlc-workflow`.

### `src/core/loop-diagram-motion.test.ts`

- Add failure cases with `Effect.flip`: missing keyframe, edge without `mm-marker`, node without `mm-body`, node with `data-mm-effect="fade"`, unknown `data-mm` group, label with `class="mm-message-text"` child, edge with two `mm-draw` children, an edge group without `--mm-delay` asserting the message starts with `group edge0:`, and a fixture with no animated elements. Add `data-mm-effect="pop"` to the happy-path fixture node. Assert `_tag` is `LoopMotionError` and the message contains the group id where applicable.
- Add rule-to-keyframe linkage: for the appended style, every `[data-mm-loop="X"]{animation-name:Y` has `@keyframes Y{`, and every `@keyframes Y{` has a rule with `animation-name:Y`.

## Data and interface shapes

- `withLoopingMotion` still takes and returns SVG strings with error channel `LoopMotionError`.
- No generated SVG output changes for the current asset: the stricter guard passes on the pinned mermaid-motion 0.1.0 output.
- No page markup changes.

## Test cases

1. **Strict guard fails on unmodeled output.** The nine failure fixtures above each return `LoopMotionError`; before the fix the multiple-child, unknown-group, label, and node-effect cases return success.
2. **Body slot set equals rule selector set.** Deleting any single body `data-mm-loop` attribute fails (raw occurrence count), adding an orphan rule fails, and the unique sets match.
3. **Layout contract.** Changing the 438px track, either breakpoint, or the 30rem rules fails the CSS test; the track assertion is derived from the SVG width.
4. **Exact shared copy.** Home, Workflow, and FAQ each contain exactly one figure with the exact alt and `<figcaption>${lifecycleCaption}</figcaption>`.
5. **No retired asset references.** Re-adding `sdlc-workflow.svg` to any page fails.
6. **Rule and keyframe names agree.** Renaming either side alone fails the linkage assertion.
7. **Existing behavior stays green.** The focused suites and `pnpm check` pass, and `pnpm docs:diagram` leaves `site/public/diagrams` unchanged.

## Verification commands

- `pnpm vitest run src/core/loop-diagram-motion.test.ts src/core/docs-site.test.ts` passes.
- `pnpm docs:diagram` exits 0 and `git status --porcelain -- site/public/diagrams` is empty.
- `pnpm check` exits 0.

## Docs and generated updates

- `docs/agents/release.md` rollback wording.
- No generated SVG changes.

## Rollback and stop points

Revert the review-fix commit. Stop and route back to planning if a fix changes the loop phase model, the shared figure copy, or page structure, or if the stricter guard rejects the pinned mermaid-motion output.

## Open gaps

None.
