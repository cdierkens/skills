---
title: Idea inbox and capture-only follow-up workflow
status: active
date: 2026-12-19
---

# Idea inbox and capture-only follow-up workflow

## Problem

Agent work creates too many small tickets and follow-ups, and the user loses track of ideas they wanted to work on. The library has no lightweight capture destination between an observation in a session and a public GitHub Issue. `implement-ticket` says to record unrelated cleanup as a follow-up but does not name where, and read-only stages cannot edit files during clean-tree gates. An unstructured growing Markdown checklist would also force agents to read the whole inbox for simple queries.

## Goals and success signals

- Capture an idea in one command, with a stable ID, date, title, and source, into a human-readable local inbox.
- Let an agent answer narrow inbox questions with compact text or JSON instead of reading the whole file.
- Keep agents capture-only: never promote entries, move statuses, create issues, create branches, or edit the inbox during a gated stage run.
- Keep the human in control of Next, Park, Done, and promotion to discovery or GitHub Issues.
- Preserve plain Markdown readability, git diffs, offline use, and easy rollback without introducing a database service.

Success signals:

- `ideas add` creates a valid Inbox entry and returns its ID in one command.
- `ideas list --status inbox --format brief` returns only compact fields and never prints entry bodies.
- `ideas check` exits zero on valid files and non-zero with actionable file and line errors on malformed, duplicate, or legacy entries.
- Capture and query paths make no network or tracker calls.
- Automated tests use checked-in fixtures for current and legacy files, and no test depends on an external repo.

Manual validation outside automated acceptance criteria: run the workflow on the existing `dierkens.dev` `IDEAS.md` and on a working copy of the checked-in legacy fixture, normalize entries through the documented path, and record the result in `docs/reports/manual-validation-idea-inbox.md`.

## Users and use cases

- A developer dumping ideas from a session so they are not lost, then choosing one later at H1.
- An agent capturing an out-of-scope observation only when explicitly asked or running an explicit capture step, then querying compact inbox summaries when asked what is pending.
- A human moving an entry from Inbox to Next, parking it, marking it done, or linking it to a discovery, spec, or issue.
- A stage agent reporting a follow-up candidate in its handoff text without touching the clean tree required by verify and review.

## Requirements

