---
title: Parser-backed scanner for audit-ui review round 11 fixes
status: superseded
date: 2027-01-01
Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md
---

# Parser-backed scanner for audit-ui review round 11 fixes

## Source

- Ticket: #72 (`https://github.com/cdierkens/skills/issues/72`)
- Plan: `docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` (status active, approved 2027-01-01; compact superseding plan carrying forward parser Slices 1 through 4 and adding Slice 5 glob matcher amendment)
- Plan checker: `docs/reports/challenge-artifact-plan-2027-01-01-audit-ui-parser-scanner-glob-matcher-round-7.report.json` (`pass` / `proceed`, confidence 90, findings 0, missing audits 0)
- Superseded plan: `docs/plans/2027-01-01-audit-ui-parser-scanner.md` (status `superseded` frontmatter only; body unchanged)
- Superseded spec: `docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md` (status `active` until this revision passes its spec challenge and becomes active, then `superseded` frontmatter only; body unchanged)
- Review report: `docs/reports/review-change-ticket-72-audit-ui-round-11.report.json` (`fail` / `revise`, confidence 95, R11-1 through R11-5)
- Review-fix mode: this revision addresses accepted findings R11-1 through R11-5 and spec challenge round 3 findings F1 through F5 inside the human-authorized amended plan and ADR partial supersession. No new product, scope, or contract decision is required.
- Continuation context: spec challenge rounds 1 and 2 were earlier hand-written matcher history; round 3 returned revise confidence 62 F1-F5; round 4 returned revise confidence 76 F1-F6; round 5 returned fail/escalate confidence 78 at the cap with one medium finding F1 that `references/config.md` line 47 still said no length cap. On 2027-01-01 the human authorized one extra fresh spec challenge round 6 after replacing that line with the 1024-character entry cap wording while preserving valid paths above 256 characters, and pinning new/absent wording in Test 19, recorded on ticket #72 under `## Parser-backed review-2 spec round 5 fix authorization (2027-01-01)`.
- ADRs: `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md` (accepted 2027-01-01; `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)`), `docs/adr/0027-parser-backed-ui-audit-scanner.md` (status `superseded in part by [0028]` only status line changed), `docs/adr/0026-ui-health-audit.md` (accepted 2026-12-31), `docs/adr/0003-script-source-and-committed-bundles.md` (accepted 2026-12-19)
- Glossary: no new term.

## Change summary

Apply the review round 11 fixes to the parser-backed `audit-ui` scanner while keeping public CLI, report, metric, finding, artifact, outcome, and blocked-reason contracts unchanged. R11-1 replaces the hand-written glob matcher with bundled `minimatch` 11.0.18 behind an O(pattern length) normalizer that locks supported syntax to `**/`, `**`, `*`, `?`, and simple non-nested `{a,b,...}` groups, treats brackets, brace ranges, nested/single/empty braces, all five extglob prefixes including `?(`/`*(`, leading `!`/`#`, and backslashes as literal text, enforces hard caps (pattern 1024, path 4096 inside the shared returned matcher, normalized 2048, brace alternatives 64, normalized-times-alternatives 65536, stack-safe `maxGlobstarRecursion: 200` with reachable pinned boundary 200/201 true and 202 false, 205 pattern-cap rejection), retires exported `compileUiGlob`/`matchUiGlobTokens`/`GlobToken`, keeps exported `matchesUiGlob` compiling on demand, and precompiles one `Minimatch` per configured pattern per scan. R11-2 iteratively unwraps parenthesized and single-type-argument `Readonly`/`Partial` prop type wrappers; R11-3 completes pinned test assertions; R11-4 corrects Test 24 config and test alignment; R11-5 replaces spread member push with a loop plus 125000-member alias regression. No code, tests, bundle, or docs are edited in this spec stage.

## Code touchpoints

Line numbers verified at code head `cf131e035009d75b46b84ccce5657743d10540eb`; source and tests are unchanged across docs-only commits after it. `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` is 2890 lines, `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` is 4368 lines, and targeted `audit-ui` tests are 76 passing.

### `package.json` and `pnpm-lock.yaml` (R11-1)

- Add exact devDependency `"minimatch": "11.0.18"` to `package.json`. Keep runtime `dependencies` unchanged (no minimatch, picomatch, or glob dependency). Keep `package.json` property formatting/order otherwise unchanged.
- Run `pnpm install` to update the root importer in `pnpm-lock.yaml`: under `importers:` `.` `devDependencies:` add:
  `minimatch:` / `specifier: 11.0.18` / `version: 11.0.18`.
- Keep existing resolved entries `minimatch@11.0.18`, `@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, and `balanced-match@4.0.4` in lockfile packages/snapshots; add no nested duplicate versions or new packages.
- Do not change `pnpm-workspace.yaml`; keep existing Vue 3.5.49 `minimumReleaseAgeExclude` entries and add no minimatch or @isaacs exclusion.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`

