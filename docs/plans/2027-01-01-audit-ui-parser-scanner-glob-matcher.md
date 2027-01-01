---
title: Parser-backed scanner glob matcher dependency amendment
status: draft
date: 2027-01-01
Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner.md
---

# Parser-backed scanner glob matcher dependency amendment

## Ticket

GitHub issue #72: https://github.com/cdierkens/skills/issues/72. Worktree branch `feat/72-audit-ui`, path `.worktrees/feat/72-audit-ui`. Source artifact: `None`.

This compact plan supersedes `docs/plans/2027-01-01-audit-ui-parser-scanner.md` only for the bounded glob matcher decision. All parser decisions and Slices 1 through 4 in that plan stay in force and are carried forward unchanged: parse-only TypeScript compiler API analysis, parse-only `@vue/compiler-sfc` with the `@vue/compiler-dom` wrapper and unique synthetic filename, public CLI/config/report/metric/finding/artifact/outcome/blocked-reason contracts, combined evidence-gap semantics, iterative AST and template walkers, Set-based assumption dedupe, template ownership, prop intersection aliases, timing bounds, and existing verification commands. Its body stays unchanged; only its frontmatter status becomes `superseded` after this plan is approved active. The original plan `docs/plans/2026-12-31-audit-ui.md` remains active and immutable for its non-scanner behavior.

Problem: review round 11 finding R11-1 reports the hand-written glob matcher remains superlinear on dense non-adjacent tokens such as alternating `**/a/`, repeated `{a,}**`, deep `**/a`, and repeated `*a`, while docs claimed bounded linear-time matching.

Human decision recorded 2027-01-01 on ticket #72: stop iterating on the hand-written glob matcher and use an established dependency instead. The human chose `minimatch` 11.0.18 over `picomatch` 4.0.7 and authorized amending the active parser plan and ADR through a compact superseding plan, then revising the pending review-2 spec and proceeding through verification without push or PR.

Continuation context: the first draft of this plan hit the three-round plan challenge cap on 2027-01-01. Round 1 found bracket-heavy `*[` constructor stalls and a picomatch size error; round 2 found slash-splitting and brace-expansion guard bypasses; round 3 found a brace-heavy <=8-open bypass where patterns like `"*[".repeat(8) + "x".repeat(950) + "{a,b}".repeat(12)` stalled Minimatch construction for 3.6 seconds and a two-portion 8-open pattern stalled 1.8 seconds. On 2027-01-01 the human chose the stricter cap route and authorized one extra fresh plan challenge round 4. This revision replaces the aggregate brace-aware guard with a simpler stricter cap aligned to documented glob syntax, recorded on ticket #72 under `## Parser-backed plan glob dependency stricter cap authorization (2027-01-01)`.

Intended outcome: replace the hand-written glob tokenizer and matcher with bundled `minimatch` 11.0.18 fed only simple, bounded, normalized patterns; retire `compileUiGlob`, `matchUiGlobTokens`, and `GlobToken`; keep exported `matchesUiGlob` compiling on demand while `auditUi` constructs one `Minimatch` per configured pattern per scan; lock supported syntax to documented `**/`, `**`, `*`, `?`, and non-nested `{a,b}` alternatives; treat minimatch extensions as literals; bound brace alternatives, pattern length, and globstar recursion deterministically; keep the bundle self-contained; and leave ticket #72 ready for implementation and fresh review round 12.

## Scope and non-goals

In scope:

- Add exact devDependency `"minimatch": "11.0.18"` to `package.json` and update `pnpm-lock.yaml` with the root importer entry and existing resolved entries `minimatch@11.0.18`, `@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, and `balanced-match@4.0.4`. Keep runtime `dependencies` and `pnpm-workspace.yaml` unchanged.
- In `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`, remove `GlobToken` and the hand-written `compileUiGlob` and `matchUiGlobTokens` implementations and exports. Add internal `normalizeUiGlobPattern(pattern)` and `createUiGlobMatcher(pattern): UiGlobMatcher` using `new Minimatch(normalizedPattern, uiGlobOptions)` once per pattern and `matcher.match(path)` per file. `matchesUiGlob` compiles on demand; `auditUi` precompiles one matcher per configured pattern per scan and `matchesAny` runs matcher functions.
- Lock supported glob syntax for config and direct `matchesUiGlob` callers to standard minimatch behavior for `**/`, `**`, `*`, `?`, and valid non-nested simple brace groups `{a,b,...}`. Normalize before Minimatch construction in O(pattern length):
  - Keep `*`, `?`, valid simple brace groups, and ordinary literal characters.
  - A valid simple brace group has one `{`, one `}`, no nested braces, at least two non-empty alternatives separated by commas, no `/`, `{`, `}`, `,`, `*`, `?`, `[`, `]`, `\`, or `..` in any alternative, and only ASCII/non-control literal characters otherwise. It stays as a brace group for Minimatch to expand.
  - Bracket classes (`[`, `]`), brace ranges (`{1..3}`), single-alternative braces (`{a}`), empty-alternative braces (`{a,}`), nested braces (`{a,{b,c}}`), unmatched braces, backslashes, and any other invalid brace region are emitted as escaped literal text, preserving old literal path behavior for filenames such as `src/[id].tsx` and stopping Minimatch bracket/range/nesting parsing. Inside an invalid brace region, wildcard metacharacters are escaped literal too so the whole region matches literally.
  - Extglobs remain literal via `noext: true`. Leading `!` remains literal via `nonegate: true`. Leading `#` remains literal via `nocomment: true`. Dotfiles match via `dot: true`. Multiple slashes remain literal via `preserveMultipleSlashes: true`. Backslash escaping in direct callers becomes literal backslash behavior through normalization; config validation already rejects backslashes.
