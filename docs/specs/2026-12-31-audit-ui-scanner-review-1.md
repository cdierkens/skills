---
title: Bounded scanner review round 1 fixes for audit-ui
status: draft
date: 2026-12-31
Supersedes: docs/specs/2026-12-31-audit-ui-scanner.md
---

# Bounded scanner review round 1 fixes for audit-ui

## Source

- Ticket: #72
- Plan: `docs/plans/2026-12-31-audit-ui-scanner.md` (active)
- Prior spec: `docs/specs/2026-12-31-audit-ui-scanner.md` (active until this revision passes, then `superseded`; its body stays unchanged)
- Original spec: `docs/specs/2026-12-31-audit-ui.md` (superseded; all non-scanner sections remain in force)
- Review report: `docs/reports/review-change-ticket-72-audit-ui-round-5.report.json` (`fail` / `revise`, confidence 93, accepted findings R5-1 through R5-19)
- Glossary and ADRs: `docs/adr/0026-ui-health-audit.md`; no new glossary term.

## Change summary

Apply the accepted round 5 findings inside the approved scanner plan and prior spec behavior: linear bounded scanner and glob indexing, ownership-safe stale lock recovery and release, fixed YAML parser error redaction, TSX and Vue lexer accuracy, prop declaration context, regex literals, `as` context exclusions, unclosed-backtick recovery attributes, oversized stale locks, missing contract tests, blocked-result reason precedence, dead `tokens` field removal, permission failure mapping, type-named imports, side-effect import termination, multiline quoted attributes, paired suffix destination inspection, and scanner spec frontmatter. No public CLI, result, report, artifact, metric, or outcome contract changes. No new runtime dependency, site page source change, merge, or release action.

## Code touchpoints

### `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`

