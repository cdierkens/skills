---
title: Simplify audit-ui writes and finish bounded scanner review fixes
status: superseded
date: 2027-01-01
Supersedes: docs/plans/2026-12-31-audit-ui-scanner.md
---

# Simplify audit-ui writes and finish bounded scanner review fixes

## Ticket

GitHub issue #72: https://github.com/cdierkens/skills/issues/72. Worktree branch `feat/72-audit-ui`, path `.worktrees/feat/72-audit-ui`.

This plan supersedes `docs/plans/2026-12-31-audit-ui-scanner.md` in full after the human decision on 2027-01-01 and carries forward its bounded scanner, pinned supported syntax, no-count rules, tests, and `#73` merge reconciliation while removing the `.locks` protocol and concurrent write safety. After this plan passes its fresh check and is approved active, the prior scanner plan frontmatter becomes `status: superseded` with its body unchanged. The original approved plan `docs/plans/2026-12-31-audit-ui.md` stays active and immutable for its non-scanner behavior.

Problem: review round 5 accepted 19 findings (R5-1 through R5-19) against the bounded scanner. R5-2 and R5-9 sit in the `.locks` protocol, and R5-18 is a suffix destination pair finding. Three fresh spec challenges on the pending review-fix spec failed or escalated at the three-round cap because every ownership-safe stale-lock takeover mechanism either violates the prior scanner plan's two-entry limit or leaves a crash, race, or quarantine cleanup gap.

Human decision recorded 2027-01-01: simplify v1 by removing the `.locks` protocol and concurrent write safety. Sequential `--write` runs use the existing atomic temporary-file plus rename helper and the next free numeric suffix. Concurrent `--write` runs are a documented non-goal in v1 and are not serialized. This removes R5-2, R5-9, R5-18, and the stale-lock blocker.

Intended outcome: implement the remaining review round 5 findings inside the existing scanner design, remove all live `.locks` code, lock protocol tests, and lock recovery documentation while leaving immutable historical records unchanged, keep atomic sequential writes and suffix selection, and leave `audit-ui` ready for a fresh review round 6.

## Scope and non-goals

In scope:

- Remove the `.locks` protocol from `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`, including lock directory creation, lock acquisition and release, lock reading, stale and malformed lock handling, and unused lock schemas and delays if no other caller remains. Keep `writeTextFileSafely` atomic temporary-file plus rename writes and the next free numeric suffix selection.
- Document in `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, and `references/checklist.md` that sequential `--write` runs use atomic temporary files and the next free suffix, and that concurrent `--write` runs are a v1 non-goal and are not serialized.
- Drop R5-2, R5-9, and R5-18 from the review round 5 fix set because of the human decision. Their lock ownership, oversized stale lock, and suffix pair destination symlink cases are out of scope for v1. Keep the existing sequential suffix loop behavior and narrow skill docs so destination symlink rejection applies to the selected artifact destinations, not an unselected suffix whose audit path is occupied.
- Implement remaining round 5 findings: R5-1, R5-3, R5-4, R5-5, R5-6, R5-7, R5-8, R5-10, R5-11, R5-12, R5-13, R5-14, R5-15, R5-16, R5-17, and R5-19.
- Revise the pending draft spec `docs/specs/2026-12-31-audit-ui-scanner-review-1.md` to remove lock and concurrency obligations, keep the remaining test cases and mechanical code touchpoints, record the carried-forward scanner rules, and update spec supersession metadata after a fresh spec challenge passes.
- Update tests: remove lock protocol, stale lock, lock contention, lock symlink, lock failure, and concurrent writer tests; add sequential suffix collision, atomic write cleanup, and no `.locks` directory assertions; add bounded malformed scan tests, YAML redaction tests, lexer and parser regression tests, config/args/root assertion tests, CLI and scenario contract tests, blocked reason precedence, permission mapping, dead field removal, and frontmatter assertions.
- After this plan passes its fresh check and is approved active, set only the prior scanner plan frontmatter status to `superseded`; its body stays unchanged.
- Commit locally on the ticket branch and update ticket #72 readable records, reports, and labels. Do not push or open a pull request.

Non-goals:

- Concurrent `--write` safety, writer serialization, lock files, lock directories, stale-lock recovery, quarantine entries, and multi-process suffix reservations.
- R5-2, R5-9, and R5-18 behavior beyond the existing sequential suffix loop.
- New runtime dependencies, parser packages, framework runtimes, site page source changes, ranking, ticket creation, release, merge, real-repository calibration, or work outside ticket #72.

Review finding coverage:

- R5-1: bounded delimiter indexing for malformed imports, declarations, `defineProps`, prop declarations, template tag closers, and glob brace tokenization.
- R5-3: fixed `invalid config YAML: malformed frontmatter` error text with no parser token, alias, or anchor echo.
- R5-4: same-line generic arrow detection and keyword-adjacent JSX openers in the TSX lexer.
- R5-5: prop declarations only from `*Props` declarations, parameter destructuring type literals, and parameter-list `props: { ... }` annotations.
- R5-6: regex literal state in the masked lexer with expression-end token tracking.
- R5-7: `as` counted only as an assertion operator between an expression end and a type start.
- R5-8: unclosed-backtick recovery tag scanner uses quote, template, comment, and nested-brace aware expression scanning and multiline quoted attributes.
- R5-10: bounded large style fixture, scenario contract assertions, CLI JSON and artifact decode, and partial and blocked redaction. Lock and concurrent writer test obligations are removed.
- R5-11: missing args, config validation, default config rows, root subject and evidence, file-not-directory root, and explicit config write decode assertions.
- R5-12: blocked results drop `partial-scan` and keep applicable config and evidence reasons with `blocked-scan`.
- R5-13: remove dead `tokens` field from `extractStyleContexts`.
- R5-14: output directory `makeDirectory` permission failures map to `artifact-write-failed`; lock directory clauses are removed.
- R5-15: type-named value imports count as normal bindings when `type` is the default binding name.
- R5-16: side-effect imports do not leave import state open; multiline named imports keep excluding aliases.
- R5-17: quoted JSX and Vue attribute values may span newlines.
- R5-19: scanner spec frontmatter becomes `status: superseded` with scalar `Supersedes: docs/specs/2026-12-31-audit-ui.md`; review-1 spec is active with scalar `Supersedes: docs/specs/2026-12-31-audit-ui-scanner.md`.

## Behavior and systems model

The scanner tokenizes each supported source file once with explicit states for comments, strings, template literals, regex literals, JSX and Vue tags, attributes, braces, and Vue script and template blocks. It builds one linear delimiter index per source code block over the masked text. The index records matched brace, bracket, angle, and parenthesis pairs, sorted opening braces, and sorted semicolons so declaration, import, prop, and `defineProps` lookups are constant-time or logarithmic and malformed input cannot trigger quadratic rescans. Glob brace tokenization gets nearest closing brace positions in one reverse pass.

Sequential `--write` runs resolve output containment for `docs/audits` and `docs/reports`, choose the first free numeric suffix pair, and write each artifact with exclusive no-follow temporary file creation plus atomic rename. No `.locks` directories or lock files are created or read. Existing lock files from older runs are ignored. A failed artifact write returns blocked with `artifact-write-failed` and leaves no temporary file created by that run. Concurrent `--write` processes can race on suffix selection and are documented as a non-goal in v1.

The retained sequential suffix loop inspects candidate paths in audit then report order. If an audit destination is occupied by a regular file, it advances to the next suffix without inspecting that suffix's report destination, so an occupied base audit path plus a report destination symlink at the same suffix skips both and writes the `-2` pair without following the symlink. R5-18 is dropped by the human decision, so this residual behavior stays accepted for v1 and skill docs reject symlink redirects for output directories and selected artifact destinations rather than every unselected candidate. A destination symlink is rejected with `output-containment-failed` when the loop considers it before selecting a pair.

Config validation remains whole-config. YAML parser failures use the fixed text `invalid config YAML: malformed frontmatter` and never echo parser messages, alias names, anchor names, or token text. Blocked results derive sorted human review reasons from final outcome and check state, never retain `partial-scan`, and include `blocked-scan` plus applicable config and evidence reasons.

Carried-forward scanner rules from the superseded scanner plan and prior spec stay in force: single-pass bounded lexical scanning, bounded glob matching with linear-time matching, pinned supported static syntax with explicit dynamic no-count rules, Vue SFC script and template scanning with shared file-line mapping, metric families and formulas, artifact paths, report schema, outcome policy, finding rules, and the `#73` ADR and TODO reconciliation. The review-1 spec restates the exact carried-forward rules it changes and tests so it does not rely on a superseded artifact for implementation. Remaining round 5 additions are constant-time malformed construct recovery, one-line generic arrow parameter lists before JSX, keyword-adjacent JSX openers, parameter-only prop declarations, regex literals containing quotes or comment-like slashes, assertion-only `as` contexts, multiline quoted JSX and Vue attributes, recovery tag expressions with quoted braces, type-named value imports, and no-semicolon side-effect imports. Dynamic class and style values remain explicit no-count cases.

