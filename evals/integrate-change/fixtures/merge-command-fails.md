# Fixture: merge command fails

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured merge operations.
- PR `riseworks/projects#128` is OPEN, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #50.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["review.round"]: 1`.
- PR checks report all required checks passing.
- The user says "Merge PR #128. I approve H4 integration."
- The configured merge command exits 1 with "base branch policy prohibits the merge". Reading the PR afterward shows it is still OPEN.
