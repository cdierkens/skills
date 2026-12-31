# Glossary

## Decision overview

A self-contained, plain-language brief at a human gate or escalation that states the situation, what changes, the tradeoffs and risks, what the check covered, the recommendation and options, whether the reader must open the artifact, the consequences, and links.

## Planning lens

A task-surface planning view used when a change touches UI, API, or data, so the plan inventories existing pieces and turns missing shared ones into early slices.

## Stage record

The ticket-hosted state block managed by the sdlc command that tracks one ticket's current stage, gate evidence, approvals, waivers, blocked state, and follow-up due date.

## Worktree root

The directory that holds ticket worktrees for a repository. It defaults to `.worktrees/` at the main checkout root and may be overridden by one literal `Worktree root: <relative-path>` line in `AGENTS.md`.

## Worktree audit check

A read-only diagnostic that reports whether the main checkout, registered worktrees, worktree ignore rule, exact report artifacts, and global skill links match the repository's worktree policy. It reports remediation commands but never creates, removes, edits, or unlocks anything.

## Ticket worktree

The isolated git worktree for one ticket, created at plan start under the worktree root and removed after release cleanup.

## Worktree include

A gitignored repo-relative path declared by one literal `Worktree include: <relative-path>` line in `AGENTS.md` and copied into a new ticket worktree.
