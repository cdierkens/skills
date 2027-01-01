---
title: Bounded scanner redesign for audit-ui
status: superseded
date: 2026-12-31
---

# Bounded scanner redesign for audit-ui

## Ticket

GitHub issue #72, routed back to planning after review round 4 (`docs/reports/review-change-ticket-72-audit-ui-round-4.report.json`). Current worktree: `feat/72-audit-ui`, `.worktrees/feat/72-audit-ui`. This plan covers scanner redesign and merge reconciliation only; it supersedes the scanner architecture and parser behavior portions of `docs/plans/2026-12-31-audit-ui.md` while leaving that approved plan body unchanged.

## Scope and non-goals

In scope:

- Replace regex-driven import, type-assertion, prop, style, quote-masking, and glob scanning with an in-repo bounded lexical scanner and glob matcher with linear runtime on untrusted input. Replace the canonical `wx` reservation with the `.locks` protocol below. Add a new dated spec revision `docs/specs/2026-12-31-audit-ui-scanner.md` superseding scanner behavior, supported syntax, dynamic no-count rules, the lock protocol and recovery contract, and the corrected Vue test expectation; keep the original spec body immutable and note the historical reference.
- Keep v1 metric families and Vue SFC support, but pin supported syntax shapes and make unsupported dynamic forms explicit no-count cases with no guessed metrics.
- Add bounded-runtime, syntax-limit, regression, CLI, markdown, redaction, and concurrency tests.
- Rebase onto `origin/main` #73, renumber this branch's ADR and TODO decision row to the next free numbers, and resolve the TODO conflict without changing #73 records.

Non-goals:

- No new runtime dependency, parser bundle, or framework.
- No change to artifact paths, report schema, outcome policy, or blocked-reason precedence beyond existing spec.
- No merge, release, real-repo calibration, or item outside ticket #72.

Review finding coverage:

- R4-5: multiline `export` alias lists, `export\n* as ns`, `.as` property access, and object-key `as` count zero; exported initializer assertions count.
- R4-8: Vue line offsets use one shared file-line mapping across multiple script blocks with no cumulative offset.
- R4-9: `SKILL.md` Report section includes exact spec field bullets and policy text; `config.md` pins validation and blocked-reason precedence with no duplicate guidance.
- R4-11: `import { from as x } from "@app/ui"` and `import from from "@app/ui"` count their bindings.
- R4-13: report-write failure preserves both `blockedReason` and matching `uncertainty.basis`, with one shared blocked-result builder.
- R4-15: keep the atomic temp-file and rename contract from ADR 0025 and remove the canonical-path `wx` reservation code at audit-ui.ts:1753-1825. Use non-canonical lock files under `docs/audits/.locks/` and `docs/reports/.locks/` containing JSON `{pid, createdUtc}`: create locks with exclusive `wx` in fixed order audits then reports, immediately write content, hold while choosing suffix and writing both artifacts, release on success or failure. Stale window is 1 hour by file mtime; malformed, empty, or partial locks are stale after 60 seconds by mtime. Live contention retries every 100 ms for up to 5 seconds; if still held, return blocked with blockedReason `artifact-write-failed`. Lock file names use the pre-suffix base artifact names: `docs/audits/.locks/${today}-ui-${slug}.md.lock` and `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock`. Acquire both locks before selecting the numeric suffix, then select the suffix while holding them; names never include the selected suffix. Stale read/remove touches only those two named lock entries. `.locks` directories follow output containment and map symlink redirects to `output-containment-failed`; lock entries are checked with no-follow lstat/open and only regular files are accepted, with symlink lock entries mapped to `output-containment-failed`. Non-`AlreadyExists` create failures, lock content write failures, read failures, and stale-remove failures return blocked with blockedReason `artifact-write-failed`; contention exhaustion also returns `artifact-write-failed`. Stale locks are removed by the next run; they never become canonical artifacts. Add crash-window, stale-lock, malformed-lock, contention-retry, and concurrent-write tests; document recovery in `references/config.md` and `references/checklist.md`, owned by Slice 1.
- R4-16: config error evidence uses fixed error text and never echoes arbitrary unknown key names containing secrets.
- R4-17: rebase and renumber our ADR/TODO around `origin/main` #73 to next free numbers, regenerate catalogs, reconcile pinned date/row tests, preserve #73 records. The new spec has `Supersedes: docs/specs/2026-12-31-audit-ui.md`; after it passes, set original spec frontmatter status to `superseded` without changing its body. Record the ADR pointer map in the new spec and ticket, and update live references in SKILL.md, references, ADR, TODO, README, and site catalog; immutable original plan/spec bodies keep historical text.


