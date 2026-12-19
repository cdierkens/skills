import { Effect, FileSystem, Path, type PlatformError } from "effect";
import { build } from "tsdown";

import type { ValidationIssue } from "./discovery";

import { BuildError, errorMessage } from "./errors";
import { collectScriptMappings } from "./script-mapping";

export interface BuildResult {
  built: string[];
  issues: ValidationIssue[];
}

export function buildSkillScripts(
  repoRoot: string,
): Effect.Effect<
  BuildResult,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const { issues, mappings } = yield* collectScriptMappings(root);
    const built: string[] = [];

    for (const mapping of mappings) {
      const skillDir =
        mapping.tree === "skills"
          ? path.join(root, "skills", mapping.bucket ?? "", mapping.id)
          : path.join(root, "drafts", mapping.id);
      const skillExists = yield* fs.exists(path.join(skillDir, "SKILL.md"));
      if (!skillExists) {
        issues.push({
          message: `no matching skill directory ${path.relative(root, skillDir)}`,
          path: mapping.relativeSource,
        });
        continue;
      }

      yield* fs.makeDirectory(path.dirname(mapping.bundlePath), {
        recursive: true,
      });
      const outcome = yield* Effect.tryPromise({
        catch: (error) => new BuildError({ message: errorMessage(error) }),
        try: async () => {
          await build({
            banner: `// GENERATED from ${mapping.relativeSource}. Do not edit by hand.\n`,
            clean: false,
            config: false,
            cwd: root,
            deps: { alwaysBundle: [/.*/], onlyBundle: false },
            dts: false,
            entry: { [mapping.name]: mapping.sourcePath },
            fixedExtension: true,
            format: ["esm"],
            logLevel: "warn",
            minify: true,
            outDir: path.dirname(mapping.bundlePath),
            platform: "node",
            sourcemap: false,
            target: "node22",
          });
        },
      }).pipe(
        Effect.map(() => ({ message: "", ok: true as const })),
        Effect.catch((error) =>
          Effect.succeed({ message: error.message, ok: false as const }),
        ),
      );

      if (!outcome.ok) {
        issues.push({
          message: `build failed: ${outcome.message}`,
          path: mapping.relativeSource,
        });
        continue;
      }
      built.push(mapping.relativeBundle);
    }

    return { built, issues };
  });
}
