import { Effect, FileSystem, Path, type PlatformError } from "effect";

import { CliError } from "./errors";
import {
  checkLinks,
  defaultTargetNames,
  type LinkCheckEntry,
  type LinkCheckProbe,
  type LinkCheckReport,
  type LinkReport,
  linkSkills,
  type TargetName,
  targetNames,
} from "./link";

export interface LinkCommandOptions {
  args: readonly string[];
  homeDir: string;
  probe?: LinkCheckProbe;
  projectRoot: string;
  repoRoot: string;
}

export interface LinkCommandResult {
  exitCode: number;
  stderr: string[];
  stdout: string[];
}

export interface ParsedLinkArgs {
  check: boolean;
  force: boolean;
  project: boolean;
  targets: TargetName[];
}

const compareEntriesById = (
  left: LinkCheckEntry,
  right: LinkCheckEntry,
): number => {
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
};

export function parseLinkArgs(
  args: readonly string[],
): Effect.Effect<ParsedLinkArgs, CliError> {
  return Effect.gen(function* () {
    let targets: TargetName[] = [];
    let project = false;
    let force = false;
    let check = false;
    let allTargets = false;
    for (let index = 0; index < args.length; index += 1) {
      const arg = args[index] ?? "";
      if (arg === "--project") {
        project = true;
      } else if (arg === "--force") {
        force = true;
      } else if (arg === "--check") {
        check = true;
      } else if (arg === "--all-targets") {
        allTargets = true;
      } else if (arg === "--target") {
        const value = args[index + 1];
        if (value === undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--target requires a value" }),
          );
        }
        index += 1;
        for (const part of value.split(",")) {
          targets.push(yield* parseTarget(part.trim()));
        }
      } else if (arg.startsWith("--target=")) {
        for (const part of arg.slice("--target=".length).split(",")) {
          targets.push(yield* parseTarget(part.trim()));
        }
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    if (allTargets) targets = [...targetNames];
    if (targets.length === 0) targets = [...defaultTargetNames];
    if (check && force) {
      return yield* Effect.fail(
        new CliError({ message: "--check cannot be combined with --force" }),
      );
    }
    return { check, force, project, targets };
  });
}

export function runLinkCommand(
  options: LinkCommandOptions,
): Effect.Effect<
  LinkCommandResult,
  CliError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const parsed = yield* parseLinkArgs(options.args);
    if (parsed.check) {
      const report = yield* checkLinks({
        homeDir: options.homeDir,
        project: parsed.project,
        projectRoot: options.projectRoot,
        repoRoot: options.repoRoot,
        targets: parsed.targets,
        ...(options.probe === undefined ? {} : { probe: options.probe }),
      });
      return renderLinkCheckReport(report);
    }
    const report = yield* linkSkills({
      homeDir: options.homeDir,
      project: parsed.project,
      projectRoot: options.projectRoot,
      repoRoot: options.repoRoot,
      targets: parsed.targets,
      ...(parsed.force ? { force: true } : {}),
    });
    return renderLinkReport(report);
  });
}

function parseTarget(value: string): Effect.Effect<TargetName, CliError> {
  const match = targetNames.find((name) => name === value);
  if (match !== undefined) return Effect.succeed(match);
  return Effect.fail(
    new CliError({
      message: `Unknown target "${value}". Known targets: ${targetNames.join(", ")}`,
    }),
  );
}

function renderLinkCheckReport(report: LinkCheckReport): LinkCommandResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  let drift = false;
  for (const target of report.targets) {
    stdout.push(
      `${target.target} ${target.dir}: ${target.current.length} current, ${target.missing.length} missing, ${target.mismatched.length} mismatched, ${target.stale.length} stale, ${target.collisions.length} collisions`,
    );
    const missing = [...target.missing].sort(compareEntriesById);
    const mismatched = [...target.mismatched].sort(compareEntriesById);
    const stale = [...target.stale].sort(compareEntriesById);
    const collisions = [...target.collisions].sort(compareEntriesById);
    for (const entry of missing) {
      stdout.push(`missing ${entry.id} at ${entry.path}`);
    }
    for (const entry of mismatched) {
      stdout.push(`mismatched ${entry.id} at ${entry.path}`);
    }
    for (const entry of stale) {
      stdout.push(`stale ${entry.id} at ${entry.path}`);
    }
    for (const collision of collisions) {
      stdout.push(
        `collision ${collision.id} at ${collision.path}: ${collision.reason}`,
      );
    }
    for (const error of target.errors) {
      stderr.push(error);
    }
    if (
      target.missingDirectory ||
      missing.length > 0 ||
      mismatched.length > 0 ||
      stale.length > 0 ||
      collisions.length > 0 ||
      target.errors.length > 0
    ) {
      drift = true;
    }
  }
  return { exitCode: drift ? 1 : 0, stderr, stdout };
}

function renderLinkReport(report: LinkReport): LinkCommandResult {
  const stdout: string[] = [];
  const stderr: string[] = [];
  let collisionCount = 0;
  for (const target of report.targets) {
    stdout.push(
      `${target.target} ${target.dir}: ${target.linked.length} linked, ${target.updated.length} updated, ${target.unchanged.length} unchanged, ${target.removed.length} removed`,
    );
    for (const collision of target.collisions) {
      collisionCount += 1;
      stderr.push(
        `collision ${collision.id} at ${collision.path}: ${collision.reason}`,
      );
    }
  }
  for (const error of report.errors) {
    stderr.push(error);
  }
  stdout.push(
    `Installed ${report.installedIds.length} skill(s) into ${report.targets.length} target(s).`,
  );
  return {
    exitCode: collisionCount > 0 || report.errors.length > 0 ? 1 : 0,
    stderr,
    stdout,
  };
}
