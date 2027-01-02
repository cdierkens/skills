---
title: Stabilize audit-ui CI timing and carry ticket 72 to release
status: active
date: 2027-01-01
Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md
---

# Stabilize audit-ui CI timing and carry ticket 72 to release

## Ticket

GitHub issue #75: https://github.com/cdierkens/skills/issues/75. Worktree branch `fix/75-audit-ui-ci-timing`, path `.worktrees/fix/75-audit-ui-ci-timing`. Source artifact: `docs/reports/release-change-ticket-72.report.json` (outcome `fail`, recommendation `escalate`, finding R-1).

Problem: ticket #72 and PR #74 contain the approved parser-backed `audit-ui` skill, scanner, tests, docs, and ADRs, but CI run 53226850341 failed twice on `audit-ui` timing assertions, so release stopped before merge, deploy, and readback. Ticket #72's stage record is at `release` and `release` records reject backward transitions. The release report records the failures at `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts:1583` (1293 ms and 2549 ms against 1200 ms), `:4026` (165865 ms and 295800 ms against 1000 ms), and `:4940` (4398 ms against 3000 ms on attempt 2). Repeated retries or gate bypasses are not acceptable.

Intended outcome: a successor ticket carries the `audit-ui` branch and all #72 approved behavior to release through the normal stage chain; the Node 24 production slow path in `countColorLiterals` is fixed and regression-tested; and `audit-ui` timing coverage stays meaningful but becomes CI-stable through code-unit scanning, CPU-time measurement, smaller resource-safe fixtures, and calibrated budgets rather than repeated bound increases.

Human decision recorded on ticket #75 (2027-01-01): the human said "Yes fix it" and directed a real fix for the CI timing problem with no bypassing gates, no force merge, no hidden stage-record edits, and no `no-ticket` track. The successor ticket is the compliant route because #72 cannot move backward from `release`; #72 remains an immutable historical record and PR #74 is superseded at release.

Preserved by reference from #72, with bodies unchanged:

- Plan `docs/plans/2026-12-31-audit-ui.md` (status active) for non-scanner v1 behavior.
- Plan `docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` (status active) for parser-backed scanning and hard-capped normalized bundled minimatch. This plan supersedes only that plan's timing-test policy and carries its body and prior plans in `docs/plans/2027-01-01-audit-ui-scanner-simplification.md` and `docs/plans/2027-01-01-audit-ui-parser-scanner.md` forward unchanged. After this plan is approved active, only the glob plan's frontmatter status changes to `superseded`.
- Spec `docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md` (status active) for scanner contracts and tests, with prior review-fix revisions in `docs/specs/2026-12-31-audit-ui-*.md` and `docs/specs/2027-01-01-audit-ui-parser-scanner*.md`. The successor spec carries scanner behavior unchanged except the timing tests and `countColorLiterals` implementation described here.
- ADRs `docs/adr/0026-ui-health-audit.md` (accepted), `docs/adr/0027-parser-backed-ui-audit-scanner.md` (superseded in part by 0028), and `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md` (accepted).
- #72 review and validation evidence: round 13 review report `docs/reports/review-change-ticket-72-audit-ui-round-13.report.json` (pass/proceed, confidence 92) and validation report `docs/reports/verify-change-ticket-72-audit-ui.report.json` (pass/proceed, confidence 93).

Branch continuation: the successor branch was created with `pnpm dev worktree --create fix/75-audit-ui-ci-timing`, then reset to `feat/72-audit-ui` head `67d1086` so it carries all #72 code, docs, plan/spec history, reports, and the two local release-evidence commits `a94d303` and `67d1086` on top of PR #74 head `bb3f9d5`. The successor PR references only #75 (no second current-repo ticket reference), so `pnpm dev sdlc check --pr` resolves #75's release-stage record. PR #74 stays open at `bb3f9d5` until release approval and closes with a link to the successor PR as part of the release slice.

Done criteria:

