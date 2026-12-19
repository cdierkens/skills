import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";

import { nodeCommandRunner } from "./command-runner";

function runWithNodeServices<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

describe("nodeCommandRunner", () => {
  it.effect("closes stdin when no input is given so stdin readers do not hang", () =>
    Effect.gen(function* () {
      const result = yield* runWithNodeServices(
        nodeCommandRunner("cat", []).pipe(Effect.timeoutOption("2 seconds")),
      );
      const value = Option.getOrElse(result, () => ({
        exitCode: -1,
        stderr: "timed out",
        stdout: "",
      }));
      expect(value.exitCode).toBe(0);
      expect(value.stdout).toBe("");
      expect(value.stderr).toBe("");
    }),
  );

  it.effect("pipes input to stdin and captures stdout", () =>
    Effect.gen(function* () {
      const result = yield* runWithNodeServices(
        nodeCommandRunner("cat", [], { input: "hello stdin" }).pipe(
          Effect.timeoutOption("2 seconds"),
        ),
      );
      const value = Option.getOrElse(result, () => ({
        exitCode: -1,
        stderr: "timed out",
        stdout: "",
      }));
      expect(value.exitCode).toBe(0);
      expect(value.stdout).toBe("hello stdin");
    }),
  );
});