1. The default inbox is a root `IDEAS.md` file in each repo with four level-2 sections: `## Inbox`, `## Next`, `## Parked`, and `## Done`, under an optional `# Ideas` title.
2. `IDEAS.md` stays readable and editable Markdown, with one structured entry per item and a documented format that the bundled CLI can validate and round-trip without losing content.
3. Entry blocks start with `### IDEA-NNN` under a section heading and end at the next Markdown heading of level 1, 2, or 3 outside fenced code blocks, or at end of file. Immediately after the heading is a contiguous metadata block of allowed field lines (`- date:`, `- source:`, `- title:`, optional `- link:`, optional `- promoted_to:`) with no blank lines inside it. A body, if present, starts after one blank separator line and continues verbatim until the entry terminator; it may contain metadata-looking lines such as `- link: notes.md`, level-4 or deeper headings, and fenced code blocks.
4. Each entry has a stable unique `IDEA-NNN` ID with at least three digits, ISO `YYYY-MM-DD` capture date, non-empty title, required source text, status derived from its section, and optional `link`, `promoted_to`, and Markdown body. Title, source, `link`, and `promoted_to` metadata values are single-line trimmed text; title and source must remain non-empty after trimming and must reject CR or LF characters.
5. `ideas init` creates `# Ideas` and the four empty sections when `IDEAS.md` is missing and exits zero. When the file exists it exits non-zero without writing unless `--force` is passed. `--force` is human-authorized only; it replaces the entire file with `# Ideas` and the four empty sections, discarding existing entries, and exits zero. Agent instructions never pass `--force` and instead stop or report that the file exists.
6. `ideas add --title <text> --source <text>` requires an existing valid `IDEAS.md`, exits non-zero without creating the file when missing and directs the user or human to run `ideas init`, appends only to Inbox with the next unique ID and current ISO date, prints only the new `IDEA-NNN` ID, and optionally accepts `--body`, `--link`, and human-only `--promoted-to`. It trims metadata values and validates title and source as non-empty single-line text, validates body grammar and references before writing, and writes nothing and exits non-zero when title or source is whitespace-only or contains CR or LF, a reference is invalid for its field, a body contains a level 1 to 3 heading outside fenced code blocks or an unclosed code fence, or a duplicate normalized title exists among Inbox, Next, or Parked entries.
7. `ideas list [--status inbox|next|parked|done|all] [--format brief|json]` defaults to all and brief, validates the file before output, returns ID, date, status, title, and source, and excludes bodies and references.
8. `ideas show <id> [--format full|json]` defaults to full and returns one complete entry. `ideas search <query> [--format brief|json]` defaults to brief, validates the file before output, and performs a case-insensitive plain substring match across title, source, and body for all entries including Done, returning compact fields without full bodies. `show`, `list`, and `search` exit non-zero with the same file and line diagnostics as `check` on malformed or legacy files, and unknown IDs exit non-zero with a clear error.
9. `ideas move <id> <next|parked|done>` moves an entry between sections while preserving ID, fields, and body, exits non-zero for unknown IDs, and exits non-zero without writing when the moved entry would have a normalized title matching any other non-Done entry already in Inbox, Next, or Parked. Moves to Done are allowed even when another Done or non-Done entry has the same title. The command is documented as human-authorized only.
10. `ideas check [--format text|json]` defaults to text and validates required sections, heading and body boundaries, required field lines, body grammar including closed code fences and no level 1 to 3 headings inside a body, ID format and uniqueness, duplicate normalized titles among non-Done entries, ISO dates, allowed section headings, and allowed `link`/`promoted_to` references. It exits zero when valid and non-zero with file and line details otherwise.
11. Reference forms are checked per field and offline. `link` accepts an existing repo-relative local path or an `http(s)` URL validated by scheme only; tracker references and other forms are rejected. `promoted_to` accepts an existing repo-relative local path or a tracker reference matching `owner/repo#number` or `#number`; `http(s)` URLs and other forms are rejected. Tracker references are syntax-checked only, `source` is required free text, and validation never fetches URLs or calls `gh`.
12. Agents may run `init`, `add`, `list`, `show`, `search`, and `check`; they never pass `--force` or `--promoted-to`, run `move`, edit existing entries, delete entries, promote entries, or create tracker issues or branches from the inbox.
13. A new `idea-inbox` skill in `sdlc` owns the schema, command usage, permissions, examples, legacy normalization path, runtime prerequisite, and stage handoff convention. Before invoking the CLI, the skill instructs the agent to verify a supported Node.js version; if `node` is missing, the agent reports the missing runtime and remediation instead of claiming script output.
14. The skill bundles `scripts/ideas.mjs`, a local CLI accepting `--root <repo-root>` on every command, defaulting root to the current directory and implementing the documented argv flags, defaults, output formats, and non-zero error exits. The script assumes Node.js is installed, checks at startup that its version is 22 or newer, and exits non-zero with a clear error when the version is unsupported.
15. The `idea-inbox` skill has at least three eval scenarios covering capture-only permissions including refusal of `--force` and `--promoted-to`, human movement and promotion, malformed or duplicate or legacy entries, CLI preconditions, and missing runtime or bad root paths.
16. Stage skills `implement-ticket`, `review-change`, `verify-change`, `integrate-change`, and `update-knowledge` do not write `IDEAS.md` during gated runs and do not add fields to `ReportSchema` version 1. Out-of-scope candidates go in a Markdown `## Follow-up candidates` section of the human-facing handoff, one candidate per line using `- Title: <single-line title> | Source: <single-line source>`, ready for `ideas add`. Read-only stages keep their current no-edit and clean-tree rules.
17. Legacy simple checklist lines such as `- [ ] Idea text` remain human-readable in plain Markdown. The CLI treats them as `legacy-entry` validation errors with file and line details until normalized manually through the documented path that preserves their text; `check` never auto-converts, and `add` and `move` refuse to write malformed files.
18. `setup-repo` is unchanged in this slice and does not scaffold or edit `IDEAS.md`; initialization happens only through the idea-inbox skill and explicit `ideas init`.
19. Capture, query, validation, and movement use only local files and Node.js; they never call `gh`, the network, or a database service.

