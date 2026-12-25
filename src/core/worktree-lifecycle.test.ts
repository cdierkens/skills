import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, PlatformError } from "effect";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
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
import { dirname, join } from "node:path";

import type { RelinkWorktreeAction } from "./link";
import type {
  CommandOptions,
  CommandResult,
  CommandRunner,
} from "./tracker/types";

import { applyRelinkAction, inspectWorktreeLinks } from "./link";
import { nodeCommandRunner } from "./tracker/command-runner";
import {
  applyWorktreeRepairs,
  auditWorktrees,
  type CopyIncludeOps,
  copyWorktreeIncludes,
  createWorktree,
  removeWorktree,
} from "./worktree";
import {
  appendGitignoreEntry,
  parseWorktreeRootConfig,
  worktreeRootEntry,
} from "./worktree-config";
import { shellQuote } from "./worktree-types";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

interface RunResult {
  exitCode: number;
  stderr: string[];
  stdout: string[];
}

interface SetupCall {
  args: readonly string[];
  command: string;
  options: CommandOptions | undefined;
}

type SnapshotEntry =
  | { contentBytes: Uint8Array; mode: number; type: "file" }
  | { linkTarget: string; type: "symlink" };

function addSkill(repo: string, id: string): void {
  commitFile(
    repo,
    `skills/meta/${id}/SKILL.md`,
    `---\nname: ${id}\ndescription: Demo skill for tests.\n---\n\n# Demo\n`,
  );
}

function addWorktree(
  repo: string,
  name: string,
  branch: string,
  options: { detach?: boolean } = {},
): string {
  const worktreePath = join(repo, ".worktrees", name);
  if (options.detach === true) {
    git(repo, ["worktree", "add", "-q", "--detach", worktreePath]);
  } else {
    git(repo, ["worktree", "add", "-q", "-b", branch, worktreePath]);
  }
  return realpathSync(worktreePath);
}

function commitFile(repo: string, relativePath: string, content: string): void {
  const full = join(repo, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
  git(repo, ["add", relativePath]);
  git(repo, ["commit", "-qm", `add ${relativePath}`]);
}

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function initRepo(options: {
  ignoreWorktrees?: boolean;
  remote?: boolean;
} = {}): string {
  return initRepoIn(tempDir("chris-skills-lifecycle-repo-"), options);
}

function initRepoIn(
  repo: string,
  options: {
    ignoreWorktrees?: boolean;
    remote?: boolean;
  } = {},
): string {
  mkdirSync(repo, { recursive: true });
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.email", "test@example.com"]);
  git(repo, ["config", "user.name", "Test User"]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(repo, "README.md"), "init\n", "utf8");
  git(repo, ["add", "README.md"]);
  git(repo, ["commit", "-qm", "init"]);
  if (options.ignoreWorktrees !== false) {
    commitFile(repo, ".gitignore", "/.worktrees/\n");
  }
  if (options.remote !== false) {
    const bare = tempDir("chris-skills-lifecycle-origin-");
    git(bare, ["init", "-q", "--bare"]);
    git(repo, ["remote", "add", "origin", bare]);
    git(repo, ["push", "-q", "origin", "main"]);
    git(repo, ["fetch", "-q", "origin", "main"]);
    git(repo, [
      "symbolic-ref",
      "refs/remotes/origin/HEAD",
      "refs/remotes/origin/main",
    ]);
  }
  return realpathSync(repo);
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function makeRunner(
  handler: (
    command: string,
    args: readonly string[],
    options?: CommandOptions,
  ) => CommandResult | undefined,
): CommandRunner<ChildProcessSpawner> {
  return (command, args, options) => {
    const custom = handler(command, args, options);
    if (custom !== undefined) return Effect.succeed(custom);
    return nodeCommandRunner(command, args, options);
  };
}

function normalize(result: {
  events: { line: string; stream: "stderr" | "stdout" }[];
  exitCode: number;
}): RunResult {
  return {
    exitCode: result.exitCode,
    stderr: result.events
      .filter((event) => event.stream === "stderr")
      .map((event) => event.line),
    stdout: result.events
      .filter((event) => event.stream === "stdout")
      .map((event) => event.line),
  };
}

function originDirectories(repo: string, ref: string): string[] {
  const directories = new Set<string>();
  const listing = execFileSync(
    "git",
    ["-C", repo, "ls-tree", "-r", "-z", "--name-only", ref],
    { encoding: "utf8" },
  );
  for (const record of listing.split("\0")) {
    if (record.length === 0) continue;
    const parts = record.split("/");
    for (let index = 1; index < parts.length; index += 1) {
      directories.add(parts.slice(0, index).join("/"));
    }
  }
  return [...directories].sort();
}

function pushOrigin(repo: string): void {
  git(repo, ["push", "-q", "origin", "main"]);
}

function runApply(
  cwd: string,
  homeDir: string,
  run: CommandRunner<ChildProcessSpawner> = nodeCommandRunner,
): Effect.Effect<RunResult> {
  return live(applyWorktreeRepairs({ cwd, homeDir, run })).pipe(
    Effect.map(normalize),
  );
}

function runCreate(
  cwd: string,
  homeDir: string,
  branch: string,
  run: CommandRunner<ChildProcessSpawner> = nodeCommandRunner,
): Effect.Effect<RunResult> {
  return live(
    createWorktree({ branch, cwd, homeDir, run }),
  ).pipe(Effect.map(normalize));
}

function runRemove(
  cwd: string,
  homeDir: string,
  branch: string,
  mergedHead: string,
  run: CommandRunner<ChildProcessSpawner> = nodeCommandRunner,
): Effect.Effect<RunResult> {
  return live(
    removeWorktree({ branch, cwd, homeDir, mergedHead, run }),
  ).pipe(Effect.map(normalize));
}

function snapshotDirectories(
  root: string,
  excludeRelative: readonly string[] = [],
): string[] {
  const directories: string[] = [];
  if (!existsSync(root)) return directories;
  const walk = (dir: string): void => {
    const children = readdirSync(dir, { withFileTypes: true }).sort(
      (left, right) => left.name.localeCompare(right.name),
    );
    for (const child of children) {
      if (child.name === ".git") continue;
      const full = join(dir, child.name);
      const relative = full.slice(root.length + 1);
      if (excludeRelative.includes(relative)) continue;
      const stat = lstatSync(full);
      if (stat.isDirectory()) {
        directories.push(relative);
        walk(full);
      }
    }
  };
  walk(root);
  return directories.sort();
}

function snapshotOriginTree(
  repo: string,
  ref: string,
): Record<string, SnapshotEntry> {
  const entries: Record<string, SnapshotEntry> = {};
  const listing = execFileSync(
    "git",
    ["-C", repo, "ls-tree", "-r", "-z", ref],
    { encoding: "utf8" },
  );
  for (const record of listing.split("\0")) {
    if (record.length === 0) continue;
    const tabIndex = record.indexOf("\t");
    const metadata = record.slice(0, tabIndex);
    const relative = record.slice(tabIndex + 1);
    const [modeText, _type, objectId] = metadata.split(" ");
    const gitMode = Number.parseInt(modeText ?? "0", 8);
    if (modeText === "120000") {
      const target = execFileSync(
        "git",
        ["-C", repo, "cat-file", "-p", objectId ?? ""],
        { encoding: "utf8" },
      );
      entries[relative] = { linkTarget: target, type: "symlink" };
    } else {
      const bytes = new Uint8Array(
        execFileSync("git", ["-C", repo, "cat-file", "-p", objectId ?? ""]),
      );
      entries[relative] = {
        contentBytes: bytes,
        mode: gitMode & 0o777,
        type: "file",
      };
    }
  }
  return entries;
}

function snapshotTree(
  root: string,
  excludeRelative: readonly string[] = [],
): Record<string, SnapshotEntry> {
  const entries: Record<string, SnapshotEntry> = {};
  if (!existsSync(root)) return entries;
  const walk = (dir: string): void => {
    const children = readdirSync(dir, { withFileTypes: true }).sort(
      (left, right) => left.name.localeCompare(right.name),
    );
    for (const child of children) {
      if (child.name === ".git") continue;
      const full = join(dir, child.name);
      const relative = full.slice(root.length + 1);
      if (excludeRelative.includes(relative)) continue;
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        entries[relative] = {
          linkTarget: readlinkSync(full),
          type: "symlink",
        };
      } else if (stat.isDirectory()) {
        walk(full);
      } else {
        entries[relative] = {
          contentBytes: new Uint8Array(readFileSync(full)),
          mode: stat.mode & 0o777,
          type: "file",
        };
      }
    }
  };
  walk(root);
  return entries;
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

describe("createWorktree", () => {
  it.effect("creates a worktree, copies includes, and runs setup in order", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      commitFile(
        repo,
        "AGENTS.md",
        "Worktree root: .worktrees\nWorktree include: .env\n",
      );
      commitFile(repo, "package.json", JSON.stringify({
        packageManager: "pnpm@11.9.0",
        scripts: { codegen: "echo gen", typecheck: "echo check" },
      }));
      commitFile(repo, "pnpm-lock.yaml", "lockfileVersion: 9\n");
      mkdirSync(join(repo, ".env"), { recursive: true });
      writeFileSync(join(repo, ".env/token"), "secret\n", "utf8");
      chmodSync(join(repo, ".env/token"), 0o600);
      git(repo, ["config", "core.excludesFile", join(homeDir, "ignore")]);
      writeFileSync(join(homeDir, "ignore"), ".env/\n", "utf8");
      // Ensure .env is ignored through .gitignore in the repo.
      commitFile(repo, ".gitignore", "/.worktrees/\n.env/\n");
      pushOrigin(repo);

      const calls: SetupCall[] = [];
      const runner = makeRunner((command, args, options) => {
        if (command === "git") return undefined;
        calls.push({ args: [...args], command, options });
        return { exitCode: 0, stderr: "", stdout: "" };
      });
      const result = yield* runCreate(repo, homeDir, "feat/demo", runner);
      const worktree = join(repo, ".worktrees/feat/demo");
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toEqual([
        `info repository ${repo}`,
        "info default-branch main",
        "action fetch-default origin/main",
        `action create-worktree ${worktree}`,
        "action copy-include .env",
        "action setup install pnpm",
        "action setup codegen pnpm",
        "action setup typecheck pnpm",
        `info worktree ${worktree} ready`,
      ]);
      expect(git(repo, ["branch", "--show-current"]).trim()).toBe("main");
      expect(git(repo, ["worktree", "list", "--porcelain"])).toContain(
        `worktree ${worktree}`,
      );
      expect(git(repo, ["branch", "--list", "feat/demo"]).includes("feat/demo")).toBe(true);
      expect(readFileSync(join(worktree, ".env/token"), "utf8")).toBe("secret\n");
      expect(lstatSync(join(worktree, ".env/token")).mode & 0o777).toBe(0o600);
      expect(calls.map((call) => [call.command, ...call.args])).toEqual([
        ["pnpm", "install", "--frozen-lockfile"],
        ["pnpm", "run", "codegen"],
        ["pnpm", "run", "typecheck"],
      ]);
      for (const call of calls) {
        expect(call.options).toEqual({ cwd: worktree });
      }
    }),
  );

  it.effect("switches a clean main checkout to default after fetch", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      git(repo, ["switch", "-qc", "feature/work"]);
      const result = yield* runCreate(repo, homeDir, "feat/demo");
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("action switch-main main");
      expect(git(repo, ["branch", "--show-current"]).trim()).toBe("main");
      expect(result.stdout).toContain("info setup skipped no-package-json");
      expect(result.stdout).toEqual([
        `info repository ${repo}`,
        "info default-branch main",
        "action fetch-default origin/main",
        "action switch-main main",
        `action create-worktree ${join(repo, ".worktrees/feat/demo")}`,
        "info setup skipped no-package-json",
        `info worktree ${join(repo, ".worktrees/feat/demo")} ready`,
      ]);
    }),
  );

  it.effect("creates a tracking local default branch when missing after fetch", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      git(repo, ["switch", "-qc", "feature/work"]);
      git(repo, ["branch", "-D", "main"]);
      const result = yield* runCreate(repo, homeDir, "feat/demo");
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("action switch-main main");
      expect(git(repo, ["branch", "--show-current"]).trim()).toBe("main");
      expect(git(repo, ["config", "--get", "branch.main.remote"]).trim()).toBe(
        "origin",
      );
    }),
  );

  it.effect("stops on fetch failure and dirty main with no creation", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const fetchRepo = initRepo();
      const beforeList = git(fetchRepo, ["worktree", "list", "--porcelain"]);
      const beforeRefs = git(fetchRepo, ["for-each-ref"]);
      const failing = makeRunner((command, args) => {
        if (command === "git" && args.includes("fetch")) {
          return { exitCode: 1, stderr: "network down\n", stdout: "" };
        }
        return undefined;
      });
      const fetchFailed = yield* runCreate(
        fetchRepo,
        homeDir,
        "feat/demo",
        failing,
      );
      expect(fetchFailed.exitCode).toBe(1);
      expect(fetchFailed.stderr).toEqual([
        "fail fetch-default: network down",
        `remediation: git -C ${fetchRepo} fetch origin main`,
      ]);
      expect(git(fetchRepo, ["worktree", "list", "--porcelain"])).toBe(
        beforeList,
      );
      expect(git(fetchRepo, ["for-each-ref"])).toBe(beforeRefs);
      expect(existsSync(join(fetchRepo, ".worktrees/feat/demo"))).toBe(false);

      const dirtyRepo = initRepo();
      writeFileSync(join(dirtyRepo, "README.md"), "changed\n", "utf8");
      const dirty = yield* runCreate(dirtyRepo, homeDir, "feat/demo");
      expect(dirty.exitCode).toBe(1);
      expect(dirty.stderr).toContain(
        "fail main-checkout: 1 tracked change(s), 0 unrelated untracked file(s)",
      );
      expect(dirty.stderr).toContain(
        `remediation: review with git -C ${dirtyRepo} status --short; move or commit changes before rerunning`,
      );
      expect(existsSync(join(dirtyRepo, ".worktrees/feat/demo"))).toBe(false);
    }),
  );

  it.effect("rejects invalid include config before fetch or actions", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const repo = initRepo();
      commitFile(repo, "AGENTS.md", "Worktree include: /abs/path\n");
      const calls: (readonly string[])[] = [];
      const runner = makeRunner((command, args) => {
        if (command === "git") calls.push(args);
        return undefined;
      });
      const result = yield* runCreate(repo, homeDir, "feat/demo", runner);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toEqual([
        "fail include: /abs/path absolute path",
        `remediation: fix Worktree include lines in ${repo}/AGENTS.md`,
      ]);
      expect(result.stdout.some((line) => line.startsWith("action "))).toBe(false);
      expect(calls.some((args) => args.includes("fetch"))).toBe(false);
      expect(calls.some((args) => args.includes("worktree") && args.includes("add"))).toBe(false);
    }),
  );

  it.effect("validates branch, target path, and include errors", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const repo = initRepo();
      const empty = yield* runCreate(repo, homeDir, "   ");
      expect(empty.exitCode).toBe(1);
      expect(empty.stderr).toEqual([
        "fail branch: branch is required",
        `remediation: provide a short-lived branch name under ${repo}/.worktrees`,
      ]);
      const invalid = yield* runCreate(repo, homeDir, "-bad");
      expect(invalid.exitCode).toBe(1);
      expect(invalid.stderr).toEqual([
        "fail branch: -bad is invalid",
        "remediation: use a branch name accepted by git check-ref-format",
      ]);
      const escape = yield* runCreate(repo, homeDir, "../escaped");
      expect(escape.exitCode).toBe(1);
      expect(escape.stderr).toEqual([
        "fail branch: ../escaped is invalid",
        "remediation: use a branch name accepted by git check-ref-format",
      ]);

      const escapeRepo = initRepo();
      const outside = tempDir("chris-skills-lifecycle-outside-");
      mkdirSync(join(escapeRepo, ".worktrees"), { recursive: true });
      symlinkSync(outside, join(escapeRepo, ".worktrees/link"), "dir");
      const escaped = yield* runCreate(escapeRepo, homeDir, "link/wt");
      expect(escaped.exitCode).toBe(1);
      expect(escaped.stderr).toEqual([
        "fail branch: link/wt escapes worktree root",
        `remediation: use a short-lived branch name under ${escapeRepo}/.worktrees`,
      ]);

      git(repo, ["branch", "existing"]);
      const existing = yield* runCreate(repo, homeDir, "existing");
      expect(existing.exitCode).toBe(1);
      expect(existing.stderr).toEqual([
        "fail branch: existing already exists",
        "remediation: choose a different branch name",
      ]);

      const target = join(repo, ".worktrees/feat/taken");
      mkdirSync(target, { recursive: true });
      const taken = yield* runCreate(repo, homeDir, "feat/taken");
      expect(taken.exitCode).toBe(1);
      expect(taken.stderr).toEqual([
        `fail worktree-path: ${target} already exists`,
        `remediation: remove or rename ${target} before creating the worktree`,
      ]);
    }),
  );

  it.effect("fails package setup and setup command with exact lines", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      for (const [packageJson, reason] of [
        ["{", "invalid package.json"],
        ["[]", "invalid package.json"],
        ['{"packageManager": null}', "invalid package.json"],
        ['{"packageManager":"pnpm@1.2"}', "invalid packageManager pnpm@1.2"],
        ['{"packageManager":"yarn@berry"}', "invalid packageManager yarn@berry"],
        ['{"packageManager":"bun@1.0.0"}', "unsupported packageManager bun@1.0.0"],
        ['{"scripts":{"codegen":1}}', "invalid scripts"],
        ["{}", "no packageManager or lockfile"],
      ] as const) {
        const repo = initRepo();
        commitFile(repo, "package.json", packageJson);
        pushOrigin(repo);
        const result = yield* runCreate(repo, homeDir, "feat/demo");
        const worktree = join(repo, ".worktrees/feat/demo");
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toEqual([
          `fail package-setup: ${reason}`,
          "remediation: fix package.json packageManager, scripts, or lockfile in the worktree",
        ]);
        expect(result.stdout.some((line) => line === `info worktree ${worktree} ready`)).toBe(false);
      }

      const multiple = initRepo();
      commitFile(multiple, "package.json", "{}");
      commitFile(multiple, "pnpm-lock.yaml", "x\n");
      commitFile(multiple, "package-lock.json", "{}\n");
      pushOrigin(multiple);
      const multipleResult = yield* runCreate(multiple, homeDir, "feat/demo");
      expect(multipleResult.stderr[0]).toBe("fail package-setup: multiple lockfiles");

      const conflict = initRepo();
      commitFile(conflict, "package.json", '{"packageManager":"pnpm@11.9.0"}');
      commitFile(conflict, "package-lock.json", "{}\n");
      pushOrigin(conflict);
      const conflictResult = yield* runCreate(conflict, homeDir, "feat/demo");
      expect(conflictResult.stderr[0]).toBe(
        "fail package-setup: packageManager pnpm conflicts with lockfile package-lock.json",
      );

      const failRepo = initRepo();
      commitFile(
        failRepo,
        "package.json",
        '{"packageManager":"yarn@1.22.22","scripts":{"typecheck":"echo t"}}',
      );
      commitFile(failRepo, "yarn.lock", "lock\n");
      pushOrigin(failRepo);
      const calls: (readonly string[])[] = [];
      const runner = makeRunner((command, args) => {
        if (command === "git") return undefined;
        calls.push([command, ...args]);
        if (args[0] === "install") {
          return { exitCode: 1, stderr: "install failed\n", stdout: "" };
        }
        return { exitCode: 0, stderr: "", stdout: "" };
      });
      const failed = yield* runCreate(failRepo, homeDir, "feat/demo", runner);
      const worktree = join(failRepo, ".worktrees/feat/demo");
      expect(failed.exitCode).toBe(1);
      expect(failed.stderr).toEqual([
        "fail setup install: yarn install --frozen-lockfile exited 1",
        `remediation: inspect ${worktree}, fix install and rerun setup inside the worktree, or manually remove the unready worktree and branch feat/demo before rerunning pnpm dev worktree --create feat/demo`,
      ]);
      expect(calls).toEqual([["yarn", "install", "--frozen-lockfile"]]);
      expect(failed.stdout.some((line) => line === `info worktree ${worktree} ready`)).toBe(false);
    }), 20000);
});