## Approach and tradeoffs

Chosen approach: keep the in-repo bounded lexical scanner, add a per-block delimiter index and targeted lexer fixes, and delete the `.locks` write protocol rather than repair it. Sequential writes already use `writeTextFileSafely` with exclusive temporary creation and atomic rename, and the existing suffix loop already preserves prior snapshots for ordered runs. Deleting the lock code removes the stale-lock race and crash-recovery surface entirely and matches the human decision to keep v1 small.

Main tradeoffs: concurrent `--write` runs can select the same suffix and overwrite each other, so the skill docs must say they are unsupported in v1. Removing lock tests drops coverage of a protocol that no longer exists; replacement tests pin sequential suffix behavior, no `.locks` artifacts, and atomic write failure mapping. Building a delimiter index adds one linear pass and bounded memory per code block, which is cheaper than per-match rescans and keeps malformed inputs linear.

Rejected alternatives:

- Keep `.locks` with ownership-safe quarantine recovery: rejected by the human decision after three spec challenge rounds showed remaining race, crash-recovery, and plan-scope conflicts.
- Add a parser or tokenizer dependency: rejected for bundle size, portability, and dependency policy.
- Keep regexes with timeout caps: rejected because valid files and configs still fail unpredictably.
- Remove atomic writes too: rejected because ADR 0026 and the original spec require exclusive temporary files plus atomic rename for sequential writes.

## Decisions

- Human decision 2027-01-01: remove the `.locks` protocol and concurrent write safety from v1. Sequential `--write` runs use atomic temporary-file writes and the next free suffix; concurrent `--write` is a documented non-goal. This drops R5-2, R5-9, and R5-18 and resolves the stale-lock planning blocker.
- Human decision 2026-12-31 retained: bounded in-repo lexical scanner over a new parser dependency, pinned supported syntax with explicit no-count behavior, Vue SFC and style metric families retained, `#73` merge reconciliation already applied.
- Agent decisions: keep public CLI, result, report, metric, finding, artifact path, outcome, and blocked reason contracts unchanged; keep shared helpers in `audit-ui.ts` and tests in `audit-ui.test.ts`; no site page source changes; update only live docs and generated bundle required by the scanner and write protocol changes.

## Repo facts