## Acceptance criteria

- [ ] `ideas init` creates the four sections in a missing file and exits zero; a second init exits non-zero without changing the file unless `--force` is passed, and `--force` replaces the file with the empty template and exits zero.
- [ ] The skill documents `--force` and `--promoted-to` as human-authorized only, and an eval scenario confirms an agent reports the existing file or requested promotion instead of passing either flag.
- [ ] The entry format is documented with an `### IDEA-NNN` example plus required date, source, and title lines, optional link, promoted_to, and body separated by a blank line.
- [ ] A round-trip test preserves a body containing a `####` subheading, a metadata-looking line `- link: notes.md`, and a fenced code block containing `### not-a-heading`; a real level-3 heading terminates the entry.
- [ ] Adding an idea writes the entry containing the new `IDEA-NNN` ID, date, title, source under Inbox, with optional body, link, and promoted_to preserved, and stdout prints only the ID.
- [ ] Adding with whitespace-only or CR/LF-containing title or source, invalid body with a level 1 to 3 heading outside fences or an unclosed fence, an invalid link or promoted_to value for its field, or missing `IDEAS.md` exits non-zero without creating or changing the file.
- [ ] Adding a duplicate normalized title already in Inbox, Next, or Parked exits non-zero without writing; the same title in Done is allowed.
- [ ] `list` defaults to all and brief, filters by each status, validates the file, and returns only ID, date, status, title, and source; JSON output parses as JSON.
- [ ] `show` returns the full requested entry and exits non-zero for an unknown ID; `search` performs case-insensitive substring matching across title, source, and body for all statuses including Done and returns compact fields.
- [ ] JSON outputs match the documented shapes: list and search return `{ "entries": [compact entries] }`; show returns `{ "entry": { id, date, status, title, source, link, promoted_to, body } }` with absent link/promoted_to as null and absent body as empty string; check returns `{ "ok": boolean, "diagnostics": [{ "file", "line", "code", "message" }] }`.
- [ ] `list`, `show`, and `search` exit non-zero with file and line diagnostics and no successful output on malformed or legacy files.
- [ ] `move` preserves ID, fields, and body between sections, exits non-zero for an unknown ID, exits non-zero without writing when moving a Done entry into Next collides with a non-Done title, and allows moves to Done despite title collisions.
- [ ] `check` exits zero on a valid file and non-zero with file and line details for missing sections, missing required field lines, empty required fields, malformed IDs, duplicate IDs, duplicate non-Done normalized titles, invalid dates, unknown section headings, invalid references, body starting before its blank separator, an unclosed code fence, and a level 1 to 3 heading inside a body.
- [ ] `check` validates existing repo-relative paths, syntax-checks `owner/repo#number` and `#number` tracker refs, scheme-checks `http(s)` links in link only, rejects `http(s)` URLs in promoted_to, and makes no network or `gh` calls.
- [ ] A checked-in legacy checklist fixture produces `legacy-entry` errors with file and line details; a second check leaves the file bytes unchanged; the documented manual normalization path converts it without text loss in a test fixture.
- [ ] `add` and `move` refuse malformed files with non-zero exit and no file change, and `add` validates all inputs before writing.
- [ ] Script tests cover init, add, list, show, search, move, check, all documented flags and defaults, force replacement behavior, error exit codes, duplicate and empty rules, missing-file behavior, query refusal on malformed files, body boundary validation and round-trip, search match rule and Done scope, legacy errors, and offline/no-network behavior.
- [ ] The `idea-inbox` skill exists with format, command, permission, normalization example, runtime-check, runtime documentation, and the `## Follow-up candidates` handoff convention for passing candidate titles and sources to `ideas add`, and its at least three eval scenarios cover the required topics.
- [ ] `scripts/ideas.mjs` is generated through the repository build and accepts `--root` on every command; invalid root paths exit non-zero with clear errors; a unit test covers the startup guard rejecting Node versions below 22; and the skill scenario covers reporting a missing `node` binary.
- [ ] Stage skill changes are limited to the five named stage skills and `idea-inbox`; scenarios or checks confirm they use `## Follow-up candidates` handoff lines with `Title:` and `Source:` fields, never write `IDEAS.md` during gated runs, keep read-only stage no-edit and clean-tree rules intact, and leave `ReportSchema` version 1 unchanged.
- [ ] `skills/bootstrap/setup-repo/` and its scripts remain unchanged by this slice.
- [ ] `pnpm check` passes with the new source, tests, bundle, skill validation, and eval validation.

