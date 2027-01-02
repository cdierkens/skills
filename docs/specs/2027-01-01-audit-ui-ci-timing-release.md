---
title: Stabilize audit-ui CI timing and carry ticket 72 to release
status: superseded
date: 2027-01-01
Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md
---

# Stabilize audit-ui CI timing and carry ticket 72 to release

## Source

- Ticket: #75
- Plan: `docs/plans/2027-01-01-audit-ui-ci-timing-release.md` (status active, approved by human on 2027-01-01)
- Plan check: `docs/reports/challenge-artifact-plan-2027-01-01-audit-ui-ci-timing-release-round-2.report.json` (pass/proceed, confidence 88, findings 0, audits missing 0)
- Plan report: `docs/reports/write-plan-2027-01-01-audit-ui-ci-timing-release.report.json`
- Preserved plans, specs, and ADRs: `docs/plans/2026-12-31-audit-ui.md`, `docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` (frontmatter status superseded by this plan, body unchanged), `docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md` (frontmatter status superseded by this spec at spec activation, body unchanged), `docs/adr/0026-ui-health-audit.md`, `docs/adr/0027-parser-backed-ui-audit-scanner.md`, and `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md`
- Repository rules: `AGENTS.md`, `docs/SDLC.md`, `docs/agents/issue-tracker.md`, `docs/agents/release.md`
- This spec supersedes only the color-literal implementation and timing-test policy portions of the prior review-3 spec. All scanner behavior, parser, glob, config, report, metrics, findings, artifact, outcome, containment, redaction, and release requirements in the preserved plans, specs, ADRs, and reports remain in force by reference.
- No new design, scope, or behavior decision is made in this spec.

## Change summary

The implementation has three parts, all derived from the approved plan:

1. Replace `countColorLiterals` in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` with a UTF-16 code-unit and `indexOf` scan that preserves exact metric behavior while avoiding the Node 24 tier-up slow path. Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs`.
2. Replace all 33 wall-clock `Date.now()` timing checks in `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` with per-thread CPU-time checks using `process.threadCpuUsage()`, split and reduce oversized timing fixtures, reduce the deep-path production scan fixture from 400 files to 8 files at 200-segment depth, and add the Node 24 color-literal tier-up regression and exact color-literal edge tests.
3. Update pinned status expectations in `audit-ui.test.ts` for the superseded glob plan and the superseded review-3 spec, and add assertions for the new active plan and spec.

No public CLI, config, metric, finding, artifact, report schema, outcome, blocked reason, human review, or release contract changes. No CI workflow, Vitest config, package dependency, skill reference doc, or ADR changes.

## Code touchpoints

### `src/skill-scripts/sdlc/audit-ui/audit-ui.ts`

- Replace `isHexDigit(char: string)` at line 1414 and `isWordChar(char: string)` at line 1442, which are used only by `countColorLiterals`, with code-unit predicates named `isHexCode(code: number)` and `isWordCode(code: number)`:

```ts
function isHexCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) ||
    (code >= 97 && code <= 102)
  );
}

function isWordCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    code === 95 ||
    (code >= 97 && code <= 122)
  );
}
```

- Replace `countColorLiterals` at lines 1262 to 1306 with the exact code-unit scan below. Keep the existing callers at lines 2141, 2874, 2886, 2909, and 2921 unchanged. Do not change the function name, signature, output, or export surface.

```ts
function countColorLiterals(value: string): number {
  let count = 0;
  const lower = value.toLowerCase();
  let noClosingParen = false;
  let index = 0;
  while (index < value.length) {
    const code = value.charCodeAt(index);
    if (code === 35) {
      let end = index + 1;
      while (end < value.length && isHexCode(value.charCodeAt(end))) end += 1;
      const run = end - index - 1;
      if (
        (run === 3 || run === 4 || run === 6 || run === 8) &&
        (end >= value.length || !isWordCode(value.charCodeAt(end)))
      ) {
        count += 1;
      }
      index = end > index + 1 ? end : index + 1;
      continue;
    }
    if (
      !noClosingParen &&
      (index === 0 || !isWordCode(value.charCodeAt(index - 1)))
    ) {
      let open = -1;
      if (lower.startsWith("rgba(", index)) open = index + 4;
      else if (lower.startsWith("rgb(", index)) open = index + 3;
      else if (lower.startsWith("hsla(", index)) open = index + 4;
      else if (lower.startsWith("hsl(", index)) open = index + 3;
      if (open >= 0) {
        const close = value.indexOf(")", open + 1);
        if (close >= 0) {
          count += 1;
          index = close + 1;
          continue;
        }
        noClosingParen = true;
      }
    }
    index += 1;
  }
  return count;
}
```

