# 0001 Skill layout and buckets

Status: accepted
Date: 2026-12-19

## Context

A skill is a folder containing `SKILL.md` plus optional `scripts/`, `references/`, and `assets/`. Harnesses differ on discovery details: OpenCode derives the skill ID from the folder basename and scans nested directories, while Claude Code and others read the skill name from frontmatter. The library needs one source tree that works everywhere and stays easy for a human to browse as it grows.

## Decision

- Canonical path is `skills/<bucket>/<id>/SKILL.md`.
- Buckets are `bootstrap`, `sdlc`, `engineering`, and `meta`. They describe when or why a skill is reached for, not the technology it uses.
- The leaf directory name is the skill ID. It is lowercase kebab-case, matches frontmatter `name`, and is unique across the repo. Buckets are not part of the ID.
- Placement follows an ordered test:
  1. Configures, installs, or vendors once in a target repo or machine: `bootstrap`.
  2. Authors, audits, or maintains skills or agent-facing docs: `meta`.
  3. Moves a work item through a lifecycle stage or produces a lifecycle artifact: `sdlc`.
  4. Describes how to do the craft inside any stage: `engineering`.
- A skill that straddles buckets is split by action instead of owning two jobs.
- Add `productivity` only when the first skill arrives that genuinely has no home in the four buckets. Never add `misc`.
- Each bucket carries a short `README.md` with its charter and a "not here" list.

## Consequences

- Human browsing is grouped, while installers and harnesses can still address each skill by its leaf ID.
- Moving a skill between buckets does not change its ID.
- The validator must enforce unique IDs across buckets.
- `meta` is the bucket most likely to drift; its charter is reviewed if it starts collecting unrelated agent-improvement skills.
