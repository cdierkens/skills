# 0008 Lightweight GitHub workflow

Status: accepted
Date: 2026-12-19

## Context

The repo is also the first test bed for its own SDLC skills. The workflow needs enough structure to dogfood review and planning skills without burying small fixes in ceremony. Versioning and release tooling matter only once a distribution path needs versions.

## Decision

- Work is trunk-based on `main`. `main` stays green and CI is required.
- Changes go through short-lived branches and pull requests, even solo, and merge by squash.
- GitHub Issues are the backlog. Labels start as `bug`, `idea`, and `skill`. Add issue templates once the repo is public. No project board or milestones until the issue list stops being readable.
- Structural decisions are recorded as ADRs under `docs/adr/`.
- Dogfood the library's own SDLC skills on this repo as they are created.
- No changesets, release versions, or tags until a distribution path needs them. Tag when needed.

## Consequences

- Every change gets a CI run and a reviewable diff, giving review skills real material.
- Small work stays light: no required issue for every typo fix.
- Release automation is deferred until it earns its place.
- Once public, the repo can add branch protection requiring CI and squash merges.
