# Fixture: tracker config lacks merge operation

- `docs/agents/issue-tracker.md` exists with GitHub provider and authenticated `gh`, but its operations list has PR read, PR checks, issue read, and issue close only; it does not include a merge operation.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#133` is OPEN, `headRefOid` is `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #55.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #133. I approve H4 integration."