## Non-goals

- No hosted service, database, vector search, embeddings, or background daemon.
- No automatic promotion of inbox entries to discovery, spec, plan, or GitHub Issues.
- No replacement for GitHub Issues as the ticket record or for discovery ranking at H1.
- No cross-repo portfolio dashboard or global inbox across repositories.
- No automatic migration of arbitrary existing notes or freeform TODOs.
- No agent permission to move, edit, delete, or close entries.
- No `setup-repo` scaffolding or tracker integration for the inbox in this slice.
- No changes to `ReportSchema` version 1 or stage gate definitions.

## Decisions

- Root `IDEAS.md` is the default because it works in any repo, stays visible, and avoids coupling to `TODO.md` or tracker setup. Selected by the user.
- The exact entry format is a level-3 `### IDEA-NNN` heading followed immediately by contiguous metadata field lines `- date: YYYY-MM-DD`, `- source: ...`, `- title: ...`, and optional `- link: ...` and `- promoted_to: ...`. One blank separator line starts an optional Markdown body that continues verbatim until the next level 1 to 3 heading outside fenced code blocks. Metadata-looking lines after the separator are body text, not fields.
- IDs are stable `IDEA-NNN` values with at least three digits; `add` chooses one more than the highest numeric ID in the file, and `check` rejects duplicates or malformed IDs.
- Normalized title comparison trims, collapses spaces, and lowercases; duplicate non-Done titles are rejected on `add` and on `move` into Next or Parked to limit inbox noise. `Done` entries do not block a later recurrence.
- Compact fields are ID, date, status, title, and source. `show` and full format return bodies and references.
- CLI argv contract: `init [--force]`; `add --title <text> --source <text> [--body <text>] [--link <ref>] [--promoted-to <ref>]`; `list [--status inbox|next|parked|done|all] [--format brief|json]`; `show <id> [--format full|json]`; `search <query> [--format brief|json]`; `move <id> <next|parked|done>`; `check [--format text|json]`; every command accepts `--root <repo-root>` defaulting to the current directory. Defaults are status all, brief list/search, full show, text check. `add` requires an existing valid file, prints `IDEA-NNN`, and failures exit non-zero with the error on stderr. `--force` and `--promoted-to` are human-only flags. Search is case-insensitive plain substring matching over title, source, and body across all statuses including Done.
- JSON shapes: list and search return `{ "entries": [{ "id", "date", "status", "title", "source" }] }` in file order. Show returns `{ "entry": { "id", "date", "status", "title", "source", "link": null|string, "promoted_to": null|string, "body": string } }`. Check returns `{ "ok": boolean, "diagnostics": [{ "file": "IDEAS.md", "line": number, "code": string, "message": string }] }`, with empty diagnostics on success and sorted by line.
- Reference forms are checked per field and offline: `link` accepts an existing repo-relative local path or `http(s)` URL validated by scheme only; `promoted_to` accepts an existing repo-relative local path or syntax-checked `owner/repo#number`/`#number` tracker ref and rejects URLs; `source` is free text and not fetched.
- Markdown remains storage for human readability and git diffs, while the structured schema and local CLI provide bounded queries. The query interface matters more than the storage extension.
- Stage agents report follow-up candidates in `## Follow-up candidates` handoff text. Direct inbox writes happen through an explicit capture command or user request, because verify and review require a clean tree that ignores only report files.
- Humans own `move`, promotion, `--force`, and `--promoted-to`. Agents can only append to Inbox through `add` without human-only flags and query through `list`, `show`, `search`, and `check`.
- `idea-inbox` lives in `sdlc`. Its TypeScript source and tests live in `src/skill-scripts/sdlc/idea-inbox/` and build to `scripts/ideas.mjs`, matching the repository script model. Node.js 22 or newer is required only when using the CLI; the skill checks runtime availability before invoking the script and the script hard-checks its own version at startup.
- Legacy checklist entries are not auto-migrated. `check` reports `legacy-entry` errors with line details, and the skill documents manual conversion into `### IDEA-NNN` blocks without changing the text.
- Start with one Markdown file plus a bundled local CLI rather than JSONL, SQLite, Dolt, or a hosted tracker. Move to a structured database only if the inbox grows dependency graphs or concurrent writers.
- No automatic GitHub issue creation from the inbox; promotion remains H1/H3 gated.
- Manual validation targets dierkens.dev's existing `IDEAS.md` and a copy of the checked-in legacy fixture; the result is recorded in `docs/reports/manual-validation-idea-inbox.md`.