- Keep `value.toLowerCase()` and the `rgba(`, `rgb(`, `hsla(`, `hsl(` prefix order and positions exactly as shown so Unicode lowercasing and prefix matching behavior stay identical to the old implementation. `#` is code unit 35, hex digits are ASCII 0 to 9, A to F, and a to f, and word characters are ASCII 0 to 9, A to Z, underscore, and a to z.
- Remove no other production helpers. `countArbitraryTokens` at line 1244 and `stripComments` at line 1840 stay unchanged.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`

- Add the CPU timing helper and budget constants after `function live` at line 113:

```ts
type CpuStart = ReturnType<typeof process.threadCpuUsage>;

const cpuBudgetMs = {
  heavy: 1500,
  large: 3000,
  light: 250,
  medium: 1000,
  small: 500,
  tiny: 100,
} as const;

function startCpu(): CpuStart {
  return process.threadCpuUsage();
}

function cpuElapsedMs(start: CpuStart): number {
  const usage = process.threadCpuUsage(start);
  return (usage.user + usage.system) / 1000;
}
```

- Every timing assertion takes a CPU snapshot initialized with `startCpu()` before the measured work and checks `cpuElapsedMs(...)` in the expectation after it, for example `const start = startCpu(); ... expect(cpuElapsedMs(start)).toBeLessThan(...)`. No `Date.now()` remains in this test file. Where one test has multiple measurements in the same block, use the existing distinct names (`vueStart`, `unclosedStart`, `manyStart`, `parseStart`, `scanStart`, `pathStart`, `braceStart`, `globstarStart`, `pathologicalStart`, `reject1026Start`, `reject1043Start`, `longStart`, `longRejectStart`, `denseStart`, `starStart`, `deepStart`) or `let start = startCpu()` followed by reassignment where the existing test already declares `let start`; never declare `const start` twice in one block.
- Budget mapping (all values are CPU milliseconds from `cpuBudgetMs`):

| Test and measured work | Budget |
| --- | --- |
| `matches alternating-star globs in bounded time` | `light` (250) |
| `scans large type-assertion input within CPU budget` | `medium` (1000) |
| `scans large import input within CPU budget` | `heavy` (1500) |
| `scans large escaped-quote input within CPU budget` | `small` (500) |
| `scans large props input within CPU budget` | `small` (500) |
| `scans a large style fixture within bounded time` | `medium` (1000) |
| `parses Vue local types once without duplicate prop counts` | `small` (500) |
| `bounds color literal scanning for unclosed color functions` per fixture iteration | `small` (500) |
| `handles parser exception deep nesting as partial zero metrics` | `small` (500) |
| `keeps R9-6 mixed color counting after unclosed color functions` TSX scaled | `small` (500) |
| `keeps R9-6 mixed color counting after unclosed color functions` Vue scaled | `small` (500) |
| `bounds repeated long color literal scans after tier-up` | `small` (500) |
| `meets parser scaling bounds and template absolute line mapping` TSX 4000 | `medium` (1000) |
| `meets parser scaling bounds and template absolute line mapping` Vue 1000 | `small` (500) |
| `meets parser scaling bounds and template absolute line mapping` compare 16000 | `small` (500) |
| `meets parser scaling bounds and template absolute line mapping` malformed 16000 | `small` (500) |
| `avoids cssVars parsing cost on ignored Vue style content` unclosed 20000 | `small` (500) |
| `avoids cssVars parsing cost on ignored Vue style content` many 40000 | `small` (500) |
| `dedupes Vue assumptions in first-seen order with linear scaling` parse 32000 | `heavy` (1500) |
| `dedupes Vue assumptions in first-seen order with linear scaling` scan 16000 | `heavy` (1500) |
| `handles large flat props alias without spread overflow` parse 125000 | `large` (3000) |
| `handles large flat props alias without spread overflow` scan 125000 | `large` (3000) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` path 4096/4097 | `tiny` (100) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` brace caps group | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` globstar boundaries group | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` pathological group | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` reject 1026 | `tiny` (100) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` reject 1043 | `tiny` (100) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` long match | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` long reject 4097 | `tiny` (100) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` dense 400 calls | `small` (500) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` star | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` deep | `light` (250) |
| `enforces hard glob caps, boundaries, and dense/deep scaling` deep-path production scan 8 files | `medium` (1000) |

