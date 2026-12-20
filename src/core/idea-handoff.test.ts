import { describe, expect, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const skillFiles = [
  "skills/sdlc/implement-ticket/SKILL.md",
  "skills/sdlc/review-change/SKILL.md",
  "skills/sdlc/verify-change/SKILL.md",
  "skills/sdlc/integrate-change/SKILL.md",
  "skills/sdlc/update-knowledge/SKILL.md",
] as const;

const preservedRules: Readonly<Record<(typeof skillFiles)[number], readonly string[]>> = {
  "skills/sdlc/implement-ticket/SKILL.md": [
    "Do not push, open a pull request, close an issue, move a board column, or edit labels unless the user explicitly asks or a later integration approval authorizes it.",
  ],
  "skills/sdlc/integrate-change/SKILL.md": [
    "Never use `--admin`, force merge, change merge strategy, or bypass branch protection.",
    "Do not fix conflicts, edit code, push commits, or resolve review findings here.",
  ],
  "skills/sdlc/review-change/SKILL.md": [
    "Do not edit code, create or switch branches, commit, push, post comments, approve, request changes, or merge.",
    "ignoring only exact report-file paths matching `docs/reports/*.report.json`",
  ],
  "skills/sdlc/update-knowledge/SKILL.md": [
    "Leave code, tests, planning artifacts, tracker state, and deployment alone.",
  ],
  "skills/sdlc/verify-change/SKILL.md": [
    "Do not edit code, tests, docs, config, branches, commits, or tracker state.",
    "ignore only exact report-file paths matching `docs/reports/*.report.json`",
  ],
};

describe("idea handoff convention", () => {
  it("documents the follow-up candidate handoff in all five stage skills", () => {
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
