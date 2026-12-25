import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  CommandOptions,
  CommandResult,
  CommandRunner,
} from "./tracker/types";

import { parseWorktreeArgs, runWorktreeCommand } from "./worktree-command";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempRoots.push(dir);
  return realpathSync(dir);
}

const usageRemediation = "remediation: pnpm dev worktree --check [--target <name>]...";

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

describe("parseWorktreeArgs", () => {
  it("parses check and target options and rejects invalid input", () => {
    expect(parseWorktreeArgs([])).toEqual({
      message: "worktree requires --check",
      ok: false,
    });
    expect(parseWorktreeArgs(["--check"])).toEqual({
      ok: true,
      value: { check: true, targets: ["claude", "agents"] },
    });
    expect(
      parseWorktreeArgs(["--check", "--target", "opencode,claude"]),
    ).toEqual({
      ok: true,
      value: { check: true, targets: ["opencode", "claude"] },
    });
    expect(parseWorktreeArgs(["--check", "--target=agents"])).toEqual({
      ok: true,
      value: { check: true, targets: ["agents"] },
    });
    expect(
      parseWorktreeArgs([
        "--check",
        "--target",
        "opencode,claude",
        "--target=opencode",
      ]),
    ).toEqual({
      ok: true,
      value: { check: true, targets: ["opencode", "claude"] },
    });
    expect(parseWorktreeArgs(["--target", "claude"])).toEqual({
      message: "worktree requires --check",
      ok: false,
    });
    expect(parseWorktreeArgs(["--check", "--bogus"])).toEqual({
      message: 'Unknown option "--bogus"',
      ok: false,
    });
    expect(parseWorktreeArgs(["--check", "--target"])).toEqual({
      message: "--target requires a value",
      ok: false,
    });
    expect(parseWorktreeArgs(["--check", "--target", "bogus"])).toEqual({
      message:
        'Unknown target "bogus". Known targets: claude, agents, opencode, copilot, cursor, gemini, codex-legacy',
      ok: false,
    });
  });
});

describe("runWorktreeCommand", () => {
  it.effect("renders usage errors as two stderr lines without stack text", () =>
    Effect.gen(function* () {
      const result = yield* live(
        runWorktreeCommand({
          args: ["--check", "--bogus"],
          cwd: process.cwd(),
          homeDir: process.cwd(),
          run: () => Effect.die("usage path should not run git"),
        }),
      );
      expect(result).toEqual({
        events: [
          { line: 'error: Unknown option "--bogus"', stream: "stderr" },
          { line: usageRemediation, stream: "stderr" },
        ],
        exitCode: 1,
        stderr: ['error: Unknown option "--bogus"', usageRemediation],
        stdout: [],
      });
    }),
  );

  it("dispatches worktree errors through the CLI without a stack trace", () => {
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "src/cli.ts", "worktree", "--bogus"],
      { cwd: process.cwd(), encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr.trim().split("\n")).toEqual([
      'error: Unknown option "--bogus"',
      usageRemediation,
    ]);
  });
});