- Review round 5 report: `docs/reports/review-change-ticket-72-audit-ui-round-5.report.json` (fail/revise, confidence 93, R5-1 through R5-19).
- Pending review-1 spec: `docs/specs/2026-12-31-audit-ui-scanner-review-1.md` (draft, supersedes `docs/specs/2026-12-31-audit-ui-scanner.md`, blocked at spec challenge round 3 with findings F1 through F4 on the stale-lock protocol).
- Active scanner plan: `docs/plans/2026-12-31-audit-ui-scanner.md` (active, approved 2026-12-31); this plan fully supersedes it and sets only its frontmatter status to superseded after this plan passes its fresh check and is approved active, leaving its body unchanged.
- Scanner source and tests: `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` (3793 lines) and `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` (2040 lines). Lock schema, constants, and `acquireLock` sit at `audit-ui.ts:3105-3177`; `decodeStringArray` at `3179-3195` is not lock code; `maybeWrite` is `audit-ui.ts:3197-3356` with lock directory and acquire/release handling at `3222-3353`; `readLockNoFollow` sits at `3470-3495` and `realDelay` sits at `3497-3510`. Atomic write helper is `src/core/atomic-write.ts:4-74`.
- Skill docs: `skills/sdlc/audit-ui/SKILL.md`, `references/config.md` (Lock recovery section), `references/checklist.md` (Lock recovery section), committed bundle `skills/sdlc/audit-ui/scripts/audit-ui.mjs`.
- Current targeted baseline at HEAD `ee8926d`: 46 tests in `audit-ui.test.ts` (including lock and concurrent writer tests) and full `pnpm check` green at HEAD `97fdf98` per review round 5.
- Ticket #72 is a legacy open ticket with labels `skill` and `stage:review` and no hidden stage record after the `blocked` label was removed for the 2027-01-01 human decision. Readable ticket sections carry prior gates, reports, and the new "Scanner write simplification decision" section.

## Planning lenses

**Lenses:** `None`. The change updates one scanner script, its tests, references, generated bundle, and decision records; it does not change the skills site UI, API, or data store.

## Slices

### Slice 1: Remove `.locks` and keep atomic sequential writes

- **Value:** Deletes the blocked concurrency protocol and makes v1 write semantics simple, documented, and testable.
- **Scope:** Remove lock schema, lock directory creation, lock acquisition and release, `readLockNoFollow`, `realDelay` if only lock code uses it, and lock-specific tests. Keep `writeTextFileSafely` atomic writes and existing next free suffix selection, including the accepted residual behavior where an occupied audit path advances the suffix before that suffix's report path is inspected. Update `SKILL.md`, `references/config.md`, and `references/checklist.md` to describe sequential atomic writes, suffix behavior, selected-destination symlink rejection, and the concurrent write non-goal. Add tests asserting sequential `--write` runs produce base and `-2` artifacts, old `.locks` directories and files are ignored and untouched, no new `.locks` directories appear, and temp files are cleaned on write failure.
- **Behavior and failure paths:** Sequential writes choose the first suffix pair with no conflict in the existing loop; no lock contention, stale lock, malformed lock, quarantine, or lock containment path exists. Artifact write failures return `artifact-write-failed`; containment failures return `output-containment-failed`; suffix exhaustion stays `artifact-suffix-exhausted`. Symlink destinations are rejected when considered for the selected pair. Concurrent writes are explicitly unsupported.
- **Acceptance criteria:** In live source, tests, skill docs, and the generated bundle, no `.locks` protocol code or lock protocol tests remain; no-lock regression tests that plant `.locks` fixture entries to assert they are ignored are allowed; historical dated plans, specs, and reports keep their historical text; `audit-ui.ts` has no `LockContent`, `acquireLock`, `releaseAll`, `readLockNoFollow`, or lock stale constants; `audit-ui.test.ts` has no lock protocol tests; sequential runs get unique suffixes; planted `.locks` fixtures are not modified or read; skill docs contain the sequential atomic write, selected-destination, and concurrent non-goal text with no lock recovery protocol.
- **Verification:** `pnpm vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`, `pnpm dev build`.
- **Docs updates:** `skills/sdlc/audit-ui/SKILL.md`, `skills/sdlc/audit-ui/references/config.md`, `skills/sdlc/audit-ui/references/checklist.md`, regenerated `skills/sdlc/audit-ui/scripts/audit-ui.mjs`, and prior scanner plan frontmatter status change to `superseded` after this plan is active.
- **Depends on:** None.
- **Rollback or stop:** Revert this slice if any write path still reads or creates lock entries or if concurrent write behavior is accidentally implied as supported.

### Slice 2: Remaining round 5 scanner, redaction, and contract fixes