- Split `scans large inputs within bounded time` at line 1566 into four `it.effect` tests with exact reduced fixtures and exact metric expectations:
  - `scans large type-assertion input within CPU budget`: 20,000 lines of `const v${index} = x as T;` joined by newline plus final newline, config `schemaVersion: 1\nsources: ['src/**/*.ts']`, expect `ui.type_assertions` is 20000 and CPU time under `cpuBudgetMs.medium`.
  - `scans large import input within CPU budget`: 50,000 lines of `import { a } from '@app/ui';` with newline, config `schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']`, expect `ui.primitive_imports` is 50000 and CPU time under `cpuBudgetMs.heavy`.
  - `scans large escaped-quote input within CPU budget`: `const s = "${"\\\"".repeat(10000)}";\n`, config `schemaVersion: 1\nsources: ['src/**/*.ts']`, expect result outcome `partial`, recommendation `revise`, `ui.files_scanned` 1, and CPU time under `cpuBudgetMs.small` (sources-only config leaves primitive, story, and override checks not run, which yields partial per existing behavior).
  - `scans large props input within CPU budget`: 2,000 members of `  prop${index}?: boolean;` joined by newline inside `export interface BigProps {\n${members}\n}\nexport const Big = () => <div />;\n`, config `schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']`, expect `ui.primitive_boolean_props` is 2000 and CPU time under `cpuBudgetMs.small`.
- Keep all other fixture sizes unchanged except the deep-path production scan in `enforces hard glob caps, boundaries, and dense/deep scaling`: change the loop from 400 files to 8 files (`for (let index = 0; index < 8; index += 1)`) with the same `src/${"a/".repeat(200)}f${index}.ts` paths and same 200-segment config pattern. Assert `src/${"a/".repeat(200)}f0.ts` length is 409 and `src/${"a/".repeat(200)}f7.ts` length is 409; expect `scan.metrics["ui.files_scanned"]` is 8 and CPU time under `cpuBudgetMs.medium`. Keep the 400-call dense matcher loop, globstar boundary checks 200/201 true and 202/204 false, 205 pattern-cap rejection, and all config cap assertions unchanged.
- Keep the 125,000-member flat props fixture unchanged and pin parse and scan CPU budgets to `cpuBudgetMs.large`.
- Keep the R9-6 mixed and scaled fixtures unchanged at `"rgb(".repeat(160000)` and convert the two wall-clock checks to `cpuBudgetMs.small`.

## Data and interface shapes

- `countColorLiterals(value: string): number` keeps its name, signature, and return meaning. Return count is unchanged for every input:
  - hex runs count for run lengths 3, 4, 6, and 8 when the next character is end of string or an ASCII non-word character;
  - `rgb(`, `rgba(`, `hsl(`, and `hsla(` count case-insensitively at index 0 or after an ASCII non-word character when a later `)` exists, and the cursor advances past `)`;
  - the first unmatched open color function sets the unclosed flag so later color functions do not count while later hex colors still count;
  - non-ASCII word characters match neither the old regex `[A-Za-z0-9_]` nor the new code-unit range, so behavior is unchanged.
- Test helper `startCpu()` returns the current thread CPU snapshot; `cpuElapsedMs(start)` returns user plus system microseconds divided by 1000 for the current thread. Budget constants are immutable numbers in milliseconds.
- No report, metric, config, finding, artifact, CLI, or public TypeScript type changes. `skills/sdlc/audit-ui/scripts/audit-ui.mjs` is regenerated from the source change with `pnpm dev build`; its public exports and bundled dependencies stay the same.

## Test cases

1. Exact color-literal edge counts: add `it.effect("counts exact color literals across hex, function, boundary, and unclosed cases", ...)` in the parser scanner area using `parseAuditSource` on `.tsx` `export const App = () => <button style="${value}">Go</button>;` and assert `analysis.style.colors` equals the expected table:
   - `#fff #ffff #ffffff #ffffffff #fffff #fffffff #abcx #123- #ABC` -> 6 (`#fffff` and `#fffffff` invalid lengths; `#abcx` followed by word char; `#123-` and `#ABC` valid).
   - `rgb(1) rgba(2) hsl(3) hsla(4) xrgb(5) -rgb(6) RGB(7)` -> 6 (`xrgb(` blocked by word boundary; `-rgb(` and uppercase `RGB(` counted; `rgba(` matched before `rgb(`).
   - `rgb(#fff)` -> 1 (closed function advances past `)`, so inner `#fff` does not count).
   - `rgb(rgb(#fff #000` -> 2 (unclosed functions do not count; later `#fff` and `#000` hex colors count).
   - Vue template `<template><button style="${value}">Go</button></template>` with `style="rgb(rgb(#fff"` -> 1 and `style.inline` 1, matching existing R9-6 Vue mixed behavior.
