import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, PlatformError } from "effect";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CommandRunner } from "../../../core/tracker/types";

import { nodeCommandRunner } from "../../../core/tracker";
import {
  appendGitignoreEntry,
  parseWorktreeRootConfig,
  worktreeRootEntry,
} from "../../../core/worktree-config";
import { ensureGitignore } from "./ensure-gitignore";

const tempRoots: string[] = [];
const bundlePath = join(
  process.cwd(),
  "skills/bootstrap/setup-repo/scripts/ensure-gitignore.mjs",
);

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function git(cwd: string, args: readonly string[]): void {
  spawnSync("git", args, { cwd, encoding: "utf8", stdio: "ignore" });
}

function initGitRepo(): string {
  const root = tempDir("chris-skills-gitignore-");
  git(root, ["init", "-q", "-b", "main"]);
  return root;
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function run(
  root: string,
  overrides?: {
    run: CommandRunner<ChildProcessSpawner>;
  },
): Effect.Effect<
  {
    action: string;
    entry: string;
    ok: boolean;
    path: string;
    remediation?: string;
    root: string;
  },
  never,
  never
> {
  return live(
    ensureGitignore({
      root,
      run: overrides?.run ?? nodeCommandRunner,
    }),
  );
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

describe("ensureGitignore", () => {
  it.effect("appends the default entry when .gitignore is missing", () =>
    Effect.gen(function* () {
      const root = initGitRepo();
      const result = yield* run(root);
      expect(result).toEqual({
        action: "appended",
        entry: "/.worktrees/",
        ok: true,
        path: join(root, ".gitignore"),
        root,
      });
      expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(
        "/.worktrees/\n",
      );
      const second = yield* run(root);
      expect(second).toEqual({
        action: "unchanged",
        entry: "/.worktrees/",
        ok: true,
        path: join(root, ".gitignore"),
        root,
      });
    }),
  );

  it.effect("preserves existing content and newline rules", () =>
    Effect.gen(function* () {
      const withNewline = initGitRepo();
      writeFileSync(join(withNewline, ".gitignore"), "node_modules/\n", "utf8");
      yield* run(withNewline);
      expect(readFileSync(join(withNewline, ".gitignore"), "utf8")).toBe(
        "node_modules/\n/.worktrees/\n",
      );

      const withoutNewline = initGitRepo();
      writeFileSync(join(withoutNewline, ".gitignore"), "node_modules/", "utf8");
      yield* run(withoutNewline);
      expect(readFileSync(join(withoutNewline, ".gitignore"), "utf8")).toBe(
        "node_modules/\n/.worktrees/\n",
      );
    }),
  );

  it.effect("uses the AGENTS.md Worktree root override and ignores it", () =>
    Effect.gen(function* () {
      const root = initGitRepo();
      writeFileSync(join(root, "AGENTS.md"), "Worktree root: `custom/wts`\n", "utf8");
      mkdirSync(join(root, "custom/wts"), { recursive: true });
      const result = yield* run(root);
      expect(result.action).toBe("appended");
      expect(result.entry).toBe("/custom/wts/");
      expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(
        "/custom/wts/\n",
      );
      const unchanged = yield* run(root);
      expect(unchanged.action).toBe("unchanged");
    }),
  );

  it.effect("reports invalid Worktree root lines with empty entry", () =>
    Effect.gen(function* () {
      for (const content of [
        "Worktree root:\n",
        "Worktree root: one\nWorktree root: two\n",
        "Worktree root: /abs/path\n",
        "Worktree root: ../escape\n",
      ]) {
        const root = initGitRepo();
        writeFileSync(join(root, "AGENTS.md"), content, "utf8");
        const result = yield* run(root);
        expect(result).toEqual({
          action: "error",
          entry: "",
          ok: false,
          path: join(root, ".gitignore"),
          remediation: `fix Worktree root line in ${join(root, "AGENTS.md")}`,
          root,
        });
      }
    }),
  );

  it.effect("reports AGENTS read errors and non-directory roots", () =>
    Effect.gen(function* () {
      const unreadableAgents = initGitRepo();
      mkdirSync(join(unreadableAgents, "AGENTS.md"));
      const agentsResult = yield* run(unreadableAgents);
      expect(agentsResult).toEqual({
        action: "error",
        entry: "",
        ok: false,
        path: join(unreadableAgents, ".gitignore"),
        remediation: `check permissions on ${join(unreadableAgents, "AGENTS.md")}`,
        root: unreadableAgents,
      });

      const fileRoot = initGitRepo();
      writeFileSync(join(fileRoot, ".worktrees"), "file\n", "utf8");
      const fileResult = yield* run(fileRoot);
      expect(fileResult).toEqual({
        action: "error",
        entry: "/.worktrees/",
        ok: false,
        path: join(fileRoot, ".gitignore"),
        remediation: `replace ${join(fileRoot, ".worktrees")} with a directory or update AGENTS.md Worktree root`,
        root: fileRoot,
      });

      const symlinkRoot = initGitRepo();
      mkdirSync(join(symlinkRoot, "real"));
      symlinkSync("real", join(symlinkRoot, ".worktrees"));
      const linkResult = yield* run(symlinkRoot);
      expect(linkResult.ok).toBe(false);
      expect(linkResult.action).toBe("error");
      expect(linkResult.remediation).toContain("update AGENTS.md Worktree root");
    }),
  );

  it.effect("reports git and gitignore file errors with remediation", () =>
    Effect.gen(function* () {
      const root = initGitRepo();
      const spawnFailure = yield* run(root, {
        run: () =>
          Effect.fail(
            PlatformError.systemError({
              _tag: "Unknown",
              description: "spawn failed",
              method: "make",
              module: "ChildProcess",
              pathOrDescriptor: "git",
            }),
          ),
      });
      expect(spawnFailure).toEqual({
        action: "error",
        entry: "/.worktrees/",
        ok: false,
        path: join(root, ".gitignore"),
        remediation: "verify git is installed and the checkout is readable",
        root,
      });

      const exitFailure = yield* run(root, {
        run: () => Effect.succeed({ exitCode: 2, stderr: "bad\n", stdout: "" }),
      });
      expect(exitFailure.action).toBe("error");
      expect(exitFailure.remediation).toBe(
        "verify git is installed and the checkout is readable",
      );

      const unreadable = initGitRepo();
      mkdirSync(join(unreadable, ".gitignore"));
      const unreadableResult = yield* run(unreadable);
      expect(unreadableResult.action).toBe("error");
      expect(unreadableResult.remediation).toBe(
        `check permissions on ${join(unreadable, ".gitignore")}`,
      );

      const unwritable = initGitRepo();
      const unwritablePath = join(unwritable, ".gitignore");
      writeFileSync(unwritablePath, "keep/\n", "utf8");
      chmodSync(unwritable, 0o555);
      const unwritableResult = yield* run(unwritable);
      chmodSync(unwritable, 0o755);
      expect(unwritableResult.action).toBe("error");
      expect(unwritableResult.remediation).toBe(
        `fix permissions on ${unwritablePath}`,
      );
      expect(readFileSync(unwritablePath, "utf8")).toBe("keep/\n");
      expect(existsSync(`${unwritablePath}.tmp`)).toBe(false);
    }),
  );

  it.effect("has parity with shared root config and append helpers", () =>
    Effect.gen(function* () {
      const cases: readonly {
        agents: null | string;
        expectedEntry: string;
        expectedOk: boolean;
        expectedReason?: string;
        rootDir?: string;
      }[] = [
        {
          agents: null,
          expectedEntry: "/.worktrees/",
          expectedOk: true,
        },
        {
          agents: "Worktree root: `custom/wts`\n",
          expectedEntry: "/custom/wts/",
          expectedOk: true,
          rootDir: "custom/wts",
        },
        {
          agents: "Worktree root: custom/wts",
          expectedEntry: "/custom/wts/",
          expectedOk: true,
          rootDir: "custom/wts",
        },
        {
          agents: "Worktree root: one\nWorktree root: two\n",
          expectedEntry: "",
          expectedOk: false,
          expectedReason: "duplicate Worktree root line",
        },
        {
          agents: "Worktree root:\n",
          expectedEntry: "",
          expectedOk: false,
          expectedReason: "empty Worktree root value",
        },
      ];
      for (const item of cases) {
        const root = initGitRepo();
        if (item.agents !== null) {
          writeFileSync(join(root, "AGENTS.md"), item.agents, "utf8");
        }
        if (item.rootDir !== undefined) {
          mkdirSync(join(root, item.rootDir), { recursive: true });
        }
        const result = yield* run(root);
        const parsed = parseWorktreeRootConfig(item.agents ?? "");
        if (!item.expectedOk) {
          expect(parsed).toEqual({
            ok: false,
            reason: item.expectedReason,
          });
          expect(result.ok).toBe(false);
          expect(result.action).toBe("error");
          expect(result.entry).toBe("");
          expect(result.remediation).toBe(
            `fix Worktree root line in ${join(root, "AGENTS.md")}`,
          );
          continue;
        }
        expect(parsed.ok).toBe(true);
        const relativeRoot =
          parsed.ok && parsed.value !== null
            ? parsed.value
            : ".worktrees";
        expect(worktreeRootEntry(relativeRoot)).toBe(item.expectedEntry);
        expect(result).toEqual({
          action: "appended",
          entry: item.expectedEntry,
          ok: true,
          path: join(root, ".gitignore"),
          root,
        });
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(
          appendGitignoreEntry("", item.expectedEntry),
        );
      }
    }),
  );

  it.effect("handles root lstat read errors", () =>
    Effect.gen(function* () {
      const root = initGitRepo();
      writeFileSync(join(root, "AGENTS.md"), "Worktree root: locked/wts\n", "utf8");
      mkdirSync(join(root, "locked"));
      chmodSync(join(root, "locked"), 0o000);
      const result = yield* run(root);
      chmodSync(join(root, "locked"), 0o755);
      expect(result.action).toBe("error");
      expect(result.remediation).toBe(
        `check permissions on ${join(root, "locked/wts")}`,
      );
    }),
  );

  it("spawns the generated bundle for help, usage, and output", () => {
    expect(existsSync(bundlePath)).toBe(true);
    const help = spawnSync(process.execPath, [bundlePath, "--help"], {
      encoding: "utf8",
    });
    expect(help.status).toBe(0);
    expect(help.stdout.trim()).toBe(
      "Usage: node scripts/ensure-gitignore.mjs [--root <repo-root>]",
    );

    for (const args of [["--root"], ["--root="], ["--bogus"]]) {
      const bad = spawnSync(process.execPath, [bundlePath, ...args], {
        encoding: "utf8",
      });
      expect(bad.status).toBe(1);
    }
    const missing = spawnSync(process.execPath, [bundlePath, "--root"], {
      encoding: "utf8",
    });
    expect(missing.stderr).toContain("--root requires a path");
    const empty = spawnSync(process.execPath, [bundlePath, "--root="], {
      encoding: "utf8",
    });
    expect(empty.stderr).toContain("--root requires a path");
    const unknown = spawnSync(process.execPath, [bundlePath, "--bogus"], {
      encoding: "utf8",
    });
    expect(unknown.stderr).toContain('Unknown option "--bogus"');

    const root = initGitRepo();
    const appended = spawnSync(process.execPath, [bundlePath, "--root", root], {
      encoding: "utf8",
    });
    expect(appended.status).toBe(0);
    expect(appended.stdout).toContain('"action": "appended"');
    expect(appended.stdout).toContain('"entry": "/.worktrees/"');
    expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(
      "/.worktrees/\n",
    );

    const cwdRun = spawnSync(
      process.execPath,
      [bundlePath],
      { cwd: initGitRepo(), encoding: "utf8" },
    );
    expect(cwdRun.status).toBe(0);
    expect(cwdRun.stdout).toContain('"ok": true');
  });
});
