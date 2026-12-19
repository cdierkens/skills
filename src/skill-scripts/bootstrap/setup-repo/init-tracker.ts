import { resolve } from "node:path";
import { Effect } from "effect";
import { writeTrackerConfigFile } from "../../../core/tracker";

function parseArgs(argv: ReadonlyArray<string>): { root: string; force: boolean } {
  let root: string | undefined;
  let force = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--root") {
      const value = argv[index + 1];
      if (value === undefined) throw new Error("--root requires a path");
      index += 1;
      root = value;
    } else if (arg.startsWith("--root=")) {
      root = arg.slice("--root=".length);
    } else if (arg === "--force") {
      force = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: node scripts/init-tracker.mjs [--root <repo-root>] [--force]");
      process.exit(0);
    } else {
      throw new Error(`Unknown option "${arg}"`);
    }
  }
  return { root: resolve(root ?? process.cwd()), force };
}

const program = Effect.gen(function* () {
  const args = yield* Effect.try({
    try: () => parseArgs(process.argv.slice(2)),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });
  const result = yield* Effect.try({
    try: () => writeTrackerConfigFile({ root: args.root, force: args.force }),
    catch: (error) => new Error(error instanceof Error ? error.message : String(error)),
  });
  console.log(
    JSON.stringify(
      {
        ok: true,
        path: result.path,
        created: result.created,
        provider: result.config.provider,
        cli: result.config.cli,
        minVersion: result.config.minVersion,
        labels: result.config.labels,
      },
      null,
      2,
    ),
  );
});

Effect.runPromise(program).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
