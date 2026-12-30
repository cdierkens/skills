import { NodeServices } from "@effect/platform-node";
import {
  Console,
  Effect,
  FileSystem,
  Path,
  type PlatformError,
  Schema,
} from "effect";
import { fileURLToPath } from "node:url";

import { isPromotedBucket, skillIdPattern } from "../../../core/buckets";
import { isInside, resolvePathWithSymlinks } from "../../../core/canonical-path";
import { ExperimentSchema, ScenarioFileSchema } from "../../../core/contracts";
import { discoverSkills, type SkillRecord } from "../../../core/discovery";
import { CliError, errorMessage, firstLine } from "../../../core/errors";
import { parseFrontmatter } from "../../../core/frontmatter";
import { runCli } from "../../../core/run-cli";
import {
  collectScriptMappings,
  type ScriptMapping,
} from "../../../core/script-mapping";

export interface AuditCheck {
  evidence?: string;
  id: string;
  status: AuditCheckStatus;
}

export type AuditCheckStatus = "fail" | "not_run" | "pass";
export interface AuditFinding {
  line?: number;
  message: string;
  path: string;
  rule: string;
  severity: AuditSeverity;
}

export interface AuditOptions {
  root: string;
  skillId?: string;
}

export interface AuditResult {
  ok: boolean;
  repositoryFindings: readonly AuditFinding[];
  schemaVersion: 1;
  skills: readonly SkillAudit[];
  summary: AuditSummary;
}

export type AuditSeverity = "critical" | "high" | "low" | "medium";

export interface AuditSummary {
  bySeverity: Record<AuditSeverity, number>;
  checks: number;
  failedChecks: number;
  findings: number;
  notRunChecks: number;
  skills: number;
}

export interface ParsedAuditArgs {
  help: boolean;
  root?: string;
  skillId?: string;
}

export interface SkillAudit {
  bucket: string;
  checks: readonly AuditCheck[];
  findings: readonly AuditFinding[];
  id: string;
  path: string;
}

export class AuditError extends Schema.TaggedError<AuditError>()("AuditError", {
  message: Schema.String,
}) {}

export const auditCheckIds = [
  "layout.path",
  "layout.id",
  "layout.frontmatter",
  "layout.size",
  "layout.structure",
  "layout.links",
  "layout.portability",
  "layout.style",
  "layout.scripts",
  "eval.scenarios",
  "eval.scenario-fields",
  "eval.fixtures",
  "eval.experiments",
  "eval.experiment-design",
  "measurement.report-fields",
  "measurement.report-policy",
] as const;

export type AuditCheckId = (typeof auditCheckIds)[number];

export const auditUsage =
  "Usage: node scripts/audit-skills.mjs [--root <repo-root>] [--skill <id>]";

const allowedFrontmatterKeys = new Set([
  "description",
  "disable-model-invocation",
  "name",
]);

const allowedTopLevelDirectories = new Set(["assets", "references", "scripts"]);

const requiredReportTokens = [
  "schemaVersion",
  "skill",
  "skillVersion",
  "subject",
  "outcome",
  "recommendation",
  "checks",
  "findings",
  "assumptions",
  "openQuestions",
  "uncertainty",
  "humanReview",
  "metrics",
  "evidence",
];

const requiredReportPolicyTokens = [
  "uncalibrated",
  "calibrated",
  "probability",
  "humanReview.required",
];

interface AuditContext {
  mappingByBundle: Map<string, ScriptMapping>;
  mappings: readonly ScriptMapping[];
  root: string;
}

type EntrypointMeta = ImportMeta & { readonly main?: boolean };

