import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, FileSystem, Option, Path } from "effect";

import { buildWorkflowStrip, WORKFLOW_STAGES } from "./workflow-strip";

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const outputDir = path.resolve(import.meta.dirname, "../public/diagrams");
  yield* fs.makeDirectory(outputDir, { recursive: true });
  const svg = yield* buildWorkflowStrip(WORKFLOW_STAGES);
  yield* fs.writeFileString(path.join(outputDir, "workflow-strip.svg"), svg);
});

const exit = await Effect.runPromiseExit(
  program.pipe(Effect.provide(NodeServices.layer)),
);

if (Exit.isFailure(exit)) {
  const cause = Option.getOrElse(Exit.getCause(exit), () => Cause.empty);
  process.stderr.write(`${Cause.pretty(cause)}\n`);
  process.exitCode = 1;
}