2. R9-6 mixed color test stays exact: mixed TSX `rgb(rgb(#fff` gives colors 1 and inline 1; scaled TSX 160,000 repeats gives colors 2, inline 1, and CPU under `cpuBudgetMs.small`; mixed Vue gives colors 1 and inline 1; scaled Vue gives colors 2, inline 1, and CPU under `cpuBudgetMs.small`.
3. Node 24 tier-up regression: add `it.effect("bounds repeated long color literal scans after tier-up", ...)` in the parser scanner suite. Build `const fixture = \`export const App = () => <button style="${"rgb(".repeat(80000)}#fff #000">Go</button>;\`;`, measure `startCpu()`, call `parseAuditSource(fixture, ".tsx", "src/App.tsx")` 8 times in a loop, assert each result `style.colors === 2` and `style.inline === 1`, then assert `cpuElapsedMs(start)` is less than `cpuBudgetMs.small` (500 ms). Before applying the production fix, this test must fail on supported Node 24.24.0 (or matching supported Node 24 build) with the old implementation taking seconds per late call; after the fix it passes in tens of milliseconds on Node 24.24.0 and Node 26.
4. Large input split tests: the four exact cases from Code touchpoints assert exact type-assertion, primitive-import, quote-input partial outcome, and boolean-prop counts and their CPU budgets. Each test writes only its own temporary repo.
5. Style and parser scaling tests: `scans a large style fixture within bounded time` keeps 4,000 controls, 4,000 raw color literals, and 8,000 arbitrary classes with `cpuBudgetMs.medium`; `meets parser scaling bounds and template absolute line mapping` keeps all existing metric, parser, line-mapping, and error assertions and uses the budgets in the table.
6. Vue and color scanner tests: Vue local type test, round 8 color loop, parser exception deep nesting, cssVars ignored style test, and Vue assumption dedupe test keep all existing metric/assumption assertions and use the table budgets. No fixture sizes change for these tests.
7. Flat props test: keeps 125,000 members, parse-error 0, prop count 125000, first and last prop objects, line 2 and line 125001, scan pass, evidence pass, files scanned 1, primitive boolean props 125000, with `cpuBudgetMs.large` on parse and scan.
8. Glob caps test keeps all existing config, source string, cap, boundary, literal syntax, and metric assertions; the deep-path scan uses 8 files and asserts files scanned 8 with `cpuBudgetMs.medium`; all matcher timing groups use CPU budgets from the table.
9. Timing policy source test: add `it("uses per-thread CPU timing budgets without wall-clock assertions", () => { ... })` under `audit-ui contract checks` that reads `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` and uses anchored escaped regexes that cannot match their own assertion text: `toMatch(/^function startCpu\(\): CpuStart \{$/m)`, `toMatch(/^function cpuElapsedMs\(start: CpuStart\): number \{$/m)`, `toMatch(/^  const usage = process\.threadCpuUsage\(start\);$/m)`, `toMatch(/^const cpuBudgetMs = \{$/m)`, and `not.toMatch(/Date\.now\(\)/)` (the source file contains the regexes with backslashes, not the anchored lines, so removing a helper or the `threadCpuUsage` call makes the test fail). Before implementation acceptance, verify by temporarily removing one helper declaration or the call in a scratch copy that this test fails, then restore.
10. Superseded and active artifact pins: in `validates eval scenarios, skill docs, catalogs, and pinned updates`, change the `docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` frontmatter expectation from `status: active` to `status: superseded`; change the `docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md` frontmatter expectation from `status: active` to `status: superseded`; add reads of `docs/plans/2027-01-01-audit-ui-ci-timing-release.md` and `docs/specs/2027-01-01-audit-ui-ci-timing-release.md` asserting each frontmatter contains `status: active` and its exact scalar `Supersedes` path, and does not contain lowercase `supersedes:`.

## Verification commands

Run with Node 26.5.0 and with supported Node 24.24.0 (the CI-resolved version from `setup-node@v7`; install that exact version if local only has 24.8.0, or use a CI job). Record `node --version` for each run.

