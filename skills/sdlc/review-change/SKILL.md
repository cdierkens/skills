---
name: review-change
description: Review a diff, branch, or pull request for concrete defects, missing tests, and spec mismatches, returning only evidence-backed findings. Use before merging a change or when asked for code review. Not for implementing fixes, assessing review feedback you received, or applying changes.
---

# Review a change

Review the supplied change against its ticket or spec and the repository rules. Report only defects a concrete scenario supports. Do not edit code, commit, push, post comments, approve, request changes, or merge.

## 1. Resolve the artifact

- A pull request URL: read `docs/agents/issue-tracker.md` and use the configured GitHub operations. Stop and point to `setup-repo` if tracker config is missing.
- A branch or local diff: review the diff against the repository's default branch, or the target the user named. No tracker config is needed.
- Supplied files or diff: review exactly that artifact. A description covers only the behavior it states.

Read the repository `AGENTS.md`, the linked ticket or spec, and the full files around changed lines when the checkout is available. If required context is unavailable, say what is unverified instead of guessing.

## 2. Review the change

Check in this order:

1. **Spec fit:** does the change meet every acceptance criterion and avoid out-of-scope behavior?
2. **Correctness:** logic errors, edge cases, error handling, state or data integrity, security, and concurrency.
3. **Tests:** do tests verify meaningful behavior, and would they fail if the defect were present?
4. **Integration:** callers, siblings, contracts, generated files, migrations, and docs affected by the change.
5. **Simplicity:** duplication or unnecessary abstraction with a concrete maintenance cost.

Do not report style preferences, hypothetical issues without a realistic trigger, or problems in unchanged code unless the change makes them harmful.

For each candidate finding, identify:

- The file and line, or the exact artifact location.
- The concrete input, state, or workflow that fails.
- The observable consequence.
- A specific fix direction.

Drop any candidate you cannot support with evidence. Deduplicate findings that share one root cause.

## 3. Report

Rank engineering and spec findings together by impact:

- **Critical:** data loss, security breach, or a broad production failure.
- **Important:** a real behavior failure, missing acceptance criterion, or broken test.
- **Minor:** a small but concrete defect worth fixing.

Keep each finding to one paragraph. If no supported finding remains, write `No findings.` and list what was checked and what could not be verified.

## Unattended runs

Never ask questions. Review what is available, mark missing evidence as unverified, and include only supported findings. Return the report text without posting or editing anything unless the caller explicitly authorized a separate posting step.

## Done when

- Every finding has a location, triggering scenario, consequence, and fix direction.
- No unsupported speculation or style nit remains.
- The review states unverified areas when context was unavailable.
- No code, git state, or tracker state changed.