- The successor ticket passes plan, spec, implement, review, validate, and release gates through `pnpm dev sdlc record` with approved artifacts and fresh passing checks.
- `countColorLiterals` preserves exact output on all existing fixtures while using a Node 24 safe linear scan, and a regression test fails on the old implementation on supported Node 24 (`>=24.11.1`, including CI-resolved `24.24.0`) and passes on the fix.
- Every `audit-ui` timing assertion uses CPU-time measurement with calibrated headroom and resource-safe fixtures, and the suite passes on supported Node 24 (`24.24.0`) and Node 26, including under parallel test-file load.
- `pnpm check`, `pnpm dev build`, `pnpm dev validate`, catalog check, the `audit-ui` self-audit, and all fixture dry runs pass; the committed bundle and generated files are current.
- A new PR referencing #75 passes required CI and the SDLC PR gate, merges through normal branch protection, deploys under `docs/agents/release.md`, and completes live readback and release records without touching #72's hidden stage record.

## Scope and non-goals

In scope:

- Replace `countColorLiterals` in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` with a UTF-16 code-unit and `indexOf` scan that removes the Node 24 slow path while preserving exact metric semantics.
- Regenerate the committed skill bundle `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`.
- Replace wall-clock `Date.now()` timing assertions in `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` with a per-thread CPU-time measurement helper, calibrated CPU budgets, smaller resource-safe fixtures, and separate focused tests where one case currently bundles several fixtures.
- Keep the production deep-path scan test on real `NodeServices.layer` with no `lstat` shim, while reducing its file count at 200-segment depth so it does not make roughly 80,000 path-segment `lstat` calls.
- Add regression coverage for the Node 24 color-literal tier-up slow path and keep existing metric and boundary assertions.
- Write successor spec, review, validation, release-readiness, release, and follow-up artifacts through the normal stages; open a successor PR referencing only #75; close PR #74 after release approval; complete release completion and worktree cleanup for the successor worktree.
- Record the #72 disposition and old worktree as a follow-up candidate for the human after successor release instead of mutating #72 history.

Non-goals:

- Changing scanner public behavior, CLI arguments, config parsing, glob syntax or caps, metrics, finding rules, artifact paths, report schema, blocked reasons, outcomes, human review rules, or parser packages.
- Rewriting production path resolution in `src/core/canonical-path.ts` or anywhere else; the prior 2027-01-01 human timing-policy decision kept production path resolution unchanged.
- Weakening CI workflow, removing tests, adding retries or skips, using `no-ticket`, bypassing branch protection, force merging, or moving #72 backward or editing its hidden stage record.
- Raising bounds alone without fixing the production slow path or reducing fixture cost.
- Changing site UI, page source, deploy config, release contract, runtime dependencies, or devDependencies.
- Rewriting active, superseded, shipped, or abandoned dated plans, specs, reports, or ADR bodies.

## Behavior and systems model

The `audit-ui` scan path is unchanged: CLI/config validation, contained walk, parse-only TypeScript and Vue analysis, metric extraction, findings, artifacts, and reporting keep their contracts. Only the internal static color literal counter and the test timing harness change.

`countColorLiterals` behavior that must stay exact:

- Count `#rgb`, `#rgba`, `#rrggbb`, and `#rrggbbaa` runs beginning with `#` when the run has exactly 3, 4, 6, or 8 hex digits and the next character is end of string or not an ASCII word character (`[A-Za-z0-9_]`). Index advances past the hex run when longer than one character, otherwise by one.
- While no unclosed color function has been seen, count `rgb(`, `rgba(`, `hsl(`, and `hsla(` case-insensitively when at index 0 or preceded by a non-word character and followed later by `)`. Advance past the closing `)`.
- When a matched color function prefix has no later `)`, set the unclosed flag and continue scanning only for later `#` hex colors; later color functions are not counted. This matches the R9-6 mixed-value fixture expectations.
- The rewrite uses `charCodeAt` and `indexOf` (or equivalent code-unit operations) and no per-character regex test or single-character string indexing in the long scan loop; `isHexDigit` and `isWordChar` helpers are replaced by code-unit predicates if they become unused.

Timing tests move from wall clock to CPU work:

- `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` currently has 33 `Date.now()` timing assertions at lines 1543, 1583, 1602, 1618, 1641, 2175, 2562, 2595, 3815, 4026, 4046, 4131, 4145, 4152, 4188, 4397, 4412, 4513, 4534, 4709, 4724, 4828, 4846, 4863, 4869, 4874, 4879, 4887, 4890, 4902, 4908, 4916, and 4940 (line 1541 is the matching `Date.now()` start read for line 1543). All timing assertions use a shared helper that measures per-thread CPU time with `process.threadCpuUsage()` (available on supported Node 24 and Node 26), not elapsed wall clock or process-wide CPU. Wall-clock descheduling from parallel test files on shared runners is excluded; the existing Vitest 60-second test timeout remains a catastrophic wall-clock guard.
- Each CPU budget is calibrated from measured quiet CPU time with wide headroom recorded in the successor spec and implementation report. Pure in-process helper and matcher checks get large multiplicative headroom; filesystem scan checks get calibrated headroom on supported Node 24 (`24.24.0`), Node 26, local macOS, and CI Linux. The implementation report records `node --version` for every measurement. Budgets are not increased to mask a still-slow path: the old Node 24 color path is roughly 1,000 times slower than the fix and is caught by both the regression test and normal budgets.
- Fixture sizes are reduced where cost was dominated by oversized inputs, and grouped cases split so a failure reports one fixture. `scans large inputs within bounded time` (line 1566) becomes separate cases with smaller `as` assertions, import lines, quote escapes, and prop members that still assert exact metric counts and still catch superlinear scanning; target fixture sizes are roughly one quarter of current sizes, pinned exactly in the successor spec after measurement. `keeps R9-6 mixed color counting...` (line 4005) keeps the exact mixed counts and adds a dedicated tier-up regression over the 80,000-repeat color fixture with repeated calls so Node 24 optimizes the helper as it does in CI.
- The deep-path production scan in `enforces hard glob caps, boundaries, and dense/deep scaling` keeps its 200/201 true and 202/204 false globstar boundary checks and its 400-call dense pure-matcher loop as pure matcher checks, but the filesystem scan fixture uses a small number of files at 200-segment depth (single digits, pinned exactly in the spec after measurement) instead of 400 files. It still runs through `live(auditUi(...))` with `NodeServices.layer`, asserts exact `ui.files_scanned`, and catches deep-path production resolution regressions without about 80,000 segment stat calls.
- The `handles large flat props alias without spread overflow` fixture (125,000 members) keeps enough members to prove no spread overflow; its timing assertions become CPU-time assertions and its size changes only if measurement shows it is needed, pinned in the spec.

Release behavior follows `docs/agents/release.md`: `pnpm check`, PR checks plus `pnpm dev sdlc check --pr`, normal merge through branch protection, deploy `pnpm exec alchemy deploy --stage prod --yes` only after explicit release approval, readback of all seven live pages plus changed diagram assets, release completion record from main, worktree cleanup, and one-business-day follow-up. Failure before merge stops release with a report and no retry without a new human decision.

Failure and recovery paths:

- On Node 24, missing the color fix leaves the 17-second-per-call slow path at 320 KB and 70-second-per-call at 640 KB, so the new tier-up test fails on CPU time; with the code-unit rewrite it stays in single-digit milliseconds.
- If a CPU-time budget fails on CI, the failure output names the measured CPU time and budget; stop and investigate whether a real regression or calibration issue exists instead of raising the bound blindly. A calibration change requires measured before/after values in the report and still keeps the Node 24 slow-path margin.
- If `process.threadCpuUsage()` is unavailable or inaccurate in a Vitest worker environment, stop and report rather than silently falling back to wall clock.
- If the successor PR's SDLC gate fails because the PR mentions more than one ticket, remove the extra reference so only #75 remains; if the gate reports stale review or validation heads, fix only through the respective stage record and evidence-only report delta.
- If CI fails again on a different audit-ui test, stop release, record the failure and report, and return a decision overview; do not rerun blindly.
- If release fails-partway, follow `docs/agents/release.md` rollback only after checking the contract and human approval.

## Approach and tradeoffs

Chosen approach has three parts:

1. Fix the production slow path in `countColorLiterals` by scanning code units rather than per-character strings and regex classifiers. Diagnostic local reproduction on Node v24.8.0 (below the `>=24.11.1` engine floor) shows the current helper takes 0.7 to 1.2 ms for calls 1 to 3 on a 320 KB input, then 17,013 to 17,102 ms per call; a `charCodeAt` and `indexOf` variant stays at 1.2 to 4.9 ms. At 640 KB the current helper reaches about 71,600 ms per call on Node v24.8.0 even though Node v26.5.0 stays at 6 to 11 ms. CI runs the supported Node v24.24.0 from `setup-node@v7` (`node-version: 24`) and failed the same fixtures at 165865/295800 ms, confirming the slow path on the CI Node 24 build. Acceptance and regression proof use supported Node 24 (`>=24.11.1`, CI-resolved `24.24.0`), with local v24.8.0 kept only as supporting diagnosis. This is a production runtime defect on a supported Node version, not only a test flake, so raising test bounds would hide a real user-facing slowdown.
2. Replace wall-clock assertions in `audit-ui.test.ts` with per-thread CPU-time budgets and make fixtures resource-safe. Wall clock on shared 4-vCPU CI runners includes descheduling from 39 parallel test files; attempt 2 doubled the 1200 ms fixture to 2549 ms and pushed the already-sensitive deep-path scan from a quiet 1678 to 1948 ms range to 4398 ms (R13-1 predicted this). CPU time measures the work this process actually does, so parallel file contention does not consume the budget while real algorithmic or JIT regressions do.
3. Carry #72's work through a successor ticket instead of mutating #72's release-stage record. #72's approved plan, spec, ADRs, reviews, and release report stay linked as the design and evidence history; the successor handles only the timing stabilization and compliant release continuation.

Main tradeoffs and risks:

- CPU time does not measure wall-clock waits such as filesystem blocking or scheduling starvation. The remaining tests exercise mostly CPU work, keep the 60-second Vitest timeout for hangs, and keep production deep-path coverage on a small file count. Filesystem I/O slowness is covered by correctness assertions and the release smoke, not by tight wall-clock budgets.
- CPU time still varies with CPU model, JIT tiering, and platform system-call accounting. Budgets keep wide measured headroom and are calibrated on Node 24 and 26 and local macOS plus Linux CI; the implementation report records measurements.
- Reducing the deep-path scan from 400 files to single digits reduces one scale test's raw file count. The 400-call dense matcher test, 200/201/202/204 globstar boundaries, and production NodeServices scan on 200-segment paths keep the matcher and path-resolution regression signals.
- The exact Node 24 V8 trigger is sensitive to Node patch and helper shape and call count; the regression test warms up repeated calls on the 80,000-repeat fixture and is verified to fail on the old code with supported Node 24.24.0 (CI-resolved version or matching local install) before the fix is accepted. Local v24.8.0 is below the engine floor and is diagnostic evidence only.
- Successor branch lineage includes #72's two local release-report commits, so the successor PR diff includes #72 evidence reports. That is intentional immutable evidence; the PR body references only #75 so the SDLC PR gate resolves one ticket.

Rejected alternatives:

- Retry PR #74 or raise the three failing bounds: rejected because R9-6 shows a real 10,000x production slowdown on Node 24, and tighter/looser wall-clock bounds remain runner-sensitive.
- Move #72 backward from release or edit its stage record: rejected by repo SDLC rules and explicit human direction.
- Merge without the required CI check or use `no-ticket`: rejected as gate bypassing.
- Rewrite production path resolution to make the 400-file deep-path scan faster: rejected for this fix because the prior human timing-policy decision kept production path resolution unchanged; test resource sizing and CPU measurement address the CI failure without changing production path semantics.
- Remove timing/scaling tests entirely: rejected because superlinear regressions and the Node 24 V8 slow path need regression coverage.
- Switch CI runner or change Vitest global worker configuration: rejected as broader repo policy change unrelated to the audit-ui fix; CPU-time measurement addresses contention locally per test.

## Decisions