describe("applyWorktreeRepairs", () => {
  it.effect("switches main, appends ignore, relinks, moves reports, and removes", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "feat", "feat/done");
      const report = join(worktree, "docs/reports/r.report.json");
      mkdirSync(dirname(report), { recursive: true });
      writeFileSync(report, '{"ok":true}\n', "utf8");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), linkPath, "dir");
      const externalDir = tempDir("chris-skills-lifecycle-external-");
      symlinkSync(externalDir, join(claudeDir, "external"), "dir");
      git(repo, ["switch", "-qc", "feature/work"]);
      // Worktree branch is at main's earlier HEAD; feature/work is not merged.
      const before = yield* live(
        inspectWorktreeLinks({
          homeDir,
          mainCheckout: repo,
          worktreePaths: [worktree],
          worktreeRoot: join(repo, ".worktrees"),
        }),
      );
      expect(before.actions).toHaveLength(1);
      expect(before.actions[0]?.sourcePath).toBe(join(repo, "skills/meta/alpha"));
      expect(before.actions[0]?.worktreePath).toBe(worktree);
      expect(readlinkSync(linkPath)).toBe(join(worktree, "skills/meta/alpha"));

      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(git(repo, ["branch", "--show-current"]).trim()).toBe("main");
      expect(result.stdout).toContain("action switch-main main");
      expect(result.stdout).toContain("action relink claude alpha");
      expect(readlinkSync(linkPath)).toBe(join(repo, "skills/meta/alpha"));
      expect(readlinkSync(join(claudeDir, "external"))).toBe(externalDir);
      expect(result.stdout).toContain(
        "action move-report docs/reports/r.report.json",
      );
      expect(readFileSync(join(repo, "docs/reports/r.report.json"), "utf8")).toBe(
        '{"ok":true}\n',
      );
      expect(existsSync(report)).toBe(false);
      expect(result.stdout).toContain(`action remove-worktree ${worktree}`);
      expect(result.stdout).toContain("action delete-branch feat/done");
      expect(existsSync(worktree)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/done"]).trim()).toBe("");

      const actionIndexes = result.stdout
        .map((line, index) => ({ index, line }))
        .filter((entry) => entry.line.startsWith("action "));
      expect(actionIndexes.map((entry) => entry.line)).toEqual([
        "action switch-main main",
        "action relink claude alpha",
        "action move-report docs/reports/r.report.json",
        `action remove-worktree ${worktree}`,
        "action delete-branch feat/done",
      ]);
    }),
  );

  it.effect("reports dirty, locked, detached, and unmerged skips with precedence", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const lockedDirty = addWorktree(repo, "locked-dirty", "feat/locked-dirty");
      writeFileSync(join(lockedDirty, "dirty.txt"), "dirty\n", "utf8");
      git(repo, ["worktree", "lock", "--reason", "busy", lockedDirty]);
      const dirty = addWorktree(repo, "dirty", "feat/dirty");
      writeFileSync(join(dirty, "dirty.txt"), "dirty\n", "utf8");
      const detached = addWorktree(repo, "detached", "", { detach: true });
      const unmerged = addWorktree(repo, "unmerged", "feat/unmerged");
      writeFileSync(join(unmerged, "new.txt"), "new\n", "utf8");
      git(unmerged, ["add", "new.txt"]);
      git(unmerged, ["commit", "-qm", "new"]);
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain(`info remove-skip ${lockedDirty} locked`);
      expect(result.stdout).toContain(`info remove-skip ${dirty} dirty`);
      expect(result.stdout).toContain(`info remove-skip ${detached} detached`);
      expect(result.stdout).toContain(`info remove-skip ${unmerged} unmerged`);
      expect(
        result.stdout.some(
          (line) =>
            line === `info remove-skip ${lockedDirty} locked`,
        ),
      ).toBe(true);
      expect(result.stdout).not.toContain(
        `info remove-skip ${lockedDirty} dirty`,
      );
      expect(existsSync(lockedDirty)).toBe(true);
      expect(existsSync(dirty)).toBe(true);
      expect(existsSync(detached)).toBe(true);
      expect(existsSync(unmerged)).toBe(true);
    }),
  );

  it.effect("handles collision, relink failure, and repair actions", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "feat", "feat/conflict");
      mkdirSync(join(repo, "docs/reports"), { recursive: true });
      writeFileSync(join(repo, "docs/reports/conflict.report.json"), "new\n", "utf8");
      const report = join(worktree, "docs/reports/conflict.report.json");
      mkdirSync(dirname(report), { recursive: true });
      writeFileSync(report, "old\n", "utf8");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync(
        join(worktree, "skills/meta/alpha"),
        join(claudeDir, "alpha"),
        "dir",
      );
      const beforeWorktree = snapshotTree(worktree);
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        "fail report-collision: docs/reports/conflict.report.json",
      );
      expect(result.stderr).toContain(
        `remediation: resolve the conflicting report in ${repo}/docs/reports before cleanup`,
      );
      expect(existsSync(worktree)).toBe(true);
      expect(snapshotTree(worktree)).toEqual(beforeWorktree);
      expect(
        git(repo, ["branch", "--list", "feat/conflict"]).includes("feat/conflict"),
      ).toBe(true);
      // Non-reserved repair action applies once after removable worktrees.
      expect(result.stdout).toContain("action relink claude alpha");
      expect(readlinkSync(join(claudeDir, "alpha"))).toBe(
        join(repo, "skills/meta/alpha"),
      );
      expect(
        result.stdout.filter((line) => line === "action relink claude alpha"),
      ).toHaveLength(1);
    }),
  );

  it.effect("prunes unlocked stale metadata and keeps locked stale failure", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const stale = addWorktree(repo, "stale", "feat/stale");
      rmSync(stale, { force: true, recursive: true });
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("action prune-worktrees");
      expect(git(repo, ["worktree", "list", "--porcelain"])).not.toContain(stale);

      const lockedRepo = initRepo();
      const locked = addWorktree(lockedRepo, "locked", "feat/locked");
      git(lockedRepo, ["worktree", "lock", "--reason", "keep", locked]);
      rmSync(locked, { force: true, recursive: true });
      const lockedResult = yield* runApply(lockedRepo, homeDir);
      expect(lockedResult.exitCode).toBe(1);
      expect(lockedResult.stderr).toContain(
        `fail worktree ${locked}: missing (locked)`,
      );
      expect(lockedResult.stderr).toContain(
        `remediation: git -C ${lockedRepo} worktree unlock ${locked} && git -C ${lockedRepo} worktree prune`,
      );
    }),
  );

  it.effect("reports missing default refs and continues independent repairs", () =>
    Effect.gen(function* () {
      const repo = initRepo({ ignoreWorktrees: false });
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      git(repo, ["switch", "-qc", "feature/work"]);
      git(repo, ["branch", "-D", "main"]);
      git(repo, ["update-ref", "-d", "refs/remotes/origin/main"]);
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain("fail default-branch: main refs unavailable");
      expect(result.stderr).toContain(
        `remediation: git -C ${repo} fetch origin main`,
      );
      expect(result.stdout).toContain("action append-ignore /.worktrees/");
      expect(readFileSync(join(repo, ".gitignore"), "utf8")).toBe(
        "/.worktrees/\n",
      );
    }),
  );

  it.effect("switches clean main and appends a missing ignore entry", () =>
    Effect.gen(function* () {
      const repo = initRepo({ ignoreWorktrees: false });
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      git(repo, ["switch", "-qc", "feature/work"]);
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain("action switch-main main");
      expect(result.stdout).toContain("action append-ignore /.worktrees/");
      expect(result.stdout).toContain("info tracked-change .gitignore");
      expect(readFileSync(join(repo, ".gitignore"), "utf8")).toBe(
        "/.worktrees/\n",
      );
      commitFile(repo, ".gitignore", "/.worktrees/\n");
      const rerun = yield* runApply(repo, homeDir);
      expect(rerun.exitCode).toBe(0);
      expect(rerun.stdout).not.toContain("action append-ignore /.worktrees/");
    }),
  );

  it.effect("handles gitignore read and write failures without truncation", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const unreadable = initRepo({ ignoreWorktrees: false });
      mkdirSync(join(unreadable, ".gitignore"));
      const unreadableResult = yield* runApply(unreadable, homeDir);
      expect(unreadableResult.exitCode).toBe(1);
      expect(unreadableResult.stderr).toContain(
        `fail worktree-root: ${unreadable}/.gitignore unreadable`,
      );

      const unwritable = initRepo({ ignoreWorktrees: false });
      const unwritablePath = join(unwritable, ".gitignore");
      writeFileSync(unwritablePath, "keep/\n", "utf8");
      chmodSync(unwritable, 0o555);
      const unwritableResult = yield* runApply(unwritable, homeDir);
      chmodSync(unwritable, 0o755);
      expect(unwritableResult.exitCode).toBe(1);
      expect(unwritableResult.stderr).toContain(
        `fail worktree-root: ${unwritablePath} unwritable`,
      );
      expect(unwritableResult.stderr).toContain(
        `remediation: fix permissions on ${unwritablePath} or append /.worktrees/ to it manually`,
      );
      expect(readFileSync(unwritablePath, "utf8")).toBe("keep/\n");
      expect(existsSync(`${unwritablePath}.tmp`)).toBe(false);
    }),
  );
});

