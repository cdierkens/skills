# 0024 Harden audit git inspection and output writes

Status: accepted
Date: 2026-12-29
Supersedes in part: [0023](0023-periodic-architecture-audits.md)

## Context

Retrospective review of PR #68 found that the accepted ADR 0023 git guidance allowed bare `git cat-file` on untrusted repositories. `git cat-file --filters`, `git cat-file --textconv`, and `git grep --textconv` can execute repository-configured filter commands. The review also found that output writes needed an explicit unique, exclusive, no-follow temporary file contract.

## Decision

- For untrusted repos, restrict git inspection to static reads and non-patch plumbing such as `git ls-files`, `git rev-parse`, raw `git cat-file` reads (`-p`, `-e`, `-s`, or `--batch`), and `git ls-tree`; never run worktree `git diff`, `git status`, patch-producing queries, `--filters`, `--textconv`, or `git grep --textconv`, and never pass `--filters` or `--textconv` to `git cat-file`.
- Write outputs through a newly created temporary file in the verified output directory with an unpredictable name and exclusive no-follow creation; reject and never remove any existing temporary path, and clean up only the temporary file you created before renaming it into place.
- Use only a metadata-only extractor or filter that emits path, line, secret type, length, and a masked prefix or hash without printing matched content, and never open env or secret-bearing files or emit raw matches into tool output, artifacts, or logs.

## Consequences

- Audit and challenge instructions, the five-axis checklist, and the malicious git filter fixture use the raw-read-only rule.
- The accepted ADR 0023 body remains unchanged as history; its git and temporary-file guidance is superseded by this ADR.