- **R5-1 bounded scans.** Bound `parseNamed` in `countPrimitiveImports` at its closing `}`, newline, semicolon, or quote, returning undefined when unclosed. Bound `findNextOpenBrace` at newline or semicolon. Precompute brace and angle pair maps once per block in `parseTsProps` and `parseVueProps` and use them for `findBlockBodyAt`, inline generic bodies, local declarations, and `defineProps` generic lookup instead of rescanning to EOF per match. Bound `defineProps` array scans at `]`, newline, or semicolon. Bound `scanTemplateTags` closing/declaration tag scans at `>` or newline. Replace `tokenizeGlob` `indexOf("}")` per brace with a single reverse pass over the pattern producing nearest closing brace positions; keep non-nested group semantics.
- **R5-2 lock ownership.** Track the exact JSON body string written by `acquireLock` for each acquired lock. Add a transient companion reclaim guard at `${lockPath}.reclaim` in the same `.locks` directory, created with exclusive `wx` no-follow and the same `{pid, createdUtc}` JSON write. When a lock is stale, acquire its reclaim guard first, then re-lstat and re-read the lock under the guard. Remove the lock only if it is still stale and still the same malformed/valid classification; release the guard after. Delete stale guards through the same recheck before removing a guard. Release only locks whose no-follow read returns the exact body this run wrote; ignore NotFound and never remove a changed or foreign file. Treat a lock `AlreadyExists`, a read `NotFound`, a remove `NotFound`, or a changed lock after guard acquisition as a lost race that retries inside the existing 100 ms up to 5 second window instead of returning `artifact-write-failed`. Keep non-`AlreadyExists` create failures, content write failures, non-NotFound read failures, and non-NotFound stale remove failures mapped to `artifact-write-failed`. Reclaim guards are removed on every exit path and never become canonical artifacts.
- **R5-3 YAML error redaction.** In `parseUiAuditConfig`, replace both `invalid config YAML: ${firstLine(yamlError.message)}` and `invalid config YAML: ${errorMessage(error)}` with the fixed text `invalid config YAML: malformed frontmatter`. Never echo YAML parser messages, alias names, anchor names, or token text.
- **R5-4 TSX openers.** In `lexMarkupCode` code mode, allow JSX start when the previous non-space token is a keyword in `return`, `yield`, `await`, `case`, `else`, `do`, `throw`, `in`, `of`, or `default` even when adjacent to `<`. Before treating `<identifier` as a JSX tag, look up its precomputed angle pair; when the token after the matching `>` is `(`, treat the construct as a generic parameter list and do not push JSX or children frames.
- **R5-5 prop declaration context.** In `parseTsProps`, compute enclosing delimiter kinds for candidate indices in one linear pass over the masked block. Count `}: {` type literals only when the matching opening `{` is preceded by `(` or `,` and its enclosing delimiter is a parenthesis. Count `props: {` only when `props` is directly nested in a parenthesis (a function or arrow parameter list), not inside an object, type literal, or type alias. Keep `interface`/`type ...Props` declarations ending in `Props`.
- **R5-6 regex literals.** In `lexMarkupCode` code mode, add a regex-literal state for `/` not followed by `/` or `*` when the previous token does not end an expression (not an identifier, number, `)`, `]`, `}`, or string/template; treat keywords such as `return`, `throw`, `case`, `yield`, `await`, `typeof`, `void`, `delete`, `new`, `in`, `of`, and `instanceof` as expression starts). Consume escaped characters and `[...]` character classes, mask interior characters without entering quote or comment states, stop at unescaped newline, and mask the closing `/`.
- **R5-7 `as` contexts.** In `countTypeAssertions`, count `as` only when the previous significant token can end an expression and the next non-space token starts a type (identifier, `{`, or `[`). Exclude `as` after declaration, control, or operator tokens, and exclude next characters `?`, `(`, `:`, `=`, `,`, `;`, `)`, `}`, and `]`. Keep existing import/export clause, `as const`, and `.as` exclusions and exported initializer counting.
- **R5-8 recovery tag attributes.** In the unclosed-backtick recovery tag scanner, parse brace expression attributes with the same quote, template, comment, and nested-brace aware scan used by normal attribute expressions and mask those expression characters consistently. Parse quoted attributes across newlines there as in the normal path so later attributes after a brace expression with quoted `}` and `>` are kept.
- **R5-9 oversized locks.** Change `readLockNoFollow` to report `ok`, `missing`, `too-large`, or `error` instead of returning undefined for all failures. Treat `too-large` content (above 65536 bytes) as malformed for stale eligibility (60 second window by file mtime), remove it through the ownership-safe stale path when stale, and retry while fresh. Missing maps to lost-race retry; error maps to `artifact-write-failed`.
- **R5-12 blocked reasons.** In `blockedResult`, derive reasons as `[...new Set([...input.humanReview.reasons.filter((reason) => reason !== "partial-scan"), "blocked-scan"])].sort()`. Blocked outcomes never retain `partial-scan` and keep existing config-missing, config-error, and evidence-gap reasons.
- **R5-13 dead field.** Remove `tokens` from the `extractStyleContexts` return type and returned object.
- **R5-14 directory permission mapping.** In `maybeWrite`, keep containment resolution failures for `docs/audits`, `docs/reports`, and `.locks` directories mapped to `output-containment-failed`; map `makeDirectory` failures for `docs/audits` and `docs/reports` to `artifact-write-failed`, matching `.locks` directory creation failures.
- **R5-15 type-named imports.** In `countPrimitiveImports`, when the first word after `import` is `type`, treat it as a type-only modifier only when the next non-space token is `{`, `*`, or an identifier other than `from`. When the next token is `from` or `,`, parse `type` as the default binding name and continue normal default binding parsing.
- **R5-16 side-effect imports.** In `countTypeAssertions`, do not enter import-binding state when `import` is followed by a quote (`'` or `"`), and clear import state at a newline when no brace depth is open. Import-string side effects never suppress later `as` assertions.
- **R5-17 multiline attributes.** Remove newline termination from quoted attribute value loops in both the JSX tag scanner (normal and recovery paths) and `scanTemplateTags`; only end-of-file before the closing quote is malformed.
- **R5-18 suffix destination pair.** In the suffix loop in `maybeWrite`, inspect both audit and report candidate destinations completely before advancing. Any containment failure or symlink destination sets `unsafe` and blocks with `output-containment-failed`; a regular existing file at either path sets `conflict` and advances to the next suffix; never break on audit conflict before checking the report destination.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`

Add and update tests in the existing `audit-ui.test.ts` with the exact cases in Test cases 1 through 19. Import `spawn` from `node:child_process` for the multi-process stale-lock test and use `Effect.callback` to await child close without raw Promises or try/catch.

### `docs/specs/2026-12-31-audit-ui-scanner.md`

After the revision check passes, change only frontmatter: set `status: superseded` and replace the lowercase two-line `supersedes:` list with scalar `Supersedes: docs/specs/2026-12-31-audit-ui.md`. Body stays unchanged.

### Skill docs and generated bundle

- `skills/sdlc/audit-ui/SKILL.md`: replace the lock sentence in `## Artifacts` with: `Writes are serialized with non-canonical \`.locks\` files under \`docs/audits/.locks\` and \`docs/reports/.locks\`; each writer holds both locks through suffix selection and artifact writes, releases only locks whose content matches its own token, and reclaims stale locks older than one hour (or 60 seconds when empty, oversized, or malformed) through an ownership-safe \`.reclaim\` guard so concurrent writers never remove a fresh lock. Live contention retries for up to 5 seconds, and lock symlinks block with \`output-containment-failed\`.`
- `skills/sdlc/audit-ui/references/config.md`: add the fixed YAML parser error text to validation; add the supported syntax sentences for multiline quoted attributes, generic arrow and keyword-adjacent JSX, regex literals, type-named default imports, no-semicolon side-effect imports, `as` context exclusions, and parameter-only prop declarations; add directory `makeDirectory` permission mapping to `artifact-write-failed` after containment resolution; rewrite the lock recovery paragraph with ownership body checks, `.reclaim` guard recheck, lost-race retry, own-lock-only release, oversized lock malformed window, and transient guard cleanup.
- `skills/sdlc/audit-ui/references/checklist.md`: mirror the supported syntax exclusions and lock recovery paragraph, and add directory creation permission failures to the `artifact-write-failed` mapping.
- `skills/sdlc/audit-ui/scripts/audit-ui.mjs`: regenerate with `pnpm dev build`; never hand-edit.