describe("parseWorktreeArgs lifecycle modes", () => {
  it("parses create, apply, and remove with exact errors and remediation", () => {
    expect(parseWorktreeArgs(["--create", "feat/demo"])).toEqual({
      ok: true,
      value: { create: "feat/demo" },
    });
    expect(parseWorktreeArgs(["--apply"])).toEqual({
      ok: true,
      value: { apply: true },
    });
    expect(
      parseWorktreeArgs([
        "--remove",
        "feat/demo",
        "--merged-head",
        "a".repeat(40),
      ]),
    ).toEqual({
      ok: true,
      value: {
        remove: { branch: "feat/demo", mergedHead: "a".repeat(40) },
      },
    });

    const create = "pnpm dev worktree --create <branch>";
    const apply = "pnpm dev worktree --apply";
    const remove = "pnpm dev worktree --remove <branch> --merged-head <sha>";
    expect(parseWorktreeArgs(["--create"])).toEqual({
      message: "--create requires a branch",
      ok: false,
      remediation: create,
    });
    expect(parseWorktreeArgs(["--create", "x", "--target", "claude"])).toEqual({
      message: "--create cannot be combined with --target",
      ok: false,
      remediation: create,
    });
    expect(parseWorktreeArgs(["--create", "x", "extra"])).toEqual({
      message: "--create takes only a branch",
      ok: false,
      remediation: create,
    });
    expect(parseWorktreeArgs(["--create", "x", "--check"])).toEqual({
      message: "worktree modes are mutually exclusive",
      ok: false,
      remediation: create,
    });
    expect(parseWorktreeArgs(["--apply", "--target", "claude"])).toEqual({
      message: "--apply takes no other options",
      ok: false,
      remediation: apply,
    });
    expect(parseWorktreeArgs(["--remove"])).toEqual({
      message: "--remove requires <branch> and --merged-head <sha>",
      ok: false,
      remediation: remove,
    });
    expect(
      parseWorktreeArgs(["--remove", "x", "--merged-head", "abc"]),
    ).toEqual({
      message: "--merged-head must be a full 40-character SHA",
      ok: false,
      remediation: remove,
    });
    expect(
      parseWorktreeArgs(["--remove", "x", "--merged-head"]),
    ).toEqual({
      message: "--merged-head requires a value",
      ok: false,
      remediation: remove,
    });
    expect(
      parseWorktreeArgs([
        "--remove",
        "x",
        "--merged-head",
        "a".repeat(40),
        "--target",
        "claude",
      ]),
    ).toEqual({
      message: "--remove cannot be combined with --target",
      ok: false,
      remediation: remove,
    });
    expect(
      parseWorktreeArgs([
        "--remove",
        "x",
        "--merged-head",
        "a".repeat(40),
        "extra",
      ]),
    ).toEqual({
      message: "--remove takes only <branch> and --merged-head <sha>",
      ok: false,
      remediation: remove,
    });
    expect(parseWorktreeArgs(["--create=feat/demo"])).toEqual({
      ok: true,
      value: { create: "feat/demo" },
    });
    expect(parseWorktreeArgs(["--create="])).toEqual({
      message: "--create requires a branch",
      ok: false,
      remediation: create,
    });
    expect(parseWorktreeArgs(["--create", "one", "--create", "two"])).toEqual({
      message: "--create takes only a branch",
      ok: false,
      remediation: create,
    });
    expect(
      parseWorktreeArgs(["--remove", "x", "--merged-head", "a".repeat(40), "--merged-head", "b".repeat(40)]),
    ).toEqual({
      message: "--remove takes only <branch> and --merged-head <sha>",
      ok: false,
      remediation: remove,
    });
    expect(
      parseWorktreeArgs(["--remove", "x", "--merged-head=a".repeat(1) + "a".repeat(39)]),
    ).toEqual({
      ok: true,
      value: { remove: { branch: "x", mergedHead: "a".repeat(40) } },
    });
  });

  it.effect("renders new-mode usage errors as two stderr lines", () =>
    Effect.gen(function* () {
      const result = yield* live(
        runWorktreeCommand({
          args: ["--create"],
          cwd: process.cwd(),
          homeDir: process.cwd(),
          run: () => Effect.die("usage path should not run git"),
        }),
      );
      expect(result).toEqual({
        events: [
          { line: "error: --create requires a branch", stream: "stderr" },
          {
            line: "remediation: pnpm dev worktree --create <branch>",
            stream: "stderr",
          },
        ],
        exitCode: 1,
        stderr: [
          "error: --create requires a branch",
          "remediation: pnpm dev worktree --create <branch>",
        ],
        stdout: [],
      });
    }),
  );
});

function fakeRunner(
  handler: (
    command: string,
    args: readonly string[],
    options?: CommandOptions,
  ) => CommandResult | undefined,
): CommandRunner<never> {
  return (command, args, options) =>
    Effect.succeed(
      handler(command, args, options) ?? {
        exitCode: 0,
        stderr: "",
        stdout: "",
      },
    );
}