- Human decision 2027-01-01 recorded on ticket #75: fix the CI timing problem for real and carry the work forward through a successor ticket without bypassing gates; preserve #72 history; PR #74 closure and release remain behind later human gates.
- Human decision 2027-01-01 carried forward from ticket #72: keep production path resolution unchanged and keep an end-to-end production scan assertion; this plan changes the test fixture cost and measurement method, not production path resolution.
- Agent decision (routine, recorded for visibility): rewrite `countColorLiterals` with UTF-16 code-unit and `indexOf` scanning and code-unit ASCII boundary predicates, preserving exact metric behavior.
- Agent decision (routine): use `process.threadCpuUsage()` CPU-time assertions for all `Date.now()` timing checks in `audit-ui.test.ts` and calibrate budgets with wide headroom instead of tuning wall-clock bounds.
- Agent decision (routine): split grouped timing cases and reduce oversized fixtures (`scans large inputs`, deep-path production scan) while preserving exact metric counts, globstar boundaries, and the 400-call dense matcher check.
- Agent decision (routine): successor branch `fix/75-audit-ui-ci-timing` carries `feat/72-audit-ui` head `67d1086`; new PR references only #75 and supersedes PR #74 which closes during the release slice after approval.
- Agent decision (routine): no new glossary term, ADR, or skill-reference doc change; `countColorLiterals` behavior and scanner contracts are unchanged. Regenerated bundle is required. Plan/spec/report artifacts are added; existing active plan/spec frontmatter statuses change only when superseded at activation.

## Rejected alternatives

See Approach and tradeoffs: retrying or raising bounds, moving #72 backward, bypassing gates, rewriting production path resolution, deleting scaling tests, and changing global CI or Vitest worker policy.

## Repo facts

- `src/skill-scripts/sdlc/audit-ui/audit-ui.ts:1262` defines `countColorLiterals`; `:1414` defines `isHexDigit`; `:1442` defines `isWordChar`. Both helpers are used only by `countColorLiterals`. Callers are `:2141`, `:2874`, `:2886`, `:2909`, and `:2921`. `countArbitraryTokens` at `:1244` already uses `indexOf`; `stripComments` at `:1840` runs only for story state matching.
- Supported Node floor: `package.json` `engines.node` is `>=24.11.1`; `node --version` locally is v26.5.0 and local nvm also has v24.8.0, which is below the engine floor. CI run 53226850341 `actions/setup-node@v7` logs show cache path `/opt/hostedtoolcache/node/24.24.0/x64` and `node: v24.24.0` for `node-version: 24`. Local v24.8.0 timings are diagnostic only; implementation and acceptance must record supported Node 24.24.0 (or a local install of that exact version) and Node 26.
- Diagnostic local Node v24.8.0 measurements on 2027-01-01: `countColorLiterals` on `"rgb(".repeat(80000) + "#fff #000"` gave 0.6 to 1.2 ms for calls 1 to 3 and 17,013 to 17,102 ms for later calls; `parseAuditSource` on the 640 KB R9-6 fixture gave 6.4 to 11.6 ms for calls 1 to 3 and about 71,600 ms per call afterward. A `charCodeAt` and `indexOf` variant stayed at 1.2 to 4.9 ms per call on Node v24.8.0; Node v26.5.0 stayed at 0.7 to 1.9 ms for the helper and 6.3 to 11.5 ms for the fixture. CI Node v24.24.0 logs show the R9-6 fixture at 165865 ms and 295800 ms, confirming the slow path on the CI-resolved supported Node 24 build.
- `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` has 33 `Date.now()` timing assertions listed in Behavior and systems model. Key failing tests: `scans large inputs within bounded time` at `:1566` with fixtures of 80,000 `as` lines, 200,000 imports, 40,000 escaped quotes, and 8,000 prop members; `keeps R9-6 mixed color counting after unclosed color functions` at `:4005` with 160,000 repeated prefixes for TSX and Vue; `enforces hard glob caps, boundaries, and dense/deep scaling` at `:4735` with 400 files at 200-segment depth and a `Date.now() - scanStart < 3000` at `:4940`. `handles large flat props alias without spread overflow` at `:4699` uses 125,000 prop members.
- Local Node v26.5.0 baseline: `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=verbose` passed 79 of 79 tests in 11.71s; the CI-failing tests passed there (`scans large inputs` 2133 ms, R9-6 15 ms, glob caps 1955 ms).
- `.github/workflows/ci.yml` runs on `ubuntu-latest` with `actions/setup-node@v7` `node-version: 24` (resolved to v24.24.0 in run 53226850341), `pnpm install --frozen-lockfile`, `pnpm check`, and for pull requests `pnpm dev sdlc check --pr <number>`. `vitest.config.ts` sets `testTimeout: 60000` and no worker limits.
- Ticket #72 stage record: stage `release`, blocked, plan/spec/implement/review/validate and release-readiness gates pass, release-completion and follow-up not reached, PR #74 open at `bb3f9d5677cdb637379a32592c916a1eece1d00d`, mergeable `MERGEABLE`, merge state `BLOCKED`. Local `feat/72-audit-ui` is at `67d1086`, two local evidence commits ahead of origin.
- Release report `docs/reports/release-change-ticket-72.report.json` outcome `fail`, recommendation `escalate`, confidence 25, finding R-1 high on PR #74 CI timing failures. Review round 13 report `docs/reports/review-change-ticket-72-audit-ui-round-13.report.json` pass/proceed confidence 92 with advisory R13-1; validation report `docs/reports/verify-change-ticket-72-audit-ui.report.json` pass/proceed confidence 93 with V-1 matching R13-1.
- Ticket #75 stage record created at `plan` with branch `fix/75-audit-ui-ci-timing` and worktree `.worktrees/fix/75-audit-ui-ci-timing`; worktree is at `67d1086` with dependencies installed.
- `docs/agents/release.md` release contract: `pnpm check`, deploy `pnpm exec alchemy deploy --stage prod --yes` after approval, merge to `main`, seven-page readback plus changed diagram assets, `pnpm dev sdlc record --ticket <n> --stage follow-up --release-report <path> --release-commit <sha>`, then `pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>`, one-business-day follow-up window. Release records reject backward transitions (`docs/SDLC.md` stage record section).

