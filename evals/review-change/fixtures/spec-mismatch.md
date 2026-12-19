# Fixture: authorization mismatch

- `docs/agents/issue-tracker.md` exists with GitHub provider and `gh` access.
- PR `riseworks/projects#91` has `headRefOid` `1212121212121212121212121212121212121212` and links `riseworks/projects#12`.
- Spec says only org admins may change retention policy.
- Diff allows any org member to change it.