Keep public exports: `auditUiCheckIds`, `auditUiFindingRuleIds`, `auditUiUsage`, `AuditUiArgs`, `AuditUiCheck`, `AuditUiFinding`, `AuditUiOptions`, `AuditUiReport`, `AuditUiResult`, `UiAuditConfig`, `auditUi`, `entrypointMatches`, `matchesUiGlob`, `parseAuditUiArgs`, `parseUiAuditConfig`, `parseAuditSource`, `AuditUiParserError`. `CheckStatus` stays internal and unexported. Remove exported `compileUiGlob`, exported `matchUiGlobTokens`, `GlobToken` type at lines 217-223, and hand-written tokenizer/matcher functions at lines 2025-2145. Keep config parsing, walker/containment/read/artifact logic, report rendering, finding ordering, metric formulas, checks, and CLI entrypoint unchanged.

Add import `import { Minimatch, type MinimatchOptions } from "minimatch";` in natural sorted import order among third-party imports (after `effect` and before `node:crypto`, matching eslint perfectionist natural ordering) and internal constants/type exactly:

```ts
const uiGlobMaxPatternLength = 1024;
const uiGlobMaxPathLength = 4096;
const uiGlobMaxNormalizedPatternLength = 2048;
const uiGlobMaxBraceAlternatives = 64;
const uiGlobMaxBraceExpandedChars = 65536;
const uiGlobMaxGlobstarRecursion = 200;

type UiGlobMatcher = (relativePosixPath: string) => boolean;

const uiGlobOptions: MinimatchOptions = {
  braceExpandMax: uiGlobMaxBraceAlternatives,
  dot: true,
  maxGlobstarRecursion: uiGlobMaxGlobstarRecursion,
  nocomment: true,
  noext: true,
  nonegate: true,
  preserveMultipleSlashes: true,
};
```

Add internal `normalizeUiGlobPattern(pattern: string): string | undefined` with the exact linear two-pass rules:

1. First pass with an explicit stack over pattern code units computes balanced brace pairs and nested flags: on `{` push `{ index, nested: false }` and, when a parent frame exists, set the parent frame's `nested = true`; on `}` pop the top frame if present, record `braceMatches.set(frame.index, index)`, and when `frame.nested` record `nestedBraceOpens.add(frame.index)`. Stray `}` and unmatched `{` get no pair. Never rescan from an open brace; O(pattern.length). Treat backslash as an ordinary literal character in both passes; it does not escape following characters.
2. Main pass with output buffer, `braceAlternatives = 1`, index `i`:
   - At any of `@`, `+`, `!`, `?`, `*` when immediately followed by `(`, emit a backslash plus that character and advance one (so all five extglob-looking prefixes `@(`, `+(`, `!(`, `?(`, `*(` become literal text); otherwise copy `*` and `?` as wildcards and other characters below as specified.
   - On `{` with a recorded balanced close: if the open is in `nestedBraceOpens`, escape the whole region `pattern.slice(i, close + 1)` as literal and jump past close. Otherwise split content `pattern.slice(i + 1, close)` on `,`; it is a valid simple group only when it yields at least two non-empty alternatives, every alternative contains none of `/`, `{`, `}`, `,`, `*`, `?`, `[`, `]`, `\`, any control code unit (`charCodeAt` 0 through 31 or 127), or substring `..`. Any other Unicode character is allowed (including `é`, `ü`, and other non-C0/DEL Unicode). For valid simple groups, multiply `braceAlternatives` by the alternative count; if the product exceeds `uiGlobMaxBraceAlternatives`, return `undefined` (never-match); otherwise copy the original group text unchanged into normalized output for Minimatch expansion and jump past close. For balanced but invalid groups (range, single alternative, empty alternative, forbidden character, control code, or `..`), escape every Minimatch metacharacter `*`, `?`, `[`, `]`, `{`, `}`, `\` in the whole region as literal and jump past close.
   - On unmatched `{` (no balanced pair), emit `\{` literal and advance one; subsequent characters scan normally, so a later balanced simple group can still expand. On any `}` without a matching open handled above (stray close), emit `\}` literal.
   - Escape `[` as `\[`, `]` as `\]`, and `\` as `\\`.
   - Copy all other characters unchanged.
   - Helper escaping a literal region/character prefixes every one of `*`, `?`, `[`, `]`, `{`, `}`, `\` with one backslash; other characters copy unchanged.
3. After the main pass, return `undefined` if normalized output length exceeds `uiGlobMaxNormalizedPatternLength` (2048) or `normalized.length * braceAlternatives > uiGlobMaxBraceExpandedChars` (65536); otherwise return normalized output.

Add internal `createUiGlobMatcher(pattern: string): UiGlobMatcher`:

```ts
function createUiGlobMatcher(pattern: string): UiGlobMatcher {
  if (pattern.length > uiGlobMaxPatternLength) return () => false;
  const normalized = normalizeUiGlobPattern(pattern);
  if (normalized === undefined) return () => false;
  const matcher = new Minimatch(normalized, uiGlobOptions);
  return (relativePosixPath) => {
    if (relativePosixPath.length > uiGlobMaxPathLength) return false;
    return matcher.match(relativePosixPath);
  };
}
```

Update exported `matchesUiGlob(relativePosixPath: string, pattern: string): boolean` at lines 1091-1093 to `return createUiGlobMatcher(pattern)(relativePosixPath);`; it must not duplicate the path length guard. Update `auditUi` lines 498-501 to `config.sources.map(createUiGlobMatcher)`, `config.stories.map(createUiGlobMatcher)`, `config.ignore.map(createUiGlobMatcher)`, and `config.primitives.paths.map(createUiGlobMatcher)` keeping variable names `compiledSources`, `compiledStories`, `compiledIgnore`, `compiledPrimitivePaths`. Change `matchesAny` line 1458 to `(relativePath: string, matchers: readonly UiGlobMatcher[]): boolean => matchers.some((matcher) => matcher(relativePath))` (use a normal function declaration as existing). No call site compiles Minimatch per file.

Update `validateEntryPath` at lines 1909-1925 to reject `entry.length > uiGlobMaxPatternLength` with the existing `${key} contains an invalid entry` return, alongside existing trimmed/NUL/backslash/absolute/drive/empty/dot/dotdot checks. This applies to config glob entries and preserves the existing config-invalid error text and blocked/partial behavior.

#### R11-2: Unwrap parenthesized and Readonly/Partial prop type wrappers

In `typeMembersFromTypeNode` (lines 2729-2749), keep iterative TypeNode stack and add before TypeLiteral/Intersection checks: `ParenthesizedTypeNode` pushes `current.type`; `TypeReferenceNode` whose `typeName` is identifier `Readonly` or `Partial` with exactly one type argument pushes that argument. Apply iteratively for nested wrappers. Keep member order, lines, boolean detection, intersection branch order unchanged.

#### R11-5: Append prop members without argument spread

Replace `members.push(...typeLiteralMembers(current, sourceFile, baseLine))` in `typeMembersFromTypeNode` with `for (const member of typeLiteralMembers(current, sourceFile, baseLine)) members.push(member);`. No other prop path changes.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`