## Planning lenses

**Lenses:** `None`. The change touches an internal scanner helper, test timing harness, and release continuation bookkeeping without UI components, public API or schema contracts, or data persistence surfaces.

## Slices

### Slice 1: Fix Node 24 color literal slow path and cover tier-up regression

- **Value:** Production `audit-ui` scans stay linear and fast on supported Node 24 instead of taking 17 to 70 seconds per long color fixture; a regression test catches the old helper.
- **Scope:** Rewrite `countColorLiterals` in `src/skill-scripts/sdlc/audit-ui/audit-ui.ts` using UTF-16 code-unit and `indexOf` scanning with exact existing semantics and code-unit ASCII predicates; remove now-unused string/regex char helpers. Add/adjust tests in `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` for exact hex, rgb/rgba/hsl/hsla, case-insensitive, word-boundary, unclosed-function, and mixed R9-6 counts, plus a Node 24 tier-up long-input regression with repeated calls and CPU-time bound. Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs` with `pnpm dev build`.
- **Behavior and failure paths:** Same outputs on all inputs. Unclosed color function still sets the unclosed flag and allows later hex counts while blocking later function counts. Long input no longer enters per-character regex and indexed string slow path. If helper shape still triggers the supported Node 24.24.0 slow path on 80,000 or 160,000 repeats, stop and revise inside the plan before spec or implementation; if old code does not fail the regression check under supported Node 24.24.0, adjust the fixture or warm-up inside this plan until it does.
- **Acceptance criteria:** Targeted `audit-ui` tests pass 100 percent on supported Node 24.24.0 (the CI-resolved version or a local install of that exact version) and Node 26; regression test fails against `countColorLiterals` at `67d1086` on supported Node 24.24.0 (CI run or matching local build; local v24.8.0 reproduced the 17,000+ ms late-call slow path but is below the `>=24.11.1` floor and is diagnostic only) and passes on the rewrite under 10 ms local per call with budget headroom on supported Node 24.24.0; `countColorLiterals` output matches old behavior on existing and new edge fixtures; committed bundle regenerated and isolated bundle check passes; no public contract, metric, or finding change.
- **Verification:** Record `node --version` in the implementation report. Run targeted `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` with supported Node 24.24.0 (matching CI; install that version or use a CI job if local only has v24.8.0 and v26.5.0) and Node 26; run the Node 24.24.0 probe for repeated calls on `"rgb(".repeat(80000)` and `repeat(160000)` against old and fixed code; `pnpm dev build`; `git diff --exit-code -- skills/sdlc/audit-ui/scripts/audit-ui.mjs` after build at commit time or assert regenerated bundle clean.
- **Docs updates:** Regenerate `skills/sdlc/audit-ui/scripts/audit-ui.mjs`; add successor plan report and stage evidence. No skill or reference doc changes.
- **Depends on:** Preserved #72 scanner plans, spec, and ADRs by reference.
- **Rollback or stop:** Revert `audit-ui.ts`, test changes, and generated bundle to `67d1086` and rerun targeted tests. Stop if any behavior changes, if CPU-time helper is unavailable, or if Node 24 slow path cannot be removed without changing public behavior.

### Slice 2: Convert audit-ui timing checks to calibrated CPU work with resource-safe fixtures

- **Value:** The full `audit-ui` suite passes reliably on shared Node 24 CI while still catching algorithmic, parser, glob, and scanner scaling regressions.
- **Scope:** Add a test-local CPU-time measurement helper using `process.threadCpuUsage()`; convert all 33 `Date.now()` timing assertions in `audit-ui.test.ts` to CPU-time budgets; split `scans large inputs within bounded time` into separate fixtures with reduced target sizes about one quarter of current and keep exact metric assertions; convert R9-6 and other helper timing to CPU budgets; keep deep-path production scan through `live(auditUi(...))` with no `lstat` shim but reduce scan fixture to single-digit files at 200-segment depth while keeping 400-call dense matcher loop and globstar boundary assertions separate; keep 125,000-member flat props fixture for spread-overflow coverage with CPU budgets; document measured quiet CPU times on supported Node 24.24.0, Node 26, macOS, and CI Linux and headroom in successor spec and implementation report, including exact `node --version` values.
- **Behavior and failure paths:** No scanner behavior change. Timing failures report measured CPU time against pinned budget. Calibration uses measured values, not guesses; budgets must retain large margin over fixed code while failing the old Node 24 slow path and any superlinear regression. If any budget cannot be met with wide headroom without removing meaningful coverage, stop and return to planning with measurements instead of loosening further.
- **Acceptance criteria:** All timing assertions in `audit-ui.test.ts` no longer use `Date.now()`; a source assertion pins `process.threadCpuUsage` helper use and absence of wall-clock timing assertions; `audit-ui` tests pass repeatedly on supported Node 24.24.0 and Node 26, including under concurrent CPU load and normal parallel `pnpm check`; fixture sizes are resource-safe and exact `ui.*` counts and glob boundaries remain asserted; no CI workflow, Vitest config, or production source change beyond Slice 1; measurements on supported Node 24.24.0 and Node 26 and budgets recorded.
- **Verification:** `pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot` on supported Node 24.24.0 (CI-resolved version or matching local install) and Node 26; targeted suite under concurrent CPU load probe to confirm CPU-time budgets remain stable while wall-clock would vary; `VITEST_MAX_WORKERS=2 pnpm check` on supported Node 24.24.0; `pnpm dev build`; self-audit; ten fixture dry runs as in prior #72 validation.
- **Docs updates:** Successor spec, implementation report, validation evidence with measured CPU budgets. No committed skill docs or bundle change from Slice 2.
- **Depends on:** Slice 1.
- **Rollback or stop:** Revert test changes to Slice 1 state and rerun targeted tests. Stop if CPU measurement needs a Node feature unavailable on Node 24, if fixture reduction removes a required regression signal, or if production path-resolution changes appear necessary.

### Slice 3: Carry the audit-ui work through successor review, validation, release, and follow-up

- **Value:** The `audit-ui` skill and tests reach `main` and production through normal gates with a green Node 24 CI check, verified readback, and clean ticket records.
- **Scope:** Write and approve successor spec for Slices 1 and 2, implement tests-first, run review-change and verify-change on the successor branch, produce release-readiness challenge `ticket-75`, stop for explicit release approval, open a PR referencing only #75 from `fix/75-audit-ui-ci-timing`, let CI run `pnpm check` and `pnpm dev sdlc check --pr`, merge through branch protection, close superseded PR #74 with successor link after approval, run `pnpm check` on main, deploy `pnpm exec alchemy deploy --stage prod --yes`, read back seven live pages and changed diagram assets, record release completion from main, remove successor worktree with `pnpm dev worktree --remove`, run production follow-up, and close #75 when follow-up passes. Leave #72 blocked historical record and old worktree untouched except follow-up candidate for disposition.
- **Behavior and failure paths:** Any failing gate stops the next action; no merge/deploy before release approval; no retry after CI failure without new human decision; release failure follows release contract and human decision; partial deletion or failed readback sets `cleanup-pending` evidence as contract requires; PR body contains only #75 ticket reference so SDLC PR gate resolves one ticket; #72 hidden stage record is never edited.
- **Acceptance criteria:** Successor plan/spec active with passing fresh checks and approvals; implement gate pass at code head; review pass/proceed confidence at or above 80 with no missing audits; validation pass/proceed with acceptance criteria mapped and manual QA resolved; release-readiness pass/proceed; explicit human release approval; new PR green on required CI including `Sdlc gate`; merge commit recorded; deploy success and seven pages plus changed diagram assets read back; release report pass/proceed; release completion recorded with cleanup head; successor worktree removed; production follow-up report pass and #75 closed as rules allow; #72 record unchanged.
- **Verification:** `pnpm check`; `pnpm dev build`; `pnpm dev validate`; `pnpm dev catalog --check`; `pnpm check:generated`; `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui`; temporary-copy fixture dry runs; `gh pr checks <new-pr>`; `pnpm dev sdlc check --pr <new-pr>`; post-merge `pnpm check`; `pnpm exec alchemy deploy --stage prod --yes`; `curl` seven pages and changed diagram assets per release contract; `pnpm dev sdlc record --ticket 75 --stage follow-up --release-report <path> --release-commit <sha>`; `pnpm dev worktree --remove fix/75-audit-ui-ci-timing --merged-head <heads.cleanup>`.
- **Docs updates:** Successor spec, plan/spec reports, review/validation reports, release-readiness report, release report, follow-up report, new PR and closure note on PR #74, ticket #75 readable gate records and stage state; at plan/spec activation only frontmatter status of superseded prior plan/spec changes.
- **Depends on:** Slices 1 and 2; preserved #72 plans, specs, ADRs, review, validation, and release report.
- **Rollback or stop:** Before merge, stop and revert local slices if gates fail; after merge/deploy failure, follow `docs/agents/release.md` rollback path only after explicit approval; never force merge, bypass checks, edit hidden stage record, or push/merge before release approval.

## Risks and stop points

- CPU-time measurement excludes wall-clock I/O waits; bounded by keeping mostly CPU tests, 60-second Vitest timeout, correctness assertions, and production deep-path scan coverage on a small file set. If a real blocking regression hides behind CPU time, the timeout and review/validation cover it.
- Platform and CPU-model variance in CPU time; bounded by calibrating on macOS and Linux CI with supported Node 24.24.0 and Node 26, wide headroom recorded in spec/report, and stopping if calibration cannot keep margin.
- Node 24 V8 trigger shape may change across patches; bounded by regression test that runs repeated calls on long fixture and verifies against old source on supported Node 24.24.0 (CI or matching local build) before acceptance, plus CI Node 24 run.
- Reducing deep-path scan fixture loses the 400-file raw count performance assertion; bounded by keeping 400-call dense matcher loop, globstar boundary assertions, and production NodeServices scan at 200-segment depth. Stop if review or validation finds a meaningful coverage gap.
- Successor branch includes #72 local report commits and all #72 history; bounded by PR body referencing only #75, fresh review/validation on successor head, and keeping #72 artifacts immutable.
- `#72`, PR #74, and the old worktree disposition remain open after successor release; tracked as follow-up candidate for explicit human disposition instead of mutating historical state.
- Stop points: fresh plan challenge check, human plan approval, successor spec check and approval, tests-first implementation, review gate, validation gate, release-readiness check, explicit release approval, CI green, merge, deploy, readback, release completion, cleanup, production follow-up.

## Open questions

None. The human decision to fix and carry forward is recorded; remaining choices are routine implementation and test-design decisions recorded above.
