import { afterEach, describe, expect, it } from "@effect/vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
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
  const root = mkdtempSync(join(tmpdir(), "chris-skills-check-github-"));
  tempRoots.push(root);
  mkdirSync(join(root, "docs", "agents"), { recursive: true });
  return root;
}

describe("check-github CLI", () => {
  it("fails when the tracker config is a dangling symlink", () => {
    const root = tempRepo();
    symlinkSync("../missing.md", join(root, "docs", "agents", "issue-tracker.md"));
    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), "skills", "bootstrap", "setup-repo", "scripts", "check-github.mjs"), "--root", root],
      { encoding: "utf8" },
    );
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}${result.stderr}`).toContain("resolves outside its expected path");
  });
});