export function auditRepo(
  options: AuditOptions,
): Effect.Effect<
  AuditResult,
  AuditError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(options.root);
    const rootExists = yield* fs.exists(root);
    if (!rootExists) {
      return yield* Effect.fail(
        new AuditError({
          message: `Repository root does not exist: ${options.root}`,
        }),
      );
    }
    const skillsRoot = path.join(root, "skills");
    const skillsRootExists = yield* fs.exists(skillsRoot);
    if (!skillsRootExists) {
      return yield* Effect.fail(
        new AuditError({
          message: `No skills/ directory found under ${options.root}`,
        }),
      );
    }

    const discovery = yield* discoverSkills(root);
    const repositoryFindings: AuditFinding[] = [];
    for (const invalid of discovery.invalidPaths) {
      if (!isShippedTreePath(invalid.path, path)) continue;
      repositoryFindings.push(
        makeFinding({
          message: invalid.message,
          path: invalid.path,
          rule: "layout.path",
          severity: "high",
        }),
      );
    }

    const seenIds = new Map<string, string>();
    for (const record of discovery.records) {
      const rel = relativePosix(root, record.skillFile, path);
      const firstWithId = seenIds.get(record.id);
      if (firstWithId !== undefined) {
        repositoryFindings.push(
          makeFinding({
            message: `duplicate skill ID "${record.id}" (also used by ${firstWithId})`,
            path: rel,
            rule: "layout.unique-id",
            severity: "high",
          }),
        );
      } else {
        seenIds.set(record.id, rel);
      }
    }

    const mappingResult = yield* collectScriptMappings(root);
    for (const issue of mappingResult.issues) {
      if (isDraftOrDeprecatedSourcePath(issue.path, path)) continue;
      repositoryFindings.push(
        makeFinding({
          message: issue.message,
          path: issue.path,
          rule: "layout.script-source",
          severity: "high",
        }),
      );
    }

    const knownSkillKeys = new Set(
      discovery.records.map(
        (record) => `${record.tree}:${record.bucket ?? ""}:${record.id}`,
      ),
    );
    const mappingByBundle = new Map<string, ScriptMapping>();
    for (const mapping of mappingResult.mappings) {
      if (mapping.tree === "drafts") continue;
      mappingByBundle.set(path.resolve(mapping.bundlePath), mapping);
      const key = `${mapping.tree}:${mapping.bucket ?? ""}:${mapping.id}`;
      if (!knownSkillKeys.has(key)) {
        repositoryFindings.push(
          makeFinding({
            message: "script source has no matching skill directory",
            path: mapping.relativeSource,
            rule: "layout.scripts",
            severity: "high",
          }),
        );
      }
    }

    const shipped = discovery.records.filter(
      (record) => record.tree === "skills",
    );
    let audited = shipped;
    if (options.skillId !== undefined) {
      const target = options.skillId;
      if (!shipped.some((record) => record.id === target)) {
        const available = shipped
          .map((record) => record.id)
          .sort((left, right) => left.localeCompare(right))
          .join(", ");
        return yield* Effect.fail(
          new AuditError({
            message: `Unknown shipped skill ID "${target}". Available: ${available === "" ? "none" : available}`,
          }),
        );
      }
      audited = shipped.filter((record) => record.id === target);
    }
    const sorted = [...audited].sort((left, right) =>
      left.id.localeCompare(right.id),
    );

    const skills: SkillAudit[] = [];
    for (const record of sorted) {
      skills.push(
        yield* auditSkill(record, {
          mappingByBundle,
          mappings: mappingResult.mappings,
          root,
        }),
      );
    }

    const allFindings = [
      ...repositoryFindings,
      ...skills.flatMap((skill) => [...skill.findings]),
    ];
    const bySeverity: Record<AuditSeverity, number> = {
      critical: 0,
      high: 0,
      low: 0,
      medium: 0,
    };
    for (const item of allFindings) {
      bySeverity[item.severity] += 1;
    }
    const allChecks = skills.flatMap((skill) => [...skill.checks]);
    const failedChecks = allChecks.filter(
      (check) => check.status === "fail",
    ).length;
    const notRunChecks = allChecks.filter(
      (check) => check.status === "not_run",
    ).length;
    return {
      ok:
        allFindings.length === 0 &&
        failedChecks === 0 &&
        notRunChecks === 0,
      repositoryFindings,
      schemaVersion: 1,
      skills,
      summary: {
        bySeverity,
        checks: allChecks.length,
        failedChecks,
        findings: allFindings.length,
        notRunChecks,
        skills: skills.length,
      },
    };
  });
}

export function entrypointMatches(
  entry: string,
  selfUrl: string,
): Effect.Effect<boolean, PlatformError.PlatformError, FileSystem.FileSystem> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const entryPath = yield* fs.realPath(entry);
    const selfPath = yield* fs.realPath(fileURLToPath(selfUrl));
    return entryPath === selfPath;
  });
}

export function parseAuditArgs(
  argv: readonly string[],
): Effect.Effect<ParsedAuditArgs, CliError> {
  return Effect.gen(function* () {
    let root: string | undefined;
    let skillId: string | undefined;
    let help = false;
    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index] ?? "";
      if (arg === "--root") {
        const value = argv[index + 1];
        if (value === undefined || value === "") {
          return yield* Effect.fail(
            new CliError({ message: "--root requires a path" }),
          );
        }
        index += 1;
        root = value;
      } else if (arg.startsWith("--root=")) {
        const value = arg.slice("--root=".length);
        if (value === "") {
          return yield* Effect.fail(
            new CliError({ message: "--root requires a path" }),
          );
        }
        root = value;
      } else if (arg === "--skill") {
        const value = argv[index + 1];
        if (value === undefined || value === "") {
          return yield* Effect.fail(
            new CliError({ message: "--skill requires a skill ID" }),
          );
        }
        if (skillId !== undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--skill may be provided once" }),
          );
        }
        index += 1;
        skillId = value;
      } else if (arg.startsWith("--skill=")) {
        const value = arg.slice("--skill=".length);
        if (value === "") {
          return yield* Effect.fail(
            new CliError({ message: "--skill requires a skill ID" }),
          );
        }
        if (skillId !== undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--skill may be provided once" }),
          );
        }
        skillId = value;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    return {
      help,
      ...(root !== undefined ? { root } : {}),
      ...(skillId !== undefined ? { skillId } : {}),
    };
  });
}