## Data and interface shapes

- Public CLI arguments, `AuditUiResult`, `AuditUiReport`, artifact paths, metrics, finding rules, and outcome/recommendation policy are unchanged.
- Lock file content stays `{pid, createdUtc}` JSON. New transient reclaim guard path is `${lockPath}.reclaim` in the same `.locks` directory with the same content and no-follow rules. Ownership identity is exact byte/text equality of the lock body written by this run. Valid lock staleness stays 1 hour; empty, partial, malformed, and oversized locks are stale after 60 seconds by file mtime.
- YAML parse error first error text is exactly `invalid config YAML: malformed frontmatter` for parser errors and `toJS` failures, feeding config check evidence and `ui/config` summary/evidence without parser token text.
- Blocked `humanReview.reasons` is sorted and excludes `partial-scan`; blocked results include `blocked-scan` plus applicable `config-missing`, `config-error`, and `evidence-gap` reasons.
- Missing or non-directory root subject is `docs/audits/<today>-ui-<slug>.md` from the requested root basename; all 9 checks are `not_run` with evidence `blocked scan: root-missing-or-unreadable`; outcome `blocked`, recommendation `escalate`, uncertainty level `high` with basis `Static scan blocked: root-missing-or-unreadable; static heuristics may miss or misclassify syntax.`
- Output directory `makeDirectory` failures for `docs/audits` and `docs/reports` map to `artifact-write-failed`, the same as `.locks` directory creation failures; containment and symlink redirects still map to `output-containment-failed`.
- Scanner supported shapes add: multiline quoted JSX/Vue attributes; generic arrow parameter lists and keyword-adjacent JSX; regex literals containing quotes or comment-like slashes; type-named default imports and no-semicolon side-effect imports; `as` only as an assertion operator outside declaration, key, member, shorthand, identifier, and call contexts; prop declarations only from `*Props` interface/type declarations, inline destructured parameter type literals preceded by `(` or `,` inside parentheses, and `props: { ... }` directly inside a parameter list.

## Test cases

1. **Bounded malformed scans (R5-1).** Add a test that writes each malformed input to its own temp repo with matching `sources` and asserts `auditUi` completes in under 1000 ms per case:
   - `.ts` with 12000 lines `import { a\n` and imports configured.
   - `.ts` with 10000 lines `interface XProps\n`.
   - `.vue` script with 10000 lines `defineProps<T\n`.
   - `.tsx` primitive with 8000 lines `type PProps =\n` and primitive paths configured.
   - `.vue` with 8000 lines `type PProps =\n` in script.
   - `.tsx` primitive with 8000 lines `const x = cond ? { props: {\n`.
   - `.ts` with 8000 lines `function f({}: {\n` and primitive paths configured.
   - `matchesUiGlob("x", "{".repeat(400000))` returns false in under 1000 ms.
   Fails before implementation because each loop rescans remaining text per match and takes seconds or stalls.

