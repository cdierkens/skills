import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, Option } from "effect";

export function runCli<E>(
  program: Effect.Effect<number, E, NodeServices.NodeServices>,
): void {
  const runnable = program.pipe(Effect.provide(NodeServices.layer));
  void Effect.runPromiseExit(runnable).then((exit) => {
    if (Exit.isFailure(exit)) {
      const cause = Option.getOrElse(Exit.getCause(exit), () => Cause.empty);
      process.stderr.write(`${Cause.pretty(cause)}\n`);
      process.exitCode = 1;
      return;
    }
    process.exitCode = exit.value;
  });
}