describe("runWorktreeCommand lifecycle dispatch", () => {
  it.effect("dispatches create success with action and info on stdout", () =>
    Effect.gen(function* () {
      const main = tempDir("chris-skills-command-create-");
      const home = tempDir("chris-skills-command-home-");
      const run = fakeRunner((command, args) => {
        if (command !== "git") return undefined;
        if (args.includes("rev-parse")) {
          return { exitCode: 0, stderr: "", stdout: "true\n" };
        }
        if (args.includes("symbolic-ref")) {
          return { exitCode: 0, stderr: "", stdout: "origin/main\n" };
        }
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
          };
        }
        if (args.includes("show-ref")) {
          return { exitCode: 1, stderr: "", stdout: "" };
        }
        if (args.includes("--show-current")) {
          return { exitCode: 0, stderr: "", stdout: "main\n" };
        }
        return { exitCode: 0, stderr: "", stdout: "" };
      });
      const result = yield* live(
        runWorktreeCommand({
          args: ["--create", "feat/demo"],
          cwd: main,
          homeDir: home,
          run,
        }),
      );
      const worktree = join(main, ".worktrees/feat/demo");
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toEqual([
        `info repository ${main}`,
        "info default-branch main",
        "action fetch-default origin/main",
        `action create-worktree ${worktree}`,
        "info setup skipped no-package-json",
        `info worktree ${worktree} ready`,
      ]);
    }),
  );

  it.effect("dispatches apply success and failure streams and exit codes", () =>
    Effect.gen(function* () {
      const main = tempDir("chris-skills-command-apply-");
      const home = tempDir("chris-skills-command-apply-home-");
      const successRun = fakeRunner((command, args) => {
        if (command !== "git") return undefined;
        if (args.includes("rev-parse")) {
          return { exitCode: 0, stderr: "", stdout: "true\n" };
        }
        if (args.includes("symbolic-ref")) {
          return { exitCode: 0, stderr: "", stdout: "origin/main\n" };
        }
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: `worktree ${main}\nHEAD ${"a".repeat(40)}\nbranch refs/heads/main\n\n`,
          };
        }
        if (args.includes("--show-current")) {
          return { exitCode: 0, stderr: "", stdout: "main\n" };
        }
        return { exitCode: 0, stderr: "", stdout: "" };
      });
      const success = yield* live(
        runWorktreeCommand({
          args: ["--apply"],
          cwd: main,
          homeDir: home,
          run: successRun,
        }),
      );
      expect(success.exitCode).toBe(0);
      expect(success.stderr).toEqual([]);
      expect(success.stdout).toContain(`info repository ${main}`);
      expect(success.stdout).toContain("info default-branch main");
      expect(success.stdout).toContain(
        `info link-target claude ${join(home, ".claude/skills")} absent`,
      );

      const failingRun = fakeRunner((command, args) => {
        if (command !== "git") return undefined;
        if (args.includes("rev-parse")) {
          return { exitCode: 0, stderr: "", stdout: "true\n" };
        }
        if (args.includes("worktree") && args.includes("list")) {
          return { exitCode: 1, stderr: "list broke\n", stdout: "" };
        }
        return undefined;
      });
      const failure = yield* live(
        runWorktreeCommand({
          args: ["--apply"],
          cwd: main,
          homeDir: home,
          run: failingRun,
        }),
      );
      expect(failure.exitCode).toBe(1);
      expect(failure.stdout).toEqual([]);
      expect(failure.stderr).toEqual([
        "fail git worktree list --porcelain: list broke",
        "remediation: verify git is installed and the checkout is readable",
      ]);
    }),
  );

  it.effect("dispatches remove success and refusal with exact streams", () =>
    Effect.gen(function* () {
      const main = tempDir("chris-skills-command-remove-");
      const home = tempDir("chris-skills-command-remove-home-");
      mkdirSync(join(main, ".worktrees/feat-demo"), { recursive: true });
      const worktree = join(main, ".worktrees/feat-demo");
      const head = "a".repeat(40);
      let deleted = false;
      const calls: (readonly string[])[] = [];
      const runBase = fakeRunner((command, args) => {
        if (command !== "git") return undefined;
        if (args.includes("rev-parse")) {
          return { exitCode: 0, stderr: "", stdout: "true\n" };
        }
        if (args.includes("symbolic-ref")) {
          return { exitCode: 0, stderr: "", stdout: "origin/main\n" };
        }
        if (args.includes("worktree") && args.includes("list")) {
          const mainEntry = `worktree ${main}\nHEAD ${head}\nbranch refs/heads/main\n`;
          const linkedEntry = deleted
            ? ""
            : `\nworktree ${worktree}\nHEAD ${head}\nbranch refs/heads/feat/demo\n`;
          return {
            exitCode: 0,
            stderr: "",
            stdout: `${mainEntry}${linkedEntry}\n`,
          };
        }
        if (args.includes("status")) {
          return { exitCode: 0, stderr: "", stdout: "" };
        }
        if (
          args.includes("update-ref") &&
          args.includes("-d") &&
          args.includes("refs/heads/feat/demo")
        ) {
          deleted = true;
          return { exitCode: 0, stderr: "", stdout: "" };
        }
        return { exitCode: 0, stderr: "", stdout: "" };
      });
      const run: CommandRunner<never> = (command, args, options) => {
        calls.push([command, ...args]);
        return runBase(command, args, options);
      };
      const result = yield* live(
        runWorktreeCommand({
          args: ["--remove", "feat/demo", "--merged-head", head],
          cwd: main,
          homeDir: home,
          run,
        }),
      );
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toEqual([]);
      expect(result.stdout).toContain(`info repository ${main}`);
      expect(result.stdout).toContain("info default-branch main");
      expect(result.stdout).toContain(`action remove-worktree ${worktree}`);
      expect(result.stdout).toContain("action delete-branch feat/demo");
      expect(
        calls
          .map((call) => call.slice(1))
          .filter((args) => args.includes("update-ref")),
      ).toEqual([
        [
          "-C",
          main,
          "update-ref",
          "-d",
          "refs/heads/feat/demo",
          head,
        ],
      ]);
      expect(
        calls.some((call) => {
          const args = call.slice(1);
          const logical = args[0] === "-C" ? args.slice(2) : args;
          return logical[0] === "branch" && logical[1] === "-D";
        }),
      ).toBe(false);

      const missingRun = fakeRunner((command, args) => {
        if (command !== "git") return undefined;
        if (args.includes("rev-parse")) {
          return { exitCode: 0, stderr: "", stdout: "true\n" };
        }
        if (args.includes("symbolic-ref")) {
          return { exitCode: 0, stderr: "", stdout: "origin/main\n" };
        }
        if (args.includes("worktree") && args.includes("list")) {
          return {
            exitCode: 0,
            stderr: "",
            stdout: `worktree ${main}\nHEAD ${head}\nbranch refs/heads/main\n\n`,
          };
        }
        return undefined;
      });
      const missing = yield* live(
        runWorktreeCommand({
          args: ["--remove", "nope", "--merged-head", head],
          cwd: main,
          homeDir: home,
          run: missingRun,
        }),
      );
      expect(missing.exitCode).toBe(1);
      expect(missing.stdout).toContain(`info repository ${main}`);
      expect(missing.stderr).toEqual([
        "fail remove-worktree: nope not found",
        `remediation: inspect with git -C ${main} worktree list; run pnpm dev worktree --apply to prune stale metadata`,
      ]);
    }),
  );

  it("renders new-mode CLI usage errors without stack traces", () => {
    const create = spawnSync(
      process.execPath,
      ["--import", "tsx", "src/cli.ts", "worktree", "--create"],
      { cwd: process.cwd(), encoding: "utf8" },
    );
    expect(create.status).toBe(1);
    expect(create.stdout).toBe("");
    expect(create.stderr.trim().split("\n")).toEqual([
      "error: --create requires a branch",
      "remediation: pnpm dev worktree --create <branch>",
    ]);
    expect(create.stderr).not.toContain("at ");

    const remove = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "src/cli.ts",
        "worktree",
        "--remove",
        "x",
        "--merged-head",
        "abc",
      ],
      { cwd: process.cwd(), encoding: "utf8" },
    );
    expect(remove.status).toBe(1);
    expect(remove.stdout).toBe("");
    expect(remove.stderr.trim().split("\n")).toEqual([
      "error: --merged-head must be a full 40-character SHA",
      "remediation: pnpm dev worktree --remove <branch> --merged-head <sha>",
    ]);
  });
});
