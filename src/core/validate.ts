import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { Effect, Schema } from "effect";
import { isPromotedBucket, skillIdPattern } from "./buckets";
import { ScenarioFileSchema } from "./contracts/evals";
import { discoverSkills, type SkillRecord, type ValidationIssue } from "./discovery";
import { parseFrontmatter } from "./frontmatter";
import { collectScriptMappings } from "./script-mapping";

export type ValidationResult = {
  skills: number;
  drafts: number;
  deprecated: number;
  issues: Array<ValidationIssue>;
  ok: boolean;
};

export function validateRepo(repoRoot: string): Effect.Effect<ValidationResult> {
  return Effect.sync(() => validateRepoSync(resolve(repoRoot)));
}

function validateRepoSync(root: string): ValidationResult {
  const issues: Array<ValidationIssue> = [];
  const addIssue = (path: string, message: string) => {
    issues.push({ path, message });
  };

  const discovery = discoverSkills(root);
  for (const invalid of discovery.invalidPaths) {
    issues.push(invalid);
  }

  const mappingResult = collectScriptMappings(root);
  for (const issue of mappingResult.issues) {
    issues.push(issue);
  }
  const mappingByBundle = new Map(
    mappingResult.mappings.map((mapping) => [resolve(mapping.bundlePath), mapping]),
  );

  const seenIds = new Map<string, string>();
  const counts = { skills: 0, drafts: 0, deprecated: 0 };

  for (const record of discovery.records) {
    counts[record.tree] += 1;
    const skillFileRel = relative(root, record.skillFile);
    const firstWithId = seenIds.get(record.id);
    if (firstWithId !== undefined) {
      addIssue(skillFileRel, `duplicate skill ID "${record.id}" (also used by ${firstWithId})`);
    } else {
      seenIds.set(record.id, skillFileRel);
    }

    const parsed = parseFrontmatter(record.raw);
    if (!parsed.ok) {
      addIssue(skillFileRel, parsed.error);
      continue;
    }
    const { data, body } = parsed;

    if (record.id.length > 64 || !skillIdPattern.test(record.id)) {
      addIssue(skillFileRel, `skill directory "${record.id}" must be lowercase kebab-case and at most 64 characters`);
    }
    if (data.name !== record.id) {
      addIssue(skillFileRel, `frontmatter name "${data.name}" must match directory name "${record.id}"`);
    }
    if (data.description.length > 1024) {
      addIssue(skillFileRel, `description must be at most 1024 characters (got ${data.description.length})`);
    }
    if (/<[A-Za-z][^>]*>/.test(data.description)) {
      addIssue(skillFileRel, "description must not contain XML tags");
    }

    const lineCount = record.raw.replace(/\r?\n$/, "").split(/\r?\n/).length;
    if (lineCount > 500) {
      addIssue(skillFileRel, `SKILL.md must be at most 500 lines (got ${lineCount})`);
    }

    const isPromoted = record.tree === "skills";
    if (isPromoted) {
      if (record.bucket === undefined || !isPromotedBucket(record.bucket)) {
        addIssue(skillFileRel, `unknown bucket "${record.bucket ?? ""}" under skills/`);
      } else {
        validateShippedSkill({
          root,
          record,
          body,
          skillFileRel,
          mappingByBundle,
          addIssue,
        });
      }
    }
  }

  for (const mapping of mappingResult.mappings) {
    const expectedSkillDir =
      mapping.tree === "skills"
        ? join(root, "skills", mapping.bucket ?? "", mapping.id)
        : join(root, "drafts", mapping.id);
    if (!existsSync(join(expectedSkillDir, "SKILL.md"))) {
      addIssue(mapping.relativeSource, `script source has no matching skill directory (${relative(root, expectedSkillDir)})`);
    }
    if (!existsSync(mapping.bundlePath)) {
      addIssue(mapping.relativeSource, `missing generated bundle ${mapping.relativeBundle}; run pnpm dev build`);
    }
  }

  for (const record of discovery.records) {
    if (record.tree === "deprecated") continue;
    const scriptsDir = join(record.dir, "scripts");
    if (!existsSync(scriptsDir) || !statSync(scriptsDir).isDirectory()) continue;
    const scriptsRel = relative(root, scriptsDir);
    for (const entry of readdirSync(scriptsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (entry.name.endsWith(".mjs")) {
        const bundlePath = resolve(scriptsDir, entry.name);
        if (!mappingByBundle.has(bundlePath)) {
          addIssue(join(scriptsRel, entry.name), "generated bundle has no matching source in src/skill-scripts/");
        }
      } else if (entry.name.endsWith(".ts")) {
        addIssue(join(scriptsRel, entry.name), "TypeScript source belongs in src/skill-scripts/, not inside the skill folder");
      }
    }
  }

  return {
    skills: counts.skills,
    drafts: counts.drafts,
    deprecated: counts.deprecated,
    issues,
    ok: issues.length === 0,
  };
}

function validateShippedSkill(options: {
  root: string;
  record: SkillRecord;
  body: string;
  skillFileRel: string;
  mappingByBundle: Map<string, unknown>;
  addIssue: (path: string, message: string) => void;
}): void {
  const { root, record, body, skillFileRel, mappingByBundle, addIssue } = options;
  checkMarkdownLinks(body, record.dir, skillFileRel, addIssue);

  const scriptRefs = new Set(body.match(/\bscripts\/[A-Za-z0-9._-]+\.mjs\b/g) ?? []);
  for (const ref of scriptRefs) {
    const scriptPath = resolve(record.dir, ref);
    const scriptsRoot = resolve(record.dir, "scripts") + sep;
    if (!scriptPath.startsWith(scriptsRoot)) {
      addIssue(skillFileRel, `script reference "${ref}" must stay inside scripts/`);
      continue;
    }
    if (!existsSync(scriptPath) || !statSync(scriptPath).isFile()) {
      addIssue(skillFileRel, `referenced script "${ref}" does not exist`);
      continue;
    }
    if (!mappingByBundle.has(scriptPath)) {
      addIssue(skillFileRel, `referenced script "${ref}" has no source in src/skill-scripts/`);
    }
  }

  validateScenarios(root, record.id, addIssue);
}

function validateScenarios(
  root: string,
  skillId: string,
  addIssue: (path: string, message: string) => void,
): void {
  const evalPath = join(root, "evals", skillId, "scenarios.json");
  const evalRel = relative(root, evalPath);
  if (!existsSync(evalPath)) {
    addIssue(evalRel, "missing eval scenarios; promoted skills need at least 3");
    return;
  }
  let decoded: typeof ScenarioFileSchema.Type;
  try {
    const parsed: unknown = JSON.parse(readFileSync(evalPath, "utf8"));
    decoded = Schema.decodeUnknownSync(ScenarioFileSchema)(parsed);
  } catch (error) {
    addIssue(evalRel, `invalid scenarios.json: ${formatError(error)}`);
    return;
  }
  if (decoded.skill !== skillId) {
    addIssue(evalRel, `scenarios skill "${decoded.skill}" must match skill ID "${skillId}"`);
  }
  if (decoded.scenarios.length < 3) {
    addIssue(evalRel, `at least 3 scenarios required (got ${decoded.scenarios.length})`);
  }
  const seenScenarioIds = new Set<string>();
  for (const scenario of decoded.scenarios) {
    if (seenScenarioIds.has(scenario.id)) {
      addIssue(evalRel, `duplicate scenario id "${scenario.id}"`);
    }
    seenScenarioIds.add(scenario.id);
    if (scenario.skill !== skillId) {
      addIssue(evalRel, `scenario "${scenario.id}" skill "${scenario.skill}" must match "${skillId}"`);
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
        addIssue(evalRel, `scenario "${scenario.id}" has duplicate rubric id "${item.id}"`);
      }
      rubricIds.add(item.id);
    }
  }
}

function checkMarkdownLinks(
  body: string,
  skillDir: string,
  skillFileRel: string,
  addIssue: (path: string, message: string) => void,
): void {
  const text = body.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
  const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g;
  const root = resolve(skillDir);
  const rootPrefix = root + sep;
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
    try {
      target = decodeURIComponent(target);
    } catch {
      // Keep the raw target if decoding fails.
    }
    const resolved = resolve(skillDir, target);
    if (resolved !== root && !resolved.startsWith(rootPrefix)) {
      addIssue(skillFileRel, `link "${rawTarget}" escapes the skill folder`);
      continue;
    }
    if (!existsSync(resolved)) {
      addIssue(skillFileRel, `link "${rawTarget}" does not resolve to a file in the skill folder`);
    }
  }
}

function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return (message.split("\n")[0] ?? message).slice(0, 300);
}