Remove imports `compileUiGlob` and `matchUiGlobTokens`; keep `matchesUiGlob`. Update Tests 1, 3 Deep, 8, 9, 12, 13, 15, 16, 18, 19, 24 and add Tests 26, 27, 28, 29 exactly as pinned below. Keep helpers and existing timing bounds for kept tests. Replace Test 19 workspace whole-file substring loop with section extraction for `minimumReleaseAgeExclude:` plus new package/lockfile assertions. Keep the existing test `precompiles globs and matches equivalently` at line 3435 and update it as Test 15 equivalence and source-contract assertions. Delete the separate old test `scales dense and deep precompiled glob patterns in bounded time` at lines 3842-3881, including its 40,006-character pattern, `compileUiGlob`/`matchUiGlobTokens` calls, and old dense/deep timing assertions; Test 29 covers new hard caps, pathological patterns, dense/deep scaling, and boundaries.

### `skills/sdlc/audit-ui/references/config.md` and `references/checklist.md`

Replace the path and glob entry paragraph in `references/config.md` line 47 (the sentence starting `Path and glob entries`) old text:

`Path and glob entries (\`sources\`, \`stories\`, \`ignore\`, \`primitives.paths\`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (\`.\` or \`..\`), backslashes, and empty segments; there is no length cap, so a valid path longer than 256 characters is accepted.`

with exact new text:

`Path and glob entries (\`sources\`, \`stories\`, \`ignore\`, \`primitives.paths\`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (\`.\` or \`..\`), backslashes, empty segments, and entries longer than 1024 characters, so valid paths and glob patterns longer than 256 characters are accepted up to that 1024-character limit.`

Replace last glob sentence in `references/config.md` line 78 with exact text:

`Glob patterns support \`**/\`, \`**\`, \`*\`, \`?\`, and non-nested simple \`{a,b}\` alternatives through bundled \`minimatch\` 11.0.18 with \`dot: true\`, \`noext: true\`, \`nonegate: true\`, \`nocomment: true\`, \`preserveMultipleSlashes: true\`, \`braceExpandMax: 64\`, and \`maxGlobstarRecursion: 200\`; bracket characters, brace ranges, nested/single/empty braces, all five extglob prefixes including \`?(\` and \`*(\`, backslashes, leading \`!\`, and leading \`#\` match literally; patterns are capped at 1024 characters (longer config glob entries are invalid entries and direct calls return false), paths at 4096 characters, normalized patterns at 2048 characters, simple brace alternatives at 64, and normalized length times alternatives at 65536, with over-cap patterns returning no match; on the pinned \`**/a/\` repeated shape, 200 and 201 non-adjacent globstars match while 202 through 204 return no match and 205 exceeds the pattern cap; configured patterns construct one \`Minimatch\` per configured pattern per scan and reuse it across files, while \`matchesUiGlob\` compiles on demand.`

Replace glob sentence in `references/checklist.md` line 44 with exact text:

