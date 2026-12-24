# Data planning lens

Select this lens when a change touches database schemas, migrations, repositories or stores, persistence models, backfills, caches, queues, or data pipelines.

## Inventory

Inspect existing schemas, models, migrations, repositories or stores, read and write paths, and callers before proposing new pieces, and cite concrete paths.

## Record in the plan

Record reused pieces with paths and how the change uses or extends them, and map missing shared schemas, migrations, stores, or query helpers to early slices with validation, rollback, verification, and docs updates. Include backfill and compatibility notes when existing data changes.

## Rules

Reuse an existing schema, repository or store, or extend a close one, before adding a shared piece. Inspect existing migrations for current schema and conventions, but never edit or reuse an applied migration: treat applied migrations and applied data as immutable history and schedule any schema or data change as a new migration slice with compatibility, backfill, validation, rollback, verification, and docs updates. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.

When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.

No specific database, storage engine, or migration tool is required.
