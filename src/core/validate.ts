import { Effect, FileSystem, Path, type PlatformError, Schema } from "effect";

import { isPromotedBucket, skillIdPattern } from "./buckets";
import { isInside, resolvePathWithSymlinks } from "./canonical-path";
import { ScenarioFileSchema } from "./contracts/evals";
import {
  discoverSkills,
  type SkillRecord,
  type ValidationIssue,
} from "./discovery";
import { errorMessage, firstLine } from "./errors";
import { parseFrontmatter } from "./frontmatter";
import { collectScriptMappings, type ScriptMapping } from "./script-mapping";

export interface ValidationResult {
  deprecated: number;
  drafts: number;
  issues: ValidationIssue[];
  ok: boolean;
  skills: number;
}

export function validateRepo(
  repoRoot: string,
): Effect.Effect<
  ValidationResult,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(repoRoot);
    const issues: ValidationIssue[] = [];
    const addIssue = (issuePath: string, message: string) => {
      issues.push({ message, path: issuePath });
    };

    const discovery = yield* discoverSkills(root);
    for (const invalid of discovery.invalidPaths) {
      issues.push(invalid);
    }

    const mappingResult = yield* collectScriptMappings(root);
    for (const issue of mappingResult.issues) {
      issues.push(issue);
    }
    const mappingByBundle = new Map<string, ScriptMapping>(
      mappingResult.mappings.map((mapping) => [
        path.resolve(mapping.bundlePath),
        mapping,
      ]),
    );

    const seenIds = new Map<string, string>();
    const counts = { deprecated: 0, drafts: 0, skills: 0 };

    for (const record of discovery.records) {
      counts[record.tree] += 1;
      const skillFileRel = path.relative(root, record.skillFile);
      const firstWithId = seenIds.get(record.id);
      if (firstWithId !== undefined) {
        addIssue(
          skillFileRel,
          `duplicate skill ID "${record.id}" (also used by ${firstWithId})`,
        );
      } else {
        seenIds.set(record.id, skillFileRel);
      }

      const parsed = yield* parseFrontmatter(record.raw).pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) =>
          Effect.succeed({ error: error.message, ok: false as const }),
        ),
      );
      if (!parsed.ok) {
        addIssue(skillFileRel, parsed.error);
        continue;
      }
      const { body, data } = parsed.value;

      if (record.id.length > 64 || !skillIdPattern.test(record.id)) {
        addIssue(
          skillFileRel,
          `skill directory "${record.id}" must be lowercase kebab-case and at most 64 characters`,
        );
      }
      if (data.name !== record.id) {
        addIssue(
          skillFileRel,
          `frontmatter name "${data.name}" must match directory name "${record.id}"`,
        );
      }
      if (data.description.length > 1024) {
        addIssue(
          skillFileRel,
          `description must be at most 1024 characters (got ${data.description.length})`,
        );
      }
      if (/<[A-Za-z][^>]*>/.test(data.description)) {
        addIssue(skillFileRel, "description must not contain XML tags");
      }

      const lineCount = record.raw.replace(/\r?\n$/, "").split(/\r?\n/).length;
      if (lineCount > 500) {
        addIssue(
          skillFileRel,
          `SKILL.md must be at most 500 lines (got ${lineCount})`,
        );
      }

      if (record.tree === "skills") {
        if (record.bucket === undefined || !isPromotedBucket(record.bucket)) {
          addIssue(
            skillFileRel,
            `unknown bucket "${record.bucket ?? ""}" under skills/`,
          );
        } else {
          yield* validateShippedSkill({
            addIssue,
            body,
            fs,
            mappingByBundle,
            path,
            record,
            root,
            skillFileRel,
          });
        }
      }
    }

    for (const mapping of mappingResult.mappings) {
      const expectedSkillDir =
        mapping.tree === "skills"
          ? path.join(root, "skills", mapping.bucket ?? "", mapping.id)
          : path.join(root, "drafts", mapping.id);
      const skillExists = yield* fs.exists(
        path.join(expectedSkillDir, "SKILL.md"),
      );
      if (!skillExists) {
        addIssue(
          mapping.relativeSource,
          `script source has no matching skill directory (${path.relative(root, expectedSkillDir)})`,
        );
      }
      const bundleExists = yield* fs.exists(mapping.bundlePath);
      if (!bundleExists) {
        addIssue(
          mapping.relativeSource,
          `missing generated bundle ${mapping.relativeBundle}; run pnpm dev build`,
        );
      }
    }

    for (const record of discovery.records) {
      if (record.tree === "deprecated") continue;
      const scriptsDir = path.join(record.dir, "scripts");
      const scriptsExist = yield* fs.exists(scriptsDir);
      if (!scriptsExist) continue;
      const scriptsInfo = yield* fs.stat(scriptsDir);
      if (scriptsInfo.type !== "Directory") continue;
      const scriptsRel = path.relative(root, scriptsDir);
      for (const entry of yield* fs.readDirectoryEntries(scriptsDir)) {
        if (entry.type !== "File") continue;
        if (entry.name.endsWith(".mjs")) {
          const bundlePath = path.resolve(scriptsDir, entry.name);
          if (!mappingByBundle.has(bundlePath)) {
            addIssue(
              path.join(scriptsRel, entry.name),
              "generated bundle has no matching source in src/skill-scripts/",
            );
          }
        } else if (entry.name.endsWith(".ts")) {
          addIssue(
            path.join(scriptsRel, entry.name),
            "TypeScript source belongs in src/skill-scripts/, not inside the skill folder",
          );
        }
      }
    }

    return {
      deprecated: counts.deprecated,
      drafts: counts.drafts,
      issues,
      ok: issues.length === 0,
      skills: counts.skills,
    };
  });
}

