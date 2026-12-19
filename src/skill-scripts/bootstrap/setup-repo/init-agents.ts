import { Console, Effect, Path } from "effect";

import { writeAgentsPointerFile } from "../../../core/agents";
import { CliError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";

interface ParsedArgs {
  help: boolean;
  root: string | undefined;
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
  const args = yield* parseArgs(process.argv.slice(2));
  if (args.help) {
    yield* Console.log("Usage: node scripts/init-agents.mjs [--root <repo-root>]");
    return 0;
  }
  const root = path.resolve(args.root ?? process.cwd());
  const result = yield* writeAgentsPointerFile({ root });
  yield* Console.log(
    JSON.stringify(
      {
        action: result.action,
        ok: true,
        path: result.path,
        pointer: result.pointer,
      },
      null,
      2,
    ),
  );
  return 0;
});

runCli(program);
