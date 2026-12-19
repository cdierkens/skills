import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { build } from "tsdown";
import { collectScriptMappings } from "./script-mapping";
import type { ValidationIssue } from "./discovery";

export type BuildResult = {
  built: Array<string>;
  issues: Array<ValidationIssue>;
};

export function buildSkillScripts(repoRoot: string): Effect.Effect<BuildResult> {
  return Effect.gen(function* () {
    const root = resolve(repoRoot);
    const { mappings, issues } = collectScriptMappings(root);
    const built: Array<string> = [];

    for (const mapping of mappings) {
      const skillDir =
        mapping.tree === "skills"
          ? join(root, "skills", mapping.bucket ?? "", mapping.id)
          : join(root, "drafts", mapping.id);
      if (!existsSync(join(skillDir, "SKILL.md"))) {
        issues.push({
          path: mapping.relativeSource,
          message: `no matching skill directory ${relative(root, skillDir)}`,
        });
        continue;
      }

      const outcome = yield* Effect.promise(async () => {
        try {
          mkdirSync(dirname(mapping.bundlePath), { recursive: true });
          await build({
            cwd: root,
            config: false,
            entry: { [mapping.name]: mapping.sourcePath },
            outDir: dirname(mapping.bundlePath),
            format: ["esm"],
            platform: "node",
            target: "node22",
            fixedExtension: true,
            clean: false,
            dts: false,
            sourcemap: false,
            minify: true,
            logLevel: "warn",
            deps: { alwaysBundle: [/.*/], onlyBundle: false },
            banner: `// GENERATED from ${mapping.relativeSource}. Do not edit by hand.\n`,
          });
          return { ok: true as const };
        } catch (error) {
          return {
            ok: false as const,
            message: error instanceof Error ? error.message : String(error),
          };
        }
      });

      if (!outcome.ok) {
        issues.push({
          path: mapping.relativeSource,
          message: `build failed: ${outcome.message}`,
        });
        continue;
      }
      built.push(mapping.relativeBundle);
    }

    return { built, issues };
  });
}
