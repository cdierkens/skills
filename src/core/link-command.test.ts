import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Exit, FileSystem, PlatformError } from "effect";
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

import { type LinkCheckProbe, targetNames } from "./link";
import { parseLinkArgs, runLinkCommand } from "./link-command";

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

describe("parseLinkArgs", () => {
  it.effect("parses target flags and rejects invalid combinations", () =>
    Effect.gen(function* () {
      expect(yield* parseLinkArgs([])).toEqual({
        check: false,
        force: false,
        project: false,
        targets: ["claude", "agents"],
      });
      expect(
        yield* parseLinkArgs([
          "--check",
          "--project",
          "--target",
          "opencode,claude",
          "--target=gemini",
        ]),
      ).toEqual({
        check: true,
        force: false,
        project: true,
        targets: ["opencode", "claude", "gemini"],
      });
      expect(
        (yield* parseLinkArgs(["--target", "opencode", "--all-targets"])).targets,
      ).toEqual([...targetNames]);

      const forceConflict = yield* Effect.flip(
        parseLinkArgs(["--check", "--force"]),
      );
      expect(forceConflict.message).toBe(
        "--check cannot be combined with --force",
      );
      const unknownTarget = yield* Effect.flip(
        parseLinkArgs(["--target", "bogus"]),
      );
      expect(unknownTarget.message).toContain('Unknown target "bogus"');
      const unknownOption = yield* Effect.flip(parseLinkArgs(["--bogus"]));
      expect(unknownOption.message).toBe('Unknown option "--bogus"');
      const missingValue = yield* Effect.flip(parseLinkArgs(["--target"]));
      expect(missingValue.message).toBe("--target requires a value");
    }),
  );
});

