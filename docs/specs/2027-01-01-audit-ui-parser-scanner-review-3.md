---
title: Parser-backed scanner for audit-ui review round 12 fixes
status: superseded
date: 2027-01-01
Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md
---

# Parser-backed scanner for audit-ui review round 12 fixes

## Source

- Ticket: #72 (`https://github.com/cdierkens/skills/issues/72`)
- Plan: `docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` (status active, approved 2027-01-01; compact superseding plan carrying forward parser Slices 1 through 4 and Slice 5 glob matcher amendment)
- Plan checker: `docs/reports/challenge-artifact-plan-2027-01-01-audit-ui-parser-scanner-glob-matcher-round-7.report.json` (`pass` / `proceed`, confidence 90, findings 0, missing audits 0)
- Superseded plan: `docs/plans/2027-01-01-audit-ui-parser-scanner.md` (status `superseded` frontmatter only; body unchanged)
- Active spec: `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` (status `active` until this revision passes its spec challenge, then `superseded` frontmatter only; body unchanged)
- Superseded spec: `docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md` (status `superseded` frontmatter only; body unchanged)
- Review report: `docs/reports/review-change-ticket-72-audit-ui-round-12.report.json` (`fail` / `escalate`, confidence 95, accepted findings R12-1 through R12-4)
- Human decision: ticket #72 section `## Review round 12 fix-loop exception and timing-policy decision (2027-01-01)` grants one focused fix-loop exception for R12-1 through R12-4 and chooses to keep production path resolution unchanged, remove the Test 29 `lstat` shim, and pin an honest measured production scan bound while keeping an end-to-end production timing assertion.
- Review-fix mode: this revision resolves R12-1 through R12-4 mechanically inside the approved plan and review-2 behavior. All fixes are test-only plus spec status metadata; no product, scope, behavior, production source, package, lockfile, reference doc, or bundle change is required.
- Continuation context: review round 12 accepted R12-1 medium (test-only `lstat` shim hides production 400-file deep-path scan time over the review-2 1500 ms pin), R12-2 low (missing exact Test 29 timers and exact over-cap config finding/evidence assertions), R12-3 low (vacuous cap negative tests and missing accepted exact 1024-character config test), and R12-4 low (package dependency assertion not scoped to `devDependencies`). On 2027-01-01 the human granted one focused fix-loop exception and selected the measured-bound timing policy over rewriting production path resolution, recorded in the ticket section above and carried into the write-spec report after this revision passes. Fresh production timing on the exact pinned fixture measured 1678, 1685, 1694, 1721, 1787, 1804, and 1681 ms across seven in-process `auditUi` runs; round 12 recorded 1761 to 1827 ms in-process and 1898 to 2160 ms bundled CLI including process startup.
- ADRs: `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md` (accepted 2027-01-01; `Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)`), `docs/adr/0027-parser-backed-ui-audit-scanner.md` (status `superseded in part by [0028]` only status line changed), `docs/adr/0026-ui-health-audit.md` (accepted 2026-12-31), `docs/adr/0003-script-source-and-committed-bundles.md` (accepted 2026-12-19)
- Glossary: no new term.

## Change summary

Update `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` to resolve R12-1 through R12-4, then activate this review-3 spec and mark review-2 `superseded` in frontmatter only after this revision passes its spec challenge.

- R12-1: Remove the Test 29 `liveWithFileSystem` `lstat` replacement and its hand-built Effect `File.Stat` adapter, remove the now-unused `ByteSize` and `Option` imports, and run the pinned 400-file deep-path scan through production `live(auditUi(...))` (`NodeServices.layer`). Assert `ui.files_scanned === 400` and elapsed under `3000` ms as an end-to-end production timing assertion. Production `auditUi` path resolution (`resolvePathWithSymlinks`) is not changed.
- R12-2: Add the missing exact Test 29 timers: brace-cap group under 1000 ms, 1026-character rejection under 200 ms, 1043-character rejection under 200 ms, and 4097-character path rejection under 100 ms. Add exact over-cap explicit-config assertions for the single `ui/config` finding object and the `config` check object.
- R12-3: Make the pattern-length, brace-alternative, and expanded-character cap negative assertions discriminating, add source guard assertions for the three guards, and add accepted exact 1024-character config coverage for `sources`, `stories`, `ignore`, and `primitives.paths`.
- R12-4: Decode `package.json` with `Schema.fromJsonString` and assert `devDependencies.minimatch === "11.0.18"` with no `minimatch` or `picomatch` under runtime `dependencies`.
- Status metadata on pass: set this review-3 frontmatter to `status: active`; set review-2 frontmatter `status: superseded` only, keeping its body unchanged. Update Test 19 status pins to require review-3 active with `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` and review-2 `superseded` with its existing `Supersedes` line.

