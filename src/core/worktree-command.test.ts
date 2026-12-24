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
