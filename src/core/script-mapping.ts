import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { isPromotedBucket } from "./buckets";
import type { ValidationIssue } from "./discovery";

export type ScriptMapping = {
  tree: "skills" | "drafts";
  bucket: string | undefined;
  id: string;
  name: string;
  sourcePath: string;
  bundlePath: string;
  relativeSource: string;
  relativeBundle: string;
};

export type ScriptMappingResult = {
  mappings: Array<ScriptMapping>;
  issues: Array<ValidationIssue>;
};

export function collectScriptMappings(repoRoot: string): ScriptMappingResult {
  const root = resolve(repoRoot);
  const scriptsRoot = join(root, "src", "skill-scripts");
  const mappings: Array<ScriptMapping> = [];
  const issues: Array<ValidationIssue> = [];
  if (!existsSync(scriptsRoot) || !statSync(scriptsRoot).isDirectory()) {
    return { mappings, issues };
  }

  for (const sourcePath of findTypescriptFiles(scriptsRoot)) {
    const rel = relative(scriptsRoot, sourcePath).split(sep);
    const relSource = relative(root, sourcePath);
    const fileName = rel[rel.length - 1] ?? "";
    if (fileName.endsWith(".test.ts") || fileName.endsWith(".d.ts")) continue;
    if (!fileName.endsWith(".ts")) continue;

    if (rel.length !== 3) {
      issues.push({
        path: relSource,
        message: "expected src/skill-scripts/<bucket>/<id>/<name>.ts or src/skill-scripts/drafts/<id>/<name>.ts",
      });
      continue;
    }

    const first = rel[0];
    const id = rel[1];
    const name = basename(fileName, ".ts");
    if (!first || !id || !name) {
      issues.push({ path: relSource, message: "invalid script source path" });
      continue;
    }

    if (first === "drafts") {
      const skillDir = join(root, "drafts", id);
      const bundlePath = join(skillDir, "scripts", `${name}.mjs`);
      mappings.push({
        tree: "drafts",
        bucket: undefined,
        id,
        name,
        sourcePath,
        bundlePath,
        relativeSource: relSource,
        relativeBundle: relative(root, bundlePath),
      });
      continue;
    }

    if (!isPromotedBucket(first)) {
      issues.push({
        path: relSource,
        message: `unknown skill tree or bucket "${first}" (deprecated skills do not keep source here)`,
      });
      continue;
    }

    const skillDir = join(root, "skills", first, id);
    const bundlePath = join(skillDir, "scripts", `${name}.mjs`);
    mappings.push({
      tree: "skills",
      bucket: first,
      id,
      name,
      sourcePath,
      bundlePath,
      relativeSource: relSource,
      relativeBundle: relative(root, bundlePath),
    });
  }

  mappings.sort((left, right) => left.relativeSource.localeCompare(right.relativeSource));
  return { mappings, issues };
}

function findTypescriptFiles(dir: string): Array<string> {
  const files: Array<string> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findTypescriptFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      files.push(full);
    }
  }
  return files.sort();
}
