---
name: idea-inbox
description: Capture, validate, query, and triage repo ideas in IDEAS.md using the local ideas CLI. Use when adding an idea, checking inbox formatting, listing or searching ideas, showing an entry, or moving entries between Inbox, Next, Parked, and Done. Not for creating GitHub issues, tracking approved work, or writing project docs.
---

# Manage an idea inbox

Own the local `IDEAS.md` inbox and its `ideas` CLI. Keep capture fast, validation strict, and status movement human-authorized. Leave approved work to GitHub Issues and the SDLC stages.

## Runtime check

Before invoking the CLI, confirm Node.js 22 or newer is available. If `node` is missing or older, report the missing runtime and ask the user to install Node.js 22; do not claim script output.

Run the CLI from this skill directory:

```bash
node scripts/ideas.mjs <command> --root <repo-root>
```

## Inbox format

`IDEAS.md` lives at the repo root with `# Ideas` and four sections:

```markdown
## Inbox
### IDEA-001
- date: 2026-12-19
- source: docs/notes.md or session:2026-12-19
- title: Short single-line idea title
- link: docs/specs/example.md
- promoted_to: owner/repo#123

Optional body. Level-4 headings and code fences are allowed.
```

- Sections are `Inbox`, `Next`, `Parked`, and `Done`; status comes from the section.
- Metadata lines are contiguous after `### IDEA-NNN`, with required `date`, `source`, and `title`.
- Metadata values are single-line text. Title and source must be non-empty and cannot contain CR or LF.
- A blank line separates metadata from the optional body. The body continues until the next level 1 to 3 heading outside fenced code blocks. Metadata-looking lines in the body, level-4 headings, and code fences are preserved.
- `link` accepts an existing repo-relative path or an `http(s)` URL. `promoted_to` accepts an existing repo-relative path or a tracker reference (`owner/repo#number` or `#number`) and rejects URLs. Validation is offline and never calls `gh` or fetches URLs.
- Duplicate normalized titles are rejected among Inbox, Next, and Parked entries. Done entries may share titles with active entries.

## Commands

```bash
node scripts/ideas.mjs init --root <repo-root>
node scripts/ideas.mjs init --force --root <repo-root>
node scripts/ideas.mjs add --title "<title>" --source "<source>" --root <repo-root>
node scripts/ideas.mjs add --title "<title>" --source "<source>" --body "<text>" --link "<ref>" --root <repo-root>
node scripts/ideas.mjs list --root <repo-root>
node scripts/ideas.mjs list --status inbox --format json --root <repo-root>
node scripts/ideas.mjs show IDEA-001 --format json --root <repo-root>
node scripts/ideas.mjs search "pattern" --format json --root <repo-root>
node scripts/ideas.mjs move IDEA-001 next --root <repo-root>
node scripts/ideas.mjs check --root <repo-root>
node scripts/ideas.mjs check --format json --root <repo-root>
```

- `init` creates `IDEAS.md` with the four empty sections and refuses to overwrite unless `--force` is passed.
- `add` requires an existing valid `IDEAS.md`, writes only to Inbox, validates before writing, and prints only the new `IDEA-NNN` ID.
- `list` defaults to status `all` and `--format brief`, filters by `inbox`, `next`, `parked`, `done`, or `all`, and returns only ID, date, status, title, and source. Brief output is five tab-separated fields in that order, with `\\`, `\t`, and `\r` escaping inside fields; JSON returns raw values and is `{ "entries": [{ "id", "date", "status", "title", "source" }] }` in file order.
- `show` defaults to `--format full` and prints a display-only view with `IDEA: <id>`, `Status: <section>`, `Date:`, `Source:`, `Title:`, optional `Link:` and `Promoted to:`, and `Body:` lines. This full view is not an `IDEAS.md` entry block and must not be pasted as one. JSON output is `{ "entry": { "id", "date", "status", "title", "source", "link": null|string, "promoted_to": null|string, "body": string } }` with null for absent references and empty string for absent body.
- `search` defaults to `--format brief`; it does case-insensitive plain substring matching over title, source, and body for every status including Done and returns compact entries or the list JSON shape. Use `--` before a query that starts with a hyphen, and place options such as `--root` and `--format` before `--`, for example `search --root <repo-root> -- "- link: notes.md"`.
- `move` moves an entry to `next`, `parked`, or `done` while preserving ID, fields, and body; it rejects destination collisions with non-Done entries in Inbox, Next, or Parked and allows moves to Done despite title collisions.
- Query and move commands validate the file first. Malformed or legacy files exit non-zero with file and line diagnostics and no successful output.
- `check` validates format, body boundaries, IDs, dates, duplicates, references, and legacy checklist entries; exits zero when valid and non-zero with file and line diagnostics otherwise.
- `check --format json` returns `{ "ok": boolean, "diagnostics": [{ "file", "line", "code", "message" }] }`.

## Permissions

Agents may run `init`, `add`, `list`, `show`, `search`, and `check`. Agents never pass `--force` or `--promoted-to`, never edit existing entries, never run `move`, and never create GitHub Issues or branches from the inbox. If an inbox already exists, an agent reports that instead of forcing replacement. If promotion or movement is requested, an agent reports the human-only action instead of performing it.

Humans own `--force` replacement, `--promoted-to` references, and `move` status changes between Inbox, Next, Parked, and Done.

## Follow-up candidates

Stage skills put out-of-scope observations in a `## Follow-up candidates` section of their human-facing handoff, one line per candidate:

- Title: <single-line title> | Source: <single-line source>

The handoff is a suggestion only. A human or explicit capture step can run `ideas add --title "<title>" --source "<source>"`; agents never promote or write `IDEAS.md` during a gated stage run. `ReportSchema` version 1 is unchanged.

## Legacy checklists

Legacy lines such as `- [ ] Idea text` are readable Markdown but invalid for the CLI. `check` reports `legacy-entry` with file and line details and never auto-converts. To normalize manually, replace each legacy line with an `### IDEA-NNN` block under its section, assigning the next numeric ID and keeping the original text. For example:

Before:

```markdown
## Inbox

- [ ] Rework About page
```

After:

```markdown
## Inbox

### IDEA-001
- date: 2026-12-19
- source: session:2026-12-19
- title: Rework About page
```

Re-run `check` after manual normalization. Keep the original wording in the title or body; do not let normalization lose text.

## Local-only

The CLI uses local files and Node.js only. It never calls `gh`, the network, or a database. Do not add labels, milestones, issues, branches, or commits from this skill.