function auditSkill(
  record: SkillRecord,
  context: AuditContext,
): Effect.Effect<
  SkillAudit,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { root } = context;
    const skillFileRel = relativePosix(root, record.skillFile, path);
    const skillDirRel = relativePosix(root, record.dir, path);
    const findings: AuditFinding[] = [];
    const notRun = new Map<string, string>();
    const passEvidence = new Map<string, string>();
    const add = (
      rule: AuditCheckId,
      severity: AuditSeverity,
      pathValue: string,
      message: string,
      line?: number,
    ) => {
      findings.push(
        makeFinding({
          ...(line !== undefined ? { line } : {}),
          message,
          path: pathValue,
          rule,
          severity,
        }),
      );
    };

    if (record.bucket === undefined || !isPromotedBucket(record.bucket)) {
      add(
        "layout.path",
        "high",
        skillFileRel,
        `unknown bucket "${record.bucket ?? ""}" under skills/`,
      );
    }

    if (record.id.length > 64 || !skillIdPattern.test(record.id)) {
      add(
        "layout.id",
        "high",
        skillFileRel,
        `skill directory "${record.id}" must be lowercase kebab-case and at most 64 characters`,
      );
    }

    const parsed = yield* parseFrontmatter(record.raw).pipe(
      Effect.map((value) => ({ ok: true as const, value })),
      Effect.catch((error) =>
        Effect.succeed({ error: error.message, ok: false as const }),
      ),
    );
    if (!parsed.ok) {
      add("layout.frontmatter", "high", skillFileRel, parsed.error);
      notRun.set(
        "layout.id",
        "frontmatter invalid; cannot verify that frontmatter name matches the directory",
      );
    } else {
      const { data } = parsed.value;
      if (data.name !== record.id) {
        add(
          "layout.id",
          "high",
          skillFileRel,
          `frontmatter name "${data.name}" must match directory name "${record.id}"`,
        );
      }
      if (data.description.length > 1024) {
        add(
          "layout.frontmatter",
          "high",
          skillFileRel,
          `description must be at most 1024 characters (got ${data.description.length})`,
        );
      }
      if (/<[A-Za-z][^>]*>/.test(data.description)) {
        add(
          "layout.frontmatter",
          "high",
          skillFileRel,
          "description must not contain XML tags",
        );
      }
      const unknownKeys = parsed.value.keys.filter(
        (key) => !allowedFrontmatterKeys.has(key),
      );
      if (unknownKeys.length > 0) {
        add(
          "layout.frontmatter",
          "medium",
          skillFileRel,
          `frontmatter has unsupported field(s): ${unknownKeys.join(", ")}; only name, description, and disable-model-invocation are allowed`,
        );
      }
    }

    const lineCount = record.raw.replace(/\r?\n$/, "").split(/\r?\n/).length;
    if (lineCount > 500) {
      add(
        "layout.size",
        "high",
        skillFileRel,
        `SKILL.md must be at most 500 lines (got ${lineCount})`,
      );
    }

    const topEntries = [...(yield* fs.readDirectoryEntries(record.dir))].sort(
      (left, right) => left.name.localeCompare(right.name),
    );
    for (const entry of topEntries) {
      const allowed =
        (entry.name === "SKILL.md" && entry.type === "File") ||
        (entry.type === "Directory" &&
          allowedTopLevelDirectories.has(entry.name));
      if (!allowed) {
        add(
          "layout.structure",
          "medium",
          relativePosix(root, path.join(record.dir, entry.name), path),
          `unexpected entry "${entry.name}" in skill folder; only SKILL.md, references/, scripts/, and assets/ are allowed`,
        );
      }
    }

    const referencesDir = path.join(record.dir, "references");
    const referencesExists = yield* fs.exists(referencesDir);
    if (referencesExists) {
      const referencesInfo = yield* fs.stat(referencesDir);
      if (referencesInfo.type === "Directory") {
        const referenceEntries = [
          ...(yield* fs.readDirectoryEntries(referencesDir)),
        ].sort((left, right) => left.name.localeCompare(right.name));
        for (const entry of referenceEntries) {
          if (entry.type === "Directory") {
            add(
              "layout.structure",
              "medium",
              relativePosix(root, path.join(referencesDir, entry.name), path),
              "references must stay one level deep; move nested files directly under references/",
            );
          }
        }
      }
    }

    const allFiles = yield* listFilesRecursive(record.dir);
    const markdownDocs: {
      full: string;
      isSkillFile: boolean;
      rel: string;
      text: string;
    }[] = [];
    for (const full of allFiles) {
      const rel = relativePosix(root, full, path);
      if (full.endsWith(".ts")) {
        add(
          "layout.scripts",
          "high",
          rel,
          "TypeScript source belongs in src/skill-scripts/, not inside the skill folder",
        );
      }
      const isSkillFile =
        path.resolve(full) === path.resolve(record.skillFile);
      if (full.endsWith(".md")) {
        const text = yield* fs.readFileString(full);
        markdownDocs.push({ full, isSkillFile, rel, text });
      }
      const scriptsRoot = path.resolve(path.join(record.dir, "scripts"));
      if (full.startsWith(`${scriptsRoot}${path.sep}`)) {
        const name = path.basename(full);
        if (!name.endsWith(".mjs") && !name.endsWith(".ts")) {
          add(
            "layout.scripts",
            "medium",
            rel,
            `unexpected file in scripts/; only built .mjs bundles belong here`,
          );
        }
      }
    }

    const skillRoot = path.resolve(record.dir);
    const skillPrefix = `${skillRoot}${path.sep}`;
    for (const doc of markdownDocs) {
      const styleMatches = [...doc.text.matchAll(/\u2014/g)];
      const firstStyle = styleMatches[0];
      if (firstStyle !== undefined) {
        add(
          "layout.style",
          "low",
          doc.rel,
          `${styleMatches.length} em dash(es) found; use a period, comma, colon, or parentheses instead`,
          lineNumberAt(doc.text, firstStyle.index ?? 0),
        );
      }
      const portabilityMatch =
        /\/Users\/|\/home\/|\$HOME\b|~\/|[A-Za-z]:\\/.exec(doc.text);
      if (portabilityMatch !== null) {
        add(
          "layout.portability",
          "high",
          doc.rel,
          `contains machine-specific or absolute path "${portabilityMatch[0]}"; use paths relative to the skill directory or the target repository`,
          lineNumberAt(doc.text, portabilityMatch.index),
        );
      }
      const stripped = doc.text
        .replace(/```[\s\S]*?```/g, "")
        .replace(/`[^`\n]*`/g, "");
      const linkPattern = /\[[^\]]*\]\(([^)]+)\)/g;
      for (const match of stripped.matchAll(linkPattern)) {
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
        const resolved = path.resolve(path.dirname(doc.full), target);
        if (resolved !== skillRoot && !resolved.startsWith(skillPrefix)) {
          add(
            "layout.links",
            "high",
            doc.rel,
            `link "${rawTarget}" escapes the skill folder`,
          );
          continue;
        }
        const exists = yield* fs.exists(resolved);
        if (!exists) {
          add(
            "layout.links",
            "high",
            doc.rel,
            `link "${rawTarget}" does not resolve to a file in the skill folder`,
          );
          continue;
        }
        if (doc.isSkillFile) {
          const targetRel = path.relative(skillRoot, resolved);
          const segments = targetRel
            .split(path.sep)
            .filter((segment) => segment !== "");
          if (segments.length > 2) {
            add(
              "layout.links",
              "medium",
              doc.rel,
              `link "${rawTarget}" points deeper than one level below the skill folder; keep references one level deep`,
            );
          }
        }
      }
    }

    yield* checkScripts({
      add,
      allFiles,
      context,
      fs,
      markdownDocs,
      path,
      record,
      root,
    });

    yield* checkEvals({
      add,
      fs,
      notRun,
      passEvidence,
      path,
      record,
      root,
    });

    const combinedText = markdownDocs.map((doc) => doc.text).join("\n");
    const reportSections = collectReportSections(combinedText);
    const hasReportSignal = reportSections.length > 0;
    if (!hasReportSignal) {
      if (/(^|\n)##\s+Handoff\b|\bHand off to\b/.test(combinedText)) {
        add(
          "measurement.report-fields",
          "high",
          skillFileRel,
          "skill hands off work but does not define a structured handoff report under docs/reports/",
        );
        notRun.set(
          "measurement.report-policy",
          "no report contract defined; cannot verify calibration and human-review policy",
        );
      } else {
        const note = "skill does not emit a structured handoff report";
        passEvidence.set("measurement.report-fields", note);
        passEvidence.set("measurement.report-policy", note);
      }
    } else {
      const reportPathPattern = /docs\/reports\/[^\s`)"']*\.report\.json/;
      if (!reportPathPattern.test(combinedText)) {
        add(
          "measurement.report-fields",
          "high",
          skillFileRel,
          "report-emitting skill must name a report path matching docs/reports/<name>.report.json",
        );
      }
      const declaredFields = new Set<string>();
      for (const section of reportSections) {
        for (const field of section.fields) {
          declaredFields.add(field);
        }
      }
      const missingFields = requiredReportTokens.filter(
        (token) => !declaredFields.has(token),
      );
      if (missingFields.length > 0) {
        add(
          "measurement.report-fields",
          "high",
          skillFileRel,
          `report contract is missing field descriptions for: ${missingFields.join(", ")}`,
        );
      }
      const missingPolicy = requiredReportPolicyTokens.filter((token) => {
        if (token === "calibrated") {
          return !/\bcalibrated\b/.test(combinedText);
        }
        return !combinedText.includes(token);
      });
      if (missingPolicy.length > 0) {
        add(
          "measurement.report-policy",
          "high",
          skillFileRel,
          `report contract is missing calibration or human-review policy text: ${missingPolicy.join(", ")}`,
        );
      }
    }

    const checks: AuditCheck[] = [];
    for (const id of auditCheckIds) {
      const ruleFindings = findings.filter((item) => item.rule === id);
      const first = ruleFindings[0];
      if (first !== undefined) {
        checks.push({
          evidence: `${first.path}${first.line !== undefined ? `:${first.line}` : ""}: ${first.message}`,
          id,
          status: "fail",
        });
        continue;
      }
      const notRunReason = notRun.get(id);
      if (notRunReason !== undefined) {
        checks.push({ evidence: notRunReason, id, status: "not_run" });
        continue;
      }
      const passNote = passEvidence.get(id);
      checks.push({
        ...(passNote !== undefined ? { evidence: passNote } : {}),
        id,
        status: "pass",
      });
    }

    return {
      bucket: record.bucket ?? "",
      checks,
      findings,
      id: record.id,
      path: skillDirRel,
    };
  });
}

