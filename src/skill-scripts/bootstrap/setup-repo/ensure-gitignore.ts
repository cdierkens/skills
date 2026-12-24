import { Console, Effect, FileSystem, Path, type PlatformError } from "effect";
import { fileURLToPath } from "node:url";

import type { CommandRunner } from "../../../core/tracker/types";

import { resolvePathWithSymlinks } from "../../../core/canonical-path";
import { CliError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import { nodeCommandRunner } from "../../../core/tracker";

export interface EnsureGitignoreOptions<R = never> {
  root: string;
  run: CommandRunner<R>;
}

export interface EnsureGitignoreResult {
  action: "appended" | "error" | "unchanged";
  entry: string;
  ok: boolean;
  path: string;
  remediation?: string;
  root: string;
}

interface ParsedArgs {
  help: boolean;
  root: string | undefined;
}

const isInside = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative.length > 0 &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

const parseRootLines = (
  raw: string,
): { failure: null | string; value: null | string } => {
  const values: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("Worktree root:")) continue;
    let value = line.slice("Worktree root:".length).trim();
    if (
      value.length >= 2 &&
      value.startsWith("`") &&
      value.endsWith("`")
    ) {
      value = value.slice(1, -1).trim();
    }
    values.push(value);
  }
  if (values.length === 0) return { failure: null, value: null };
  if (values.length > 1) {
    return { failure: "duplicate Worktree root line", value: null };
  }
  const value = values[0] ?? "";
  if (value.length === 0) {
    return { failure: "empty Worktree root value", value: null };
  }
  return { failure: null, value };
};

export const ensureGitignore = <R = never>(
  options: EnsureGitignoreOptions<R>,
): Effect.Effect<
  EnsureGitignoreResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const attempt = <A, R2 = never>(
      effect: Effect.Effect<A, PlatformError.PlatformError, R2>,
    ): Effect.Effect<
      | { error: PlatformError.PlatformError; ok: false }
      | { ok: true; value: A },
      never,
      R2
    > =>
      effect.pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
      );
    const root = path.resolve(options.root);
    const gitignorePath = path.join(root, ".gitignore");
    const agentsPath = path.join(root, "AGENTS.md");
    const errorResult = (
      entry: string,
      remediation: string,
    ): EnsureGitignoreResult => ({
      action: "error",
      entry,
      ok: false,
      path: gitignorePath,
      remediation,
      root,
    });
    const successResult = (
      action: "appended" | "unchanged",
      entry: string,
    ): EnsureGitignoreResult => ({
      action,
      entry,
      ok: true,
      path: gitignorePath,
      root,
    });

    const agentsStat = yield* attempt(fs.lstat(agentsPath));
    let agentsRaw = "";
    if (agentsStat.ok) {
      const read = yield* attempt(fs.readFileString(agentsPath));
      if (!read.ok) {
        return errorResult("", `check permissions on ${agentsPath}`);
      }
      agentsRaw = read.value;
    } else if (agentsStat.error.reason._tag !== "NotFound") {
      return errorResult("", `check permissions on ${agentsPath}`);
    }
    const parsedRoot = parseRootLines(agentsRaw);
    let relativeRoot = ".worktrees";
    if (parsedRoot.failure !== null) {
      return errorResult(
        "",
        `fix Worktree root line in ${agentsPath}`,
      );
    }
    if (parsedRoot.value !== null) {
      if (path.isAbsolute(parsedRoot.value)) {
        return errorResult("", `fix Worktree root line in ${agentsPath}`);
      }
      const resolved = yield* resolvePathWithSymlinks(
        root,
        parsedRoot.value,
        false,
      );
      if (resolved.issue !== null || !isInside(resolved.path, root, path)) {
        return errorResult("", `fix Worktree root line in ${agentsPath}`);
      }
      relativeRoot = path
        .relative(root, resolved.path)
        .split(path.sep)
        .join("/")
        .replace(/^\/+/, "")
        .replace(/\/+$/, "");
    }
    const entry = `/${relativeRoot}/`;
    const rootPath = path.join(root, relativeRoot);
    const rootStat = yield* attempt(fs.lstat(rootPath));
    if (!rootStat.ok) {
      if (rootStat.error.reason._tag !== "NotFound") {
        return errorResult(entry, `check permissions on ${rootPath}`);
      }
    } else if (rootStat.value.type !== "Directory") {
      return errorResult(
        entry,
        `replace ${rootPath} with a directory or update AGENTS.md Worktree root`,
      );
    }

    const check = yield* attempt(
      options.run("git", [
        "-C",
        root,
        "check-ignore",
        "-q",
        "--",
        `${relativeRoot}/`,
      ]),
    );
    if (!check.ok) {
      return errorResult(
        entry,
        "verify git is installed and the checkout is readable",
      );
    }
    if (check.value.exitCode === 0) {
      return successResult("unchanged", entry);
    }
    if (check.value.exitCode !== 1) {
      return errorResult(
        entry,
        "verify git is installed and the checkout is readable",
      );
    }
    const existingRead = yield* attempt(fs.readFileString(gitignorePath));
    let existing = "";
    if (existingRead.ok) {
      existing = existingRead.value;
    } else if (existingRead.error.reason._tag !== "NotFound") {
      return errorResult(entry, `check permissions on ${gitignorePath}`);
    }
    const content =
      existing === ""
        ? `${entry}\n`
        : existing.endsWith("\n")
          ? `${existing}${entry}\n`
          : `${existing}\n${entry}\n`;
    const written = yield* attempt(fs.writeFileString(gitignorePath, content));
    if (!written.ok) {
      return errorResult(entry, `fix permissions on ${gitignorePath}`);
    }
    return successResult("appended", entry);
  });

function parseArgs(
  argv: readonly string[],
): Effect.Effect<ParsedArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let help = false;
    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index] ?? "";
      if (arg === "--root") {
        const value = argv[index + 1];
        if (value === undefined || value.length === 0) {
          return yield* Effect.fail(
            new CliError({ message: "--root requires a path" }),
          );
        }
        index += 1;
        root = value;
      } else if (arg.startsWith("--root=")) {
        const value = arg.slice("--root=".length);
        if (value.length === 0) {
          return yield* Effect.fail(
            new CliError({ message: "--root requires a path" }),
          );
        }
        root = value;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    return { help, root };
  });
}

const program = Effect.gen(function* () {
  const path = yield* Path.Path;
  const args = yield* parseArgs(process.argv.slice(2));
  if (args.help) {
    yield* Console.log(
      "Usage: node scripts/ensure-gitignore.mjs [--root <repo-root>]",
    );
    return 0;
  }
  const root = path.resolve(args.root ?? process.cwd());
  const result = yield* ensureGitignore({ root, run: nodeCommandRunner });
  yield* Console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
});

const isMain =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  runCli(program);
}