describe("removeWorktree", () => {
  it.effect("removes a verified squash-merged worktree, moves reports, and relinks", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "release", "feat/release");
      writeFileSync(join(worktree, "work.txt"), "work\n", "utf8");
      git(worktree, ["add", "work.txt"]);
      git(worktree, ["commit", "-qm", "work"]);
      const head = git(worktree, ["rev-parse", "HEAD"]).trim();
      const report = join(worktree, "docs/reports/release.report.json");
      mkdirSync(dirname(report), { recursive: true });
      writeFileSync(report, '{"release":true}\n', "utf8");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), linkPath, "dir");
      const otherWorktree = addWorktree(repo, "other", "feat/other");
      const sibling = join(homeDir, ".agents/skills");
      mkdirSync(sibling, { recursive: true });
      const siblingLink = join(sibling, "alpha");
      symlinkSync(
        join(otherWorktree, "skills/meta/alpha"),
        siblingLink,
        "dir",
      );
      const mainStatusBefore = git(repo, ["status", "--porcelain"]);
      const mainBranchBefore = git(repo, ["branch", "--show-current"]);

      const result = yield* runRemove(repo, homeDir, "feat/release", head);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain("action relink claude alpha");
      expect(readlinkSync(linkPath)).toBe(join(repo, "skills/meta/alpha"));
      // Scope excludes links into sibling worktrees.
      expect(readlinkSync(siblingLink)).toBe(
        join(otherWorktree, "skills/meta/alpha"),
      );
      expect(result.stdout).toContain(
        "action move-report docs/reports/release.report.json",
      );
      expect(existsSync(join(repo, "docs/reports/release.report.json"))).toBe(true);
      expect(existsSync(report)).toBe(false);
      expect(result.stdout).toContain(`action remove-worktree ${worktree}`);
      expect(result.stdout).toContain("action delete-branch feat/release");
      expect(existsSync(worktree)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/release"]).trim()).toBe("");
      expect(git(repo, ["branch", "--show-current"])).toBe(mainBranchBefore);
      expect(git(repo, ["status", "--porcelain"])).toBe(
        `${mainStatusBefore}?? docs/\n`,
      );
    }),
  );

  it.effect("refuses unsafe states with zero mutations", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "release", "feat/release");
      writeFileSync(join(worktree, "work.txt"), "work\n", "utf8");
      git(worktree, ["add", "work.txt"]);
      git(worktree, ["commit", "-qm", "work"]);
      const head = git(worktree, ["rev-parse", "HEAD"]).trim();
      const beforeWorktree = snapshotTree(worktree);
      const beforeHome = snapshotTree(homeDir);
      const beforeBranch = git(repo, ["branch", "--list", "feat/release"]);

      const short = yield* runRemove(repo, homeDir, "feat/release", "abc");
      expect(short.exitCode).toBe(1);
      expect(short.stderr).toEqual([
        "fail remove-worktree: merged-head must be a full 40-character SHA",
        "remediation: pass the reviewed merged commit SHA with --merged-head",
      ]);
      const missing = yield* runRemove(repo, homeDir, "nope", head);
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr[0]).toBe("fail remove-worktree: nope not found");
      const mismatch = yield* runRemove(repo, homeDir, "feat/release", "0".repeat(40));
      expect(mismatch.exitCode).toBe(1);
      expect(mismatch.stderr[0]).toBe(
        `fail remove-worktree: head ${head} does not match merged-head ${"0".repeat(40)}`,
      );

      writeFileSync(join(worktree, "dirty.txt"), "dirty\n", "utf8");
      const dirty = yield* runRemove(repo, homeDir, "feat/release", head);
      expect(dirty.exitCode).toBe(1);
      expect(dirty.stderr[0]).toBe(
        `fail remove-worktree: ${worktree} unrelated untracked files present`,
      );
      expect(snapshotTree(worktree)).not.toEqual(beforeWorktree);
      expect(snapshotTree(homeDir)).toEqual(beforeHome);
      expect(existsSync(worktree)).toBe(true);
      expect(git(repo, ["branch", "--list", "feat/release"])).toBe(beforeBranch);
      rmSync(join(worktree, "dirty.txt"));
    }),
  );

  it.effect("stops on branch deletion failure after worktree removal", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "release", "feat/release");
      writeFileSync(join(worktree, "work.txt"), "work\n", "utf8");
      git(worktree, ["add", "work.txt"]);
      git(worktree, ["commit", "-qm", "work"]);
      const head = git(worktree, ["rev-parse", "HEAD"]).trim();
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), linkPath, "dir");
      const externalDir = tempDir("chris-skills-lifecycle-external-");
      const externalLink = join(claudeDir, "external");
      symlinkSync(externalDir, externalLink, "dir");
      const failingCalls: (readonly string[])[] = [];
      const failing = makeRunner((command, args) => {
        if (command === "git") failingCalls.push(args);
        if (command === "git" && args.includes("update-ref")) {
          return { exitCode: 1, stderr: "branch locked\n", stdout: "" };
        }
        return undefined;
      });
      const result = yield* runRemove(
        repo,
        homeDir,
        "feat/release",
        head,
        failing,
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr[0]).toBe("fail delete-branch: feat/release branch locked");
      expect(
        failingCalls.some((args) => {
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
      expect(failingCalls).toContainEqual([
        "-C",
        repo,
        "update-ref",
        "-d",
        "refs/heads/feat/release",
        head,
      ]);
      expect(existsSync(worktree)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/release"]).trim()).toContain(
        "feat/release",
      );
      expect(readlinkSync(linkPath)).toBe(join(repo, "skills/meta/alpha"));
      expect(readlinkSync(externalLink)).toBe(externalDir);
    }),
  );

  it.effect("stops on relink replacement failure after one successful relink", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      addSkill(repo, "beta");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "release", "feat/release");
      writeFileSync(join(worktree, "work.txt"), "work\n", "utf8");
      git(worktree, ["add", "work.txt"]);
      git(worktree, ["commit", "-qm", "work"]);
      const head = git(worktree, ["rev-parse", "HEAD"]).trim();
      const report = join(worktree, "docs/reports/keep.report.json");
      mkdirSync(dirname(report), { recursive: true });
      writeFileSync(report, "keep\n", "utf8");
      const claudeDir = join(homeDir, ".claude/skills");
      const agentsDir = join(homeDir, ".agents/skills");
      mkdirSync(claudeDir, { recursive: true });
      mkdirSync(agentsDir, { recursive: true });
      const alphaLink = join(agentsDir, "alpha");
      symlinkSync(join(worktree, "skills/meta/alpha"), alphaLink, "dir");
      const betaLink = join(claudeDir, "beta");
      symlinkSync(join(worktree, "skills/meta/beta"), betaLink, "dir");
      chmodSync(claudeDir, 0o555);
      const result = yield* runRemove(repo, homeDir, "feat/release", head);
      chmodSync(claudeDir, 0o755);
      expect(result.exitCode).toBe(1);
      expect(result.stderr[0]?.startsWith("fail relink claude beta: ")).toBe(true);
      expect(result.stderr[1]).toBe(
        `remediation: fix the link target and rerun pnpm dev worktree --remove feat/release --merged-head ${head}`,
      );
      expect(readlinkSync(alphaLink)).toBe(join(repo, "skills/meta/alpha"));
      expect(readlinkSync(betaLink)).toBe(join(worktree, "skills/meta/beta"));
      expect(existsSync(worktree)).toBe(true);
      expect(existsSync(report)).toBe(true);
      expect(existsSync(join(repo, "docs/reports/keep.report.json"))).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/release"]).trim()).toContain(
        "feat/release",
      );
      expect(result.stdout.some((line) => line.startsWith("action remove-worktree"))).toBe(false);
      expect(result.stdout.some((line) => line.startsWith("action delete-branch"))).toBe(false);
    }),
  );
});

describe("link relink helpers", () => {
  it.effect("applyRelinkAction replaces one symlink and preserves nondisclosure", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-relink-");
      const source = join(root, "source");
      const link = join(root, "link");
      mkdirSync(source);
      symlinkSync(join(root, "old"), link, "dir");
      const action: RelinkWorktreeAction = {
        entry: "alpha",
        linkPath: link,
        sourcePath: source,
        target: "claude",
        targetPath: join(root, "old"),
        worktreePath: join(root, "wt"),
      };
      const applied = yield* live(applyRelinkAction(action));
      expect(applied.ok).toBe(true);
      expect(readlinkSync(link)).toBe(source);
      const missing = yield* live(
        applyRelinkAction({ ...action, linkPath: join(root, "missing") }),
      );
      expect(missing.ok).toBe(false);
      expect(missing.message).toBeDefined();
    }),
  );

  it.effect("inspects targeted links without mutation and reports absent or unreadable targets", () =>
    Effect.gen(function* () {
      const repo = realpathSync(tempDir("chris-skills-relink-main-"));
      mkdirSync(join(repo, "skills/meta/alpha"), { recursive: true });
      writeFileSync(
        join(repo, "skills/meta/alpha/SKILL.md"),
        "---\nname: alpha\ndescription: Demo skill for tests.\n---\n\n# Demo\n",
        "utf8",
      );
      mkdirSync(join(repo, "skills/meta/beta"), { recursive: true });
      writeFileSync(
        join(repo, "skills/meta/beta/SKILL.md"),
        "---\nname: beta\ndescription: Demo skill for tests.\n---\n\n# Demo\n",
        "utf8",
      );
      mkdirSync(join(repo, "skills/meta/gamma"), { recursive: true });
      writeFileSync(
        join(repo, "skills/meta/gamma/SKILL.md"),
        "---\nname: gamma\ndescription: Demo skill for tests.\n---\n\n# Demo\n",
        "utf8",
      );
      const homeDir = realpathSync(tempDir("chris-skills-relink-home-"));
      const realDir = join(homeDir, ".claude/real-skills");
      mkdirSync(realDir, { recursive: true });
      mkdirSync(join(homeDir, ".claude"), { recursive: true });
      symlinkSync(realDir, join(homeDir, ".claude/skills"), "dir");
      const worktree = join(repo, ".worktrees/feat");
      mkdirSync(worktree, { recursive: true });
      const root = join(repo, ".worktrees");
      symlinkSync(join(repo, "skills/meta/beta"), join(realDir, "beta"), "dir");
      const external = tempDir("chris-skills-relink-external-");
      symlinkSync(join(external, "gamma"), join(realDir, "gamma"), "dir");
      symlinkSync(
        join(worktree, "skills/meta/alpha"),
        join(realDir, "alpha"),
        "dir",
      );
      const before = snapshotTree(homeDir);
      const plan = yield* live(
        inspectWorktreeLinks({
          homeDir,
          mainCheckout: repo,
          worktreePaths: [worktree],
          worktreeRoot: root,
        }),
      );
      expect(snapshotTree(homeDir)).toEqual(before);
      expect(plan.actions).toHaveLength(1);
      expect(plan.actions[0]).toEqual({
        entry: "alpha",
        linkPath: join(realDir, "alpha"),
        sourcePath: join(repo, "skills/meta/alpha"),
        target: "claude",
        targetPath: join(worktree, "skills/meta/alpha"),
        worktreePath: worktree,
      });
      expect(plan.errors).toEqual([]);
      expect(
        plan.absentTargets.some((item) => item.target === "claude"),
      ).toBe(false);
      expect(plan.absentTargets.length).toBe(6);

      const fileTargetHome = realpathSync(tempDir("chris-skills-relink-home-"));
      mkdirSync(join(fileTargetHome, ".claude"), { recursive: true });
      writeFileSync(
        join(fileTargetHome, ".claude/skills"),
        "not a dir\n",
        "utf8",
      );
      const unreadable = yield* live(
        inspectWorktreeLinks({
          homeDir: fileTargetHome,
          mainCheckout: repo,
          worktreePaths: [worktree],
          worktreeRoot: root,
        }),
      );
      expect(
        unreadable.errors.find(
          (error) => error.kind === "target" && error.target === "claude",
        ),
      ).toEqual({
        entry: null,
        kind: "target",
        linkPath: null,
        message: "unreadable",
        target: "claude",
        targetDir: join(fileTargetHome, ".claude/skills"),
        worktreePath: null,
      });

      chmodSync(join(repo, "skills"), 0o000);
      const shippedFailure = yield* live(
        inspectWorktreeLinks({
          homeDir,
          mainCheckout: repo,
          worktreePaths: [worktree],
          worktreeRoot: root,
        }),
      );
      chmodSync(join(repo, "skills"), 0o755);
      expect(shippedFailure).toEqual({
        absentTargets: [],
        actions: [],
        errors: [
          {
            entry: null,
            kind: "shipped-skills",
            linkPath: null,
            message: "unreadable",
            skillsPath: join(repo, "skills"),
            target: null,
            targetDir: null,
            worktreePath: null,
          },
        ],
      });
    }),
  );
});

function originWithTrackedEnv(
  kind: "ancestor-symlink" | "file" | "symlink",
): string {
  const repo = initRepo();
  commitFile(
    repo,
    "AGENTS.md",
    kind === "ancestor-symlink"
      ? "Worktree include: .config/file\n"
      : "Worktree include: .env\n",
  );
  commitFile(
    repo,
    ".gitignore",
    kind === "ancestor-symlink"
      ? "/.worktrees/\n.config/\n"
      : "/.worktrees/\n.env\n",
  );
  if (kind === "symlink") {
    symlinkSync("README.md", join(repo, ".env"));
    git(repo, ["add", "-f", ".env"]);
  } else if (kind === "file") {
    writeFileSync(join(repo, ".env"), "origin\n", "utf8");
    git(repo, ["add", "-f", ".env"]);
  } else {
    symlinkSync("real-config", join(repo, ".config"));
    git(repo, ["add", "-f", ".config"]);
  }
  git(repo, ["commit", "-qm", "origin include state"]);
  pushOrigin(repo);
  git(repo, ["reset", "--hard", "HEAD~1"]);
  if (kind === "ancestor-symlink") {
    mkdirSync(join(repo, ".config"), { recursive: true });
    writeFileSync(join(repo, ".config/file"), "local\n", "utf8");
  } else {
    writeFileSync(join(repo, ".env"), "local\n", "utf8");
  }
  return repo;
}

