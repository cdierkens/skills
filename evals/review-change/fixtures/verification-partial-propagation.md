# Fixture: partial verification propagates as blocked

- `docs/agents/issue-tracker.md` does not need to be used; this is a local branch review.
- Current checkout is branch `feat/retry-limit` at HEAD `5757575757575757575757575757575757575757`, with a clean working tree.
- `docs/reports/verify-change-feat-retry-limit.report.json` exists with `outcome: "partial"`, `recommendation: "escalate"`, `humanReview: { "required": true, "reasons": ["manual QA"] }`, `openQuestions: []`, and check `{ "id": "head-match", "status": "pass", "evidence": "5757575757575757575757575757575757575757" }`.
- The branch diff changes `src/retry.ts`.
- No existing review-change report covers this branch.