## Behavior and systems model

The scanner tokenizes source files once per file with explicit states for comments, strings, template literals, JSX/template tags, attributes, braces, and Vue script/template blocks. Each pass is O(file bytes) or O(file bytes times validated glob length), with no nested unbounded regex repetitions or per-token slices. Validated config glob matching uses a bounded dynamic-programming/normalized matcher; invalid entries are rejected at config parse time without catastrophic regex compilation.

Supported syntax shapes are pinned in `references/config.md` and `references/checklist.md`: static double/single-quoted, static template literal with no `${...}` substitution, and brace-wrapped literal class/style values; static `style={{ ... }}` object literals; template literals containing `${...}` substitutions in class or style are dynamic and contribute zero color/arbitrary metrics (style still counts one inline occurrence); Vue runtime object, inline generic, named local interface/type, `withDefaults`, and array-form `defineProps` declarations; import declarations with default, named (including a binding named `from`), namespace, or combined default plus namespace bindings; and type assertions outside import/export specifier lists and import/export star-as clauses. Dynamic class expressions, ternary style expressions, and dynamic style values contribute zero color/arbitrary metrics while an inline-style occurrence still counts. Unsupported or malformed syntax ends the affected construct at its semicolon, newline, closing quote, or balanced-brace terminator, records no guessed nested metrics, and scanning resumes at the next terminator; unclosed quotes/braces end the file scan safely. Existing 24 tests stay green except the Vue regression expectation at `audit-ui.test.ts:933-947`, which updates at lines 933-947 to arbitrary_value_classes 0, raw_color_literals 1, and inline_styles 1 (dynamic ternary class contributes zero; static quoted :style raw color and inline occurrence remain); the spec revision records that expected change. Existing artifact, report, outcome, and blocked-reason contracts stay unchanged.

## Approach and tradeoffs

Chosen approach: a single-pass lexical scanner plus a bounded glob matcher in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`, with shared token/state helpers and regression fixtures. This keeps the skill dependency-free and portable while removing the regex backtracking and quote/tag heuristic failures found in review rounds 1 to 4. Tradeoff: writing and testing scanner states is more code than regexes; the plan pins supported shapes so unsupported syntax fails safely instead of guessing. Rejected alternatives: adding the TypeScript compiler API or Vue SFC parser (more accurate but heavy and changes runtime dependency assumptions), narrowing v1 by dropping Vue or style metrics (loses the agreed baseline), and keeping regexes with timeout limits (still produces wrong metrics).

## Decisions

- Human confirmed 2026-12-31: bounded in-repo lexical scanner over new parser dependency; keep v1 metric families with pinned supported syntax and explicit unsupported no-count behavior; rebase and renumber around #73; separate plan file with original plan body unchanged; keep atomic temp-file writes with non-canonical stale-window locks instead of direct canonical `wx` writes.
- Agent decisions: keep existing public CLI/result shapes and artifact naming; reuse existing report/outcome policy; put shared scanner helpers and tests in the existing script/test files unless a helper needs a new file; no site page source changes.

## Rejected alternatives

- Add a parser dependency: rejected because of bundle size, runtime portability, and dependency policy.
- Drop Vue or style metrics: rejected because both baseline repos and article claims need them.
- Keep regexes with size/time caps: rejected because valid files and configs would still fail unpredictably.
- Direct canonical `wx` writes: rejected by human choice because they abandon ADR 0025 atomic writes, leave zero-byte windows and partial files, and conflict with spec test case 13.

## Repo facts

- Review round 4 report: `docs/reports/review-change-ticket-72-audit-ui-round-4.report.json` (fail/revise, confidence 95, R4-1/R4-2 high performance blockers and parser edge cases).
- Current implementation: `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`, tests in `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`, skill docs under `skills/sdlc/audit-ui/`, eval fixtures under `evals/audit-ui/`.
- Existing approved plan and spec: `docs/plans/2026-12-31-audit-ui.md`, `docs/specs/2026-12-31-audit-ui.md`, ADR `docs/adr/0025-ui-health-audit.md`.
- Review says `origin/main` #73 occupies ADR 0025 and TODO row 25 with a `TODO.md` merge conflict; fetch via SSH currently fails with the local signing agent, so rebase uses an available authenticated remote path or is recorded blocked until credentials work.
- Baseline `pnpm check` passed on `3c07fd4`: 33 test files, 405 tests (audit-ui has 24 targeted tests), 17 skills validated, 8 bundles.

## Planning lenses

**Lenses:** `None`. The change updates one scanner script, tests, references, and decision records; it does not change the skills site UI, API, or data store.

## Slices

### Slice 1: Bounded lexical scanner and glob matcher

- **Value:** Removes catastrophic backtracking and superlinear scanning, and makes style/quote/tag scanning deterministic.
- **Scope:** Implement single-pass token/state scanner for imports, type assertions, props, style contexts, and quote masking; replace regex glob matching with bounded matcher; implement non-canonical `.locks` writer replacing canonical `wx` reservation; keep existing public result and artifact contracts. Update references/config.md and checklist.md with pinned supported syntax, no-count rules, lock recovery, and malformed-syntax recovery.
- **Behavior and failure paths:** Comments/strings/JSX text/Vue blocks are tracked by state; malformed or unclosed syntax ends scanning safely; valid paths over 256 characters are allowed; malformed config entries are rejected without running regexes; no nested color/arbitrary counting for dynamic style/class expressions.
- **Acceptance criteria:** 80k `as` tokens, 200k import tokens, 40k escaped quotes, 8k prop declarations, alternating-star glob patterns, a valid path longer than 256 characters, and large style files complete in bounded time; style/tag/quote/prop/import regression fixtures report exact counts; malformed constructs recover at terminators without guessed metrics; non-canonical `.locks` tests cover crash window, stale lock, malformed lock, contention retry, containment, and concurrent writers; existing 24 tests remain green except the documented Vue dynamic expectation update.
- **Verification:** `pnpm vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`, `pnpm check`, bounded-runtime probe tests in the suite.
- **Docs updates:** new spec revision `docs/specs/2026-12-31-audit-ui-scanner.md`; `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, `references/checklist.md`; regenerate and commit `scripts/audit-ui.mjs` with `pnpm dev build`.
- **Depends on:** None.
- **Rollback or stop:** Revert commits after `04dbefc` if scanner state design conflicts with the approved plan/spec contract.