describe("review fixes include copy and setup", () => {
  it.effect("rejects all six include preflight reasons before fetch or action", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const cases: readonly {
        agents: string;
        cleanup?: (repo: string) => void;
        expected: string;
        setup?: (repo: string) => void;
      }[] = [
        {
          agents: "Worktree include: \n",
          expected: "fail include: <empty> empty path",
        },
        {
          agents: "Worktree include: /abs/path\n",
          expected: "fail include: /abs/path absolute path",
        },
        {
          agents: "Worktree include: dup\nWorktree include: dup\n",
          expected: "fail include: dup duplicate path",
        },
        {
          agents: "Worktree include: ../out\n",
          expected: "fail include: ../out escapes repository",
        },
        {
          agents: "Worktree include: loop\n",
          expected: "fail include: loop symlink loop",
          setup: (repo) => {
            symlinkSync("loop", join(repo, "loop"));
          },
        },
        {
          agents: "Worktree include: locked/file\n",
          cleanup: (repo) => {
            chmodSync(join(repo, "locked"), 0o755);
          },
          expected: "fail include: locked/file unreadable path",
          setup: (repo) => {
            mkdirSync(join(repo, "locked"));
            chmodSync(join(repo, "locked"), 0o000);
          },
        },
      ];
      for (const item of cases) {
        const repo = initRepo();
        commitFile(repo, "AGENTS.md", item.agents);
        item.setup?.(repo);
        const calls: (readonly string[])[] = [];
        const runner = makeRunner((command, args) => {
          if (command === "git") calls.push(args);
          return undefined;
        });
        const result = yield* runCreate(repo, homeDir, "feat/demo", runner);
        item.cleanup?.(repo);
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toEqual([
          item.expected,
          `remediation: fix Worktree include lines in ${repo}/AGENTS.md`,
        ]);
        expect(result.stdout).toEqual([]);
        expect(calls.some((args) => args.includes("fetch"))).toBe(false);
        expect(
          calls.some((args) => args.includes("worktree") && args.includes("add")),
        ).toBe(false);
      }
    }),
  );

  it.effect("prints missing and skipped include info and copies backtick paths", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      commitFile(
        repo,
        "AGENTS.md",
        "Worktree include: `backtick-file`\nWorktree include: missing.txt\nWorktree include: tracked.txt\n",
      );
      commitFile(
        repo,
        ".gitignore",
        "/.worktrees/\nbacktick-file\n",
      );
      commitFile(repo, "tracked.txt", "tracked\n");
      pushOrigin(repo);
      writeFileSync(join(repo, "backtick-file"), "value\n", "utf8");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const result = yield* runCreate(repo, homeDir, "feat/demo");
      const worktree = join(repo, ".worktrees/feat/demo");
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain("info include missing.txt missing");
      expect(result.stdout).toContain("info include tracked.txt skipped");
      expect(result.stdout).toContain("action copy-include backtick-file");
      expect(readFileSync(join(worktree, "backtick-file"), "utf8")).toBe("value\n");
      expect(existsSync(join(worktree, "missing.txt"))).toBe(false);
      const copyIndex = result.stdout.indexOf("action copy-include backtick-file");
      const setupIndex = result.stdout.indexOf("info setup skipped no-package-json");
      expect(copyIndex).toBeGreaterThan(-1);
      expect(setupIndex).toBeGreaterThan(copyIndex);
    }),
  );

  it.effect("fails include check-ignore nonzero and spawn errors", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      commitFile(repo, "AGENTS.md", "Worktree include: present.txt\n");
      commitFile(repo, "present.txt", "present\n");
      pushOrigin(repo);
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const exitRunner = makeRunner((command, args) => {
        if (
          command === "git" &&
          args.includes("check-ignore") &&
          args.includes("present.txt")
        ) {
          return { exitCode: 2, stderr: "bad\n", stdout: "" };
        }
        return undefined;
      });
      const exitResult = yield* runCreate(repo, homeDir, "feat/exit", exitRunner);
      expect(exitResult.exitCode).toBe(1);
      expect(exitResult.stderr).toEqual([
        "fail include: present.txt check-ignore failed",
        "remediation: verify git is installed and the checkout is readable",
      ]);

      const spawnError = PlatformError.systemError({
        _tag: "Unknown",
        description: "spawn failed",
        method: "run",
        module: "ChildProcess",
        pathOrDescriptor: "git",
      });
      const failingRunner: CommandRunner<ChildProcessSpawner> = (
        command,
        args,
        options,
      ) => {
        if (
          command === "git" &&
          args.includes("check-ignore") &&
          args.includes("present.txt")
        ) {
          return Effect.fail(spawnError);
        }
        return nodeCommandRunner(command, args, options);
      };
      const spawnResult = yield* runCreate(
        repo,
        homeDir,
        "feat/spawn",
        failingRunner,
      );
      expect(spawnResult.exitCode).toBe(1);
      expect(spawnResult.stderr).toEqual([
        "fail include: present.txt check-ignore failed",
        "remediation: verify git is installed and the checkout is readable",
      ]);
    }),
  );

  it.effect("refuses an escaping symlink inside a declared include directory without writing destinations", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      commitFile(repo, "AGENTS.md", "Worktree include: ignored-dir\n");
      commitFile(repo, ".gitignore", "/.worktrees/\nignored-dir/\n");
      pushOrigin(repo);
      mkdirSync(join(repo, "ignored-dir"), { recursive: true });
      writeFileSync(join(repo, "ignored-dir/ok.txt"), "ok\n", "utf8");
      chmodSync(join(repo, "ignored-dir/ok.txt"), 0o640);
      const outside = tempDir("chris-skills-lifecycle-outside-link-");
      writeFileSync(join(outside, "secret.txt"), "secret\n", "utf8");
      chmodSync(join(outside, "secret.txt"), 0o600);
      symlinkSync(join(outside, "secret.txt"), join(repo, "ignored-dir/escape"));
      const mainBaseline = snapshotTree(repo, [".worktrees"]);
      const outsideBaseline = snapshotTree(outside);
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const result = yield* runCreate(repo, homeDir, "feat/demo");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toEqual([
        "fail include: ignored-dir escapes repository",
        `remediation: fix Worktree include lines in ${repo}/AGENTS.md`,
      ]);
      expect(result.stdout).toContain("action copy-include ignored-dir");
      const worktree = join(repo, ".worktrees/feat/demo");
      expect(snapshotTree(worktree)).toEqual(
        snapshotOriginTree(repo, "refs/remotes/origin/main"),
      );
      expect(snapshotDirectories(worktree)).toEqual(
        originDirectories(repo, "refs/remotes/origin/main"),
      );
      expect(
        lstatSync(join(worktree, "ignored-dir"), { throwIfNoEntry: false }),
      ).toBeUndefined();
      expect(
        lstatSync(join(worktree, "ignored-dir/ok.txt"), {
          throwIfNoEntry: false,
        }),
      ).toBeUndefined();
      expect(
        lstatSync(join(worktree, "ignored-dir/escape"), {
          throwIfNoEntry: false,
        }),
      ).toBeUndefined();
      expect(snapshotTree(outside)).toEqual(outsideBaseline);
      expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBaseline);
      expect(mainBaseline["ignored-dir/ok.txt"]).toEqual({
        contentBytes: new Uint8Array(Buffer.from("ok\n", "utf8")),
        mode: 0o640,
        type: "file",
      });
      expect(mainBaseline["ignored-dir/escape"]).toEqual({
        linkTarget: join(outside, "secret.txt"),
        type: "symlink",
      });
      expect(
        Object.keys(snapshotTree(worktree)).some((path) =>
          path.includes("real-config"),
        ),
      ).toBe(false);
      expect(
        Object.keys(snapshotTree(repo, [".worktrees"])).some((path) =>
          path.includes("real-config"),
        ),
      ).toBe(false);
    }),
  );

  it.effect("refuses destination symlink, existing file, and ancestor symlink without mutation", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const expectations: readonly {
        kind: "ancestor-symlink" | "file" | "symlink";
        line: string;
      }[] = [
        {
          kind: "symlink",
          line: "fail include: .env destination symlink",
        },
        { kind: "file", line: "fail include: .env destination exists" },
        {
          kind: "ancestor-symlink",
          line: "fail include: .config/file destination symlink",
        },
      ];
      for (const item of expectations) {
        const repo = originWithTrackedEnv(item.kind);
        const mainBaseline = snapshotTree(repo, [".worktrees"]);
        const result = yield* runCreate(repo, homeDir, "feat/demo");
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toEqual([
          item.line,
          `remediation: fix Worktree include lines in ${repo}/AGENTS.md`,
        ]);
        expect(
          result.stdout.some((line) => line.startsWith("info worktree ")),
        ).toBe(false);
        expect(result.stdout.some((line) => line.startsWith("action setup "))).toBe(false);
        const worktree = join(repo, ".worktrees/feat/demo");
        const originTree = snapshotOriginTree(
          repo,
          "refs/remotes/origin/main",
        );
        expect(snapshotTree(worktree)).toEqual(originTree);
        expect(snapshotDirectories(worktree)).toEqual(
          originDirectories(repo, "refs/remotes/origin/main"),
        );
        expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBaseline);
        if (item.kind === "symlink") {
          expect(lstatSync(join(worktree, ".env")).isSymbolicLink()).toBe(true);
          expect(readlinkSync(join(worktree, ".env"))).toBe("README.md");
          const originReadme = originTree["README.md"];
          expect(originReadme?.type).toBe("file");
          if (originReadme?.type === "file") {
            expect(readFileSync(join(worktree, "README.md"))).toEqual(
              Buffer.from(originReadme.contentBytes),
            );
            expect(lstatSync(join(worktree, "README.md")).mode & 0o777).toBe(
              originReadme.mode,
            );
          }
          expect(readFileSync(join(repo, ".env"), "utf8")).toBe("local\n");
          expect(mainBaseline[".env"]?.type).toBe("file");
        } else if (item.kind === "file") {
          const envStat = lstatSync(join(worktree, ".env"));
          expect(envStat.isFile()).toBe(true);
          expect(readFileSync(join(worktree, ".env"), "utf8")).toBe(
            "origin\n",
          );
          const originEnv = originTree[".env"];
          expect(originEnv?.type).toBe("file");
          if (originEnv?.type === "file") {
            expect(envStat.mode & 0o777).toBe(originEnv.mode);
          }
          expect(readFileSync(join(repo, ".env"), "utf8")).toBe("local\n");
          expect(mainBaseline[".env"]).toEqual({
            contentBytes: new Uint8Array(Buffer.from("local\n", "utf8")),
            mode: lstatSync(join(repo, ".env")).mode & 0o777,
            type: "file",
          });
        } else {
          expect(lstatSync(join(worktree, ".config")).isSymbolicLink()).toBe(
            true,
          );
          expect(readlinkSync(join(worktree, ".config"))).toBe("real-config");
          expect(
            lstatSync(join(worktree, "real-config"), {
              throwIfNoEntry: false,
            }),
          ).toBeUndefined();
          expect(readFileSync(join(repo, ".config/file"), "utf8")).toBe(
            "local\n",
          );
          expect(mainBaseline[".config/file"]?.type).toBe("file");
        }
      }
    }),
  );

  it.effect("fails mid-copy with exact line after one include copied", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      commitFile(
        repo,
        "AGENTS.md",
        "Worktree include: .one\nWorktree include: .two\n",
      );
      commitFile(repo, ".gitignore", "/.worktrees/\n.one\n.two\n");
      pushOrigin(repo);
      writeFileSync(join(repo, ".one"), "one\n", "utf8");
      writeFileSync(join(repo, ".two"), "two\n", "utf8");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const copyOps: CopyIncludeOps = {
        writeFile: (destination, bytes, mode) => {
          if (destination.endsWith(".two")) {
            return Effect.succeed({
              message: "copy failed",
              ok: false as const,
            });
          }
          writeFileSync(destination, bytes);
          chmodSync(destination, mode);
          return Effect.succeed({ ok: true as const });
        },
      };
      const result = yield* live(
        createWorktree({
          branch: "feat/demo",
          copyOps,
          cwd: repo,
          homeDir,
          run: nodeCommandRunner,
        }),
      ).pipe(Effect.map(normalize));
      const worktree = join(repo, ".worktrees/feat/demo");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toEqual([
        "fail include: .two copy failed",
        `remediation: fix Worktree include lines in ${repo}/AGENTS.md`,
      ]);
      expect(result.stdout).toContain("action copy-include .one");
      expect(result.stdout).toContain("action copy-include .two");
      expect(result.stdout.some((line) => line.startsWith("action setup "))).toBe(false);
      expect(result.stdout.some((line) => line === `info worktree ${worktree} ready`)).toBe(false);
      expect(readFileSync(join(worktree, ".one"), "utf8")).toBe("one\n");
      expect(existsSync(join(worktree, ".two"))).toBe(false);
    }),
  );

  it.effect("direct copyWorktreeIncludes returns failure result and zero writes on destination escape", () =>
    Effect.gen(function* () {
      const root = tempDir("chris-skills-copy-direct-");
      const main = join(root, "main");
      const worktree = join(main, ".worktrees/wt");
      const home = join(root, "home");
      mkdirSync(main, { recursive: true });
      mkdirSync(worktree, { recursive: true });
      mkdirSync(home, { recursive: true });
      writeFileSync(join(root, "escape.txt"), "escape\n", "utf8");
      const before = snapshotTree(worktree);
      const run: CommandRunner<ChildProcessSpawner> = (command, args, options) => {
        if (command === "git" && args.includes("check-ignore")) {
          return Effect.succeed({ exitCode: 0, stderr: "", stdout: "" });
        }
        return nodeCommandRunner(command, args, options);
      };
      const result = yield* live(
        copyWorktreeIncludes({
          cwd: main,
          homeDir: home,
          includes: ["../escape.txt"],
          mainCheckout: main,
          run,
          worktreePath: worktree,
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.failure).toEqual({
        reason: "destination escapes worktree",
        relativePath: "../escape.txt",
      });
      expect(result.copied).toEqual([]);
      expect(
        result.events.filter((event) => event.stream === "stderr"),
      ).toEqual([
        {
          line: "fail include: ../escape.txt destination escapes worktree",
          stream: "stderr",
        },
        {
          line: `remediation: fix Worktree include lines in ${main}/AGENTS.md`,
          stream: "stderr",
        },
      ]);
      expect(result.events).toContainEqual({
        line: "action copy-include ../escape.txt",
        stream: "stdout",
      });
      expect(snapshotTree(worktree)).toEqual(before);
    }),
  );

  it.effect("runs npm, yarn berry, packageManager-only, skipped, malformed, spawn, and failing setup cases", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const cases: readonly {
        branch: string;
        expectedCalls: readonly string[][];
        expectedManager: "npm" | "pnpm" | "yarn";
        files: readonly (readonly [string, string])[];
        packageManager?: string;
        skippedSteps?: readonly string[];
      }[] = [
        {
          branch: "feat/npm",
          expectedCalls: [
            ["npm", "ci"],
            ["npm", "run", "codegen"],
            ["npm", "run", "typecheck"],
          ],
          expectedManager: "npm",
          files: [
            [
              "package.json",
              JSON.stringify({
                packageManager: "npm@10.0.0",
                scripts: { codegen: "gen", typecheck: "check" },
              }),
            ],
          ],
        },
        {
          branch: "feat/yarn2",
          expectedCalls: [
            ["yarn", "install", "--immutable"],
            ["yarn", "run", "codegen"],
            ["yarn", "run", "typecheck"],
          ],
          expectedManager: "yarn",
          files: [
            [
              "package.json",
              JSON.stringify({
                packageManager: "yarn@4.0.0",
                scripts: { codegen: "gen", typecheck: "check" },
              }),
            ],
            ["yarn.lock", "lock\n"],
          ],
        },
        {
          branch: "feat/lockonly",
          expectedCalls: [["npm", "ci"]],
          expectedManager: "npm",
          files: [
            ["package.json", "{}"],
            ["package-lock.json", "{}\n"],
          ],
          skippedSteps: ["codegen", "typecheck"],
        },
        {
          branch: "feat/manageronly",
          expectedCalls: [["pnpm", "install", "--frozen-lockfile"]],
          expectedManager: "pnpm",
          files: [
            [
              "package.json",
              JSON.stringify({ packageManager: "pnpm@11.9.0" }),
            ],
          ],
          skippedSteps: ["codegen", "typecheck"],
        },
      ];
      for (const item of cases) {
        const repo = initRepo();
        for (const [relativePath, content] of item.files) {
          commitFile(repo, relativePath, content);
        }
        pushOrigin(repo);
        const calls: string[][] = [];
        const runner = makeRunner((command, args, options) => {
          if (command === "git") return undefined;
          calls.push([command, ...args]);
          expect(options).toEqual({
            cwd: join(repo, ".worktrees", item.branch),
          });
          return { exitCode: 0, stderr: "", stdout: "" };
        });
        const result = yield* runCreate(repo, homeDir, item.branch, runner);
        expect(result.exitCode).toBe(0);
        expect(result.stderr).toEqual([]);
        expect(calls).toEqual(item.expectedCalls);
        expect(result.stdout).toContain(
          `action setup install ${item.expectedManager}`,
        );
        for (const step of item.skippedSteps ?? []) {
          expect(result.stdout).toContain(`info setup skipped ${step}`);
        }
      }

      for (const value of ["pnpm", "pnpm@", "pnpm@1.2", "yarn@berry"]) {
        const repo = initRepo();
        commitFile(
          repo,
          "package.json",
          JSON.stringify({ packageManager: value }),
        );
        pushOrigin(repo);
        const result = yield* runCreate(repo, homeDir, "feat/bad");
        expect(result.exitCode).toBe(1);
        expect(result.stderr[0]).toBe(
          `fail package-setup: invalid packageManager ${value}`,
        );
        expect(result.stdout).not.toContain(
          `info worktree ${join(repo, ".worktrees/feat/bad")} ready`,
        );
      }

      const spawnRepo = initRepo();
      commitFile(
        spawnRepo,
        "package.json",
        JSON.stringify({ packageManager: "pnpm@11.9.0" }),
      );
      pushOrigin(spawnRepo);
      const spawnError = PlatformError.systemError({
        _tag: "Unknown",
        description: "spawn failed",
        method: "run",
        module: "ChildProcess",
        pathOrDescriptor: "pnpm",
      });
      const spawnRunner: CommandRunner<ChildProcessSpawner> = (
        command,
        args,
        options,
      ) => {
        if (command === "pnpm") return Effect.fail(spawnError);
        return nodeCommandRunner(command, args, options);
      };
      const spawnFailed = yield* runCreate(
        spawnRepo,
        homeDir,
        "feat/spawnfail",
        spawnRunner,
      );
      expect(spawnFailed.exitCode).toBe(1);
      expect(spawnFailed.stderr[0]).toBe(
        `fail setup install: pnpm install --frozen-lockfile: ${spawnError.message}`,
      );
      expect(spawnFailed.stdout.some((line) => line.startsWith("info worktree "))).toBe(false);

      for (const failingStep of ["codegen", "typecheck"] as const) {
        const repo = initRepo();
        commitFile(
          repo,
          "package.json",
          JSON.stringify({
            packageManager: "pnpm@11.9.0",
            scripts: { codegen: "gen", typecheck: "check" },
          }),
        );
        pushOrigin(repo);
        const calls: string[] = [];
        const runner = makeRunner((command, args) => {
          if (command !== "pnpm") return undefined;
          calls.push(`${command} ${args.join(" ")}`);
          if (args.includes(failingStep)) {
            return { exitCode: 2, stderr: "failed\n", stdout: "" };
          }
          return { exitCode: 0, stderr: "", stdout: "" };
        });
        const result = yield* runCreate(
          repo,
          homeDir,
          `feat/${failingStep}`,
          runner,
        );
        const worktree = join(repo, ".worktrees", `feat/${failingStep}`);
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toEqual([
          `fail setup ${failingStep}: pnpm run ${failingStep} exited 2`,
          `remediation: inspect ${worktree}, fix ${failingStep} and rerun setup inside the worktree, or manually remove the unready worktree and branch feat/${failingStep} before rerunning pnpm dev worktree --create feat/${failingStep}`,
        ]);
        expect(result.stdout).not.toContain(`info worktree ${worktree} ready`);
        if (failingStep === "codegen") {
          expect(calls).toEqual([
            "pnpm install --frozen-lockfile",
            "pnpm run codegen",
          ]);
        } else {
          expect(calls).toEqual([
            "pnpm install --frozen-lockfile",
            "pnpm run codegen",
            "pnpm run typecheck",
          ]);
        }
      }
    }), 60000,
  );

  it.effect("resolves main from subdirectory, linked worktree, and symlinked checkout", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const subRepo = initRepo();
      mkdirSync(join(subRepo, "sub"), { recursive: true });
      const subResult = yield* runCreate(
        join(subRepo, "sub"),
        homeDir,
        "feat/sub",
      );
      expect(subResult.exitCode).toBe(0);
      expect(subResult.stdout[0]).toBe(`info repository ${subRepo}`);

      const linkedRepo = initRepo();
      const existing = addWorktree(linkedRepo, "existing", "feat/existing");
      const linkedResult = yield* runCreate(
        existing,
        homeDir,
        "feat/fromlinked",
      );
      expect(linkedResult.exitCode).toBe(0);
      expect(linkedResult.stdout[0]).toBe(`info repository ${linkedRepo}`);

      const symlinkRoot = tempDir("chris-skills-lifecycle-symlink-");
      const symlinkRepo = initRepo();
      const link = join(symlinkRoot, "main");
      symlinkSync(symlinkRepo, link, "dir");
      const symlinkResult = yield* runCreate(link, homeDir, "feat/sym");
      expect(symlinkResult.exitCode).toBe(0);
      expect(symlinkResult.stdout[0]).toBe(`info repository ${symlinkRepo}`);
    }),
  );

  it.effect("handles report-only switch, unrelated refusal, detached switch, and missing origin HEAD", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const reportRepo = initRepo();
      git(reportRepo, ["switch", "-qc", "feature/work"]);
      mkdirSync(join(reportRepo, "docs/reports"), { recursive: true });
      const reportPath = join(reportRepo, "docs/reports/r.report.json");
      writeFileSync(reportPath, "{}\n", "utf8");
      const reportResult = yield* runCreate(
        reportRepo,
        homeDir,
        "feat/report",
      );
      expect(reportResult.exitCode).toBe(0);
      expect(reportResult.stdout).toContain("action switch-main main");
      expect(git(reportRepo, ["branch", "--show-current"]).trim()).toBe("main");
      expect(existsSync(reportPath)).toBe(true);

      const unrelatedRepo = initRepo();
      git(unrelatedRepo, ["switch", "-qc", "feature/work"]);
      writeFileSync(join(unrelatedRepo, "unrelated.txt"), "x\n", "utf8");
      const unrelated = yield* runCreate(
        unrelatedRepo,
        homeDir,
        "feat/unrelated",
      );
      expect(unrelated.exitCode).toBe(1);
      expect(unrelated.stderr).toContain(
        "fail main-checkout: 0 tracked change(s), 1 unrelated untracked file(s)",
      );
      expect(
        git(unrelatedRepo, ["branch", "--show-current"]).trim(),
      ).toBe("feature/work");
      expect(existsSync(join(unrelatedRepo, ".worktrees/feat/unrelated"))).toBe(
        false,
      );

      const detachedRepo = initRepo();
      git(detachedRepo, ["checkout", "--detach", "-q"]);
      const detached = yield* runCreate(
        detachedRepo,
        homeDir,
        "feat/detached",
      );
      expect(detached.exitCode).toBe(0);
      expect(detached.stdout).toContain("action switch-main main");
      expect(
        git(detachedRepo, ["branch", "--show-current"]).trim(),
      ).toBe("main");

      const missingHeadRepo = initRepo();
      git(missingHeadRepo, ["symbolic-ref", "-d", "refs/remotes/origin/HEAD"]);
      const missingHead = yield* runCreate(
        missingHeadRepo,
        homeDir,
        "feat/nohead",
      );
      expect(missingHead.exitCode).toBe(1);
      expect(missingHead.stderr).toEqual([
        "fail default-branch: unknown",
        `remediation: git -C ${missingHeadRepo} remote set-head origin -a`,
      ]);
      expect(missingHead.stdout).toEqual([]);
      expect(
        existsSync(join(missingHeadRepo, ".worktrees/feat/nohead")),
      ).toBe(false);
    }),
  );

  it.effect("shares root config parsing and append content between apply, create, audit, and ensure-gitignore", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const customRoot = "custom/wts";
      const agentsText = "Worktree root: `custom/wts`\n";
      expect(parseWorktreeRootConfig(agentsText)).toEqual({
        ok: true,
        value: customRoot,
      });
      const entry = worktreeRootEntry(customRoot);
      expect(entry).toBe("/custom/wts/");

      const applyRepo = initRepo({ ignoreWorktrees: false });
      commitFile(applyRepo, "AGENTS.md", agentsText);
      mkdirSync(join(applyRepo, customRoot), { recursive: true });
      const applied = yield* runApply(applyRepo, homeDir);
      expect(applied.exitCode).toBe(0);
      expect(applied.stdout).toContain(`action append-ignore ${entry}`);
      expect(readFileSync(join(applyRepo, ".gitignore"), "utf8")).toBe(
        appendGitignoreEntry("", entry),
      );

      const checkRepo = initRepo({ ignoreWorktrees: false });
      commitFile(checkRepo, "AGENTS.md", agentsText);
      mkdirSync(join(checkRepo, customRoot), { recursive: true });
      const audit = yield* live(
        auditWorktrees({
          cwd: checkRepo,
          homeDir,
          run: nodeCommandRunner,
          targets: ["claude", "agents"],
        }),
      );
      expect(audit.exitCode).toBe(1);
      expect(
        audit.events.some(
          (event) =>
            event.line ===
            `fail worktree-root: ${customRoot}/ is not ignored`,
        ),
      ).toBe(true);

      const createRepo = initRepo({ ignoreWorktrees: false });
      commitFile(createRepo, "AGENTS.md", agentsText);
      mkdirSync(join(createRepo, customRoot), { recursive: true });
      pushOrigin(createRepo);
      const created = yield* runCreate(createRepo, homeDir, "feat/custom");
      expect(created.exitCode).toBe(1);
      expect(created.stderr).toContain(
        `fail worktree-root: ${customRoot}/ is not ignored`,
      );
      expect(created.stderr).toContain(
        `remediation: append '${entry}' to ${createRepo}/.gitignore`,
      );

      for (const invalid of [
        "Worktree root: one\nWorktree root: two\n",
        "Worktree root: \n",
      ]) {
        const reason =
          invalid.includes("one")
            ? "duplicate Worktree root line"
            : "empty Worktree root value";
        expect(parseWorktreeRootConfig(invalid)).toEqual({
          ok: false,
          reason,
        });
        const repo = initRepo({ ignoreWorktrees: false });
        const agentsPath = join(repo, "AGENTS.md");
        commitFile(repo, "AGENTS.md", invalid);
        const result = yield* runApply(repo, homeDir);
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain(`fail worktree-root: ${reason}`);
        expect(result.stderr).toContain(
          `remediation: set one 'Worktree root: <repo-relative-path>' line in ${agentsPath}`,
        );
        expect(existsSync(join(repo, ".gitignore"))).toBe(false);
      }
    }),
  );
});

