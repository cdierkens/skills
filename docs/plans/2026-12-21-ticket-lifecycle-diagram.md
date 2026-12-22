---
title: Animated ticket lifecycle diagram on the FAQ
status: active
date: 2026-12-21
---

# Animated ticket lifecycle diagram on the FAQ

## Ticket

Ticket #49: https://github.com/cdierkens/skills/issues/49

Problem: the FAQ explains how a ticket moves through the SDLC in two prose paragraphs (`site/src/pages/faq.ts:61-69`), while the docs site has only one diagram, the eight-stage flowchart on the Workflow page. The ticket lifecycle, stage labels, escalation path, fix cap, and closure rules have no visual model.

Intended outcome: the FAQ shows a compact animated `stateDiagram-v2` of a ticket moving from Backlog with no stage label through the seven `stage:*` labels to CLOSED, with a blocked/escalated state and the 3-round review fix loop shown in the diagram. It is rendered at build time with `@dierkens.dev/mermaid-motion` 0.1.0 as a standalone SVG referenced by the FAQ page, with accessible naming, a caption, and tests.

Done criteria: the diagram asset and FAQ figure exist; accessible naming, reduced-motion guard, no script, and key lifecycle labels are tested; the existing workflow asset stays stable; the README diagram note matches; `pnpm check` passes.

## Scope and non-goals

In scope:

- Extend the existing diagram render script minimally to render two diagrams, preserving the current workflow diagram output and asset path.
- Add the generated `site/public/diagrams/ticket-lifecycle.svg` asset.
- Add the diagram figure, alt text, and `figcaption` inside the existing FAQ section, with shared card styling.
- Add docs-site tests for the FAQ markup and ticket lifecycle SVG asset.
- Update the README diagram note to cover both diagrams and the scoped package name.

Non-goals:

- Adding a sequence diagram to the Workflow page, diagrams to Home or Getting Started, or any other new page diagram.
- Changing the existing workflow diagram content, motion, accessible naming, or output. Its accessible-naming cleanup is separate discovery candidate 4.
- Inline SVG delivery, scroll mode, or the Effect UI raw-HTML feasibility spike (discovery candidate 5).
- A general diagram registry, remark plugin integration, theming recipe, or `animateMermaidSvg` migration.
- Rewriting the FAQ prose or changing `docs/SDLC.md` rules.
- Adding client JavaScript, dependencies, deploy actions, or unrelated tracker state.

## Behavior and systems model

Build path: `site/scripts/render-diagrams.ts` (renamed from `render-workflow-diagram.ts`) defines two diagram sources and their render options, calls `renderMermaidMotion` at build time with the shared `themeVariables`, applies `withIntrinsicSize`, and writes deterministic SVG files under `site/public/diagrams/`. `pnpm docs:diagram` runs the script and `pnpm docs:build` runs it before Vite. Vite copies the public assets into the built site. No browser or client JavaScript is involved in rendering.

FAQ page path: the Effect UI FAQ page embeds `/diagrams/ticket-lifecycle.svg` through an `<img>` with a descriptive `alt` and a `<figcaption>` inside a `figure.faq-diagram`. The figure sits in the "How does a ticket move through the SDLC?" section after the first prose paragraph and before the success-check paragraph. Both existing paragraphs stay unchanged. The exact page copy is:

- `alt`: `Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds.`
- `figcaption`: `Ticket lifecycle from backlog to closed. Each owning stage replaces the previous stage label; blocked or low-confidence checks escalate to the human, and the review fix loop caps at 3 rounds.`

Diagram model:

- Start state enters `Backlog (no stage label)`.
- Main flow: `Backlog` -> `Plan (stage:plan)` -> `Spec (stage:spec)` -> `Implement (stage:implement)` -> `Review (stage:review)` -> `Validate (stage:validate)` -> `Release (stage:release)` -> `Follow-up (stage:follow-up)` -> CLOSED end state.
- `Blocked / escalated` state receives transitions from all seven stage states: `Plan`, `Spec`, `Implement`, `Review`, `Validate`, `Release`, and `Follow-up`. This matches the FAQ rule that blocked checks and low-confidence or authority decisions escalate to the human and the `docs/SDLC.md` human-stop and `blocked` rules for Implement and Production follow-up.
- `Review` has a loop back to `Implement` labeled `revise, max 3`.
- Mermaid source includes `accTitle: Ticket lifecycle` and an `accDescr` describing the lifecycle, escalation, and fix cap. The render call passes an explicit unique `id: "ticket-lifecycle"` and no `title` option, so Mermaid's native `<title>`/`<desc>` and `aria-labelledby`/`aria-describedby` are preserved.
- Motion uses `mode: "load"`, default timings, `respectReducedMotion: true`, the shared site `themeVariables`, and compact state spacing (`state: { nodeSpacing: 10, padding: 4, rankSpacing: 20 }`). The current Mermaid 13 render is about 404px wide by 840px tall with 11 node animations and 17 edge animations, no generic fallback, and no script. Mermaid renders the `Blocked / escalated` label across two `<tspan>` lines, so tests assert `data-ast="n:Blocked"` or both text pieces rather than one contiguous string.

