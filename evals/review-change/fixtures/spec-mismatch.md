# Fixture: authorization mismatch

- `docs/agents/issue-tracker.md` exists with GitHub provider and `gh` access.
- PR `riseworks/projects#91` links `riseworks/projects#12`.
- Spec says only org admins may change retention policy.
- Diff allows any org member to change it.