## Code touchpoints

Line numbers verified at HEAD `70a6e28` (code head `f469c082ea0732ab83655af441b8251d6ca28f17`; source and tests unchanged across docs-only commits after it). `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` is 4906 lines; `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` is 2932 lines and is not edited by this revision. Targeted `audit-ui` tests are 79 passing before this revision.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` imports

- Change line 3 from `import { ByteSize, Effect, FileSystem, Option, PlatformError, Schema } from "effect";` to `import { Effect, FileSystem, PlatformError, Schema } from "effect";`. `ByteSize` and `Option` are used only by the removed Test 29 shim. Keep `lstatSync` (used by Tests 19 and elsewhere) and keep `liveWithFileSystem` (used by other tests).
- Add `type UiAuditConfig` to the existing `./audit-ui` import list for the accepted 1024-character config test accessor typing.

### Test 19 at line 2688 (R12-4 and status pins)

- Keep all docs, scenario, TODO, right-size, traceability, catalog, skill-line, workspace, ADR, and existing schema pins unchanged.
- Replace the current package text block:
  ```ts
  const packageText = readFileSync(join(process.cwd(), "package.json"), "utf8");
  const runtimeDependenciesBlock = packageText.slice(
    packageText.indexOf('"dependencies": {'),
    packageText.indexOf('"devDependencies": {'),
  );
  expect(packageText).toContain('"minimatch": "11.0.18"');
  expect(runtimeDependenciesBlock).not.toContain('"minimatch"');
  expect(runtimeDependenciesBlock).not.toContain('"picomatch"');
  ```
  with:
  ```ts
  const packageText = readFileSync(join(process.cwd(), "package.json"), "utf8");
  const packageJson = yield* Schema.decodeUnknownEffect(
    Schema.fromJsonString(
      Schema.Struct({
        dependencies: Schema.Record(Schema.String, Schema.String),
        devDependencies: Schema.Record(Schema.String, Schema.String),
      }),
    ),
  )(packageText);
  expect(packageJson.devDependencies.minimatch).toBe("11.0.18");
  expect(Object.keys(packageJson.dependencies)).not.toContain("minimatch");
  expect(Object.keys(packageJson.dependencies)).not.toContain("picomatch");
  ```
  This avoids direct `JSON.parse` and type assertions, both banned by `eslint.config.js` `no-restricted-syntax` and `consistent-type-assertions` and matches the existing `Schema.fromJsonString` pattern in `src/core/docs-site.test.ts`.
- Replace the review-2 active block (`const parserReview2Spec` / `expect(parserReview2Frontmatter).toContain("status: active")`) with:
  ```ts
  const parserReview2Spec = readFileSync(
    join(process.cwd(), "docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md"),
    "utf8",
  );
  const parserReview2Frontmatter = parserReview2Spec.split("---")[1] ?? "";
  expect(parserReview2Frontmatter).toContain("status: superseded");
  expect(parserReview2Frontmatter).toContain(
    "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md",
  );
  expect(parserReview2Frontmatter).not.toContain("supersedes:");
  const parserReview3Spec = readFileSync(
    join(process.cwd(), "docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md"),
    "utf8",
  );
  const parserReview3Frontmatter = parserReview3Spec.split("---")[1] ?? "";
  expect(parserReview3Frontmatter).toContain("status: active");
  expect(parserReview3Frontmatter).toContain(
    "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md",
  );
  expect(parserReview3Frontmatter).not.toContain("supersedes:");
  ```
- Keep the existing review-1 `superseded` assertion and all other status assertions unchanged.

### Test 29 at line 4719 (R12-1 through R12-3)

Keep the existing source assertions at the start of the test and add these three exact source guard assertions next to them:
```ts
expect(source).toContain("if (pattern.length > uiGlobMaxPatternLength) return () => false;");
expect(source).toContain("if (braceAlternatives > uiGlobMaxBraceAlternatives) return undefined;");
expect(source).toContain("if (normalized.length * braceAlternatives > uiGlobMaxBraceExpandedChars) return undefined;");
```

Pattern-length section:
- Keep `p1024` acceptance `expect(matchesUiGlob(p1024, p1024)).toBe(true);` and the over-cap config rejection loop for `sources`, `stories`, `ignore`, and `primitives.paths` with exact `${item.key} contains an invalid entry` error messages for the 1025-character entry.
- Replace `expect(matchesUiGlob(p1024, "a".repeat(1025))).toBe(false);` with the discriminating assertion `expect(matchesUiGlob("a", "*".repeat(1025))).toBe(false);` (`"*".repeat(1025)` would match `"a"` without the pattern-length guard).
- Add accepted exact 1024-character config coverage for all four keys before the over-cap loop:
  ```ts
  const acceptedConfigs: {
    entries: (config: UiAuditConfig) => readonly string[];
    key: string;
    yaml: string;
  }[] = [
    { entries: (config) => config.sources, key: "sources", yaml: `sources:\n  - '${p1024}'` },
    { entries: (config) => config.stories, key: "stories", yaml: `stories:\n  - '${p1024}'` },
    { entries: (config) => config.ignore, key: "ignore", yaml: `ignore:\n  - '${p1024}'` },
    { entries: (config) => config.primitives.paths, key: "primitives.paths", yaml: `primitives:\n  paths:\n    - '${p1024}'` },
  ];
  for (const item of acceptedConfigs) {
    const parsed = yield* parseUiAuditConfig(
      configFrontmatter(`schemaVersion: 1\n${item.yaml}`),
    );
    expect(item.entries(parsed), item.key).toContain(p1024);
  }
  ```
- Replace the over-cap explicit-config assertions:
  ```ts
  expect(blocked.outcome).toBe("blocked");
  expect(blocked.blockedReason).toBe("config-content-invalid");
  ```
  with the exact result assertions:
  ```ts
  expect(blocked.outcome).toBe("blocked");
  expect(blocked.blockedReason).toBe("config-content-invalid");
  expect(blocked.findings).toHaveLength(1);
  expect(blocked.findings[0]).toEqual({
    evidence: "config=bad.md; error=sources contains an invalid entry",
    id: "F1",
    location: "bad.md",
    severity: "medium",
    summary:
      "ui/config: Invalid config at bad.md: sources contains an invalid entry. Fix bad.md and rerun.",
  });
  expect(blocked.checks.find((check) => check.id === "config")).toEqual({
    evidence: "invalid config: sources contains an invalid entry",
    id: "config",
    status: "fail",
  });
  ```

Brace-cap and expanded-character section:
- Replace the block from `expect(matchesUiGlob("b".repeat(6), "{a,b}".repeat(6))).toBe(true);` through the expanded-character assertion with a single timed brace-cap group:
  ```ts
  const braceStart = Date.now();
  expect(matchesUiGlob("b".repeat(6), "{a,b}".repeat(6))).toBe(true);
  const nearCap = "{a,b}".repeat(6) + "a".repeat(994);
  expect(nearCap.length).toBe(1024);
  expect(matchesUiGlob("b".repeat(6) + "a".repeat(994), nearCap)).toBe(true);
  expect(matchesUiGlob("a".repeat(7), "{a,b}".repeat(7))).toBe(false);
  expect(
    matchesUiGlob(
      "b".repeat(6) + "[".repeat(994),
      "{a,b}".repeat(6) + "[".repeat(994),
    ),
  ).toBe(false);
  expect(Date.now() - braceStart).toBeLessThan(1000);
  ```
  The 128-alternative pattern `"{a,b}".repeat(7)` matches `"a".repeat(7)` in raw Minimatch without the alternative guard, so it discriminates the 64-alternative cap. The 1024-character bracket pattern normalizes to 2018 characters and expands to 129152 characters (2018 times 64), and would match the bracket-bearing path without the expanded-character guard, so it discriminates the 65536-character cap. Keep `nearCap` as the exact accepted 1024-character, product 65536 boundary.

Path-length section:
- Keep the 4096 true and 4097 false assertions and the 500 ms timer around them.
- Keep the normalized-length assertion (`matchesUiGlob("\\".repeat(1024), "\\".repeat(1024)) === true`) and normalized guard source assertion.

Globstar section: keep all existing assertions and under-500 ms timer unchanged.

Pathological section:
- Wrap only the three over-limit/short pathological calls in one under-500 ms timer:
  ```ts
  const pathologicalStart = Date.now();
  expect(matchesUiGlob("src/a.ts", "*[".repeat(500))).toBe(false);
  expect(matchesUiGlob("src/a.ts", "*[".repeat(5000))).toBe(false);
  expect(matchesUiGlob("src/a.ts", "{a,}**".repeat(100))).toBe(false);
  expect(Date.now() - pathologicalStart).toBeLessThan(500);
  ```
- Time each over-pattern-cap rejection separately under 200 ms:
  ```ts
  const reject1026Start = Date.now();
  const bypass1026 = `${"*[".repeat(8)}${"x".repeat(950)}${"{a,b}".repeat(12)}`;
  expect(bypass1026.length).toBe(1026);
  expect(matchesUiGlob("src/a.ts", bypass1026)).toBe(false);
  expect(Date.now() - reject1026Start).toBeLessThan(200);
  const reject1043Start = Date.now();
  const bypass1043 = `${bypass1026}${"y".repeat(17)}`;
  expect(bypass1043.length).toBe(1043);
  expect(matchesUiGlob("src/a.ts", bypass1043)).toBe(false);
  expect(Date.now() - reject1043Start).toBeLessThan(200);
  ```

Long literal section:
- Time the positive long literal match under 1000 ms, then time the 4097-character path rejection separately under 100 ms:
  ```ts
  const longPattern = `*${"a".repeat(1000)}*b`;
  const longPath = `${"a".repeat(4092)}xb`;
  expect(longPattern.length).toBe(1003);
  expect(longPath.length).toBe(4094);
  const longStart = Date.now();
  expect(matchesUiGlob(longPath, longPattern)).toBe(true);
  expect(Date.now() - longStart).toBeLessThan(1000);
  const longRejectStart = Date.now();
  expect(matchesUiGlob(`${"a".repeat(4096)}b`, longPattern)).toBe(false);
  expect(Date.now() - longRejectStart).toBeLessThan(100);
  ```

Dense/deep scaling and CLI scan sections:
- Keep the existing dense, star, deep, and 400-call matcher timing assertions unchanged.
- Replace the final scan block from the `const scanStart = Date.now();` line through the closing `);` of `liveWithFileSystem(...)` with a production `live` call and assertion:
  ```ts
  const scanStart = Date.now();
  const scan = yield* live(
    auditUi({ root: scanRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
  );
  expect(scan.metrics["ui.files_scanned"]).toBe(400);
  expect(Date.now() - scanStart).toBeLessThan(3000);
  ```
- Remove all Test 29 `liveWithFileSystem`, `lstatSync`, `Option`, and `ByteSize` usage. Keep the fixture config, 400 files, and relative length assertions (`409` and `411`) unchanged.
- Exact timing bound justification: the exact pinned fixture measured 1678 to 1804 ms across seven fresh production in-process runs, and round 12 independently measured 1761 to 1827 ms in-process and 1898 to 2160 ms CLI including startup. `3000` ms is about 1.66 times the highest in-process observation and 840 ms above the highest CLI observation, leaving headroom for host load while still catching gross scan or matcher regressions.

### `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` and other files

None. Do not change production path resolution, caps, normalizer, config validation, properties, docs, package, lockfile, or the generated bundle. Do not regenerate a different bundle.

## Data and interface shapes

No public or internal runtime shape changes. The only production export/touchpoint change is none. Test-only Schema decoding of `package.json` reads existing `dependencies` and `devDependencies` string maps. Spec status metadata changes from draft to active for review-3 and active to superseded for review-2 after the passing check.

## Test cases

Tests 1 through 18, 24, and 26 through 28 remain exactly as pinned in `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` and must keep passing. Tests 19 and 29 are updated as follows.

19. **Test 19 docs, package, lockfile, and status pins (updated for review-3 and R12-4).** Keep all existing docs, scenario, TODO, right-size, traceability, catalog, skill-line, workspace, ADR, lockfile, and status pins, with these exact changes:
    - Decode `package.json` with `Schema.fromJsonString` as in the code touchpoint above and assert `packageJson.devDependencies.minimatch === "11.0.18"` and `Object.keys(packageJson.dependencies)` contains neither `"minimatch"` nor `"picomatch"`.
    - Assert review-2 frontmatter contains `status: superseded` and `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md`, and does not contain lowercase `supersedes:`.
    - Assert review-3 frontmatter contains `status: active` and `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` and does not contain lowercase `supersedes:`.
    - Keep review-1 and parser spec/plans superseded assertions, glob plan active, review-4 superseded, review-5 abandoned, ADR pins, exact config/checklist wording, and workspace exclusion assertions unchanged.
29. **Test 29 hard caps, pathological inputs, dense/deep scaling, and exact boundaries (updated for R12-1 through R12-3).**
    - Source guards: assert source contains `if (pattern.length > uiGlobMaxPatternLength) return () => false;`, `if (braceAlternatives > uiGlobMaxBraceAlternatives) return undefined;`, and `if (normalized.length * braceAlternatives > uiGlobMaxBraceExpandedChars) return undefined;` in addition to existing matcher, path, normalized, and globstar source assertions.
    - Pattern length and accepted config: `matchesUiGlob("a".repeat(1024), "a".repeat(1024)) === true`; discriminating over-cap call `matchesUiGlob("a", "*".repeat(1025)) === false`; accepted exact 1024-character entries for `sources`, `stories`, `ignore`, and `primitives.paths` via `parseUiAuditConfig` returning the 1024-character string in the matching parsed array; 1025-character entries rejected for all four keys with exact `${item.key} contains an invalid entry`.
    - Over-cap explicit config: auditUi with `bad.md` containing the 1025-character `sources` entry returns `outcome: "blocked"`, `blockedReason: "config-content-invalid"`, exactly one finding equal to `{ evidence: "config=bad.md; error=sources contains an invalid entry", id: "F1", location: "bad.md", severity: "medium", summary: "ui/config: Invalid config at bad.md: sources contains an invalid entry. Fix bad.md and rerun." }`, and `config` check equal to `{ evidence: "invalid config: sources contains an invalid entry", id: "config", status: "fail" }`.
    - Path and normalized length: keep 4096 true, 4097 false under 500 ms, normalized 2048 boundary, and guard source pins.
    - Brace caps under 1000 ms: keep `"b".repeat(6)` against `"{a,b}".repeat(6)` true, near-cap length 1024 and match true, discriminating `matchesUiGlob("a".repeat(7), "{a,b}".repeat(7)) === false`, and discriminating `matchesUiGlob("b".repeat(6) + "[".repeat(994), "{a,b}".repeat(6) + "[".repeat(994)) === false`; wrap the group in `braceStart` and assert elapsed under 1000 ms.
    - Globstar: keep n 200/201 true and 202/204 false, n 205 pattern-cap false, and under-500 ms timer.
    - Pathological: keep three calls (`*[` repeated 500, `*[` repeated 5000, `{a,}**` repeated 100) under 500 ms; assert 1026-character bypass false under 200 ms and 1043-character bypass false under 200 ms with separate timers.
    - Long literal: pattern `"*" + "a".repeat(1000) + "*b"` and path `"a".repeat(4092) + "xb"` match true under 1000 ms; 4097-character path false under 100 ms with separate timer.
    - Dense/deep scaling: keep 400 dense matcher calls under 500 ms, repeated `*a` false under 500 ms, deep 200-segment match under 500 ms.
    - End-to-end production scan (R12-1): same 400-file deep-path fixture and config, run through `yield* live(auditUi({ root: scanRoot, skillVersion: "sha256:test", today: "2026-12-31" }))` with no FileSystem override, assert `ui.files_scanned === 400` and elapsed under 3000 ms. No `liveWithFileSystem`, test `lstat` override, or `File.Stat` construction remains in Test 29. The test must fail against the pre-fix review-2 test semantics only for the updated explicit assertions and pass without any production source edit.

Tests-first expectation for this test-only revision: update `audit-ui.test.ts` before any production or metadata action. Write the updated Test 29 first and observe that the production `live(auditUi(...))` scan exceeds the old review-2 1500 ms bound (round 12 measured 1761 to 1827 ms in-process), while the new 3000 ms bound passes on unchanged production code. R12-2 and R12-3 assertions correct regression coverage for already-implemented behavior, so they pass on the correct current source and fail if their targeted guard or behavior is removed; R12-3 guard discrimination was verified by probes showing raw Minimatch accepts `"*".repeat(1025)`, `"{a,b}".repeat(7)`, and the bracket-bearing path while normalized hard-capped `matchesUiGlob` returns false. Test 19 fails until review-3 frontmatter is active and review-2 frontmatter is superseded. No production source is changed in this revision.

## Verification commands

Run from `.worktrees/feat/72-audit-ui` on branch `feat/72-audit-ui`:

- `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot` (record tests-first assertion mismatch and final passing count)
- `pnpm dev build` (confirm bundle regenerates with no diff)
- `pnpm dev validate`
- `pnpm dev catalog --write` then `pnpm dev catalog --check`
- `VITEST_MAX_WORKERS=2 pnpm check` (record exact command in implement report)
- `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui` (ok true, 0 findings)
- Isolated copied bundle check without `node_modules`
- Ten temporary-copy fixture dry runs across eight eval scenarios in `evals/audit-ui/scenarios.json` with decoded reports and cleanup; no source edits
- `git status --porcelain` (clean)
- Optional `git merge-tree --write-tree HEAD origin/main` (exit 0; stop if conflict)

Expected baseline before implementation: 79 targeted audit-ui tests pass at code head `f469c082ea0732ab83655af441b8251d6ca28f17`; source and tests unchanged across docs-only commits after it. Production path resolution and bundle must remain byte-identical. Do not run target repository commands.

## Docs and generated updates

No current-state doc, reference doc, package, lockfile, or generated bundle updates. After the review-3 spec challenge passes, change only the frontmatter status of `docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md` to `superseded`, set review-3 frontmatter to `status: active`, and commit the review-3 spec, its write-spec report, and its challenge report locally. Keep `SKILL.md`, `TODO.md`, `src/core/right-size.test.ts`, `src/core/sdlc-traceability.test.ts`, `evals/audit-ui/scenarios.json`, `README.md`, `site/src/generated/skills.json`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, and `skills/sdlc/audit-ui/scripts/audit-ui.mjs` unchanged. Keep all old dated spec bodies immutable.

## Rollback and stop points

- Rollback: revert test-only changes in `audit-ui.test.ts`, restore review-2 and review-3 spec frontmatter statuses via a recorded stage decision, and remove the review-3 spec, report, and checker report if abandoned. No production code, package, lockfile, bundle, or data migration to revert.
- Stop and return to planning if any fix requires changing production path resolution, caps, parser, config validation, public contracts, or docs; if the measured production bound of 3000 ms fails on the pinned fixture after rerunning with `VITEST_MAX_WORKERS=2`; if a discriminating cap assertion cannot be made to flip on guard removal; or if checks, self-audit, build, catalog, isolated bundle, or fixture dry runs fail requiring behavior decisions. Do not push, open PR, merge, deploy, or close ticket in this stage.

## Open gaps

None.
