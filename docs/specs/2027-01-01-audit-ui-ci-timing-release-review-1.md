---
title: Pin timing frontmatter negative assertion for audit-ui review round 1
status: active
date: 2027-01-01
Supersedes: docs/specs/2027-01-01-audit-ui-ci-timing-release.md
---

# Pin timing frontmatter negative assertion for audit-ui review round 1

## Source

- Ticket: #75
- Plan: `docs/plans/2027-01-01-audit-ui-ci-timing-release.md` (status active, approved by human on 2027-01-01)
- Plan check: `docs/reports/challenge-artifact-plan-2027-01-01-audit-ui-ci-timing-release-round-2.report.json` (pass/proceed, confidence 88, findings 0, audits missing 0)
- Active spec before this revision: `docs/specs/2027-01-01-audit-ui-ci-timing-release.md` (status active, approved by human on 2027-01-01; status changes to `superseded` in frontmatter only after this revision passes its fresh spec challenge; body unchanged)
- Review report: `docs/reports/review-change-ticket-75-audit-ui-ci-timing-release-round-1.report.json` (outcome partial, recommendation revise, confidence 91, accepted finding R1-1 low disposition fix, rejected finding F1)
- Prior implementation report: `docs/reports/implement-ticket-75-audit-ui-ci-timing-release.report.json` (pass/proceed, confidence 93, code head `44c5ccf4c2b6cc2a84cb801209228d13c09fe7ec`)
- Review-fix mode: R1-1 is a test-only spec conformance gap in one frontmatter pin. It stays inside the approved timing plan and active spec test case 10, changes no behavior, scope, production code, or public contract, and needs no new human approval. Rejected finding F1 is not addressed.
- ADRs unchanged: `docs/adr/0026-ui-health-audit.md`, `docs/adr/0027-parser-backed-ui-audit-scanner.md`, `docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md`

## Change summary

Add the missing lowercase `supersedes:` negative assertion to the timing plan frontmatter pin at `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts:3092-3096` and keep the active and superseded timing spec frontmatter pins consistent after this review-1 spec activates.

1. In `validates eval scenarios, skill docs, catalogs, and pinned updates`, after the timing plan `Supersedes` assertion at line 3096, add `expect(timingPlanFrontmatter).not.toContain("supersedes:");`. This closes accepted finding R1-1 and completes active spec test case 10 for the timing plan frontmatter.
2. Because activating this revision changes the prior timing spec frontmatter from `status: active` to `status: superseded` and makes this review-1 spec the active timing spec, update the timing spec pin at lines 3097-3106 and add the review-1 pin: the prior timing spec asserts `status: superseded`, `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md`, and no lowercase `supersedes:`; the new review-1 spec asserts `status: active`, `Supersedes: docs/specs/2027-01-01-audit-ui-ci-timing-release.md`, and no lowercase `supersedes:`.
3. After this revision passes its fresh spec challenge, set this review-1 spec frontmatter `status: active` and set `docs/specs/2027-01-01-audit-ui-ci-timing-release.md` frontmatter `status: superseded` only; neither dated body is rewritten.

No production source, bundle, fixture, budget, timing helper, scanner contract, metric, finding, artifact, report schema, outcome, dependency, CI workflow, Vitest config, skill reference doc, or ADR change. No other test assertion or fixture changes.

## Code touchpoints

Current line numbers verified at HEAD `82e57639163d251374d6becfe7e96c3857097c3b` (code head `44c5ccf4c2b6cc2a84cb801209228d13c09fe7ec`; `audit-ui.test.ts` sha256 `9620a7cf1b44b36194a748d2d59cc1ba3fac615c3044d2c2e51a2bca7666e20f`).

### `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts`

In `validates eval scenarios, skill docs, catalogs, and pinned updates`, replace lines 3088-3106 with the exact block below. Keep the surrounding parser plan/spec, ADR, and eval assertions unchanged.

