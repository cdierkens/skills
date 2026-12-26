import { Console, Effect, FileSystem, Path } from "effect";

import { CliError } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";
import {
  makeGitHubTracker,
  missingRequiredLabelKinds,
  missingTicketBodySections,
  nodeCommandRunner,
  planLabelSync,
  readTrackerConfigFile,
  requiredLabelsForConfig,
  trackerConfigPath,
} from "../../../core/tracker";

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
  const config = yield* readTrackerConfigFile(root);
  const desired = requiredLabelsForConfig(config);
  const missingConfigKeys = missingRequiredLabelKinds(config);
  const fs = yield* FileSystem.FileSystem;
  const configPath = yield* trackerConfigPath(root);
  const configMarkdown = yield* fs.readFileString(configPath);
  const missingConfigSections = missingTicketBodySections(configMarkdown);
  const configReady =
    missingConfigKeys.length === 0 && missingConfigSections.length === 0;
  const tracker = makeGitHubTracker({
    config,
    cwd: root,
    run: nodeCommandRunner,
  });
  if (!args.apply) {
    const current = yield* tracker.listLabels();
    const plan = planLabelSync(desired, current);
    yield* Console.log(
      JSON.stringify(
        {
          applied: false,
          existing: plan.existing,
          missing: plan.missing.map((label) => label.name),
          missingConfigKeys,
          missingConfigSections,
          ok: configReady,
          provider: config.provider,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  const result = yield* tracker.ensureLabels(desired);
  yield* Console.log(
    JSON.stringify(
      {
        applied: true,
        created: result.created,
        existing: result.existing,
        missingConfigKeys,
        missingConfigSections,
        ok: configReady,
        provider: config.provider,
      },
      null,
      2,
    ),
  );
  return 0;
});

runCli(program);