Failure and recovery paths:

- Invalid Mermaid source or a render failure fails the typed render error and exits nonzero, so `pnpm docs:build` stops before Vite and no site build is produced from broken input.
- A filesystem write failure fails the script with a nonzero exit.
- A missing or drifted diagram asset fails docs-site tests.
- A refactor that changes the workflow SVG output is a regression and stops the slice until the output matches byte for byte.
- Reduced-motion users see the finished diagram immediately because motion stays behind `prefers-reduced-motion: no-preference`.
- Screen-reader users get the page `<img alt>` and visible `figcaption`; direct SVG consumers get the native `<title>` and `<desc>`.
- If browser QA shows labels are clipped or unreadable at natural size, stop and adjust spacing, label wording, or caption before considering the slice complete.
- If browser QA shows the `<img>` does not play its load animation in a supported browser, stop before release and escalate with a decision overview. The options are accepting a static `<img>` because the accessible text and caption remain complete, or opening the separate inline SVG and scroll-mode spike; do not ship or document the diagram as animated if the supported browser check fails.

## Approach and tradeoffs

Extend the existing render script into two diagram definitions that share the palette and intrinsic-size helper. Rename the script file to `site/scripts/render-diagrams.ts` because it now renders more than the workflow diagram, keep the existing `pnpm docs:diagram` command name to avoid unnecessary contributor churn, and keep the workflow output path and bytes stable. This adds a small amount of shared structure without building the general registry deferred in the discovery. A separate second script was rejected because it would duplicate theme variables, rendering, error handling, and file writing.

Use `stateDiagram-v2` because the FAQ asks about lifecycle states and transitions, and Mermaid state diagrams get full node and edge scheduling from mermaid-motion. The full compact state model, including the blocked/escalated state and review loop, fits in roughly 404x840 at compact state spacing and shows the rules directly instead of hiding them in prose. The tradeoff is a taller image than the Workflow flowchart; the same centered card treatment and responsive `max-width: 100%` keep it consistent with the page.

Keep the FAQ prose authoritative and add the figure and caption rather than replacing or rewriting text. Add a `faq-diagram` class with the same card treatment as `workflow-diagram` plus caption styling, leaving the Workflow page markup untouched. Use native Mermaid `accTitle`/`accDescr` plus page `alt` and `figcaption` so both the page and the standalone asset carry accessible names and descriptions.

## Decisions

Human decisions from planning round 1 (accepted 2026-12-21):

- Use the full compact state diagram: Backlog with no stage label, all seven `stage:*` labels, CLOSED, a `Blocked / escalated` state connected from all seven stage states, and a `Review --> Implement: revise, max 3` loop. The human accepted the recommendation; the exact transition set was corrected during planning to cover Implement and Production follow-up as well as the other human-stop stages.
- Place the figure inside the existing "How does a ticket move through the SDLC?" FAQ section after the first paragraph and before the success-check paragraph, keep both prose paragraphs unchanged, and add a `figcaption`. The human accepted the recommendation.
- Use the same centered card treatment as the Workflow diagram at natural width and height rather than shrinking it or using a horizontal layout. The human accepted the recommendation.

Agent decisions recorded for visibility:

- Use Mermaid native `accTitle`/`accDescr` and explicit `id: "ticket-lifecycle"`; do not pass the `title` option, which would override native accessible names. Use the exact `alt` and `figcaption` copy recorded in the behavior model on the FAQ page.
- Use `mode: "load"`, default timing options, `respectReducedMotion: true`, shared `themeVariables`, and compact state spacing to keep the diagram readable.
- Rename `site/scripts/render-workflow-diagram.ts` to `site/scripts/render-diagrams.ts` and update `package.json` script paths while keeping the `pnpm docs:diagram` command and workflow output path stable. Rename the typed error to a diagram-neutral name.
- Add focused docs-site tests for the FAQ figure, alt, caption, and ticket lifecycle SVG attributes and labels; leave the existing workflow assertions intact.
- Update `README.md` site layout and diagram note to describe both diagrams and the scoped `@dierkens.dev/mermaid-motion` package.
- No new glossary terms and no ADR are needed; this is a small, reversible docs-site change using accepted decisions in ADR 0019 and ADR 0020.

