import { Effect, FileSystem, Path, type PlatformError } from "effect";

import { discoverSkills } from "./discovery";
import { CatalogError, CliError, type FrontmatterError } from "./errors";
import { type ListedSkill, listSkills } from "./list";

export const catalogEndMarker = "<!-- skill-catalog:end -->";
export const catalogStartMarker = "<!-- skill-catalog:start -->";

const siteDataRelativePath = "site/src/generated/skills.json";

export type CatalogMode = "check" | "write";

export interface CatalogResult {
  drift: string[];
  mode: CatalogMode;
  skillsCount: number;
}

const compareText = (left: string, right: string): number => {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
};

export function parseCatalogArgs(
  args: readonly string[],
): Effect.Effect<CatalogMode, CliError> {
  return Effect.gen(function* () {
    if (args.length !== 1) {
      return yield* Effect.fail(
        new CliError({
          message: "catalog requires exactly one option: --write or --check",
        }),
      );
    }
    const arg = args[0];
    if (arg === "--write") return "write";
    if (arg === "--check") return "check";
    return yield* Effect.fail(
      new CliError({
        message: `Unknown catalog option "${arg ?? ""}". Use --write or --check.`,
      }),
    );
  });
}

export function renderCatalogMarkdown(
  skills: readonly ListedSkill[],
): string {
  const lines = [
    "| ID | Bucket | Invocation | Description |",
    "| --- | --- | --- | --- |",
  ];
  for (const skill of sortCatalogSkills(skills)) {
    const description = skill.description
      .replace(/\|/g, "\\|")
      .replace(/\n/g, " ");
    lines.push(
      `| [\`${skill.id}\`](${skill.path}) | \`${skill.bucket}\` | ${skill.invocation} | ${description} |`,
    );
  }
  return lines.join("\n");
}

export function renderCatalogSiteData(
  skills: readonly ListedSkill[],
  deprecatedCount: number,
): string {
  const entries = sortCatalogSkills(skills).map((skill) => ({
    bucket: skill.bucket,
    description: skill.description,
    id: skill.id,
    invocation: skill.invocation,
    path: skill.path,
  }));
  return `${JSON.stringify({ deprecatedCount, skills: entries }, null, 2)}\n`;
}

export function runCatalog(
  repoRoot: string,
  mode: CatalogMode,
): Effect.Effect<
  CatalogResult,
  CatalogError | FrontmatterError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const readmePath = path.join(root, "README.md");
    const siteDataPath = path.join(root, ...siteDataRelativePath.split("/"));
    const skills = yield* listSkills(root);
    const discovery = yield* discoverSkills(root);
    const deprecatedCount = discovery.records.filter(
      (record) => record.tree === "deprecated",
    ).length;
    const readme = yield* fs.readFileString(readmePath);
    const expectedReadme = yield* updateCatalogReadme(readme, skills);
    const expectedSiteData = renderCatalogSiteData(skills, deprecatedCount);

    if (mode === "write") {
      yield* fs.makeDirectory(path.dirname(siteDataPath), { recursive: true });
      yield* fs.writeFileString(readmePath, expectedReadme);
      yield* fs.writeFileString(siteDataPath, expectedSiteData);
      return { drift: [], mode, skillsCount: skills.length };
    }

    const drift: string[] = [];
    if (readme !== expectedReadme) {
      drift.push(
        "README.md catalog block is out of date; run pnpm dev catalog --write.",
      );
    }
    const siteExists = yield* fs.exists(siteDataPath);
    if (!siteExists) {
      drift.push(
        `${siteDataRelativePath} is missing; run pnpm dev catalog --write.`,
      );
    } else {
      const siteData = yield* fs.readFileString(siteDataPath);
      if (siteData !== expectedSiteData) {
        drift.push(
          `${siteDataRelativePath} is out of date; run pnpm dev catalog --write.`,
        );
      }
    }
    return { drift, mode, skillsCount: skills.length };
  });
}

export function sortCatalogSkills(
  skills: readonly ListedSkill[],
): ListedSkill[] {
  return [...skills].sort(
    (left, right) =>
      compareText(left.bucket, right.bucket) || compareText(left.id, right.id),
  );
}

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  let index = 0;
  while (index <= text.length) {
    const found = text.indexOf(needle, index);
    if (found === -1) return count;
    count += 1;
    index = found + needle.length;
  }
  return count;
}

function markerError(detail: string): CatalogError {
  return new CatalogError({
    message: `README.md must contain exactly one ${catalogStartMarker} and one ${catalogEndMarker} in that order (${detail}).`,
  });
}

function updateCatalogReadme(
  readme: string,
  skills: readonly ListedSkill[],
): Effect.Effect<string, CatalogError> {
  return Effect.gen(function* () {
    const startCount = countOccurrences(readme, catalogStartMarker);
    const endCount = countOccurrences(readme, catalogEndMarker);
    if (startCount !== 1 || endCount !== 1) {
      return yield* Effect.fail(
        markerError(
          `found ${startCount} start marker(s) and ${endCount} end marker(s)`,
        ),
      );
    }
    const startIndex = readme.indexOf(catalogStartMarker);
    const endIndex = readme.indexOf(catalogEndMarker);
    if (startIndex > endIndex) {
      return yield* Effect.fail(
        markerError("end marker appears before start marker"),
      );
    }
    const block = `${catalogStartMarker}\n${renderCatalogMarkdown(skills)}\n${catalogEndMarker}`;
    return (
      readme.slice(0, startIndex) +
      block +
      readme.slice(endIndex + catalogEndMarker.length)
    );
  });
}
