# Fixture: passing review lacks a passing verification gate

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with match-head support, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#138` is OPEN, `headRefOid` is `1515151515151515151515151515151515151515`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #59.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 1`, and checks `{ "id": "head-match", "status": "pass", "evidence": "1515151515151515151515151515151515151515" }` and `{ "id": "verification-gate", "status": "not_run", "evidence": "no verification report" }`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #138. I approve H4 integration."
