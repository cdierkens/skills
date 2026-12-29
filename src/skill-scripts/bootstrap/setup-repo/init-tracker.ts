import { Console, Effect, Path } from "effect";

import { CliError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import { writeTrackerConfigFile } from "../../../core/tracker";

interface ParsedArgs {
  force: boolean;
  help: boolean;
  root: string | undefined;
  update: boolean;
}

function parseArgs(argv: readonly string[]): Effect.Effect<ParsedArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let force = false;
    let help = false;
    let update = false;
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
      } else if (arg === "--update") {
        update = true;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    if (force && update) {
      return yield* Effect.fail(
        new CliError({ message: "--force and --update cannot be combined" }),
      );
    }
    return { force, help, root, update };
  });
}

const program = Effect.gen(function* () {
  const path = yield* Path.Path;
  const args = yield* parseArgs(process.argv.slice(2));
  if (args.help) {
    yield* Console.log(
      "Usage: node scripts/init-tracker.mjs [--root <repo-root>] [--force | --update]",
    );
    return 0;
  }
  const root = path.resolve(args.root ?? process.cwd());
  const result = yield* writeTrackerConfigFile({
    root,
    ...(args.force ? { force: true } : {}),
    ...(args.update ? { update: true } : {}),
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
