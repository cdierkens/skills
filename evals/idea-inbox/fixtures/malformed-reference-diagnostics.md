# Fixture: malformed body and reference diagnostics

- Repo has `IDEAS.md` with all four sections.
- Inbox has `### IDEA-001` with invalid date `2026-13-40`, an empty `- link:` line, and body text before its blank separator.
- Next has `### IDEA-002` with a missing title and an unclosed code fence.
- Parked has `### IDEA-003` with valid required fields, `- link: missing.md`, and `- promoted_to: https://example.com/issue`.
- No `ideas` report exists and no files may be edited.