- Fix exact dependency options and deterministic bounds: `dot: true`, `noext: true`, `nonegate: true`, `nocomment: true`, `preserveMultipleSlashes: true`, `braceExpandMax: 64`, and `maxGlobstarRecursion: 1000`. Cap total brace alternatives across all simple groups in one pattern at 64 (`uiGlobMaxBraceAlternatives`); if the product would exceed 64, return a never-matching matcher without constructing `Minimatch`. Cap original pattern length at 65536 and normalized pattern length at 65536; over-limit patterns return a never-matching matcher without constructing `Minimatch`. Patterns beyond `maxGlobstarRecursion` return deterministic `false`. No matcher exception, RangeError, or constructor stall may escape into `auditUi` or `matchesUiGlob`.
- Update `skills/sdlc/audit-ui/references/config.md` and `references/checklist.md` with exact dependency-backed supported syntax, literal unsupported extensions, and deterministic cap behavior; keep `SKILL.md` unchanged because it has no glob time-bound wording.
- Update `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` for dependency-backed compatibility, literal bracket/extglob/range/nested-brace behavior, simple brace expansion and cap boundary, pathological bracket and brace patterns, dense/deep bounded-time regressions, near-limit stack-safe behavior, lockfile/package assertions, removed matcher API assertions, bundle dependency checks, and R11-2 through R11-5 fixes carried from review round 11.
- Apply ADR partial supersession with `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md` declaring `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)` and changing only ADR 0027's `Status:` line to point at ADR 0028.
- Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`; verify the copied skill runs without `node_modules` and the bundle has no bare minimatch or transitive imports.
- Update the pending review-2 spec to align with this plan and resolve all round 3 findings F1 through F5. After plan and spec checks pass, set this plan active, mark the prior parser plan `superseded` by frontmatter only, activate review-2, and implement R11-1 through R11-5 tests-first.

Non-goals:

- Changing parser packages, parse-only parser behavior, Vue template and script rules, parser error classification, metric formulas, finding rules, check ids, report schema, artifact paths, blocked reasons, outcome policy, or human review rules.
- Adding new runtime dependencies, lock protocol behavior, concurrency safety, site source changes, release, merge, push, or PR creation.
- Supporting minimatch bracket classes, extglob expansion, brace ranges, nested braces, or empty/single-alternative brace expansion; these become literal text by design.
- Rewriting old dated plan, spec, report, or ADR bodies.

## Behavior and systems model

The parser-backed scan flow remains unchanged: config validation, walker containment and symlink checks, file reads, parse-only TypeScript and Vue analysis, metric extraction, findings, artifacts, and reporting keep their existing contracts. Glob matching is the only behavior replaced.

For each configured pattern in `sources`, `stories`, `ignore`, and `primitives.paths`, `auditUi` calls `createUiGlobMatcher(pattern)` once per scan and stores the returned `(relativePosixPath) => boolean` function. `matchesAny` runs those precompiled matchers against each candidate relative path, so no `Minimatch` instance is created per file. Exported `matchesUiGlob(relativePosixPath, pattern)` calls `createUiGlobMatcher(pattern)(relativePosixPath)` for direct callers.

`normalizeUiGlobPattern(pattern)` is a single O(pattern.length) pass before construction:

- Start with `braceAlternatives = 1` and a normalized output buffer.
- Copy ordinary characters unchanged.
- Copy `*` and `?` wildcards unchanged; Minimatch handles standard `**/`, `**` (within a segment behaves as `*`), `*`, and `?` semantics.
- On `{`: find the matching `}` only if there is no nested `{` or `}` inside and the region is well formed; parse comma-separated alternatives and validate at least two non-empty alternatives, each containing no `/`, `{`, `}`, `,`, `*`, `?`, `[`, `]`, `\`, or `..`. For a valid simple group, multiply `braceAlternatives` by the alternative count and append the original group text unchanged if the product is at most `uiGlobMaxBraceAlternatives` (64). If the product exceeds 64, mark the pattern as never-matching and stop. For an invalid or nested brace region, escape every minimatch metacharacter in the whole region (`*`, `?`, `[`, `]`, `{`, `}`, `\`) so it matches literally.
- On `[` or `]` or `\`, emit a backslash-escaped literal so Minimatch does not parse bracket classes or escapes. Treat unmatched `{` the same way by escaping it; if there is no close brace, subsequent characters continue normal scanning.
- If original pattern length exceeds 65536 or normalized output length exceeds 65536, return a never-matching matcher without constructing Minimatch.

For accepted normalized patterns, `createUiGlobMatcher` constructs `new Minimatch(normalizedPattern, uiGlobOptions)` and returns `matcher.match(relativePosixPath)`. Exact options are `dot: true` (dotfiles match), `noext: true` (extglob text literal), `nonegate: true` (leading `!` literal), `nocomment: true` (leading `#` literal), `preserveMultipleSlashes: true` (literal repeated slashes), `braceExpandMax: 64` (bounded simple brace expansion), and `maxGlobstarRecursion: 1000` (verified stack-safe non-adjacent globstar bound). Because normalization removes bracket classes, brace ranges, nested braces, empty/single-alternative braces, and over-limit brace products before Minimatch runs, Minimatch only parses simple bounded patterns; pathological `*[` and brace-heavy patterns normalize in linear time and never reach expensive bracket or huge brace construction.

Adopted syntax and literal behavior are explicit:

- Standard minimatch `**/` matches zero or more path segments; `**` as a full path portion matches across slashes; `**` inside a segment behaves like `*` and does not cross slashes.
- `*` matches zero or more non-slash characters; `?` matches one non-slash character; both honor `dot: true`.
- Simple non-nested `{a,b}` or `{a,b,c}` groups with literal alternatives expand up to 64 total variants; exceeding the cap or invalid brace syntax is literal text.
- Bracket syntax such as `src/[id].tsx` matches the literal bracket characters, preserving Next.js-style dynamic route paths and old behavior. Brace ranges, nested braces, single braces, empty alternatives, extglobs, leading `!`/`#`, and backslash escapes are literal text, not glob extensions.
- Patterns over 65536 original or normalized characters, patterns whose brace alternatives exceed 64, and patterns with more than 1000 non-adjacent globstars return deterministic `false`.

## Approach and tradeoffs

Chosen approach: use `minimatch` 11.0.18 for actual matching with precompiled per-pattern reuse, and put a small deterministic normalizer in front so Minimatch receives only the documented simple glob language. This directly resolves review round 11 R11-1 with a proven nonrecursive segment matcher while avoiding both the hand-written token matcher and every minimatch parser amplification path found in plan challenge rounds 1 through 3.

Evaluation summary:

- `picomatch` 4.0.7: 62,434 bytes of JavaScript source files (about 94 KB whole unpacked package including README and metadata), zero dependencies, MIT. Fast on ordinary globs, but probes timed out past 8 seconds on alternating `**/a/` repeated tokens and repeated `*a` patterns, and failed on dense optional groups.
- `minimatch` 11.0.18: about 35 KB minified ESM plus `@isaacs/nonrecursive-glob-match` 1.1.9, `brace-expansion` 5.1.6, and `balanced-match` 4.0.4, BlueOak-1.0.0. Handles alternating `**/a/`, deep `**/a`, and repeated `*a` in milliseconds, ships explicit nonrecursive segment matching and bounded options, and already resolves in `pnpm-lock.yaml`.

Main tradeoffs and risks:

- Adopting minimatch standard `**` segment behavior changes accidental old behavior where `**` inside a segment crossed slashes (`src/**.ts`); docs and tests pin standard minimatch globstar. Bracket classes and unsupported brace/extglob extensions stay literal, preserving common valid paths such as `[id].tsx`.
- Bytewise literal normalization changes a few old edge behaviors: `src/{a}.ts` becomes a literal path match instead of matching `src/a.ts`; invalid nested braces and ranges become literal text. These are undocumented extensions outside locked syntax and are pinned in compatibility tests.
- Stricter caps create documented deterministic false negatives: patterns with more than 65536 original or normalized characters, more than 64 total simple brace alternatives, or more than 1000 non-adjacent globstars do not match. No throw or constructor stall escapes.
- Minimatch construction now receives no bracket classes, no brace ranges, no nested braces, and at most 64 simple expansions, so constructor time is bounded by simple pattern length rather than bracket/brace parser amplification. Fresh probes of raw Minimatch on `"*[".repeat(5000)` took over 5 seconds and on brace-heavy patterns stalled seconds; the normalizer escapes those characters in one linear pass.
- `maxGlobstarRecursion: 4096` was observed to throw `RangeError` in fresh processes near 4094 non-adjacent globstars; 1000 is verified stack safe with over-limit patterns returning false in under 2 ms.
- The committed bundle grows further by minimatch and transitives; isolated copied-skill tests prove no `node_modules` resolution.

Rejected alternatives:

- Continue tuning the hand-written token matcher: rejected by the human decision after review round 11.
- Use picomatch 4.0.7: rejected for dense/deep timeout behavior.
- Aggregate brace-aware pre-construction guard from prior drafts: rejected by the human decision after plan challenge round 3 showed valid brace-heavy <=8-open and multi-portion patterns still stalled construction; stricter normalization caps surface accepted syntax and removes parser amplification instead.
- Keep removed token API exports: rejected by human direction; only exported `matchesUiGlob` stays.
- Add timeouts or new config validation errors: rejected because deterministic literal handling and caps avoid timeout behavior without changing config validation or blocked reasons.

## Decisions

- Human decision 2027-01-01 (recorded on ticket #72): use an established dependency for R11-1 instead of iterating further on the hand-written glob matcher; authorize a compact plan amendment and ADR partial supersession for `minimatch` 11.0.18, continued review-2 spec fixes, and implementation through verification without push or PR.
- Human decision 2027-01-01 (recorded on ticket #72 after plan challenge round 3): use the stricter cap route, locking supported glob syntax to `**/`, `**`, `*`, `?`, and non-nested `{a,b}`, treating unspecified minimatch extensions as literal text, and capping brace alternatives and expansion before Minimatch; authorize one extra fresh plan challenge round 4 after the three-round plan challenge cap.
- Agent decision 2027-01-01: select `minimatch` 11.0.18 over `picomatch` 4.0.7 based on dense/deep timing probes, nonrecursive segment matcher safety, existing lockfile presence, and bounded options; recorded in `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md`.
- Agent decision 2027-01-01: normalize supported syntax before Minimatch with `braceExpandMax: 64`, `maxGlobstarRecursion: 1000`, 65536 original and normalized pattern caps, and deterministic false for over-limit patterns; retire `compileUiGlob`, `matchUiGlobTokens`, and `GlobToken`; keep exported `matchesUiGlob` compiling on demand; precompile one `Minimatch` per configured pattern per scan.
- Carried-forward decisions from `docs/plans/2027-01-01-audit-ui-parser-scanner.md` and ADR 0027 remain unchanged except for the glob matcher dependency, syntax, bounds, and token API removal.
- ADR 0027 is partially superseded by ADR 0028: ADR 0028 declares `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)` and ADR 0027 changes only its `Status:` line to `Status: superseded in part by [0028](0028-ui-audit-scanner-glob-matcher-dependency.md)`. No glossary term is needed.

## Rejected alternatives

See Approach and tradeoffs: continuing the hand-written matcher, picomatch 4.0.7, aggregate brace-aware guard drafts, preserving removed token API exports, and adding timeouts or new config validation caps.

## Repo facts

- Code baseline for this planning amendment is HEAD `30faad9` with code head `cf131e035009d75b46b84ccce5657743d10540eb`; source and tests are unchanged from `cf131e0`. `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` is 2890 lines and `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` is 4368 lines with 76 passing targeted tests at `cf131e0`.
- Current matcher locations: `GlobToken` at `audit-ui.ts:217-223`, compiled glob mappings at 498-501, `matchesUiGlob` at 1091-1093, `matchesAny` at 1458-1460, `compileUiGlob` at 2025-2073, `matchUiGlobTokens` at 2075-2145, `parseAuditSource` at 2147, `typeMembersFromTypeNode` at 2729-2749 with spread push at 2740, `FileAnalysis.props` at 190-198.
- `package.json` has no direct `minimatch`, `picomatch`, or glob dependency. `pnpm-lock.yaml` already resolves `minimatch@11.0.18` with `@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, and `balanced-match@4.0.4`; `node_modules/.pnpm` has those installed. `pnpm-workspace.yaml` has the five Vue 3.5.49 `minimumReleaseAgeExclude` entries plus rolldown-plugin-dts and tsdown; no minimatch exclusion.
- Installed minimatch 11.0.18 exports `Minimatch` and `MinimatchOptions`; `new Minimatch(pattern, options).match(path)` reuses compiled patterns. README option docs define `dot`, `noext`, `nonegate`, `nocomment`, `preserveMultipleSlashes`, `braceExpandMax`, and `maxGlobstarRecursion`; `MAX_PATTERN_LENGTH` is 65536 in `assert-valid-pattern.js`.
- Read-only probes on 2027-01-01 showed picomatch 4.0.7 timing out past 8 seconds on alternating `**/a/` repeated 50 tokens and repeated `*a` 100 tokens; minimatch 11.0.18 stayed under 2 ms on alternating `**/a/` 400 tokens, repeated `**/a` 2000 segments, and repeated `*a` 3000 tokens. `maxGlobstarRecursion: 4096` threw `RangeError` near 4094 non-adjacent globstars; `maxGlobstarRecursion: 1000` returned boolean under 2 ms for near-limit and over-limit patterns. Raw Minimatch construction on `"*[".repeat(n)` took 1.3 ms at n=10, 9.4 ms at n=100, 368.5 ms at n=1000, 3143 ms at n=3000; `"*[".repeat(3000) + "/]"` and `+ "{a,]}"` stalled about 3.1 seconds; `"*[".repeat(8) + "x".repeat(950) + "{a,b}".repeat(12)` stalled 3.6 seconds across 4089 variants. Escaping bracket/brace metacharacters with backslash in Minimatch patterns matches the literal characters (`a\[b` matches `a[b`, `a\{b` matches `a{b`, `a\\b` matches `a\b`).
- Skill docs: `skills/sdlc/audit-ui/references/config.md` glob sentence at line 78 (84 lines total), `references/checklist.md` glob sentence at line 44 (67 lines total), `SKILL.md` 83 lines with no glob time-bound wording. Bundle `skills/sdlc/audit-ui/scripts/audit-ui.mjs` generated via `src/core/build.ts` `alwaysBundle: [/.*/]` and minify.
- ADRs: `docs/adr/0027-parser-backed-ui-audit-scanner.md` is accepted and `docs/adr/0026-ui-health-audit.md` accepted. Partial supersession examples: ADR 0020/0011, ADR 0022/0019, ADR 0023/0024. Next free ADR number is 0028.
- Review round 11 report `docs/reports/review-change-ticket-72-audit-ui-round-11.report.json` (`fail`/`revise`, confidence 95, R11-1 through R11-5). Review-2 spec challenge round 3 `docs/reports/challenge-artifact-spec-2027-01-01-audit-ui-parser-scanner-review-2-round-3.report.json` (`partial`/`revise`, confidence 62, F1 through F5). Pending spec `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md`.
- Ticket #72 stage record is at `plan`; branch `feat/72-audit-ui`, worktree `.worktrees/feat/72-audit-ui`. Existing pins: TODO row 27 and `Last updated: 2027-01-01`, right-size 2027-01-01 pin, SDLC/traceability 2026-12-31 pins, eight eval scenarios and ten fixture cases.

## Planning lenses

**Lenses:** `None`. The amendment changes one scanner source file, its tests, skill reference docs, package/lockfile, committed bundle, plan/spec/ADR records, and reports without changing skills site UI, API, or data store.

## Slices

Slices 1 through 4 of `docs/plans/2027-01-01-audit-ui-parser-scanner.md` remain in force unchanged and retain their original value, scope, acceptance criteria, verification, docs updates, dependencies, and rollback guidance. This plan adds only the following vertical slice to amend the glob matcher implementation; it depends on the parser-backed scanner from those completed slices.

### Slice 5: Replace the hand-written glob matcher with normalized bundled minimatch 11.0.18

- **Value:** Untrusted dense, deep, bracket-heavy, and brace-heavy patterns are matched by a bounded dependency with locked documented syntax, literal unsupported extensions, deterministic caps, and no custom token matcher surface.
- **Scope:** Add `"minimatch": "11.0.18"` to `package.json` devDependencies and update `pnpm-lock.yaml`; remove `GlobToken`, `compileUiGlob`, and `matchUiGlobTokens` from `audit-ui.ts`; add internal `uiGlobMaxPatternLength = 65536`, `uiGlobMaxBraceAlternatives = 64`, `uiGlobOptions` with pinned options, `normalizeUiGlobPattern`, `createUiGlobMatcher`, and matcher-function `matchesAny`; update `auditUi` compiled pattern maps and `matchesUiGlob`; update tests for syntax compatibility, literal unsupported extensions, brace cap, pathological bracket/brace normalization, dense/deep bounds, near-limit stack safety, package/lockfile updates, removed token API, and R11-2 through R11-5 fixes; update exact config and checklist glob wording; regenerate the committed bundle; write ADR 0028 and update only ADR 0027 status line.
- **Behavior and failure paths:** Simple supported patterns with `**/`, `**`, `*`, `?`, literals, and non-nested simple `{a,b}` groups up to 64 total alternatives match through Minimatch 11.0.18 with pinned options. Bracket characters, brace ranges, nested/single/empty braces, backslashes, extglobs, leading `!`/`#`, and invalid brace regions normalize to literal text. Pathological `*[` and brace-heavy patterns normalize in linear time without entering Minimatch bracket or huge brace parsing. Over-limit original or normalized length, over-64 brace alternatives, and over-1000 non-adjacent globstars return deterministic false with no throw or RangeError. One `Minimatch` is constructed per configured pattern per scan; `matchesUiGlob` compiles on demand. R11-2 parenthesized and Readonly/Partial prop wrappers, R11-3 pinned assertions, R11-4 Test 24 config alignment, and R11-5 spread-free member append keep pinned behavior.
- **Acceptance criteria:** Targeted `audit-ui` tests pass 100 percent, including supported syntax equivalence, literal bracket classes/dynamic route filenames, literal brace ranges/nested/single/empty braces, literal extglobs/negation/comment/backslash, simple brace expansion and 64-variant cap boundary (6 binary groups allowed, 7 never-match), long original/normalized pattern false, pathological `*[` plain/slash/brace variants returning false under bounded time without construction stalls, brace-heavy 1026-character case returning deterministic result under bounded time, dense alternating/deep/star timings, near-limit and over-limit globstar boolean/no-throw behavior, package/lockfile assertions, bundle dependency checks, and R11-2 through R11-5 regressions. `pnpm install` records minimatch 11.0.18 as direct devDependency. `pnpm dev build` bundles minimatch and transitives into `audit-ui.mjs`. Isolated copied-skill execution without `node_modules` imports `matchesUiGlob` and `parseAuditSource` and runs CLI. Full `VITEST_MAX_WORKERS=2 pnpm check`, `pnpm dev validate`, catalog checks, `audit-skills` self-audit for `audit-ui`, and all ten fixture dry runs in temporary copies pass. Worktree stays clean.
- **Verification:** `pnpm install`, `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot`, `pnpm dev build`, `pnpm dev validate`, `pnpm dev catalog --write`, `pnpm dev catalog --check`, `VITEST_MAX_WORKERS=2 pnpm check`, `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui`, ten temporary-copy fixture dry runs across eight scenarios, `git status --porcelain`, and optional `git merge-tree --write-tree HEAD origin/main`.
- **Docs updates:** `skills/sdlc/audit-ui/references/config.md`, `skills/sdlc/audit-ui/references/checklist.md`, `skills/sdlc/audit-ui/scripts/audit-ui.mjs`, `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md`, ADR 0027 `Status:` line only, review-2 spec and reports, plan/report statuses, README/site/TODO only if generated output changes.
- **Depends on:** Slices 1 through 4 of `docs/plans/2027-01-01-audit-ui-parser-scanner.md` carried forward.
- **Rollback or stop:** Remove `"minimatch": "11.0.18"`, run `pnpm install`, and revert the glob matcher, normalization, tests, docs, ADR partial supersession, and bundle to restore the prior parser-backed scanner; stop if normalization changes supported syntax behavior unexpectedly, cannot prevent constructor stalls, cannot bundle self-contained, changes public non-glob contracts, or if a fresh check finds plan or ADR conflicts. Do not push, open PR, merge, deploy, or close the ticket in this stage.

## Risks and stop points

- Normalization restricts minimatch syntax deliberately. Bracket classes, extglob expansion, brace ranges, and nested/empty/single braces are literal; `**` inside a segment follows standard minimatch and does not cross slashes. Bounded by explicit docs wording, compatibility tests, and recorded human stricter-cap decision.
- Stricter caps produce intentional deterministic false negatives beyond 65536 original or normalized characters, 64 total simple brace alternatives, and 1000 non-adjacent globstar recursion. Bounded by deterministic false behavior, boundary tests, and no throws.
- Normalizer bugs could escape a metacharacter or misfire on invalid braces. Bounded by linear tests for every unsupported extension, pathological `*[` and brace patterns, and source assertions that Minimatch is constructed only from normalized patterns.
- Bundle size and build time grow from minimatch transitives; isolated copied-skill tests bound runtime resolution.
- `maxGlobstarRecursion` near 4096 is stack unsound; fixing at 1000 is verified by fresh-process near-limit and over-limit probes. Stop if any throw or nondeterminism appears at 1000.
- Old parser plan and ADR bodies remain immutable; only plan frontmatter and ADR 0027 `Status:` line change after replacement records pass and activate.
- Stop points: fresh plan challenge round 4 (human-authorized), plan activation, revised spec fresh checks, implementation verification, fresh review, validation, and release. Do not activate this plan, edit code, push, open PR, or merge during planning.

## Open questions

None.
