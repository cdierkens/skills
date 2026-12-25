import { Effect, type FileSystem, type Path } from "effect";

import type { CommandRunner } from "./tracker/types";

import {
  defaultTargetNames,
  type TargetName,
  targetNames,
} from "./link";
import {
  applyWorktreeRepairs,
  auditWorktrees,
  createWorktree,
  removeWorktree,
  type WorktreeEvent,
} from "./worktree";

export type ParsedWorktreeArgs =
  | { apply: true }
  | { check: true; targets: TargetName[] }
  | { create: string }
  | { remove: { branch: string; mergedHead: string } };

export type ParseWorktreeArgsResult =
  | { message: string; ok: false; remediation?: string }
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
const createRemediation = "pnpm dev worktree --create <branch>";
const applyRemediation = "pnpm dev worktree --apply";
const removeRemediation =
  "pnpm dev worktree --remove <branch> --merged-head <sha>";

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

const hasTargetFlag = (args: readonly string[]): boolean =>
  args.some((arg) => arg === "--target" || arg.startsWith("--target="));

const modeRemediation = (args: readonly string[]): string => {
  for (const arg of args) {
    if (arg === "--create" || arg.startsWith("--create=")) {
      return createRemediation;
    }
    if (arg === "--apply") return applyRemediation;
    if (arg === "--remove") return removeRemediation;
  }
  return usageRemediation;
};

const parseCreateArgs = (
  args: readonly string[],
): ParseWorktreeArgsResult => {
  if (hasTargetFlag(args)) {
    return {
      message: "--create cannot be combined with --target",
      ok: false,
      remediation: createRemediation,
    };
  }
  let branch: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--create") {
      if (branch !== undefined) {
        return {
          message: "--create takes only a branch",
          ok: false,
          remediation: createRemediation,
        };
      }
      const value = args[index + 1];
      if (value === undefined) {
        return {
          message: "--create requires a branch",
          ok: false,
          remediation: createRemediation,
        };
      }
      index += 1;
      branch = value;
    } else if (arg.startsWith("--create=")) {
      if (branch !== undefined) {
        return {
          message: "--create takes only a branch",
          ok: false,
          remediation: createRemediation,
        };
      }
      const value = arg.slice("--create=".length);
      if (value.length === 0) {
        return {
          message: "--create requires a branch",
          ok: false,
          remediation: createRemediation,
        };
      }
      branch = value;
    } else {
      return {
        message: "--create takes only a branch",
        ok: false,
        remediation: createRemediation,
      };
    }
  }
  if (branch === undefined) {
    return {
      message: "--create requires a branch",
      ok: false,
      remediation: createRemediation,
    };
  }
  return { ok: true, value: { create: branch } };
};

const parseApplyArgs = (args: readonly string[]): ParseWorktreeArgsResult => {
  if (args.length === 1 && args[0] === "--apply") {
    return { ok: true, value: { apply: true } };
  }
  return {
    message: "--apply takes no other options",
    ok: false,
    remediation: applyRemediation,
  };
};