`Glob matching supports \`**/\`, \`**\`, \`*\`, \`?\`, and non-nested simple \`{a,b}\` alternatives through bundled \`minimatch\` 11.0.18 with literal brackets, brace ranges, nested/single/empty braces, all five extglob prefixes including \`?(\` and \`*(\`, backslashes, leading \`!\`, and leading \`#\`, dotfile matching, preserved multiple slashes, \`braceExpandMax: 64\`, and \`maxGlobstarRecursion: 200\`; pattern length 1024, path length 4096, normalized length 2048, brace alternatives 64, and normalized-times-alternatives 65536 are hard caps with deterministic config-invalid or no-match behavior, the pinned \`**/a/\` shape matches 200 and 201 non-adjacent globstars while 202 through 204 return no match and 205 exceeds the pattern cap, one \`Minimatch\` per configured pattern per scan, and on-demand \`matchesUiGlob\` compilation.`

Do not change `skills/sdlc/audit-ui/SKILL.md`.

### `skills/sdlc/audit-ui/scripts/audit-ui.mjs`

Regenerate with `pnpm dev build` after source changes. Never hand-edit.

## Data and interface shapes

Public CLI args/options/result/report/config shapes, check ids/statuses, metric keys/formulas, finding rules/severities, blocked reasons/precedence, report key order, and artifact behavior unchanged. Exported `matchesUiGlob(relativePosixPath: string, pattern: string): boolean` unchanged signature; exported `compileUiGlob`, exported `matchUiGlobTokens`, and `GlobToken` removed. Internal `UiGlobMatcher`, `normalizeUiGlobPattern`, `createUiGlobMatcher`, constants, and `uiGlobOptions` are not exported. Config validation rejects over-1024 glob entries with existing `${key} contains an invalid entry` error text. Package shape change is exact devDependency `minimatch` 11.0.18 plus lockfile root importer and existing transitive entries; runtime `dependencies` and `pnpm-workspace.yaml` unchanged. Bundle keeps generated banner and exports except removed token exports.

## Test cases

Tests 2, 4, 5, 6, 7, 10, 11, 14, 17, 20, 21, 22, 23, and 25 remain exactly as pinned in `docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md` and must keep passing. Updated and new tests below replace prior draft pins.

1. **Test 1 parser adapter TS/JS/TSX/JSX and diagnostics (updated).** Keep existing `.ts` `export const x = 1;\n` and `.tsx`/`.js`/`.jsx` button assertions. Add `.ts` button fixture `export const App = () => <button className="bg-[#fff]">Go</button>;\n` parsed with `parseAuditSource(..., ".ts", "src/App.ts")`: assert `parseErrors.count === 4`, `parseErrors.firstLine === 1`, `rawControls.count === 0`, `style.arbitrary === 0`, `style.colors === 0`, `style.inline === 0`. For `.js`, `.jsx`, `.tsx` button fixtures assert `parseErrors.count === 0`, `rawControls.count === 1`, `style.arbitrary === 1`, `style.colors === 1`. Keep malformed `const x = ;\n` `.tsx` `parseErrors.count === 1`, `firstLine === 1`.
3. **Test 3 Deep parser exception (updated).** In existing `handles parser exception deep nesting as partial zero metrics`, keep all assertions and add `expect(result.metrics["ui.raw_controls"]).toBe(0);` alongside `ui.try_catch_blocks === 0` and `ui.type_assertions === 1`.
8. **Test 8 Vue script lang mapping and JSX (updated).** For each `lang` in `js`, `jsx`, `ts`, `tsx`, parse exact fixture:
   `<script lang="${lang}">\nimport { Button } from "@app/ui";\nconst cast = value as Foo;\ntry { work(); } catch { recover(); }\ndefineProps({ disabled: { type: Boolean } });\n${lang === "jsx" || lang === "tsx" ? 'const jsx = <button className="bg-[#fff]" style={{ color: "#000" }}>Go</button>;\n' : ""}</script>\n<template><div /></template>\n`
   Assert for every lang `parseErrors.count === 0`, `imports` equals `[{ bindings: 1, specifier: "@app/ui" }]`, `typeAssertions.count === 1`, `tryBlocks.count === 1`, `props.props` equals `[{ boolean: true, name: "disabled" }]`, `rawControls.count === 0`, `style.arbitrary === 0`, `style.colors === 0`, `style.inline === 0`. Keep `ScriptJsx.vue` auditUi metrics zeros and unsupported `lang="coffee"` exact one-finding assertion count 1 line 1 with no parse finding.
