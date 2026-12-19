import { relative, resolve } from "node:path";
import { getShippedSkills } from "./discovery";
import { parseFrontmatter } from "./frontmatter";

export type ListedSkill = {
  id: string;
  bucket: string;
  description: string;
  invocation: "user-invoked" | "model-invoked";
  path: string;
};

export function listSkills(repoRoot: string): Array<ListedSkill> {
  const root = resolve(repoRoot);
  return getShippedSkills(root).map((record) => {
    const parsed = parseFrontmatter(record.raw);
    const description = parsed.ok ? parsed.data.description : "";
    const disable = parsed.ok ? parsed.data.disableModelInvocation === true : false;
    return {
      id: record.id,
      bucket: record.bucket ?? "",
      description,
      invocation: disable ? "user-invoked" : "model-invoked",
      path: relative(root, record.skillFile),
    };
  });
}

export function renderListJson(skills: ReadonlyArray<ListedSkill>): string {
  return JSON.stringify(skills, null, 2);
}

export function renderListMarkdown(skills: ReadonlyArray<ListedSkill>): string {
  const lines = [
    "| ID | Bucket | Invocation | Description |",
    "| --- | --- | --- | --- |",
  ];
  for (const skill of skills) {
    const description = skill.description.replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(`| [\`${skill.id}\`](${skill.path}) | \`${skill.bucket}\` | ${skill.invocation} | ${description} |`);
  }
  return lines.join("\n");
}