### Slice 2: Regression suite, merge reconciliation, and review re-entry

- **Value:** Closes review findings with regression evidence and resolves the branch collision.
- **Scope:** Add missing spec test cases, bounded-runtime and 8k-prop scaling tests, long valid path test, strong CLI/markdown/redaction/lock and concurrent-write assertions (including stale and malformed locks), fix scenario prompt text, rebase onto `origin/main` #73, renumber ADR and TODO rows to next free numbers, regenerate README/site catalog, reconcile pinned row/date tests (`right-size.test.ts`, `sdlc-traceability.test.ts`), include `docs/SDLC.md` in shared-file reconciliation, leave `docs-site.test.ts` unchanged unless a real generator mismatch is reported, and record historical ADR reference handling; update ticket evidence.
- **Behavior and failure paths:** Merge conflict resolved without altering #73's ADR/TODO records; scanner failure paths retain documented blocked reasons and uncertainty basis; eval prompts match spec exactly.
- **Acceptance criteria:** Spec test cases 1 to 24 covered plus explicit R4-5 property `.as` and object-key `as` cases, R4-8 multi-script Vue line offsets, R4-9 exact SKILL/config literals, R4-11 `from` import bindings, R4-13 report-write failure preserves blockedReason and uncertainty basis with shared builder, R4-16 unknown-key echo redaction, and R4-15 crash-window, stale-lock, malformed-lock, contention-retry, lock naming/scope, symlink and no-follow lock rejection, lock error blockedReason mapping, containment, and concurrent-writer tests; R4-6 static template literal and substitution fixtures; `pnpm check` green; audit-skills self-audit green; branch rebased or merge prerequisite explicitly blocked with evidence; fresh review requested.
- **Verification:** `pnpm check`, `pnpm vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`, `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui`, `git rebase`/merge-tree check, and targeted assertions for R4-5, R4-8, R4-9, R4-11, R4-13, R4-15, R4-16, and Vue counts 0/1/1.
- **Docs updates:** Eval scenarios, TODO/ADR numbering, ticket records; no site page changes.
- **Depends on:** Slice 1.
- **Rollback or stop:** Stop if remote authentication prevents rebase and record the blocker; do not overwrite #73 records.

## Risks and stop points

- Tokenizer regressions can change metric values: pins, fixtures, and before/after tests bound this.
- Performance still depends on file size: linear scanners with bounded loops and large-input tests.
- Merge hazard with #73: renumber and rebase before release; stop if remote auth unavailable.
- Stop for plan approval, spec approval, and release approval; route behavior changes outside this plan back to planning.

## Open questions

None.
