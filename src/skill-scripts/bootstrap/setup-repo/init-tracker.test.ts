import { afterEach, describe, expect, it } from "@effect/vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function tempRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-init-tracker-"));
  tempRoots.push(root);
  mkdirSync(join(root, "docs", "agents"), { recursive: true });
  return root;
}

const oldConfig = "---\ncli: gh\nlabels:\n  bug: custom-bug\n  blocked: blocked\nminVersion: 2.72.0\nprovider: github\nschemaVersion: 1\n---\n\n# Issue Tracker\n\nOld body without ticket contract.\n";

describe("init-tracker CLI", () => {
  it("updates an old config in place with missing labels and ticket body", () => {
    const root = tempRepo();
    const configPath = join(root, "docs", "agents", "issue-tracker.md");
    writeFileSync(configPath, oldConfig, "utf8");

    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), "skills", "bootstrap", "setup-repo", "scripts", "init-tracker.mjs"), "--root", root, "--update"],
      { encoding: "utf8" },
    );

    expect(result.status).toBe(0);
    const content = readFileSync(configPath, "utf8");
    expect(content).toContain("bug: custom-bug");
    expect(content).toContain("stage-plan: stage:plan");
    expect(content).toContain("no-ticket: no-ticket");
    expect(content).not.toContain("-R owner/repo");
    expect(content).not.toContain("owner/repo#number");
    expect(content).toContain("Commands use the current repository only.");
    expect(content).toContain("Stage labels mirror the stage record");
    expect(content).toContain("no-ticket` marks a pull request with no SDLC ticket");
    expect(content).toContain("## Ticket body");
    expect(content).toContain("## Source artifact");
  });

  it("writes default config with no-ticket label and current-repo guidance", () => {
    const root = tempRepo();
    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), "skills", "bootstrap", "setup-repo", "scripts", "init-tracker.mjs"), "--root", root],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    const content = readFileSync(join(root, "docs", "agents", "issue-tracker.md"), "utf8");
    expect(content).toContain("no-ticket: no-ticket");
    expect(content).toContain("- no-ticket: `no-ticket` marks a pull request with no SDLC ticket.");
    expect(content).not.toContain("-R owner/repo");
  });

  it("rejects combining --force and --update without writing", () => {
    const root = tempRepo();
    const configPath = join(root, "docs", "agents", "issue-tracker.md");
    writeFileSync(configPath, oldConfig, "utf8");

    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), "skills", "bootstrap", "setup-repo", "scripts", "init-tracker.mjs"), "--root", root, "--force", "--update"],
      { encoding: "utf8" },
    );

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("--force and --update cannot be combined");
    expect(readFileSync(configPath, "utf8")).toBe(oldConfig);
  });
});