```ts
      const timingPlan = readFileSync(
        join(process.cwd(), "docs/plans/2027-01-01-audit-ui-ci-timing-release.md"),
        "utf8",
      );
      const timingPlanFrontmatter = timingPlan.split("---")[1] ?? "";
      expect(timingPlanFrontmatter).toContain("status: active");
      expect(timingPlanFrontmatter).toContain(
        "Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md",
      );
      expect(timingPlanFrontmatter).not.toContain("supersedes:");
      const timingSpec = readFileSync(
        join(process.cwd(), "docs/specs/2027-01-01-audit-ui-ci-timing-release.md"),
        "utf8",
      );
      const timingSpecFrontmatter = timingSpec.split("---")[1] ?? "";
      expect(timingSpecFrontmatter).toContain("status: superseded");
      expect(timingSpecFrontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md",
      );
      expect(timingSpecFrontmatter).not.toContain("supersedes:");
      const timingReview1Spec = readFileSync(
        join(
          process.cwd(),
          "docs/specs/2027-01-01-audit-ui-ci-timing-release-review-1.md",
        ),
        "utf8",
      );
      const timingReview1Frontmatter = timingReview1Spec.split("---")[1] ?? "";
      expect(timingReview1Frontmatter).toContain("status: active");
      expect(timingReview1Frontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-ci-timing-release.md",
      );
      expect(timingReview1Frontmatter).not.toContain("supersedes:");
```

### Spec metadata

- `docs/specs/2027-01-01-audit-ui-ci-timing-release-review-1.md`: after the fresh spec challenge passes, set frontmatter `status: active`.
- `docs/specs/2027-01-01-audit-ui-ci-timing-release.md`: after the same fresh spec challenge pass, set frontmatter `status: superseded`; body unchanged.
- `docs/plans/2027-01-01-audit-ui-ci-timing-release.md`: stays `status: active`; no edit.

## Data and interface shapes

No data, interface, report, metric, config, finding, artifact, CLI, or public TypeScript shape changes. The change only strengthens test assertions over file frontmatter text.

## Test cases

1. **Timing plan frontmatter negative lowercase assertion (R1-1).** In `validates eval scenarios, skill docs, catalogs, and pinned updates`, after line 3096 add `expect(timingPlanFrontmatter).not.toContain("supersedes:");`. This proves the timing plan frontmatter has no lowercase `supersedes:` key in addition to the existing `status: active` and exact uppercase `Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md` assertions. It passes on the current timing plan frontmatter, which contains neither lowercase `supersedes:` nor an extra lowercase key, so it is a pin strengthening rather than a failing-before test; it fails if a duplicate or extra lowercase `supersedes:` line is added to that frontmatter. Verify the discrimination in a temporary scratch copy with an added lowercase `supersedes:` line if useful; do not modify tracked dated records.
2. **Timing spec superseded and review-1 active pins.** Update the prior timing spec assertions to require `status: superseded`, exact uppercase `Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md`, and no lowercase `supersedes:`; add a read of `docs/specs/2027-01-01-audit-ui-ci-timing-release-review-1.md` asserting `status: active`, exact uppercase `Supersedes: docs/specs/2027-01-01-audit-ui-ci-timing-release.md`, and no lowercase `supersedes:`. This pin passes at implementation start after review-1 activation and fails if either spec status is wrong, the exact `Supersedes` scalar changes, or a lowercase `supersedes:` line appears. Keep all existing parser plan/spec, ADR, and eval assertions unchanged.
3. **Existing audit-ui behavior unchanged.** All 85 existing tests in `src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts` continue to pass, including CPU timing budgets, color-literal edge tests, tier-up regression, timing-policy source assertions, and all other pinned frontmatter checks.

## Verification commands

Run with Node 26.5.0 and supported Node 24.24.0 and record `node --version` for each run.