describe("runLinkCommand", () => {
  it.effect("prints an all-current check summary and exits 0", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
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

      const result = yield* live(
        runLinkCommand({
          args: ["--check", "--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );

      expect(result).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [
          `claude ${targetDir}: 2 current, 0 missing, 0 mismatched, 0 stale, 0 collisions`,
        ],
      });
    }),
  );

  it.effect("orders drift details by target and category and collapses duplicate targets", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
      const externalDir = tempDir("chris-skills-command-external-");
      for (const id of ["alpha", "beta", "gamma", "zeta"]) {
        writeSkill(repoRoot, `skills/meta/${id}`, id);
      }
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
      symlinkSync(externalDir, join(targetDir, "zeta"), "dir");
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "old-skill"),
        "dir",
      );

      const result = yield* live(
        runLinkCommand({
          args: ["--check", "--target", "claude", "--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );

      expect(result).toEqual({
        exitCode: 1,
        stderr: [],
        stdout: [
          `claude ${targetDir}: 1 current, 1 missing, 1 mismatched, 1 stale, 1 collisions`,
          `missing beta at ${join(targetDir, "beta")}`,
          `mismatched gamma at ${join(targetDir, "gamma")}`,
          `stale old-skill at ${join(targetDir, "old-skill")}`,
          `collision zeta at ${join(targetDir, "zeta")}: symlink points outside this repo (${externalDir})`,
        ],
      });
    }),
  );

  it.effect("lets --all-targets replace explicit targets and leaves missing directories absent", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        join(targetDir, "alpha"),
        "dir",
      );

      const result = yield* live(
        runLinkCommand({
          args: ["--check", "--target", "opencode", "--all-targets"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toEqual([]);
      const summaries = result.stdout.filter((line) =>
        line.includes(" current, "),
      );
      expect(summaries).toHaveLength(targetNames.length);
      expect(summaries[0]?.startsWith("claude ")).toBe(true);
      expect(summaries.some((line) => line.startsWith("opencode "))).toBe(
        true,
      );
      expect(
        summaries.every((line) =>
          line.endsWith(
            "0 current, 1 missing, 0 mismatched, 0 stale, 0 collisions",
          ) ||
          line.endsWith(
            "1 current, 0 missing, 0 mismatched, 0 stale, 0 collisions",
          ),
        ),
      ).toBe(true);
      expect(existsSync(join(homeDir, ".agents", "skills"))).toBe(false);
      expect(existsSync(join(homeDir, ".config", "opencode", "skills"))).toBe(
        false,
      );
    }),
  );

  it.effect("reports project-scope drift and rejects --check with --force without writing", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      const projectTarget = join(projectRoot, ".claude", "skills");

      const result = yield* live(
        runLinkCommand({
          args: ["--check", "--project", "--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );
      expect(result).toEqual({
        exitCode: 1,
        stderr: [],
        stdout: [
          `claude ${projectTarget}: 0 current, 1 missing, 0 mismatched, 0 stale, 0 collisions`,
          `missing alpha at ${join(projectTarget, "alpha")}`,
        ],
      });
      expect(existsSync(projectTarget)).toBe(false);

      const exit = yield* live(
        Effect.exit(
          runLinkCommand({
            args: ["--check", "--force", "--project", "--target", "claude"],
            homeDir,
            projectRoot,
            repoRoot,
          }),
        ),
      );
      expect(Exit.isFailure(exit)).toBe(true);
      expect(existsSync(projectTarget)).toBe(false);
    }),
  );

  it.effect("routes injected check read errors to stderr and exits 1", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
      writeSkill(repoRoot, "skills/meta/alpha", "alpha");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      const targetPath = join(targetDir, "alpha");
      symlinkSync(
        join(repoRoot, "skills", "meta", "alpha"),
        targetPath,
        "dir",
      );

      const result = yield* live(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const probe: LinkCheckProbe = {
            lstat: (path) => fs.lstat(path),
            readDirectoryEntries: (dir) => fs.readDirectoryEntries(dir),
            readLink: (path) =>
              path === targetPath
                ? Effect.fail(
                    PlatformError.systemError({
                      _tag: "PermissionDenied",
                      description: "Permission denied",
                      method: "readLink",
                      module: "FileSystem",
                      pathOrDescriptor: targetPath,
                    }),
                  )
                : fs.readLink(path),
          };
          return yield* runLinkCommand({
            args: ["--check", "--target", "claude"],
            homeDir,
            probe,
            projectRoot,
            repoRoot,
          });
        }),
      );

      expect(result.exitCode).toBe(1);
      expect(result.stdout).toEqual([
        `claude ${targetDir}: 0 current, 0 missing, 0 mismatched, 0 stale, 0 collisions`,
      ]);
      expect(result.stderr).toHaveLength(1);
      expect(result.stderr[0]).toContain("Could not read link");
      expect(result.stderr[0]).toContain(targetPath);
    }),
  );

  it.effect("preserves mutating link output and exit codes across runs, collisions, and force", () =>
    Effect.gen(function* () {
      const repoRoot = tempDir("chris-skills-command-repo-");
      const homeDir = tempDir("chris-skills-command-home-");
      const projectRoot = tempDir("chris-skills-command-project-");
      const elsewhere = tempDir("chris-skills-command-other-");
      writeSkill(repoRoot, "skills/meta/demo", "demo");
      const targetDir = join(homeDir, ".claude", "skills");
      mkdirSync(targetDir, { recursive: true });
      const targetPath = join(targetDir, "demo");

      let result = yield* live(
        runLinkCommand({
          args: ["--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );
      expect(result).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [
          `claude ${targetDir}: 1 linked, 0 updated, 0 unchanged, 0 removed`,
          "Installed 1 skill(s) into 1 target(s).",
        ],
      });
      expect(linkPointsTo(targetPath, join(repoRoot, "skills", "meta", "demo"))).toBe(true);

      result = yield* live(
        runLinkCommand({
          args: ["--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );
      expect(result).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [
          `claude ${targetDir}: 0 linked, 0 updated, 1 unchanged, 0 removed`,
          "Installed 1 skill(s) into 1 target(s).",
        ],
      });

      rmSync(targetPath, { force: true });
      symlinkSync(elsewhere, targetPath, "dir");
      result = yield* live(
        runLinkCommand({
          args: ["--target", "claude"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );
      expect(result).toEqual({
        exitCode: 1,
        stderr: [
          `collision demo at ${targetPath}: symlink points outside this repo (${elsewhere})`,
        ],
        stdout: [
          `claude ${targetDir}: 0 linked, 0 updated, 0 unchanged, 0 removed`,
          "Installed 1 skill(s) into 1 target(s).",
        ],
      });

      result = yield* live(
        runLinkCommand({
          args: ["--target", "claude", "--force"],
          homeDir,
          projectRoot,
          repoRoot,
        }),
      );
      expect(result).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [
          `claude ${targetDir}: 0 linked, 1 updated, 0 unchanged, 0 removed`,
          "Installed 1 skill(s) into 1 target(s).",
        ],
      });
      expect(linkPointsTo(targetPath, join(repoRoot, "skills", "meta", "demo"))).toBe(true);
    }),
  );
});
