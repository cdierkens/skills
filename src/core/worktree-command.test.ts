import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { spawnSync } from "node:child_process";

import { parseWorktreeArgs, runWorktreeCommand } from "./worktree-command";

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
      value: { branch: "feat/demo", mergedHead: "a".repeat(40), remove: true },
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
