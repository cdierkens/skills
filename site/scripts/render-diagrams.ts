import { renderMermaidMotion } from "@dierkens.dev/mermaid-motion/render";
import { NodeServices } from "@effect/platform-node";
import { Cause, Effect, Exit, FileSystem, Option, Path, Schema } from "effect";

class DiagramRenderError extends Schema.TaggedError<DiagramRenderError>()(
  "DiagramRenderError",
  { message: Schema.String },
) {}

const workflowSource = `flowchart TD
  discover["1. Discover and capture"] --> plan["2. Plan"]
  plan --> spec["3. Spec"]
  spec --> implement["4. Implement"]
  implement --> review["5. Multi-lens review"]
  review --> validate["6. Other validation"]
  validate --> release["7. Release"]
  release --> followup["8. Production follow-up"]`;

const ticketLifecycleSource = `stateDiagram-v2
  accTitle: Ticket lifecycle
  accDescr: A ticket moves from Backlog with no stage label through plan, spec, implement, review, validation, release, and follow-up to CLOSED. Blocked or low-confidence checks escalate to the human, and the review fix loop caps at three rounds.
  [*] --> Backlog
  state "Backlog (no stage label)" as Backlog
  Backlog --> Plan
  state "Plan (stage:plan)" as Plan
  Plan --> Spec
  state "Spec (stage:spec)" as Spec
  Spec --> Implement
  state "Implement (stage:implement)" as Implement
  Implement --> Review
  state "Review (stage:review)" as Review
  Review --> Validate
  state "Validate (stage:validate)" as Validate
  Validate --> Release
  state "Release (stage:release)" as Release
  Release --> FollowUp
  state "Follow-up (stage:follow-up)" as FollowUp
  FollowUp --> [*]
  state "Blocked / escalated" as Blocked
  Plan --> Blocked
  Spec --> Blocked
  Implement --> Blocked
  Review --> Blocked
  Validate --> Blocked
  Release --> Blocked
  FollowUp --> Blocked
  Review --> Implement: revise, max 3`;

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

const diagrams = [
  {
    fileName: "sdlc-workflow.svg",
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
    source: workflowSource,
  },
  {
    fileName: "ticket-lifecycle.svg",
    id: "ticket-lifecycle",
    mermaidConfig: {
      state: {
        nodeSpacing: 10,
        padding: 4,
        rankSpacing: 20,
      },
      theme: "base",
      themeVariables,
    },
    source: ticketLifecycleSource,
  },
] as const;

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
  const outputDir = path.resolve(import.meta.dirname, "../public/diagrams");
  yield* fs.makeDirectory(outputDir, { recursive: true });
  yield* Effect.forEach(
    diagrams,
    (diagram) =>
      Effect.gen(function* () {
        const svg = yield* Effect.tryPromise({
          catch: (error) =>
            new DiagramRenderError({
              message: `${diagram.id}: ${error instanceof Error ? error.message : String(error)}`,
            }),
          try: () =>
            renderMermaidMotion(diagram.source, {
              id: diagram.id,
              mermaidConfig: diagram.mermaidConfig,
              mode: "load",
            }),
        });
        yield* fs.writeFileString(
          path.join(outputDir, diagram.fileName),
          withIntrinsicSize(svg),
        );
      }),
    { discard: true },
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
