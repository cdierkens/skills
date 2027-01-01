---
title: Parser-backed scanner glob matcher dependency amendment
status: draft
date: 2027-01-01
Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner.md
---

# Parser-backed scanner glob matcher dependency amendment

## Ticket

GitHub issue #72: https://github.com/cdierkens/skills/issues/72. Worktree branch `feat/72-audit-ui`, path `.worktrees/feat/72-audit-ui`. Source artifact: `None`.

This compact plan supersedes `docs/plans/2027-01-01-audit-ui-parser-scanner.md` only for the bounded glob matcher decision. All parser decisions and Slices 1 through 4 in that plan stay in force and are carried forward unchanged: parse-only TypeScript compiler API analysis, parse-only `@vue/compiler-sfc` with the `@vue/compiler-dom` wrapper and unique synthetic filename, public CLI/config/report/metric/finding/artifact/outcome/blocked-reason contracts, combined evidence-gap semantics, iterative AST and template walkers, Set-based assumption dedupe, template ownership, prop intersection aliases, timing bounds, and existing verification commands. Its body stays unchanged; only its frontmatter status becomes `superseded` after this plan is approved active. Original plan `docs/plans/2026-12-31-audit-ui.md` remains active and immutable for its non-scanner behavior.

Problem: review round 11 finding R11-1 reports the hand-written glob matcher remains superlinear on dense non-adjacent tokens such as alternating `**/a/`, repeated `{a,}**`, deep `**/a`, and repeated `*a`, while docs claimed bounded linear-time matching.

Human decision recorded 2027-01-01 on ticket #72: stop iterating on the hand-written glob matcher and use an established dependency. The human chose `minimatch` 11.0.18 over `picomatch` 4.0.7, authorized a compact plan amendment and ADR partial supersession, then chose the stricter cap route after plan challenge rounds 1 through 3, and after round 4 chose smaller hard caps.

Continuation context: plan challenge round 1 found `*[` constructor stalls and picomatch size error; round 2 found slash/brace guard bypasses; round 3 found a 1026-character brace-heavy bypass and hit the plan challenge cap; human-authorized round 4 found brace-expansion truncation near 4M characters, quadratic long-literal matching, ambiguous brace-region rules, wildcard-led `?(`/`*(` wording, and an off-by-one globstar boundary. On 2027-01-01 the human chose smaller hard caps and authorized fresh plan challenge round 5, recorded on ticket #72 under `## Parser-backed plan glob dependency smaller hard caps authorization (2027-01-01)`.

Intended outcome: replace the hand-written glob tokenizer and matcher with bundled `minimatch` 11.0.18 fed only small, simple, normalized patterns; retire `compileUiGlob`, `matchUiGlobTokens`, and `GlobToken`; keep exported `matchesUiGlob` compiling on demand while `auditUi` constructs one `Minimatch` per configured pattern per scan; lock supported syntax to documented `**/`, `**`, `*`, `?`, and non-nested simple `{a,b}`; treat minimatch extensions as literal text; enforce practical deterministic hard caps on pattern length, path length, brace alternatives, brace-expanded characters, normalized length, and globstar recursion; keep the skill bundle self-contained; and leave ticket #72 ready for implementation and fresh review round 12.

## Scope and non-goals

In scope:

- Add exact devDependency `"minimatch": "11.0.18"` to `package.json` and update `pnpm-lock.yaml` with the root importer entry and existing resolved entries `minimatch@11.0.18`, `@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, and `balanced-match@4.0.4`. Keep runtime `dependencies` and `pnpm-workspace.yaml` unchanged.
- In `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`, remove `GlobToken` and the hand-written `compileUiGlob` and `matchUiGlobTokens` implementations and exports. Add internal constants and helpers: `uiGlobMaxPatternLength = 1024`, `uiGlobMaxPathLength = 4096`, `uiGlobMaxNormalizedPatternLength = 2048`, `uiGlobMaxBraceAlternatives = 64`, `uiGlobMaxBraceExpandedChars = 65536`, `uiGlobMaxGlobstarRecursion = 1000`, `uiGlobOptions`, `normalizeUiGlobPattern(pattern)`, and `createUiGlobMatcher(pattern): UiGlobMatcher`. `matchesUiGlob` compiles on demand; `auditUi` precompiles one matcher per configured pattern per scan; `matchesAny` runs matcher functions.
- Hard caps and fail-closed behavior, with exact values justified by practical repo limits:
  - Pattern length 1024 UTF-16 code units. Existing config examples and long-path test are about 255 characters or less; 1024 preserves unusually long legitimate glob patterns while bounding normalization, brace expansion, and Minimatch constructor input by a small constant. `validateEntryPath` rejects config glob entries with `entry.length > 1024` using the existing `${key} contains an invalid entry` error text, which follows existing config-content-invalid blocked/partial behavior without new error text or blocked reasons. Direct `matchesUiGlob(path, pattern)` returns `false` for pattern length greater than 1024 without throwing.
  - Repo-relative path length 4096 UTF-16 code units. POSIX path limits are typically 4096 bytes and repo files stay well below that; 4096 preserves valid paths longer than 256 characters and existing long config path tests. `matchesUiGlob` returns `false` for `relativePosixPath.length > 4096` without throwing; overlong candidate paths in a scan match no sources, stories, ignores, or primitive paths.
  - Normalized pattern length 2048 UTF-16 code units. Escaping metacharacters can at most double a 1024-character input; normalized output over 2048 returns a never-matching matcher without constructing `Minimatch`.
  - Simple brace alternatives 64 total across the pattern, and normalized pattern length times total brace alternatives at most 65536 characters. This stays far below brace-expansion 5.1.6's internal 4,000,000-character expansion limit and keeps retained expansion memory tiny; exceeding either cap returns a never-matching matcher without constructing `Minimatch`. Valid simple brace groups keep `braceExpandMax: 64` on Minimatch as a second guard.
  - `maxGlobstarRecursion: 1000` remains the verified stack-safe depth. On the pinned `**/a/` repeated shape with `*.ts` tail, matching returns true for 1000 and 1001 non-adjacent globstars and deterministic false from 1002 through 4094 with no throw; tests pin 1000, 1001, and 1002.
- Exact linear brace-region and unsupported-syntax normalization (`normalizeUiGlobPattern`, O(pattern.length)):
  - First pass with an explicit stack computes for each `{` either no matching `}` or a balanced matching `}` pair plus a boolean marking whether any nested braces occur inside that pair. Stray `}` and unmatched `{` have no pair. O(pattern.length), no per-open rescan.
  - Main pass copies ordinary characters, `*`, and `?` as glob syntax, except when one of the five extglob openers `@(`, `+(`, `!(`, `?(`, `*(` appears: escape the leading `@`, `+`, `!`, `?`, or `*` with a backslash so all five extglob-looking prefixes match literally, including wildcard-led `?(` and `*(`. Backslash is itself escaped literal and never escapes following characters.
  - Valid simple brace group: matched pair has no nested braces, splitting its content on commas yields at least two non-empty alternatives (any number at least two, such as `{a,b}` or `{ts,tsx,js,jsx,vue}`), and each alternative contains no `/`, `{`, `}`, `,`, `*`, `?`, `[`, `]`, `\`, control code point (`U+0000` through `U+001F` or `U+007F`), or substring `..`. Any other Unicode character is allowed (so `src/{é,ü}.ts` expands normally). Valid groups stay in normalized text for Minimatch expansion and multiply `braceAlternatives` by alternative count; exceeding 64 marks pattern never-match.
  - Balanced but invalid brace region (range `{1..3}`, single `{a}`, empty `{a,}`, nested `{a,{b,c}}`, unsafe/control/`..` alternative): escape every Minimatch metacharacter `*`, `?`, `[`, `]`, `{`, `}`, `\` in the whole matched region so the entire region matches literally; ordinary characters and commas stay literal. Advance past the matched close.
  - Unmatched `{` (no balanced pair): escape only that `{` as literal and continue scanning normally at the next character, so a later balanced simple group such as the `{b,c}` in `{a{b,c}` can still expand. Stray unmatched `}` is escaped literal.
  - `[` and `]` are always escaped literal, so bracket classes and POSIX classes never reach Minimatch. Backslashes are escaped literal.
  - After normalization, if normalized length exceeds 2048 or `normalizedLength * braceAlternatives` exceeds 65536, return a never-matching matcher.
- For accepted normalized patterns, `createUiGlobMatcher` constructs `new Minimatch(normalizedPattern, uiGlobOptions)` once and returns `matcher.match(relativePosixPath)`. Exact options: `dot: true`, `noext: true`, `nonegate: true`, `nocomment: true`, `preserveMultipleSlashes: true`, `braceExpandMax: 64`, `maxGlobstarRecursion: 1000`. `matchesUiGlob` checks path length <= 4096 and pattern length <= 1024 first, then normalizes and matches. No matcher exception, RangeError, constructor stall, or brace-expansion truncation escapes.
- Update `skills/sdlc/audit-ui/references/config.md` and `references/checklist.md` with exact dependency-backed syntax, literal unsupported extensions, all hard caps, config rejection for patterns over 1024 characters, and deterministic no-match behavior for path, normalized-length, brace, and globstar limits. Keep `SKILL.md` unchanged because it has no glob time-bound wording.
- Update `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` for syntax compatibility, literal brackets/extglobs/ranges/nested/single/empty braces, brace alternative and expanded-character cap boundaries, pattern-length 1024/1025 boundary and config validation error, path-length 4096/4097 boundary, normalized-length 2048 boundary, globstar 1000/1001/1002 boundaries, pathological `*[` and brace patterns within caps, the 1026-character and 1043-character cases returning deterministic false quickly, long-literal pattern matching bounded by the path cap, package/lockfile assertions, removed matcher API assertions, bundle dependency checks, and R11-2 through R11-5 fixes from review round 11.
- Apply ADR partial supersession with `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md` declaring `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)` and changing only ADR 0027's `Status:` line to `Status: superseded in part by [0028](0028-ui-audit-scanner-glob-matcher-dependency.md)`.
- Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`; verify the copied skill runs without `node_modules` and the bundle has no bare minimatch or transitive imports.
- Update the pending review-2 spec to align with this plan and resolve all round 3 findings F1 through F5. After plan and spec checks pass, set this plan active, mark prior parser plan `superseded` by frontmatter only, activate review-2, and implement R11-1 through R11-5 tests-first.

Non-goals:

- Changing parser packages, parse-only parser behavior, Vue template and script rules, parser error classification, metric formulas, finding rules, check ids, report schema, artifact paths, blocked reasons, outcome policy, or human review rules.
- Adding new runtime dependencies, lock protocol behavior, concurrency safety, site source changes, release, merge, push, or PR creation.
- Supporting minimatch bracket classes, extglob expansion, brace ranges, nested braces, empty/single brace expansion, or unbounded brace alternatives; these are literal or over-cap no-match by design.
- Rewriting old dated plan, spec, report, or ADR bodies. The prior dense 40,006-character glob test is superseded by the 1024-character cap boundary in the review-2 spec.

## Behavior and systems model

Parser-backed scan flow remains unchanged except glob matching: config validation, walker containment and symlink checks, file reads, parse-only TypeScript/Vue analysis, metric extraction, findings, artifacts, and reporting keep existing contracts.

For each configured pattern in `sources`, `stories`, `ignore`, and `primitives.paths`, `auditUi` calls `createUiGlobMatcher(pattern)` once per scan and stores the returned `(relativePosixPath) => boolean` function. `matchesAny` runs those precompiled matchers against each candidate relative path, so no `Minimatch` instance is created per file. Exported `matchesUiGlob(relativePosixPath, pattern)` calls `createUiGlobMatcher(pattern)(relativePosixPath)` for direct callers.

Supported syntax is locked to standard Minimatch semantics for `**/`, `**`, `*`, `?`, and valid non-nested simple `{a,b,...}` groups with at least two non-empty printable Unicode alternatives excluding `/ { } , * ? [ ] \` and `..`. `**/` matches zero or more path segments; `**` as a full path portion matches across slashes; `**` inside a segment behaves like `*` and does not cross slashes. `*` matches zero or more non-slash characters; `?` matches one non-slash character; both honor `dot: true` so dotfiles match. `preserveMultipleSlashes: true` keeps repeated slashes literal.

All other Minimatch extensions become literal text: bracket characters `[` `]`, brace ranges, single-alternative braces, empty-alternative braces, nested braces, all five extglob-looking prefixes including `?(` and `*(`, leading `!`, leading `#`, and backslashes. They are escaped in the normalized pattern with backslashes while valid simple brace groups remain for Minimatch expansion. This keeps filenames such as `src/[id].tsx` matched literally and ensures Minimatch never parses bracket classes, ranges, nesting, extglobs, comments, negation, or escapes.

Brace normalization is exactly the linear stack algorithm in Scope: precompute balanced `{`/`}` pairs and nested flags with one explicit stack, then one main pass handling extglob prefixes, valid simple groups with the Unicode alternative rule, whole-region literal escaping for balanced invalid braces, literal escape for unmatched `{` and `}`, literal escapes for `[`/`]`/backslash, and normal copying otherwise. Valid groups multiply the alternative count; greater than 64 or normalized length times alternatives greater than 65536 returns never-match before Minimatch construction.

Hard caps and fail-closed behavior:

- Config glob entries longer than 1024 characters fail existing config validation with `${key} contains an invalid entry` and existing blocked/partial config behavior; direct `matchesUiGlob` returns false for patterns over 1024.
- Direct `matchesUiGlob` returns false for relative paths over 4096 characters; in scans, candidate paths over 4096 match no configured glob.
- Normalized patterns over 2048 characters, total simple brace alternatives over 64, or normalized length times alternatives over 65536 return never-match without constructing Minimatch.
- `maxGlobstarRecursion: 1000` is stack safe; pinned shape matches at 1000 and 1001 non-adjacent globstars and deterministically returns false at 1002 and above with no throw.
- No matcher exception, constructor stall, RangeError, or brace-expansion truncation escapes into `auditUi` or direct callers.

## Approach and tradeoffs

Chosen approach: use `minimatch` 11.0.18 for actual matching and precompile one instance per pattern per scan, with a small O(pattern length) normalizer that locks syntax to documented wildcards and simple braces, literalizes all other Minimatch extensions, and enforces small fixed caps on pattern length, path length, normalized length, brace alternatives, and expanded characters. This resolves R11-1 with a proven nonrecursive segment matcher while making every boundary small enough that Minimatch constructor and matcher work stay practically bounded.

Evaluation summary:

- `picomatch` 4.0.7: 62,434 bytes of JavaScript source files (about 94 KB whole unpacked package including README and metadata), zero dependencies, MIT. Fast on ordinary globs, but probes timed out past 8 seconds on alternating `**/a/` repeated tokens and repeated `*a` patterns, and failed on dense optional groups.
- `minimatch` 11.0.18: about 35 KB minified ESM plus `@isaacs/nonrecursive-glob-match` 1.1.9, `brace-expansion` 5.1.6, and `balanced-match` 4.0.4, BlueOak-1.0.0. Handles alternating `**/a/`, deep `**/a`, and repeated `*a` in milliseconds, ships explicit nonrecursive segment matching and bounded options, and already resolves in `pnpm-lock.yaml`.

Main tradeoffs and risks:

- Hard caps reject or no-match legitimately long inputs: config patterns over 1024 characters fail config validation, paths over 4096 characters never match, normalized patterns over 2048 or brace expansions over 64/65536 return never-match, and globstar depth past 1001 for the pinned shape returns false. Values preserve existing examples and valid long paths above 256 while bounding constructor memory and time by small constants. With 1024-character patterns and 64 alternatives, expanded characters stay at or below 65536, far below brace-expansion's 4,000,000-character truncation threshold, so variants are never silently dropped within accepted caps.
- Adopting Minimatch standard `**` segment behavior changes accidental old cross-slash behavior for `**` inside a segment (`src/**.ts`); docs and tests pin standard behavior. Unsupported extensions stay literal, preserving bracket path names such as `[id].tsx` and literal brace/extglob text.
- Normalizers can introduce bugs; bounded by one linear stack algorithm with exact cases, tests for nested/unmatched braces, extglob prefixes, non-ASCII brace alternatives, and source assertions that Minimatch receives only normalized patterns.
- `maxGlobstarRecursion` 4096 was stack unsafe near 4094; 1000 is verified safe with exact 1000/1001/1002 tests.
- Bundle grows by minimatch and transitives; isolated copied-skill tests prove no runtime resolution.

Rejected alternatives:

- Continue tuning hand-written token matcher: rejected by human decision after review round 11.
- Use picomatch 4.0.7: rejected for dense/deep timeout behavior.
- Aggregate brace-aware guard or work-budget caps: rejected by human decision after plan rounds 3 and 4 showed boundary complexity; smaller hard caps make boundaries explicit and easy to test.
- Add timeouts: rejected because deterministic length/alternative caps fail closed without runtime nondeterminism.
- Preserve removed token API exports: rejected by human direction; keep only exported `matchesUiGlob`.

## Decisions

- Human decision 2027-01-01 (recorded on ticket #72): use an established dependency for R11-1; authorize compact plan amendment and ADR partial supersession for minimatch 11.0.18; continue review-2 spec and implementation without push or PR.
- Human decision 2027-01-01 (recorded on ticket #72 after plan rounds 3 and 4): use the stricter cap route and then smaller hard caps for pattern length (1024), repo-relative path length (4096), brace alternatives (64) and expanded characters (65536), normalized length (2048), exact linear brace normalization, literal unsupported syntax, and stack-safe globstar depth with exact boundary tests; authorize fresh plan challenge round 5.
- Agent decision 2027-01-01: select minimatch 11.0.18 over picomatch 4.0.7 based on dense/deep timing probes, nonrecursive segment matcher safety, existing lockfile presence, and bounded options; details in ADR 0028.
- Agent decision 2027-01-01: exact normalizer rules, option values, cap values (1024 pattern chars, 4096 path chars, 2048 normalized chars, 64 alternatives, 65536 expanded chars, 1000 globstar recursion), config validation rejection for over-1024 glob entries with existing invalid-entry error, and direct-call deterministic false behavior are recorded in this plan for implementation without further design choices.
- Carried-forward parser plan decisions and ADR 0027 decisions remain unchanged except the glob matcher dependency, syntax, caps, and token API removal.
- ADR 0028 declares `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)`; only ADR 0027 `Status:` line changes to point at 0028. No glossary term needed.

## Rejected alternatives

See Approach and tradeoffs: continuing hand-written matcher, picomatch 4.0.7, aggregate/work-budget guards, timeouts, and preserving removed token API.

## Repo facts

- Code baseline for this amendment is code head `cf131e035009d75b46b84ccce5657743d10540eb`; docs-only commits through current HEAD `83df042` leave source and tests unchanged. `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` is 2890 lines; `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` is 4368 lines with 76 passing targeted tests at `cf131e0`.
- Current matcher and validation locations: `GlobToken` at `audit-ui.ts:217-223`, compiled glob mappings 498-501, `matchesUiGlob` 1091-1093, `matchesAny` 1458-1460, `compileUiGlob` 2025-2073, `matchUiGlobTokens` 2075-2145, `parseAuditSource` 2147, `validateEntryPath` 1909-1925, `typeMembersFromTypeNode` 2729-2749 with spread push 2740, `FileAnalysis.props` 190-198. Existing `validateEntryPath` rejects empty/trimmed, NUL, backslash, absolute/drive paths, and empty/dot/dotdot segments with `${key} contains an invalid entry`.
- `package.json` has no direct minimatch/picomatch/glob dependency. `pnpm-lock.yaml` resolves `minimatch@11.0.18` with `@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, and `balanced-match@4.0.4`; `node_modules/.pnpm` has those installed. `pnpm-workspace.yaml` has five Vue 3.5.49 release-age exclusions plus rolldown-plugin-dts and tsdown; no minimatch exclusion.
- Installed minimatch 11.0.18 exports `Minimatch` and `MinimatchOptions`; `new Minimatch(pattern, options).match(path)` reuses compiled patterns. README options define `dot`, `noext`, `nonegate`, `nocomment`, `preserveMultipleSlashes`, `braceExpandMax`, and `maxGlobstarRecursion`; `MAX_PATTERN_LENGTH` is 65536. `brace-expansion` 5.1.6 has internal `EXPANSION_MAX_LENGTH = 4_000_000`, which our 65536 expanded-character cap stays below.
- Probes on 2027-01-01: picomatch timeouts past 8s on dense alternating/star patterns, minimatch under 2ms on R11-1 dense/deep probes. Raw Minimatch construction is quadratic on `*[` (`"*[".repeat(5000)` over 5s) and brace-heavy patterns can allocate hundreds of MB near 4M expanded chars; normalization escapes brackets/invalid braces so Minimatch receives simple patterns, and pattern cap 1024 chars plus 64 alternatives/65536 expanded chars bounds input and memory. `maxGlobstarRecursion: 4096` throws RangeError near 4094; 1000 is stack safe with 1001 true and 1002 false on pinned `**/a/` shape. Escaped Minimatch literals match literal brackets/braces (`a\[b` matches `a[b`, `a\{b` matches `a{b`); `noext: true` leaves `@(a)`, `+(a)`, `!(a)` literal but `?(a)` and `*(a)` remain wildcard-leading, so normalizer escapes all five prefixes.
- Existing tests include `accepts valid long config paths` with a roughly 255-character path that remains under caps; old review-1 dense glob test uses 40,006-character pattern and is superseded by the 1024-character cap boundary in review-2 spec. Skill docs: `references/config.md` glob sentence line 78 (84 lines), `references/checklist.md` line 44 (67 lines), `SKILL.md` 83 lines with no glob time bound. Bundle generated via `src/core/build.ts` `alwaysBundle: [/.*/]` and minify.
- ADRs: ADR 0027 accepted, ADR 0026 accepted. Partial supersession examples ADR 0020/0011, 0022/0019, 0023/0024. Next ADR 0028. Review round 11 report fail/revise confidence 95 R11-1 through R11-5; review-2 spec challenge round 3 partial/revise confidence 62 F1-F5; pending spec `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md`.
- Ticket #72 stage record is at `plan`; branch `feat/72-audit-ui`, worktree `.worktrees/feat/72-audit-ui`. Existing pins: TODO row 27 and `Last updated: 2027-01-01`, right-size 2027-01-01, SDLC/traceability 2026-12-31, eight eval scenarios and ten fixture cases.

## Planning lenses

**Lenses:** `None`. The amendment changes one scanner source file, its tests, skill reference docs, package/lockfile, committed bundle, plan/spec/ADR records, and reports without changing skills site UI, API, or data store.

## Slices

Slices 1 through 4 of `docs/plans/2027-01-01-audit-ui-parser-scanner.md` remain in force unchanged with original value, scope, acceptance criteria, verification, docs updates, dependencies, and rollback guidance. This plan adds one vertical slice, dependent on those completed parser slices.

### Slice 5: Replace hand-written glob matcher with hard-capped normalized bundled minimatch 11.0.18

- **Value:** Untrusted dense, deep, bracket-heavy, brace-heavy, and overlong glob inputs are handled by a bounded dependency with locked documented syntax, literal unsupported extensions, practical hard caps, and no custom token matcher.
- **Scope:** Add exact `"minimatch": "11.0.18"` devDependency and lockfile importer update; remove `GlobToken`, `compileUiGlob`, `matchUiGlobTokens`; add internal caps (pattern 1024, path 4096, normalized 2048, alternatives 64, expanded chars 65536, globstar recursion 1000), options, linear normalizer, `createUiGlobMatcher`, matcher-function `matchesAny`, config entry length rejection using existing error, and updated `matchesUiGlob`/`auditUi`; update tests for all boundaries and syntax/literal cases, package/lockfile, removed API, R11-2 through R11-5; update exact config/checklist docs; regenerate bundle; write ADR 0028 and update only ADR 0027 status line.
- **Behavior and failure paths:** Accepted simple patterns expand/match via Minimatch with precompiled reuse. Bracket chars, extglob prefixes including `?(`/`*(`, brace ranges, nested/single/empty braces, backslashes, leading `!`/`#` are literal or option-disabled as specified. Over-1024 config patterns fail existing config validation with exact invalid-entry error; direct over-1024 patterns return false. Paths over 4096 return false/no-match. Normalized over 2048, brace alternatives over 64, or expanded chars over 65536 return never-match without construction. Globstar recursion matches through 1001 and returns false from 1002 on pinned shape without throw. Pathological `*[` and brace patterns within cap normalize linearly; over-cap 1026/1043 patterns return false/error promptly. R11-2 through R11-5 keep pinned behavior.
- **Acceptance criteria:** Targeted `audit-ui` tests pass 100 percent, including supported syntax equivalence; literal bracket classes and `[id].tsx`; literal all five extglob prefixes with nonliteral false assertions; literal ranges/nested/single/empty/unmatched/stray braces and backslash; Unicode brace alternatives (`src/{é,ü}.ts` expands); exact linear brace-region outputs; pattern length 1024 allowed and 1025 config error plus direct false; path length 4096 allowed and 4097 false; normalized length 2048 boundary; 6 binary brace groups 64 variants allowed and 7 groups over-cap false; normalized-length-times-alternatives 65536 boundary allowed and over false; near-limit 64-variant 1024-char pattern expands all 64 variants without truncation; pathological `*[`.repeat(500) under length cap and long brace patterns normalize quickly; exact globstar 1000/1001 true and 1002 false; 1026/1043-char cases false quickly; long-literal pattern on near-4096 path bounded; package/lockfile assertions; bundle dependency checks; R11-2 through R11-5 regressions. `pnpm install`, `pnpm dev build`, isolated copied-skill import/CLI, `VITEST_MAX_WORKERS=2 pnpm check`, `pnpm dev validate`, catalog checks, `audit-skills` self-audit, ten fixture dry runs, clean worktree all pass.
- **Verification:** `pnpm install`, `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot`, `pnpm dev build`, `pnpm dev validate`, `pnpm dev catalog --write`, `pnpm dev catalog --check`, `VITEST_MAX_WORKERS=2 pnpm check`, `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui`, ten temporary-copy fixture dry runs across eight scenarios, `git status --porcelain`, optional `git merge-tree --write-tree HEAD origin/main`.
- **Docs updates:** `skills/sdlc/audit-ui/references/config.md`, `skills/sdlc/audit-ui/references/checklist.md`, `skills/sdlc/audit-ui/scripts/audit-ui.mjs`, `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md`, ADR 0027 status line only, review-2 spec/reports, plan/report statuses, README/site/TODO only if generated output changes.
- **Depends on:** Slices 1 through 4 of `docs/plans/2027-01-01-audit-ui-parser-scanner.md` carried forward.
- **Rollback or stop:** Remove minimatch devDependency, run `pnpm install`, revert normalized glob matcher, caps, tests, docs, ADR partial supersession, and bundle to restore prior parser-backed scanner. Stop if hard caps break valid existing paths under limits, normalization cannot guarantee linear bounded input, bundle cannot stay self-contained, non-glob contracts change, or fresh check finds plan/ADR conflicts. Do not push, open PR, merge, deploy, or close ticket in this stage.

## Risks and stop points

- Hard caps produce deterministic false or config-invalid outcomes beyond 1024 pattern chars, 4096 path chars, 2048 normalized chars, 64 brace alternatives, 65536 expanded chars, and globstar false from 1002 on pinned shape. Documented and boundary-tested; no throw.
- Literalization changes old accidental syntax for brackets, extglobs, ranges, nested braces, single/empty braces, and standard `**` inside segments; pinned in compatibility tests and docs.
- Normalizer bugs could leak metacharacters to Minimatch or mis-handle unbalanced braces; bounded by explicit stack algorithm, tests for every unsupported syntax, Unicode alternatives, and source assertions.
- Config validation change rejects over-1024 glob entries using existing `${key} contains an invalid entry` text; existing long-path test under 1024 stays valid. Bounded by boundary tests.
- Bundle growth from minimatch transitives; isolated copied-skill checks.
- Old parser plan/ADR bodies remain immutable; only plan frontmatter and ADR 0027 status line change on activation.
- Stop points: fresh plan challenge round 5, plan activation, revised spec fresh checks, implementation verification, fresh review, validation, release. Do not activate, edit code, push, open PR, or merge during planning.

## Open questions

None.
