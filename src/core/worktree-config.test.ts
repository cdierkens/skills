import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { GitignoreWriteOps } from "./worktree-config";

import {
  appendGitignoreEntry,
  parseWorktreeRootConfig,
  worktreeRootEntry,
  writeGitignoreEntry,
} from "./worktree-config";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return realpathSync(dir);
}

describe("parseWorktreeRootConfig", () => {
  it("parses literal lines with backticks and trims and ignores prose", () => {
    expect(parseWorktreeRootConfig("")).toEqual({ ok: true, value: null });
    expect(
      parseWorktreeRootConfig("# Notes\nWorktree root: .worktrees\n"),
    ).toEqual({ ok: true, value: ".worktrees" });
    expect(
      parseWorktreeRootConfig("Worktree root: `custom/wts`\r\n"),
    ).toEqual({ ok: true, value: "custom/wts" });
    expect(parseWorktreeRootConfig("Worktree root: custom/wts")).toEqual({
      ok: true,
      value: "custom/wts",
    });
  });

  it("reports exact duplicate and empty reasons", () => {
    expect(
      parseWorktreeRootConfig(
        "Worktree root: one\nWorktree root: two\n",
      ),
    ).toEqual({ ok: false, reason: "duplicate Worktree root line" });
    expect(parseWorktreeRootConfig("Worktree root: \n")).toEqual({
      ok: false,
      reason: "empty Worktree root value",
    });
    expect(parseWorktreeRootConfig("Worktree root: ``\n")).toEqual({
      ok: false,
      reason: "empty Worktree root value",
    });
    expect(parseWorktreeRootConfig("Worktree root:")).toEqual({
      ok: false,
      reason: "empty Worktree root value",
    });
  });
});

describe("worktreeRootEntry and appendGitignoreEntry", () => {
  it("formats root entries and newline append rules exactly", () => {
    expect(worktreeRootEntry(".worktrees")).toBe("/.worktrees/");
    expect(worktreeRootEntry("custom/wts")).toBe("/custom/wts/");
    expect(appendGitignoreEntry("", "/.worktrees/")).toBe("/.worktrees/\n");
    expect(appendGitignoreEntry("node_modules/\n", "/.worktrees/")).toBe(
      "node_modules/\n/.worktrees/\n",
    );
    expect(appendGitignoreEntry("node_modules/", "/.worktrees/")).toBe(
      "node_modules/\n/.worktrees/\n",
    );
  });
});

describe("writeGitignoreEntry", () => {
  it("writes atomically, preserves mode, and removes the temp file", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-write-");
      const gitignorePath = join(root, ".gitignore");
      const tempPath = `${gitignorePath}.tmp`;
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      chmodSync(gitignorePath, 0o600);
      const result = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
        }),
      );
      expect(result).toEqual({
        content: "keep/\n/.worktrees/\n",
        ok: true,
      });
      expect(readFileSync(gitignorePath, "utf8")).toBe(
        "keep/\n/.worktrees/\n",
      );
      expect(lstatSync(gitignorePath).mode & 0o777).toBe(0o600);
      expect(existsSync(tempPath)).toBe(false);
    }),
  );

  it("uses 0644 for a new gitignore file", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-new-");
      const gitignorePath = join(root, ".gitignore");
      const result = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "",
          gitignorePath,
        }),
      );
      expect(result).toEqual({ content: "/.worktrees/\n", ok: true });
      expect(lstatSync(gitignorePath).mode & 0o777).toBe(0o644);
    }),
  );

  it("preserves original bytes and cleans temp on injected rename failure", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-rename-");
      const gitignorePath = join(root, ".gitignore");
      const tempPath = `${gitignorePath}.tmp`;
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      const ops: GitignoreWriteOps = {
        renameTemp: () =>
          Effect.succeed({ message: "rename failed", ok: false as const }),
      };
      const result = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
          ops,
        }),
      );
      expect(result).toEqual({
        message: "rename failed",
        ok: false,
        tempRemoved: true,
      });
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
      expect(existsSync(tempPath)).toBe(false);
    }),
  );

  it("reports temp removal failure without touching original bytes", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-remove-fail-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      const ops: GitignoreWriteOps = {
        removeTemp: () =>
          Effect.succeed({ message: "remove failed", ok: false as const }),
        renameTemp: () =>
          Effect.succeed({ message: "rename failed", ok: false as const }),
      };
      const result = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
          ops,
        }),
      );
      expect(result).toEqual({
        message: "rename failed",
        ok: false,
        tempRemoved: false,
      });
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it("maps injected write failures and temp removal outcomes", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-write-fail-");
      const gitignorePath = join(root, ".gitignore");
      const tempPath = `${gitignorePath}.tmp`;
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      const withSuccessRemove: GitignoreWriteOps = {
        removeTemp: () => Effect.succeed({ ok: true as const }),
        writeTemp: () =>
          Effect.succeed({ message: "write failed", ok: false as const }),
      };
      const cleaned = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
          ops: withSuccessRemove,
        }),
      );
      expect(cleaned).toEqual({
        message: "write failed",
        ok: false,
        tempRemoved: true,
      });
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");

      const withFailureRemove: GitignoreWriteOps = {
        removeTemp: () =>
          Effect.succeed({ message: "remove failed", ok: false as const }),
        writeTemp: () =>
          Effect.succeed({ message: "write failed", ok: false as const }),
      };
      const uncleaned = yield* live(
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
          ops: withFailureRemove,
        }),
      );
      expect(uncleaned).toEqual({
        message: "write failed",
        ok: false,
        tempRemoved: false,
      });
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
      expect(existsSync(tempPath)).toBe(false);
    }),
  );
});