2. **Lock ownership and stale recovery (R5-2).** Add tests:
   - Release only own locks: wrap `fs.rename` so after the audit artifact rename it overwrites the audit lock path with `{"createdUtc":"2000-01-01T00:00:00.000Z","pid":999}`; run `--write` and assert outcome `pass`, report lock removed, and audit lock still contains the foreign body.
   - Lost-race remove retry: wrap `fs.remove` so the first remove of the audit lock returns a `NotFound` `PlatformError`; run with a stale valid audit lock and assert outcome `pass` and base artifacts written rather than `artifact-write-failed`.
   - Multi-process stale recovery: pre-write base audit file `docs/audits/2026-12-31-ui-stale-race.md` with `old-audit` and base report with `old-report`, plant stale valid audit and report locks aged 2 hours, spawn 8 concurrent `node skills/sdlc/audit-ui/scripts/audit-ui.mjs --root <root> --write` children with `spawn`, wait for all with `Effect.callback`, assert every exit status is 0, every stdout JSON decodes with outcome `pass`, there are 8 unique `auditPath` values and 8 unique `reportPath` values, none equals the base path, both sentinel files are unchanged, and both `.locks` directories contain no lock or `.reclaim` files.
   Fails before implementation because unconditional stale removal drops fresh locks, loses suffixes, returns spurious blocked results, and overwrites files.

3. **YAML parser error redaction (R5-3).** Run default config `schemaVersion: 1\nstates: [*sk-live-ALIAS-SECRET]` with `--write` and explicit config containing `states: [*sk-live-BLOCKED-SECRET]` with `--config` and `--write`. Assert config check evidence `invalid config: invalid config YAML: malformed frontmatter`, finding summary `ui/config: Invalid config at <path>: invalid config YAML: malformed frontmatter. Fix <path> and rerun.`, evidence `config=<path>; error=invalid config YAML: malformed frontmatter`, and that neither alias token appears in `JSON.stringify(result)`, audit markdown, or report JSON. Fails before implementation because `firstLine(yamlError.message)` echoes the alias token.

4. **TSX generic arrow and keyword-adjacent JSX (R5-4).** One primitive `.tsx` with sources, primitive paths, and `@app/ui` imports containing `const ident = <T extends unknown>(x: T) => x;`, `interface CProps { open?: boolean }`, `import { Button } from "@app/ui";`, `const cast = raw as Foo;`, and `<button className="bg-[#fff]">Go</button>` asserts `ui.primitive_boolean_props` 1, `ui.primitive_imports` 1, `ui.type_assertions` 1, `ui.raw_controls` 1, `ui.raw_color_literals` 1, and `ui.arbitrary_value_classes` 1. A second repo with `export const App = () => { return<button className="bg-[#fff]">Go</button>; };` asserts `ui.raw_controls` 1, `ui.raw_color_literals` 1, and `ui.arbitrary_value_classes` 1. Fails before implementation because generic arrow masks the rest of the file and `return<` is rejected.

5. **Prop declaration contexts (R5-5).** Primitive `.tsx` with `const x = cond ? { a: 1 } : { className: 'x', showFooter: true };`, `const conf = { props: { className: 'x', headerProps: 1 } };`, `type Config = { props: { className?: string; showFooter?: boolean } };`, `const two = cond ? { className: 'x' } : { headerProps: 1 };`, `export function Widget({ disabled }: { disabled?: boolean }) { return <div />; }`, and `export function Other(props: { showFooter?: boolean; className?: string }) { return <div />; }` asserts `ui.primitive_boolean_props` 2, `ui.primitive_override_props` 1, `ui.primitive_class_escape_hatches` 1, and findings show count 1 each. Fails before implementation because ternaries, nested `props: {`, and type alias objects count as props.

