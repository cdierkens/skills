# Manual validation: idea inbox

Date: 2026-12-19
Skill: `idea-inbox` (`skills/sdlc/idea-inbox/SKILL.md`)
CLI: `skills/sdlc/idea-inbox/scripts/ideas.mjs`

This is manual validation on temporary copies outside the automated acceptance suite. No repo working files were edited.

## Target 1: dierkens.dev `IDEAS.md` copy

Source: `/Users/chris/Code/Personal/dierkens.dev/IDEAS.md` copied to a temporary directory.

Before normalization:

- `node scripts/ideas.mjs check --root <copy>` exited 1.
- Reported 24 `legacy-entry` diagnostics at lines 5-19, 23, 27-29, and 33-37.

Manual normalization through the documented path:

- Replaced each legacy checklist line with an `### IDEA-NNN` block under its existing section.
- Assigned sequential IDs `IDEA-001` through `IDEA-024`.
- Used `date: 2026-12-19`, `source: manual-normalization`, and copied each checklist line text into `title` without rewording.

Observed results after normalization:

- `check` exited 0 with `IDEAS.md: ok`.
- `list --format json` returned 24 entries: 15 Inbox, 1 Next, 3 Parked, 5 Done.
- All 24 original checklist texts appeared as titles and no extra titles were added.
- The original `/Users/chris/Code/Personal/dierkens.dev/IDEAS.md` remained unchanged with its legacy checklist lines.

## Target 2: legacy fixture copy

Source: `evals/idea-inbox/fixtures/legacy-ideas.md` copied to a temporary directory.

Before normalization:

- `check` exited 1 with 2 `legacy-entry` diagnostics at lines 3 and 4.

Manual normalization through the documented path:

- Replaced the two Inbox checklist lines with `IDEA-001` and `IDEA-002`, using `date: 2026-12-19`, `source: manual-normalization`, and titles `Rework About page` and `Add project case studies`.

Observed results after normalization:

- `check` exited 0 with `IDEAS.md: ok`.
- `list` returned 2 Inbox entries.
- `show IDEA-001` displayed the preserved title and empty body.
- `search About` matched both entries and returned compact fields.
- The original fixture stayed byte-for-byte unchanged.
- The checked-in normalized fixture `evals/idea-inbox/fixtures/legacy-ideas-normalized.md` also passed `check` with exit 0, 3 entries, and preserved text for both legacy items.

## Stop conditions

No text loss, duplicate IDs, unintended writes, or path/reference failures were observed. The CLI did not auto-convert any legacy lines; normalization was performed manually on the copies.
