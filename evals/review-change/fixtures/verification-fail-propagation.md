# Fixture: failed verification propagates as revise

- `docs/agents/issue-tracker.md` does not need to be used; this is a local branch review.
- Current checkout is branch `feat/retry-limit` at HEAD `5656565656565656565656565656565656565656`, with a clean working tree.
- `docs/reports/verify-change-feat-retry-limit.report.json` exists with `outcome: "fail"`, `recommendation: "revise"`, `humanReview: { "required": true, "reasons": ["failed check"] }`, `openQuestions: []`, and check `{ "id": "head-match", "status": "pass", "evidence": "5656565656565656565656565656565656565656" }`.
- The branch diff changes `src/retry.ts`.
- No existing review-change report covers this branch.
