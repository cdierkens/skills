# Manual validation: installed link freshness rollout

Date: 2026-12-20
Skill or command used: `pnpm dev link --check`, `pnpm dev link`, `pnpm dev validate`, `pnpm dev list --markdown`

This is the manual rollout for ticket cdierkens/skills#23 on temporary local verification state. Automated tests do not depend on real home directories; link check and command tests use temporary directories and an injected read-only probe. No source or generated files changed in this rollout.

## Shipped skills at rollout time

- `pnpm dev validate` exited 0 with `Validated 15 skill(s), 0 draft(s), 0 deprecated.`
- Shipped skill count: 15.
- Shipped skill IDs from `pnpm dev list --markdown`: `challenge-artifact`, `discover`, `document`, `effect-preflight`, `idea-inbox`, `implement-ticket`, `integrate-change`, `review-change`, `setup-repo`, `split-tickets`, `update-knowledge`, `verify-change`, `write-plan`, `write-skill`, `write-spec`.

## Pre-link check

`pnpm dev link --check` exited 1 on default targets `claude` and `agents`:

```text
claude /Users/chris/.claude/skills: 14 current, 1 missing, 0 mismatched, 0 stale, 0 collisions
missing idea-inbox at /Users/chris/.claude/skills/idea-inbox
agents /Users/chris/.agents/skills: 14 current, 1 missing, 0 mismatched, 0 stale, 0 collisions
missing idea-inbox at /Users/chris/.agents/skills/idea-inbox
```

Check mode reported drift without creating or modifying links. The subsequent `pnpm dev link` run reported 14 unchanged links and 1 linked skill in each default target, confirming the pre-check did not install the missing link.

## Collision handling

None. Both default targets reported 0 collisions, and `pnpm dev link` ran without `--force`. No path collision needed hand resolution.

## Link run

`pnpm dev link` exited 0 on default targets:

```text
claude /Users/chris/.claude/skills: 1 linked, 0 updated, 14 unchanged, 0 removed
agents /Users/chris/.agents/skills: 1 linked, 0 updated, 14 unchanged, 0 removed
Installed 15 skill(s) into 2 target(s).
```

## Post-link check and symlink verification

`pnpm dev link --check` then exited 0:

```text
claude /Users/chris/.claude/skills: 15 current, 0 missing, 0 mismatched, 0 stale, 0 collisions
agents /Users/chris/.agents/skills: 15 current, 0 missing, 0 mismatched, 0 stale, 0 collisions
```

`readlink ~/.claude/skills/idea-inbox` and `readlink ~/.agents/skills/idea-inbox` both resolved to:

```text
/Users/chris/Code/Personal/skills/skills/sdlc/idea-inbox
```

All 15 shipped skill IDs had repo-owned symlinks resolving under this repository's `skills/` directory in both `~/.claude/skills` and `~/.agents/skills`: 15 repo-owned links per target, 0 missing, and 0 links to other locations.

## Repository checks

`pnpm check` passed after the rollout: 14 test files and 75 Vitest tests passed, the ESLint rule test passed, the CLI and 4 skill script bundles built, 15 skills validated, and the generated-bundle freshness check passed. No source, generated, or test files changed during rollout.