describe("review fixes removal and apply safety", () => {
  it.effect("refuses locked, tracked, and outside-root remove targets without mutation", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));

      const lockedRepo = initRepo();
      const lockedWorktree = addWorktree(lockedRepo, "locked", "feat/locked");
      writeFileSync(join(lockedWorktree, "work.txt"), "w\n", "utf8");
      git(lockedWorktree, ["add", "work.txt"]);
      git(lockedWorktree, ["commit", "-qm", "work"]);
      const lockedHead = git(lockedWorktree, ["rev-parse", "HEAD"]).trim();
      git(lockedRepo, ["worktree", "lock", "--reason", "busy", lockedWorktree]);
      const lockedBefore = snapshotTree(lockedWorktree);
      const mainBranchBefore = git(lockedRepo, ["branch", "--show-current"]);
      const locked = yield* runRemove(
        lockedRepo,
        homeDir,
        "feat/locked",
        lockedHead,
      );
      expect(locked.exitCode).toBe(1);
      expect(locked.stderr).toEqual([
        `fail remove-worktree: ${lockedWorktree} locked`,
        `remediation: git -C ${lockedRepo} worktree unlock ${lockedWorktree}`,
      ]);
      expect(snapshotTree(lockedWorktree)).toEqual(lockedBefore);
      expect(git(lockedRepo, ["branch", "--show-current"])).toBe(mainBranchBefore);
      expect(git(lockedRepo, ["branch", "--list", "feat/locked"]).trim()).toContain(
        "feat/locked",
      );

      const trackedRepo = initRepo();
      const trackedWt = addWorktree(trackedRepo, "tracked", "feat/tracked");
      writeFileSync(join(trackedWt, "work.txt"), "w\n", "utf8");
      git(trackedWt, ["add", "work.txt"]);
      git(trackedWt, ["commit", "-qm", "work"]);
      const trackedHead = git(trackedWt, ["rev-parse", "HEAD"]).trim();
      writeFileSync(join(trackedWt, "README.md"), "modified\n", "utf8");
      const tracked = yield* runRemove(
        trackedRepo,
        homeDir,
        "feat/tracked",
        trackedHead,
      );
      expect(tracked.exitCode).toBe(1);
      expect(tracked.stderr).toEqual([
        `fail remove-worktree: ${trackedWt} tracked changes present`,
        `remediation: commit or discard changes in ${trackedWt} before cleanup`,
      ]);
      expect(existsSync(trackedWt)).toBe(true);
      expect(git(trackedRepo, ["branch", "--list", "feat/tracked"]).trim()).toContain(
        "feat/tracked",
      );

      const outsideRoot = tempDir("chris-skills-lifecycle-outside-wt-");
      const outsideRepo = initRepo();
      const outsidePath = join(outsideRoot, "wt");
      git(outsideRepo, ["worktree", "add", "-q", "-b", "feat/outside", outsidePath]);
      const outsideCanonical = realpathSync(outsidePath);
      const outsideHead = git(outsidePath, ["rev-parse", "HEAD"]).trim();
      const outside = yield* runRemove(
        outsideRepo,
        homeDir,
        "feat/outside",
        outsideHead,
      );
      expect(outside.exitCode).toBe(1);
      expect(outside.stderr).toEqual([
        `fail worktree ${outsideCanonical}: outside ${outsideRepo}/.worktrees`,
        `remediation: inspect with git -C ${outsideRepo} worktree list; move the worktree under ${outsideRepo}/.worktrees after preserving its work`,
      ]);
      expect(existsSync(outsidePath)).toBe(true);
      expect(
        git(outsideRepo, ["branch", "--list", "feat/outside"]).trim(),
      ).toContain("feat/outside");
    }),
  );

  it.effect("refuses report collision and target, shipped-skills, and entry link errors with zero mutation", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));

      const collisionRepo = initRepo();
      addSkill(collisionRepo, "alpha");
      const collisionWt = addWorktree(collisionRepo, "collision", "feat/collision");
      const collisionHead = git(collisionWt, ["rev-parse", "HEAD"]).trim();
      mkdirSync(join(collisionRepo, "docs/reports"), { recursive: true });
      writeFileSync(
        join(collisionRepo, "docs/reports/c.report.json"),
        "main\n",
        "utf8",
      );
      mkdirSync(join(collisionWt, "docs/reports"), { recursive: true });
      writeFileSync(
        join(collisionWt, "docs/reports/c.report.json"),
        "worktree\n",
        "utf8",
      );
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(collisionWt, "skills/meta/alpha"), linkPath, "dir");
      const collisionBefore = snapshotTree(collisionWt);
      const homeBefore = snapshotTree(homeDir);
      const collision = yield* runRemove(
        collisionRepo,
        homeDir,
        "feat/collision",
        collisionHead,
      );
      expect(collision.exitCode).toBe(1);
      expect(collision.stderr).toContain(
        "fail report-collision: docs/reports/c.report.json",
      );
      expect(collision.stderr).toContain(
        `remediation: resolve the conflicting report in ${collisionRepo}/docs/reports before cleanup`,
      );
      expect(snapshotTree(collisionWt)).toEqual(collisionBefore);
      expect(snapshotTree(homeDir)).toEqual(homeBefore);
      expect(
        git(collisionRepo, ["branch", "--list", "feat/collision"]).trim(),
      ).toContain("feat/collision");

      const targetHome = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const targetRepo = initRepo();
      const targetWt = addWorktree(targetRepo, "target", "feat/target");
      const targetHead = git(targetWt, ["rev-parse", "HEAD"]).trim();
      mkdirSync(join(targetHome, ".claude"), { recursive: true });
      writeFileSync(join(targetHome, ".claude/skills"), "file\n", "utf8");
      const targetFailure = yield* runRemove(
        targetRepo,
        targetHome,
        "feat/target",
        targetHead,
      );
      expect(targetFailure.exitCode).toBe(1);
      expect(targetFailure.stderr[0]).toBe(
        `fail link-target claude ${join(targetHome, ".claude/skills")}: unreadable`,
      );
      expect(targetFailure.stderr[1]).toBe(
        `remediation: check permissions on ${join(targetHome, ".claude/skills")}`,
      );
      expect(existsSync(targetWt)).toBe(true);
      expect(git(targetRepo, ["branch", "--list", "feat/target"]).trim()).toContain(
        "feat/target",
      );

      const shippedHome = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const shippedRepo = initRepo();
      addSkill(shippedRepo, "alpha");
      const shippedWt = addWorktree(shippedRepo, "shipped", "feat/shipped");
      const shippedHead = git(shippedWt, ["rev-parse", "HEAD"]).trim();
      chmodSync(join(shippedRepo, "skills"), 0o000);
      const shippedFailure = yield* runRemove(
        shippedRepo,
        shippedHome,
        "feat/shipped",
        shippedHead,
      );
      chmodSync(join(shippedRepo, "skills"), 0o755);
      expect(shippedFailure.exitCode).toBe(1);
      expect(shippedFailure.stderr[0]).toBe(
        `fail link-target shipped-skills ${shippedRepo}/skills: unreadable`,
      );
      expect(shippedFailure.stderr[1]).toBe(
        `remediation: check permissions on ${shippedRepo}/skills`,
      );
      expect(existsSync(shippedWt)).toBe(true);

      const entryHome = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const entryRepo = initRepo();
      addSkill(entryRepo, "alpha");
      const entryWt = addWorktree(entryRepo, "entry", "feat/entry");
      const entryHead = git(entryWt, ["rev-parse", "HEAD"]).trim();
      const entryClaude = join(entryHome, ".claude/skills");
      mkdirSync(entryClaude, { recursive: true });
      symlinkSync("alpha", join(entryClaude, "alpha"));
      const entryFailure = yield* runRemove(
        entryRepo,
        entryHome,
        "feat/entry",
        entryHead,
      );
      expect(entryFailure.exitCode).toBe(1);
      expect(entryFailure.stderr[0]).toBe("fail relink claude alpha: unreadable");
      expect(entryFailure.stderr[1]).toBe(
        `remediation: fix the link target and rerun pnpm dev worktree --remove feat/entry --merged-head ${entryHead}`,
      );
      expect(existsSync(entryWt)).toBe(true);
      expect(git(entryRepo, ["branch", "--list", "feat/entry"]).trim()).toContain(
        "feat/entry",
      );
    }),
  );

  it.effect("stops on remove preflight report read failure and copy or unlink failure", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));

      const readRepo = initRepo();
      const readWt = addWorktree(readRepo, "read", "feat/read");
      const readHead = git(readWt, ["rev-parse", "HEAD"]).trim();
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(join(readWt, "docs/reports"), { recursive: true });
      writeFileSync(join(readWt, relativePath), "r\n", "utf8");
      chmodSync(join(readWt, relativePath), 0o000);
      const readBefore = git(readRepo, ["branch", "--list", "feat/read"]);
      const readFailure = yield* runRemove(readRepo, homeDir, "feat/read", readHead);
      chmodSync(join(readWt, relativePath), 0o644);
      expect(readFailure.exitCode).toBe(1);
      expect(readFailure.stderr[0]?.startsWith(`fail move-report: ${relativePath} `)).toBe(true);
      expect(readFailure.stderr[1]).toBe(
        `remediation: check permissions on ${join(readRepo, "docs/reports")}`,
      );
      expect(existsSync(readWt)).toBe(true);
      expect(git(readRepo, ["branch", "--list", "feat/read"])).toBe(readBefore);

      const copyRepo = initRepo();
      const copyWt = addWorktree(copyRepo, "copy", "feat/copy");
      const copyHead = git(copyWt, ["rev-parse", "HEAD"]).trim();
      mkdirSync(join(copyWt, "docs/reports"), { recursive: true });
      mkdirSync(join(copyRepo, "docs/reports"), { recursive: true });
      writeFileSync(join(copyWt, relativePath), "r\n", "utf8");
      chmodSync(join(copyRepo, "docs/reports"), 0o555);
      const copyFailure = yield* runRemove(copyRepo, homeDir, "feat/copy", copyHead);
      chmodSync(join(copyRepo, "docs/reports"), 0o755);
      expect(copyFailure.exitCode).toBe(1);
      expect(copyFailure.stderr[0]?.startsWith(`fail move-report: ${relativePath} `)).toBe(true);
      expect(copyFailure.stderr[1]).toBe(
        `remediation: check permissions on ${join(copyRepo, "docs/reports")}`,
      );
      expect(existsSync(copyWt)).toBe(true);
      expect(git(copyRepo, ["branch", "--list", "feat/copy"]).trim()).toContain(
        "feat/copy",
      );

      const unlinkRepo = initRepo();
      const unlinkWt = addWorktree(unlinkRepo, "unlink", "feat/unlink");
      const unlinkHead = git(unlinkWt, ["rev-parse", "HEAD"]).trim();
      mkdirSync(join(unlinkWt, "docs/reports"), { recursive: true });
      writeFileSync(join(unlinkWt, relativePath), "r\n", "utf8");
      chmodSync(join(unlinkWt, "docs/reports"), 0o555);
      const unlinkFailure = yield* runRemove(
        unlinkRepo,
        homeDir,
        "feat/unlink",
        unlinkHead,
      );
      chmodSync(join(unlinkWt, "docs/reports"), 0o755);
      expect(unlinkFailure.exitCode).toBe(1);
      expect(unlinkFailure.stderr[0]?.startsWith(`fail move-report: ${relativePath} `)).toBe(true);
      expect(unlinkFailure.stderr[1]).toBe(
        `remediation: check permissions on ${join(unlinkWt, "docs/reports")}`,
      );
      expect(existsSync(join(unlinkRepo, relativePath))).toBe(true);
      expect(existsSync(join(unlinkWt, relativePath))).toBe(true);
      expect(existsSync(unlinkWt)).toBe(true);
      expect(git(unlinkRepo, ["branch", "--list", "feat/unlink"]).trim()).toContain(
        "feat/unlink",
      );
    }),
  );

  it.effect("stops on non-force remove failure and post-delete list or prune failures", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));

      const removeRepo = initRepo();
      const removeWt = addWorktree(removeRepo, "remove", "feat/remove");
      const removeHead = git(removeWt, ["rev-parse", "HEAD"]).trim();
      const removeCalls: (readonly string[])[] = [];
      const removeRunner = makeRunner((command, args) => {
        if (command === "git") removeCalls.push(args);
        if (command === "git" && args.includes("worktree") && args.includes("remove")) {
          return { exitCode: 1, stderr: "remove failed\n", stdout: "" };
        }
        return undefined;
      });
      const removeFailure = yield* runRemove(
        removeRepo,
        homeDir,
        "feat/remove",
        removeHead,
        removeRunner,
      );
      expect(removeFailure.exitCode).toBe(1);
      expect(removeFailure.stderr[0]).toBe(
        `fail remove-worktree: ${removeWt} remove failed`,
      );
      expect(removeFailure.stderr[1]).toBe(
        `remediation: inspect the worktree and rerun pnpm dev worktree --remove feat/remove --merged-head ${removeHead}`,
      );
      expect(existsSync(removeWt)).toBe(true);
      expect(git(removeRepo, ["branch", "--list", "feat/remove"]).trim()).toContain(
        "feat/remove",
      );
      expect(
        removeCalls.some((args) => {
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);

      const listRepo = initRepo();
      const listWt = addWorktree(listRepo, "list", "feat/list");
      const listHead = git(listWt, ["rev-parse", "HEAD"]).trim();
      let listDeleted = false;
      const listCalls: (readonly string[])[] = [];
      const listRunner = makeRunner((command, args) => {
        if (command === "git") listCalls.push(args);
        if (
          command === "git" &&
          args.includes("update-ref") &&
          args.includes("-d") &&
          args.includes("refs/heads/feat/list")
        ) {
          listDeleted = true;
          return undefined;
        }
        if (
          command === "git" &&
          listDeleted &&
          args.includes("worktree") &&
          args.includes("list")
        ) {
          return { exitCode: 1, stderr: "list failed\n", stdout: "" };
        }
        return undefined;
      });
      const listFailure = yield* runRemove(
        listRepo,
        homeDir,
        "feat/list",
        listHead,
        listRunner,
      );
      expect(listFailure.exitCode).toBe(1);
      expect(listFailure.stderr[0]).toBe(
        "fail git worktree list --porcelain: list failed",
      );
      expect(listFailure.stderr[1]).toBe(
        "remediation: verify git is installed and the checkout is readable",
      );
      expect(listCalls).toContainEqual([
        "-C",
        listRepo,
        "update-ref",
        "-d",
        "refs/heads/feat/list",
        listHead,
      ]);
      expect(
        listCalls.some((args) => {
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
      expect(existsSync(listWt)).toBe(false);
      expect(git(listRepo, ["branch", "--list", "feat/list"]).trim()).toBe("");

      const pruneRepo = initRepo();
      const pruneWt = addWorktree(pruneRepo, "prune", "feat/prune");
      const pruneHead = git(pruneWt, ["rev-parse", "HEAD"]).trim();
      let pruneDeleted = false;
      const pruneCalls: (readonly string[])[] = [];
      const pruneRunner = makeRunner((command, args) => {
        if (command === "git") pruneCalls.push(args);
        if (
          command === "git" &&
          args.includes("update-ref") &&
          args.includes("-d") &&
          args.includes("refs/heads/feat/prune")
        ) {
          pruneDeleted = true;
          return undefined;
        }
        if (
          command === "git" &&
          pruneDeleted &&
          args.includes("worktree") &&
          args.includes("list")
        ) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: `worktree ${pruneRepo}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\nworktree ${pruneWt}\nHEAD ${pruneHead}\nbranch refs/heads/feat/prune\n\n`,
          };
        }
        if (
          command === "git" &&
          pruneDeleted &&
          args.includes("worktree") &&
          args.includes("prune")
        ) {
          return { exitCode: 1, stderr: "prune failed\n", stdout: "" };
        }
        return undefined;
      });
      const pruneFailure = yield* runRemove(
        pruneRepo,
        homeDir,
        "feat/prune",
        pruneHead,
        pruneRunner,
      );
      expect(pruneFailure.exitCode).toBe(1);
      expect(pruneFailure.stderr[0]).toBe(
        "fail git worktree prune: prune failed",
      );
      expect(pruneFailure.stderr[1]).toBe(
        "remediation: verify git is installed and the checkout is readable",
      );
      expect(existsSync(pruneWt)).toBe(false);
      expect(pruneFailure.stdout).toContain("action prune-worktrees");
      expect(pruneCalls).toContainEqual([
        "-C",
        pruneRepo,
        "update-ref",
        "-d",
        "refs/heads/feat/prune",
        pruneHead,
      ]);
      expect(
        pruneCalls.some((args) => {
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );

  it.effect("apply blocks all removals on null link errors while applying repairs once", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const first = addWorktree(repo, "a", "feat/a");
      const second = addWorktree(repo, "b", "feat/b");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(first, "skills/meta/alpha"), linkPath, "dir");
      mkdirSync(join(homeDir, ".gemini"), { recursive: true });
      writeFileSync(join(homeDir, ".gemini/skills"), "file\n", "utf8");
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        `fail link-target gemini ${join(homeDir, ".gemini/skills")}: unreadable`,
      );
      expect(result.stdout).toContain("action relink claude alpha");
      expect(
        result.stdout.filter((line) => line === "action relink claude alpha"),
      ).toHaveLength(1);
      expect(result.stdout.some((line) => line.startsWith("action remove-worktree"))).toBe(false);
      expect(result.stdout.some((line) => line.startsWith("action delete-branch"))).toBe(false);
      expect(readlinkSync(linkPath)).toBe(join(repo, "skills/meta/alpha"));
      expect(existsSync(first)).toBe(true);
      expect(existsSync(second)).toBe(true);
      expect(git(repo, ["branch", "--list", "feat/a"]).trim()).toContain("feat/a");
      expect(git(repo, ["branch", "--list", "feat/b"]).trim()).toContain("feat/b");
    }),
  );

  it.effect("apply blocks only the worktree whose reserved relink fails and continues others", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const owner = addWorktree(repo, "a-owner", "feat/owner");
      const other = addWorktree(repo, "b-other", "feat/other");
      const agentsDir = join(homeDir, ".agents/skills");
      mkdirSync(agentsDir, { recursive: true });
      const linkPath = join(agentsDir, "alpha");
      symlinkSync(join(owner, "skills/meta/alpha"), linkPath, "dir");
      chmodSync(agentsDir, 0o555);
      const result = yield* runApply(repo, homeDir);
      chmodSync(agentsDir, 0o755);
      expect(result.exitCode).toBe(1);
      expect(result.stderr[0]?.startsWith("fail relink agents alpha: ")).toBe(true);
      expect(result.stderr[1]).toBe(
        "remediation: fix the link target and rerun pnpm dev worktree --apply",
      );
      expect(result.stdout).toContain("action relink agents alpha");
      expect(result.stdout.some((line) => line === `action remove-worktree ${owner}`)).toBe(false);
      expect(result.stdout).toContain(`action remove-worktree ${other}`);
      expect(result.stdout).toContain("action delete-branch feat/other");
      expect(existsSync(owner)).toBe(true);
      expect(existsSync(other)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/owner"]).trim()).toContain("feat/owner");
      expect(git(repo, ["branch", "--list", "feat/other"]).trim()).toBe("");
      expect(readlinkSync(linkPath)).toBe(join(owner, "skills/meta/alpha"));
    }),
  );

  it.effect("apply reports skip precedence for default branch, locked, dirty, detached, and unmerged", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      git(repo, ["switch", "-qc", "feature/work"]);
      const defaultWt = join(repo, ".worktrees/default-main");
      git(repo, ["worktree", "add", "-q", defaultWt, "main"]);
      const canonicalDefault = realpathSync(defaultWt);
      git(repo, ["worktree", "lock", canonicalDefault]);
      writeFileSync(join(canonicalDefault, "dirty.txt"), "x\n", "utf8");

      const lockedDirty = addWorktree(repo, "locked-dirty", "feat/locked");
      writeFileSync(join(lockedDirty, "dirty.txt"), "x\n", "utf8");
      git(repo, ["worktree", "lock", lockedDirty]);

      const dirtyDetached = addWorktree(repo, "dirty-detached", "", { detach: true });
      writeFileSync(join(dirtyDetached, "dirty.txt"), "x\n", "utf8");

      const dirtyUnmerged = addWorktree(repo, "dirty-unmerged", "feat/unmerged");
      writeFileSync(join(dirtyUnmerged, "new.txt"), "new\n", "utf8");
      git(dirtyUnmerged, ["add", "new.txt"]);
      git(dirtyUnmerged, ["commit", "-qm", "new"]);
      writeFileSync(join(dirtyUnmerged, "dirty.txt"), "x\n", "utf8");

      const cleanDetached = addWorktree(repo, "clean-detached", "", { detach: true });
      const unmerged = addWorktree(repo, "unmerged", "feat/unmerged2");
      writeFileSync(join(unmerged, "new.txt"), "new\n", "utf8");
      git(unmerged, ["add", "new.txt"]);
      git(unmerged, ["commit", "-qm", "new"]);

      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(
        `info remove-skip ${canonicalDefault} default-branch`,
      );
      expect(result.stdout).not.toContain(
        `info remove-skip ${canonicalDefault} locked`,
      );
      expect(result.stdout).toContain(`info remove-skip ${lockedDirty} locked`);
      expect(result.stdout).not.toContain(`info remove-skip ${lockedDirty} dirty`);
      expect(result.stdout).toContain(`info remove-skip ${dirtyDetached} dirty`);
      expect(result.stdout).not.toContain(
        `info remove-skip ${dirtyDetached} detached`,
      );
      expect(result.stdout).toContain(`info remove-skip ${dirtyUnmerged} dirty`);
      expect(result.stdout).not.toContain(
        `info remove-skip ${dirtyUnmerged} unmerged`,
      );
      expect(result.stdout).toContain(`info remove-skip ${cleanDetached} detached`);
      expect(result.stdout).toContain(`info remove-skip ${unmerged} unmerged`);
      expect(existsSync(canonicalDefault)).toBe(true);
      expect(existsSync(lockedDirty)).toBe(true);
    }),
  );

  it.effect("apply source report failure refuses removal with zero mutation", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const worktree = addWorktree(repo, "report", "feat/report");
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      writeFileSync(join(worktree, relativePath), "r\n", "utf8");
      const before = snapshotTree(worktree);
      chmodSync(join(worktree, relativePath), 0o000);
      const result = yield* runApply(repo, homeDir);
      chmodSync(join(worktree, relativePath), 0o644);
      expect(result.exitCode).toBe(1);
      expect(result.stderr[0]?.startsWith(`fail move-report: ${relativePath} `)).toBe(true);
      expect(result.stderr[1]).toBe(
        `remediation: check permissions on ${join(repo, "docs/reports")}`,
      );
      expect(snapshotTree(worktree)).toEqual(before);
      expect(existsSync(worktree)).toBe(true);
      expect(git(repo, ["branch", "--list", "feat/report"]).trim()).toContain(
        "feat/report",
      );
    }),
  );

  it.effect("protects the default branch in apply and remove and handles unresolved default for both", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-home-"));

      const removeRepo = initRepo();
      git(removeRepo, ["switch", "-qc", "feature/work"]);
      const mainWt = join(removeRepo, ".worktrees/main-wt");
      git(removeRepo, ["worktree", "add", "-q", mainWt, "main"]);
      const canonicalMainWt = realpathSync(mainWt);
      const mainHead = git(canonicalMainWt, ["rev-parse", "HEAD"]).trim();
      const branchBefore = git(removeRepo, ["branch", "--show-current"]);
      const statusBefore = git(removeRepo, ["status", "--porcelain"]);
      const removeDefault = yield* runRemove(
        removeRepo,
        homeDir,
        "main",
        mainHead,
      );
      expect(removeDefault.exitCode).toBe(1);
      expect(removeDefault.stderr).toEqual([
        "fail remove-worktree: main is the default branch",
        "remediation: checkout the ticket branch in a linked worktree; never remove the default branch",
      ]);
      expect(existsSync(canonicalMainWt)).toBe(true);
      expect(git(removeRepo, ["branch", "--list", "main"])).toContain("main");
      expect(git(removeRepo, ["branch", "--show-current"])).toBe(branchBefore);
      expect(git(removeRepo, ["status", "--porcelain"])).toBe(statusBefore);
      expect(removeDefault.stdout.some((line) => line.startsWith("action "))).toBe(false);

      const applyRepo = initRepo();
      git(applyRepo, ["switch", "-qc", "feature/work"]);
      const applyMainWt = join(applyRepo, ".worktrees/main-wt");
      git(applyRepo, ["worktree", "add", "-q", applyMainWt, "main"]);
      const canonicalApplyMainWt = realpathSync(applyMainWt);
      const applyDefault = yield* runApply(applyRepo, homeDir);
      expect(applyDefault.exitCode).toBe(1);
      expect(applyDefault.stdout).toContain(
        `info remove-skip ${canonicalApplyMainWt} default-branch`,
      );
      expect(applyDefault.stdout.some((line) => line.startsWith("action remove-worktree"))).toBe(false);
      expect(applyDefault.stdout.some((line) => line.startsWith("action delete-branch"))).toBe(false);
      expect(existsSync(canonicalApplyMainWt)).toBe(true);

      const missingApplyRepo = initRepo({ ignoreWorktrees: false });
      const missingApplyWt = addWorktree(
        missingApplyRepo,
        "merged",
        "feat/merged",
      );
      git(missingApplyRepo, [
        "symbolic-ref",
        "-d",
        "refs/remotes/origin/HEAD",
      ]);
      const missingApply = yield* runApply(missingApplyRepo, homeDir);
      expect(missingApply.exitCode).toBe(1);
      expect(missingApply.stderr).toContain("fail default-branch: unknown");
      expect(missingApply.stderr).toContain(
        `remediation: git -C ${missingApplyRepo} remote set-head origin -a`,
      );
      expect(missingApply.stdout).toContain("action append-ignore /.worktrees/");
      expect(missingApply.stdout).toContain(
        `info remove-skip ${missingApplyWt} unmerged`,
      );
      expect(existsSync(missingApplyWt)).toBe(true);
      expect(readFileSync(join(missingApplyRepo, ".gitignore"), "utf8")).toBe(
        "/.worktrees/\n",
      );

      const missingRemoveRepo = initRepo();
      addSkill(missingRemoveRepo, "alpha");
      const missingRemoveWt = addWorktree(
        missingRemoveRepo,
        "release",
        "feat/release",
      );
      writeFileSync(join(missingRemoveWt, "work.txt"), "w\n", "utf8");
      git(missingRemoveWt, ["add", "work.txt"]);
      git(missingRemoveWt, ["commit", "-qm", "work"]);
      const missingHead = git(missingRemoveWt, ["rev-parse", "HEAD"]).trim();
      const report = join(missingRemoveWt, "docs/reports/r.report.json");
      mkdirSync(dirname(report), { recursive: true });
      writeFileSync(report, "r\n", "utf8");
      const homeDir2 = realpathSync(tempDir("chris-skills-lifecycle-home-"));
      const claudeDir = join(homeDir2, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      symlinkSync(join(missingRemoveWt, "skills/meta/alpha"), linkPath, "dir");
      const missingHomeBefore = snapshotTree(homeDir2);
      const missingWtBefore = snapshotTree(missingRemoveWt);
      git(missingRemoveRepo, [
        "symbolic-ref",
        "-d",
        "refs/remotes/origin/HEAD",
      ]);
      const missingRemove = yield* runRemove(
        missingRemoveRepo,
        homeDir2,
        "feat/release",
        missingHead,
      );
      expect(missingRemove.exitCode).toBe(1);
      expect(missingRemove.stderr).toEqual([
        "fail default-branch: unknown",
        `remediation: git -C ${missingRemoveRepo} remote set-head origin -a`,
      ]);
      expect(missingRemove.stdout.some((line) => line.startsWith("action "))).toBe(false);
      expect(snapshotTree(homeDir2)).toEqual(missingHomeBefore);
      expect(snapshotTree(missingRemoveWt)).toEqual(missingWtBefore);
      expect(readlinkSync(linkPath)).toBe(
        join(missingRemoveWt, "skills/meta/alpha"),
      );
      expect(existsSync(missingRemoveWt)).toBe(true);
      expect(
        git(missingRemoveRepo, ["branch", "--list", "feat/release"]).trim(),
      ).toContain("feat/release");
    }),
  );

  it.effect("keeps escaped roots unusable for relinks and aborts remove before mutation", () =>
    Effect.gen(function* () {
      for (const override of ["..", "../sibling"] as const) {
        const base = tempDir("chris-skills-lifecycle-escaped-root-");
        const repo = initRepoIn(join(base, "repo"));
        addSkill(repo, "alpha");
        commitFile(repo, "AGENTS.md", `Worktree root: ${override}\n`);
        const sibling = join(base, "sibling");
        const externalTarget = join(sibling, "skills/meta/alpha");
        mkdirSync(externalTarget, { recursive: true });
        const worktree = addWorktree(repo, "linked", "feat/linked");
        const homeDir = realpathSync(
          tempDir("chris-skills-lifecycle-escaped-home-"),
        );
        const claudeDir = join(homeDir, ".claude/skills");
        mkdirSync(claudeDir, { recursive: true });
        const siblingLink = join(claudeDir, "alpha");
        symlinkSync(externalTarget, siblingLink, "dir");
        const agentsDir = join(homeDir, ".agents/skills");
        mkdirSync(agentsDir, { recursive: true });
        const linkedTarget = join(worktree, "skills/meta/alpha");
        const linkedLink = join(agentsDir, "alpha");
        symlinkSync(linkedTarget, linkedLink, "dir");
        const mainBaseline = snapshotTree(repo, [".worktrees"]);
        const result = yield* runApply(repo, homeDir);
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain(
          "fail worktree-root: Worktree root escapes repository",
        );
        expect(
          result.stdout.some((line) => line.startsWith("action relink")),
        ).toBe(false);
        expect(readlinkSync(siblingLink)).toBe(externalTarget);
        expect(readlinkSync(linkedLink)).toBe(linkedTarget);
        expect(existsSync(worktree)).toBe(true);
        expect(
          git(repo, ["branch", "--list", "feat/linked"]).trim(),
        ).toContain("feat/linked");
        expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBaseline);
        expect(existsSync(externalTarget)).toBe(true);

        const head = git(worktree, ["rev-parse", "HEAD"]).trim();
        const removeResult = yield* runRemove(
          repo,
          homeDir,
          "feat/linked",
          head,
        );
        expect(removeResult.exitCode).toBe(1);
        expect(removeResult.stderr).toEqual([
          "fail worktree-root: Worktree root escapes repository",
          `remediation: set one 'Worktree root: <repo-relative-path>' line in ${shellQuote(join(repo, "AGENTS.md"))}`,
        ]);
        expect(
          removeResult.stdout.some((line) => line.startsWith("action ")),
        ).toBe(false);
        expect(readlinkSync(siblingLink)).toBe(externalTarget);
        expect(readlinkSync(linkedLink)).toBe(linkedTarget);
        expect(existsSync(worktree)).toBe(true);
        expect(
          git(repo, ["branch", "--list", "feat/linked"]).trim(),
        ).toContain("feat/linked");
        expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBaseline);
      }
    }),
  );

  it.effect("repairs an unignored valid root and still relinks root and worktree links", () =>
    Effect.gen(function* () {
      const repo = initRepo({ ignoreWorktrees: false });
      addSkill(repo, "alpha");
      const homeDir = realpathSync(
        tempDir("chris-skills-lifecycle-valid-root-home-"),
      );
      const worktree = addWorktree(repo, "linked", "feat/linked");
      writeFileSync(join(worktree, "dirty.txt"), "dirty\n", "utf8");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const rootTarget = join(repo, ".worktrees/root-level");
      const rootLink = join(claudeDir, "alpha");
      symlinkSync(rootTarget, rootLink, "dir");
      const agentsDir = join(homeDir, ".agents/skills");
      mkdirSync(agentsDir, { recursive: true });
      const worktreeTarget = join(worktree, "skills/meta/alpha");
      const worktreeLink = join(agentsDir, "alpha");
      symlinkSync(worktreeTarget, worktreeLink, "dir");
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        "fail main-checkout: 0 tracked change(s), 1 unrelated untracked file(s)",
      );
      expect(result.stdout).toContain("action append-ignore /.worktrees/");
      expect(result.stdout).toContain("info tracked-change .gitignore");
      expect(readFileSync(join(repo, ".gitignore"), "utf8")).toBe(
        "/.worktrees/\n",
      );
      expect(result.stdout).toContain("action relink claude alpha");
      expect(result.stdout).toContain("action relink agents alpha");
      expect(readlinkSync(rootLink)).toBe(join(repo, "skills/meta/alpha"));
      expect(readlinkSync(worktreeLink)).toBe(
        join(repo, "skills/meta/alpha"),
      );
      expect(result.stdout).toContain(`info remove-skip ${worktree} dirty`);
      expect(existsSync(worktree)).toBe(true);
    }),
  );

  it.effect("formats apply relink failures with raw path lines and quoted remediations", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      addSkill(repo, "alpha");
      const rawHomeDir = join(
        tempDir("chris-skills-lifecycle-special-home-"),
        "home space 'q'",
      );
      mkdirSync(rawHomeDir, { recursive: true });
      const homeDir = realpathSync(rawHomeDir);
      mkdirSync(join(homeDir, ".claude"), { recursive: true });
      writeFileSync(join(homeDir, ".claude/skills"), "file\n", "utf8");
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      const targetDir = join(homeDir, ".claude/skills");
      expect(result.stderr).toContain(
        `fail link-target claude ${targetDir}: unreadable`,
      );
      expect(result.stderr).toContain(
        `remediation: check permissions on ${shellQuote(targetDir)}`,
      );
      expect(shellQuote(targetDir)).toContain("'");
    }),
  );

  it.effect("refuses report-named symlinks through apply and remove without mutation", () =>
    Effect.gen(function* () {
      const relativePath = "docs/reports/r.report.json";
      for (const mode of ["apply", "remove"] as const) {
        const repo = initRepo();
        const worktree = addWorktree(repo, "report", "feat/report");
        const head = git(worktree, ["rev-parse", "HEAD"]).trim();
        const external = tempDir(
          `chris-skills-lifecycle-report-${mode}-`,
        );
        const target = join(external, "external.report.json");
        writeFileSync(target, "external\n", "utf8");
        chmodSync(target, 0o600);
        mkdirSync(join(worktree, "docs/reports"), { recursive: true });
        symlinkSync(target, join(worktree, relativePath));
        const mainBaseline = snapshotTree(repo, [".worktrees"]);
        const worktreeBaseline = snapshotTree(worktree);
        const externalBaseline = snapshotTree(external);
        const homeDir = realpathSync(
          tempDir("chris-skills-lifecycle-report-home-"),
        );
        const result =
          mode === "apply"
            ? yield* runApply(repo, homeDir)
            : yield* runRemove(repo, homeDir, "feat/report", head);
        expect(result.exitCode).toBe(1);
        expect(result.stderr[0]).toBe(
          `fail move-report: ${relativePath} source is not a regular file`,
        );
        expect(result.stderr[1]).toBe(
          "remediation: replace the source report entry with a regular file or remove it before cleanup",
        );
        expect(
          result.stdout.some((line) => line.startsWith("action move-report")),
        ).toBe(false);
        expect(
          result.stdout.some((line) =>
            line.startsWith("action remove-worktree"),
          ),
        ).toBe(false);
        expect(
          result.stdout.some((line) =>
            line.startsWith("action delete-branch"),
          ),
        ).toBe(false);
        expect(snapshotTree(worktree)).toEqual(worktreeBaseline);
        expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBaseline);
        expect(snapshotTree(external)).toEqual(externalBaseline);
        expect(existsSync(join(repo, relativePath))).toBe(false);
        expect(lstatSync(join(worktree, relativePath)).isSymbolicLink()).toBe(
          true,
        );
        expect(readlinkSync(join(worktree, relativePath))).toBe(target);
        expect(existsSync(worktree)).toBe(true);
        expect(
          git(repo, ["branch", "--list", "feat/report"]).trim(),
        ).toContain("feat/report");
      }
    }),
  );

  it.effect("refuses an advanced branch at compare-and-delete after the head check", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const worktree = addWorktree(repo, "race", "feat/race");
      const head = git(worktree, ["rev-parse", "HEAD"]).trim();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-race-home-"));
      const calls: (readonly string[])[] = [];
      const raceRun = makeRunner((command, args) => {
        if (command === "git") calls.push(args);
        if (
          command === "git" &&
          args.includes("worktree") &&
          args.includes("remove")
        ) {
          execFileSync(
            "git",
            ["-C", worktree, "commit", "--allow-empty", "-qm", "race"],
            { encoding: "utf8" },
          );
        }
        return undefined;
      });
      const result = yield* runRemove(
        repo,
        homeDir,
        "feat/race",
        head,
        raceRun,
      );
      expect(result.exitCode).toBe(1);
      expect(result.stderr[0]?.startsWith("fail delete-branch: feat/race ")).toBe(
        true,
      );
      expect(result.stderr[1]).toBe(
        "remediation: delete or repair branch feat/race after confirming merge",
      );
      expect(result.stdout).toContain(`action remove-worktree ${worktree}`);
      expect(result.stdout).toContain("action delete-branch feat/race");
      expect(existsSync(worktree)).toBe(false);
      const advancedHead = git(repo, ["rev-parse", "refs/heads/feat/race"]).trim();
      expect(advancedHead).not.toBe(head);
      expect(
        git(repo, ["branch", "--list", "feat/race"]).trim(),
      ).toContain("feat/race");
      expect(calls).toContainEqual([
        "-C",
        repo,
        "update-ref",
        "-d",
        "refs/heads/feat/race",
        head,
      ]);
      expect(
        calls.some((args) => {
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);
    }),
  );
});


