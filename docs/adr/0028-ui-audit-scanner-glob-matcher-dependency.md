# 0028 UI audit scanner glob matcher dependency

Status: accepted
Date: 2027-01-01
Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)

## Context

ADR 0027 kept the hand-written bounded glob matcher alongside the parse-only TypeScript and Vue scanner pivot. Review round 11 finding R11-1 showed the hand-written matcher remained superlinear on valid dense and non-adjacent patterns, including alternating `**/a/`, repeated `{a,}**`, deep `**/a`, and repeated `*a`, while docs claimed bounded linear-time matching.

On 2027-01-01 the human chose to stop iterating on the hand-written glob matcher and use an established dependency for R11-1. The human selected `minimatch` 11.0.18 over `picomatch` 4.0.7, authorized a compact plan amendment and partial ADR supersession, then chose the stricter cap route and finally smaller practical hard caps after plan challenge rounds showed boundary complexity with bracket, brace, expansion-length, long-literal matching, and globstar recursion behavior.

## Decision

- Replace the hand-written glob matcher in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` with `minimatch` 11.0.18 for actual matching. Add exact devDependency `"minimatch": "11.0.18"` to `package.json`, update `pnpm-lock.yaml` with root importer and existing resolved transitive entries (`@isaacs/nonrecursive-glob-match@1.1.9`, `brace-expansion@5.1.6`, `balanced-match@4.0.4`), and inline into the committed skill bundle through `alwaysBundle`. Add no runtime dependency and no workspace exclusion.
- Retire exported `compileUiGlob` and `matchUiGlobTokens` and the `GlobToken` type. Keep exported `matchesUiGlob(relativePosixPath, pattern)` compiling on demand for direct callers. Construct one `Minimatch` instance per configured pattern per scan in `auditUi` and reuse `matcher.match(path)` across files through `createUiGlobMatcher` and matcher-function `matchesAny`.
- Lock supported syntax to `**/`, `**`, `*`, `?`, and non-nested simple brace groups `{a,b,...}` with at least two non-empty alternatives of Unicode characters excluding control code points U+0000 through U+001F and U+007F and excluding `/ { } , * ? [ ] \` and `..`. Normalize in one O(pattern length) two-pass algorithm: an explicit stack precomputes balanced brace pairs and nested flags; the main pass copies ordinary characters and wildcards, escapes the leading character of all five extglob prefixes `@(`, `+(`, `!(`, `?(`, `*(`, keeps valid simple brace groups in normalized text for Minimatch expansion while counting alternatives up to 64 and expanded characters up to 65536, escapes whole balanced invalid/nested brace regions as literal text, escapes unmatched `{` or `}` individually, and escapes brackets and backslashes. Thus `?(` and `*(` are literal, not wildcard-leading, and valid paths such as `src/[id].tsx` and literal braces match literally.
- Use exact Minimatch options `dot: true`, `noext: true`, `nonegate: true`, `nocomment: true`, `preserveMultipleSlashes: true`, `braceExpandMax: 64`, and `maxGlobstarRecursion: 200`.
- Apply practical hard caps with deterministic fail-closed behavior: glob pattern length 1024 characters (config glob entries over 1024 fail existing `${key} contains an invalid entry` validation, direct `matchesUiGlob` returns false), repo-relative path length 4096 characters, normalized pattern length 2048 characters, total simple brace alternatives 64, and normalized pattern length times brace alternatives 65536 characters. Over normalized, brace, or expanded-character caps return never-match without constructing Minimatch. These bounds keep expanded characters far below brace-expansion 5.1.6's 4,000,000-character truncation threshold and avoid memory or constructor edge cases.
- Put the path length guard inside the matcher function returned by `createUiGlobMatcher`: returned functions check `relativePosixPath.length > 4096` and return false before calling Minimatch. `matchesUiGlob` delegates to that returned function and `auditUi` precompiled matchers are those returned functions, so direct callers and scan candidate paths share one guard. `maxGlobstarRecursion: 200` is the stack-safe default whose pinned-shape boundary is reachable under the 1024-character pattern cap: matching true at 200 and 201 non-adjacent globstars, deterministic false from 202 through 204, with 205 exceeding the pattern cap. No matcher throw, RangeError, constructor stall, or truncation escapes.
- This ADR supersedes only the glob matcher and token-machinery portions of ADR 0027. Its parse-only TypeScript and Vue analysis, public contracts, evidence-gap rules, and other parser decisions remain in force. Only ADR 0027's `Status:` line changes to point at this ADR.

## Consequences

- Untrusted dense and deep patterns match through minimatch's nonrecursive segment matcher with precompiled per-pattern reuse and small bounded inputs.
- Supported syntax is deliberately narrower than full minimatch. Bracket classes, extglob expansion, brace ranges, nested/empty/single braces, backslash escapes, and `?(`/`*(` extglob forms are literal text; `**` inside a segment follows standard minimatch behavior and does not cross slashes.
- Inputs beyond 1024 pattern chars, 4096 path chars, 2048 normalized chars, 64 brace alternatives, 65536 expanded characters, or pinned-shape globstar depth beyond 201 produce deterministic config-invalid or no-match results rather than unbounded work or silent truncation. The 4096 path guard lives in the returned matcher function and applies to direct and scan callers.
- Bundle grows by minimatch and transitives; isolated copied-skill checks prove runtime self-containment.
- Old ADR 0027 and dated plan, spec, and report bodies remain immutable; only metadata status lines change on activation.
