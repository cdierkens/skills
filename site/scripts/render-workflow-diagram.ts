import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, FileSystem, Option, Path, Schema } from "effect";
import { renderMermaidMotion } from "@dierkens.dev/mermaid-motion/render";

class WorkflowDiagramError extends Schema.TaggedError<WorkflowDiagramError>()(
  "WorkflowDiagramError",
  { message: Schema.String },
) {}

const source = `flowchart TD
  discover["1. Discover and capture"] --> plan["2. Plan"]
  plan --> spec["3. Spec"]
  spec --> implement["4. Implement"]
  implement --> review["5. Multi-lens review"]
  review --> validate["6. Other validation"]
  validate --> release["7. Release"]
  release --> followup["8. Production follow-up"]`;

const themeVariables = {
  background: "#ffffff",
  clusterBkg: "#f7f5ef",
  clusterBorder: "#d9d5ca",
  edgeLabelBackground: "#f7f5ef",
  fontFamily:
    '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  lineColor: "#5b625d",
  primaryBorderColor: "#1f5c45",
  primaryColor: "#edf3ea",
  primaryTextColor: "#1f2421",
  secondaryColor: "#ece9e0",
  tertiaryColor: "#ffffff",
} as const;

function withIntrinsicSize(svg: string): string {
  const size = /viewBox="0 0 ([0-9.]+) ([0-9.]+)"/.exec(svg);
  const width = size?.[1];
  const height = size?.[2];
  if (width === undefined || height === undefined) return svg;
  return svg.replace(
    ' width="100%"',
    ` width="${width}" height="${height}"`,
  );
}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const svg = yield* Effect.tryPromise({
    catch: (error) =>
      new WorkflowDiagramError({
        message: error instanceof Error ? error.message : String(error),
      }),
    try: () =>
      renderMermaidMotion(source, {
        id: "sdlc-workflow",
        mermaidConfig: {
          flowchart: {
            nodeSpacing: 20,
            padding: 8,
            rankSpacing: 20,
          },
          theme: "base",
          themeVariables,
        },
        mode: "load",
      }),
  });
  const outputDir = path.resolve(import.meta.dirname, "../public/diagrams");
  yield* fs.makeDirectory(outputDir, { recursive: true });
  yield* fs.writeFileString(
    path.join(outputDir, "sdlc-workflow.svg"),
    withIntrinsicSize(svg),
  );
});

const exit = await Effect.runPromiseExit(
  program.pipe(Effect.provide(NodeServices.layer)),
);

if (Exit.isFailure(exit)) {
  const cause = Option.getOrElse(Exit.getCause(exit), () => Cause.empty);
  process.stderr.write(`${Cause.pretty(cause)}\n`);
  process.exitCode = 1;
}
