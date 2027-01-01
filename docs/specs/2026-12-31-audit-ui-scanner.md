---
title: Bounded scanner redesign for audit-ui
status: superseded
date: 2026-12-31
Supersedes: docs/specs/2026-12-31-audit-ui.md
---

# Bounded scanner redesign for audit-ui

## Source

- Ticket: #72
- Plan: `docs/plans/2026-12-31-audit-ui-scanner.md` (active)
- Prior spec: `docs/specs/2026-12-31-audit-ui.md` (scanner behavior, supported syntax, dynamic no-count rules, lock protocol, and corrected Vue expectation superseded; all other sections remain in force)
- ADR: this spec explicitly supersedes prior ADR/TODO edit and row-number clauses in the original spec and test case 21. Renumber branch ADR to `docs/adr/0026-ui-health-audit.md` and TODO row to row 26; pointer map: old ADR 0025 references in live repo files map to ADR 0026, TODO row 25 maps to row 26, #73 keeps ADR 0025 and TODO row 25. Original plan/spec bodies stay immutable historical records.

## Change summary

Replace regex-driven scanning in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` with bounded single-pass token/state scanners and a bounded glob matcher; implement non-canonical `.locks` artifact writer replacing canonical `wx` reservation; update docs, tests, scenarios, spec, bundle, and merge reconciliation. Keep report schema, artifact paths, CLI shape, outcome policy, and blocked-reason precedence.

## Code touchpoints

- `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`: replace import, type-assertion, prop, style, quote-masking, and glob scanning; add non-canonical `.locks` lock helpers and writer; preserve exports/CLI.
- `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`: update Vue regression expectations at lines 933-947 to arbitrary 0, raw_color_literals 1, inline_styles 1; add R4-6 exact template/ternary fixture assertions (static `className={`bg-[#fff] text-[13px]`}` gives arbitrary 2 and raw_color 1; static `style={`color: #fff`}` gives inline 1 and raw_color 1; dynamic `style={cond ? "#fff" : "#000"}` gives inline 1 and raw_color 0; substituted class/style template `${expr}` gives arbitrary 0 and raw_color 0), bounded-runtime, 8k-prop, long-path, malformed-syntax, stale/malformed/contention lock, symlink/no-follow, lock failure mapping, R4-5/R4-8/R4-9/R4-11/R4-13/R4-16, and strong CLI/markdown/redaction/concurrency assertions.
- `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, `references/checklist.md`: exact Report bullets/policy, validation, containment/blocked precedence, supported syntax, lock recovery, and malformed-syntax recovery; rebuild `scripts/audit-ui.mjs`.
- `evals/audit-ui/scenarios.json`: correct remaining prompt text to exact spec (`paths-imports-partial` says `two configs`). Config error text is fixed as `unknown config key` for both top-level and `primitives` unknown keys with no key name echoed; it feeds config check evidence and `ui/config` summary/evidence, and tests assert the rejected key name is absent from stdout, audit markdown, and report JSON.
- Merge reconciliation: rebase onto `origin/main` #73; renumber our ADR/TODO rows to next free numbers; update `docs/SDLC.md`, `TODO.md`, `README.md`, `site/src/generated/skills.json`, `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`, and live ADR references; keep immutable original plan/spec bodies; leave `docs-site.test.ts` unchanged unless generator mismatch.
- On spec pass: mark original spec frontmatter status `superseded` (body unchanged); record ADR pointer map in this spec and ticket.

## Data and interface shapes

Public CLI/result/report/artifact interfaces from the original spec are unchanged. Supported syntax shapes are pinned in the active scanner plan: static quoted/brace-wrapped/template-literal-without-substitution class and style values, static style object literals, configured Vue `defineProps` forms, import bindings including `from` names and combined default/namespace, and type assertions outside alias/namespace contexts; dynamic expressions count zero except inline style occurrence. Lock lifecycle: use exclusive `wx` create with no-follow on the two named files `docs/audits/.locks/${today}-ui-${slug}.md.lock` and `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock`; immediately write JSON `{pid, createdUtc}` through the created handle; acquire audits then reports before suffix selection and hold both locks through suffix selection and both artifact writes; release both on success or failure. Stale read/remove touches only those two named entries; lstat/read/remove use no-follow and accept only regular files; symlink/containment failures map to `output-containment-failed`; non-AlreadyExists create, content-write, read, and stale-remove failures map to `artifact-write-failed`; live contention retries 100 ms up to 5 seconds then `artifact-write-failed`; 1-hour stale window and 60-second malformed/empty/partial stale window both measured by lock file mtime; `.locks` directories resolve to exact expected paths under containment with no symlink redirect; the next run removes stale locks before acquiring; stale locks never become canonical artifacts.

## Test cases

All original spec cases 1 to 24 remain required, with Vue dynamic expectation update (arbitrary 0, raw_color 1, inline 1) and test 21 updated to ADR 0026/TODO row 26, plus: lock lifecycle/naming/scope tests, lock symlink/no-follow/error mapping tests, static template literal and substituted template literal fixtures, R4-16 unknown-key text and redaction tests, bounded timing for 80k `as`, 200k imports, 40k escaped quotes, 8k props, alternating-star globs, >256-char valid path, large styles; malformed syntax recovery; bounded timing for 80k `as`, 200k imports, 40k escaped quotes, 8k props, alternating-star globs, >256-char valid path, large styles; malformed syntax recovery at semicolons/newlines/quote/brace terminators; lock crash/stale/malformed/contention/symlink/no-follow/permission/concurrent-writer cases; R4-5 property `.as`, object-key `as`, multiline export aliases, `export * as`; R4-6 exact static template, dynamic ternary, and substitution fixtures with the counts in the touchpoint; R4-8 multi-script Vue line offsets; R4-9 exact SKILL/config literals; R4-11 `import { from as x }` and `import from from`; R4-13 report-write failure preserves blockedReason and uncertainty basis with shared builder; R4-16 unknown-key text and redaction for top-level and primitives keys; R4-17 merge-tree/rebase/catalog/pinned-test checks.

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

Revert commits after `04dbefc` if scanner design conflicts with active plan; stop if remote auth blocks rebase and record blocker; stop for spec approval and later gates.

## Open gaps

None.