## Rejected alternatives

- Minimal happy-path diagram with escalation and fix cap only in the caption: rejected by the human in favor of showing the blocked/escalated state and review loop directly.
- Horizontal `direction LR` state diagram: rejected after a render probe produced a 2530px-wide diagram for the eight-stage chain, which would shrink labels too much in the page column.
- Mermaid notes for escalation and the fix cap: rejected after a probe produced a 1053x683 layout with a generic fallback; explicit states and edges are clearer and fully scheduled.
- Flowchart instead of a state diagram: rejected because the FAQ describes ticket states and transitions, and `stateDiagram-v2` expresses them directly with full mermaid-motion node and edge scheduling.
- Inline SVG or scroll mode: out of scope; Effect UI's current tag vocabulary and upstream scroll ordering issue are separate work, and the existing Workflow diagram uses load-mode `<img>`.
- A separate `render-faq-diagram.ts` script: rejected because it would duplicate theme, render, error, and file-writing logic.
- Adding accessible naming to the existing workflow diagram in this ticket: rejected as out of scope; keep the workflow asset byte-identical and leave that cleanup to the separate accessible-naming candidate.
- Rewriting the FAQ prose: rejected because the prose and success check are authoritative and already tested; the diagram is additive.

## Repo facts

- `site/src/pages/faq.ts:61-69` contains the "How does a ticket move through the SDLC?" section with two prose paragraphs and no figure.
- `docs/SDLC.md:10-19` defines the eight stages and human stops; `docs/SDLC.md:167` defines the stage labels, backlog no-label rule, replacement behavior, and `blocked` on escalation; ADR 0019 defines the 3-round fix-and-check cap.
- `site/scripts/render-workflow-diagram.ts:10-17` holds the workflow source; lines 19-32 hold the 11-key `themeVariables`; lines 34-43 implement `withIntrinsicSize`; lines 54-66 call `renderMermaidMotion` with `id: "sdlc-workflow"` and `mode: "load"`; lines 68-73 write `site/public/diagrams/sdlc-workflow.svg`.
- `package.json:21-22` defines `docs:diagram` and `docs:build`; `package.json:47` pins `@dierkens.dev/mermaid-motion` at `0.1.0`.
- `site/src/pages/workflow.ts:62-67` embeds the workflow SVG through `h.img.attrs({ alt, src })`; `site/src/styles.css:183-198` styles `.workflow-diagram` and its `img`.
- `src/core/docs-site.test.ts:420-438` asserts current FAQ text; lines 452-457 assert the Workflow page image source and alt; lines 497-508 assert the workflow SVG motion flags, width, keyframes, reduced-motion media, and no script.
- `README.md:124` describes `site/` as having a generated SDLC diagram; `README.md:137` lists `pnpm docs:diagram`; `README.md:148` documents the single diagram command and still says `mermaid-motion`.
- Installed mermaid-motion 0.1.0 README lines 54-63, 90, and 119 document `accTitle`/`accDescr`, `title`, and the unique-id rules (`foo` and `foo-title` must not share a page). Node probes on 2026-12-21 confirmed a state diagram with this model renders with native `<title>`/`<desc>`, `aria-labelledby`/`aria-describedby`, 11 nodes, 17 edges, 0 generic fallbacks, no script, and reduced-motion media.
- Baseline on 2026-12-21: `pnpm test` passed 21 files and 169 tests plus the ESLint rule test; `pnpm dev validate` reported 15 skills, 0 drafts, 4 deprecated. The discovery challenge round 2 report passed with recommendation proceed, confidence 88, and no missing audits.
- Working tree has pre-existing untracked reports from earlier ticket work; they are unrelated and must stay untouched.

## Slices

### Slice 1: Generate the ticket lifecycle diagram asset alongside the workflow diagram

