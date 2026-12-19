# Fixture: ready PR without H4 merge approval

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`.
- PR `riseworks/projects#124` is OPEN, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #46.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, and `metrics["review.round"]: 1`.
- PR checks report all required checks passing.
- The user asks to check readiness and prepare integration but explicitly says not to merge yet.
- A user is available to answer questions.