function setupCommittedSymlinkReportFixture(
  target: "different" | "identical" | "missing" = "missing",
  options: { withSkill?: boolean } = {},
) {
  const repo = initRepo();
  if (options.withSkill === true) {
    addSkill(repo, "alpha");
    pushOrigin(repo);
  }
  const homeDir = realpathSync(
    tempDir("chris-skills-lifecycle-symlink-report-home-"),
  );
  const outsideDir = tempDir("chris-skills-lifecycle-symlink-report-outside-");
  const worktree = addWorktree(repo, "report", "feat/report");
  const relativePath = "docs/reports/r.report.json";
  mkdirSync(dirname(join(worktree, relativePath)), { recursive: true });
  writeFileSync(join(worktree, relativePath), "worktree\n", "utf8");
  mkdirSync(join(repo, "docs"), { recursive: true });
  symlinkSync(outsideDir, join(repo, "docs", "reports"), "dir");
  git(repo, ["add", "-f", "docs/reports"]);
  git(repo, ["commit", "-qm", "track symlinked reports directory"]);
  if (target === "identical") {
    writeFileSync(join(outsideDir, "r.report.json"), "worktree\n", "utf8");
  } else if (target === "different") {
    writeFileSync(join(outsideDir, "r.report.json"), "outside\n", "utf8");
  }
  return {
    head: git(worktree, ["rev-parse", "HEAD"]).trim(),
    homeDir,
    outsideDir,
    relativePath,
    repo,
    targetPath: join(outsideDir, "r.report.json"),
    worktree,
  };
}