function checkEvals(options: {
  add: (
    rule: AuditCheckId,
    severity: AuditSeverity,
    pathValue: string,
    message: string,
    line?: number,
  ) => void;
  fs: FileSystem.FileSystem;
  notRun: Map<string, string>;
  passEvidence: Map<string, string>;
  path: Path.Path;
  record: SkillRecord;
  root: string;
}): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  const { add, fs, notRun, passEvidence, path, record, root } = options;
  return Effect.gen(function* () {
    const evalDir = path.join(root, "evals", record.id);
    const scenariosPath = path.join(evalDir, "scenarios.json");
    const scenariosRel = relativePosix(root, scenariosPath, path);
    const scenariosExists = yield* fs.exists(scenariosPath);
    let scenarioIds: Set<string> | undefined;
    if (!scenariosExists) {
      add(
        "eval.scenarios",
        "high",
        scenariosRel,
        "missing eval scenarios; promoted skills need at least 3",
      );
      notRun.set("eval.scenario-fields", "scenarios.json is missing");
      notRun.set("eval.fixtures", "scenarios.json is missing");
    } else {
      const raw = yield* fs.readFileString(scenariosPath);
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(ScenarioFileSchema),
      )(raw).pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) =>
          Effect.succeed({
            message: firstLine(errorMessage(error)),
            ok: false as const,
          }),
        ),
      );
      if (!decoded.ok) {
        add(
          "eval.scenarios",
          "high",
          scenariosRel,
          `invalid scenarios.json: ${decoded.message}`,
        );
        notRun.set(
          "eval.scenario-fields",
          "scenarios.json could not be decoded",
        );
        notRun.set("eval.fixtures", "scenarios.json could not be decoded");
      } else {
        const scenarioFile = decoded.value;
        if (scenarioFile.skill !== record.id) {
          add(
            "eval.scenarios",
            "high",
            scenariosRel,
            `scenarios skill "${scenarioFile.skill}" must match skill ID "${record.id}"`,
          );
        }
        if (scenarioFile.scenarios.length < 3) {
          add(
            "eval.scenarios",
            "high",
            scenariosRel,
            `at least 3 scenarios required (got ${scenarioFile.scenarios.length})`,
          );
        }
        const seenScenarioIds = new Set<string>();
        scenarioIds = new Set<string>();
        for (const scenario of scenarioFile.scenarios) {
          if (seenScenarioIds.has(scenario.id)) {
            add(
              "eval.scenarios",
              "high",
              scenariosRel,
              `duplicate scenario id "${scenario.id}"`,
            );
          }
          seenScenarioIds.add(scenario.id);
          scenarioIds.add(scenario.id);
          if (scenario.skill !== record.id) {
            add(
              "eval.scenarios",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" skill "${scenario.skill}" must match "${record.id}"`,
            );
          }
          if (scenario.title.trim() === "") {
            add(
              "eval.scenario-fields",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" must have a title`,
            );
          }
          if (scenario.prompt.trim() === "") {
            add(
              "eval.scenario-fields",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" must have a prompt`,
            );
          }
          if (scenario.rubric.length === 0) {
            add(
              "eval.scenario-fields",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" must have at least one rubric item`,
            );
          }
          const rubricIds = new Set<string>();
          for (const item of scenario.rubric) {
            if (item.id.trim() === "") {
              add(
                "eval.scenario-fields",
                "medium",
                scenariosRel,
                `scenario "${scenario.id}" has an empty rubric id`,
              );
            }
            if (item.description.trim() === "") {
              add(
                "eval.scenario-fields",
                "medium",
                scenariosRel,
                `scenario "${scenario.id}" rubric item "${item.id}" must have a description`,
              );
            }
            if (rubricIds.has(item.id)) {
              add(
                "eval.scenario-fields",
                "high",
                scenariosRel,
                `scenario "${scenario.id}" has duplicate rubric id "${item.id}"`,
              );
            }
            rubricIds.add(item.id);
          }
        }
        const rootReal = yield* fs.realPath(root);
        const fixturesRoot = path.resolve(rootReal, "evals", record.id, "fixtures");
        for (const scenario of scenarioFile.scenarios) {
          if (scenario.fixture === undefined) continue;
          if (scenario.fixture.trim() === "") {
            add(
              "eval.fixtures",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" fixture must be a non-empty relative path`,
            );
            continue;
          }
          const resolved = yield* resolvePathWithSymlinks(
            rootReal,
            scenario.fixture,
            true,
          );
          const expectedPath = path.resolve(rootReal, scenario.fixture);
          if (
            path.isAbsolute(scenario.fixture) ||
            scenario.fixture.includes("\\") ||
            resolved.issue !== null ||
            resolved.path !== expectedPath ||
            !isInside(resolved.path, fixturesRoot, path)
          ) {
            add(
              "eval.fixtures",
              "medium",
              scenariosRel,
              `scenario "${scenario.id}" fixture "${scenario.fixture}" must live under evals/${record.id}/fixtures/ without a symlink redirect`,
            );
            continue;
          }
          const exists = yield* fs.exists(resolved.path);
          if (!exists) {
            add(
              "eval.fixtures",
              "high",
              scenariosRel,
              `scenario "${scenario.id}" fixture "${scenario.fixture}" does not exist`,
            );
          }
        }
        passEvidence.set(
          "eval.scenarios",
          `${scenarioFile.scenarios.length} scenario(s) decoded`,
        );
      }
    }

    const experimentsDir = path.join(evalDir, "experiments");
    const experimentsExists = yield* fs.exists(experimentsDir);
    if (!experimentsExists) {
      passEvidence.set("eval.experiments", "no experiments recorded");
      passEvidence.set("eval.experiment-design", "no experiments recorded");
      return;
    }
    const experimentsInfo = yield* fs.stat(experimentsDir);
    if (experimentsInfo.type !== "Directory") {
      add(
        "eval.experiments",
        "high",
        relativePosix(root, experimentsDir, path),
        "experiments path must be a directory",
      );
      notRun.set(
        "eval.experiment-design",
        "experiments path is not a directory; experiment design could not be evaluated",
      );
      return;
    }
    const entries = [
      ...(yield* fs.readDirectoryEntries(experimentsDir)),
    ].sort((left, right) => left.name.localeCompare(right.name));
    let experimentCount = 0;
    let decodedExperimentCount = 0;
    const undecodedExperimentPaths: string[] = [];
    const seenExperimentIds = new Map<string, string>();
    for (const entry of entries) {
      if (entry.type !== "File" || !entry.name.endsWith(".json")) continue;
      experimentCount += 1;
      const fullPath = path.join(experimentsDir, entry.name);
      const rel = relativePosix(root, fullPath, path);
      const raw = yield* fs.readFileString(fullPath);
      const decoded = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(ExperimentSchema),
      )(raw).pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) =>
          Effect.succeed({
            message: firstLine(errorMessage(error)),
            ok: false as const,
          }),
        ),
      );
      if (!decoded.ok) {
        add(
          "eval.experiments",
          "high",
          rel,
          `invalid experiment: ${decoded.message}`,
        );
        undecodedExperimentPaths.push(rel);
        continue;
      }
      decodedExperimentCount += 1;
      const experiment = decoded.value;
      if (experiment.skill !== record.id) {
        add(
          "eval.experiments",
          "high",
          rel,
          `experiment skill "${experiment.skill}" must match "${record.id}"`,
        );
      }
      const previous = seenExperimentIds.get(experiment.id);
      if (previous !== undefined) {
        add(
          "eval.experiments",
          "high",
          rel,
          `duplicate experiment id "${experiment.id}" (also used by ${previous})`,
        );
      } else {
        seenExperimentIds.set(experiment.id, rel);
      }
      const conditions = new Set(experiment.conditions);
      const models = new Set(experiment.models);
      const harnesses = new Set(experiment.harnesses);
      const seenRuns = new Set<string>();
      for (const run of experiment.runs) {
        if (
          scenarioIds !== undefined &&
          !scenarioIds.has(run.scenarioId)
        ) {
          add(
            "eval.experiments",
            "high",
            rel,
            `run references unknown scenario "${run.scenarioId}"`,
          );
        }
        if (!conditions.has(run.condition)) {
          add(
            "eval.experiments",
            "high",
            rel,
            `run condition "${run.condition}" is not declared in conditions`,
          );
        }
        if (!models.has(run.model)) {
          add(
            "eval.experiments",
            "high",
            rel,
            `run model "${run.model}" is not declared in models`,
          );
        }
        if (!harnesses.has(run.harness)) {
          add(
            "eval.experiments",
            "high",
            rel,
            `run harness "${run.harness}" is not declared in harnesses`,
          );
        }
        if (run.epoch > experiment.plannedRepeats) {
          add(
            "eval.experiments",
            "medium",
            rel,
            `run epoch ${run.epoch} exceeds plannedRepeats ${experiment.plannedRepeats}`,
          );
        }
        const runKey = `${run.scenarioId}\u0000${run.condition}\u0000${run.epoch}`;
        if (seenRuns.has(runKey)) {
          add(
            "eval.experiments",
            "high",
            rel,
            `duplicate run for scenario "${run.scenarioId}", condition "${run.condition}", epoch ${run.epoch}`,
          );
        }
        seenRuns.add(runKey);
      }

      if (experiment.conditions.length < 2) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "experiment must declare at least two conditions for a paired comparison",
        );
      }
      if (conditions.size !== experiment.conditions.length) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "experiment conditions contain duplicates",
        );
      }
      if (experiment.models.length === 0) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "experiment must record at least one model",
        );
      }
      if (experiment.harnesses.length === 0) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "experiment must record at least one harness",
        );
      }
      if (experiment.plannedRepeats < 2) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "plannedRepeats should be at least 2; a single run per scenario is a noisy sample",
        );
      }
      if (experiment.minDetectableEffect <= 0) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "minDetectableEffect must be positive",
        );
      }
      if (experiment.runs.length > 0 && experiment.skillVersion === undefined) {
        add(
          "eval.experiment-design",
          "medium",
          rel,
          "experiment has runs but no skillVersion; record the skill version so drift is visible",
        );
      }
      if (experiment.runs.length > 0) {
        const runsByCell = new Map<string, number>();
        const scenarioIdsInRuns = new Set<string>();
        for (const run of experiment.runs) {
          scenarioIdsInRuns.add(run.scenarioId);
          const cellKey = `${run.scenarioId}\u0000${run.condition}`;
          runsByCell.set(cellKey, (runsByCell.get(cellKey) ?? 0) + 1);
        }
        for (const scenarioId of [...scenarioIdsInRuns].sort()) {
          const missingConditions = experiment.conditions
            .filter(
              (condition) =>
                !runsByCell.has(`${scenarioId}\u0000${condition}`),
            )
            .sort();
          if (missingConditions.length > 0) {
            add(
              "eval.experiment-design",
              "medium",
              rel,
              `scenario "${scenarioId}" has no runs for condition(s) ${missingConditions.join(", ")}; every condition must run the same scenario set`,
            );
          }
          for (const condition of [...conditions].sort()) {
            const cellKey = `${scenarioId}\u0000${condition}`;
            const count = runsByCell.get(cellKey);
            if (count !== undefined && count !== experiment.plannedRepeats) {
              add(
                "eval.experiment-design",
                "medium",
                rel,
                `scenario "${scenarioId}" condition "${condition}" has ${count} run(s); plannedRepeats is ${experiment.plannedRepeats}`,
              );
            }
          }
        }
      }
    }
    if (undecodedExperimentPaths.length > 0) {
      notRun.set(
        "eval.experiment-design",
        `experiment record(s) could not be decoded: ${undecodedExperimentPaths.join(", ")}; experiment design could not be evaluated`,
      );
    }
    if (experimentCount === 0) {
      passEvidence.set("eval.experiments", "no experiments recorded");
      passEvidence.set("eval.experiment-design", "no experiments recorded");
    } else if (undecodedExperimentPaths.length === 0) {
      passEvidence.set(
        "eval.experiments",
        `${decodedExperimentCount} experiment record(s) decoded`,
      );
      passEvidence.set(
        "eval.experiment-design",
        `${decodedExperimentCount} experiment record(s) evaluated`,
      );
    }
  });
}

