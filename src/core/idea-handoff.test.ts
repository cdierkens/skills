import { describe, expect, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const skillFiles = [
  "skills/sdlc/write-plan/SKILL.md",
  "skills/sdlc/write-spec/SKILL.md",
  "skills/sdlc/implement-ticket/SKILL.md",
  "skills/sdlc/review-change/SKILL.md",
  "skills/sdlc/verify-change/SKILL.md",
  "skills/sdlc/release-change/SKILL.md",
  "skills/sdlc/production-follow-up/SKILL.md",
] as const;

const preservedRules: Readonly<Record<(typeof skillFiles)[number], readonly string[]>> = {
  "skills/sdlc/implement-ticket/SKILL.md": [
    "Do not push, open a pull request, close the issue, move a board, or edit unrelated labels.",
    "only `production-follow-up` may close a ticket",
  ],
  "skills/sdlc/production-follow-up/SKILL.md": [
    "Do not merely recommend a ticket, fix code, or hide issues in comments.",
  ],
  "skills/sdlc/release-change/SKILL.md": [
    "Never force merge, bypass branch protections, change merge strategy, deploy to an unapproved environment, or run destructive cleanup outside the approved contract.",
  ],
  "skills/sdlc/review-change/SKILL.md": [
    "Do not edit code, create branches, push, post PR comments, approve, or merge. Ticket record updates and local commits containing only the review report required below are allowed and required.",
  ],
  "skills/sdlc/verify-change/SKILL.md": [
    "No code, tests, docs, config, branch, or unrelated tracker state changed; only the verify report file may be committed locally.",
  ],
  "skills/sdlc/write-plan/SKILL.md": [
    "Never write unconfirmed glossary terms or ADRs",
  ],
  "skills/sdlc/write-spec/SKILL.md": [
    "Make no product, scope, or behavior decisions.",
  ],
};

describe("idea handoff convention", () => {
  it("documents the follow-up candidate handoff in every stage skill", () => {
    for (const file of skillFiles) {
      const content = readFileSync(join(process.cwd(), file), "utf8");
      expect(content).toContain("## Follow-up candidates");
      expect(content).toContain("- Title: <single-line title> | Source: <single-line source>");
      expect(content).toContain("Do not write `IDEAS.md` during a gated run.");
      expect(content).toContain("Do not add fields to `ReportSchema` version 1.");
      expect(content).toContain("ideas add --title");
      for (const rule of preservedRules[file]) {
        expect(content).toContain(rule);
      }
    }
  });
});
