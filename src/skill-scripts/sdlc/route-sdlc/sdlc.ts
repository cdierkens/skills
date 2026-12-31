import { NodeServices } from "@effect/platform-node";
import { Console, Effect, FileSystem, Path } from "effect";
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
        if (
          value === undefined ||
          value.length === 0 ||
          value.startsWith("--")
        ) {
          return rootError();
        }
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

export function entrypointMatches(
  entry: string,
  selfUrl: string,
): Effect.Effect<boolean, import("effect").PlatformError.PlatformError, FileSystem.FileSystem> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const entryPath = yield* fs.realPath(entry);
    const selfPath = yield* fs.realPath(fileURLToPath(selfUrl));
    return entryPath === selfPath;
  });
}

const entry = process.argv[1];
const isMain =
  entry !== undefined &&
  (await Effect.runPromise(
    entrypointMatches(entry, import.meta.url).pipe(
      Effect.provide(NodeServices.layer),
    ),
  ));

if (isMain) {
  runCli(program);
}