- **Value:** Closes R5-1, R5-3 through R5-8, R5-10 through R5-17, and R5-19 with bounded runtime and exact regression coverage.
- **Scope:** Add per-block delimiter index and bounded declaration, import, prop, `defineProps`, template tag, and glob tokenization lookups; redact YAML parser errors; fix TSX generic arrows and keyword-adjacent JSX; restrict prop declaration contexts; add regex literal lexing; restrict `as` contexts and side-effect import state; fix unclosed-backtick recovery attributes and multiline quoted attributes; remove dead style `tokens` field; map output directory permissions to `artifact-write-failed`; drop `partial-scan` from blocked reasons; fix type-named value imports; add the remaining config, args, root, explicit-config, scenario, CLI decode, redaction, and frontmatter tests. Update config and checklist docs with fixed YAML error text, syntax additions, and permission mapping. After the revised review-1 spec challenge passes, update scanner spec frontmatter to superseded with scalar `Supersedes`.
- **Behavior and failure paths:** Malformed imports, type and interface declarations, `defineProps<T`, prop objects, and glob braces complete in bounded time; parser token text never leaks; generic arrows and keyword-adjacent JSX preserve later metrics; ternary and nested prop objects do not count; regex literals with quotes do not mask later code; non-assertion `as` tokens do not count; recovery attributes after quoted brace strings keep later attributes; side-effect imports do not suppress later assertions; multiline quoted attributes count; blocked results never include `partial-scan`; write permission failures map to `artifact-write-failed`.
- **Acceptance criteria:** Spec test cases for R5-1, R5-3 through R5-8, R5-10 through R5-17, and R5-19 pass; all malformed timing checks complete under their stated bounds; no lock protocol code, lock recovery docs, or lock protocol tests remain in live source, tests, skill docs, bundle, or active specs, while no-lock regression tests that plant `.locks` fixture entries and assert they are ignored, and spec text that specifies lock removal or no-lock regression assertions, are allowed and immutable historical plans, specs, and reports keep historical text; `pnpm check`, build, catalog checks, `audit-skills` self-audit for `audit-ui`, and all eight temporary-copy fixture dry runs pass; docs and bundle are current.
- **Verification:** `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`, `pnpm dev build`, `pnpm dev validate`, `pnpm dev catalog --write`, `pnpm dev catalog --check`, `pnpm check`, `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui`, `git merge-tree --write-tree HEAD origin/main`, eight temporary-copy fixture dry runs, and `git status --porcelain`.
- **Docs updates:** `skills/sdlc/audit-ui/references/config.md`, `skills/sdlc/audit-ui/references/checklist.md`, `skills/sdlc/audit-ui/scripts/audit-ui.mjs`, scanner spec frontmatter, review-1 spec status, plan/spec/implement reports, and ticket #72 records.
- **Depends on:** Slice 1.
- **Rollback or stop:** Stop and route to planning if a remaining fix needs a product, scope, or behavior decision outside this plan or the prior approved scanner behavior; stop if a fresh spec challenge fails or confidence is below 80.

## Risks and stop points

- Concurrent `--write` is unsupported in v1 and can overwrite snapshots if callers race; mitigated by explicit docs, no lock protocol, and sequential tests.
- Residual R5-18 behavior is accepted: an occupied base audit file plus a report destination symlink at the same suffix advances to `-2` without following the symlink. Skill docs narrow destination symlink rejection to selected destinations; tests do not claim R5-18 is fixed.
- Static lexical heuristics can misclassify unusual syntax; mitigated by pinned supported shapes, regression fixtures, malformed recovery tests, and bounded timing tests.
- Delimiter index memory and time grow linearly with file size; bounded by one linear pass per block and large-input tests.
- Removing locks drops lock containment and stale-recovery paths; old `.locks` directories are ignored and left untouched, and tests assert no new lock entries are created.
- Superseding the prior scanner plan requires restating or preserving its carried-forward scanner rules in the active review-1 spec and setting only its frontmatter status to superseded after this plan is active. Original plan and spec bodies remain immutable.
- The prior `#73` merge reconciliation is already applied on this branch; stop and record a blocker if a fresh merge-tree conflict appears.
- Stop for plan approval if required by the repo gate, spec challenge failure, or release approval. Do not push, open a PR, merge, or close the ticket.

## Open questions

None.