```bash
node --version
pnpm exec vitest run src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts --reporter=dot
pnpm dev build
git diff --exit-code -- skills/sdlc/audit-ui/scripts/audit-ui.mjs
VITEST_MAX_WORKERS=2 pnpm check
pnpm dev validate
pnpm dev catalog --check
pnpm check:generated
node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui
git merge-tree --write-tree HEAD origin/main
```

- Targeted `audit-ui` tests pass all 85 tests on Node 26.5.0 and Node 24.24.0.
- `pnpm dev build` exits 0 and `git diff --exit-code -- skills/sdlc/audit-ui/scripts/audit-ui.mjs` exits 0 because the change is test-only.
- `VITEST_MAX_WORKERS=2 pnpm check` passes lint, typecheck, site typecheck, docs build, full tests including the rule test, build, validate, catalog check, and generated freshness.
- `pnpm dev validate`, `pnpm dev catalog --check`, and `pnpm check:generated` exit 0.
- `node skills/meta/audit-skills/scripts/audit-skills.mjs --root . --skill audit-ui` returns `ok: true` with 0 failed checks and 0 findings.
- Isolated bundle check: copy `skills/sdlc/audit-ui` to a temporary directory with no `node_modules` and run the committed bundle on a healthy fixture; expect exit 0 with pass/proceed and only `node:` builtin imports, matching the round 1 review's isolated bundle evidence.
- Fixture dry runs: run all ten fixture cases across the eight `evals/audit-ui/scenarios.json` scenarios in temporary copies as in `docs/reports/verify-change-ticket-72-audit-ui.report.json`, verifying expected outcomes, exits, redaction, decoded reports, and unchanged source/config hashes, then remove temporary directories.
- `git merge-tree --write-tree HEAD origin/main` exits 0.
- Record results in `docs/reports/implement-ticket-75-audit-ui-ci-timing-release-review-1.report.json`.

## Docs and generated updates

- `docs/specs/2027-01-01-audit-ui-ci-timing-release-review-1.md`: set `status: active` after the fresh spec challenge passes.
- `docs/specs/2027-01-01-audit-ui-ci-timing-release.md`: set frontmatter `status: superseded` only after the same pass; body unchanged.
- Add `docs/reports/write-spec-2027-01-01-audit-ui-ci-timing-release-review-1.report.json` and `docs/reports/challenge-artifact-spec-2027-01-01-audit-ui-ci-timing-release-review-1-round-1.report.json` (or the next fresh round for that key).
- Add `docs/reports/implement-ticket-75-audit-ui-ci-timing-release-review-1.report.json` after implementation and update ticket #75 readable gate records and stage records through `pnpm dev sdlc record`.
- Do not regenerate or edit `skills/sdlc/audit-ui/scripts/audit-ui.mjs` by hand; no bundle change is expected and `pnpm dev build` must leave it clean.
- Do not edit prior active, superseded, review, implementation, or ticket #72 reports, skill docs, eval scenarios, ADRs, GLOSSARY.md, README.md, package.json, pnpm-lock.yaml, or CI/Vitest config.

## Rollback and stop points

- Rollback for implementation: revert the `audit-ui.test.ts` assertion change to HEAD `82e5763` and rerun targeted tests on Node 24.24.0 and Node 26.5.0. Spec activation metadata for this revision and the prior timing spec is separate and follows the review-fix records.
- Stop and route to `write-plan` or the human if the fix requires changing any assertion or file beyond the exact `audit-ui.test.ts` lines above, any production code or bundle, any scanner contract or behavior, or any date record body.
- Stop for human decision if the fresh spec challenge does not pass at confidence 80 or above with no missing audits; do not activate this revision or edit either spec status in that case.
- Do not push, open or close a PR, merge, deploy, or touch ticket #72 or PR #74.

## Open gaps

None. R1-1 is a test-only finding inside the approved timing plan and active spec test case 10. The rejected finding F1 remains out of scope as recorded in the review round 1 report.