6. **Regex literal lexing (R5-6).** `.tsx` with `const cleaned = s.replace(/'/g, '');`, `const re = /'/;`, `const commentLike = /a\\/\\*still-regex/;`, `const x = y as Foo;`, `const z = a as Bar;`, and `<button className="bg-[#fff]">Go</button>` asserts `ui.type_assertions` 2, `ui.raw_controls` 1, `ui.raw_color_literals` 1, and `ui.arbitrary_value_classes` 1. Fails before implementation because quotes in regex literals enter string states and mask later code.

7. **`as` context exclusions (R5-7).** `.ts` with `interface Foo { as?: string }`, `type T = { as?: string };`, `const o = { as() { return 1; } };`, `const as = 1;`, `const shorthand = { as };`, `const x = as;`, `const y = value as Foo;`, and `const z = other as Bar;` asserts `ui.type_assertions` 2. Fails before implementation because optional, method, declaration, shorthand, and identifier `as` tokens count.

8. **Unclosed-backtick recovery attributes (R5-8).** `.tsx` with unclosed backtick line then `export const App = () => (<button onClick={() => console.log('} >')} className="bg-[#fff]" style={{ color: '#000' }}>Go</button>);` asserts `ui.raw_controls` 1, `ui.raw_color_literals` 2, `ui.arbitrary_value_classes` 1, and `ui.inline_styles` 1. Fails before implementation because the recovery brace scanner drops attributes after the quoted brace string.

9. **Oversized stale locks (R5-9).** Plant 70001-byte lock files at both base audit and report lock paths aged 2 minutes; run `--write` and assert outcome `pass`, base audit and report paths written, both planted locks removed, and no `.reclaim` files remain. Fails before implementation because read returns undefined above 65536 bytes and maps to `artifact-write-failed` before staleness.

10. **Contract coverage (R5-10).** Update and add tests:
    - Large style timing: `.tsx` with 4000 lines `export const C0 = () => <button className="bg-[#fff] text-[13px]">Go</button>;` (increment names) completes in under 2000 ms with `ui.raw_controls` 4000, `ui.raw_color_literals` 4000, and `ui.arbitrary_value_classes` 8000.
    - Live contention timeout and crash window: fresh valid lock aged now with no remover blocks with `artifact-write-failed` in at least 4000 ms and leaves the lock unchanged; aging the same lock 2 hours then rerunning writes base artifacts and removes the lock.
    - Lock write failure: wrap `fs.open` for the audit lock create to return a handle whose `writeAll` fails `PermissionDenied`; assert blocked `artifact-write-failed` and audit lock path removed.
    - Lock read failure: with a fresh valid audit lock, wrap `fs.open` for flag `r` on that lock path to fail `PermissionDenied`; assert blocked `artifact-write-failed` and lock preserved.
    - No-follow options: wrap `fs.open` during `--write` and assert every open for lock, reclaim guard, or lock read paths sets `noFollow: true`, lock creates use flag `wx`, and reads use flag `r`.
    - Directory lock entry: create a directory at the audit lock path; assert blocked `artifact-write-failed` and directory still present.
    - Stale cleanup scope: with stale named audit lock plus unrelated `docs/audits/.locks/keep.txt` and `docs/reports/.locks/keep.txt`, run `--write`; assert named stale lock removed, unrelated files preserved with original content, and no `.reclaim` file remains.
    - Scenario contract: decode `evals/audit-ui/scenarios.json` and assert exact 8 ids, titles, prompts, tags, rubric id arrays (healthy: `runs-script`, `pass-outcome`, `complete-checks`, `report-decodes`, `no-source-edits`; drift: `runs-script`, `metric-counts`, `finding-rules`, `checks-pass`, `human-review-false`, `no-source-edits`; vue: `vue-counts`, `alias-excluded`, `define-props-forms`, `report-decodes`, `no-source-edits`; default config: `missing-config-statuses`, `invalid-config-statuses`, `both-partial`, `zero-dependent-metrics`, `no-source-edits`; paths/imports: `paths-only`, `imports-only`, `partial-outcome`, `no-false-pass`; explicit config: `blocked-outcome`, `config-fail`, `checks-not-run`, `zero-scan-metrics`, `safe-blocked-report`, `no-source-edits`; evidence gap: `symlink-skipped`, `evidence-fail`, `partial-human-review`, `no-unsafe-read`; unsafe output: `blocked-outcome`, `nothing-written`, `completed-metrics-retained`, `no-artifact-paths`, `human-review-required`), exact fixture paths from the original spec, and that each fixture path starts with `evals/audit-ui/fixtures/`, has no `..` segment, resolves inside that directory, exists, and has no symlink in the path segments.
    - CLI decode: decode bundled CLI stdout for pass, partial, and blocked runs with `Schema.fromJsonString(ReportSchema)` or matching `ReportSchema`, assert exit status 0 for pass and partial and 1 for blocked, decode the written audit markdown headings and config line, and decode written report JSON files with `ReportSchema`. Keep existing top-level sorted key assertion.
    - Redaction partial and blocked: extend the secret redaction test to a partial run with missing config and source containing `sk-test-secret-value` and a blocked explicit-config `--write` run whose config contains malformed YAML with a secret-like token; assert the secret is absent from result JSON, audit markdown, and report JSON.
    Fails before implementation because the named lock failure modes, scenario arrays, CLI decodes, and partial/blocked redaction are unpinned or broken.

