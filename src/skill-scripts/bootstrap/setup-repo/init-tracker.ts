import { Console, Effect, Path } from "effect";

import { CliError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import { writeTrackerConfigFile } from "../../../core/tracker";

interface ParsedArgs {
  force: boolean;
  help: boolean;
  root: string | undefined;
}

function parseArgs(argv: readonly string[]): Effect.Effect<ParsedArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let force = false;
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
      } else if (arg === "--force") {
        force = true;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    return { force, help, root };
  });
}

const program = Effect.gen(function* () {
  const path = yield* Path.Path;
  const args = yield* parseArgs(process.argv.slice(2));
  if (args.help) {
    yield* Console.log(
      "Usage: node scripts/init-tracker.mjs [--root <repo-root>] [--force]",
    );
    return 0;
  }
  const root = path.resolve(args.root ?? process.cwd());
  const result = yield* writeTrackerConfigFile({
    root,
    ...(args.force ? { force: true } : {}),
  });
  yield* Console.log(
    JSON.stringify(
      {
        cli: result.config.cli,
        created: result.created,
        labels: result.config.labels,
        minVersion: result.config.minVersion,
        ok: true,
        path: result.path,
        provider: result.config.provider,
      },
      null,
      2,
    ),
  );
  return 0;
});

runCli(program);
