import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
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
  createWorktree,
  removeWorktree,
} from "./worktree";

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
  const repo = tempDir("chris-skills-lifecycle-repo-");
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

function snapshotTree(root: string): string[] {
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
        lines.push(`file ${relative} ${readFileSync(full).toString("base64")}`);
      }
    }
  };
  if (existsSync(root)) walk(root);
  return lines;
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
      expect(invalid.stderr).toContain("fail branch: -bad is invalid");
      const escape = yield* runCreate(repo, homeDir, "../escaped");
      expect(escape.stderr[0]).toContain("fail branch: ../escaped");
      expect(escape.exitCode).toBe(1);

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
      writeFileSync(join(unwritable, ".gitignore"), "keep/\n", "utf8");
      chmodSync(join(unwritable, ".gitignore"), 0o444);
      const unwritableResult = yield* runApply(unwritable, homeDir);
      chmodSync(join(unwritable, ".gitignore"), 0o644);
      expect(unwritableResult.exitCode).toBe(1);
      expect(unwritableResult.stderr).toContain(
        `fail worktree-root: ${unwritable}/.gitignore unwritable`,
      );
      expect(readFileSync(join(unwritable, ".gitignore"), "utf8")).toBe(
        "keep/\n",
      );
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

  it.effect("stops on relink replacement failure and preserves external links", () =>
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
      const failing = makeRunner((command, args) => {
        if (command === "git" && args.includes("branch") && args.includes("-D")) {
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
      expect(existsSync(worktree)).toBe(false);
      expect(git(repo, ["branch", "--list", "feat/release"]).trim()).toBe(
        "feat/release",
      );
      expect(readlinkSync(linkPath)).toBe(join(repo, "skills/meta/alpha"));
      expect(readlinkSync(externalLink)).toBe(externalDir);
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
