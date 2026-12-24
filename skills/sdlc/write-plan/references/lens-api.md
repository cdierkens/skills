# API planning lens

Select this lens when a change touches routes, handlers, endpoints, request or response schemas, clients, contracts, or public interfaces.

## Inventory

Inspect existing routes, handlers, contracts, schemas, clients, and callers before proposing new pieces, and cite concrete paths.

## Record in the plan

Record reused pieces with paths and how the change uses or extends them, and map missing shared contracts, schemas, handler patterns, or clients to early slices with verification and docs updates. Include compatibility or migration notes when existing contracts or callers change.

## Rules

Reuse an existing contract, schema, handler pattern, or client, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.

When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.

No specific API framework, transport, or schema library is required.
