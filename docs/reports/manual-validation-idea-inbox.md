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

- Kept the existing structured Done entry `IDEA-001` titled `Rework About page`.
- Replaced the two Inbox checklist lines with `IDEA-002` titled `Rework About page` and `IDEA-003` titled `Add project case studies`, using `date: 2026-12-19` and `source: session:2026-12-19`.

Observed results after normalization:

- `check` exited 0 with `IDEAS.md: ok`.
- `list --format json` returned 3 entries: 2 Inbox and 1 Done (`IDEA-002`, `IDEA-003`, `IDEA-001`).
- `show IDEA-002` displayed the preserved title `Rework About page`, source `session:2026-12-19`, and empty body.
- `search "project case"` matched `IDEA-003` with preserved title `Add project case studies`.
- The original fixture stayed byte-for-byte unchanged.
- The checked-in normalized fixture `evals/idea-inbox/fixtures/legacy-ideas-normalized.md` matched the normalized copy and passed `check` with exit 0, 3 entries, and preserved text for both legacy items.

## Stop conditions

No text loss, duplicate IDs, unintended writes, or path/reference failures were observed. The CLI did not auto-convert any legacy lines; normalization was performed manually on the copies.