```bash
node --version
pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot
pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts -t "bounds repeated long color literal scans after tier-up"
pnpm dev build
git diff --exit-code -- skills/sdlc/audit-ui/scripts/audit-ui.mjs
VITEST_MAX_WORKERS=2 pnpm check
pnpm dev validate
pnpm dev catalog --check
pnpm check:generated
node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui
```

- Before the production edit, run the tier-up test on supported Node 24.24.0 and record the failure (old `countColorLiterals`), then apply the rewrite and rerun. Also run on Node 24.8.0 as diagnostic only if used locally, and label it diagnostic in the report.
- Run the targeted audit-ui suite at least twice on supported Node 24.24.0 and Node 26.5.0, and once with a concurrent CPU load process to confirm per-thread CPU budgets stay stable under wall-clock contention (for example start a temporary `node -e` CPU spin in the background, run the targeted suite, then stop the spinner).
- Baseline measured on Node 26.5.0 macOS on 2027-01-01 for calibration: alternating glob about 1.2 ms; large type-assertion 20k about 51 ms CPU; imports 50k about 92 ms; escaped quotes 10k about 2 ms; props 2k about 6 ms; large style 4k about 63 ms; Vue local types about 16 ms; round 8 color scans about 7 to 8 ms per fixture; parser exception deep nesting about 27 ms; R9-6 160k about 7 to 8 ms per parse; tier-up 6 calls at 80k about 20 ms (8 calls about 26 ms fixed); parser scaling TSX 4000 about 45 ms, Vue 1000 about 7 ms, compare 16000 about 43 ms, malformed 16000 about 5 ms; cssVars unclosed 20000 about 2 ms and many 40000 about 5 ms; assumptions parse 32k about 96 ms and scan 16k about 46 ms; flat props parse about 237 ms and scan about 190 ms; glob path about 0.1 ms, brace caps about 1.0 ms, globstar boundaries about 0.9 ms, pathological about 0.7 ms, 1026/1043 rejects under 0.1 ms, long match about 0.5 ms, long reject about 0.2 ms, dense 400 calls about 21 ms, star about 0.2 ms, deep about 0.2 ms, deep-path 8 files about 25 ms. All budgets above are at least about 10 times those measured CPU times. Record supported Node 24.24.0 and Linux CI measurements in the implementation report; do not raise a budget without measured evidence that a real fixed-code regression is absent.
- Run all ten fixture cases across the eight `evals/audit-ui/scenarios.json` scenarios in temporary copies as in `docs/reports/verify-change-ticket-72-audit-ui.report.json`, verifying expected outcomes, exits, redaction, decoded reports, and unchanged source/config hashes.
- Record results in `docs/reports/implement-ticket-75-audit-ui-ci-timing-release.report.json` after implementation.

## Docs and generated updates

- Regenerate and commit `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`; no manual bundle edit.
- Add this spec `docs/specs/2027-01-01-audit-ui-ci-timing-release.md`, the write-spec report, and spec challenge reports. On spec approval, set this spec active and change only the frontmatter status of `docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md` to `superseded`; its body and prior reports stay unchanged.
- Add implementation report, review, validation, release, and follow-up artifacts in later stages. Update `audit-ui.test.ts` pinned status expectations as test case 10.
- Do not change `skills/sdlc/audit-ui/SKILL.md`, `references/config.md`, `references/checklist.md`, ADRs 0026 to 0028, `GLOSSARY.md`, `README.md`, site catalog files, `package.json`, `pnpm-lock.yaml`, or CI/Vitest config.

## Rollback and stop points

- Rollback for implementation: revert `audit-ui.ts`, `audit-ui.test.ts`, and regenerated `audit-ui.mjs` to pre-implementation commit `bdd0300`, then rerun targeted tests on Node 24.24.0 and Node 26.5.0. No release, push, or PR is authorized in the spec stage.
- Stop and return to planning if the Node 24 tier-up regression does not fail on supported Node 24.24.0 with the old helper, if the rewrite changes any metric or finding output, if a CPU-time budget cannot pass with wide headroom without removing meaningful coverage, if `process.threadCpuUsage()` is unavailable or inaccurate in the test worker, if reducing the deep-path scan to 8 files loses a required regression signal during implementation review, or if any fix requires changing public contracts, parser/glob behavior, production path resolution, CI workflow, or dependencies.
- Do not edit #72 or any active, superseded, shipped, or abandoned dated record body. Do not change plan/spec status except as recorded in this spec and plan.

## Open gaps

None.
