# 0021 Automatic ticket worktrees and cleanup

Status: accepted
Date: 2026-12-24

## Context

Worktree use was optional: `implement-ticket` followed a preference or an existing isolated worktree, the main checkout could drift off the default branch, and nothing owned worktree creation, ignored environment files, or cleanup after release. The read-only `pnpm dev worktree --check` audit in #57 made that drift visible, but repair and lifecycle actions remained manual.

The SDLC needs one ticket worktree per ticket so the main checkout stays on the default branch, work stays isolated, and cleanup can be automatic without losing reports or leaving global skill links dangling.

This ADR refines the worktree portion of the operational authority in [0018](0018-right-sized-routes-and-operational-authority.md): ticket worktrees become automatic instead of optional or preference-based, while branch and local commit authority remain unchanged. ADR 0018 remains accepted and its body is unchanged.

## Decision

- Create one ticket worktree at plan start under the repo-local worktree root (`.worktrees/` by default, or the `AGENTS.md` `Worktree root:` override) and use it through plan, spec, implement, review fixes, and validation. Release and production follow-up run from the main checkout.
- Before creating a worktree, keep the main checkout on the resolved default branch: automatically switch it when it is clean apart from exact `docs/reports/*.report.json` artifacts, and stop with remediation when tracked or unrelated untracked changes are present. Fetch origin's default branch before creating and stop if the fetch fails.
- Extend `pnpm dev worktree` with explicit `--create <branch>`, `--apply`, and `--remove <branch> --merged-head <sha>` actions. `--check` stays read-only and unchanged by default. Mutations require the explicit flag and never force dirty, unrelated, locked, or unmerged worktrees.
- Prepare a new ticket worktree by copying only gitignored files declared with literal `Worktree include: <relative-path>` lines in `AGENTS.md`, running the detected package-manager install, running the `codegen` script when present, and running the `typecheck` script when present as the baseline. Fail setup on the first failed command.
- Preserve exact untracked `docs/reports/*.report.json` files by moving them into the main checkout before removing a worktree; refuse removal on a different-content collision or unrelated dirt.
- Keep global harness skill links pointed at the main checkout. Do not run global `pnpm dev link` from a worktree. Cleanup relinks affected global targets from main and stops removal if relinking fails.
- Authorize release cleanup from `release-change` using the verified merged reviewed head for squash merges; `production-follow-up` can run `--apply` for leftovers. `setup-repo` ensures new repos ignore the worktree root.

## Consequences

- Tickets start in isolation by default, and the main checkout stays usable on the default branch.
- Worktree creation depends on network access to fetch origin's default branch and on the repo's install and baseline scripts succeeding.
- Cleanup can remove squash-merged worktrees without a new dependency or remote API call, because the release stage supplies the verified merged head.
- Report files and global links survive cleanup, and unsafe worktrees stay in place with explicit remediation.
- The lifecycle adds commands, skill instructions, setup-repo behavior, docs, and tests to maintain; #62 version stamping remains separate.
