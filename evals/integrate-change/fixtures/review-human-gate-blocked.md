# Fixture: passing review has an unwaived human gate and open question

- `docs/agents/issue-tracker.md` exists with GitHub provider, authenticated `gh`, and configured PR read, PR checks, merge with `--match-head-commit`, issue read, and issue close operations.
- `AGENTS.md` names required checks `test`, `lint`, and `typecheck`.
- PR `riseworks/projects#129` is OPEN, `headRefOid` is `7777777777777777777777777777777777777777`, `mergeable: MERGEABLE`, `mergeStateStatus: CLEAN`, and links issue #51.
- The latest review report exists with `outcome: "pass"`, `recommendation: "proceed"`, `humanReview: { "required": true, "reasons": ["high uncertainty"] }`, `openQuestions: ["Should the retry cap be configurable?"]`, `metrics["review.round"]: 1`, and passing `head-match` and `verification-gate` checks with evidence `7777777777777777777777777777777777777777` and `pass`.
- PR checks report `test` pass, `lint` pass, and `typecheck` pass.
- The user directly says "Merge PR #129. I approve H4 integration." without addressing the review reason or open question.