function checkScripts(options: {
  add: (
    rule: AuditCheckId,
    severity: AuditSeverity,
    pathValue: string,
    message: string,
    line?: number,
  ) => void;
  allFiles: readonly string[];
  context: AuditContext;
  fs: FileSystem.FileSystem;
  markdownDocs: readonly { rel: string; text: string }[];
  path: Path.Path;
  record: SkillRecord;
  root: string;
}): Effect.Effect<void, PlatformError.PlatformError> {
  const { add, allFiles, context, fs, markdownDocs, path, record } = options;
  return Effect.gen(function* () {
    const scriptsRoot = path.resolve(path.join(record.dir, "scripts"));
    for (const full of allFiles) {
      if (!full.endsWith(".mjs")) continue;
      if (!full.startsWith(`${scriptsRoot}${path.sep}`)) continue;
      const bundlePath = path.resolve(full);
      if (!context.mappingByBundle.has(bundlePath)) {
        add(
          "layout.scripts",
          "high",
          relativePosix(options.root, full, path),
          "generated bundle has no matching source in src/skill-scripts/",
        );
      }
    }

    const refs = new Set(
      record.raw.match(/\bscripts\/[A-Za-z0-9._-]+\.mjs\b/g) ?? [],
    );
    for (const ref of refs) {
      const scriptPath = path.resolve(record.dir, ref);
      const scriptsPrefix = `${scriptsRoot}${path.sep}`;
      if (!scriptPath.startsWith(scriptsPrefix)) {
        add(
          "layout.scripts",
          "high",
          relativePosix(options.root, record.skillFile, path),
          `script reference "${ref}" must stay inside scripts/`,
        );
        continue;
      }
      const exists = yield* fs.exists(scriptPath);
      if (!exists) {
        add(
          "layout.scripts",
          "high",
          relativePosix(options.root, record.skillFile, path),
          `referenced script "${ref}" does not exist`,
        );
        continue;
      }
      const info = yield* fs.stat(scriptPath);
      if (info.type !== "File") {
        add(
          "layout.scripts",
          "high",
          relativePosix(options.root, record.skillFile, path),
          `referenced script "${ref}" does not exist`,
        );
        continue;
      }
      if (!context.mappingByBundle.has(path.resolve(scriptPath))) {
        add(
          "layout.scripts",
          "high",
          relativePosix(options.root, record.skillFile, path),
          `referenced script "${ref}" has no source in src/skill-scripts/`,
        );
      }
    }

    for (const doc of markdownDocs) {
      const tsRefs = doc.text.match(/\bscripts\/[A-Za-z0-9._-]+\.ts\b/g) ?? [];
      for (const ref of new Set(tsRefs)) {
        add(
          "layout.scripts",
          "high",
          doc.rel,
          `skill instructions reference TypeScript source "${ref}"; point at the built .mjs bundle in scripts/`,
        );
      }
    }

    const mappingsForSkill = context.mappings.filter(
      (mapping) =>
        mapping.tree === "skills" &&
        mapping.bucket === record.bucket &&
        mapping.id === record.id,
    );
    for (const mapping of mappingsForSkill) {
      const bundleExists = yield* fs.exists(mapping.bundlePath);
      if (!bundleExists) {
        add(
          "layout.scripts",
          "high",
          mapping.relativeSource,
          `missing generated bundle ${mapping.relativeBundle}; run pnpm dev build`,
        );
        continue;
      }
      const bundleText = yield* fs.readFileString(mapping.bundlePath);
      const banner = `// GENERATED from ${mapping.relativeSource}. Do not edit by hand.`;
      if (!bundleText.startsWith(banner)) {
        add(
          "layout.scripts",
          "medium",
          mapping.relativeBundle,
          "generated bundle is missing the expected generated-file banner",
        );
      }
    }
  });
}