9. **Test 9 Vue parse cache duplicate content and repeated scans (updated).** Keep first scan assertions. For second scan assert `secondGaps` exact objects equal first: each path `src/A.vue`, `src/B.vue`, summary `ui/evidence-gap: Unsupported block at <rel>; evidence is incomplete. Remove or convert the block and rerun.`, evidence `path=<rel>; kind=unsupported; count=2; line=1`, location `<rel>`, severity `medium`, ids `F1`,`F2` path order. Keep synthetic filename absence and src-bearing second fixture exact findings/assumptions.
12. **Test 12 combined evidence check string with symlink/unreadable (updated).** Keep exact fixture set and evidence string `skipped symlinks=1; unreadable=1; parse errors=1; unsupported blocks=1`. Filter `ui/evidence-gap:` findings and assert exactly 4 findings equal: F1 location `src/App.vue`, summary `ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.`, evidence `path=src/App.vue; kind=unsupported; count=1; line=1`; F2 location `src/Bad.tsx`, summary `ui/evidence-gap: Unparseable source at src/Bad.tsx; evidence is incomplete. Fix the syntax and rerun.`, evidence `path=src/Bad.tsx; kind=parse; count=1; line=1`; F3 location `src/Link.tsx`, summary `ui/evidence-gap: Skipped symlink at src/Link.tsx; evidence is incomplete. Remove the symlink or make the file readable and rerun.`, evidence `path=src/Link.tsx; kind=symlink; count=1`; F4 location `src/Unreadable.tsx`, summary `ui/evidence-gap: Skipped unreadable at src/Unreadable.tsx; evidence is incomplete. Remove the symlink or make the file readable and rerun.`, evidence `path=src/Unreadable.tsx; kind=unreadable; count=1`; all severity `medium`.
13. **Test 13 R9-6 mixed color regression guard including Vue (updated).** Add `expect(mixed.style.inline).toBe(1);` for mixed TSX style case. Keep scaled TSX colors2 inline1 under 1000 ms and both Vue mixed/scaled colors1/2 inline1 under 1000 ms.
15. **Test 15 glob equivalence and source contract (updated).** Assert `typeof matchesUiGlob === "function"`; equivalence using `matchesUiGlob` only: `**/*.tsx` matches `src/App.tsx` and `App.tsx` and not `src/App.vue`; `src/**` matches `src/a/b.ts` and `src/a.ts`; `src/*.ts` matches `src/a.ts` and not `src/a/b.ts`; `src/?.ts` matches `src/a.ts` and not `src/ab.ts`; `src/{a,b}.ts` matches `src/a.ts` and `src/b.ts` and not `src/c.ts`; `**/**/c.ts` matches `a/b/c.ts`. Read source `audit-ui.ts` and assert `auditUi` contains `config.sources.map(createUiGlobMatcher)`, `config.stories.map(createUiGlobMatcher)`, `config.ignore.map(createUiGlobMatcher)`, `config.primitives.paths.map(createUiGlobMatcher)`; source contains `new Minimatch(normalized, uiGlobOptions)`, `maxGlobstarRecursion: uiGlobMaxGlobstarRecursion`, `if (relativePosixPath.length > uiGlobMaxPathLength) return false;`, and `if (normalized.length > uiGlobMaxNormalizedPatternLength) return undefined;`; source does not contain `compileUiGlob`, `matchUiGlobTokens`, or `GlobToken`; `matchesAny` body contains `matchers.some((matcher) => matcher(relativePath))` and not `matchesUiGlob`; `matchesUiGlob` body contains `createUiGlobMatcher(pattern)(relativePosixPath)` and not `uiGlobMaxPathLength`.
16. **Test 16 isolated self-contained bundle execution (updated).** Copy `skills/sdlc/audit-ui` to temp without `node_modules`; keep banner, no bare `typescript`/`@vue/compiler-sfc`/`@vue/compiler-dom` imports, `parseAuditSource` TSX/Vue/malformed assertions, and copied CLI fixture runs. Add bundle text assertions no `from"minimatch"`, `from"@isaacs/nonrecursive-glob-match"`, `from"brace-expansion"`, `from"balanced-match"`. Dynamic import asserts `imported.matchesUiGlob("src/App.tsx", "**/*.{ts,tsx}") === true`, `imported.matchesUiGlob("src/App.vue", "**/*.{ts,tsx}") === false`, and `"compileUiGlob" in imported === false`, `"matchUiGlobTokens" in imported === false`. Keep copied CLI exit 0 decoded report metrics.
18. **Test 18 removed scanner/custom matcher assertion (updated).** Keep all 25 removed lexical scanner declaration assertions from review-1 Test 18 (`lexMarkupCode` through `makeLineLookup`) absent. Also assert source does not contain `compileUiGlob`, `matchUiGlobTokens`, `GlobToken`, `globstarSlash`, or `token.kind ===`; assert source contains `from "minimatch"`, `const uiGlobMaxPatternLength = 1024;`, `const uiGlobMaxPathLength = 4096;`, `const uiGlobMaxNormalizedPatternLength = 2048;`, `const uiGlobMaxBraceAlternatives = 64;`, `const uiGlobMaxBraceExpandedChars = 65536;`, `const uiGlobMaxGlobstarRecursion = 200;`, and `function createUiGlobMatcher`; assert `typeof matchesUiGlob === "function"` and `typeof parseAuditSource === "function"`.
19. **Test 19 docs, package, lockfile, and status pins (updated).** Keep docs/scenario/TODO/rightSize/traceability/catalog/skill-line/scenario assertions and existing pins. Status assertions: `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` status `active` with `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md`; review-1 status `superseded` with Supersedes parser spec; original parser spec and prior parser plan `superseded`; glob-matcher plan `active` with `Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner.md`; simplification plan superseded; review-4 superseded; review-5 abandoned. ADR assertions: ADR0028 exists and frontmatter/body contains `Status: accepted` and `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)`; ADR0027 contains `Status: superseded in part by [0028](0028-ui-audit-scanner-glob-matcher-dependency.md)`. Assert exact new config/checklist glob sentences above and the exact new `config.md:47` paragraph `Path and glob entries (\`sources\`, \`stories\`, \`ignore\`, \`primitives.paths\`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (\`.\` or \`..\`), backslashes, empty segments, and entries longer than 1024 characters, so valid paths and glob patterns longer than 256 characters are accepted up to that 1024-character limit.`; assert config.md does not contain `there is no length cap` or `longer than 256 characters is accepted`, and neither config.md nor checklist.md contains `bounded linear-time matching`, `bit-parallel`, or `reuse their tokens`. Parse package.json (or scoped text) assert `devDependencies.minimatch === "11.0.18"` and no minimatch/picomatch under `dependencies`. Lockfile assertion must be scoped: slice text from `importers:` through `\npackages:` and assert root importer contains exact lines `      minimatch:\n        specifier: 11.0.18\n        version: 11.0.18\n`; assert top-level package entries exist with exact lines `\n  minimatch@11.0.18:\n`, `\n  '@isaacs/nonrecursive-glob-match@1.1.9':\n`, `\n  brace-expansion@5.1.6:\n`, `\n  balanced-match@4.0.4:\n`. Workspace section extraction asserts Vue entries under `minimumReleaseAgeExclude:` and assert it does not contain `minimatch` or `@isaacs`. Keep TODO row 27 and `Last updated: 2027-01-01`, right-size 2027-01-01, SDLC/traceability 2026-12-31, README/site catalog, skill <=500, eight scenarios/ten fixture cases.
24. **Test 24 Vue template ownership for duplicate and unsupported-then-accepted templates (updated).** Use config `sources: ['src/**/*.vue']`, `primitives.paths: ['src/primitives/**/*.vue']`; fixtures under `src/components/`. Keep exact fixtures `Duplicate.vue`, `PugFirst.vue`, `AcceptedThenPug.vue`; each case `ui.raw_controls === 1`, `ui.raw_color_literals === 1`, `ui.arbitrary_value_classes === 1`; exact single evidence-gap finding object per case with pinned evidence/summary/location/id/severity; `PugFirst` and `AcceptedThenPug` evidence fail string `skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=1`. Implementation test lines 4277-4308 match this config and assertions.
26. **Test 26 mini-match syntax compatibility, literal extensions, and brace normalization (R11-1).** Using `matchesUiGlob`:
    - Standard globstar/wildcards: `**/*.tsx` matches `src/App.tsx` true and not `src/App.vue`; `src/**` matches `src/a/b.ts`; `src/*.ts` matches `src/.hidden.ts` true and not `src/a/b.ts`; `src/?.ts` matches `src/a.ts` and not `src/ab.ts`; `**/a/**/b.ts` matches `a/b.ts` and `x/a/y/b.ts` and not `x/a/y/c.ts`; `src/**.ts` matches `src/a.ts` true and `src/a/b.ts` false; `a**b` matches `axb` true and `a/x/b` false; `src/a.ts` matches `src/a.ts` and not `src//a.ts`.
    - Simple braces: `src/{a,b}.ts` matches a/b not c; `src/**/*.{ts,tsx}` matches `src/a.tsx` not `src/a.vue`; `src/{ts,tsx,js,jsx,vue}` matches `src/vue` true; `src/{é,ü}.ts` matches `src/é.ts` and `src/ü.ts` true and literal `src/{é,ü}.ts` false.
    - Literal unsupported extensions: `src/{a}.ts` matches literal `src/{a}.ts` true and not `src/a.ts`; `src/{1..3}.ts` matches literal `src/{1..3}.ts` true and not `src/1.ts`/`src/2.ts`; `src/{a,{b,c}}.ts` matches literal true and not `src/a.ts`/`src/b.ts`; `src/{a,}.ts` matches literal true and not `src/a.ts`/`src/.ts`; `src/[ab].ts` matches literal `src/[ab].ts` true and not `src/a.ts`; `src/[id].tsx` matches literal true; `!foo` matches `!foo` not `foo`; `#foo` matches `#foo` not `foo`; each of `src/@(a).ts`, `src/+(a).ts`, `src/!(a).ts`, `src/?(a).ts`, `src/*(a).ts` matches its literal pattern string true and not `src/a.ts` and not `src/x(a).ts`; the JS string literal `"a\\b"` (one literal backslash between a and b) as pattern matches the same `"a\\b"` path true and not `"ab"`.
    - Brace-region linear rules: mismatch/open cases `{a{b,c}` matches `{ab` true and `{ac` true and literal `{a{b,c}` false; stray close `a}b` matches `a}b` true not `ab`; nested balanced `pre{a,{b,c}*}post` matches literal `pre{a,{b,c}*}post` true and `pre{a,{b,c}XYZ}post` false; invalid brace with wildcard `{a,*}` matches literal `{a,*}` true and `ab` false.