function checkMarkdownLinks(options: {
  addIssue: (issuePath: string, message: string) => void;
  body: string;
  fs: FileSystem.FileSystem;
  path: Path.Path;
  skillDir: string;
  skillFileRel: string;
}): Effect.Effect<void, PlatformError.PlatformError> {
  const { addIssue, body, fs, path, skillDir, skillFileRel } = options;
  return Effect.gen(function* () {
    const text = body
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`[^`\n]*`/g, "");
    const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g;
    const root = path.resolve(skillDir);
    const rootPrefix = `${root}${path.sep}`;
    for (const match of text.matchAll(linkPattern)) {
      const rawTarget = (match[1] ?? "").trim();
      if (
        rawTarget === "" ||
        rawTarget.startsWith("#") ||
        /^(https?:|mailto:|tel:|data:)/i.test(rawTarget)
      ) {
        continue;
      }
      let target = rawTarget.replace(/^<|>$/g, "");
      const titleIndex = target.search(/\s+["']/);
      if (titleIndex >= 0) target = target.slice(0, titleIndex);
      target = target.split("#")[0]?.split("?")[0] ?? "";
      if (target === "") continue;
      target = yield* Effect.try({
        catch: (error) => errorMessage(error),
        try: () => decodeURIComponent(target),
      }).pipe(Effect.catch(() => Effect.succeed(target)));
      const resolved = path.resolve(skillDir, target);
      if (resolved !== root && !resolved.startsWith(rootPrefix)) {
        addIssue(
          skillFileRel,
          `link "${rawTarget}" escapes the skill folder`,
        );
        continue;
      }
      const exists = yield* fs.exists(resolved);
      if (!exists) {
        addIssue(
          skillFileRel,
          `link "${rawTarget}" does not resolve to a file in the skill folder`,
        );
      }
    }
  });
}

function validateScenarios(options: {
  addIssue: (issuePath: string, message: string) => void;
  fs: FileSystem.FileSystem;
  path: Path.Path;
  root: string;
  skillId: string;
}): Effect.Effect<
  void,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  const { addIssue, fs, path, root, skillId } = options;
  return Effect.gen(function* () {
    const evalPath = path.join(root, "evals", skillId, "scenarios.json");
    const evalRel = path.relative(root, evalPath);
    const exists = yield* fs.exists(evalPath);
    if (!exists) {
      addIssue(evalRel, "missing eval scenarios; promoted skills need at least 3");
      return;
    }
    const raw = yield* fs.readFileString(evalPath);
    const decoded = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(ScenarioFileSchema),
    )(raw).pipe(
      Effect.map((value) => ({ ok: true as const, value })),
      Effect.catch((error) =>
        Effect.succeed({ message: firstLine(errorMessage(error)), ok: false as const }),
      ),
    );
    if (!decoded.ok) {
      addIssue(evalRel, `invalid scenarios.json: ${decoded.message}`);
      return;
    }
    if (decoded.value.skill !== skillId) {
      addIssue(
        evalRel,
        `scenarios skill "${decoded.value.skill}" must match skill ID "${skillId}"`,
      );
    }
    if (decoded.value.scenarios.length < 3) {
      addIssue(
        evalRel,
        `at least 3 scenarios required (got ${decoded.value.scenarios.length})`,
      );
    }
    const seenScenarioIds = new Set<string>();
    const rootReal = yield* fs.realPath(root);
    const fixturesRoot = path.join(rootReal, "evals", skillId, "fixtures");
    for (const scenario of decoded.value.scenarios) {
      if (seenScenarioIds.has(scenario.id)) {
        addIssue(evalRel, `duplicate scenario id "${scenario.id}"`);
      }
      seenScenarioIds.add(scenario.id);
      if (scenario.skill !== skillId) {
        addIssue(
          evalRel,
          `scenario "${scenario.id}" skill "${scenario.skill}" must match "${skillId}"`,
        );
      }
      if (scenario.title.trim() === "") {
        addIssue(evalRel, `scenario "${scenario.id}" must have a title`);
      }
      if (scenario.prompt.trim() === "") {
        addIssue(evalRel, `scenario "${scenario.id}" must have a prompt`);
      }
      if (scenario.rubric.length === 0) {
        addIssue(evalRel, `scenario "${scenario.id}" must have at least one rubric item`);
      }
      const rubricIds = new Set<string>();
      for (const item of scenario.rubric) {
        if (rubricIds.has(item.id)) {
          addIssue(
            evalRel,
            `scenario "${scenario.id}" has duplicate rubric id "${item.id}"`,
          );
        }
        rubricIds.add(item.id);
      }
      if (scenario.fixture !== undefined) {
        const fixtureFull = path.resolve(rootReal, scenario.fixture);
        const resolved = yield* resolvePathWithSymlinks(
          rootReal,
          scenario.fixture,
          true,
        );
        if (
          path.isAbsolute(scenario.fixture) ||
          scenario.fixture.includes("\\") ||
          resolved.issue !== null ||
          resolved.path !== fixtureFull ||
          !isInside(resolved.path, fixturesRoot, path)
        ) {
          addIssue(
            evalRel,
            `scenario "${scenario.id}" fixture "${scenario.fixture}" must stay inside evals/${skillId}/fixtures without a symlink redirect`,
          );
        } else {
          const fixtureExists = yield* fs.exists(resolved.path);
          if (!fixtureExists) {
            addIssue(
              evalRel,
              `scenario "${scenario.id}" fixture "${scenario.fixture}" does not exist`,
            );
          } else {
            const fixtureStat = yield* fs.stat(resolved.path);
            if (
              fixtureStat.type !== "File" &&
              fixtureStat.type !== "Directory"
            ) {
              addIssue(
                evalRel,
                `scenario "${scenario.id}" fixture "${scenario.fixture}" is not a file or directory`,
              );
            }
          }
        }
      }
    }
  });
}

function validateShippedSkill(options: {
  addIssue: (issuePath: string, message: string) => void;
  body: string;
  fs: FileSystem.FileSystem;
  mappingByBundle: Map<string, ScriptMapping>;
  path: Path.Path;
  record: SkillRecord;
  root: string;
  skillFileRel: string;
}): Effect.Effect<
  void,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  const { addIssue, body, fs, mappingByBundle, path, record, root, skillFileRel } =
    options;
  return Effect.gen(function* () {
    yield* checkMarkdownLinks({
      addIssue,
      body,
      fs,
      path,
      skillDir: record.dir,
      skillFileRel,
    });

    const scriptRefs = new Set(
      body.match(/\bscripts\/[A-Za-z0-9._-]+\.mjs\b/g) ?? [],
    );
    for (const ref of scriptRefs) {
      const scriptPath = path.resolve(record.dir, ref);
      const scriptsRoot = `${path.resolve(record.dir, "scripts")}${path.sep}`;
      if (!scriptPath.startsWith(scriptsRoot)) {
        addIssue(
          skillFileRel,
          `script reference "${ref}" must stay inside scripts/`,
        );
        continue;
      }
      const exists = yield* fs.exists(scriptPath);
      if (!exists) {
        addIssue(skillFileRel, `referenced script "${ref}" does not exist`);
        continue;
      }
      const info = yield* fs.stat(scriptPath);
      if (info.type !== "File") {
        addIssue(skillFileRel, `referenced script "${ref}" does not exist`);
        continue;
      }
      if (!mappingByBundle.has(scriptPath)) {
        addIssue(
          skillFileRel,
          `referenced script "${ref}" has no source in src/skill-scripts/`,
        );
      }
    }

    yield* validateScenarios({ addIssue, fs, path, root, skillId: record.id });
  });
}
