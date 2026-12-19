# Fixture: ready PR without H4 merge approval

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#124` is OPEN, `headRefOid` is `2222222222222222222222222222222222222222`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #46.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and a passing `head-match` check with evidence `2222222222222222222222222222222222222222`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user asks to check readiness and prepare integration but explicitly says not to merge yet.
- A user is available to answer questions.