const parseRemoveArgs = (
  args: readonly string[],
): ParseWorktreeArgsResult => {
  if (hasTargetFlag(args)) {
    return {
      message: "--remove cannot be combined with --target",
      ok: false,
      remediation: removeRemediation,
    };
  }
  let branch: string | undefined;
  let mergedHead: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "--remove") {
      if (branch !== undefined) {
        return {
          message: "--remove takes only <branch> and --merged-head <sha>",
          ok: false,
          remediation: removeRemediation,
        };
      }
      const value = args[index + 1];
      if (value === undefined || value.startsWith("--")) {
        return {
          message: "--remove requires <branch> and --merged-head <sha>",
          ok: false,
          remediation: removeRemediation,
        };
      }
      index += 1;
      branch = value;
    } else if (arg === "--merged-head") {
      if (mergedHead !== undefined) {
        return {
          message: "--remove takes only <branch> and --merged-head <sha>",
          ok: false,
          remediation: removeRemediation,
        };
      }
      const value = args[index + 1];
      if (value === undefined || value.startsWith("--")) {
        return {
          message: "--merged-head requires a value",
          ok: false,
          remediation: removeRemediation,
        };
      }
      index += 1;
      mergedHead = value;
    } else if (arg.startsWith("--merged-head=")) {
      if (mergedHead !== undefined) {
        return {
          message: "--remove takes only <branch> and --merged-head <sha>",
          ok: false,
          remediation: removeRemediation,
        };
      }
      const value = arg.slice("--merged-head=".length);
      if (value.length === 0) {
        return {
          message: "--merged-head requires a value",
          ok: false,
          remediation: removeRemediation,
        };
      }
      mergedHead = value;
    } else {
      return {
        message: "--remove takes only <branch> and --merged-head <sha>",
        ok: false,
        remediation: removeRemediation,
      };
    }
  }
  if (branch === undefined || mergedHead === undefined) {
    return {
      message: "--remove requires <branch> and --merged-head <sha>",
      ok: false,
      remediation: removeRemediation,
    };
  }
  if (!/^[0-9a-f]{40}$/.test(mergedHead)) {
    return {
      message: "--merged-head must be a full 40-character SHA",
      ok: false,
      remediation: removeRemediation,
    };
  }
  return {
    ok: true,
    value: { remove: { branch, mergedHead } },
  };
};

export function parseWorktreeArgs(
  args: readonly string[],
): ParseWorktreeArgsResult {
  const hasCreate = args.some(
    (arg) => arg === "--create" || arg.startsWith("--create="),
  );
  const hasApply = args.includes("--apply");
  const hasRemove = args.includes("--remove");
  const hasCheck = args.includes("--check");
  const modeCount =
    (hasCreate ? 1 : 0) +
    (hasApply ? 1 : 0) +
    (hasRemove ? 1 : 0) +
    (hasCheck ? 1 : 0);
  if (modeCount > 1) {
    return {
      message: "worktree modes are mutually exclusive",
      ok: false,
      remediation: modeRemediation(args),
    };
  }
  if (hasCreate) return parseCreateArgs(args);
  if (hasApply) return parseApplyArgs(args);
  if (hasRemove) return parseRemoveArgs(args);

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

const usageError = (
  message: string,
  remediation: string = usageRemediation,
): WorktreeCommandResult =>
  toCommandResult(
    [
      { line: `error: ${message}`, stream: "stderr" },
      { line: `remediation: ${remediation}`, stream: "stderr" },
    ],
    1,
  );

export function runWorktreeCommand<R = never>(
  options: WorktreeCommandOptions<R>,
): Effect.Effect<
  WorktreeCommandResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> {
  return Effect.gen(function* () {
    const parsed = parseWorktreeArgs(options.args);
    if (!parsed.ok) {
      return usageError(parsed.message, parsed.remediation ?? usageRemediation);
    }
    const value = parsed.value;
    if ("check" in value) {
      const result = yield* auditWorktrees({
        cwd: options.cwd,
        homeDir: options.homeDir,
        run: options.run,
        targets: value.targets,
      });
      return toCommandResult(result.events, result.exitCode);
    }
    if ("create" in value) {
      const result = yield* createWorktree({
        branch: value.create,
        cwd: options.cwd,
        homeDir: options.homeDir,
        run: options.run,
      });
      return toCommandResult(result.events, result.exitCode);
    }
    if ("remove" in value) {
      const result = yield* removeWorktree({
        branch: value.remove.branch,
        cwd: options.cwd,
        homeDir: options.homeDir,
        mergedHead: value.remove.mergedHead,
        run: options.run,
      });
      return toCommandResult(result.events, result.exitCode);
    }
    const result = yield* applyWorktreeRepairs({
      cwd: options.cwd,
      homeDir: options.homeDir,
      run: options.run,
    });
    return toCommandResult(result.events, result.exitCode);
  });
}
