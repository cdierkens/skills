import { Effect, type FileSystem, type Path, type PlatformError } from "effect";

import type { CommandRunner } from "./tracker/types";

import {
  defaultTargetNames,
  type TargetName,
  targetNames,
} from "./link";
import {
  auditWorktrees,
  type WorktreeEvent,
} from "./worktree";

export interface ParsedWorktreeArgs {
  check: true;
  targets: TargetName[];
}

export type ParseWorktreeArgsResult =
  | { message: string; ok: false }
  | { ok: true; value: ParsedWorktreeArgs };

export interface WorktreeCommandOptions<R = never> {
  args: readonly string[];
  cwd: string;
  homeDir: string;
  run: CommandRunner<R>;
}

export interface WorktreeCommandResult {
  events: WorktreeEvent[];
  exitCode: number;
  stderr: string[];
  stdout: string[];
}

const usageRemediation =
  "pnpm dev worktree --check [--target <name>]...";

const parseTarget = (
  name: string,
): { message: string; ok: false } | { ok: true; value: TargetName } => {
  const match = targetNames.find((target) => target === name);
  if (match !== undefined) return { ok: true, value: match };
  return {
    message: `Unknown target "${name}". Known targets: ${targetNames.join(", ")}`,
    ok: false,
  };
};

const parseTargetList = (
  value: string,
): { message: string; ok: false } | { ok: true; value: TargetName[] } => {
  const parsed: TargetName[] = [];
  for (const part of value.split(",")) {
    const result = parseTarget(part.trim());
    if (!result.ok) return result;
    parsed.push(result.value);
  }
  return { ok: true, value: parsed };
};

export function parseWorktreeArgs(
  args: readonly string[],
): ParseWorktreeArgsResult {
  let check = false;
  const targets: TargetName[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--check") {
      check = true;
    } else if (arg === "--target") {
      const value = args[index + 1];
      if (value === undefined) {
        return { message: "--target requires a value", ok: false };
      }
      index += 1;
      const parsed = parseTargetList(value);
      if (!parsed.ok) return parsed;
      targets.push(...parsed.value);
    } else if (arg.startsWith("--target=")) {
      const parsed = parseTargetList(arg.slice("--target=".length));
      if (!parsed.ok) return parsed;
      targets.push(...parsed.value);
    } else {
      return { message: `Unknown option "${arg}"`, ok: false };
    }
  }
  if (!check) {
    return { message: "worktree requires --check", ok: false };
  }
  const selected = targets.length > 0 ? targets : [...defaultTargetNames];
  const deduped: TargetName[] = [];
  for (const target of selected) {
    if (!deduped.includes(target)) deduped.push(target);
  }
  return { ok: true, value: { check: true, targets: deduped } };
}

const toCommandResult = (
  events: WorktreeEvent[],
  exitCode: number,
): WorktreeCommandResult => ({
  events,
  exitCode,
  stderr: events
    .filter((event) => event.stream === "stderr")
    .map((event) => event.line),
  stdout: events
    .filter((event) => event.stream === "stdout")
    .map((event) => event.line),
});

const usageError = (message: string): WorktreeCommandResult =>
  toCommandResult(
    [
      { line: `error: ${message}`, stream: "stderr" },
      { line: `remediation: ${usageRemediation}`, stream: "stderr" },
    ],
    1,
  );

export function runWorktreeCommand<R = never>(
  options: WorktreeCommandOptions<R>,
): Effect.Effect<
  WorktreeCommandResult,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | R
> {
  return Effect.gen(function* () {
    const parsed = parseWorktreeArgs(options.args);
    if (!parsed.ok) return usageError(parsed.message);
    const result = yield* auditWorktrees({
      cwd: options.cwd,
      homeDir: options.homeDir,
      run: options.run,
      targets: parsed.value.targets,
    });
    return toCommandResult(result.events, result.exitCode);
  });
}
