import { Effect, FileSystem, Path, type PlatformError } from "effect";

import { isPromotedBucket } from "./buckets";

export interface DiscoveryResult {
  invalidPaths: ValidationIssue[];
  records: SkillRecord[];
}

export interface SkillRecord {
  bucket: string | undefined;
  dir: string;
  id: string;
  raw: string;
  skillFile: string;
  tree: SkillTree;
}

export type SkillTree = "deprecated" | "drafts" | "skills";

export interface ValidationIssue {
  message: string;
  path: string;
}

export function discoverSkills(
  repoRoot: string,
): Effect.Effect<
  DiscoveryResult,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const records: SkillRecord[] = [];
    const invalidPaths: ValidationIssue[] = [];

    const findSkillFiles = (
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
            files.push(...(yield* findSkillFiles(full)));
          } else if (entry.type === "File" && entry.name === "SKILL.md") {
            files.push(full);
          }
        }
        return files;
      });

    for (const tree of ["deprecated", "drafts", "skills"] as const) {
      const treeRoot = path.join(root, tree);
      const treeExists = yield* fs.exists(treeRoot);
      if (!treeExists) continue;
      const treeInfo = yield* fs.stat(treeRoot);
      if (treeInfo.type !== "Directory") continue;
      for (const skillFile of yield* findSkillFiles(treeRoot)) {
        const rel = path.relative(root, skillFile).split(path.sep);
        const relLabel = path.relative(root, skillFile);
        const raw = yield* fs.readFileString(skillFile);
        if (tree === "skills") {
          if (rel.length !== 4 || rel[3] !== "SKILL.md") {
            invalidPaths.push({
              message: "expected skills/<bucket>/<id>/SKILL.md",
              path: relLabel,
            });
            continue;
          }
          const bucket = rel[1];
          const id = rel[2];
          if (!bucket || !id) {
            invalidPaths.push({
              message: "missing bucket or skill ID",
              path: relLabel,
            });
            continue;
          }
          records.push({
            bucket,
            dir: path.join(treeRoot, bucket, id),
            id,
            raw,
            skillFile,
            tree,
          });
        } else {
          if (rel.length !== 3 || rel[2] !== "SKILL.md") {
            invalidPaths.push({
              message: `expected ${tree}/<id>/SKILL.md`,
              path: relLabel,
            });
            continue;
          }
          const id = rel[1];
          if (!id) {
            invalidPaths.push({
              message: "missing skill ID",
              path: relLabel,
            });
            continue;
          }
          records.push({
            bucket: undefined,
            dir: path.join(treeRoot, id),
            id,
            raw,
            skillFile,
            tree,
          });
        }
      }
    }

    records.sort((left, right) => {
      const leftKey = `${left.tree}:${left.bucket ?? ""}:${left.id}`;
      const rightKey = `${right.tree}:${right.bucket ?? ""}:${right.id}`;
      return leftKey.localeCompare(rightKey);
    });

    return { invalidPaths, records };
  });
}

export function getShippedSkills(
  repoRoot: string,
): Effect.Effect<
  SkillRecord[],
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return discoverSkills(repoRoot).pipe(
    Effect.map(({ records }) =>
      records
        .filter(
          (record) =>
            record.tree === "skills" &&
            record.bucket !== undefined &&
            isPromotedBucket(record.bucket),
        )
        .sort((left, right) => left.id.localeCompare(right.id)),
    ),
  );
}
