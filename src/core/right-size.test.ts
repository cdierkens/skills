import { describe, expect, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

describe("right-sized SDLC routes", () => {
  it("documents Quick and Full routes with operational authority", () => {
    const sdlc = read("docs/SDLC.md");
    expect(sdlc).toContain("## Right-sized routes");
    expect(sdlc).toContain("| Quick |");
    expect(sdlc).toContain("| Full |");
    expect(sdlc).toContain("Operational setup is not a gate.");
    expect(sdlc).toContain("Do not ask for branch, worktree, or local commit permission");
    expect(sdlc).toContain(
      "| H4 Approve integration | Before merge, deploy, release, or irreversible state change |",
    );

    const readme = read("README.md");
    expect(readme).toContain("Work is right-sized before it starts.");
    expect(readme).toContain("ADR 0018");

    const agents = read("AGENTS.md");
    expect(agents).toContain("## Right-sized work");
    expect(agents).toContain(
      "An implementation request authorizes creating or switching to a short-lived branch",
    );

    const adr = read("docs/adr/0018-right-sized-routes-and-operational-authority.md");
    expect(adr).toContain("Status: accepted");
    expect(adr).toContain("## Decision");
  });

  it("implement-ticket creates branches and commits locally without permission prompts", () => {
    const skill = read("skills/sdlc/implement-ticket/SKILL.md");
    expect(skill).toContain(
      "create and switch to a short-lived branch derived from the issue or request slug automatically and continue; no branch permission is needed",
    );
    expect(skill).toContain("Do not ask for local commit permission.");
    expect(skill).toContain(
      "Do not push, open a pull request, close an issue, move a board column, or edit labels unless the user explicitly asks or a later integration approval authorizes it.",
    );
    expect(skill).toContain("On the Quick route");
    expect(skill).not.toContain("stop and ask permission to create and switch");
    expect(skill).not.toContain("commit permission is needed");

    const scenarios = read("evals/implement-ticket/scenarios.json");
    expect(scenarios).toContain("default-branch-auto-branch");
    expect(scenarios).toContain("quick-route-small-fix");
    expect(scenarios).not.toContain("stops-for-permission");
  });

  it("Full-route artifact skills note their Quick route boundaries", () => {
    for (const [path, phrase] of [
      ["skills/sdlc/discover/SKILL.md", "Quick route"],
      ["skills/sdlc/document/SKILL.md", "Quick work"],
      ["skills/sdlc/write-spec/SKILL.md", "Quick route"],
      ["skills/sdlc/write-plan/SKILL.md", "Quick route"],
      ["skills/sdlc/split-tickets/SKILL.md", "Quick work"],
      ["skills/sdlc/challenge-artifact/SKILL.md", "Quick route"],
      ["skills/sdlc/update-knowledge/SKILL.md", "Quick-route"],
    ] as const) {
      expect(read(path)).toContain(phrase);
    }
  });
});
