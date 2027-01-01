---
title: Bounded scanner redesign for audit-ui
status: draft
date: 2026-12-31
supersedes:
  - docs/specs/2026-12-31-audit-ui.md
---

# Bounded scanner redesign for audit-ui

## Source

- Ticket: #72
- Plan: `docs/plans/2026-12-31-audit-ui-scanner.md` (active)
- Prior spec: `docs/specs/2026-12-31-audit-ui.md` (scanner behavior, supported syntax, dynamic no-count rules, lock protocol, and corrected Vue expectation superseded; all other sections remain in force)
- ADR: `docs/adr/0025-ui-health-audit.md` plus renumbering/reconciliation rule in the active scanner plan

## Change summary

Replace regex-driven scanning in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` with bounded single-pass token/state scanners and a bounded glob matcher; implement non-canonical `.locks` artifact writer replacing canonical `wx` reservation; update docs, tests, scenarios, spec, bundle, and merge reconciliation. Keep report schema, artifact paths, CLI shape, outcome policy, and blocked-reason precedence.

## Code touchpoints

- `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`: replace import, type-assertion, prop, style, quote-masking, and glob scanning; add non-canonical `.locks` lock helpers and writer; preserve exports/CLI.
- `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`: update Vue regression expectations at lines 933-947 to arbitrary 0, raw_color_literals 1, inline_styles 1; add bounded-runtime, 8k-prop, long-path, malformed-syntax, stale/malformed/contention lock, symlink/no-follow, lock failure mapping, R4-5/R4-8/R4-9/R4-11/R4-13/R4-16, and strong CLI/markdown/redaction/concurrency assertions.
- `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, `references/checklist.md`: exact Report bullets/policy, validation, containment/blocked precedence, supported syntax, lock recovery, and malformed-syntax recovery; rebuild `scripts/audit-ui.mjs`.
- `evals/audit-ui/scenarios.json`: correct remaining prompt text to exact spec (`paths-imports-partial` says `two configs`).
- Merge reconciliation: rebase onto `origin/main` #73; renumber our ADR/TODO rows to next free numbers; update `docs/SDLC.md`, `TODO.md`, `README.md`, `site/src/generated/skills.json`, `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`, and live ADR references; keep immutable original plan/spec bodies; leave `docs-site.test.ts` unchanged unless generator mismatch.
- On spec pass: mark original spec frontmatter status `superseded` (body unchanged); record ADR pointer map in this spec and ticket.

## Data and interface shapes

Public CLI/result/report/artifact interfaces from the original spec are unchanged. Supported syntax shapes are pinned in the active scanner plan: static quoted/brace-wrapped/template-literal-without-substitution class and style values, static style object literals, configured Vue `defineProps` forms, import bindings including `from` names and combined default/namespace, and type assertions outside alias/namespace contexts; dynamic expressions count zero except inline style occurrence. Lock files: JSON `{pid, createdUtc}` under `docs/audits/.locks/${today}-ui-${slug}.md.lock` and `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock`, acquired audits then reports before suffix selection, 1-hour stale window, 60-second malformed/empty/partial stale window, 100 ms retry up to 5 seconds then `artifact-write-failed`, containment/symlink failures `output-containment-failed`, non-contention lock I/O failures `artifact-write-failed`.

## Test cases

All original spec cases 1 to 24 remain required, with the Vue dynamic expectation update above, plus: bounded timing for 80k `as`, 200k imports, 40k escaped quotes, 8k props, alternating-star globs, >256-char valid path, large styles; malformed syntax recovery at semicolons/newlines/quote/brace terminators; lock crash/stale/malformed/contention/symlink/no-follow/permission/concurrent-writer cases; R4-5 property `.as`, object-key `as`, multiline export aliases, `export * as`; R4-8 multi-script Vue line offsets; R4-9 exact SKILL/config literals; R4-11 `import { from as x }` and `import from from`; R4-13 report-write failure preserves blockedReason and uncertainty basis with shared builder; R4-16 unknown-key echo redaction; R4-17 merge-tree/rebase/catalog/pinned-test checks.

## Verification commands

```bash
pnpm vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts
pnpm dev build
pnpm dev validate
pnpm dev catalog --write
pnpm dev catalog --check
pnpm check
node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui
git rebase origin/main
```

## Docs and generated updates

New spec revision, skill docs/references/bundle, eval prompt fix, ADR/TODO renumbering and shared docs, catalogs, pinned tests. No site page source changes.

## Rollback and stop points

Revert commits after `152a5fa` if scanner design conflicts with active plan; stop if remote auth blocks rebase and record blocker; stop for spec approval and later gates.

## Open gaps

None.
