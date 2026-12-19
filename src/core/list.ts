import { Effect, FileSystem, Path, type PlatformError } from "effect";

import type { FrontmatterError } from "./errors";

import { getShippedSkills } from "./discovery";
import { parseFrontmatter } from "./frontmatter";

export interface ListedSkill {
  bucket: string;
  description: string;
  id: string;
  invocation: "model-invoked" | "user-invoked";
  path: string;
}

export function listSkills(
  repoRoot: string,
): Effect.Effect<
  ListedSkill[],
  FrontmatterError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const records = yield* getShippedSkills(root);
    const skills: ListedSkill[] = [];
    for (const record of records) {
      const parsed = yield* parseFrontmatter(record.raw);
      const disable = parsed.data.disableModelInvocation === true;
      skills.push({
        bucket: record.bucket ?? "",
        description: parsed.data.description,
        id: record.id,
        invocation: disable ? "user-invoked" : "model-invoked",
        path: path.relative(root, record.skillFile),
      });
    }
    return skills;
  });
}

export function renderListJson(skills: readonly ListedSkill[]): string {
  return JSON.stringify(skills, null, 2);
}

export function renderListMarkdown(
  skills: readonly ListedSkill[],
): string {
  const lines = [
    "| ID | Bucket | Invocation | Description |",
    "| --- | --- | --- | --- |",
  ];
  for (const skill of skills) {
    const description = skill.description.replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(
      `| [\`${skill.id}\`](${skill.path}) | \`${skill.bucket}\` | ${skill.invocation} | ${description} |`,
    );
  }
  return lines.join("\n");
}
