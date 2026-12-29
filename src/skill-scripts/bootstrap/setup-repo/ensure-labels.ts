import { NodeServices } from "@effect/platform-node";
import { Console, Effect, FileSystem, Path, type PlatformError } from "effect";
import { fileURLToPath } from "node:url";

import type { TrackerError } from "../../../core/tracker";
import type { CommandRunner } from "../../../core/tracker/types";

import { CliError, TrackerConfigError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import {
  makeGitHubTracker,
  missingRequiredLabelKinds,
  missingTicketBodySections,
  nodeCommandRunner,
  planLabelSync,
  readTrackerConfigDocument,
  requiredLabelsForConfig,
} from "../../../core/tracker";

export interface EnsureLabelsOptions<R = never> {
  readonly apply?: boolean;
  readonly root: string;
  readonly run: CommandRunner<R>;
}

export interface EnsureLabelsOutcome {
  readonly applied: boolean;
  readonly created?: readonly string[];
  readonly existing: readonly string[];
  readonly missing: readonly string[];
  readonly missingConfigKeys: readonly string[];
  readonly missingConfigSections: readonly string[];
  readonly ok: boolean;
  readonly provider: "github";
}

interface ParsedArgs {
  apply: boolean;
  help: boolean;
  root: string | undefined;
}

function parseArgs(argv: readonly string[]): Effect.Effect<ParsedArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let apply = false;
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
      } else if (arg === "--apply") {
        apply = true;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    return { apply, help, root };
  });
}

export const ensureLabels = <R = never>(
  options: EnsureLabelsOptions<R>,
): Effect.Effect<
  EnsureLabelsOutcome,
  PlatformError.PlatformError | TrackerConfigError | TrackerError,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const root = path.resolve(options.root);
    const document = yield* readTrackerConfigDocument(root);
    const config = document.config;
    const desired = requiredLabelsForConfig(config);
    const missingConfigKeys = missingRequiredLabelKinds(config);
    const missingConfigSections = missingTicketBodySections(document.markdown);
    const configReady =
      missingConfigKeys.length === 0 && missingConfigSections.length === 0;
    const tracker = makeGitHubTracker({
      config,
      cwd: root,
      run: options.run,
    });
    if (options.apply !== true) {
      const current = yield* tracker.listLabels();
      const plan = planLabelSync(desired, current);
      return {
        applied: false,
        existing: plan.existing,
        missing: plan.missing.map((label) => label.name),
        missingConfigKeys,
        missingConfigSections,
        ok: configReady,
        provider: config.provider,
      };
    }
    const result = yield* tracker.ensureLabels(desired);
    return {
      applied: true,
      created: result.created,
      existing: result.existing,
      missing: [],
      missingConfigKeys,
      missingConfigSections,
      ok: configReady,
      provider: config.provider,
    };
  });

export function entrypointMatches(
  entry: string,
  selfUrl: string,
): Effect.Effect<boolean, PlatformError.PlatformError, FileSystem.FileSystem> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const entryPath = yield* fs.realPath(entry);
    const selfPath = yield* fs.realPath(fileURLToPath(selfUrl));
    return entryPath === selfPath;
  });
}

const program = Effect.gen(function* () {
  const path = yield* Path.Path;
  const args = yield* parseArgs(process.argv.slice(2));
  if (args.help) {
    yield* Console.log(
      "Usage: node scripts/ensure-labels.mjs [--root <repo-root>] [--apply]",
    );
    return 0;
  }
  const root = path.resolve(args.root ?? process.cwd());
  const result = yield* ensureLabels({
    apply: args.apply,
    root,
    run: nodeCommandRunner,
  });
  yield* Console.log(JSON.stringify(result, null, 2));
  return 0;
});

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