27. **Test 27 parenthesized and Readonly/Partial prop type aliases TSX and Vue (R11-2).** Four separate temp repo fixtures each assert 1/1/1 primitive boolean/override/class escape, rule presence/evidence lines:
    - TSX `Button.tsx`: `type Base = { id?: string };\nexport type ButtonProps = ((Base & { disabled?: boolean; headerProps?: string; className?: string }));\nexport const Button = () => <button>Go</button>;\n` config sources tsx, primitives paths `src/components/**/*.tsx`; override/escape evidence `src/components/Button.tsx:2; count=1`.
    - TSX `Card.tsx`: `type Base = { id?: string };\nexport type CardProps = Readonly<Partial<Base & { disabled?: boolean; headerProps?: string; className?: string }>>;\nexport const Card = () => <div />;\n`; same 1/1/1 and evidence `src/components/Card.tsx:2; count=1`.
    - Vue `Button.vue`: `<script setup lang="ts">\ntype Base = { id?: string };\ntype Props = ((Base & { disabled?: boolean; headerProps?: string; className?: string }));\ndefineProps<Props>();\n</script>\n<template><button>Go</button></template>\n` config sources vue, primitives paths components vue; 1/1/1, both findings, no `Unresolved Vue prop type`, `parseAuditSource(...).parseErrors.count === 0`.
    - Vue `Card.vue`: `<script setup lang="ts">\ntype Base = { id?: string };\ntype Props = Readonly<Partial<Base & { disabled?: boolean; headerProps?: string; className?: string }>>;\ndefineProps<Props>();\n</script>\n<template><div /></template>\n`; same 1/1/1, findings, no unresolved, parseErrors0.
