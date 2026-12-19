# Fixture: required check set is unknown and checks are empty

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` does not name required checks, and the repo has no CI workflow or plan check names.
- PR `riseworks/projects#135` is OPEN, `headRefOid` is `abababababababababababababababababababab`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #57.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `abababababababababababababababababababab` and `pass`.
- The configured PR checks operation returns an empty list.
- The user directly says "Merge PR #135. I approve H4 integration."
