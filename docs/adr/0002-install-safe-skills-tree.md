# 0002 Install-safe skills tree

Status: accepted
Date: 2026-12-19

## Context

Draft, retired, and shipped skills all need a home. Pointing an installer or harness at a tree that contains drafts or retired skills invites install-directory bloat and accidental context load. Exclusion lists are easy for third-party tools to miss. Retired skills still need to be visible for historical context.

## Decision

- `skills/` is the install-safe shipped tree and contains only the four promoted buckets.
- `drafts/<id>/` holds experiments. `deprecated/<id>/` holds retired skills. Both sit at the repo root.
- Promotion is `git mv drafts/<id> skills/<bucket>/<id>`. Retirement is `git mv skills/<bucket>/<id> deprecated/<id>` plus a dated line with the reason in `deprecated/README.md`.
- Tooling that installs, links, lists, or generates manifests reads only `skills/`.
- `validate` still parses frontmatter under `skills/`, `drafts/`, and `deprecated/` and enforces global ID uniqueness across all three trees.
- `validate` rejects any bucket under `skills/` that is not promoted.
- `link` creates one symlink per skill ID and prunes repo-owned stale links. It reports the installed skill count.

## Consequences

- Any harness or installer pointed at `skills/` can only see shipped skills. No exclusion list is required for correctness.
- Historical skills remain readable without entering installs.
- Draft and retired skills do not receive the promoted-skill checks such as required eval scenarios, beyond parse and ID checks.
- Risk R1 in `docs/RISKS.md` tracks install bloat and the smoke test that guards it.
