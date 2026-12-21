import { describe, expect, it } from "@effect/vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
});
