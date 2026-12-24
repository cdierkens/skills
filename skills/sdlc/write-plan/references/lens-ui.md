# UI planning lens

Select this lens when a change touches components, pages, forms, styling, client state, design tokens, or visual states.

## Inventory

Inspect the repository's existing UI inventory before proposing new pieces, and cite concrete paths. Check shared components, primitives, design tokens, styling conventions, and existing loading, empty, and error states.

## Record in the plan

Record reused pieces with paths and how the change uses or extends them, and map missing shared pieces to early slices with acceptance criteria, verification, and docs updates. Include loading, empty, and error state expectations for affected UI.

## Rules

Reuse an existing primitive or component, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.

When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.

No Storybook, Figma, or specific component library is required.
