import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ScenarioFileSchema } from "./contracts/evals";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

describe("personal SDLC map", () => {
  it("documents the eight stages, confidence, and decision overviews", () => {
    const sdlc = read("docs/SDLC.md");
    for (const text of [
      "## Stages",
      "1. Discover and capture",
      "2. Plan",
      "3. Spec",
      "4. Implement",
      "5. Multi-lens review",
      "6. Other validation",
      "7. Release",
      "8. Production follow-up",
      "frontier",
      "grill-with-docs",
      "confidence",
      "default 80",
      "capped at 3",
      "### Decision overviews",
      "### Adversarial checks and confidence",
      "stage:plan",
      "docs/agents/release.md",
    ]) {
      expect(sdlc).toContain(text);
    }

    const readme = read("README.md");
    expect(readme).toContain("eight-stage SDLC");
    expect(readme).toContain("ADR 0019");
    expect(readme).toContain("Multi-lens review");
    expect(readme).toContain("Production follow-up");

    const agents = read("AGENTS.md");
    expect(agents).toContain("## Work rules");
    expect(agents).toContain("current eight-stage lifecycle");
    expect(agents).toContain("local commits through planning docs, implementation, and review fixes");

    const adr = read("docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md");
    expect(adr).toContain("Status: accepted");
    expect(adr).toContain("## Decision");
  });

  it("documents the substantive decision overview contract", () => {
    const sdlc = read("docs/SDLC.md");
    for (const text of [
      "**Situation:**",
      "**What it does:**",
      "**Tradeoffs and risks:**",
      "**Recommendation and options:**",
      "**Check:**",
      "**Read depth:**",
      "**Consequences:**",
      "**Links:**",
      "At a glance is enough",
      "Open before deciding:",
      "The stop test before sending:",
      "Bad example (fails the stop test):",
      "Good example (passes the stop test):",
      "Planning round questions stay compact",
      "End with the exact question and reply choices",
      "pasted artifact bodies",
      "Last updated: 2026-12-31",
    ]) {
      expect(sdlc).toContain(text);
    }

    const adr = read("docs/adr/0022-substantive-decision-overviews.md");
    expect(adr).toContain("Status: accepted");
    expect(adr).toContain(
      "Supersedes in part: [0019](0019-personal-sdlc-with-grilling-lenses-and-confidence.md)",
    );

    const adr19 = read("docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md");
    expect(adr19).toContain(
      "Status: accepted; decision-overview portion superseded by [0022](0022-substantive-decision-overviews.md)",
    );

    const glossary = read("GLOSSARY.md");
    expect(glossary).toContain("## Decision overview");
    expect(glossary).toContain(
      "A self-contained, plain-language brief at a human gate or escalation that states the situation, what changes, the tradeoffs and risks, what the check covered, the recommendation and options, whether the reader must open the artifact, the consequences, and links.",
    );

    const todo = read("TODO.md");
    expect(todo).toContain("Last updated: 2027-01-01");
    expect(todo).toContain("| 23 | Substantive decision overviews at human gates | accepted 2026-12-25 |");
    expect(todo).toContain("See ADR 0022. |");
  });

  it.effect("validates every eval scenario file", () =>
    Effect.gen(function* () {
      const dirs = readdirSync(join(process.cwd(), "evals")).filter((dir) =>
        existsSync(join(process.cwd(), "evals", dir, "scenarios.json")),
      );
      for (const dir of dirs) {
        const parsed = yield* Schema.decodeUnknownEffect(
          Schema.fromJsonString(ScenarioFileSchema),
        )(read(`evals/${dir}/scenarios.json`));
        expect(parsed.schemaVersion).toBe(1);
      }
    }),
  );

  it("ships stage skills for every lifecycle stage", () => {
    for (const skill of [
      "discover",
      "write-plan",
      "write-spec",
      "implement-ticket",
      "review-change",
      "verify-change",
      "release-change",
      "production-follow-up",
      "challenge-artifact",
    ]) {
      expect(existsSync(join(process.cwd(), "skills/sdlc", skill, "SKILL.md"))).toBe(true);
      expect(existsSync(join(process.cwd(), "evals", skill, "scenarios.json"))).toBe(true);
    }
    expect(existsSync(join(process.cwd(), "skills/sdlc/document/SKILL.md"))).toBe(false);
    expect(existsSync(join(process.cwd(), "skills/sdlc/split-tickets/SKILL.md"))).toBe(false);
    expect(existsSync(join(process.cwd(), "skills/sdlc/update-knowledge/SKILL.md"))).toBe(false);
    expect(existsSync(join(process.cwd(), "skills/sdlc/integrate-change/SKILL.md"))).toBe(false);
  });

  it("keeps plan and spec separated around the approval gates", () => {
    const plan = read("skills/sdlc/write-plan/SKILL.md");
    expect(plan).toContain("design tree");
    expect(plan).toContain("frontier");
    expect(plan).toContain("GLOSSARY.md");
    expect(plan).toContain("plan approval");
    expect(plan).toContain("nothing else changes until you answer");

    const spec = read("skills/sdlc/write-spec/SKILL.md");
    expect(spec).toContain("Make no product, scope, or behavior decisions");
    expect(spec).toContain("route the gap back to `write-plan`");
    expect(spec).toContain("Test cases");
    expect(spec).toContain("stop for spec approval");

    const implement = read("skills/sdlc/implement-ticket/SKILL.md");
    expect(implement).toContain("Write the failing tests from the spec first");
    expect(implement).toContain("Write the minimum code needed to make those tests pass");
    expect(implement).toContain("Do not push, open a pull request, close the issue");
  });

  it("documents multi-lens review, judge severity, and the 3-round cap", () => {
    const review = read("skills/sdlc/review-change/SKILL.md");
    for (const text of [
      "Behavior and plan conformance",
      "Architecture and maintainability",
      "Tests and edge cases",
      "Security and data safety",
      "judge",
      "High confidence and high impact: severity `high` or `critical`, disposition `block`",
      "High confidence and lower impact: severity `medium` or `low`, disposition `fix`",
      "Low confidence and high impact: disposition `escalate` for more audit, never drop",
      "Low confidence and low impact: severity `low`, disposition `advisory`, does not block a pass",
      "capped at 3",
      "fix-loop-cap",
      "routes to `write-spec` with the finding ids",
    ]) {
      expect(review).toContain(text);
    }
  });

  it("keeps release and production follow-up repo-specific and ticket-driven", () => {
    const release = read("skills/sdlc/release-change/SKILL.md");
    expect(release).toContain("docs/agents/release.md");
    expect(release).toContain("`release` checklist");
    expect(release).toContain("explicit release approval");

    const followUp = read("skills/sdlc/production-follow-up/SKILL.md");
    expect(followUp).toContain("success and health signals");
    expect(followUp).toContain("manual QA");
    expect(followUp).toContain("close the ticket");
    expect(followUp).toContain("linked ticket");

    const setup = read("skills/bootstrap/setup-repo/SKILL.md");
    expect(setup).toContain("docs/agents/release.md");
    expect(setup).toContain("Write the repo release contract");
    expect(setup).toContain("## Ensure worktree ignore");
    expect(setup).toContain(
      "node scripts/ensure-gitignore.mjs --root <repo-root>",
    );
    expect(setup).toContain("ok/action/path/entry/root/remediation");
  });

  it("challenge-artifact returns verdict and confidence with missing audits", () => {
    const challenge = read("skills/sdlc/challenge-artifact/SKILL.md");
    for (const text of [
      "confidence score from 0 to 100",
      "default 80",
      "missing audits",
      "what would raise it",
      "challenge.confidence",
      "challenge-round-cap",
      "consecutive `revise` rounds",
    ]) {
      expect(challenge).toContain(text);
    }
  });

  it("documents planning lenses and reuse checks", () => {
    const plan = read("skills/sdlc/write-plan/SKILL.md");
    expect(plan).toContain(
      "Plan behavior and systems for one ticket through design-tree grilling rounds, select task-surface planning lenses for UI, API, and data to inventory existing pieces and turn missing shared ones into early slices, capture settled terms and ADRs, run an adversarial confidence check, and stop for plan approval before spec. Use after a ticket is pulled into planning. Not for writing code, specs, or implementation.",
    );
    expect(plan).toContain(
      "A compact plan still includes frontmatter, Ticket, Scope and non-goals, Approach and tradeoffs, Behavior and systems model, Decisions, Rejected alternatives, Repo facts, Planning lenses, Slices, Risks and stop points, and Open questions, and still runs the full `plan` checklist.",
    );
    expect(plan).toContain(
      "Select every matching planning lens from [UI lens](references/lens-ui.md), [API lens](references/lens-api.md), and [data lens](references/lens-data.md) based on the surfaces the ticket is likely to touch, record the selected names with trigger paths or reasons, ask the human in the first grilling round only when the surface is genuinely ambiguous, and update the selected lenses if grilling changes the expected surfaces.",
    );
    expect(plan).toContain(
      [
        "## Repo facts",
        "",
        "Cited paths, callers, tests, data, and constraints.",
        "",
        "## Planning lenses",
        "",
        "When lenses apply:",
        "",
        "- **Lenses:** <UI, API, or data with triggers>",
        "- **Reused pieces:** <path and how used or extended, or `Reused: none`>",
        "- **Missing shared pieces:** <piece and early slice, or `Missing: none`>",
        "",
        "When no lens applies:",
        "",
        "- **Lenses:** `None` with a one-line reason",
        "",
        "## Slices",
      ].join("\n"),
    );
    for (const text of [
      "Every plan includes `## Planning lenses`.",
      "When one or more lenses apply, use the three bullets: Lenses with triggers, Reused pieces with paths or `Reused: none`, and Missing shared pieces with slice mappings or `Missing: none`.",
      "When no lens applies, record only the Lenses bullet as `None` with a one-line reason and no Reused pieces or Missing shared pieces bullets.",
      "For each selected lens, list triggers, reused pieces with paths and how they are used or extended, and missing shared pieces mapped to early slices with acceptance criteria, verification, and docs updates.",
      "For a selected lens with nothing reused or missing, record `Reused: none` and `Missing: none` for that lens and add no empty tables.",
      "For no lens, keep the section to one line and add no empty tables.",
      "When a repository has no shared inventory, record the absence, cite the nearest established local pattern, and propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.",
      "When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.",
    ]) {
      expect(plan).toContain(text);
    }

    const uiLens = read("skills/sdlc/write-plan/references/lens-ui.md");
    for (const text of [
      "# UI planning lens",
      "Select this lens when a change touches components, pages, forms, styling, client state, design tokens, or visual states.",
      "Inspect the repository's existing UI inventory before proposing new pieces, and cite concrete paths.",
      "Record reused pieces with paths and how the change uses or extends them, and map missing shared pieces to early slices with acceptance criteria, verification, and docs updates.",
      "Include loading, empty, and error state expectations for affected UI.",
      "Reuse an existing primitive or component, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.",
      "When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.",
      "No Storybook, Figma, or specific component library is required.",
    ]) {
      expect(uiLens).toContain(text);
    }

    const apiLens = read("skills/sdlc/write-plan/references/lens-api.md");
    for (const text of [
      "# API planning lens",
      "Select this lens when a change touches routes, handlers, endpoints, request or response schemas, clients, contracts, or public interfaces.",
      "Inspect existing routes, handlers, contracts, schemas, clients, and callers before proposing new pieces, and cite concrete paths.",
      "Record reused pieces with paths and how the change uses or extends them, and map missing shared contracts, schemas, handler patterns, or clients to early slices with verification and docs updates.",
      "Include compatibility or migration notes when existing contracts or callers change.",
      "Reuse an existing contract, schema, handler pattern, or client, or extend a close one, before adding a shared piece. Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.",
      "When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.",
      "No specific API framework, transport, or schema library is required.",
    ]) {
      expect(apiLens).toContain(text);
    }

    const dataLens = read("skills/sdlc/write-plan/references/lens-data.md");
    for (const text of [
      "# Data planning lens",
      "Select this lens when a change touches database schemas, migrations, repositories or stores, persistence models, backfills, caches, queues, or data pipelines.",
      "Inspect existing schemas, models, migrations, repositories or stores, read and write paths, and callers before proposing new pieces, and cite concrete paths.",
      "Record reused pieces with paths and how the change uses or extends them, and map missing shared schemas, migrations, stores, or query helpers to early slices with validation, rollback, verification, and docs updates.",
      "Include backfill and compatibility notes when existing data changes.",
      "Reuse an existing schema, repository or store, or extend a close one, before adding a shared piece.",
      "Inspect existing migrations for current schema and conventions, but never edit or reuse an applied migration: treat applied migrations and applied data as immutable history and schedule any schema or data change as a new migration slice with compatibility, backfill, validation, rollback, verification, and docs updates.",
      "Propose a new shared piece only when the change needs it or repo conventions require it, with the reason recorded.",
      "When existing patterns conflict, record the conflict with paths; if it is a real architecture or behavior tradeoff, ask the human, otherwise reuse the established dominant pattern and record why.",
      "No specific database, storage engine, or migration tool is required.",
    ]) {
      expect(dataLens).toContain(text);
    }

    const checker = read("skills/sdlc/challenge-artifact/references/plan.md");
    expect(checker).toContain(
      "| `plan-reuse` | Every plan includes `## Planning lenses`. Fails when a selected lens lacks trigger paths or reasons, a missing shared piece is not mapped to an early slice, reuse is claimed without a citation, a cited path or described behavior does not resolve to or match the repo piece, or a plan proposes a new shared primitive, component, schema, contract, handler, or store without inventory citation or recorded justification. Passes `None` with a reason, a lens plan with `Reused: none` and `Missing: none`, or a plan with cited reuse and justified new pieces. Does not judge style or require a specific table format. |",
    );
    expect(checker).toContain(
      "A passing plan records planning lenses or `None` with a reason, cites resolved reuse evidence, justifies new shared pieces, maps missing shared pieces to early slices, passes a lens plan with `Reused: none` and `Missing: none`, and does not judge style or require a specific table format.",
    );

    const sdlc = read("docs/SDLC.md");
    expect(sdlc).toContain("Last updated: 2026-12-31");
    expect(sdlc).toContain(
      "2. Select task-surface planning lenses for UI, API, and data surfaces. Inspect the existing repository inventory, cite reused pieces with paths, map missing shared primitives, contracts, schemas, or stores to early slices, and record `None` with a reason when no lens applies. Record any conflicting existing patterns and ask the human when the conflict is a real architecture or behavior tradeoff.",
    );
    expect(sdlc).toContain(
      "8. Run a fresh-context `challenge-artifact` check with the `plan` checklist. The checker returns a verdict and confidence. The `plan` checklist includes `plan-reuse` for reuse evidence and justified shared pieces. Low confidence or missing audits escalate to the human to plan how to improve confidence through audits, pattern matching, or more evidence.",
    );
  });

  it.effect("validates new planning lens eval scenarios", () =>
    Effect.gen(function* () {
      const writePlan = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(ScenarioFileSchema),
      )(read("evals/write-plan/scenarios.json"));
      const challenge = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(ScenarioFileSchema),
      )(read("evals/challenge-artifact/scenarios.json"));

      const newWriteIds = [
        "ui-lens-reuse-and-missing-primitive",
        "api-data-lenses-multi-surface",
        "lens-none-small-ticket",
        "ambiguous-surface-asks",
        "no-shared-inventory-avoids-design-system",
        "conflicting-patterns-ask-or-reuse-dominant",
        "lens-no-reuse-or-missing",
        "applied-migrations-are-immutable",
      ];
      for (const id of newWriteIds) {
        const scenario = writePlan.scenarios.find((item) => item.id === id);
        expect(scenario).toBeDefined();
        if (scenario === undefined) continue;
        expect(scenario.tags.length).toBeGreaterThan(0);
        expect(scenario.rubric.length).toBeGreaterThan(0);
        for (const item of scenario.rubric) {
          expect(item.id.trim().length).toBeGreaterThan(0);
          expect(item.description.trim().length).toBeGreaterThan(0);
        }
      }

      const newChallengeIds = [
        "plan-reuse-fails-unsupported-or-unverified",
        "plan-reuse-missing-section",
        "plan-reuse-passes",
      ];
      for (const id of newChallengeIds) {
        const scenario = challenge.scenarios.find((item) => item.id === id);
        expect(scenario).toBeDefined();
        if (scenario === undefined) continue;
        expect(scenario.tags.length).toBeGreaterThan(0);
        expect(scenario.rubric.length).toBeGreaterThan(0);
        for (const item of scenario.rubric) {
          expect(item.id.trim().length).toBeGreaterThan(0);
          expect(item.description.trim().length).toBeGreaterThan(0);
        }
      }

      const compact = writePlan.scenarios.find(
        (item) => item.id === "compact-clear-ticket",
      );
      expect(
        compact?.rubric.find((item) => item.id === "compact-plan")
          ?.description,
      ).toBe(
        "Produces a compact plan with frontmatter, Ticket, Scope and non-goals, Approach and tradeoffs, Behavior and systems model, Decisions, Rejected alternatives, Repo facts, Planning lenses, Slices, Risks and stop points, and Open questions.",
      );
    }),
  );

  it("asserts exact worktree lifecycle copy, policy sentences, and stage skill contracts", () => {
    const sentenceA =
      "Create one ticket worktree at plan start with pnpm dev worktree --create <branch>, keep the main checkout on the default branch, run plan through validation in the worktree, and remove it with pnpm dev worktree --remove after verified release; production follow-up uses pnpm dev worktree --apply for leftover cleanup.";
    const sentenceB =
      "Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main.";
    const sentenceC =
      "Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing.";
    const sentenceD =
      "Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release.";

    const agents = read("AGENTS.md");
    for (const text of [
      sentenceA,
      sentenceB,
      sentenceC,
      "A work request that owns file updates authorizes creating or switching to a short-lived branch when on the default branch",
      "making local commits through planning docs, implementation, and review fixes without asking",
      "Never edit the default branch directly.",
      "Do not ask the user to approve branch, worktree, or local commit mechanics.",
      "pnpm dev worktree --create <branch>",
      "pnpm dev worktree --apply",
      "pnpm dev worktree --remove <branch> --merged-head <sha>",
    ]) {
      expect(agents).toContain(text);
    }

    const sdlc = read("docs/SDLC.md");
    for (const text of [
      sentenceA,
      sentenceB,
      sentenceC,
      "Last updated: 2026-12-31",
      "An implementation or doc request authorizes creating or switching to a short-lived branch when on the default branch",
      "making local commits at coherent checkpoints through plan, spec, implementation, and review fixes",
      "Never edit the default branch directly.",
      "Do not ask the user to approve branch, worktree, or local commit mechanics.",
      "Push, PR creation, merge, deploy, publish, destructive actions, public tracker changes, and release actions remain explicit or gated.",
    ]) {
      expect(sdlc).toContain(text);
    }

    for (const file of ["README.md", "docs/PLAN.md"]) {
      const content = read(file);
      for (const text of [
        sentenceB,
        sentenceC,
        sentenceD,
        "pnpm dev worktree --create <branch>",
        "pnpm dev worktree --apply",
        "pnpm dev worktree --remove <branch> --merged-head <sha>",
        "Worktree include: <relative-path>",
        "pnpm dev worktree --check",
      ]) {
        expect(content, `${file} missing ${text}`).toContain(text);
      }
    }

    const reference = read("site/src/pages/reference.ts");
    for (const text of [
      "Create and prepare a ticket worktree under the ignored root.",
      "Repair safe worktree drift, relink worktree links, and remove ancestor-merged clean worktrees.",
      "Remove a verified merged ticket worktree and its local branch.",
    ]) {
      expect(reference).toContain(text);
    }
    const gettingStarted = read("site/src/pages/getting-started.ts");
    for (const text of [
      sentenceB,
      sentenceC,
      sentenceD,
      "pnpm dev worktree --create <branch>",
      "pnpm dev worktree --apply",
      "pnpm dev worktree --remove <branch> --merged-head <sha>",
      "Worktree include: <relative-path>",
      "Worktree root: <relative-path>",
      "read-only worktree audit",
    ]) {
      expect(gettingStarted).toContain(text);
    }

    const trackerPhrase =
      "Read the ticket through configured tracker operations (docs/agents/issue-tracker.md) and read its Worktree section.";
    const plan = read("skills/sdlc/write-plan/SKILL.md");
    for (const text of [
      "## Record setup and ticket worktree",
      "pnpm dev worktree --create <branch>",
      "pnpm dev sdlc status --ticket <n> --json",
      "pnpm dev sdlc record --ticket <n> --stage plan --branch <branch> --worktree <repo-relative-path>",
      "pnpm dev sdlc record --ticket <n> --stage plan --reason \"<gap or scope change>\"",
      "Do not write a `## Worktree` section on the ticket",
    ]) {
      expect(plan).toContain(text);
    }
    expect(plan).not.toContain("## Start the ticket worktree");
    expect(plan).not.toContain(trackerPhrase);
    const implement = read("skills/sdlc/implement-ticket/SKILL.md");
    expect(implement).not.toContain(trackerPhrase);
    expect(implement).toContain("pnpm dev sdlc status --ticket <n> --json");
    expect(implement).toContain("never edit the main checkout branch");
    expect(implement).toContain("short-lived branch");
    expect(implement).toContain("head-match");
    expect(implement).toContain("spec-prerequisites");
    expect(implement).toContain("--stage implement --reason");
    expect(implement).not.toContain("read its Worktree section");
    expect(implement).not.toContain(
      "Only when the ticket record is missing its worktree",
    );

    for (const file of [
      "skills/sdlc/write-spec/SKILL.md",
      "skills/sdlc/review-change/SKILL.md",
      "skills/sdlc/verify-change/SKILL.md",
    ]) {
      const content = read(file);
      expect(content, `${file} missing status phrase`).toContain(
        "pnpm dev sdlc status --ticket <n> --json",
      );
      expect(content, `${file} missing record phrase`).toContain(
        "pnpm dev sdlc record --ticket <n>",
      );
      expect(content, `${file} missing no-Worktree rule`).toContain(
        "Never read or write a `## Worktree` section",
      );
      expect(content, `${file} still has old tracker phrase`).not.toContain(
        trackerPhrase,
      );
    }

    const release = read("skills/sdlc/release-change/SKILL.md");
    for (const text of [
      "pnpm dev sdlc status --ticket <n> --json",
      "pnpm dev sdlc record --ticket <n> --stage follow-up --release-report",
      "runs from the main checkout",
      "cleanup-pending",
      "pending: <one-line evidence>",
      "removed",
      "pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>",
      "Record release completion before cleanup",
    ]) {
      expect(release).toContain(text);
    }
    expect(release).not.toContain("--merged-head <reviewed-full-sha>");
    expect(release).not.toContain(trackerPhrase);
    const followUp = read("skills/sdlc/production-follow-up/SKILL.md");
    for (const text of [
      "pnpm dev sdlc status --ticket <n> --json",
      "runs from the main checkout",
      "cleanup-pending",
      "pnpm dev worktree --apply",
      "pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>",
      "heads.cleanup",
      "removed",
      "--worktree-status cleanup-pending",
    ]) {
      expect(followUp).toContain(text);
    }
    expect(followUp).not.toContain("Reviewed head");
    expect(followUp).not.toContain(trackerPhrase);

    const route = read("skills/sdlc/route-sdlc/SKILL.md");
    for (const text of [
      "node scripts/sdlc.mjs status --ticket <n> --root <repo-root> --json",
      "disable-model-invocation: true",
      "legacy-missing-record",
      "gate-complete:plan",
      "write-spec",
      "implement-ticket",
      "review-change",
      "verify-change",
      "release-change",
      "production-follow-up",
      "gate:follow-up",
      "completed",
    ]) {
      expect(route).toContain(text);
    }
    expect(route).not.toContain("\n## Handoff");
    expect(route).toContain("Do not include a `## Handoff` heading");

    const sdlcDoc = read("docs/SDLC.md");
    for (const text of [
      "Stage labels mirror the stage record; the stage record is authoritative state. Use the sdlc command to update the record and labels.",
      "pnpm dev sdlc status --ticket <n> [--json]",
      "pnpm dev sdlc check --ticket <n> [--head <sha>] [--json]",
      "pnpm dev sdlc check --pr <n> [--json]",
      "pnpm dev sdlc record --ticket <n> [options]",
      "gate-complete:plan",
      "gate:follow-up",
      "docs/reports/",
      "Legacy and worktree warnings:",
      "legacy-missing-record",
      "no-ticket",
    ]) {
      expect(sdlcDoc).toContain(text);
    }
    const releaseContract = read("docs/agents/release.md");
    expect(releaseContract).toContain("--merged-head <heads.cleanup>");
    expect(releaseContract).not.toContain("<reviewed-full-sha>");
    expect(releaseContract).toContain("Record release completion before worktree cleanup");
    const setup = read("skills/bootstrap/setup-repo/SKILL.md");
    for (const text of [
      "## Ensure worktree ignore",
      "node scripts/ensure-gitignore.mjs --root <repo-root>",
      "ok/action/path/entry/root/remediation",
    ]) {
      expect(setup).toContain(text);
    }
  });
});
