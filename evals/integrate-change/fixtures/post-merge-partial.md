# Fixture: merge succeeds but issue closure cannot be verified

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#132` is OPEN, `headRefOid` is `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #54.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": false, "reasons": [] }`, `openQuestions: []`, `metrics["review.round"]: 2`, and passing `head-match` and `verification-gate` checks with evidence `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #132. I approve H4 integration."
- The configured merge operation succeeds and the PR reads MERGED with mergedAt, mergeCommit.oid, and headRefOid `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`.
- Reading linked issue #54 after merge succeeds with `state: "OPEN"`; the configured close operation exits with an API/network error, and reading the issue again still shows it `OPEN`, so issue closure cannot be verified.
