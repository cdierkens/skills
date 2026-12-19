import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { isPromotedBucket } from "./buckets";

export type SkillTree = "skills" | "drafts" | "deprecated";

export type SkillRecord = {
  tree: SkillTree;
  bucket: string | undefined;
  id: string;
  dir: string;
  skillFile: string;
  raw: string;
};

export type ValidationIssue = {
  path: string;
  message: string;
};

export type DiscoveryResult = {
  records: Array<SkillRecord>;
  invalidPaths: Array<ValidationIssue>;
};

export function discoverSkills(repoRoot: string): DiscoveryResult {
  const root = resolve(repoRoot);
  const records: Array<SkillRecord> = [];
  const invalidPaths: Array<ValidationIssue> = [];

  for (const tree of ["skills", "drafts", "deprecated"] as const) {
    const treeRoot = join(root, tree);
    if (!existsSync(treeRoot) || !statSync(treeRoot).isDirectory()) continue;
    for (const skillFile of findSkillFiles(treeRoot)) {
      const rel = relative(root, skillFile).split(sep);
      const relLabel = relative(root, skillFile);
      const raw = readFileSync(skillFile, "utf8");
      if (tree === "skills") {
        if (rel.length !== 4 || rel[3] !== "SKILL.md") {
          invalidPaths.push({
            path: relLabel,
            message: "expected skills/<bucket>/<id>/SKILL.md",
          });
          continue;
        }
        const bucket = rel[1];
        const id = rel[2];
        if (!bucket || !id) {
          invalidPaths.push({ path: relLabel, message: "missing bucket or skill ID" });
          continue;
        }
        records.push({
          tree,
          bucket,
          id,
          dir: join(treeRoot, bucket, id),
          skillFile,
          raw,
        });
      } else {
        if (rel.length !== 3 || rel[2] !== "SKILL.md") {
          invalidPaths.push({
            path: relLabel,
            message: `expected ${tree}/<id>/SKILL.md`,
          });
          continue;
        }
        const id = rel[1];
        if (!id) {
          invalidPaths.push({ path: relLabel, message: "missing skill ID" });
          continue;
        }
        records.push({
          tree,
          bucket: undefined,
          id,
          dir: join(treeRoot, id),
          skillFile,
          raw,
        });
      }
    }
  }

  records.sort((left, right) => {
    const leftKey = `${left.tree}:${left.bucket ?? ""}:${left.id}`;
    const rightKey = `${right.tree}:${right.bucket ?? ""}:${right.id}`;
    return leftKey.localeCompare(rightKey);
  });

  return { records, invalidPaths };
}

export function getShippedSkills(repoRoot: string): Array<SkillRecord> {
  return discoverSkills(repoRoot)
    .records.filter(
      (record) =>
        record.tree === "skills" &&
        record.bucket !== undefined &&
        isPromotedBucket(record.bucket),
    )
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function findSkillFiles(dir: string): Array<string> {
  const files: Array<string> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findSkillFiles(full));
    } else if (entry.isFile() && entry.name === "SKILL.md") {
      files.push(full);
    }
  }
  return files.sort();
}
