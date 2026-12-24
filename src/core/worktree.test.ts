import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  execFileSync,
  spawnSync,
} from "node:child_process";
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
    onCanonicalize?: (targetPath: string) => void;
    run?: CommandRunner<ChildProcessSpawner>;
    targets?: readonly TargetName[];
  } = {},
): Effect.Effect<AuditRun> {
  return live(
    auditWorktrees({
      cwd,
      homeDir,
      ...(options.onCanonicalize === undefined
        ? {}
        : { onCanonicalize: options.onCanonicalize }),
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
      expect(wrong.stdout).toContain(`remediation: git -C ${repo} switch -- main`);

      const detachedRepo = realpathSync(initRepo());
      git(detachedRepo, ["checkout", "-q", "--detach"]);
      const detached = yield* runAudit(detachedRepo, homeDir);
      expect(detached.exitCode).toBe(1);
      expect(detached.stdout).toContain("fail main-checkout: detached");
      expect(detached.stdout).toContain(
        `remediation: git -C ${detachedRepo} switch -- main`,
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
      mkdirSync(join(prunableRepo, ".worktrees"), { recursive: true });
      writeFileSync(prunablePath, "file\n", "utf8");
      writeFileSync(lockedPrunablePath, "file\n", "utf8");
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

function initRepoAt(
  rawPath: string,
  options: { ignoreWorktrees?: boolean; remoteHead?: boolean } = {},
): string {
  mkdirSync(rawPath, { recursive: true });
  git(rawPath, ["init", "-q", "-b", "main"]);
  git(rawPath, ["config", "user.email", "test@example.com"]);
  git(rawPath, ["config", "user.name", "Test User"]);
  git(rawPath, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(rawPath, "README.md"), "init\n", "utf8");
  git(rawPath, ["add", "README.md"]);
  git(rawPath, ["commit", "-qm", "init"]);
  if (options.ignoreWorktrees !== false) {
    commitFile(rawPath, ".gitignore", "/.worktrees/\n");
  }
  if (options.remoteHead !== false) syncOrigin(rawPath);
  return realpathSync(rawPath);
}

describe("worktree audit review fixes", () => {
  it.effect("audits symlinked target directories and reports dangling targets absent", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const realDir = join(homeDir, ".claude/real-skills");
      mkdirSync(realDir, { recursive: true });
      mkdirSync(join(homeDir, ".claude"), { recursive: true });
      symlinkSync(realDir, join(homeDir, ".claude/skills"), "dir");
      mkdirSync(join(homeDir, ".agents"), { recursive: true });
      symlinkSync(
        join(homeDir, ".agents/missing"),
        join(homeDir, ".agents/skills"),
        "dir",
      );

      const result = yield* runAudit(repo, homeDir, {
        targets: ["claude", "agents"],
      });
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain(`info link-target claude ${realDir} ok`);
      expect(result.stdout).toContain(
        `info link-target agents ${homeDir}/.agents/skills absent`,
      );
    }),
  );

  it.effect("rejects intermediate symlink root escapes for existing and missing roots", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const outside = realpathSync(tempDir("chris-skills-worktree-outside-"));
      mkdirSync(join(outside, "wts"));
      const repo = realpathSync(initRepo());
      symlinkSync(outside, join(repo, "linked"), "dir");
      commitFile(repo, ".gitignore", "/.worktrees/\nlinked\n");
      commitFile(repo, "AGENTS.md", "Worktree root: linked/wts\n");
      const existing = yield* runAudit(repo, homeDir);
      expect(existing.exitCode).toBe(1);
      expect(existing.stdout).toContain(
        "fail worktree-root: Worktree root escapes repository",
      );
      expect(
        existing.stdout.some((line) => line.includes("check-ignore")),
      ).toBe(false);

      const missingOutside = realpathSync(
        tempDir("chris-skills-worktree-outside-"),
      );
      const missingRepo = realpathSync(initRepo());
      symlinkSync(missingOutside, join(missingRepo, "linked"), "dir");
      commitFile(missingRepo, ".gitignore", "/.worktrees/\nlinked\n");
      commitFile(missingRepo, "AGENTS.md", "Worktree root: linked/missing\n");
      const missing = yield* runAudit(missingRepo, homeDir);
      expect(missing.exitCode).toBe(1);
      expect(missing.stdout).toContain(
        "fail worktree-root: Worktree root escapes repository",
      );
      expect(
        missing.stdout.some((line) => line.includes("check-ignore")),
      ).toBe(false);
    }),
  );

  it.effect("treats dot-dot-prefixed worktree and root names as contained", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const repo = realpathSync(initRepo());
      const dotWorktree = addWorktree(repo, "..feat", "feat/dotdot");
      const worktreeResult = yield* runAudit(repo, homeDir);
      expect(worktreeResult.exitCode).toBe(0);
      expect(worktreeResult.stdout).toContain(
        `info worktree ${dotWorktree} branch feat/dotdot clean merged`,
      );

      const overrideRepo = realpathSync(initRepo());
      commitFile(overrideRepo, "AGENTS.md", "Worktree root: ..wts\n");
      commitFile(overrideRepo, ".gitignore", "/..wts/\n");
      const overrideResult = yield* runAudit(overrideRepo, homeDir);
      expect(overrideResult.exitCode).toBe(0);
      expect(overrideResult.stdout).toContain(
        `info worktree-root ${overrideRepo}/..wts ignored`,
      );
    }),
  );

  it.effect("reports unreadable shipped skills as an event without a stack trace", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const skillsDir = join(repo, "skills");
      mkdirSync(skillsDir);
      chmodSync(skillsDir, 0o000);
      const result = yield* runAudit(repo, homeDir);
      chmodSync(skillsDir, 0o755);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(`info repository ${repo}`);
      expect(result.stdout).toContain("info main-checkout clean");
      expect(result.stderr).toContain(
        `fail link-target shipped-skills ${skillsDir}: unreadable`,
      );
      expect(result.stderr).toContain(
        `remediation: check permissions on ${skillsDir}`,
      );
      expect(result.stderr.join("\n")).not.toContain("PlatformError");
    }),
  );

  it.effect("classifies quoted report artifacts and staged renames with status -z", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      mkdirSync(join(repo, "docs/reports"), { recursive: true });
      writeFileSync(
        join(repo, "docs/reports/my report.report.json"),
        "{}\n",
        "utf8",
      );
      writeFileSync(
        join(repo, "docs/reports/ü.report.json"),
        "{}\n",
        "utf8",
      );
      const clean = yield* runAudit(repo, homeDir);
      expect(clean.exitCode).toBe(0);
      expect(clean.stdout).toContain(
        "info report-artifact docs/reports/my report.report.json",
      );
      expect(clean.stdout).toContain("info report-artifact docs/reports/ü.report.json");
      expect(clean.stdout).toContain("info main-checkout clean");

      const worktree = addWorktree(repo, "reports", "feat/reports");
      mkdirSync(join(worktree, "docs/reports"), { recursive: true });
      writeFileSync(
        join(worktree, "docs/reports/only report.report.json"),
        "{}\n",
        "utf8",
      );
      const worktreeReport = yield* runAudit(repo, homeDir);
      expect(worktreeReport.exitCode).toBe(0);
      expect(worktreeReport.stdout).toContain(
        `info worktree ${worktree} branch feat/reports clean merged`,
      );

      const renameRepo = realpathSync(initRepo());
      commitFile(renameRepo, "old.txt", "old\n");
      git(renameRepo, ["mv", "old.txt", "new.txt"]);
      mkdirSync(join(renameRepo, "docs/reports"), { recursive: true });
      writeFileSync(
        join(renameRepo, "docs/reports/my report.report.json"),
        "{}\n",
        "utf8",
      );
      const renameResult = yield* runAudit(renameRepo, homeDir);
      expect(renameResult.exitCode).toBe(1);
      expect(renameResult.stdout).toContain(
        "info report-artifact docs/reports/my report.report.json",
      );
      expect(renameResult.stdout).toContain(
        "fail main-checkout: 1 tracked change(s), 0 unrelated untracked file(s)",
      );
    }),
  );

  it.effect("flags a shipped link targeting the canonical root itself", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      addWorktree(repo, "feat", "feat/work");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      const linkPath = join(claudeDir, "alpha");
      const root = join(repo, ".worktrees");
      symlinkSync(root, linkPath, "dir");
      const result = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(
        `fail link claude ${linkPath}: points into worktree ${root} (target ${root})`,
      );
      expect(result.stdout).toContain(
        `remediation: cd ${repo} && pnpm dev link --force --target claude`,
      );
    }),
  );

  it.effect("shell-quotes dynamic remediation values and preserves safe output", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));

      const metacharRepo = realpathSync(initRepo());
      git(metacharRepo, ["branch", "foo;bar"]);
      git(metacharRepo, ["update-ref", "refs/remotes/origin/foo;bar", "HEAD"]);
      git(metacharRepo, [
        "symbolic-ref",
        "refs/remotes/origin/HEAD",
        "refs/remotes/origin/foo;bar",
      ]);
      const metachar = yield* runAudit(metacharRepo, homeDir);
      const switchLine = metachar.stdout.find((line) =>
        line.startsWith("remediation: git -C"),
      );
      expect(switchLine).toBe(
        `remediation: git -C ${metacharRepo} switch -- 'foo;bar'`,
      );
      const switchCommand = switchLine?.slice("remediation: ".length) ?? "";
      const switched = spawnSync("/bin/sh", ["-c", switchCommand], {
        cwd: metacharRepo,
        encoding: "utf8",
      });
      expect(switched.status).toBe(0);
      expect(git(metacharRepo, ["branch", "--show-current"]).trim()).toBe(
        "foo;bar",
      );

      const spaceParent = tempDir("chris-skills-worktree-space-");
      const spaceRepo = initRepoAt(join(spaceParent, "repo with space"), {
        remoteHead: false,
      });
      commitFile(
        spaceRepo,
        "skills/meta/alpha/SKILL.md",
        "---\nname: alpha\ndescription: Demo skill for tests.\n---\n\n# Demo\n",
      );
      const spaceHome = realpathSync(tempDir("chris-skills-worktree-home-"));
      const feat = addWorktree(spaceRepo, "feat", "feat/work");
      mkdirSync(join(spaceHome, ".claude/skills"), { recursive: true });
      const linkPath = join(spaceHome, ".claude/skills/alpha");
      symlinkSync(join(feat, "skills/meta/alpha"), linkPath, "dir");

      const missingHead = yield* runAudit(spaceRepo, spaceHome, {
        targets: ["claude"],
      });
      expect(missingHead.stdout).toContain(
        `remediation: git -C '${spaceRepo}' remote set-head origin -a`,
      );
      expect(missingHead.stdout).toContain(
        `remediation: cd '${spaceRepo}' && pnpm dev link --force --target claude`,
      );

      syncOrigin(spaceRepo);
      git(spaceRepo, ["switch", "-qc", "feature/work"]);
      const wrongBranch = yield* runAudit(spaceRepo, spaceHome, {
        targets: ["claude"],
      });
      expect(wrongBranch.stdout).toContain(
        `remediation: git -C '${spaceRepo}' switch -- main`,
      );

      git(spaceRepo, ["switch", "-q", "main"]);
      writeFileSync(join(spaceRepo, "dirty.txt"), "dirty\n", "utf8");
      const dirty = yield* runAudit(spaceRepo, spaceHome, {
        targets: ["claude"],
      });
      expect(dirty.stdout).toContain(
        `remediation: review with git -C '${spaceRepo}' status --short; move or commit changes before rerunning`,
      );
      rmSync(join(spaceRepo, "dirty.txt"));

      rmSync(feat, { force: true, recursive: true });
      const missing = yield* runAudit(spaceRepo, spaceHome, {
        targets: ["claude"],
      });
      expect(missing.stdout).toContain(
        `remediation: git -C '${spaceRepo}' worktree prune`,
      );
      git(spaceRepo, ["worktree", "prune"]);

      const second = addWorktree(spaceRepo, "two", "feat/two");
      git(spaceRepo, ["worktree", "lock", "--reason", "keep", second]);
      rmSync(second, { force: true, recursive: true });
      const lockedMissing = yield* runAudit(spaceRepo, spaceHome, {
        targets: ["claude"],
      });
      expect(lockedMissing.stdout).toContain(
        `remediation: git -C '${spaceRepo}' worktree unlock '${second}' && git -C '${spaceRepo}' worktree prune`,
      );

      const specialParent = tempDir("chris-skills-worktree-space-");
      const specialRepo = initRepoAt(join(specialParent, "repo special"), {
        remoteHead: false,
      });
      commitFile(specialRepo, "AGENTS.md", "Worktree root: custom root/wts\n");
      const special = yield* runAudit(specialRepo, spaceHome);
      expect(special.stdout).toContain(
        `remediation: append '/custom root/wts/' to '${specialRepo}/.gitignore'`,
      );
    }),
  );

  it.effect("reports outside-root and regular-file worktrees", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const repo = realpathSync(initRepo());
      const outsideParent = tempDir("chris-skills-worktree-outside-");
      const outsideRaw = join(outsideParent, "outside-wt");
      git(repo, ["worktree", "add", "-q", "-b", "feat/outside", outsideRaw]);
      const outside = realpathSync(outsideRaw);
      const outsideResult = yield* runAudit(repo, homeDir);
      expect(outsideResult.exitCode).toBe(1);
      expect(outsideResult.stdout).toContain(
        `fail worktree ${outside}: outside ${repo}/.worktrees`,
      );
      expect(outsideResult.stdout).toContain(
        `remediation: inspect with git -C ${repo} worktree list; move the worktree under ${repo}/.worktrees after preserving its work`,
      );

      const fileRepo = realpathSync(initRepo());
      const filePath = join(fileRepo, ".worktrees/not-a-dir");
      mkdirSync(join(fileRepo, ".worktrees"), { recursive: true });
      writeFileSync(filePath, "file\n", "utf8");
      const sha = git(fileRepo, ["rev-parse", "HEAD"]).trim();
      const runner = makeRunner((args) => {
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: [
              `worktree ${fileRepo}`,
              `HEAD ${sha}`,
              "branch refs/heads/main",
              "",
              `worktree ${filePath}`,
              `HEAD ${sha}`,
              "branch refs/heads/feat/file",
              "",
            ].join("\n"),
          };
        }
        return undefined;
      });
      const fileResult = yield* runAudit(fileRepo, homeDir, { run: runner });
      expect(fileResult.exitCode).toBe(1);
      expect(fileResult.stderr).toContain(`fail worktree ${filePath}: unreadable`);
      expect(fileResult.stderr).toContain(
        `remediation: check permissions on ${filePath}`,
      );
      expect(fileResult.stdout).toContain("info main-checkout clean");
      expect(fileResult.stdout).toContain(
        `info link-target agents ${homeDir}/.agents/skills absent`,
      );
      expect(fileResult.stdout).toContain(
        `info link-target claude ${homeDir}/.claude/skills absent`,
      );
    }),
  );

  it.effect("keeps failing audits read-only", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      addSkill(repo, "alpha");
      const feat = addWorktree(repo, "feat", "feat/work");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync(
        join(feat, "skills/meta/alpha"),
        join(claudeDir, "alpha"),
        "dir",
      );
      git(repo, ["switch", "-qc", "feature/work"]);
      writeFileSync(join(repo, "dirty.txt"), "dirty\n", "utf8");
      const before = snapshotTree(repo);
      const beforeHome = snapshotTree(homeDir);
      const beforeList = git(repo, ["worktree", "list", "--porcelain"]);
      const result = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(result.exitCode).toBe(1);
      expect(result.stdout.some((line) => line.startsWith("fail "))).toBe(true);
      expect(snapshotTree(repo)).toEqual(before);
      expect(snapshotTree(homeDir)).toEqual(beforeHome);
      expect(git(repo, ["worktree", "list", "--porcelain"])).toBe(beforeList);
    }),
  );

  it.effect("uses switch -- for dash-prefixed branches", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      git(repo, ["update-ref", "refs/heads/--detach", "HEAD"]);
      git(repo, ["update-ref", "refs/remotes/origin/--detach", "HEAD"]);
      git(repo, [
        "symbolic-ref",
        "refs/remotes/origin/HEAD",
        "refs/remotes/origin/--detach",
      ]);
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const result = yield* runAudit(repo, homeDir);
      expect(result.stdout).toContain(
        "fail main-checkout: branch main, expected --detach",
      );
      const remediation = result.stdout.find((line) =>
        line.startsWith("remediation: git -C"),
      );
      expect(remediation).toBe(
        `remediation: git -C ${repo} switch -- --detach`,
      );
      const command = remediation?.slice("remediation: ".length) ?? "";
      const switched = spawnSync("/bin/sh", ["-c", command], {
        cwd: repo,
        encoding: "utf8",
      });
      expect(switched.status).toBe(0);
      expect(git(repo, ["symbolic-ref", "--short", "HEAD"]).trim()).toBe(
        "--detach",
      );
    }),
  );

  it.effect("resolves symlink targets with .. after symlink components", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const feat = addWorktree(repo, "feat", "feat/work");
      mkdirSync(join(feat, "sub"), { recursive: true });
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync(join(feat, "sub"), join(claudeDir, "evil"), "dir");
      const alphaLink = join(claudeDir, "alpha");
      symlinkSync("evil/../skills/meta/alpha", alphaLink, "dir");
      const result = yield* runAudit(repo, homeDir, { targets: ["claude"] });
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(
        `fail link claude ${alphaLink}: points into worktree ${feat} (target ${feat}/skills/meta/alpha)`,
      );
      expect(result.stdout).toContain(
        `remediation: cd ${repo} && pnpm dev link --force --target claude`,
      );
    }),
  );

  it.effect("rejects a dangling intermediate symlink root parent", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const outsideMissing = join(
        tempDir("chris-skills-worktree-outside-"),
        "missing-outside",
      );
      symlinkSync(outsideMissing, join(repo, "linked"), "dir");
      commitFile(repo, ".gitignore", "/.worktrees/\nlinked\n");
      commitFile(repo, "AGENTS.md", "Worktree root: linked/wts\n");
      const result = yield* runAudit(repo, homeDir);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toContain(
        "fail worktree-root: Worktree root escapes repository",
      );
      expect(
        result.stderr.some((line) => line.includes("check-ignore")),
      ).toBe(false);
    }),
  );

  it.effect("preserves trailing spaces in linked worktree paths", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const rawPath = join(repo, ".worktrees", "trail ");
      git(repo, ["worktree", "add", "-q", "-b", "feat/trail", rawPath]);
      const trailPath = realpathSync(rawPath);
      const result = yield* runAudit(repo, homeDir);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain(
        `info worktree ${trailPath} branch feat/trail clean merged`,
      );
    }),
  );

  it.effect("canonicalizes each linked worktree once and shares the resolved path", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      addSkill(repo, "alpha");
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const one = addWorktree(repo, "one", "feat/one");
      const two = addWorktree(repo, "two", "feat/two");
      const claudeDir = join(homeDir, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync(
        join(two, "skills/meta/alpha"),
        join(claudeDir, "alpha"),
        "dir",
      );
      const counts = new Map<string, number>();
      const result = yield* runAudit(repo, homeDir, {
        onCanonicalize: (targetPath) => {
          counts.set(targetPath, (counts.get(targetPath) ?? 0) + 1);
        },
        targets: ["claude"],
      });
      expect(result.exitCode).toBe(1);
      expect(counts.size).toBeGreaterThanOrEqual(2);
      expect(counts.get(one)).toBe(1);
      expect(counts.get(two)).toBe(1);
      expect([...counts.values()].every((count) => count === 1)).toBe(true);
      expect(result.stdout).toContain(`info worktree ${one} branch feat/one clean merged`);
      expect(result.stdout).toContain(`info worktree ${two} branch feat/two clean merged`);
      expect(result.stdout).toContain(
        `fail link claude ${join(claudeDir, "alpha")}: points into worktree ${two} (target ${join(two, "skills/meta/alpha")})`,
      );
    }),
  );

  it.effect("surfaces unreadable and looping path resolutions without swallowing errors", () =>
    Effect.gen(function* () {
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));

      const unreadableRepo = realpathSync(initRepo());
      commitFile(unreadableRepo, "AGENTS.md", "Worktree root: locked/inner/wts\n");
      const lockedDir = join(unreadableRepo, "locked");
      mkdirSync(join(lockedDir, "inner"), { recursive: true });
      chmodSync(lockedDir, 0o000);
      const unreadable = yield* runAudit(unreadableRepo, homeDir);
      chmodSync(lockedDir, 0o755);
      expect(unreadable.exitCode).toBe(1);
      expect(unreadable.stderr).toContain(
        `fail worktree-root: ${lockedDir}/inner unreadable`,
      );
      expect(unreadable.stderr).toContain(
        `remediation: check permissions on ${lockedDir}/inner`,
      );

      const loopRepo = realpathSync(initRepo());
      symlinkSync("loop", join(loopRepo, "loop"), "dir");
      commitFile(loopRepo, ".gitignore", "/.worktrees/\nloop\n");
      commitFile(loopRepo, "AGENTS.md", "Worktree root: loop/wts\n");
      const loop = yield* runAudit(loopRepo, homeDir);
      expect(loop.exitCode).toBe(1);
      expect(loop.stderr).toContain(
        `fail worktree-root: ${loopRepo}/loop symlink loop`,
      );
      expect(loop.stderr).toContain(
        "remediation: replace the symlink loop with a real directory path",
      );

      const linkRepo = realpathSync(initRepo());
      addSkill(linkRepo, "alpha");
      const linkHome = realpathSync(tempDir("chris-skills-worktree-home-"));
      const claudeDir = join(linkHome, ".claude/skills");
      mkdirSync(claudeDir, { recursive: true });
      symlinkSync("evil", join(claudeDir, "evil"), "dir");
      symlinkSync("evil/file", join(claudeDir, "alpha"), "dir");
      const linkLoop = yield* runAudit(linkRepo, linkHome, {
        targets: ["claude"],
      });
      expect(linkLoop.exitCode).toBe(1);
      expect(linkLoop.stderr).toContain(
        `fail link-target claude ${claudeDir}: unreadable`,
      );
      expect(linkLoop.stderr).toContain(
        `remediation: check permissions on ${claudeDir}`,
      );
      expect(
        linkLoop.stdout.some((line) => line.includes("link-target claude") && line.endsWith("ok")),
      ).toBe(false);
    }),
  );

  it.effect("reports linked worktree path resolution issues and continues later sections", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      const loopPath = join(repo, ".worktrees/loop");
      mkdirSync(join(repo, ".worktrees"), { recursive: true });
      symlinkSync("loop", loopPath, "dir");
      const sha = git(repo, ["rev-parse", "HEAD"]).trim();
      const runner = makeRunner((args) => {
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: [
              `worktree ${repo}`,
              `HEAD ${sha}`,
              "branch refs/heads/main",
              "",
              `worktree ${loopPath}`,
              `HEAD ${sha}`,
              "branch refs/heads/feat/loop",
              "",
            ].join("\n"),
          };
        }
        return undefined;
      });
      const result = yield* runAudit(repo, homeDir, { run: runner });
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(`fail worktree ${loopPath}: unreadable`);
      expect(result.stderr).toContain(
        `remediation: check permissions on ${loopPath}`,
      );
      expect(
        result.stdout.some((line) =>
          line.startsWith(`info worktree ${loopPath} branch`),
        ),
      ).toBe(false);
      expect(result.stdout).toContain(
        `info link-target agents ${homeDir}/.agents/skills absent`,
      );
      expect(result.stdout).toContain(
        `info link-target claude ${homeDir}/.claude/skills absent`,
      );
    }),
  );

  it.effect("reports target directory canonicalization issues", () =>
    Effect.gen(function* () {
      const repo = realpathSync(initRepo());
      const homeDir = realpathSync(tempDir("chris-skills-worktree-home-"));
      mkdirSync(join(homeDir, ".claude/skills"), { recursive: true });
      chmodSync(homeDir, 0o000);
      const result = yield* runAudit(repo, homeDir, {
        targets: ["claude"],
      });
      chmodSync(homeDir, 0o755);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(
        `fail link-target claude ${homeDir}/.claude: unreadable`,
      );
      expect(result.stderr).toContain(
        `remediation: check permissions on ${homeDir}/.claude`,
      );
      expect(
        result.stdout.some((line) => line.includes("link-target claude")),
      ).toBe(false);
    }),
  );
});