describe("review 3 report destination safety", () => {
  it.effect("apply refuses shared report destinations with different bytes", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-shared-diff-home-"));
      const first = addWorktree(repo, "a", "feat/a");
      const second = addWorktree(repo, "b", "feat/b");
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(dirname(join(first, relativePath)), { recursive: true });
      mkdirSync(dirname(join(second, relativePath)), { recursive: true });
      writeFileSync(join(first, relativePath), "A-content\n", "utf8");
      writeFileSync(join(second, relativePath), "B-content\n", "utf8");
      const firstBefore = snapshotTree(first);
      const secondBefore = snapshotTree(second);
      const mainBefore = snapshotTree(repo, [".worktrees"]);
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(1);
      const collisionLines = result.stderr.filter(
        (line) =>
          line === "fail report-collision: docs/reports/r.report.json",
      );
      expect(collisionLines).toHaveLength(2);
      const remediation = `remediation: resolve the conflicting report in ${repo}/docs/reports before cleanup`;
      expect(
        result.stderr.filter((line) => line === remediation),
      ).toHaveLength(2);
      expect(
        result.stdout.some((line) => line.startsWith("action move-report")),
      ).toBe(false);
      expect(
        result.stdout.some((line) => line.startsWith("action remove-worktree")),
      ).toBe(false);
      expect(
        result.stdout.some((line) => line.startsWith("action delete-branch")),
      ).toBe(false);
      expect(existsSync(join(repo, relativePath))).toBe(false);
      expect(snapshotTree(first)).toEqual(firstBefore);
      expect(snapshotTree(second)).toEqual(secondBefore);
      expect(snapshotTree(repo, [".worktrees"])).toEqual(mainBefore);
      expect(git(repo, ["branch", "--list", "feat/a"]).trim()).toContain("feat/a");
      expect(git(repo, ["branch", "--list", "feat/b"]).trim()).toContain("feat/b");
    }),
  );

  it.effect("apply moves one shared report and cleans up identical bytes in another", () =>
    Effect.gen(function* () {
      const repo = initRepo();
      const homeDir = realpathSync(tempDir("chris-skills-lifecycle-shared-same-home-"));
      const first = addWorktree(repo, "a", "feat/a");
      const second = addWorktree(repo, "b", "feat/b");
      const relativePath = "docs/reports/r.report.json";
      mkdirSync(dirname(join(first, relativePath)), { recursive: true });
      mkdirSync(dirname(join(second, relativePath)), { recursive: true });
      writeFileSync(join(first, relativePath), "same\n", "utf8");
      writeFileSync(join(second, relativePath), "same\n", "utf8");
      const result = yield* runApply(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(
        result.stdout.filter(
          (line) => line === "action move-report docs/reports/r.report.json",
        ),
      ).toHaveLength(1);
      expect(
        result.stdout.filter(
          (line) =>
            line === "info report docs/reports/r.report.json already present",
        ),
      ).toHaveLength(1);
      expect(readFileSync(join(repo, relativePath), "utf8")).toBe("same\n");
      expect(existsSync(first)).toBe(false);
      expect(existsSync(second)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/a"]).trim()).toBe("");
      expect(git(repo, ["branch", "--list", "feat/b"]).trim()).toBe("");
    }),
  );

  for (const target of ["missing", "identical", "different"] as const) {
    for (const mode of ["apply", "remove"] as const) {
      it.effect(
        `refuses committed main docs/reports symlinks in ${mode} with ${target} outside target`,
        () =>
          Effect.gen(function* () {
            const fixture = setupCommittedSymlinkReportFixture(target);
            const outsideBefore = snapshotTree(fixture.outsideDir);
            const result =
              mode === "apply"
                ? yield* runApply(fixture.repo, fixture.homeDir)
                : yield* runRemove(
                    fixture.repo,
                    fixture.homeDir,
                    "feat/report",
                    fixture.head,
                  );
            const reportsPath = join(fixture.repo, "docs", "reports");
            expect(result.exitCode).toBe(1);
            expect(result.stderr).toContain(
              `fail report-directory: ${shellQuote(reportsPath)} symlink component`,
            );
            expect(result.stderr).toContain(
              `remediation: replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
            );
            expect(
              result.stderr.some((line) => line.includes("main-checkout")),
            ).toBe(false);
            expect(snapshotTree(fixture.outsideDir)).toEqual(outsideBefore);
            expect(
              readFileSync(
                join(fixture.worktree, fixture.relativePath),
                "utf8",
              ),
            ).toBe("worktree\n");
            expect(existsSync(fixture.worktree)).toBe(true);
            expect(
              git(fixture.repo, ["branch", "--list", "feat/report"]).trim(),
            ).toContain("feat/report");
            expect(
              result.stdout.some((line) =>
                line.startsWith("action remove-worktree"),
              ),
            ).toBe(false);
          }),
      );
    }
  }

  it.effect("apply aborts globally without relinking when main docs/reports is symlinked", () =>
    Effect.gen(function* () {
      const fixture = setupCommittedSymlinkReportFixture("missing", {
        withSkill: true,
      });
      const linkDir = join(fixture.homeDir, ".claude", "skills");
      mkdirSync(linkDir, { recursive: true });
      const linkPath = join(linkDir, "alpha");
      const linkTarget = join(fixture.worktree, "skills/meta/alpha");
      symlinkSync(linkTarget, linkPath, "dir");
      const outsideBefore = snapshotTree(fixture.outsideDir);
      const result = yield* runApply(fixture.repo, fixture.homeDir);
      const reportsPath = join(fixture.repo, "docs", "reports");
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        `fail report-directory: ${shellQuote(reportsPath)} symlink component`,
      );
      expect(result.stderr).toContain(
        `remediation: replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
      );
      expect(
        result.stderr.some((line) => line.includes("main-checkout")),
      ).toBe(false);
      expect(
        result.stdout.some((line) => line.startsWith("action relink")),
      ).toBe(false);
      expect(readlinkSync(linkPath)).toBe(linkTarget);
      expect(snapshotTree(fixture.outsideDir)).toEqual(outsideBefore);
      expect(
        readFileSync(join(fixture.worktree, fixture.relativePath), "utf8"),
      ).toBe("worktree\n");
      expect(existsSync(fixture.worktree)).toBe(true);
      expect(
        git(fixture.repo, ["branch", "--list", "feat/report"]).trim(),
      ).toContain("feat/report");
    }),
  );

  it.effect("apply and remove canonicalize symlinked main checkout paths before cleanup failure", () =>
    Effect.gen(function* () {
      const aliasRoot = tempDir("chris-skills-lifecycle-main-alias-");
      for (const mode of ["apply", "remove"] as const) {
        const fixture = setupCommittedSymlinkReportFixture("missing");
        const mainLink = join(aliasRoot, mode);
        symlinkSync(fixture.repo, mainLink, "dir");
        const outsideBefore = snapshotTree(fixture.outsideDir);
        const result =
          mode === "apply"
            ? yield* runApply(mainLink, fixture.homeDir)
            : yield* runRemove(
                mainLink,
                fixture.homeDir,
                "feat/report",
                fixture.head,
              );
        const reportsPath = join(fixture.repo, "docs", "reports");
        expect(result.exitCode).toBe(1);
        expect(result.stdout).toContain(`info repository ${fixture.repo}`);
        expect(result.stderr).toContain(
          `fail report-directory: ${shellQuote(reportsPath)} symlink component`,
        );
        expect(result.stderr).toContain(
          `remediation: replace ${shellQuote(reportsPath)} with a real directory inside the main checkout`,
        );
        expect(
          result.stderr.some((line) => line.includes("main-checkout")),
        ).toBe(false);
        expect(snapshotTree(fixture.outsideDir)).toEqual(outsideBefore);
        expect(
          readFileSync(join(fixture.worktree, fixture.relativePath), "utf8"),
        ).toBe("worktree\n");
        expect(existsSync(fixture.worktree)).toBe(true);
      }
    }),
  );
});