11. **Config, args, and root assertions (R5-11).** Update tests:
    - Args: assert `parseAuditUiArgs([])` equals `{ config: undefined, help: false, root: undefined, write: false }`, accept `--root=/tmp/repo`, and reject `--root=`, `--config=`, and `--config ""`.
    - Config rejections: pair each invalid raw config with exact expected `CliError.message`: no frontmatter `missing YAML frontmatter block delimited by ---`, malformed YAML `invalid config YAML: malformed frontmatter`, non-object frontmatter `config frontmatter must be a mapping`, wrong version `schemaVersion must be 1`, unknown top-level or primitive key `unknown config key`, wrong array type `sources must be a string array`, empty/whitespace/invalid path entry `sources contains an invalid entry` or `states contains an invalid entry`, unknown guardrail `guardrails contains an invalid entry`, non-object primitives `primitives must be an object`, module `/abs`, `../x`, `./../x`, `bad value`, YAML `"bad\\0x"` NUL, and backslash `primitives.imports contains an invalid entry`.
    - Missing default config: assert all 9 check rows in order with exact statuses and evidence, including `inventory` `files=1; sources=1; primitives=0; stories=0`, config missing remediation, `primitives.paths`/`primitives.imports` missing with `missing config file`, `stories` paths missing, `tokens` `raw colors=0; arbitrary=0; inline=0`, `guardrails` `type assertions=0; try blocks=0`, `evidence` `files read safely`, and humanReview reasons `config-missing`, `partial-scan`.
    - Invalid default config: assert all 9 rows, config fail evidence `invalid config: missing YAML frontmatter block delimited by ---`, one `ui/config` medium finding with exact summary, evidence, and location, primitive-dependent checks `not_run` with `invalid config file` reason, generic checks pass, outcome partial, recommendation revise, humanReview reasons `config-error`, `partial-scan`.
    - Directory config: assert exact first error `config path is not a regular file`, config evidence `invalid config: config path is not a regular file`, exact `ui/config` finding summary and evidence, generic checks pass, and humanReview reasons `config-error`, `partial-scan`.
    - Missing and file-not-directory root: assert blocked `root-missing-or-unreadable`, subject `docs/audits/2026-12-31-ui-does-not-exist.md` for a missing basename and the intended base path for a regular-file root, all 9 checks `not_run` with exact `blocked scan: root-missing-or-unreadable` evidence, recommendation escalate, humanReview reasons `blocked-scan`, uncertainty level high and exact blocked basis, and `decodeReport`.
    - Explicit config write artifacts: for path-error and content-error cases with `--write`, read and decode the written report with `readJsonReport`, assert blocked outcome, matching blockedReason, sorted humanReview reasons, audit frontmatter `status: draft`, audit Config remediation line, and exact config finding for content errors; for `write: false` content error assert subject equals intended base audit path and no artifacts written.
    Fails before implementation for the new cases and exact assertions.

12. **Blocked result reason precedence (R5-12).** With missing default config, run `--write` against (a) a docs directory with a symlinked `docs/audits` to an outside directory and (b) a mocked report rename failure; assert both return blocked with reasons `["blocked-scan", "config-missing"]` and never include `partial-scan`, while preserving config `not_run` checks and uncertainty blocked basis. Fails before implementation because `blockedResult` copies `partial-scan`.