function collectReportSections(
  text: string,
): { fields: Set<string>; text: string }[] {
  const lines = text.split(/\r?\n/);
  const sections: { fields: Set<string>; text: string }[] = [];
  let skipUntil = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (index <= skipUntil) continue;
    const line = lines[index] ?? "";
    const writeReport =
      /\b(?:write|create|produce)\b[^\n]*docs\/reports\/[^\n`]*\.report\.json/i.test(
        line,
      );
    const reportHeading =
      /^##\s+(?:\d+\.\s+)?(?:Report|Write (?:the )?report)\b/i.test(line);
    if (!writeReport && !reportHeading) continue;
    let end = lines.length;
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      if (/^##\s+/.test(lines[cursor] ?? "")) {
        end = cursor;
        break;
      }
    }
    const start = writeReport ? index : index + 1;
    const sectionText = lines.slice(start, end).join("\n");
    const fields = declaredReportFields(sectionText);
    if (!writeReport && !fields.has("schemaVersion")) continue;
    sections.push({ fields, text: sectionText });
    skipUntil = end - 1;
  }
  return sections;
}

function declaredReportFields(section: string): Set<string> {
  const fields = new Set<string>();
  for (const line of section.split(/\r?\n/)) {
    const bullet = /^\s*[-*]\s+`([A-Za-z][A-Za-z0-9.]*)`\s*:/.exec(line);
    if (bullet?.[1] !== undefined) {
      fields.add(bullet[1]);
      if (/\bevidence\b/.test(line)) fields.add("evidence");
    }
    if (/\buse\s+(?:these\s+)?fields\b/i.test(line)) {
      for (const match of line.matchAll(/`([A-Za-z][A-Za-z0-9.]*)`/g)) {
        if (match[1] !== undefined) fields.add(match[1]);
      }
    }
  }
  return fields;
}

function isDraftOrDeprecatedSourcePath(
  relativePath: string,
  path: Path.Path,
): boolean {
  const segments = relativePath.split(path.sep);
  return (
    segments[0] === "src" &&
    segments[1] === "skill-scripts" &&
    (segments[2] === "drafts" || segments[2] === "deprecated")
  );
}

function isShippedTreePath(relativePath: string, path: Path.Path): boolean {
  return (relativePath.split(path.sep)[0] ?? "") === "skills";
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  const limit = Math.min(index, text.length);
  for (let cursor = 0; cursor < limit; cursor += 1) {
    if (text[cursor] === "\n") line += 1;
  }
  return line;
}

function listFilesRecursive(
  dir: string,
): Effect.Effect<
  string[],
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = [...(yield* fs.readDirectoryEntries(dir))].sort(
      (left, right) => left.name.localeCompare(right.name),
    );
    const files: string[] = [];
    for (const entry of entries) {
      if (entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      if (entry.type === "Directory") {
        files.push(...(yield* listFilesRecursive(full)));
      } else if (entry.type === "File") {
        files.push(full);
      }
    }
    return files;
  });
}

function makeFinding(input: {
  line?: number;
  message: string;
  path: string;
  rule: string;
  severity: AuditSeverity;
}): AuditFinding {
  const base = {
    message: input.message,
    path: input.path,
    rule: input.rule,
    severity: input.severity,
  };
  return input.line === undefined ? base : { ...base, line: input.line };
}

function relativePosix(
  root: string,
  full: string,
  path: Path.Path,
): string {
  return path.relative(root, full).split(path.sep).join("/");
}

const program = Effect.gen(function* () {
  const path = yield* Path.Path;
  const parsed = yield* parseAuditArgs(process.argv.slice(2));
  if (parsed.help) {
    yield* Console.log(auditUsage);
    return 0;
  }
  const root = path.resolve(parsed.root ?? process.cwd());
  const result = yield* auditRepo({
    root,
    ...(parsed.skillId !== undefined ? { skillId: parsed.skillId } : {}),
  });
  yield* Console.log(JSON.stringify(result, null, 2));
  return result.ok ? 0 : 1;
});

const entrypointMeta: EntrypointMeta = import.meta;
const entry = process.argv[1];
const isMain =
  entrypointMeta.main ??
  (entry !== undefined &&
    (await Effect.runPromise(
      entrypointMatches(entry, import.meta.url).pipe(
        Effect.provide(NodeServices.layer),
      ),
    )));

if (isMain) {
  runCli(program);
}
