import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, PlatformError } from "effect";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkLinks, type LinkCheckProbe } from "./link";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function ids(entries: readonly { id: string }[]): string[] {
  return entries.map((entry) => entry.id).sort();
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function makeProbe(
  fs: FileSystem.FileSystem,
  overrides: Partial<LinkCheckProbe>,
): LinkCheckProbe {
  return {
    lstat: overrides.lstat ?? ((targetPath) => fs.lstat(targetPath)),
    readDirectoryEntries:
      overrides.readDirectoryEntries ??
      ((dir) => fs.readDirectoryEntries(dir)),
    readLink: overrides.readLink ?? ((targetPath) => fs.readLink(targetPath)),
  };
}

function snapshot(root: string): string[] {
  if (!existsSync(root)) return [];
  const lines: string[] = [];
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    for (const entry of entries) {
      const full = join(dir, entry.name);
      const relative = full.slice(root.length + 1);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        lines.push(`link ${relative} -> ${readlinkSync(full)}`);
      } else if (stat.isDirectory()) {
        lines.push(`dir ${relative}`);
        walk(full);
      } else {
        lines.push(`file ${relative}`);
      }
    }
  };
  walk(root);
  return lines;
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

describe("checkLinks", () => {
  it.effect("reports an all-current target without changing files", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-check-repo-");
      const homeDir = tempDir("chris-skills-check-home-");
      const projectRoot = tempDir("chris-skills-check-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      writeSkill(repoRoot, "skills/meta/beta", "beta");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "alpha"),
        "dir",
      );
      symlinkSync(
        join(repoRoot, "skills", "meta", "beta"),
        join(targetDir, "beta"),
        "dir",
      );
      const before = snapshot(homeDir);

      const report = yield* live(
        checkLinks({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["claude"],
        }),
      );

      expect(report.targets).toHaveLength(1);
      const target = report.targets[0];
      expect(target?.target).toBe("claude");
      expect(target?.dir).toBe(targetDir);
      expect(target?.current).toEqual(["alpha", "beta"]);
      expect(target?.missing).toEqual([]);
      expect(target?.mismatched).toEqual([]);
      expect(target?.stale).toEqual([]);
      expect(target?.collisions).toEqual([]);
      expect(target?.errors).toEqual([]);
      expect(target?.missingDirectory).toBe(false);
      expect(snapshot(homeDir)).toEqual(before);
    }),
  );

  it.effect("reports every shipped ID missing when a target directory is absent", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-check-repo-");
      const homeDir = tempDir("chris-skills-check-home-");
      const projectRoot = tempDir("chris-skills-check-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      writeSkill(repoRoot, "skills/meta/beta", "beta");
      const before = snapshot(homeDir);

      const report = yield* live(
        checkLinks({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["claude", "agents"],
        }),
      );

      expect(report.targets).toHaveLength(2);
      for (const target of report.targets) {
        expect(target.missingDirectory).toBe(true);
        expect(ids(target.missing)).toEqual(["alpha", "beta"]);
        expect(target.missing.map((entry) => entry.path)).toEqual([
          join(target.dir, "alpha"),
          join(target.dir, "beta"),
        ]);
        expect(target.current).toEqual([]);
        expect(target.errors).toEqual([]);
      }
      expect(snapshot(homeDir)).toEqual(before);
      expect(existsSync(join(homeDir, ".claude", "skills"))).toBe(false);
      expect(existsSync(join(homeDir, ".agents", "skills"))).toBe(false);
    }),
  );

  it.effect("classifies drift, collisions, stale links, and ignored entries", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-check-repo-");
      const homeDir = tempDir("chris-skills-check-home-");
      const projectRoot = tempDir("chris-skills-check-project-");
      const externalDir = tempDir("chris-skills-check-external-");
      for (const id of ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"]) {
        writeSkill(repoRoot, `skills/meta/${id}`, id);
      }
      writeSkill(repoRoot, "drafts/experiment", "experiment");
      writeSkill(repoRoot, "deprecated/old-skill", "old-skill");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "alpha"),
        "dir",
      );
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "gamma"),
        "dir",
      );
      symlinkSync(
        join(repoRoot, "skills", "meta", "gone"),
        join(targetDir, "delta"),
        "dir",
      );
      symlinkSync(externalDir, join(targetDir, "epsilon"), "dir");
      writeFileSync(join(targetDir, "zeta"), "keep", "utf8");
      symlinkSync(join(repoRoot, "skills"), join(targetDir, "eta"), "dir");
      symlinkSync(
        join(repoRoot, "drafts", "experiment"),
        join(targetDir, "theta"),
        "dir",
      );
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "old-skill"),
        "dir",
      );
      mkdirSync(join(targetDir, "unrelated-dir"), { recursive: true });
      writeFileSync(join(targetDir, "notes.txt"), "notes", "utf8");
      symlinkSync(externalDir, join(targetDir, "external-link"), "dir");
      const before = snapshot(homeDir);

      const report = yield* live(
        checkLinks({
          homeDir,
          project: false,
          projectRoot,
          repoRoot,
          targets: ["claude"],
        }),
      );

      const target = report.targets[0];
      expect(target?.current).toEqual(["alpha"]);
      expect(ids(target?.missing ?? [])).toEqual(["beta"]);
      expect(ids(target?.mismatched ?? [])).toEqual(["delta", "eta", "gamma"]);
      expect(ids(target?.stale ?? [])).toEqual(["old-skill"]);
      expect(ids(target?.collisions ?? [])).toEqual([
        "epsilon",
        "theta",
        "zeta",
      ]);
      expect(target?.collisions.find((entry) => entry.id === "epsilon")?.reason).toContain(
        "symlink points outside this repo",
      );
      expect(target?.collisions.find((entry) => entry.id === "theta")?.reason).toContain(
        "symlink points outside this repo",
      );
      expect(target?.collisions.find((entry) => entry.id === "zeta")?.reason).toContain(
        "not a symlink",
      );
      expect(target?.errors).toEqual([]);
      expect(snapshot(homeDir)).toEqual(before);
    }),
  );

  it.effect("reports injected directory, lstat, and readLink errors without writing", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-check-repo-");
      const homeDir = tempDir("chris-skills-check-home-");
      const projectRoot = tempDir("chris-skills-check-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "alpha"),
        "dir",
      );
      const targetPath = join(targetDir, "alpha");
      const before = snapshot(homeDir);

      yield* live(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;

          const directoryFailure = PlatformError.systemError({
            _tag: "PermissionDenied",
            description: "Permission denied",
            method: "readDirectoryEntries",
            module: "FileSystem",
            pathOrDescriptor: targetDir,
          });
          const directoryReport = yield* checkLinks({
            homeDir,
            probe: makeProbe(fs, {
              readDirectoryEntries: () => Effect.fail(directoryFailure),
            }),
            project: false,
            projectRoot,
            repoRoot,
            targets: ["claude"],
          });
          expect(directoryReport.targets[0]?.errors).toHaveLength(1);
          expect(directoryReport.targets[0]?.errors[0]).toContain("Could not read");
          expect(directoryReport.targets[0]?.errors[0]).toContain(targetDir);

          const statFailure = PlatformError.systemError({
            _tag: "PermissionDenied",
            description: "Permission denied",
            method: "lstat",
            module: "FileSystem",
            pathOrDescriptor: targetPath,
          });
          const statReport = yield* checkLinks({
            homeDir,
            probe: makeProbe(fs, {
              lstat: (path) =>
                path === targetPath
                  ? Effect.fail(statFailure)
                  : fs.lstat(path),
            }),
            project: false,
            projectRoot,
            repoRoot,
            targets: ["claude"],
          });
          expect(statReport.targets[0]?.errors).toHaveLength(1);
          expect(statReport.targets[0]?.errors[0]).toContain("Could not inspect");
          expect(statReport.targets[0]?.errors[0]).toContain(targetPath);

          const linkFailure = PlatformError.systemError({
            _tag: "PermissionDenied",
            description: "Permission denied",
            method: "readLink",
            module: "FileSystem",
            pathOrDescriptor: targetPath,
          });
          const linkReport = yield* checkLinks({
            homeDir,
            probe: makeProbe(fs, {
              readLink: (path) =>
                path === targetPath
                  ? Effect.fail(linkFailure)
                  : fs.readLink(path),
            }),
            project: false,
            projectRoot,
            repoRoot,
            targets: ["claude"],
          });
          expect(linkReport.targets[0]?.errors).toHaveLength(1);
          expect(linkReport.targets[0]?.errors[0]).toContain("Could not read link");
          expect(linkReport.targets[0]?.errors[0]).toContain(targetPath);
        }),
      );
      expect(snapshot(homeDir)).toEqual(before);
    }),
  );
});