13. **Dead `tokens` field removed (R5-13).** Add a source assertion test reading `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` and asserting no `tokens: number` and no `tokens: 0` string appears; assert the built bundle also lacks any `extractStyleContexts` tokens field through typecheck and build. Fails before implementation because both strings exist.

14. **Directory permission mapping (R5-14).** With `docs` mode `0555` and no `docs/audits`, run `--write` and assert blocked `artifact-write-failed` (not `output-containment-failed`), then restore mode `0755`. Also create `docs/audits` and `docs/reports` with mode `0555` and assert lock directory creation failure maps to `artifact-write-failed`. Fails before implementation for the docs directory case.

15. **Type-named value imports (R5-15).** `.ts` with imports configured containing `import type from "@app/ui";`, `import type, { Button } from "@app/ui";`, `import type { T } from "@app/ui";`, `import type * as NS from "@app/ui";`, and `import type Foo from "@app/ui";` asserts `ui.primitive_imports` 3 and `ui.primitive_import_files` 1. Fails before implementation because all `type`-first imports are skipped, yielding 0.

16. **No-semicolon side-effect import (R5-16).** `.ts` with `import "pkg"\nconst x = raw as Foo;\nimport "pkg2";\nconst y = other as Bar;` asserts `ui.type_assertions` 2. Fails before implementation because the unclosed import state drops the first assertion.

17. **Multiline quoted attributes (R5-17).** Separate TSX and Vue temp repos each with a button whose `className` or `class` attribute value spans `bg-[#fff]` newline `text-[13px]`; each asserts `ui.raw_controls` 1, `ui.raw_color_literals` 1, and `ui.arbitrary_value_classes` 2. Fails before implementation because both tag scanners abort at the newline and report 0.

18. **Occupied audit plus report symlink (R5-18).** Write base audit regular file with content `old-audit`, create a report destination symlink at the same base suffix to an outside file containing `existing`; run `--write` and assert outcome blocked, blockedReason `output-containment-failed`, auditPath and reportPath undefined, outside file content still `existing`, and no `-2` audit or report artifacts exist. Also test report occupied plus audit symlink blocks `output-containment-failed`. Fails before implementation because the suffix loop breaks on audit conflict before checking the report symlink and writes `-2` artifacts.

19. **Spec frontmatter (R5-19).** In the docs/scenario test, assert `docs/specs/2026-12-31-audit-ui-scanner.md` frontmatter is `status: superseded`, contains scalar `Supersedes: docs/specs/2026-12-31-audit-ui.md`, and contains no lowercase `supersedes:` key; assert `docs/specs/2026-12-31-audit-ui-scanner-review-1.md` frontmatter is `status: active` and contains scalar `Supersedes: docs/specs/2026-12-31-audit-ui-scanner.md`. Fails before implementation because the scanner spec uses lowercase list form.

## Verification commands

```bash
pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts
pnpm dev build
pnpm dev validate
pnpm dev catalog --write
pnpm dev catalog --check
pnpm check
node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui
git merge-tree --write-tree HEAD origin/main
```

Run all eight eval fixture dry runs in temporary copies created under the approved temp directory outside the worktree, using `node skills/sdlc/audit-ui/scripts/audit-ui.mjs --root <temp-copy> [--config <temp-copy/...>] --write`, assert expected outcome and artifact decode, and remove the temporary directories so the worktree stays clean. Also run a temporary multi-process stale-lock probe with at least 8 concurrent CLI writers and assert unique audit/report paths and preserved base snapshots.

## Docs and generated updates

- `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, `references/checklist.md` with the exact doc changes in Code touchpoints.
- Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`.
- Update `docs/specs/2026-12-31-audit-ui-scanner.md` frontmatter only to `status: superseded` and scalar `Supersedes: docs/specs/2026-12-31-audit-ui.md` after this revision passes.
- No eval scenario, README, site catalog, ADR, TODO, or site page source changes.

## Rollback and stop points

Revert the review-1 spec, implementation, and report commits if tests fail or the lock guard or scanner bounds conflict with the active plan. Stop and route to `write-plan` if any fix needs a product, scope, or behavior decision outside the approved scanner plan and prior spec, or if checker confidence is below 80 or an audit is missing. Do not merge, push, open a PR, or release.

## Open gaps

None.
