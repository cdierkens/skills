import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, PlatformError } from "effect";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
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
const encoder = new TextEncoder();

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function leftoverTemps(root: string): string[] {
  return readdirSync(root)
    .filter((name) => name.startsWith(".gitignore-"))
    .sort();
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function liveWithFileSystem<A, E>(
  wrap: (fs: FileSystem.FileSystem) => FileSystem.FileSystem,
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return effect.pipe(
    Effect.updateService(FileSystem.FileSystem, wrap),
    Effect.provide(NodeServices.layer),
  );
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
  it.effect("writes atomically, preserves mode, and removes the temp file", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-write-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      chmodSync(gitignorePath, 0o600);
      const openCalls: {
        flag: string | undefined;
        mode: number | undefined;
        noFollow: boolean | undefined;
        path: string;
      }[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            openCalls.push({
              flag: options?.flag,
              mode: options?.mode,
              noFollow: options?.noFollow,
              path: targetPath,
            });
            return fs.open(targetPath, options);
          },
        }),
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
      expect(leftoverTemps(root)).toEqual([]);
      expect(openCalls).toHaveLength(1);
      expect(openCalls[0]?.path.startsWith(join(root, ".gitignore-"))).toBe(
        true,
      );
      expect(openCalls[0]?.flag).toBe("wx");
      expect(openCalls[0]?.noFollow).toBe(true);
      expect(openCalls[0]?.mode).toBe(0o600);
    }),
  );

  it.effect("uses 0644 for a new gitignore file", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-new-");
      const gitignorePath = join(root, ".gitignore");
      const openCalls: { mode: number | undefined }[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) => {
            openCalls.push({ mode: options?.mode });
            return fs.open(targetPath, options);
          },
        }),
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "",
          gitignorePath,
        }),
      );
      expect(result).toEqual({ content: "/.worktrees/\n", ok: true });
      expect(lstatSync(gitignorePath).mode & 0o777).toBe(0o644);
      expect(openCalls[0]?.mode).toBe(0o644);
      expect(leftoverTemps(root)).toEqual([]);
    }),
  );

  it.effect("leaves a pre-existing .gitignore.tmp symlink or file untouched", () =>
    Effect.gen(function* () {
      for (const kind of ["symlink", "file"] as const) {
        const root = tempDir(`chris-skills-gitignore-preexisting-${kind}-`);
        const gitignorePath = join(root, ".gitignore");
        const legacyTemp = `${gitignorePath}.tmp`;
        const outside = join(root, "outside.txt");
        writeFileSync(gitignorePath, "keep/\n", "utf8");
        writeFileSync(outside, "outside\n", "utf8");
        chmodSync(outside, 0o600);
        if (kind === "symlink") {
          symlinkSync(outside, legacyTemp);
        } else {
          writeFileSync(legacyTemp, "regular-temp\n", "utf8");
          chmodSync(legacyTemp, 0o640);
        }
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
        if (kind === "symlink") {
          expect(lstatSync(legacyTemp).isSymbolicLink()).toBe(true);
          expect(readlinkSync(legacyTemp)).toBe(outside);
        } else {
          expect(readFileSync(legacyTemp, "utf8")).toBe("regular-temp\n");
          expect(lstatSync(legacyTemp).mode & 0o777).toBe(0o640);
        }
        expect(readFileSync(outside, "utf8")).toBe("outside\n");
        expect(lstatSync(outside).mode & 0o777).toBe(0o600);
        expect(leftoverTemps(root).filter((name) => name !== ".gitignore.tmp")).toEqual(
          [],
        );
      }
    }),
  );

  it.effect("retries seeded candidate collisions without touching occupied paths", () =>
    Effect.gen(function* () {
      for (const kind of ["symlink", "regular"] as const) {
        const root = tempDir(`chris-skills-gitignore-seeded-${kind}-`);
        const gitignorePath = join(root, ".gitignore");
        writeFileSync(gitignorePath, "keep/\n", "utf8");
        const occupied = join(root, ".gitignore-occupied.tmp");
        const free = join(root, ".gitignore-free.tmp");
        const outside = join(root, "outside.txt");
        writeFileSync(outside, "outside\n", "utf8");
        chmodSync(outside, 0o600);
        if (kind === "symlink") {
          symlinkSync(outside, occupied);
        } else {
          writeFileSync(occupied, "occupied\n", "utf8");
          chmodSync(occupied, 0o640);
        }
        const attempts: number[] = [];
        const ops: GitignoreWriteOps = {
          candidate: (attempt, directory) => {
            attempts.push(attempt);
            return Effect.succeed(
              attempt === 1 ? occupied : join(directory, ".gitignore-free.tmp"),
            );
          },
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
          content: "keep/\n/.worktrees/\n",
          ok: true,
        });
        expect(attempts).toEqual([1, 2]);
        expect(readFileSync(gitignorePath, "utf8")).toBe(
          "keep/\n/.worktrees/\n",
        );
        if (kind === "symlink") {
          expect(readlinkSync(occupied)).toBe(outside);
        } else {
          expect(readFileSync(occupied, "utf8")).toBe("occupied\n");
          expect(lstatSync(occupied).mode & 0o777).toBe(0o640);
        }
        expect(readFileSync(outside, "utf8")).toBe("outside\n");
        expect(lstatSync(outside).mode & 0o777).toBe(0o600);
        expect(existsSync(free)).toBe(false);
        expect(leftoverTemps(root).filter((name) => name !== ".gitignore-occupied.tmp")).toEqual(
          [],
        );
      }
    }),
  );

  it.effect("retries injected alreadyExists without removing the collision", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-already-exists-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      let createCalls = 0;
      const removeCalls: string[] = [];
      const renamed: { targetPath: string; tempPath: string; }[] = [];
      const ops: GitignoreWriteOps = {
        createTempFile: () => {
          createCalls += 1;
          return createCalls === 1
            ? Effect.succeed({
                alreadyExists: true,
                message: "exists",
                ok: false as const,
              })
            : Effect.succeed({
                ok: true as const,
                tempPath: join(root, ".gitignore-confirmed.tmp"),
              });
        },
        removeTemp: (tempPath) => {
          removeCalls.push(tempPath);
          return Effect.succeed({ ok: true as const });
        },
        renameTemp: (tempPath, targetPath) => {
          renamed.push({ targetPath, tempPath });
          return Effect.succeed({ ok: true as const });
        },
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
        content: "keep/\n/.worktrees/\n",
        ok: true,
      });
      expect(createCalls).toBe(2);
      expect(removeCalls).toEqual([]);
      expect(renamed).toEqual([
        {
          targetPath: gitignorePath,
          tempPath: join(root, ".gitignore-confirmed.tmp"),
        },
      ]);
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it.effect("fails after exactly ten collisions", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-exhausted-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      let createCalls = 0;
      const removeCalls: string[] = [];
      const ops: GitignoreWriteOps = {
        createTempFile: () => {
          createCalls += 1;
          return Effect.succeed({
            alreadyExists: true,
            message: "exists",
            ok: false as const,
          });
        },
        removeTemp: (tempPath) => {
          removeCalls.push(tempPath);
          return Effect.succeed({ ok: true as const });
        },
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
        message: "could not create unique temp file",
        ok: false,
        tempRemoved: false,
      });
      expect(createCalls).toBe(10);
      expect(removeCalls).toEqual([]);
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it.effect("stops on create failure without removing anything", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-create-fail-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      let removeCalls = 0;
      const ops: GitignoreWriteOps = {
        createTempFile: () =>
          Effect.succeed({
            message: "create failed",
            ok: false as const,
          }),
        removeTemp: () => {
          removeCalls += 1;
          return Effect.succeed({ ok: true as const });
        },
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
        message: "create failed",
        ok: false,
        tempRemoved: false,
      });
      expect(removeCalls).toBe(0);
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it.effect("preserves original bytes and cleans confirmed temp on rename failure", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-rename-");
      const gitignorePath = join(root, ".gitignore");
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
      expect(leftoverTemps(root)).toEqual([]);
    }),
  );

  it.effect("reports temp removal failure without touching original bytes", () =>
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

  it.effect("maps non-EEXIST open failures through a real filesystem wrapper", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-open-fail-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      const denied = PlatformError.systemError({
        _tag: "PermissionDenied",
        description: "open denied",
        method: "open",
        module: "FileSystem",
        pathOrDescriptor: join(root, ".gitignore-test.tmp"),
      });
      const removed: string[] = [];
      const opened: string[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, _options) => {
            opened.push(targetPath);
            return Effect.fail(denied);
          },
          remove: (targetPath) => {
            removed.push(targetPath);
            return fs.remove(targetPath);
          },
        }),
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
        }),
      );
      expect(result).toEqual({
        message: denied.message,
        ok: false,
        tempRemoved: false,
      });
      expect(opened).toHaveLength(1);
      expect(opened[0]?.startsWith(join(root, ".gitignore-"))).toBe(true);
      expect(removed).toEqual([]);
      expect(leftoverTemps(root)).toEqual([]);
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it.effect("maps writeAll failures through a real filesystem wrapper and cleans the candidate", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-writeall-fail-");
      const gitignorePath = join(root, ".gitignore");
      writeFileSync(gitignorePath, "keep/\n", "utf8");
      const denied = PlatformError.systemError({
        _tag: "PermissionDenied",
        description: "write denied",
        method: "writeAll",
        module: "FileSystem",
        pathOrDescriptor: join(root, ".gitignore-test.tmp"),
      });
      let writeAttempts = 0;
      const removed: string[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            fs.open(targetPath, options).pipe(
              Effect.map((file) => ({
                ...file,
                writeAll: () => {
                  writeAttempts += 1;
                  return Effect.fail(denied);
                },
              })),
            ),
          remove: (targetPath) => {
            removed.push(targetPath);
            return fs.remove(targetPath);
          },
        }),
        writeGitignoreEntry({
          entry: "/.worktrees/",
          existing: "keep/\n",
          gitignorePath,
        }),
      );
      expect(result).toEqual({
        message: denied.message,
        ok: false,
        tempRemoved: false,
      });
      expect(writeAttempts).toBe(1);
      expect(removed).toHaveLength(1);
      expect(removed[0]?.startsWith(join(root, ".gitignore-"))).toBe(true);
      expect(leftoverTemps(root)).toEqual([]);
      expect(readFileSync(gitignorePath, "utf8")).toBe("keep/\n");
    }),
  );

  it.effect("writes the appended bytes through the opened handle", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-gitignore-handle-");
      const gitignorePath = join(root, ".gitignore");
      const writes: Uint8Array[] = [];
      const result = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            fs.open(targetPath, options).pipe(
              Effect.map((file) => ({
                ...file,
                writeAll: (bytes: Uint8Array) => {
                  writes.push(bytes);
                  return file.writeAll(bytes);
                },
              })),
            ),
        }),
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
      expect(writes).toHaveLength(1);
      expect(Array.from(writes[0] ?? new Uint8Array())).toEqual(
        Array.from(encoder.encode("keep/\n/.worktrees/\n")),
      );
      expect(readFileSync(gitignorePath, "utf8")).toBe(
        "keep/\n/.worktrees/\n",
      );
      expect(leftoverTemps(root)).toEqual([]);
    }),
  );
});
