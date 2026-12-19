import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Effect } from "effect";
import {
  defaultGitHubTrackerConfig,
  makeGitHubTracker,
  nodeCommandRunner,
  readTrackerConfigFile,
  trackerConfigPath,
  type TrackerConfig,
} from "../../../core/tracker";

function parseRoot(argv: ReadonlyArray<string>): string {
  let root: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--root") {
      const value = argv[index + 1];
      if (value === undefined) throw new Error("--root requires a path");
      index += 1;
      root = value;
    } else if (arg.startsWith("--root=")) {
      root = arg.slice("--root=".length);
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/check-github.mjs [--root <repo-root>]");
      process.exit(0);
    } else {
      throw new Error(`Unknown option "${arg}"`);
    }
  }
  return resolve(root ?? process.cwd());
}

function loadConfig(root: string): TrackerConfig {
  const path = trackerConfigPath(root);
  return existsSync(path) ? readTrackerConfigFile(root) : defaultGitHubTrackerConfig;
}

const program = Effect.gen(function* () {
  const root = yield* Effect.try({
    try: () => parseRoot(process.argv.slice(2)),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });
  const config = yield* Effect.try({
    try: () => loadConfig(root),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });
  const tracker = makeGitHubTracker({ config, run: nodeCommandRunner, cwd: root });
  const result = yield* tracker.check();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
});

Effect.runPromise(program).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