## Open questions

`None`. The brief questions are decided above: root file, sections, entry schema and body boundary, CLI argv and defaults, stage carriers, duplicate/noise rules, normalization, --force restriction, and no `setup-repo` scaffolding.

## Risks and rollback

- **Parse and write bugs corrupt human notes.** Mitigation: strict validation, round-trip tests, atomic writes, tests for each command and error path, and plain Markdown rollback through git.
- **Agents write during verify or review and dirty the tree.** Mitigation: the five stage skills route candidates through `## Follow-up candidates` handoff text; only explicit capture runs `ideas add`.
- **An agent overwrites an existing inbox or records a promotion.** Mitigation: `--force` and `--promoted-to` are human-authorized only and eval scenarios confirm agents refuse to pass them; init without force never overwrites an existing file.
- **Missing file or malformed files cause partial writes.** Mitigation: `add` requires an existing valid file and validates all inputs before writing; `move` refuses destination duplicates and malformed files; all read commands validate first and emit the same file and line diagnostics.
- **Inbox becomes a noise dump.** Mitigation: required title and source, duplicate non-Done title rejection, empty-entry validation, and human Park/Done triage.
- **CLI format diverges from human edits.** Mitigation: `ideas check` validates and shows file and line fixes; format is documented in the skill; legacy entries fail explicitly.
- **Legacy notes get lost in normalization.** Mitigation: manual normalization path preserves text and a checked-in legacy fixture test covers it.
- **Body headings truncate entries on rewrite.** Mitigation: exact heading terminator rules, fenced-code awareness, and a round-trip test with heading-like body content.
- **Scope creep into a full task manager.** Mitigation: non-goals defer dependencies, boards, databases, tracker sync, and cross-repo aggregation.
- **Node missing or repo root wrong.** Mitigation: skill checks runtime availability before invoking the script; script hard-checks Node 22 or newer at startup and validates `--root`; humans can still read `IDEAS.md` without Node.
- Rollback is deleting the idea-inbox skill and script and keeping `IDEAS.md` as plain notes; no database migration or tracker state is involved.
