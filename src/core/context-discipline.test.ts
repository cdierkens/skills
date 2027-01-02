import { describe, expect, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

const orchestratorSkills = [
  "skills/sdlc/discover/SKILL.md",
  "skills/sdlc/write-plan/SKILL.md",
  "skills/sdlc/write-spec/SKILL.md",
  "skills/sdlc/implement-ticket/SKILL.md",
  "skills/sdlc/verify-change/SKILL.md",
  "skills/sdlc/release-change/SKILL.md",
  "skills/sdlc/production-follow-up/SKILL.md",
  "skills/sdlc/audit-architecture/SKILL.md",
] as const;

const freshCheckSkills = [
  "skills/sdlc/challenge-artifact/SKILL.md",
  "skills/sdlc/review-change/SKILL.md",
] as const;

describe("SDLC context discipline", () => {
  it("documents context packets and fresh sessions in the SDLC map", () => {
    const sdlc = read("docs/SDLC.md");
    for (const text of [
      "### Context packets and fresh sessions",
      "fresh session",
      "compact context packet",
      "under about 25k tokens",
      "Subagents read only the packet paths and ranges",
      "or spawn subagents",
      "Rerun only the lenses whose findings were fixed or whose surface changed",
      "`Next session` block",
      "If a session already contains a prior stage or round, stop with a fresh handoff instead of continuing.",
      "Never put chat history, producer defense, full repo listings",
    ]) {
      expect(sdlc).toContain(text);
    }
  });

  it("puts a context budget and fresh-session handoff in every stage skill", () => {
    for (const file of [...orchestratorSkills, ...freshCheckSkills]) {
      const skill = read(file);
      expect(skill).toContain("## Context budget");
      expect(skill).toContain("`Next session`");
    }
    for (const file of orchestratorSkills) {
      const skill = read(file);
      for (const text of [
        "Start this stage in a fresh session from the compact handoff, not the prior transcript.",
        "compact context packet under about 25k tokens",
        "No chat history, producer defense, or pasted report bodies.",
        "Subagents never spawn subagents.",
        "If this session already contains a prior stage or round, stop with a fresh handoff instead of continuing.",
        "Do not continue into another stage or review cycle in this session.",
      ]) {
        expect(skill).toContain(text);
      }
    }
  });

  it("bounds fresh-context checks and lens reruns", () => {
    for (const file of freshCheckSkills) {
      const skill = read(file);
      for (const text of [
        "Run each cycle in a fresh context from a compact context packet, never the producer session transcript or defense.",
        "Keep it under about 25k tokens (roughly 100 KB)",
        "Never include chat history, full repo listings",
        "Do not run broad repo searches, walk directories, or spawn subagents.",
        "record `not_run` or missing evidence with the exact path and line range needed",
        "End with a compact `Next session` handoff block and stop.",
      ]) {
        expect(skill).toContain(text);
      }
    }

    const review = read("skills/sdlc/review-change/SKILL.md");
    for (const text of [
      "Build one compact context packet for the review cycle",
      "Give every lens the same packet, never the implementer transcript or a full repo listing.",
      "On a review rerun after a fix, run only the lenses whose findings were fixed or whose surface changed, plus the judge",
      "any skipped lens has a recorded reason",
    ]) {
      expect(review).toContain(text);
    }

    const challenge = read("skills/sdlc/challenge-artifact/SKILL.md");
    for (const text of [
      "Run each cycle in a fresh context that did not produce or revise the artifact, using only the compact context packet.",
      "On a recheck after a revision, read the new artifact and the prior report findings",
      "only the repo files or line ranges cited in the context packet",
    ]) {
      expect(challenge).toContain(text);
    }
  });

  it("stops loops into a fresh-session fix handoff and routes fresh sessions", () => {
    for (const file of [
      "skills/sdlc/write-plan/SKILL.md",
      "skills/sdlc/write-spec/SKILL.md",
      "skills/sdlc/discover/SKILL.md",
      "skills/sdlc/release-change/SKILL.md",
    ]) {
      expect(read(file)).toContain("compact fix handoff");
    }

    const route = read("skills/sdlc/route-sdlc/SKILL.md");
    expect(route).toContain("## Fresh-session handoff");
    expect(route).toContain("run the next skill in a fresh session after a handoff or gate");
    expect(route).not.toContain("\n## Handoff");
  });

  it("records the decision in ADR 0029", () => {
    const adr = read("docs/adr/0029-context-packets-and-fresh-sessions.md");
    for (const text of [
      "Status: accepted",
      "Date: 2027-01-02",
      "compact context packet",
      "around 25k tokens",
      "never spawn subagents",
      "rerun only lenses whose findings were fixed or whose surface changed",
      "compact fix handoff",
    ]) {
      expect(adr).toContain(text);
    }
  });
});
