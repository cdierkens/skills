import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, type PlatformError } from "effect";
import {
  execFileSync,
  spawnSync,
} from "node:child_process";
import {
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

import type { TargetName } from "./link";

import { runLinkCommand } from "./link-command";
import { nodeCommandRunner } from "./tracker/command-runner";
import {
  type CommandOptions,
  type CommandResult,
  type CommandRunner,
} from "./tracker/types";
import { auditWorktrees } from "./worktree";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

interface AuditRun {
  exitCode: number;
  stderr: string[];
  stdout: string[];
}

function addSkill(repo: string, id: string): void {
  commitFile(
    repo,
    `skills/meta/${id}/SKILL.md`,
    `---\nname: ${id}\ndescription: Demo skill for tests.\n---\n\n# Demo\n`,
  );
  syncOrigin(repo);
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

function commitInWorktree(worktreePath: string, name: string): void {
  writeFileSync(join(worktreePath, name), `${name}\n`, "utf8");
  git(worktreePath, ["add", name]);
  git(worktreePath, ["commit", "-qm", `add ${name}`]);
}

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function initRepo(options: {
  ignoreWorktrees?: boolean;
  remoteHead?: boolean;
} = {}): string {
  const repo = tempDir("chris-skills-worktree-repo-");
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
  if (options.remoteHead !== false) {
    syncOrigin(repo);
  }
  return repo;
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function makeRunner(
  handler: (
    args: readonly string[],
    options?: CommandOptions,
  ) => CommandResult | undefined,
): CommandRunner<ChildProcessSpawner> {
  return (command, args, options) => {
    const custom = handler(args, options);
    if (custom !== undefined) return Effect.succeed(custom);
    return nodeCommandRunner(command, args, options);
  };
}

function runAudit(
  cwd: string,
  homeDir: string,
  options: {
    run?: CommandRunner<ChildProcessSpawner>;
    targets?: readonly TargetName[];
  } = {},
): Effect.Effect<AuditRun, PlatformError.PlatformError> {
  return live(
    auditWorktrees({
      cwd,
      homeDir,
      run: options.run ?? nodeCommandRunner,
      targets: options.targets ?? ["claude", "agents"],
    }),
  ).pipe(
    Effect.map((result) => ({
      exitCode: result.exitCode,
      stderr: result.events
        .filter((event) => event.stream === "stderr")
        .map((event) => event.line),
      stdout: result.events
        .filter((event) => event.stream === "stdout")
        .map((event) => event.line),
    })),
  );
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

function syncOrigin(repo: string): void {
  git(repo, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  git(repo, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"]);
}

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

function worktreeListed(repo: string, path: string): boolean {
  return git(repo, ["worktree", "list", "--porcelain"]).includes(`worktree ${path}`);
}

describe("worktree audit", () => {
  it.effect("reports a clean repo with exact ordered output", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const result = yield* runAudit(repo, homeDir);
      expect(result).toEqual({
        exitCode: 0,
        stderr: [],
        stdout: [
          `info repository ${repo}`,
          "info default-branch main",
          "info main-checkout branch main",
          `info worktree-root ${repo}/.worktrees ignored`,
          "info main-checkout clean",
          `info link-target agents ${homeDir}/.agents/skills absent`,
          `info link-target claude ${homeDir}/.claude/skills absent`,
        ],
      });
    }),
  );

  it.effect("fails on wrong main branch and detached HEAD", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const repo = realpathSync(initRepo());
      git(repo, ["switch", "-qc", "feature/work"]);
      const wrong = yield* runAudit(repo, homeDir);
      expect(wrong.exitCode).toBe(1);
      expect(wrong.stderr).toEqual([]);
      expect(wrong.stdout).toContain(
        "fail main-checkout: branch feature/work, expected main",
      );
      expect(wrong.stdout).toContain(`remediation: git -C ${repo} switch main`);

      const detachedRepo = realpathSync(initRepo());
      git(detachedRepo, ["checkout", "-q", "--detach"]);
      const detached = yield* runAudit(detachedRepo, homeDir);
      expect(detached.exitCode).toBe(1);
      expect(detached.stdout).toContain("fail main-checkout: detached");
      expect(detached.stdout).toContain(
        `remediation: git -C ${detachedRepo} switch main`,
      );
    }),
  );

  it.effect("fails only default branch when origin HEAD is missing", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo({ remoteHead: false }));
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const result = yield* runAudit(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain("fail default-branch: unknown");
      expect(result.stdout).toContain(
        `remediation: git -C ${repo} remote set-head origin -a`,
      );
      expect(result.stdout).toContain("info main-checkout branch main");
      expect(
        result.stdout.some((line) => line.startsWith("fail main-checkout: branch")),
      ).toBe(false);
    }),
  );

  it.effect("classifies report artifacts separately from dirt and keeps order", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      mkdirSync(join(repo, "docs/reports"), { recursive: true });
      writeFileSync(
        join(repo, "docs/reports/alpha.report.json"),
        "{}\n",
        "utf8",
      );
      const reportOnly = yield* runAudit(repo, homeDir);
      expect(reportOnly.exitCode).toBe(0);
      expect(reportOnly.stdout).toContain(
        "info report-artifact docs/reports/alpha.report.json",
      );
      expect(reportOnly.stdout).toContain("info main-checkout clean");
      expect(
        reportOnly.stdout.indexOf(
          `info worktree-root ${repo}/.worktrees ignored`,
        ),
      ).toBeLessThan(
        reportOnly.stdout.indexOf(
          "info report-artifact docs/reports/alpha.report.json",
        ),
      );

      commitFile(
        repo,
        "docs/reports/tracked.report.json",
        "{}\n",
      );
      writeFileSync(
        join(repo, "docs/reports/tracked.report.json"),
        "{\"changed\":true}\n",
        "utf8",
      );
      const tracked = yield* runAudit(repo, homeDir);
      expect(tracked.exitCode).toBe(1);
      expect(tracked.stdout).toContain(
        "fail main-checkout: 1 tracked change(s), 0 unrelated untracked file(s)",
      );

      git(repo, ["checkout", "--", "docs/reports/tracked.report.json"]);
      writeFileSync(join(repo, "notes.txt"), "note\n", "utf8");
      mkdirSync(join(repo, "docs/reports/nested"), { recursive: true });
      writeFileSync(
        join(repo, "docs/reports/nested/beta.report.json"),
        "{}\n",
        "utf8",
      );
      const unrelated = yield* runAudit(repo, homeDir);
      expect(unrelated.exitCode).toBe(1);
      expect(unrelated.stdout).toContain(
        "fail main-checkout: 0 tracked change(s), 2 unrelated untracked file(s)",
      );
      expect(
        unrelated.stdout.some((line) =>
          line.includes("docs/reports/nested/beta.report.json"),
        ),
      ).toBe(false);
    }),
  );

  it.effect("resolves root default, override, backticks, duplicates, and symlink roots", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const noIgnore = realpathSync(initRepo({ ignoreWorktrees: false }));
      const missingIgnore = yield* runAudit(noIgnore, homeDir);
      expect(missingIgnore.stdout).toContain(
        "fail worktree-root: .worktrees/ is not ignored",
      );
      expect(missingIgnore.stdout).toContain(
        `remediation: append '/.worktrees/' to ${noIgnore}/.gitignore`,
      );

      const custom = realpathSync(initRepo({ ignoreWorktrees: false }));
      commitFile(custom, "AGENTS.md", "Worktree root: custom/wts\n");
      commitFile(custom, ".gitignore", "/custom/wts/\n");
      const customResult = yield* runAudit(custom, homeDir);
      expect(customResult.exitCode).toBe(0);
      expect(customResult.stdout).toContain(
        `info worktree-root ${custom}/custom/wts ignored`,
      );

      const ticked = realpathSync(initRepo({ ignoreWorktrees: false }));
      commitFile(ticked, "AGENTS.md", "Worktree root: `custom/wts`\n");
      commitFile(ticked, ".gitignore", "/custom/wts/\n");
      const tickedResult = yield* runAudit(ticked, homeDir);
      expect(tickedResult.exitCode).toBe(0);
      expect(tickedResult.stdout).toContain(
        `info worktree-root ${ticked}/custom/wts ignored`,
      );

      const cases: readonly [string, string][] = [
        ["Worktree root: one\nWorktree root: two\n", "duplicate Worktree root line"],
        ["Worktree root:\n", "empty Worktree root value"],
        ["Worktree root: /absolute/wts\n", "absolute Worktree root path"],
        ["Worktree root: ../escape\n", "Worktree root escapes repository"],
      ];
      for (const [content, reason] of cases) {
        const repo = realpathSync(initRepo());
        commitFile(repo, "AGENTS.md", content);
        const result = yield* runAudit(repo, homeDir);
        expect(result.exitCode).toBe(1);
        expect(result.stdout).toContain(`fail worktree-root: ${reason}`);
        expect(result.stdout).toContain(
          `remediation: set one 'Worktree root: <repo-relative-path>' line in ${repo}/AGENTS.md`,
        );
      }

      const fileRoot = realpathSync(initRepo({ ignoreWorktrees: false }));
      writeFileSync(join(fileRoot, ".worktrees"), "not a directory\n", "utf8");
      const fileResult = yield* runAudit(fileRoot, homeDir);
      expect(fileResult.exitCode).toBe(1);
      expect(fileResult.stdout).toContain(
        `fail worktree-root: ${fileRoot}/.worktrees is not a directory`,
      );

      const symlinkRoot = realpathSync(initRepo());
      mkdirSync(join(symlinkRoot, "custom-root"));
      symlinkSync("custom-root", join(symlinkRoot, ".worktrees"), "dir");
      const symlinkResult = yield* runAudit(symlinkRoot, homeDir);
      expect(symlinkResult.exitCode).toBe(1);
      expect(symlinkResult.stdout).toContain(
        `fail worktree-root: ${symlinkRoot}/.worktrees is not a directory`,
      );
    }),
  );

  it.effect("reports linked worktree states deterministically", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const featA = addWorktree(repo, "feat-a", "feat/a");
      commitInWorktree(featA, "a.txt");
      const featB = addWorktree(repo, "feat-b", "feat/b");
      commitInWorktree(featB, "b.txt");
      writeFileSync(join(featB, "dirty.txt"), "dirty\n", "utf8");
      const reportOnly = addWorktree(repo, "report", "feat/report");
      commitInWorktree(reportOnly, "report.txt");
      mkdirSync(join(reportOnly, "docs/reports"), { recursive: true });
      writeFileSync(
        join(reportOnly, "docs/reports/x.report.json"),
        "{}\n",
        "utf8",
      );
      const merged = addWorktree(repo, "merged", "feat/merged");
      const locked = addWorktree(repo, "locked", "feat/locked");
      commitInWorktree(locked, "locked.txt");
      git(repo, ["worktree", "lock", "--reason", "busy", locked]);
      const detached = addWorktree(repo, "detached", "", { detach: true });

      const result = yield* runAudit(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain(`info worktree ${featA} branch feat/a clean`);
      expect(result.stdout).toContain(`info worktree ${featB} branch feat/b dirty`);
      expect(result.stdout).toContain(`info worktree ${reportOnly} branch feat/report clean`);
      expect(result.stdout).toContain(
        `info worktree ${merged} branch feat/merged clean merged`,
      );
      expect(result.stdout).toContain(
        `info worktree ${locked} branch feat/locked clean locked`,
      );
      expect(result.stdout).toContain(`info worktree-lock ${locked} busy`);
      expect(result.stdout).toContain(
        `info worktree ${detached} branch detached clean merged`,
      );
      const worktreeLines = result.stdout.filter((line) =>
        line.startsWith("info worktree "),
      );
      expect(worktreeLines).toEqual([...worktreeLines].sort());
    }),
  );

  it.effect("reports missing, locked-missing, and prunable worktrees", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const one = addWorktree(repo, "one", "feat/one");
      rmSync(one, { force: true, recursive: true });
      const missing = yield* runAudit(repo, homeDir);
      expect(missing.exitCode).toBe(1);
      expect(missing.stdout).toContain(`fail worktree ${one}: missing`);
      expect(missing.stdout).toContain(
        `remediation: git -C ${repo} worktree prune`,
      );
      git(repo, ["worktree", "prune"]);
      expect(worktreeListed(repo, one)).toBe(false);

      const two = addWorktree(repo, "two", "feat/two");
      git(repo, ["worktree", "lock", "--reason", "keep", two]);
      rmSync(two, { force: true, recursive: true });
      const lockedMissing = yield* runAudit(repo, homeDir);
      expect(lockedMissing.exitCode).toBe(1);
      expect(lockedMissing.stdout).toContain(`fail worktree ${two}: missing (locked)`);
      expect(lockedMissing.stdout).toContain(
        `remediation: git -C ${repo} worktree unlock ${two} && git -C ${repo} worktree prune`,
      );
      git(repo, ["worktree", "unlock", two]);
      git(repo, ["worktree", "prune"]);
      expect(worktreeListed(repo, two)).toBe(false);

      const prunableRepo = realpathSync(initRepo());
      const prunablePath = join(prunableRepo, ".worktrees/prunable");
      const lockedPrunablePath = join(prunableRepo, ".worktrees/locked-prunable");
      mkdirSync(prunablePath, { recursive: true });
      mkdirSync(lockedPrunablePath, { recursive: true });
      const sha = git(prunableRepo, ["rev-parse", "HEAD"]).trim();
      const runner = makeRunner((args) => {
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: [
              `worktree ${prunableRepo}`,
              `HEAD ${sha}`,
              "branch refs/heads/main",
              "",
              `worktree ${prunablePath}`,
              `HEAD ${sha}`,
              "branch refs/heads/pru",
              "prunable gitdir file points to non-existent location",
              "",
              `worktree ${lockedPrunablePath}`,
              `HEAD ${sha}`,
              "branch refs/heads/pru2",
              "locked busy",
              "prunable gitdir file points to non-existent location",
              "",
            ].join("\n"),
          };
        }
        return undefined;
      });
      const prunable = yield* runAudit(prunableRepo, homeDir, { run: runner });
      expect(prunable.exitCode).toBe(1);
      expect(prunable.stdout).toContain(`fail worktree ${prunablePath}: prunable`);
      expect(prunable.stdout).toContain(
        `remediation: git -C ${prunableRepo} worktree prune`,
      );
      expect(prunable.stdout).toContain(
        `fail worktree ${lockedPrunablePath}: prunable (locked)`,
      );
      expect(prunable.stdout).toContain(
        `remediation: git -C ${prunableRepo} worktree unlock ${lockedPrunablePath} && git -C ${prunableRepo} worktree prune`,
      );
    }),
  );

  it.effect("audits main checkout from subdirectory, linked worktree, and symlink path", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const feat = addWorktree(repo, "feat", "feat/work");
      mkdirSync(join(repo, "sub"), { recursive: true });

      const fromSub = yield* runAudit(join(repo, "sub"), homeDir);
      expect(fromSub.exitCode).toBe(0);
      expect(fromSub.stdout).toContain(`info repository ${repo}`);
      expect(fromSub.stdout).toContain("info main-checkout branch main");
      expect(fromSub.stdout).toContain(`info worktree ${feat} branch feat/work clean merged`);

      const fromWorktree = yield* runAudit(feat, homeDir);
      expect(fromWorktree.exitCode).toBe(0);
      expect(fromWorktree.stdout).toContain(`info repository ${repo}`);
      expect(fromWorktree.stdout).toContain("info main-checkout branch main");

      const parent = tempDir("chris-skills-worktree-link-");
      const linkedPath = join(parent, "repo-link");
      symlinkSync(repo, linkedPath, "dir");
      const fromLink = yield* runAudit(linkedPath, homeDir);
      expect(fromLink.exitCode).toBe(0);
      expect(fromLink.stdout).toContain(`info repository ${repo}`);
      expect(fromLink.stdout).toContain(
        `info worktree-root ${repo}/.worktrees ignored`,
      );
    }),
  );

  it.effect("checks shipped-ID symlinks into worktrees and ignores other links", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const feat = addWorktree(repo, "feat", "feat/work");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const alphaLink = join(claudeDir, "alpha");
      const targetPath = join(repo, ".worktrees/feat/skills/meta/alpha");
      symlinkSync(targetPath, alphaLink, "dir");
      symlinkSync(targetPath, join(claudeDir, "extra"), "dir");

      const failing = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(failing.exitCode).toBe(1);
      expect(failing.stderr).toEqual([]);
      expect(failing.stdout).toContain(
        `info link-target claude ${claudeDir} 1 worktree link(s)`,
      );
      expect(failing.stdout).toContain(
        `fail link claude ${alphaLink}: points into worktree ${feat} (target ${targetPath})`,
      );
      expect(failing.stdout).toContain(
        `remediation: cd ${repo} && pnpm dev link --force --target claude`,
      );

      rmSync(alphaLink);
      mkdirSync(alphaLink);
      const nonSymlink = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(nonSymlink.exitCode).toBe(0);
      expect(nonSymlink.stdout).toContain(
        `info link-target claude ${claudeDir} ok`,
      );

      rmSync(alphaLink, { force: true, recursive: true });
      symlinkSync(join(repo, "skills/meta/alpha"), alphaLink, "dir");
      const mainLink = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(mainLink.exitCode).toBe(0);
      expect(mainLink.stdout).toContain(`info link-target claude ${claudeDir} ok`);

      rmSync(alphaLink);
      const outside = tempDir("chris-skills-worktree-outside-");
      symlinkSync(outside, alphaLink, "dir");
      const outsideLink = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(outsideLink.exitCode).toBe(0);
      expect(outsideLink.stdout).toContain(`info link-target claude ${claudeDir} ok`);

      rmSync(alphaLink);
      const goneTarget = join(repo, ".worktrees/gone/skills/meta/alpha");
      symlinkSync(goneTarget, alphaLink, "dir");
      const dangling = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(dangling.exitCode).toBe(1);
      expect(dangling.stdout).toContain(
        `fail link claude ${alphaLink}: points into worktree ${repo}/.worktrees/gone (target ${goneTarget})`,
      );

      const opencodeDir = join(homeDir, ".config/opencode/skills");
      mkdirSync(opencodeDir, { recursive: true });
      const opencodeLink = join(opencodeDir, "alpha");
      symlinkSync(targetPath, opencodeLink, "dir");
      const nonDefault = yield* runAudit(repo, homeDir, {
        targets: ["opencode"],
      });
      expect(nonDefault.exitCode).toBe(1);
      expect(nonDefault.stdout).toContain(
        `remediation: cd ${repo} && pnpm dev link --force --target opencode`,
      );
      expect(nonDefault.stdout).toContain(
        `info link-target opencode ${opencodeDir} 1 worktree link(s)`,
      );

      const agentsDir = join(homeDir, ".agents/skills");
      mkdirSync(join(homeDir, ".agents"), { recursive: true });
      writeFileSync(agentsDir, "not a directory\n", "utf8");
      const unreadable = yield* runAudit(repo, homeDir, { targets: ["agents"] });
      expect(unreadable.exitCode).toBe(1);
      expect(unreadable.stderr).toContain(
        `fail link-target agents ${agentsDir}: unreadable`,
      );
      expect(unreadable.stderr).toContain(
        `remediation: check permissions on ${agentsDir}`,
      );
    }),
  );

  it.effect("runs printed --force --target remediation and clears failures", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const feat = addWorktree(repo, "feat", "feat/work");
      const targetDirs: Record<"claude" | "opencode", string> = {
        claude: join(homeDir, ".claude/skills"),
        opencode: join(homeDir, ".config/opencode/skills"),
      };
      const skillSource = join(repo, "skills/meta/alpha");
      const worktreeTarget = join(feat, "skills/meta/alpha");
      for (const dir of Object.values(targetDirs)) {
        mkdirSync(dir, { recursive: true });
        symlinkSync(worktreeTarget, join(dir, "alpha"), "dir");
      }
      const extraTarget = tempDir("chris-skills-worktree-extra-");
      symlinkSync(extraTarget, join(targetDirs.claude, "extra"), "dir");

      const before = yield* runAudit(repo, homeDir, {
        targets: ["claude", "opencode"],
      });
      expect(before.exitCode).toBe(1);
      expect(
        before.stdout.filter((line) => line.startsWith("fail link ")),
      ).toHaveLength(2);

      for (const target of ["claude", "opencode"] as const) {
        const linked = yield* live(
          runLinkCommand({
            args: ["--force", "--target", target],
            homeDir,
            projectRoot: repo,
            repoRoot: repo,
          }),
        );
        expect(linked.exitCode).toBe(0);
        expect(readlinkSync(join(targetDirs[target], "alpha"))).toBe(skillSource);
      }
      expect(readlinkSync(join(targetDirs.claude, "extra"))).toBe(extraTarget);
      const after = yield* runAudit(repo, homeDir, {
        targets: ["claude", "opencode"],
      });
      expect(after.exitCode).toBe(0);
      expect(after.stdout).toContain(
        `info link-target claude ${targetDirs.claude} ok`,
      );
      expect(after.stdout).toContain(
        `info link-target opencode ${targetDirs.opencode} ok`,
      );
    }),
  );

  it.effect("rejects non-git directories and leaves repository and home unchanged", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const plain = tempDir("chris-skills-worktree-plain-");
      const nonGit = yield* runAudit(plain, homeDir);
      expect(nonGit.exitCode).toBe(1);
      expect(nonGit.stdout).toEqual([]);
      expect(nonGit.stderr).toEqual([
        "fail repository: not inside a git worktree",
        "remediation: run pnpm dev worktree --check from a git checkout",
      ]);

      const repo = realpathSync(initRepo());
      const feat = addWorktree(repo, "feat", "feat/work");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync(join(repo, "README.md"), join(claudeDir, "note"), "file");
      const before = snapshotTree(repo);
      const beforeHome = snapshotTree(homeDir);
      const beforeList = git(repo, ["worktree", "list", "--porcelain"]);

      const result = yield* runAudit(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(snapshotTree(repo)).toEqual(before);
      expect(snapshotTree(homeDir)).toEqual(beforeHome);
      expect(git(repo, ["worktree", "list", "--porcelain"])).toBe(beforeList);

      const seen: string[][] = [];
      const recording = makeRunner((args) => {
        seen.push([...args]);
        return undefined;
      });
      yield* runAudit(repo, homeDir, { run: recording });
      const statusCalls = seen.filter((args) => args.includes("status"));
      expect(statusCalls.length).toBeGreaterThanOrEqual(2);
      expect(
        statusCalls.every((args) => args.includes("--no-optional-locks")),
      ).toBe(true);
      expect(worktreeListed(repo, feat)).toBe(true);
    }),
  );

  it.effect("renders generic git failures, worktree status failures, and root read errors", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const repo = realpathSync(initRepo());

      const branchRunner = makeRunner((args) => {
        if (args[2] === "branch" && args[3] === "--show-current") {
          return { exitCode: 2, stderr: "boom\nmore\n", stdout: "" };
        }
        return undefined;
      });
      const branchFailure = yield* runAudit(repo, homeDir, {
        run: branchRunner,
      });
      expect(branchFailure.exitCode).toBe(1);
      expect(branchFailure.stderr).toContain(
        "fail git branch --show-current: boom",
      );
      expect(branchFailure.stderr).toContain(
        "remediation: verify git is installed and the checkout is readable",
      );

      const ignoreRunner = makeRunner((args) => {
        if (args[2] === "check-ignore") {
          return { exitCode: 2, stderr: "ignore failed\n", stdout: "" };
        }
        return undefined;
      });
      const ignoreFailure = yield* runAudit(repo, homeDir, {
        run: ignoreRunner,
      });
      expect(ignoreFailure.exitCode).toBe(1);
      expect(ignoreFailure.stderr).toContain(
        "fail git check-ignore -q -- .worktrees/: ignore failed",
      );
      expect(
        ignoreFailure.stdout.some((line) => line.startsWith("info worktree-root")),
      ).toBe(false);

      const wtRepo = realpathSync(initRepo());
      const wt = addWorktree(wtRepo, "feat", "feat/work");
      const head = git(wtRepo, ["rev-parse", "HEAD"]).trim();
      const mergeRunner = makeRunner((args) => {
        if (args.includes("merge-base")) {
          return { exitCode: 128, stderr: "merge failed\n", stdout: "" };
        }
        return undefined;
      });
      const mergeFailure = yield* runAudit(wtRepo, homeDir, {
        run: mergeRunner,
      });
      expect(mergeFailure.exitCode).toBe(1);
      expect(mergeFailure.stderr).toContain(
        `fail git merge-base --is-ancestor ${head} refs/heads/main: merge failed`,
      );

      const statusRunner = makeRunner((args) => {
        if (
          args[1] === wt &&
          args.includes("--no-optional-locks") &&
          args.includes("status")
        ) {
          return { exitCode: 128, stderr: "status failed\n", stdout: "" };
        }
        return undefined;
      });
      const statusFailure = yield* runAudit(wtRepo, homeDir, {
        run: statusRunner,
      });
      expect(statusFailure.exitCode).toBe(1);
      expect(statusFailure.stderr).toContain(`fail worktree ${wt}: unreadable`);
      expect(statusFailure.stderr).toContain(
        `remediation: check permissions on ${wt}`,
      );

      const rootRepo = realpathSync(initRepo());
      mkdirSync(join(rootRepo, "AGENTS.md"));
      const rootFailure = yield* runAudit(rootRepo, homeDir);
      expect(rootFailure.exitCode).toBe(1);
      expect(rootFailure.stderr).toContain(
        `fail worktree-root: ${rootRepo}/AGENTS.md unreadable`,
      );
      expect(rootFailure.stderr).toContain(
        `remediation: check permissions on ${rootRepo}/AGENTS.md`,
      );

      const nonZero = spawnSync("git", ["--version"], { encoding: "utf8" });
      expect(nonZero.status).toBe(0);
    }),
  );
});
