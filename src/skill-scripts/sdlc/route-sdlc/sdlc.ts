import { Console, Effect, type FileSystem, Path } from "effect";
import { fileURLToPath } from "node:url";

import type { CommandRunner } from "../../../core/tracker/types";

import { runCli } from "../../../core/run-cli";
import {
  runSdlcCommand,
  type SdlcCommandResult,
} from "../../../core/sdlc-command";
import { nodeCommandRunner } from "../../../core/tracker/command-runner";

const scriptUsageRemediation =
  "node scripts/sdlc.mjs <status|check|record> [options]";

const rootError = (): SdlcCommandResult => ({
  events: [
    { line: "error: --root requires a path", stream: "stderr" },
    { line: `remediation: ${scriptUsageRemediation}`, stream: "stderr" },
  ],
  exitCode: 1,
  stderr: `error: --root requires a path\nremediation: ${scriptUsageRemediation}`,
  stdout: "",
});

export const runSdlcScript = <R = never>(
  argv: readonly string[],
  run: CommandRunner<R>,
  now?: () => string,
): Effect.Effect<
  SdlcCommandResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    let root: string | undefined;
    const remaining: string[] = [];
    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index] ?? "";
      if (arg === "--root") {
        if (root !== undefined) return rootError();
        const value = argv[index + 1];
        if (value === undefined || value.length === 0) return rootError();
        root = value;
        index += 1;
      } else if (arg.startsWith("--root=")) {
        if (root !== undefined) return rootError();
        const value = arg.slice("--root=".length);
        if (value.length === 0) return rootError();
        root = value;
      } else {
        remaining.push(arg);
      }
    }
    const cwd = path.resolve(root ?? process.cwd());
    return yield* runSdlcCommand({
      args: remaining,
      cwd,
      entry: "script",
      run,
      ...(now !== undefined ? { now } : {}),
    });
  });

const program = Effect.gen(function* () {
  const result = yield* runSdlcScript(process.argv.slice(2), nodeCommandRunner);
  for (const event of result.events) {
    if (event.stream === "stdout") {
      yield* Console.log(event.line);
    } else {
      yield* Console.error(event.line);
    }
  }
  return result.exitCode;
});

const isMain =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  runCli(program);
}
