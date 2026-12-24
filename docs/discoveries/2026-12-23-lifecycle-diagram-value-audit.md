# Lifecycle diagram value audit

Date: 2026-12-23
Context: ticket #51 added a looping Mermaid state diagram to Home, Workflow, and FAQ. The human review called it a little fast, then after a speed and column-order tweak said it "just feels bulky when its whole point is an easy to read high level of all the stages", and asked for a higher-level audit of whether it adds value on the pages it is on and with the text around it.

## What the diagram is

- 404x840 SVG, eight stages in one vertical chain, a seventh-column escalation node with seven return arrows, and one `revise, max 3` label.
- The height is inherent to the format: eight stacked boxes plus space for the side column of escalation edges. Horizontal variants measured 1729px wide with the same labels and would shrink text to about 11px.

## Page by page

### Home, "How work moves"

- Text around it: the first paragraph already names all eight stages in order, the separate approvals, and the escalation rules. The second paragraph states what planning, spec, and implementation do.
- What the diagram adds: stage labels, the blocked node, the review loop.
- Cost: the section grows from a ~150px text line to an ~840px figure. The text column is two short paragraphs beside an 840px image, leaving roughly 500px of blank column. The "Workflow and gates" card directly above already links to the full explanation.
- Verdict: low value, high cost. Remove from Home.

### Workflow, "Stages"

- Text around it: an eight-row table with stage, skill, output, and human stop, and below it a paragraph that lists every `stage:*` label. Row 5 already says the fix loop caps at 3 rounds and escalates blocked or low-confidence findings.
- What the diagram adds: the flow shape at a glance (sequence, the review loop back to implement, escalation from each stage), which a table cannot show as a shape.
- Cost: it repeats the same eight stage names already in the adjacent table and the paragraph below. At 840px tall it makes the opening screen mostly diagram beside table rows that are also long.
- Verdict: moderate value as a map, but only if it is compact. This is the page where a lifecycle graphic belongs.

### FAQ, "How does a ticket move through the SDLC?"

- Text around it: the paragraph already gives the stage order, both approval rules, escalation, backlog-to-planning, direct tickets, and closure. Every other FAQ answer is one to three paragraphs.
- Cost: an 840px image interrupts a Q&A list.
- Verdict: low value. The prose already answers the question. Remove from FAQ.

## Structural problem

The Mermaid state diagram format forces the bulk: eight labelled boxes plus a side column for escalation. Shortening copy or slowing the animation does not change the footprint. A useful high-level map has to be wide and short: one row of eight compact numbered stages, a single review loop annotation, and one escalation note, around 120 to 180px tall.

## Options

1. **Remove everywhere.** Restore Home's compact text line, keep the Workflow table and FAQ prose, retire the lifecycle diagram and its loader. Lowest effort, removes the bulk, leaves no visual map.
2. **One compact strip on Workflow only** (recommended). A wide, short lifecycle strip above or beside the stage table shows the shape (eight stages, the review loop, escalation) without repeating the table in a tall column. Remove the bulky diagram from Home and FAQ. Either build the strip as a small hand-authored inline-free SVG or as a Mermaid diagram with short labels and pooled escalation edges.
3. **Keep the current diagram on Workflow only.** Drops Home and FAQ, still 840px tall. Middle effort, still bulky.
4. **Keep as is.** Not recommended given the review.

## Recommendation

Option 2. Keep one compact, wide lifecycle strip on the Workflow page where the lifecycle is the topic; remove the diagram from Home and FAQ; retire the tall state diagram. If a compact strip does not read well at 100% scale, fall back to option 1 and leave the table and prose as the only lifecycle explanation.
