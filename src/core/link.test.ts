import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { linkSkills } from "./link";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function linkPointsTo(linkPath: string, target: string): boolean {
  return (
    existsSync(linkPath) &&
    lstatSync(linkPath).isSymbolicLink() &&
    readlinkSync(linkPath) === target
  );
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

function writeSkill(root: string, relativeDir: string, id: string): void {
  const dir = join(root, relativeDir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${id}\ndescription: Demo skill for tests.\n---\n\n# Demo\n`,
    "utf8",
  );
}

describe("linkSkills", () => {
  it.effect("links promoted skills only and can prune stale links", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-repo-");
      const homeDir = tempDir("chris-skills-home-");
      const projectRoot = tempDir("chris-skills-project-");
      writeSkill(repoRoot, "skills/meta/demo-skill", "demo-skill");
      writeSkill(repoRoot, "drafts/experiment", "experiment");
      writeSkill(repoRoot, "deprecated/old-skill", "old-skill");

      const staleDir = join(homeDir, ".claude", "skills");
      mkdirSync(staleDir, { recursive: true });
      symlinkSync(
        join(repoRoot, "skills", "meta", "gone"),
        join(staleDir, "gone"),
        "dir",
      );

      let report = yield* live(
        linkSkills({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["claude", "agents"],
        }),
      );
      expect(report.errors).toEqual([]);
      expect(report.installedIds).toEqual(["demo-skill"]);
      expect(report.targets[0]?.removed).toEqual(["gone"]);
      expect(report.targets[0]?.linked).toEqual(["demo-skill"]);
      expect(
        linkPointsTo(
          join(homeDir, ".claude", "skills", "demo-skill"),
          join(repoRoot, "skills", "meta", "demo-skill"),
        ),
      ).toBe(true);
      expect(
        linkPointsTo(
          join(homeDir, ".agents", "skills", "demo-skill"),
          join(repoRoot, "skills", "meta", "demo-skill"),
        ),
      ).toBe(true);
      expect(existsSync(join(homeDir, ".agents", "skills", "experiment"))).toBe(
        false,
      );
      expect(existsSync(join(homeDir, ".agents", "skills", "old-skill"))).toBe(
        false,
      );

      report = yield* live(
        linkSkills({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["claude", "agents"],
        }),
      );
      expect(
        report.targets.every((target) => target.unchanged.includes("demo-skill")),
      ).toBe(true);
      expect(
        report.targets.every((target) => target.linked.length === 0),
      ).toBe(true);
    }),
  );

  it.effect("reports collisions and refuses to overwrite real paths", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-repo-");
      const homeDir = tempDir("chris-skills-home-");
      const projectRoot = tempDir("chris-skills-project-");
      writeSkill(repoRoot, "skills/meta/demo-skill", "demo-skill");
      const targetDir = join(homeDir, ".agents", "skills");
      mkdirSync(join(targetDir, "demo-skill"), { recursive: true });
      writeFileSync(join(targetDir, "demo-skill", "keep.txt"), "keep", "utf8");

      const report = yield* live(
        linkSkills({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["agents"],
        }),
      );
      expect(report.targets[0]?.collisions).toHaveLength(1);
      expect(report.targets[0]?.collisions[0]?.reason).toContain("not a symlink");
      expect(existsSync(join(targetDir, "demo-skill", "keep.txt"))).toBe(true);
    }),
  );

  it.effect("supports project scope and force-replacing an external symlink", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-repo-");
      const homeDir = tempDir("chris-skills-home-");
      const projectRoot = tempDir("chris-skills-project-");
      writeSkill(repoRoot, "skills/meta/demo-skill", "demo-skill");
      const elsewhere = tempDir("chris-skills-other-");
      const projectTargetDir = join(projectRoot, ".claude", "skills");
      mkdirSync(projectTargetDir, { recursive: true });
      symlinkSync(elsewhere, join(projectTargetDir, "demo-skill"), "dir");

      let report = yield* live(
        linkSkills({
          homeDir,
          project: true,
          projectRoot,
          repoRoot,
          targets: ["claude"],
        }),
      );
      expect(report.targets[0]?.collisions).toHaveLength(1);

      report = yield* live(
        linkSkills({
          force: true,
          homeDir,
          project: true,
          projectRoot,
          repoRoot,
          targets: ["claude"],
        }),
      );
      expect(report.targets[0]?.updated).toEqual(["demo-skill"]);
      expect(
        linkPointsTo(
          join(projectTargetDir, "demo-skill"),
          join(repoRoot, "skills", "meta", "demo-skill"),
        ),
      ).toBe(true);
    }),
  );
});