28. **Test 28 large flat `*Props` alias without spread overflow (R11-5).** Build source `type BigProps = {\n` + `Array.from({ length: 125000 }, (_, index) => \`  p${index}?: boolean;\`).join("\n")` + `\n};\nexport const Big = () => null;\n`; `parseAuditSource` `.tsx` `src/components/Big.tsx` under 2000 ms asserts parseErrors0, props.props length125000, first `{boolean:true,name:"p0"}`, last `{boolean:true,name:"p124999"}`, `props.lines.get("p0") === 2`, `props.lines.get("p124999") === 125001`. Temp repo with `defaultConfig()` and file `src/components/Big.tsx` run auditUi under 2000 ms asserts outcome pass, evidence pass, zero evidence-gap findings, files_scanned1, primitive_boolean_props125000.
29. **Test 29 hard caps, pathological inputs, dense/deep scaling, and exact boundaries (R11-1).**
    - Pattern length: `const p1024 = "a".repeat(1024); expect(matchesUiGlob(p1024, p1024)).toBe(true); expect(matchesUiGlob(p1024, "a".repeat(1025))).toBe(false);` `parseUiAuditConfig` rejects over-cap entries for each of `sources`, `stories`, `ignore`, `primitives.paths` with exact `"<key> contains an invalid entry"` when entry length1025; an auditUi explicit config with over-cap source blocks with config-content-invalid and exact config finding/error behavior (reuse existing config error contract).
    - Path length: `matchesUiGlob("a".repeat(4096), "*") === true`; `matchesUiGlob("a".repeat(4097), "*") === false`; direct elapsed under 500 ms; source assertions from Test 15 and this test pin the guard inside `createUiGlobMatcher` returned function and pin `auditUi` contains `config.sources.map(createUiGlobMatcher)`, `config.stories.map(createUiGlobMatcher)`, `config.ignore.map(createUiGlobMatcher)`, and `config.primitives.paths.map(createUiGlobMatcher)` so scan callers use the same returned matchers.
    - Normalized length: `matchesUiGlob("\\".repeat(1024), "\\".repeat(1024)) === true` (escaped normalized length exactly2048 matches literal path of 1024 backslashes), and source assertion pins normalized length guard.
    - Brace caps: `matchesUiGlob("b".repeat(6), "{a,b}".repeat(6)) === true`; near-limit 64-variant 1024-char pattern `const nearCap = "{a,b}".repeat(6) + "a".repeat(994); expect(nearCap.length).toBe(1024); expect(matchesUiGlob("b".repeat(6) + "a".repeat(994), nearCap)).toBe(true);` (last variant not truncated); `matchesUiGlob("b".repeat(7), "{a,b}".repeat(7)) === false` (128 alternatives over64); `matchesUiGlob("b".repeat(6), "{a,b}".repeat(6) + "[".repeat(994)) === false` (normalized2018 *64 =129152 >65536) and elapsed <1000 ms.
    - Globstar boundaries: for n in 200,201,202,204 build pattern `**/a/`.repeat(n)+`*.ts` and path `a/`.repeat(n)+`x.ts`: assert lengths1004,1009,1014,1024, matches true for 200/201 and false for 202/204; n=205 pattern length1029 `matchesUiGlob("a/".repeat(205)+"x.ts", "**/a/".repeat(205)+"*.ts") === false`; all under 500 ms; source assertion pins `maxGlobstarRecursion: uiGlobMaxGlobstarRecursion` and `uiGlobMaxGlobstarRecursion = 200`.
    - Pathological patterns: `matchesUiGlob("src/a.ts", "*[".repeat(500)) === false` (length1000 under cap, brackets escaped) under 500 ms; `matchesUiGlob("src/a.ts", "*[".repeat(5000)) === false` under 500 ms; `matchesUiGlob("src/a.ts", "{a,}**".repeat(100)) === false` under 500 ms; 1026-char `"*[".repeat(8) + "x".repeat(950) + "{a,b}".repeat(12)` length1026 false under 200 ms; 1043-char `"*[".repeat(8) + "x".repeat(950) + "{a,b}".repeat(12) + "y".repeat(17)` length1043 false under200 ms.
    - Long literal bounded: pattern `"*" + "a".repeat(1000) + "*b"` length1003; path `"a".repeat(4092) + "xb"` length4094; assert matches true and elapsed <1000 ms; path length4097 false under100 ms.
    - Dense/deep scaling: alternating pattern `const altPattern = "**/a/".repeat(200) + "*.ts"` has length1004; `const altPath = "a/".repeat(200) + "x.ts"` has length404; assert `altPath.length === 404`, matches true and wrong ext `.vue` false; call `matchesUiGlob(altPath, altPattern)` 400 times elapsed under500 ms (old matcher baseline over 500 ms). Repeated `*a` pattern `const starPattern = "*a".repeat(500) + "b"` has length1001; path `"a".repeat(1000)`; assert false and elapsed under500 ms. Repeated `**/a` deep pattern `const deepPattern = "**/a".repeat(200) + "b"` has length801; `const deepPath = Array.from({ length: 200 }, () => "a").join("/") + "b"` has length400; assert `deepPath.length === 400`, `matchesUiGlob(deepPath, deepPattern) === true`, and elapsed under500 ms. CLI scan temp repo config source pattern `**/a/`.repeat(200)+`*.ts` length1004, 400 files at `src/${"a/".repeat(200)}f${index}.ts` with exact relative path lengths 409 for f0.ts through 411 for f399.ts; auditUi asserts `ui.files_scanned === 400` and elapsed <1500 ms (old baseline over 1500 ms).
    - For all timing assertions run in same process; fail before implementation via removed exports/source assertions and hard cap/literal/pathological old behavior; no target sleeps.

