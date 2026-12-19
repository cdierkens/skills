import { Console, Effect, FileSystem, Path, type PlatformError } from "effect";

import { CliError, type TrackerConfigError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import {
  defaultGitHubTrackerConfig,
  makeGitHubTracker,
  nodeCommandRunner,
  readTrackerConfigFile,
  type TrackerConfig,
  trackerConfigPath,
} from "../../../core/tracker";

interface ParsedArgs {
  help: boolean;
  root: string | undefined;
}

function loadConfig(
  root: string,
): Effect.Effect<
  TrackerConfig,
  PlatformError.PlatformError | TrackerConfigError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const configPath = yield* trackerConfigPath(root);
    const exists = yield* fs.exists(configPath);
    return exists ? yield* readTrackerConfigFile(root) : defaultGitHubTrackerConfig;
  });
}

function parseArgs(argv: readonly string[]): Effect.Effect<ParsedArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let help = false;
    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index] ?? "";
      if (arg === "--root") {
        const value = argv[index + 1];
        if (value === undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--root requires a path" }),
          );
        }
        index += 1;
        root = value;
      } else if (arg.startsWith("--root=")) {
        root = arg.slice("--root=".length);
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
  const parsed = yield* parseArgs(process.argv.slice(2));
  if (parsed.help) {
    yield* Console.log("Usage: node scripts/check-github.mjs [--root <repo-root>]");
    return 0;
  }
  const root = path.resolve(parsed.root ?? process.cwd());
  const config = yield* loadConfig(root);
  const tracker = makeGitHubTracker({
    config,
    cwd: root,
    run: nodeCommandRunner,
  });
  const result = yield* tracker.check();
  yield* Console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
});

runCli(program);
