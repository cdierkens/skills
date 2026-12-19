import { Effect, FileSystem, Path, type PlatformError } from "effect";

import type { ValidationIssue } from "./discovery";

import { isPromotedBucket } from "./buckets";

export interface ScriptMapping {
  bucket: string | undefined;
  bundlePath: string;
  id: string;
  name: string;
  relativeBundle: string;
  relativeSource: string;
  sourcePath: string;
  tree: "drafts" | "skills";
}

export interface ScriptMappingResult {
  issues: ValidationIssue[];
  mappings: ScriptMapping[];
}

export function collectScriptMappings(
  repoRoot: string,
): Effect.Effect<
  ScriptMappingResult,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const scriptsRoot = path.join(root, "src", "skill-scripts");
    const mappings: ScriptMapping[] = [];
    const issues: ValidationIssue[] = [];
    const scriptsRootExists = yield* fs.exists(scriptsRoot);
    if (!scriptsRootExists) return { issues, mappings };

    const findTypescriptFiles = (
      dir: string,
    ): Effect.Effect<
      string[],
      PlatformError.PlatformError,
      FileSystem.FileSystem | Path.Path
    > =>
      Effect.gen(function* () {
        const entries = yield* fs.readDirectoryEntries(dir);
        const files: string[] = [];
        const sorted = [...entries].sort((left, right) =>
          left.name.localeCompare(right.name),
        );
        for (const entry of sorted) {
          if (entry.name.startsWith(".") || entry.name === "node_modules") {
            continue;
          }
          const full = path.join(dir, entry.name);
          if (entry.type === "Directory") {
            files.push(...(yield* findTypescriptFiles(full)));
          } else if (entry.type === "File" && entry.name.endsWith(".ts")) {
            files.push(full);
          }
        }
        return files;
      });

    for (const sourcePath of yield* findTypescriptFiles(scriptsRoot)) {
      const rel = path.relative(scriptsRoot, sourcePath).split(path.sep);
      const relSource = path.relative(root, sourcePath);
      const fileName = rel[rel.length - 1] ?? "";
      if (fileName.endsWith(".test.ts") || fileName.endsWith(".d.ts")) continue;
      if (!fileName.endsWith(".ts")) continue;

      if (rel.length !== 3) {
        issues.push({
          message:
            "expected src/skill-scripts/<bucket>/<id>/<name>.ts or src/skill-scripts/drafts/<id>/<name>.ts",
          path: relSource,
        });
        continue;
      }

      const first = rel[0];
      const id = rel[1];
      const name = path.basename(fileName, ".ts");
      if (!first || !id || !name) {
        issues.push({ message: "invalid script source path", path: relSource });
        continue;
      }

      if (first === "drafts") {
        const skillDir = path.join(root, "drafts", id);
        const bundlePath = path.join(skillDir, "scripts", `${name}.mjs`);
        mappings.push({
          bucket: undefined,
          bundlePath,
          id,
          name,
          relativeBundle: path.relative(root, bundlePath),
          relativeSource: relSource,
          sourcePath,
          tree: "drafts",
        });
        continue;
      }

      if (!isPromotedBucket(first)) {
        issues.push({
          message: `unknown skill tree or bucket "${first}" (deprecated skills do not keep source here)`,
          path: relSource,
        });
        continue;
      }

      const skillDir = path.join(root, "skills", first, id);
      const bundlePath = path.join(skillDir, "scripts", `${name}.mjs`);
      mappings.push({
        bucket: first,
        bundlePath,
        id,
        name,
        relativeBundle: path.relative(root, bundlePath),
        relativeSource: relSource,
        sourcePath,
        tree: "skills",
      });
    }

    mappings.sort((left, right) =>
      left.relativeSource.localeCompare(right.relativeSource),
    );
    return { issues, mappings };
  });
}