Tests-first expectation: at code head `cf131e0`, Tests 15, 18, 19, 26, 27, 28, and 29 fail (removed/new API/source assertions, docs/status/package/lock pins, literal/minimatch semantics, parenthesized props, 125000 alias spread, and cap boundaries); Tests 1, 3 Deep, 8, 9, 12, 13, 16, 24 updated assertions are guards or coverage that pass before implementation except Test 16 bundle assertions pass only after rebuild.

## Verification commands

Run from `.worktrees/feat/72-audit-ui` on branch `feat/72-audit-ui`:

- `pnpm install` after adding minimatch devDependency; expect lockfile root importer minimatch 11.0.18 and existing transitive entries, no new runtime dep
- `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot` (record tests-first failing count and final passing count)
- `pnpm dev build` (regenerate bundle with parser and minimatch inline; no bare parser/minimatch import specifiers)
- `pnpm dev validate`
- `pnpm dev catalog --write` then `pnpm dev catalog --check`
- `VITEST_MAX_WORKERS=2 pnpm check` (record exact command in implement report)
- `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui` (ok true, 0 findings)
- Ten temporary-copy fixture dry runs across eight eval scenarios in `evals/audit-ui/scenarios.json` with decoded reports and cleanup; no source edits
- `git status --porcelain` (clean)
- Optional `git merge-tree --write-tree HEAD origin/main` (exit0; stop if conflict)

Expected baseline before implementation: 76 targeted audit-ui tests pass at code head `cf131e0`; source and tests unchanged across docs-only commits after it. Do not run target repository commands.

## Docs and generated updates

Add `"minimatch": "11.0.18"` to `package.json` devDependencies and update `pnpm-lock.yaml` with `pnpm install`; update exact glob sentences in `skills/sdlc/audit-ui/references/config.md` and `references/checklist.md`; regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs`; update `audit-ui.test.ts` pins including active review-2/glob plan/ADR statuses, package/lockfile, removed matcher API, docs text, and section-scoped workspace assertions. Keep `SKILL.md`, `TODO.md`, `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`, `evals/audit-ui/scenarios.json`, `README.md`, `site/src/generated/skills.json`, and `pnpm-workspace.yaml` unchanged unless generated output changes. After this review-2 spec passes, set only prior review-1 spec frontmatter to `superseded`; keep all old dated bodies immutable.

## Rollback and stop points

- Rollback: revert audit-ui.ts normalized minimatch matcher, caps, config entry length check, removed token API, prop wrapper unwrapping/loop append; remove `"minimatch": "11.0.18"` from package.json and run `pnpm install`; revert tests, exact config/checklist docs, regenerated bundle, ADR 0028 and ADR 0027 status line, plan/spec activation statuses via recorded stage decision. No data migration or persisted target state.
- Stop and return to planning if any public CLI/config/report/metric/finding/artifact/outcome/blocked-reason contract beyond this spec must change; if hard caps cannot preserve required valid paths or config behavior; if normalization leaks metacharacters or misses a bracket/brace/extglob/backslash case; if Minimatch can throw, stall, truncate, or exceed path/timing bounds under caps; if bundle cannot run without node_modules; if wrapper/prop/alias changes fail; or if checks, self-audit, or fixture dry runs fail requiring behavior decisions. Do not push, open PR, merge, deploy, or close ticket in this stage.

## Open gaps

None.
