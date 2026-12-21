# Challenge release readiness

Inputs: the release plan and ticket for the change, `docs/agents/release.md`, the approved plan, approved spec, review report, validation report, and repo release config.

| Check id | Try to break |
| --- | --- |
| `release-contract` | The release plan disagrees with `docs/agents/release.md` or the contract is missing, stale, or incomplete for this change. |
| `release-prerequisites` | Review, validation, manual QA, or approval prerequisites are missing or not passing. |
| `release-migrations` | Migrations or data changes are missing, unsafe, or have no dry run or rollback. |
| `release-config` | Environment config, secrets, permissions, or feature flags are missing or unsafe. |
| `release-rollout` | Rollout or flag plan is missing, ambiguous, or has no disable path. |
| `release-rollback` | Rollback path is missing, untested in the plan, or would lose data. |
| `release-observability` | Success signals, health signals, alerts, or post-release checks are missing. |
| `release-notes` | Release notes, docs, or user communication are missing when required. |
| `release-actions` | Exact commands, order, environment, or side effects are wrong or risky. |
| `release-follow-up-window` | The follow-up window length or start is missing, unknown, or unsuitable for observing health and success signals. |

A passing release check verifies the release plan matches the repo contract and has safe migration, config, rollout, rollback, observability, docs, and follow-up coverage. Record confidence with tested evidence, risks, missing audits, and what would raise it. After `pass`, the human approves the release before any outward action.
