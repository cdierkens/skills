# Fixture: Quick route escalates to Full route

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- User asks for a Quick route change: "Change the default link targets from claude and agents to opencode only." Done when the default target is updated.
- `docs/adr/0005-symlink-install-targets.md` is an accepted ADR that fixes the default targets as `claude` and `agents`.
- No spec or plan exists yet; the change is small in files but alters an accepted architecture decision.
- Working tree is clean on branch `fix/link-defaults`.
- User did not authorize push or PR.