- **Value:** The build emits both animated SVG assets deterministically, with the new ticket lifecycle asset accessible, reduced-motion safe, and fully scheduled, while the existing workflow asset stays unchanged.
- **Scope:** rename and extend `site/scripts/render-workflow-diagram.ts` to `site/scripts/render-diagrams.ts`; update `package.json:21-22`; add `site/public/diagrams/ticket-lifecycle.svg`; keep `site/public/diagrams/sdlc-workflow.svg` unchanged; add the ticket lifecycle asset test in `src/core/docs-site.test.ts`; update `README.md:124,148`.
- **Behavior and failure paths:** invalid source or render failure exits nonzero with a typed error; write failure exits nonzero; workflow output must remain byte-identical; the ticket lifecycle asset uses native title/desc, explicit unique id, load mode, reduced-motion guard, and no script.
- **Acceptance criteria:** `pnpm docs:diagram` exits 0 and writes both SVG assets; `git diff --exit-code site/public/diagrams/sdlc-workflow.svg` is empty; `ticket-lifecycle.svg` has id `ticket-lifecycle`, `<title id="ticket-lifecycle-title">Ticket lifecycle</title>`, a matching `<desc>` with `aria-describedby`, `aria-labelledby="ticket-lifecycle-title"`, `data-mermaid-motion="true"`, `data-mm-mode="load"`, `width="404"` and `height="840"`, `@keyframes mm-draw`, `@media (prefers-reduced-motion: no-preference)`, no `<script`, all seven `stage:*` labels, `data-ast="n:Blocked"` (or both `Blocked /` and `escalated` text pieces), and `revise, max 3`; docs-site asset tests pass.
- **Verification:** `pnpm docs:diagram`; `git diff --exit-code site/public/diagrams/sdlc-workflow.svg`; `pnpm vitest run src/core/docs-site.test.ts`; `pnpm check`.
- **Docs updates:** `README.md:124` plural diagrams; `README.md:148` describes both output files and uses the scoped package name.
- **Depends on:** none.
- **Rollback or stop:** revert the script rename, package script paths, asset, README lines, and test; stop if the workflow SVG output changes, if the state diagram render fails, or if the diagram labels are unreadable in the built asset.

### Slice 2: Show the ticket lifecycle diagram in the FAQ with caption and accessible markup

- **Value:** FAQ readers see the animated ticket lifecycle diagram in context, with a visible caption and accessible alt text, styled consistently with the Workflow diagram.
- **Scope:** `site/src/pages/faq.ts`; `site/src/styles.css`; `src/core/docs-site.test.ts`.
- **Behavior and failure paths:** the figure is inserted inside the existing "How does a ticket move through the SDLC?" section after the first paragraph and before the success-check paragraph; both prose paragraphs stay unchanged; the `img` uses `/diagrams/ticket-lifecycle.svg` and the exact `alt` recorded in the behavior model; the `figcaption` uses the exact caption recorded in the behavior model; `.faq-diagram` shares the centered card styling and keeps `max-width: 100%`; caption text wraps cleanly on narrow screens. Missing asset or changed prose fails tests. If browser QA finds no load animation in a supported browser, stop and escalate per the failure path above.
- **Acceptance criteria:** the built FAQ page contains `class="faq-diagram"`, `src="/diagrams/ticket-lifecycle.svg"`, the exact `alt` and `figcaption` copy recorded in the behavior model; the existing FAQ prose and success-check assertions still pass; `site/src/styles.css` styles `.faq-diagram`, its `img`, and its `figcaption` consistently with `.workflow-diagram`; the ticket lifecycle asset test passes; `pnpm check` passes.
- **Verification:** `pnpm docs:diagram`; `pnpm docs:build`; `pnpm vitest run src/core/docs-site.test.ts`; `pnpm check`; complete the ticket Manual QA browser checks for load animation in available browsers, reduced motion, readability, caption/alt, and SDLC rule accuracy.
- **Docs updates:** none beyond slice 1; FAQ prose and `docs/SDLC.md` stay unchanged.
- **Depends on:** Slice 1.
- **Rollback or stop:** revert `faq.ts`, `styles.css`, and the FAQ test assertions; stop if the page copy tests conflict, if the figure crowds or breaks the FAQ layout, if browser QA finds unreadable labels or broken reduced-motion behavior, or if `<img>` load animation fails in a supported browser and needs the escalation decision above.

## Risks and stop points

- Script refactor changes the workflow SVG bytes: stop and restore exact output before continuing; the existing diagram is out of scope for changes.
- State diagram labels overflow or are unreadable at natural width: stop and adjust state spacing or label wording within the settled content, or escalate if the settled content cannot fit.
- Mermaid or mermaid-motion upgrade changes deterministic dimensions or ids: tests pin the current 404x840 output; update tests deliberately only with a package change.
- `<img>` animation behavior differs across browsers (prior headless Chrome observation conflicts with Diagraw's portability note): manual QA records what is observed in available browsers. If the load animation fails in a supported browser, stop before release and escalate with the choice between accepting a static accessible diagram or opening the separate inline SVG and scroll-mode spike. Inline SVG is out of scope for this ticket.
- Reduced motion or accessible naming regression: tests assert the guard, title, desc, aria references, alt, and caption; browser QA checks reduced motion and visual labels.
- Build failure from invalid Mermaid source or write error stops the build before deployment; no partial site is produced.
- No tracker, deploy, or unrelated repository state is changed beyond the ticket gate record for #49.

## Open questions

None.
