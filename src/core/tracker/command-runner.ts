import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { Effect, Stream } from "effect";
import { ChildProcess } from "effect/process";

import type { CommandOptions, CommandRunner } from "./types";

export const nodeCommandRunner: CommandRunner<ChildProcessSpawner> = (
  command: string,
  args: readonly string[],
  options: CommandOptions = {},
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const handle = yield* ChildProcess.make(command, [...args], {
        ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
        ...(options.env !== undefined
          ? { env: { ...options.env }, extendEnv: true }
          : {}),
        stdin:
          options.input !== undefined
            ? Stream.encodeText(Stream.make(options.input))
            : "ignore",
      });
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [
          Stream.mkString(Stream.decodeText(handle.stdout)),
          Stream.mkString(Stream.decodeText(handle.stderr)),
          handle.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      return { exitCode: Number(exitCode), stderr, stdout };
    }),
  );
