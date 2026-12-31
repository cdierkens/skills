import { NodeServices } from "@effect/platform-node";
import {
  Console,
  Effect,
  FileSystem,
  Path,
  type PlatformError,
  Result,
} from "effect";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

import { writeTextFileSafely } from "../../../core/atomic-write";
import { isInside, resolvePathWithSymlinks } from "../../../core/canonical-path";
import { CliError, errorMessage, firstLine } from "../../../core/errors";
import { runCli } from "../../../core/run-cli";

export const auditUiCheckIds = [
  "inventory",
  "config",
  "primitives",
  "primitive-imports",
  "stories",
  "tokens",
  "overrides",
  "guardrails",
  "evidence",
] as const;

export const auditUiFindingRuleIds = [
  "ui/config",
  "ui/evidence-gap",
  "ui/raw-control",
  "ui/missing-story",
  "ui/missing-state",
  "ui/token-color",
  "ui/arbitrary-value",
  "ui/inline-style",
  "ui/override-prop",
  "ui/class-escape-hatch",
  "ui/type-assertion",
  "ui/try-catch",
] as const;

export const auditUiUsage =
  "Usage: node scripts/audit-ui.mjs [--root <repo-root>] [--config <path>] [--write]";

export interface AuditUiArgs {
  config: string | undefined;
  help: boolean;
  root: string | undefined;
  write: boolean;
}
export interface AuditUiCheck {
  evidence?: string;
  id: string;
  status: CheckStatus;
}
export interface AuditUiFinding {
  evidence: string;
  id: string;
  location?: string;
  severity: Severity;
  summary: string;
}
export interface AuditUiOptions {
  configPath?: string;
  root: string;
  skillVersion?: string;
  today?: string;
  write?: boolean;
}

export interface AuditUiReport {
  assumptions: { impact: "high" | "low" | "medium"; text: string; validation?: string }[];
  checks: AuditUiCheck[];
  findings: AuditUiFinding[];
  humanReview: { reasons: string[]; required: boolean };
  metrics: Record<string, number>;
  openQuestions: string[];
  outcome: Outcome;
  recommendation: Recommendation;
  schemaVersion: 1;
  skill: "audit-ui";
  skillVersion: string;
  subject: string;
  uncertainty: { basis: string; calibration: "uncalibrated"; level: "high" | "low" | "medium" };
}

export interface AuditUiResult extends AuditUiReport {
  auditPath?: string;
  blockedReason?: string;
  reportPath?: string;
}

export interface UiAuditConfig {
  guardrails: readonly ("try-catch" | "type-assertions")[];
  ignore: readonly string[];
  primitives: { imports: readonly string[]; paths: readonly string[] };
  schemaVersion: 1;
  sources: readonly string[];
  states: readonly string[];
  stories: readonly string[];
}

type CheckStatus = "fail" | "not_run" | "pass";

type Outcome = "blocked" | "partial" | "pass";

interface RawFinding {
  evidence: string;
  line: number;
  location: string | undefined;
  rule: string;
  severity: Severity;
  summary: string;
}

type Recommendation = "escalate" | "proceed" | "revise";

interface ScannedFile {
  content: string;
  extension: string;
  isPrimitive: boolean;
  isStory: boolean;
  rel: string;
}

type Severity = "low" | "medium";

const supportedSourceExtensions = [".ts", ".tsx", ".js", ".jsx", ".vue"];
const supportedStoryExtensions = [".ts", ".tsx", ".js", ".jsx"];
const componentExtensions = [".tsx", ".jsx", ".vue"];
const rawControlTags = ["button", "input", "select", "textarea", "label"];
const defaultStates = ["loading", "empty", "error", "disabled", "pending"];
const defaultGuardrails = ["type-assertions", "try-catch"] as const;
const defaultSources = ["**/*.{ts,tsx,js,jsx,vue}"];
const defaultStories = [
  "**/*.stories.{ts,tsx,js,jsx}",
  "**/*.story.{ts,tsx,js,jsx}",
];
const defaultIgnore = [
  "**/node_modules/**",
  "**/.git/**",
  "**/.worktrees/**",
  "**/dist/**",
  "**/build/**",
  "**/coverage/**",
  "**/.next/**",
  "**/.nuxt/**",
  "**/.output/**",
  "site/dist/**",
];
const skippedDirectorNames = new Set([
  ".git",
  ".next",
  ".nuxt",
  ".output",
  ".worktrees",
  "build",
  "coverage",
  "dist",
  "node_modules",
]);
const allowedConfigKeys = new Set([
  "guardrails",
  "ignore",
  "primitives",
  "schemaVersion",
  "sources",
  "states",
  "stories",
]);
const allowedPrimitiveKeys = new Set(["imports", "paths"]);
const allowedGuardrails = new Set(["try-catch", "type-assertions"]);
const moduleSpecifierRegexes = [
  /^(?:@[A-Za-z0-9._-]+\/)?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/,
  /^\.\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/,
  /^~\/[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/,
];

export function auditUi(
  options: AuditUiOptions,
): Effect.Effect<AuditUiResult, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const today = options.today ?? new Date().toISOString().slice(0, 10);
    const skillVersion = options.skillVersion ?? "sha256:unavailable";
    const requestedRoot = path.resolve(options.root);
    const slug = slugify(path.basename(requestedRoot));
    const intendedSubject = `docs/audits/${today}-ui-${slug}.md`;
    const baseResult = (
      data: {
        assumptions?: { impact: "high" | "low" | "medium"; text: string; validation?: string }[];
        blockedReason?: string;
        checks: AuditUiCheck[];
        findings: AuditUiFinding[];
        metrics: Record<string, number>;
        outcome: Outcome;
        recommendation: Recommendation;
        subject?: string;
      },
    ): AuditUiResult => {
      const uncertainty = uncertaintyFor(data.outcome, data.checks, data.blockedReason);
      const reasons = new Set<string>();
      if (data.outcome === "blocked") reasons.add("blocked-scan");
      if (data.outcome === "partial") reasons.add("partial-scan");
      if (data.blockedReason === "config-path-unsafe" || data.blockedReason === "config-content-invalid") {
        reasons.add("config-error");
      }
      if (data.checks.some((check) => check.id === "config" && check.status === "fail")) {
        reasons.add("config-error");
      }
      if (data.checks.some((check) => check.id === "config" && check.status === "not_run" && check.evidence?.startsWith("missing docs/agents/ui-audit.md"))) {
        reasons.add("config-missing");
      }
      if (data.checks.some((check) => check.id === "evidence" && check.status === "fail")) {
        reasons.add("evidence-gap");
      }
      const humanRequired = data.outcome !== "pass";
      const metrics = metricsForChecks(data.metrics, data.checks, data.findings);
      return {
        assumptions: data.assumptions ?? [],
        checks: data.checks,
        findings: data.findings,
        humanReview: {
          reasons: [...reasons].sort(),
          required: humanRequired,
        },
        metrics,
        openQuestions: [],
        outcome: data.outcome,
        recommendation: data.recommendation,
        schemaVersion: 1,
        skill: "audit-ui",
        skillVersion,
        subject: data.subject ?? intendedSubject,
        uncertainty,
        ...(data.blockedReason !== undefined ? { blockedReason: data.blockedReason } : {}),
      };
    };
    const blockedNoScan = (blockedReason: string, configCheck?: AuditUiCheck, findings: RawFinding[] = []): AuditUiResult => {
      const finalFindings = finalizeFindings(findings);
      const checks = auditUiCheckIds.map((id) =>
        makeCheck(id, "not_run", `blocked scan: ${blockedReason}`),
      );
      const configIndex = checks.findIndex((check) => check.id === "config");
      if (configCheck !== undefined && configIndex >= 0) checks[configIndex] = configCheck;
      return baseResult({
        assumptions: [],
        blockedReason,
        checks,
        findings: finalFindings,
        metrics: emptyMetrics(),
        outcome: "blocked",
        recommendation: "escalate",
      });
    };

    const rootStat = yield* Effect.result(fs.stat(requestedRoot));
    if (Result.isFailure(rootStat)) {
      return blockedNoScan("root-missing-or-unreadable");
    }
    if (rootStat.success.type !== "Directory") {
      return blockedNoScan("root-missing-or-unreadable");
    }
    const rootRealResult = yield* Effect.result(fs.realPath(requestedRoot));
    if (Result.isFailure(rootRealResult)) {
      return blockedNoScan("root-missing-or-unreadable");
    }
    const rootReal = rootRealResult.success;
    const rootProbe = yield* Effect.result(fs.readDirectoryEntries(rootReal));
    if (Result.isFailure(rootProbe)) {
      return blockedNoScan("root-missing-or-unreadable");
    }

    const defaultConfigFindings: RawFinding[] = [];
    const storiesCheckEvidence = new Map<string, string>();
    const defaultConfigRel = "docs/agents/ui-audit.md";
    const defaultConfigAbs = path.join(rootReal, "docs", "agents", "ui-audit.md");
    let config: UiAuditConfig = {
      guardrails: defaultGuardrails,
      ignore: defaultIgnore,
      primitives: { imports: [], paths: [] },
      schemaVersion: 1,
      sources: defaultSources,
      states: defaultStates,
      stories: defaultStories,
    };
    let configDisplay = defaultConfigRel;
    let configStatus: CheckStatus = "not_run";
    let configEvidence = "";
    let configReason: "invalid config file" | "missing config file" | "not configured" = "not configured";
    let explicitBlocked: undefined | { error: string; kind: "content" | "path"; reason: string; };

    const resolveConfigFile = (rel: string) => resolvePathWithSymlinks(rootReal, rel, true);

    if (options.configPath !== undefined) {
      const rawPath = options.configPath;
      const pathError = (message: string) => {
        explicitBlocked = { error: message, kind: "path", reason: "config-path-unsafe" };
      };
      if (
        rawPath.trim() === "" ||
        rawPath.includes("\u0000") ||
        rawPath.includes("\\") ||
        rawPath.startsWith("/") ||
        /^[A-Za-z]:\//.test(rawPath)
      ) {
        pathError("config path is invalid");
      } else {
        const segments = rawPath.split("/");
        if (segments.some((segment) => segment === "" || segment === "..")) {
          pathError("config path contains an invalid segment");
        } else {
          const resolved = yield* resolveConfigFile(rawPath);
          const expected = path.resolve(rootReal, rawPath);
          if (
            resolved.issue !== null ||
            !isInside(resolved.path, rootReal, path) ||
            resolved.path !== expected
          ) {
            pathError("config path is unsafe or a symlink redirect");
          } else {
            const stat = yield* Effect.result(fs.lstat(resolved.path));
            if (Result.isFailure(stat) || stat.success.type !== "File") {
              pathError("config path is not a readable regular file");
            } else {
              const read = yield* Effect.result(fs.readFileString(resolved.path));
              if (Result.isFailure(read)) {
                pathError(`config read failed: ${errorMessage(read.failure)}`);
              } else {
                const parsed = yield* Effect.result(parseUiAuditConfig(read.success));
                if (Result.isFailure(parsed)) {
                  explicitBlocked = {
                    error: parsed.failure.message,
                    kind: "content",
                    reason: "config-content-invalid",
                  };
                } else {
                  config = parsed.success;
                  configDisplay = rawPath;
                  configStatus = "pass";
                  configEvidence = `config loaded: ${rawPath}`;
                }
              }
            }
          }
        }
      }
      if (explicitBlocked !== undefined) {
        const configFinding =
          explicitBlocked.kind === "content"
            ? [
                makeFinding(
                  "ui/config",
                  "medium",
                  `Invalid config at ${rawPath}: ${explicitBlocked.error}. Fix ${rawPath} and rerun.`,
                  `config=${rawPath}; error=${explicitBlocked.error}`,
                  rawPath,
                  1,
                ),
              ]
            : [];
        const configCheck =
          explicitBlocked.kind === "content"
            ? makeCheck("config", "fail", `invalid config: ${explicitBlocked.error}`)
            : makeCheck("config", "not_run", `config path error: ${explicitBlocked.error}`);
        const result = blockedNoScan(explicitBlocked.reason, configCheck, configFinding);
        return yield* maybeWrite(result, {
          configDisplay: rawPath,
          fs,
          path,
          rootReal,
          slug,
          today,
          write: options.write ?? false,
        });
      }
    } else {
      const resolvedDefault = yield* resolveConfigFile(defaultConfigRel);
      const defaultReadError = (firstError: string) => {
        configStatus = "fail";
        configEvidence = `invalid config: ${firstError}`;
        configReason = "invalid config file";
        config = {
          guardrails: defaultGuardrails,
          ignore: defaultIgnore,
          primitives: { imports: [], paths: [] },
          schemaVersion: 1,
          sources: defaultSources,
          states: defaultStates,
          stories: defaultStories,
        };
        return firstError;
      };
      let defaultError: string | undefined;
      if (resolvedDefault.issue === "unreadable") {
        defaultError = "config read failed: unreadable path";
      } else if (resolvedDefault.issue !== null || resolvedDefault.path !== defaultConfigAbs) {
        defaultError = "config path is a symlink redirect";
      } else {
        const stat = yield* Effect.result(fs.lstat(defaultConfigAbs));
        if (Result.isFailure(stat)) {
          if (stat.failure.reason._tag === "NotFound") {
            configStatus = "not_run";
            configEvidence =
              "missing docs/agents/ui-audit.md. Add docs/agents/ui-audit.md to enable primitive, story, and override checks.";
            configReason = "missing config file";
          } else {
            defaultError = `config read failed: ${errorMessage(stat.failure)}`;
          }
        } else if (stat.success.type !== "File") {
          defaultError = "config path is not a regular file";
        } else {
          const raw = yield* Effect.result(fs.readFileString(defaultConfigAbs));
          if (Result.isFailure(raw)) {
            defaultError = `config read failed: ${errorMessage(raw.failure)}`;
          } else {
            const parsed = yield* Effect.result(parseUiAuditConfig(raw.success));
            if (Result.isFailure(parsed)) {
              defaultError = parsed.failure.message;
            } else {
              config = parsed.success;
              configDisplay = defaultConfigRel;
              configStatus = "pass";
              configEvidence = `config loaded: ${defaultConfigRel}`;
            }
          }
        }
      }
      if (defaultError !== undefined) {
        const firstError = defaultReadError(defaultError);
        const configFinding = [
          makeFinding(
            "ui/config",
            "medium",
            `Invalid config at docs/agents/ui-audit.md: ${firstError}. Fix docs/agents/ui-audit.md and rerun.`,
            `config=docs/agents/ui-audit.md; error=${firstError}`,
            defaultConfigRel,
            1,
          ),
        ];
        // Continue with generic fallback checks below by storing finding.
        yield* Effect.sync(() => undefined);
        // Use a mutable holder through scan result extension below.
        // Keep finding variable via local array:
        defaultConfigFindings.push(...configFinding);
      }
    }


    const rawFindings: RawFinding[] = [...defaultConfigFindings];
    const assumptions: { impact: "low"; text: string }[] = [];
    const metrics = emptyMetrics();
    const symlinksSkipped: string[] = [];
    const unreadableFiles: string[] = [];
    const scannedFiles: ScannedFile[] = [];

    const walk = (
      absoluteDir: string,
      relativeDir: string,
    ): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        const entriesResult = yield* Effect.result(fs.readDirectoryEntries(absoluteDir));
        if (Result.isFailure(entriesResult)) {
          if (relativeDir !== "") unreadableFiles.push(relativeDir);
          return;
        }
        const entries = [...entriesResult.success].sort((left, right) =>
          left.name.localeCompare(right.name),
        );
        for (const entry of entries) {
          const rel = relativeDir === "" ? entry.name : `${relativeDir}/${entry.name}`;
          const abs = path.join(absoluteDir, entry.name);
          if (entry.type === "Directory") {
            if (skippedDirectorNames.has(entry.name) || rel === "site/dist") continue;
            yield* walk(abs, rel);
            continue;
          }
          if (entry.type === "SymbolicLink") {
            const matchesTarget =
              matchesAny(rel, config.sources) ||
              matchesAny(rel, config.stories) ||
              matchesAny(rel, config.primitives.paths);
            if (matchesTarget && !matchesAny(rel, config.ignore)) {
              symlinksSkipped.push(rel);
            }
            continue;
          }
          if (entry.type !== "File") continue;
          const isStory =
            supportedStoryExtensions.includes(extensionOf(rel)) &&
            matchesAny(rel, config.stories);
          const isSource =
            supportedSourceExtensions.includes(extensionOf(rel)) &&
            (matchesAny(rel, config.sources) ||
              matchesAny(rel, config.primitives.paths)) &&
            !matchesAny(rel, config.stories);
          if (!isStory && !isSource) continue;
          if (matchesAny(rel, config.ignore)) continue;
          const resolved = yield* resolvePathWithSymlinks(rootReal, rel, true);
          if (
            resolved.issue !== null ||
            !isInside(resolved.path, rootReal, path) ||
            resolved.path !== path.resolve(rootReal, rel)
          ) {
            if (symlinksSkipped[0] !== rel) symlinksSkipped.push(rel);
            continue;
          }
          const read = yield* Effect.result(fs.readFileString(resolved.path));
          if (Result.isFailure(read)) {
            unreadableFiles.push(rel);
            continue;
          }
          scannedFiles.push({
            content: read.success,
            extension: extensionOf(rel),
            isPrimitive:
              matchesAny(rel, config.primitives.paths) &&
              componentExtensions.includes(extensionOf(rel)),
            isStory,
            rel,
          });
        }
      });

    yield* walk(rootReal, "");

    const sourceFiles = scannedFiles.filter((file) => !file.isStory);
    const storyFiles = scannedFiles.filter((file) => file.isStory);
    metrics["ui.files_scanned"] = scannedFiles.length;
    metrics["ui.source_files"] = sourceFiles.length;
    metrics["ui.stories"] = storyFiles.length;
    metrics["ui.unreadable_files"] = unreadableFiles.length;
    metrics["ui.symlinks_skipped"] = symlinksSkipped.length;

    for (const rel of symlinksSkipped) {
      rawFindings.push(
        makeFinding(
          "ui/evidence-gap",
          "medium",
          `Skipped symlink at ${rel}; evidence is incomplete. Remove the symlink or make the file readable and rerun.`,
          `path=${rel}; kind=symlink; count=1`,
          rel,
          1,
        ),
      );
    }
    for (const rel of unreadableFiles) {
      rawFindings.push(
        makeFinding(
          "ui/evidence-gap",
          "medium",
          `Skipped unreadable at ${rel}; evidence is incomplete. Remove the symlink or make the file readable and rerun.`,
          `path=${rel}; kind=unreadable; count=1`,
          rel,
          1,
        ),
      );
    }

    const primitiveFiles = sourceFiles.filter((file) => file.isPrimitive);
    metrics["ui.primitive_files"] = primitiveFiles.length;
    const pathsConfigured = config.primitives.paths.length > 0;
    const importsConfigured = config.primitives.imports.length > 0;

    // Raw controls and primitive imports
    if (pathsConfigured) {
      let rawTotal = 0;
      for (const file of sourceFiles) {
        if (file.isPrimitive) continue;
        const markup = markupCode(file);
        const tags = rawControlTags.join("|");
        const matches = countMatches(
          markup,
          new RegExp(`<(${tags})(?=[\\s/>]|$)`, "g"),
        );
        if (matches.count > 0) {
          rawTotal += matches.count;
          rawFindings.push(
            makeFinding(
              "ui/raw-control",
              "medium",
              `${matches.count} raw interactive control(s) outside the primitive layer in ${file.rel}; use a shared primitive or add one first.`,
              `${file.rel}:${matches.firstLine}; count=${matches.count}`,
              file.rel,
              matches.firstLine,
            ),
          );
        }
      }
      metrics["ui.raw_controls"] = rawTotal;
    }
    if (importsConfigured) {
      let importBindings = 0;
      let importFiles = 0;
      for (const file of sourceFiles) {
        const rawCode = syntaxCode(file);
        const code = maskComments(rawCode);
        const masked = maskJs(rawCode, { maskStrings: true });
        const fromPositions: number[] = [];
        for (const match of masked.matchAll(/\bfrom\b/g)) {
          fromPositions.push(match.index ?? 0);
        }
        let fromCursor = 0;
        let fileBindings = 0;
        for (const match of masked.matchAll(/\bimport\b/g)) {
          const importIndex = match.index ?? 0;
          let after = importIndex + 6;
          while (after < masked.length && /\s/.test(masked[after] ?? "")) after += 1;
          if (masked[after] === "." || masked[after] === "(") continue;
          // side-effect import: quote directly after import
          if (code[after] === "'" || code[after] === '"') continue;
          while (fromCursor < fromPositions.length && (fromPositions[fromCursor] ?? 0) < after) fromCursor += 1;
          const fromIndex = fromPositions[fromCursor];
          if (fromIndex === undefined) continue;
          const between = code.slice(importIndex, fromIndex);
          if (between.includes(";")) continue;
          let quoteIndex = fromIndex + 4;
          while (quoteIndex < code.length && /\s/.test(code[quoteIndex] ?? "")) quoteIndex += 1;
          const quote = code[quoteIndex];
          if (quote !== '"' && quote !== "'") continue;
          const endQuote = code.indexOf(quote, quoteIndex + 1);
          if (endQuote < 0) break;
          fromCursor += 1;
          const clause = code.slice(after, fromIndex).trim();
          const spec = code.slice(quoteIndex + 1, endQuote);
          if (!config.primitives.imports.some((entry) => spec === entry || spec.startsWith(`${entry}/`))) continue;
          if (clause.startsWith("type ")) continue;
          const braceStart = clause.indexOf("{");
          const beforeBrace = braceStart >= 0 ? clause.slice(0, braceStart) : clause;
          if (beforeBrace.includes("* as")) {
            const defaultPart = beforeBrace.split(",")[0]?.trim() ?? "";
            if (defaultPart !== "" && !defaultPart.startsWith("*")) fileBindings += 1;
            fileBindings += 1;
            continue;
          }
          if (clause.startsWith("* as ")) {
            fileBindings += 1;
            continue;
          }
          const defaultPart = beforeBrace.replace(/,$/, "").trim();
          if (defaultPart !== "" && !defaultPart.startsWith("*")) fileBindings += 1;
          if (braceStart >= 0) {
            const braceEnd = clause.indexOf("}", braceStart);
            const inside = braceEnd >= 0 ? clause.slice(braceStart + 1, braceEnd) : clause.slice(braceStart + 1);
            for (const item of inside.split(",")) {
              const trimmed = item.trim();
              if (trimmed === "" || trimmed.startsWith("type ")) continue;
              fileBindings += 1;
            }
          }
        }
        if (fileBindings > 0) {
          importBindings += fileBindings;
          importFiles += 1;
        }
      }
      metrics["ui.primitive_imports"] = importBindings;
      metrics["ui.primitive_import_files"] = importFiles;
    }

    // Component and story coverage
    const components = new Map<string, string[]>();
    for (const file of primitiveFiles) {
      const base = basenameOf(file.rel);
      const withoutExt = base.slice(0, Math.max(0, base.length - extensionOf(base).length));
      const name = withoutExt.toLowerCase() === "index" ? parentNameOf(file.rel) : withoutExt;
      const normalized = name.toLowerCase();
      if (normalized === "") continue;
      const existing = components.get(normalized) ?? [];
      existing.push(file.rel);
      components.set(normalized, existing);
    }
    for (const paths of components.values()) paths.sort();
    if (pathsConfigured) {
      metrics["ui.components"] = components.size;
      metrics["ui.duplicate_component_names"] = [...components.values()].filter(
        (paths) => paths.length > 1,
      ).length;
      const storyByStem = new Map<string, { contents: string[]; paths: string[]; }>();
      for (const file of storyFiles) {
        const base = basenameOf(file.rel);
        const ext = extensionOf(base);
        let stem = base.slice(0, Math.max(0, base.length - ext.length));
        stem = stem.replace(/\.(?:stories|story)$/i, "").toLowerCase();
        const existing = storyByStem.get(stem) ?? { contents: [], paths: [] };
        existing.paths.push(file.rel);
        existing.contents.push(maskComments(file.content));
        storyByStem.set(stem, existing);
      }
      let covered = 0;
      let ambiguous = 0;
      let statePairs = 0;
      for (const [name, paths] of [...components.entries()].sort(([left], [right]) =>
        left.localeCompare(right),
      )) {
        const stories = storyByStem.get(name);
        if (stories !== undefined) {
          covered += 1;
          if (stories.paths.length > 1) ambiguous += 1;
        } else {
          rawFindings.push(
            makeFinding(
              "ui/missing-story",
              "low",
              `Component ${name} has no matching story file; add a story covering its states.`,
              `paths: ${paths.join(", ")}; component files: ${paths.length}`,
              paths[0],
              1,
            ),
          );
        }
        const missingStates: string[] = [];
        for (const state of config.states) {
          const found =
            stories?.contents.some((content) =>
              new RegExp(`\\b${escapeRegex(state)}\\b`, "i").test(content),
            ) ?? false;
          if (found) statePairs += 1;
          else missingStates.push(state);
        }
        if (missingStates.length > 0) {
          rawFindings.push(
            makeFinding(
              "ui/missing-state",
              "low",
              `Component ${name} is missing story states: ${missingStates.join(", ")}; add those states to its story.`,
              `paths: ${paths.join(", ")}; component files: ${paths.length}; missing states: ${missingStates.join(", ")}`,
              paths[0],
              1,
            ),
          );
        }
      }
      metrics["ui.story_components"] = covered;
      metrics["ui.ambiguous_story_components"] = ambiguous;
      metrics["ui.story_coverage"] =
        components.size === 0 ? 0 : Math.round((covered / components.size) * 100);
      metrics["ui.state_coverage"] =
        components.size === 0 || config.states.length === 0
          ? 0
          : Math.round((statePairs / (components.size * config.states.length)) * 100);
      const unmatched = storyFiles.filter((file) => {
        const base = basenameOf(file.rel);
        const ext = extensionOf(base);
        const stem = base
          .slice(0, Math.max(0, base.length - ext.length))
          .replace(/\.(?:stories|story)$/i, "")
          .toLowerCase();
        return !components.has(stem);
      });
      metrics["ui.unmatched_stories"] = unmatched.length;
      const unmatchedList = unmatched.map((file) => file.rel).sort();
      const storiesEvidence = `stories=${storyFiles.length}; components=${components.size}; unmatched=${unmatchedList.length === 0 ? "none" : unmatchedList.join(", ")}`;
      storiesCheckEvidence.set("stories", storiesEvidence);
    } else {
      storiesCheckEvidence.set("stories", missingFieldEvidence("primitives.paths", configReason));
    }

    // Tokens
    let colorTotal = 0;
    let arbitraryTotal = 0;
    let inlineTotal = 0;
    for (const file of sourceFiles) {
      const values = extractStyleContexts(file);
      if (values.colors > 0) {
        colorTotal += values.colors;
        rawFindings.push(
          makeFinding(
            "ui/token-color",
            "medium",
            `${values.colors} raw color literal(s) in style context in ${file.rel}; use semantic tokens.`,
            `${file.rel}:${values.firstColor}; count=${values.colors}`,
            file.rel,
            values.firstColor,
          ),
        );
      }
      if (values.arbitrary > 0) {
        arbitraryTotal += values.arbitrary;
        rawFindings.push(
          makeFinding(
            "ui/arbitrary-value",
            "medium",
            `${values.arbitrary} arbitrary bracketed class value(s) in ${file.rel}; use design-scale tokens.`,
            `${file.rel}:${values.firstArbitrary}; count=${values.arbitrary}`,
            file.rel,
            values.firstArbitrary,
          ),
        );
      }
      if (values.inline > 0) {
        inlineTotal += values.inline;
        rawFindings.push(
          makeFinding(
            "ui/inline-style",
            "medium",
            `${values.inline} inline style occurrence(s) in ${file.rel}; move styling into primitives or semantic classes.`,
            `${file.rel}:${values.firstInline}; count=${values.inline}`,
            file.rel,
            values.firstInline,
          ),
        );
      }
    }
    metrics["ui.raw_color_literals"] = colorTotal;
    metrics["ui.arbitrary_value_classes"] = arbitraryTotal;
    metrics["ui.inline_styles"] = inlineTotal;
    metrics["ui.style_drift_total"] = colorTotal + arbitraryTotal + inlineTotal;

    // Overrides
    if (pathsConfigured) {
      let booleanCount = 0;
      let overrideCount = 0;
      let escapeCount = 0;
      for (const file of primitiveFiles) {
        const parsed =
          file.extension === ".vue"
            ? parseVueProps(extractVueParts(file.content).script, file.rel)
            : parseTsProps(file.content, file.rel);
        assumptions.push(...parsed.assumptions);
        const classified = classifyProps(parsed.props);
        booleanCount += classified.booleans;
        overrideCount += classified.override;
        escapeCount += classified.escape;
        const firstLine = (name: string) => parsed.lines.get(name) ?? 1;
        if (classified.override > 0) {
          const firstProp = parsed.props.find((prop) => isOverridePropName(prop.name));
          const line = firstLine(firstProp?.name ?? "");
          rawFindings.push(
            makeFinding(
              "ui/override-prop",
              "low",
              `${classified.override} override prop(s) on primitive component file ${file.rel}; compose children or slots instead of configuration props.`,
              `${file.rel}:${line}; count=${classified.override}`,
              file.rel,
              line,
            ),
          );
        }
        if (classified.escape > 0) {
          const firstProp = parsed.props.find((prop) => isClassEscapeHatch(prop.name));
          const line = firstLine(firstProp?.name ?? "");
          rawFindings.push(
            makeFinding(
              "ui/class-escape-hatch",
              "low",
              `${classified.escape} class or style escape-hatch prop(s) on primitive component file ${file.rel}; use a semantic variant or composition instead.`,
              `${file.rel}:${line}; count=${classified.escape}`,
              file.rel,
              line,
            ),
          );
        }
      }
      metrics["ui.primitive_boolean_props"] = booleanCount;
      metrics["ui.primitive_override_props"] = overrideCount;
      metrics["ui.primitive_class_escape_hatches"] = escapeCount;
    }

    // Guardrails
    const guardrails =
      configStatus === "pass" ? config.guardrails : defaultGuardrails;
    let typeAssertionTotal = 0;
    let tryCatchTotal = 0;
    const countTypeAssertionsEnabled = guardrails.includes("type-assertions");
    const countTryCatchEnabled = guardrails.includes("try-catch");
    for (const file of sourceFiles) {
      const code = maskJs(syntaxCode(file), { maskStrings: true });
      if (countTypeAssertionsEnabled) {
        const assertions = countTypeAssertions(code);
        if (assertions.count > 0) {
          typeAssertionTotal += assertions.count;
          rawFindings.push(
            makeFinding(
              "ui/type-assertion",
              "medium",
              `${assertions.count} type assertion(s) in ${file.rel}; decode or narrow types instead of asserting.`,
              `${file.rel}:${assertions.firstLine}; count=${assertions.count}`,
              file.rel,
              assertions.firstLine,
            ),
          );
        }
      }
      if (countTryCatchEnabled) {
        const attempts = countMatches(code, /\btry\s*\{/g);
        if (attempts.count > 0) {
          tryCatchTotal += attempts.count;
          rawFindings.push(
            makeFinding(
              "ui/try-catch",
              "medium",
              `${attempts.count} raw try block(s) in ${file.rel}; use typed error handling instead.`,
              `${file.rel}:${attempts.firstLine}; count=${attempts.count}`,
              file.rel,
              attempts.firstLine,
            ),
          );
        }
      }
    }
    metrics["ui.type_assertions"] = typeAssertionTotal;
    metrics["ui.try_catch_blocks"] = tryCatchTotal;
    metrics["ui.guardrail_violations_total"] = typeAssertionTotal + tryCatchTotal;

    const checks: AuditUiCheck[] = [];
    const evidenceStatus: CheckStatus =
      symlinksSkipped.length > 0 || unreadableFiles.length > 0 ? "fail" : "pass";
    checks.push(
      makeCheck(
        "inventory",
        "pass",
        `files=${metrics["ui.files_scanned"]}; sources=${metrics["ui.source_files"]}; primitives=${metrics["ui.primitive_files"]}; stories=${metrics["ui.stories"]}`,
      ),
    );
    checks.push(makeCheck("config", configStatus, configEvidence));
    const pathsEvidence = pathsConfigured
      ? `raw controls=${metrics["ui.raw_controls"]}`
      : missingFieldEvidence("primitives.paths", configReason);
    checks.push(makeCheck("primitives", pathsConfigured ? "pass" : "not_run", pathsEvidence));
    const importsEvidence = importsConfigured
      ? `imports=${metrics["ui.primitive_imports"]}; files=${metrics["ui.primitive_import_files"]}`
      : missingFieldEvidence("primitives.imports", configReason);
    checks.push(
      makeCheck(
        "primitive-imports",
        importsConfigured ? "pass" : "not_run",
        importsEvidence,
      ),
    );
    checks.push(
      makeCheck(
        "stories",
        pathsConfigured ? "pass" : "not_run",
        storiesCheckEvidence.get("stories") ??
          (pathsConfigured
            ? `stories=${storyFiles.length}; components=${components.size}; unmatched=none`
            : missingFieldEvidence("primitives.paths", configReason)),
      ),
    );
    checks.push(
      makeCheck(
        "tokens",
        "pass",
        `raw colors=${metrics["ui.raw_color_literals"]}; arbitrary=${metrics["ui.arbitrary_value_classes"]}; inline=${metrics["ui.inline_styles"]}`,
      ),
    );
    checks.push(
      makeCheck(
        "overrides",
        pathsConfigured ? "pass" : "not_run",
        pathsConfigured
          ? `boolean props=${metrics["ui.primitive_boolean_props"]}; override props=${metrics["ui.primitive_override_props"]}; escape hatches=${metrics["ui.primitive_class_escape_hatches"]}`
          : missingFieldEvidence("primitives.paths", configReason),
      ),
    );
    checks.push(
      makeCheck(
        "guardrails",
        "pass",
        `type assertions=${metrics["ui.type_assertions"]}; try blocks=${metrics["ui.try_catch_blocks"]}`,
      ),
    );
    checks.push(
      makeCheck(
        "evidence",
        evidenceStatus,
        evidenceStatus === "pass"
          ? "files read safely"
          : `skipped symlinks=${symlinksSkipped.length}; unreadable=${unreadableFiles.length}`,
      ),
    );
    const finalFindings = finalizeFindings(rawFindings);
    let outcome: Outcome = "pass";
    let recommendation: Recommendation = "proceed";
    if (
      checks.some((check) => check.status === "not_run" || check.status === "fail")
    ) {
      outcome = "partial";
      recommendation = "revise";
    }
    let result = baseResult({
      assumptions: assumptions.sort((left, right) => {
        const prefix = "Unresolved Vue prop type ";
        const leftIndex = left.text.indexOf(" in ", prefix.length);
        const rightIndex = right.text.indexOf(" in ", prefix.length);
        const leftPath = leftIndex >= 0 ? left.text.slice(leftIndex + 4) : left.text;
        const rightPath = rightIndex >= 0 ? right.text.slice(rightIndex + 4) : right.text;
        return leftPath.localeCompare(rightPath) || left.text.localeCompare(right.text);
      }),
      checks,
      findings: finalFindings,
      metrics,
      outcome,
      recommendation,
    });
    result = yield* maybeWrite(result, {
      configDisplay,
      fs,
      path,
      rootReal,
      slug,
      today,
      write: options.write ?? false,
    });
    return result;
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

export function matchesUiGlob(relativePosixPath: string, pattern: string): boolean {
  return globToRegExp(pattern).test(relativePosixPath);
}

export function parseAuditUiArgs(
  argv: readonly string[],
): Effect.Effect<AuditUiArgs, CliError> {
  return Effect.gen(function* () {
    let config: string | undefined;
    let help = false;
    let root: string | undefined;
    let write = false;
    for (let index = 0; index < argv.length; index += 1) {
      const arg = argv[index] ?? "";
      if (arg === "--root" || arg.startsWith("--root=")) {
        const value = arg === "--root" ? argv[index + 1] : arg.slice("--root=".length);
        if (value === undefined || value === "") {
          return yield* Effect.fail(new CliError({ message: "--root requires a path" }));
        }
        if (root !== undefined) {
          return yield* Effect.fail(new CliError({ message: "--root may be provided once" }));
        }
        if (arg === "--root") index += 1;
        root = value;
      } else if (arg === "--config" || arg.startsWith("--config=")) {
        const value =
          arg === "--config" ? argv[index + 1] : arg.slice("--config=".length);
        if (value === undefined || value === "") {
          return yield* Effect.fail(
            new CliError({ message: "--config requires a path" }),
          );
        }
        if (config !== undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--config may be provided once" }),
          );
        }
        if (arg === "--config") index += 1;
        config = value;
      } else if (arg === "--write") {
        write = true;
      } else if (arg === "--help" || arg === "-h") {
        help = true;
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    return { config, help, root, write };
  });
}

export function parseUiAuditConfig(
  raw: string,
): Effect.Effect<UiAuditConfig, CliError> {
  return Effect.gen(function* () {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw);
    if (!match) {
      return yield* Effect.fail(
        configError("missing YAML frontmatter block delimited by ---"),
      );
    }
    const document = parseDocument(match[1] ?? "", {
      strict: true,
      uniqueKeys: true,
    });
    const yamlError = document.errors[0];
    if (yamlError !== undefined) {
      return yield* Effect.fail(
        configError(`invalid config YAML: ${firstLine(yamlError.message)}`),
      );
    }
    const data = yield* Effect.try({
      catch: (error) => configError(`invalid config YAML: ${errorMessage(error)}`),
      try: () => document.toJS(),
    });
    return yield* parseConfigObject(data);
  });
}

function basenameOf(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index < 0 ? filePath : filePath.slice(index + 1);
}

function classifyProps(props: { boolean: boolean; name: string }[]): {
  booleans: number;
  escape: number;
  override: number;
} {
  let booleans = 0;
  let escape = 0;
  let override = 0;
  for (const prop of props) {
    if (prop.boolean) booleans += 1;
    if (isClassEscapeHatch(prop.name)) escape += 1;
    else if (isOverridePropName(prop.name)) override += 1;
  }
  return { booleans, escape, override };
}

function configError(message: string): CliError {
  return new CliError({ message });
}

function countMatches(text: string, regex: RegExp): { count: number; firstLine: number } {
  let count = 0;
  let firstLine = 1;
  for (const match of text.matchAll(regex)) {
    if (count === 0) firstLine = lineAt(text, match.index ?? 0);
    count += 1;
  }
  return { count, firstLine };
}

function countTypeAssertions(text: string): { count: number; firstLine: number } {
  const tokens: { index: number; value: string }[] = [];
  const tokenRegex = /[A-Za-z_$][\w$]*|[{}()=;*\n]/g;
  for (const match of text.matchAll(tokenRegex)) {
    tokens.push({ index: match.index ?? 0, value: match[0] });
  }
  const newlines: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\n") newlines.push(index);
  }
  let count = 0;
  let firstLine = 1;
  const specifierStack: boolean[] = [];
  let sawImport = false;
  let sawExport = false;
  let sawStar = false;
  let sawEquals = false;
  let prev = "";
  for (let cursor = 0; cursor < tokens.length; cursor += 1) {
    const token = tokens[cursor];
    if (token === undefined) continue;
    const value = token.value;
    if (value === "\n" || value === ";") {
      sawImport = false;
      sawExport = false;
      sawStar = false;
      sawEquals = false;
      prev = value;
      continue;
    }
    if (value === "{") {
      let back = cursor - 1;
      let word = "";
      while (back >= 0 && /\s/.test(tokens[back]?.value ?? "")) back -= 1;
      if (back >= 0) word = tokens[back]?.value ?? "";
      if (word === "type" && back > 0) word = tokens[back - 1]?.value ?? "";
      const multi = word;
      if (multi === "import" || multi === "export") {
        // keyword may be a previous token before type
      }
      let sawKeyword = false;
      let scan = cursor - 1;
      let skippedType = false;
      while (scan >= 0) {
        const current = tokens[scan]?.value ?? "";
        if (current === "\n" || current === ";") break;
        if (current === "import" || current === "export") { sawKeyword = true; break; }
        if (current === "type" && !skippedType) skippedType = true;
        else if (current === "{" || current === "}" || current === "=") break;
        scan -= 1;
      }
      specifierStack.push(sawKeyword);
      prev = value;
      continue;
    }
    if (value === "}") {
      specifierStack.pop();
      prev = value;
      continue;
    }
    if (value === "import") sawImport = true;
    if (value === "export") sawExport = true;
    if (value === "*") sawStar = true;
    if (value === "=") sawEquals = true;
    if (value === "as") {
      const next = tokens[cursor + 1]?.value ?? "";
      if (next === "const") { prev = value; continue; }
      if (sawImport && !sawEquals) { prev = value; continue; }
      if (sawExport && sawStar && !sawEquals) { prev = value; continue; }
      if (specifierStack.some(Boolean)) { prev = value; continue; }
      if (prev === "import" && !sawEquals) { prev = value; continue; }
      count += 1;
      if (count === 1) firstLine = lineIndexAt(newlines, token.index);
    }
    prev = value;
  }
  return { count, firstLine };
}

function decodeStringArray(
  value: unknown,
  key: string,
  validate: (entry: string, key: string) => string | undefined,
  fallback: readonly string[],
): { error?: string; value?: readonly string[] } {
  if (value === undefined) return { value: fallback };
  if (!Array.isArray(value)) return { error: `${key} must be a string array` };
  const entries: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return { error: `${key} must be a string array` };
    const error = validate(item, key);
    if (error !== undefined) return { error };
    entries.push(item);
  }
  return { value: entries };
}

function emptyMetrics(): Record<string, number> {
  return {
    "ui.ambiguous_story_components": 0,
    "ui.arbitrary_value_classes": 0,
    "ui.checks_failed": 0,
    "ui.checks_not_run": 0,
    "ui.checks_total": 9,
    "ui.components": 0,
    "ui.duplicate_component_names": 0,
    "ui.files_scanned": 0,
    "ui.findings_high_critical": 0,
    "ui.findings_low": 0,
    "ui.findings_medium": 0,
    "ui.findings_total": 0,
    "ui.guardrail_violations_total": 0,
    "ui.inline_styles": 0,
    "ui.primitive_boolean_props": 0,
    "ui.primitive_class_escape_hatches": 0,
    "ui.primitive_files": 0,
    "ui.primitive_import_files": 0,
    "ui.primitive_imports": 0,
    "ui.primitive_override_props": 0,
    "ui.raw_color_literals": 0,
    "ui.raw_controls": 0,
    "ui.source_files": 0,
    "ui.state_coverage": 0,
    "ui.stories": 0,
    "ui.story_components": 0,
    "ui.story_coverage": 0,
    "ui.style_drift_total": 0,
    "ui.symlinks_skipped": 0,
    "ui.try_catch_blocks": 0,
    "ui.type_assertions": 0,
    "ui.unmatched_stories": 0,
    "ui.unreadable_files": 0,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extensionOf(filePath: string): string {
  const index = filePath.lastIndexOf(".");
  return index < 0 ? "" : filePath.slice(index).toLowerCase();
}

function extractStyleContexts(
  file: ScannedFile,
): { arbitrary: number; colors: number; firstArbitrary: number; firstColor: number; firstInline: number; inline: number; tokens: number } {
  const rawSource = file.extension === ".vue" ? extractVueParts(file.content).template : file.content;
  const source = file.extension === ".vue" ? rawSource : maskComments(rawSource);
  const newlines: number[] = [];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") newlines.push(index);
  }
  const inTag = new Array<boolean>(source.length).fill(false);
  let tag = false;
  let tagQuote = "";
  let tagBrace = 0;
  for (let index = 0; index < source.length; index += 1) {
    inTag[index] = tag;
    const char = source[index] ?? "";
    if (!tag) {
      if (char === "<" && /[A-Za-z/]/.test(source[index + 1] ?? "")) tag = true;
      continue;
    }
    if (tagQuote !== "") {
      if (char === "\\") index += 1;
      else if (char === tagQuote) tagQuote = "";
      continue;
    }
    if (tagBrace > 0) {
      if (char === "{") tagBrace += 1;
      else if (char === "}") tagBrace -= 1;
      continue;
    }
    if (char === '"' || char === "'") tagQuote = char;
    else if (char === "{") tagBrace = 1;
    else if (char === ">" ) tag = false;
  }
  let arbitrary = 0;
  let colors = 0;
  let inline = 0;
  let firstArbitrary = 1;
  let firstColor = 1;
  let firstInline = 1;
  const colorRegex = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\b(?:rgba?|hsla?)\([^)]*\)/gi;
  const attrRegex = /(?<![\w-])(?::class|v-bind:class|:style|v-bind:style|className|class|style)\s*=\s*/g;
  for (const match of source.matchAll(attrRegex)) {
    const matchIndex = match.index ?? 0;
    if (inTag[matchIndex] !== true) continue;
    const attrName = match[0].split("=")[0]?.trim() ?? "";
    const isStyle = attrName.includes("style");
    let cursor = matchIndex + match[0].length;
    let value = "";
    let staticValue = true;
    if (source[cursor] === '"' || source[cursor] === "'") {
      const quote = source[cursor] ?? "";
      let end = cursor + 1;
      while (end < source.length) {
        if (source[end] === "\\") end += 2;
        else if (source[end] === quote) break;
        else end += 1;
      }
      if (end >= source.length) break;
      value = source.slice(cursor + 1, end);
      cursor = end + 1;
    } else if (source[cursor] === "{") {
      let depth = 0;
      let end = cursor;
      while (end < source.length) {
        const char = source[end] ?? "";
        if (char === "{") depth += 1;
        else if (char === "}") {
          depth -= 1;
          if (depth === 0) break;
        } else if (char === "'" || char === '"' || char === "`") {
          const quote = char;
          end += 1;
          while (end < source.length && source[end] !== quote) {
            if (source[end] === "\\") end += 1;
            end += 1;
          }
        }
        end += 1;
      }
      if (depth !== 0) break;
      const inner = source.slice(cursor + 1, end).trim();
      if (isStyle) {
        staticValue = inner.startsWith("{");
        value = inner;
      } else {
        value = inner;
      }
      cursor = end + 1;
    } else {
      staticValue = false;
    }
    const line = lineIndexAt(newlines, matchIndex);
    if (isStyle) {
      inline += 1;
      if (inline === 1) firstInline = line;
      if (staticValue) {
        const foundColors = countMatches(value, colorRegex);
        if (foundColors.count > 0) {
          if (colors === 0) firstColor = line;
          colors += foundColors.count;
        }
      }
    } else {
      const foundArb = countMatches(value, /\[[^\]]+\]/g);
      if (foundArb.count > 0) {
        if (arbitrary === 0) firstArbitrary = line;
        arbitrary += foundArb.count;
      }
      const foundColors = countMatches(value, colorRegex);
      if (foundColors.count > 0) {
        if (colors === 0) firstColor = line;
        colors += foundColors.count;
      }
    }
  }
  return {
    arbitrary,
    colors,
    firstArbitrary,
    firstColor,
    firstInline,
    inline,
    tokens: 0,
  };
}

function extractVueParts(source: string): { script: string; template: string } {
  const scripts: string[] = [];
  let currentLine = 1;
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of source.matchAll(scriptRegex)) {
    const matchIndex = match.index ?? 0;
    const openEnd = match[0].indexOf(">") + 1;
    const body = match[1] ?? "";
    const desiredLine = lineAt(source, matchIndex + openEnd);
    const prefix = "\n".repeat(Math.max(0, desiredLine - currentLine));
    scripts.push(prefix + body);
    currentLine = desiredLine + (body.match(/\n/g)?.length ?? 0);
  }
  const cleaned = source
    .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) => block.replace(/[^\n]/g, " "));
  let template = "";
  const tagRegex = /<\/?template\b[^>]*>/gi;
  let depth = 0;
  let contentStart = -1;
  let contentEnd = -1;
  for (const match of cleaned.matchAll(tagRegex)) {
    const tag = match[0];
    const start = match.index ?? 0;
    const closing = /^<\/template/i.test(tag);
    if (!closing) {
      if (depth === 0) contentStart = start + tag.length;
      depth += 1;
    } else if (depth > 0) {
      depth -= 1;
      if (depth === 0) {
        contentEnd = start;
        break;
      }
    }
  }
  if (contentStart >= 0 && contentEnd >= contentStart) {
    const prefix = "\n".repeat(Math.max(0, lineAt(cleaned, contentStart) - 1));
    template = prefix + cleaned.slice(contentStart, contentEnd);
  }
  return { script: scripts.join("\n"), template };
}

function finalizeFindings(raw: readonly RawFinding[]): AuditUiFinding[] {
  const ruleOrder = new Map<string, number>(
    auditUiFindingRuleIds.map((rule, index) => [rule, index]),
  );
  const sorted = [...raw].sort((left, right) => {
    const leftRule = ruleOrder.get(left.rule) ?? 999;
    const rightRule = ruleOrder.get(right.rule) ?? 999;
    if (leftRule !== rightRule) return leftRule - rightRule;
    const leftLocation = left.location ?? "";
    const rightLocation = right.location ?? "";
    if (leftLocation !== rightLocation) return leftLocation.localeCompare(rightLocation);
    if (left.line !== right.line) return left.line - right.line;
    return left.summary.localeCompare(right.summary);
  });
  return sorted.map((item, index) => ({
    evidence: item.evidence,
    id: `F${index + 1}`,
    ...(item.location !== undefined ? { location: item.location } : {}),
    severity: item.severity,
    summary: item.summary,
  }));
}

function findAngleBody(text: string, start: number): undefined | { body: string; end: number } {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === "<") depth += 1;
    if (char === ">") {
      depth -= 1;
      if (depth === 0) return { body: text.slice(start + 1, index), end: index + 1 };
    }
  }
  return undefined;
}

function findBlockBody(text: string, startIndex: number): string | undefined {
  const open = text.indexOf("{", startIndex);
  if (open < 0) return undefined;
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const char = text[index];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, index);
    }
  }
  return undefined;
}

function globToRegExp(pattern: string): RegExp {
  let output = "^";
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index] ?? "";
    if (char === "*") {
      let run = index;
      while (pattern[run] === "*") run += 1;
      const count = run - index;
      if (count >= 2) {
        if (pattern[run] === "/") {
          output += "(?:.*/)?";
          index = run + 1;
        } else {
          output += ".*";
          index = run;
        }
      } else {
        output += "[^/]*";
        index = run;
      }
    } else if (char === "?") {
      output += "[^/]";
      index += 1;
    } else if (char === "{") {
      const close = pattern.indexOf("}", index + 1);
      if (close > index + 1) {
        const alternatives = pattern
          .slice(index + 1, close)
          .split(",")
          .map((part) => escapeRegex(part))
          .join("|");
        output += `(?:${alternatives})`;
        index = close + 1;
      } else {
        output += "\\{";
        index += 1;
      }
    } else {
      output += escapeRegex(char);
      index += 1;
    }
  }
  output += "$";
  return new RegExp(output);
}

function invalid(message: string): CliError {
  return new CliError({ message });
}

function isClassEscapeHatch(name: string): boolean {
  return (
    name === "className" ||
    name === "class" ||
    name === "style" ||
    name.endsWith("ClassName") ||
    name.endsWith("Style")
  );
}

function isOverridePropName(name: string): boolean {
  return (
    !isClassEscapeHatch(name) &&
    (name.endsWith("Props") || /^(?:render|show|hide)(?:$|[A-Z])/.test(name))
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index && cursor < text.length; cursor += 1) {
    if (text[cursor] === "\n") line += 1;
  }
  return line;
}

function lineIndexAt(newlines: readonly number[], index: number): number {
  let low = 0;
  let high = newlines.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((newlines[mid] ?? 0) < index) low = mid + 1;
    else high = mid;
  }
  return low + 1;
}

function makeCheck(id: string, status: CheckStatus, evidence: string): AuditUiCheck {
  return { evidence, id, status };
}

function makeFinding(
  rule: string,
  severity: Severity,
  summaryBody: string,
  evidence: string,
  location: string | undefined,
  line: number,
): RawFinding {
  return {
    evidence,
    line,
    location,
    rule,
    severity,
    summary: `${rule}: ${summaryBody}`,
  };
}

function markupCode(file: ScannedFile): string {
  if (file.extension === ".vue") return extractVueParts(file.content).template;
  return maskJs(file.content, { maskStrings: true });
}

function maskComments(source: string): string {
  return maskJs(source, { maskStrings: false });
}

function maskJs(source: string, options: { maskStrings: boolean }): string {
  const chars = [...source];
  let state: "block" | "double" | "line" | "normal" | "single" | "template" = "normal";
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index] ?? "";
    const next = chars[index + 1] ?? "";
    if (state === "normal") {
      if (char === "/" && next === "/") {
        chars[index] = " ";
        chars[index + 1] = " ";
        index += 1;
        state = "line";
      } else if (char === "/" && next === "*") {
        chars[index] = " ";
        chars[index + 1] = " ";
        index += 1;
        state = "block";
      } else if (char === "'" || char === '"') {
        const quote = char;
        let scan = index + 1;
        let closed = false;
        while (scan < source.length && source[scan] !== "\n") {
          if (source[scan] === "\\") scan += 2;
          else if (source[scan] === quote) { closed = true; break; }
          else scan += 1;
        }
        if (closed) {
          state = quote === "'" ? "single" : "double";
          if (options.maskStrings) chars[index] = " ";
        }
      } else if (char === "`") {
        state = "template";
        if (options.maskStrings) chars[index] = " ";
      }
    } else if (state === "line") {
      if (char === "\n") {
        state = "normal";
      } else {
        chars[index] = " ";
      }
    } else if (state === "block") {
      if (char === "*" && next === "/") {
        chars[index] = " ";
        chars[index + 1] = " ";
        index += 1;
        state = "normal";
      } else if (char !== "\n") {
        chars[index] = " ";
      }
    } else {
      const quote = state === "single" ? "'" : state === "double" ? '"' : "`";
      if (char === "\\") {
        if (options.maskStrings) chars[index] = " ";
        if (index + 1 < chars.length && chars[index + 1] !== "\n") {
          if (options.maskStrings) chars[index + 1] = " ";
          index += 1;
        }
      } else if (char === quote) {
        if (options.maskStrings) chars[index] = " ";
        state = "normal";
      } else if (options.maskStrings && char !== "\n") {
        chars[index] = " ";
      }
    }
  }
  return chars.join("");
}

function matchesAny(relativePath: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => matchesUiGlob(relativePath, pattern));
}

function maybeWrite(
  input: AuditUiResult,
  options: {
    configDisplay: string;
    fs: FileSystem.FileSystem;
    path: Path.Path;
    rootReal: string;
    slug: string;
    today: string;
    write: boolean;
  },
): Effect.Effect<AuditUiResult, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  return Effect.gen(function* () {
    const { fs, path, rootReal, slug, today, write } = options;
    const withReason = (reason: string): AuditUiResult => {
      const effective = input.blockedReason ?? reason;
      return {
        ...input,
        blockedReason: effective,
        humanReview: {
          reasons: [...new Set([...input.humanReview.reasons, "blocked-scan"])].sort(),
          required: true,
        },
        outcome: "blocked",
        recommendation: "escalate",
        uncertainty: {
          basis: `Static scan blocked: ${effective}; static heuristics may miss or misclassify syntax.`,
          calibration: "uncalibrated",
          level: "high",
        },
      };
    };
    if (!write) return input;
    const dirs = ["docs/audits", "docs/reports"];
    for (const dir of dirs) {
      const expected = path.join(rootReal, ...dir.split("/"));
      const resolved = yield* resolvePathWithSymlinks(rootReal, dir, true);
      if (resolved.issue !== null || resolved.path !== expected) {
        return withReason("output-containment-failed");
      }
      const made = yield* Effect.result(fs.makeDirectory(expected, { recursive: true }));
      if (Result.isFailure(made)) return withReason("output-containment-failed");
    }
    const reserveDestination = (absolute: string) =>
      Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* Effect.result(
            fs.open(absolute, { flag: "wx", mode: 0o644, noFollow: true }),
          );
          if (Result.isSuccess(opened)) return "ok" as const;
          if (opened.failure.reason._tag === "AlreadyExists") return "exists" as const;
          return "error" as const;
        }),
      );
    let selected: undefined | { auditAbs: string; auditRel: string; reportAbs: string; reportRel: string };
    for (const suffix of ["", ...Array.from({ length: 99 }, (_, index) => `-${index + 2}`)]) {
      const auditRel = `docs/audits/${today}-ui-${slug}${suffix}.md`;
      const reportRel = `docs/reports/audit-ui-${today}-ui-${slug}${suffix}.report.json`;
      const reserved: string[] = [];
      let conflict = false;
      let unsafe = false;
      for (const rel of [auditRel, reportRel]) {
        const expected = path.resolve(rootReal, rel);
        const resolved = yield* resolvePathWithSymlinks(rootReal, rel, true);
        if (
          resolved.issue !== null ||
          resolved.path !== expected ||
          !isInside(resolved.path, rootReal, path)
        ) {
          unsafe = true;
          break;
        }
        const stat = yield* Effect.result(fs.lstat(expected));
        if (Result.isSuccess(stat)) {
          if (stat.success.type === "SymbolicLink") {
            unsafe = true;
            break;
          }
          conflict = true;
          break;
        }
        if (stat.failure.reason._tag !== "NotFound") {
          unsafe = true;
          break;
        }
        const claimed = yield* reserveDestination(expected);
        if (claimed === "error") {
          for (const file of reserved) yield* Effect.result(fs.remove(file));
          return withReason("artifact-write-failed");
        }
        if (claimed === "exists") {
          conflict = true;
          break;
        }
        reserved.push(expected);
      }
      if (unsafe) {
        for (const file of reserved) yield* Effect.result(fs.remove(file));
        return withReason("output-containment-failed");
      }
      if (!conflict) {
        selected = {
          auditAbs: path.resolve(rootReal, auditRel),
          auditRel,
          reportAbs: path.resolve(rootReal, reportRel),
          reportRel,
        };
        break;
      }
      for (const file of reserved) yield* Effect.result(fs.remove(file));
    }
    if (selected === undefined) return withReason("artifact-suffix-exhausted");
    const writtenResult: AuditUiResult = {
      ...input,
      auditPath: selected.auditRel,
      reportPath: selected.reportRel,
      subject: selected.auditRel,
    };
    const report = reportFromResult(writtenResult);
    const markdown = renderAuditMarkdown(
      writtenResult,
      today,
      options.configDisplay,
      slug,
    );
    const auditWrite = yield* Effect.result(
      writeTextFileSafely(fs, path, selected.auditAbs, markdown),
    );
    if (Result.isFailure(auditWrite)) {
      yield* Effect.result(fs.remove(selected.auditAbs));
      yield* Effect.result(fs.remove(selected.reportAbs));
      return withReason("artifact-write-failed");
    }
    const reportWrite = yield* Effect.result(
      writeTextFileSafely(
        fs,
        path,
        selected.reportAbs,
        `${JSON.stringify(sortKeysDeep(report), null, 2)}\n`,
      ),
    );
    if (Result.isFailure(reportWrite)) {
      yield* Effect.result(fs.remove(selected.reportAbs));
      const effectiveReason = input.blockedReason ?? "artifact-write-failed";
      return {
        ...input,
        auditPath: selected.auditRel,
        blockedReason: effectiveReason,
        humanReview: {
          reasons: [...new Set([...input.humanReview.reasons, "blocked-scan"])].sort(),
          required: true,
        },
        outcome: "blocked",
        recommendation: "escalate",
        subject: selected.auditRel,
        uncertainty: {
          basis:
            "Static scan blocked: artifact-write-failed; static heuristics may miss or misclassify syntax.",
          calibration: "uncalibrated",
          level: "high",
        },
      };
    }
    return writtenResult;
  });
}

function metricsForChecks(
  metrics: Record<string, number>,
  checks: readonly AuditUiCheck[],
  findings: readonly AuditUiFinding[],
): Record<string, number> {
  const updated = { ...metrics };
  updated["ui.checks_total"] = checks.length;
  updated["ui.checks_failed"] = checks.filter((check) => check.status === "fail").length;
  updated["ui.checks_not_run"] = checks.filter((check) => check.status === "not_run").length;
  updated["ui.findings_total"] = findings.length;
  updated["ui.findings_high_critical"] = 0;
  updated["ui.findings_medium"] = findings.filter((finding) => finding.severity === "medium").length;
  updated["ui.findings_low"] = findings.filter((finding) => finding.severity === "low").length;
  return updated;
}

function missingFieldEvidence(
  field: string,
  reason: "invalid config file" | "missing config file" | "not configured",
): string {
  return `${field} missing: ${reason}. Add or fix docs/agents/ui-audit.md.`;
}

function parentNameOf(filePath: string): string {
  const base = basenameOf(filePath);
  const parent = filePath.slice(0, Math.max(0, filePath.length - base.length - 1));
  return basenameOf(parent);
}

function parseConfigObject(data: unknown): Effect.Effect<UiAuditConfig, CliError> {
  return Effect.gen(function* () {
    if (!isPlainObject(data)) {
      return yield* Effect.fail(invalid("config frontmatter must be a mapping"));
    }
    for (const key of Object.keys(data)) {
      if (!allowedConfigKeys.has(key)) {
        return yield* Effect.fail(invalid(`unknown config key ${key}`));
      }
    }
    if (data.schemaVersion !== 1) {
      return yield* Effect.fail(invalid("schemaVersion must be 1"));
    }
    const sourcesResult = decodeStringArray(data.sources, "sources", validateEntryPath, defaultSources);
    if (sourcesResult.error !== undefined) return yield* Effect.fail(invalid(sourcesResult.error));
    const storiesResult = decodeStringArray(data.stories, "stories", validateEntryPath, defaultStories);
    if (storiesResult.error !== undefined) return yield* Effect.fail(invalid(storiesResult.error));
    const ignoreResult = decodeStringArray(data.ignore, "ignore", validateEntryPath, defaultIgnore);
    if (ignoreResult.error !== undefined) return yield* Effect.fail(invalid(ignoreResult.error));
    const statesResult = decodeStringArray(
      data.states,
      "states",
      (entry, key) =>
        entry.trim() === "" || entry.includes("\u0000")
          ? `${key} contains an invalid entry`
          : undefined,
      defaultStates,
    );
    if (statesResult.error !== undefined) return yield* Effect.fail(invalid(statesResult.error));
    let paths: readonly string[] = [];
    let imports: readonly string[] = [];
    if (data.primitives !== undefined) {
      if (!isPlainObject(data.primitives)) {
        return yield* Effect.fail(invalid("primitives must be an object"));
      }
      for (const key of Object.keys(data.primitives)) {
        if (!allowedPrimitiveKeys.has(key)) {
          return yield* Effect.fail(invalid(`unknown primitives key ${key}`));
        }
      }
      const pathsResult = decodeStringArray(
        data.primitives.paths,
        "primitives.paths",
        validateEntryPath,
        [],
      );
      if (pathsResult.error !== undefined) return yield* Effect.fail(invalid(pathsResult.error));
      const importsResult = decodeStringArray(
        data.primitives.imports,
        "primitives.imports",
        validateModuleEntry,
        [],
      );
      if (importsResult.error !== undefined) return yield* Effect.fail(invalid(importsResult.error));
      paths = pathsResult.value ?? [];
      imports = importsResult.value ?? [];
    }
    let guardrails: readonly ("try-catch" | "type-assertions")[] = defaultGuardrails;
    if (data.guardrails !== undefined) {
      if (!Array.isArray(data.guardrails)) {
        return yield* Effect.fail(invalid("guardrails must be a string array"));
      }
      const values: ("try-catch" | "type-assertions")[] = [];
      for (const item of data.guardrails) {
        if (typeof item !== "string" || !allowedGuardrails.has(item)) {
          return yield* Effect.fail(invalid("guardrails contains an invalid entry"));
        }
        values.push(item === "type-assertions" ? "type-assertions" : "try-catch");
      }
      guardrails = values;
    }
    return {
      guardrails,
      ignore: ignoreResult.value ?? defaultIgnore,
      primitives: { imports, paths },
      schemaVersion: 1,
      sources: sourcesResult.value ?? defaultSources,
      states: statesResult.value ?? defaultStates,
      stories: storiesResult.value ?? defaultStories,
    };
  });
}

function parseObjectTypeMembers(body: string): { name: string; type: string }[] {
  const members: { name: string; type: string }[] = [];
  const cleaned = body.replace(/\/\/.*$/gm, "");
  const regex = /(?:^|[;\n,])\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*:\s*([^;\n]+)/g;
  for (const match of cleaned.matchAll(regex)) {
    const name = match[1] ?? "";
    const type = match[2] ?? "";
    if (name !== "") members.push({ name, type });
  }
  return members;
}

function parseTsProps(
  source: string,
  _rel: string,
): { assumptions: { impact: "low"; text: string }[]; lines: Map<string, number>; props: { boolean: boolean; name: string; }[]; } {
  const props: { boolean: boolean; name: string; }[] = [];
  const lines = new Map<string, number>();
  const assumptions: { impact: "low"; text: string }[] = [];
  const text = maskJs(source, { maskStrings: true });
  const declarationRegex = /\b(?:interface|type)\s+([A-Za-z_$][\w$]*)\s*(?:=\s*)?/g;
  for (const match of text.matchAll(declarationRegex)) {
    const name = match[1] ?? "";
    if (!name.endsWith("Props")) continue;
    const body = findBlockBody(text, (match.index ?? 0) + match[0].length);
    if (body === undefined) continue;
    for (const member of parseObjectTypeMembers(body)) {
      props.push({ boolean: /\bboolean\b/.test(member.type), name: member.name });
      if (!lines.has(member.name)) {
        const found = source.indexOf(member.name);
        lines.set(member.name, found >= 0 ? lineAt(source, found) : 1);
      }
    }
  }
  const inlinePatterns = [/}\s*:\s*/g, /\bprops\s*:\s*/g];
  for (const pattern of inlinePatterns) {
    for (const match of text.matchAll(pattern)) {
      const body = findBlockBody(text, (match.index ?? 0) + match[0].length);
      if (!body?.includes(":")) continue;
      for (const member of parseObjectTypeMembers(body)) {
        props.push({ boolean: /\bboolean\b/.test(member.type), name: member.name });
        if (!lines.has(member.name)) {
          const found = source.indexOf(member.name);
          lines.set(member.name, found >= 0 ? lineAt(source, found) : 1);
        }
      }
    }
  }
  return { assumptions, lines, props };
}

function parseVueProps(
  script: string,
  rel: string,
): { assumptions: { impact: "low"; text: string }[]; lines: Map<string, number>; props: { boolean: boolean; name: string; }[]; } {
  const props: { boolean: boolean; name: string; }[] = [];
  const lines = new Map<string, number>();
  const assumptions: { impact: "low"; text: string }[] = [];
  const text = maskComments(script);
  const maskedText = maskJs(script, { maskStrings: true });
  const addProp = (name: string, boolean: boolean) => {
    props.push({ boolean, name });
    if (!lines.has(name)) {
      const found = script.indexOf(name);
      lines.set(name, found >= 0 ? lineAt(script, found) : 1);
    }
  };
  const localTypeBody = (name: string): string | undefined => {
    const escaped = escapeRegex(name);
    const iface = new RegExp(`\\binterface\\s+${escaped}\\s*`).exec(maskedText);
    if (iface !== null) {
      const body = findBlockBody(maskedText, (iface.index ?? 0) + iface[0].length);
      if (body !== undefined) return body;
    }
    const typeMatch = new RegExp(`\\btype\\s+${escaped}\\s*=\\s*`).exec(maskedText);
    if (typeMatch !== null) {
      const body = findBlockBody(maskedText, (typeMatch.index ?? 0) + typeMatch[0].length);
      if (body !== undefined) return body;
    }
    return undefined;
  };
  const defineRegex = /\bdefineProps\b/g;
  for (const match of maskedText.matchAll(defineRegex)) {
    let cursor = (match.index ?? 0) + match[0].length;
    while (cursor < text.length && /\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] === "<") {
      const angle = findAngleBody(text, cursor);
      if (angle === undefined) continue;
      const typeText = angle.body.trim();
      if (typeText.startsWith("{")) {
        for (const member of parseObjectTypeMembers(typeText.slice(1, -1))) {
          addProp(member.name, /\bboolean\b/.test(member.type));
        }
      } else if (/^[A-Za-z_$][\w$]*$/.test(typeText)) {
        const body = localTypeBody(typeText);
        if (body === undefined) {
          assumptions.push({
            impact: "low",
            text: `Unresolved Vue prop type ${typeText} in ${rel}`,
          });
        } else {
          for (const member of parseObjectTypeMembers(body)) {
            addProp(member.name, /\bboolean\b/.test(member.type));
          }
        }
      }
      cursor = angle.end;
    }
    while (cursor < text.length && /\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] !== "(") continue;
    cursor += 1;
    while (cursor < text.length && /\s/.test(text[cursor] ?? "")) cursor += 1;
    if (text[cursor] === "[" ) {
      const close = text.indexOf("]", cursor);
      if (close > cursor) {
        const body = text.slice(cursor + 1, close);
        for (const item of body.matchAll(/["']([^"']+)["']/g)) {
          const name = item[1] ?? "";
          if (name !== "") addProp(name, false);
        }
      }
    } else if (text[cursor] === "{") {
      const body = findBlockBody(text, cursor);
      if (body !== undefined) {
        for (const part of splitTopLevel(body, ",")) {
          const colon = part.indexOf(":");
          if (colon < 0) continue;
          const rawName = part.slice(0, colon).trim().replace(/^["']|["']$/g, "");
          const value = part.slice(colon + 1);
          if (rawName !== "" && /^[A-Za-z_$][\w$]*$/.test(rawName)) {
            addProp(rawName, /\bBoolean\b/.test(value));
          }
        }
      }
    }
  }
  const uniqueAssumptions = new Map<string, { impact: "low"; text: string }>();
  for (const assumption of assumptions) uniqueAssumptions.set(assumption.text, assumption);
  return { assumptions: [...uniqueAssumptions.values()], lines, props };
}

function renderAuditMarkdown(
  result: AuditUiResult,
  today: string,
  configDisplay: string,
  slug: string,
): string {
  const configCheck = result.checks.find((check) => check.id === "config");
  const lines: string[] = [
    "---",
    `title: UI health audit ${today}`,
    `status: ${result.outcome === "pass" ? "active" : "draft"}`,
    `date: ${today}`,
    "---",
    "",
    `# UI health audit ${today}`,
    "",
    "## Scope",
    "",
    `- Target: ${slug}`,
    `- Config: ${configDisplay} (status: ${configCheck?.status ?? "not_run"})`,
    `- Files scanned: ${result.metrics["ui.files_scanned"]} (sources ${result.metrics["ui.source_files"]}, stories ${result.metrics["ui.stories"]})`,
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "| --- | --- |",
  ];
  for (const key of Object.keys(result.metrics).sort()) {
    lines.push(`| ${key} | ${result.metrics[key]} |`);
  }
  lines.push("", "## Checks", "", "| Id | Status | Evidence |", "| --- | --- | --- |");
  for (const check of result.checks) {
    lines.push(`| ${check.id} | ${check.status} | ${check.evidence ?? ""} |`);
  }
  lines.push("", "## Findings", "");
  if (result.findings.length === 0) {
    lines.push("No findings.");
  } else {
    for (const finding of result.findings) {
      lines.push(`### ${finding.id}. ${finding.summary}`, "");
      lines.push(`- **Location:** ${finding.location ?? "none"}`);
      lines.push(`- **Severity:** ${finding.severity}`);
      lines.push(`- **Evidence:** ${finding.evidence}`);
      lines.push(`- **Summary:** ${finding.summary}`, "");
    }
    lines.pop();
  }
  lines.push("", "## Config", "", `- Path: ${configDisplay}`);
  if (configCheck !== undefined) {
    lines.push(`- Status: ${configCheck.status}`);
    lines.push(`- Evidence: ${configCheck.evidence ?? ""}`);
    if (configCheck.status !== "pass") {
      lines.push(`Remediation: ${configCheck.evidence ?? ""}`);
    }
  }
  lines.push("", "## Assumptions and open questions", "");
  if (result.assumptions.length === 0) {
    lines.push("Assumptions: None");
  } else {
    for (const assumption of result.assumptions) {
      lines.push(`- ${assumption.text}`);
    }
  }
  if (result.openQuestions.length === 0) {
    lines.push("Open questions: None");
  } else {
    for (const question of result.openQuestions) {
      lines.push(`- Open question: ${question}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function reportFromResult(result: AuditUiResult): AuditUiReport {
  return {
    assumptions: result.assumptions,
    checks: result.checks,
    findings: result.findings,
    humanReview: result.humanReview,
    metrics: result.metrics,
    openQuestions: result.openQuestions,
    outcome: result.outcome,
    recommendation: result.recommendation,
    schemaVersion: 1,
    skill: "audit-ui",
    skillVersion: result.skillVersion,
    subject: result.subject,
    uncertainty: result.uncertainty,
  };
}

function skillVersionFor(fs: FileSystem.FileSystem): Effect.Effect<string, never> {
  return Effect.gen(function* () {
    const skillPath = fileURLToPath(new URL("../SKILL.md", import.meta.url));
    const scriptPath = fileURLToPath(import.meta.url);
    const skill = yield* Effect.result(fs.readFileString(skillPath));
    const script = yield* Effect.result(fs.readFileString(scriptPath));
    if (Result.isFailure(skill) || Result.isFailure(script)) {
      return "sha256:unavailable";
    }
    const hash = createHash("sha256")
      .update(skill.success)
      .update("\n")
      .update(script.success)
      .digest("hex");
    return `sha256:${hash}`;
  });
}

function slugify(value: string): string {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return normalized === "" ? "repo" : normalized;
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (isRecord(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeysDeep(value[key]);
    }
    return sorted;
  }
  return value;
}

function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(" || char === "{" || char === "[") depth += 1;
    if (char === ")" || char === "}" || char === "]") depth -= 1;
    if (char === separator && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current !== "") parts.push(current);
  return parts;
}

function syntaxCode(file: ScannedFile): string {
  if (file.extension === ".vue") return extractVueParts(file.content).script;
  return file.content;
}


function uncertaintyFor(
  outcome: Outcome,
  checks: readonly AuditUiCheck[],
  blockedReason: string | undefined,
): AuditUiReport["uncertainty"] {
  if (outcome === "blocked") {
    return {
      basis: `Static scan blocked: ${blockedReason ?? "unknown"}; static heuristics may miss or misclassify syntax.`,
      calibration: "uncalibrated",
      level: "high",
    };
  }
  if (outcome === "partial") {
    const notRun = checks
      .filter((check) => check.status === "not_run")
      .map((check) => check.id)
      .join(", ");
    const failed = checks
      .filter((check) => check.status === "fail")
      .map((check) => check.id)
      .join(", ");
    return {
      basis: `Static scan incomplete; not_run checks: ${notRun === "" ? "none" : notRun}; failed checks: ${failed === "" ? "none" : failed}; static heuristics may miss or misclassify syntax.`,
      calibration: "uncalibrated",
      level: "medium",
    };
  }
  return {
    basis:
      "Static scan completed with all required checks evaluated; static heuristics may miss or misclassify syntax.",
    calibration: "uncalibrated",
    level: "low",
  };
}

function validateEntryPath(entry: string, key: string): string | undefined {
  if (
    entry.length > 256 ||
    entry.trim() === "" ||
    entry.includes("\u0000") ||
    entry.includes("\\") ||
    entry.startsWith("/") ||
    /^[A-Za-z]:\//.test(entry)
  ) {
    return `${key} contains an invalid entry`;
  }
  for (const segment of entry.split("/")) {
    if (segment === "" || segment === "." || segment === "..") {
      return `${key} contains an invalid entry`;
    }
  }
  return undefined;
}

function validateModuleEntry(entry: string, key: string): string | undefined {
  if (
    entry.trim() === "" ||
    entry.includes("\u0000") ||
    entry.includes("\\") ||
    /\s/.test(entry) ||
    entry.startsWith("/")
  ) {
    return `${key} contains an invalid entry`;
  }
  if (!moduleSpecifierRegexes.some((regex) => regex.test(entry))) {
    return `${key} contains an invalid entry`;
  }
  const segments = entry.replace(/^\.\//, "").replace(/^~\//, "").split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return `${key} contains an invalid entry`;
  }
  return undefined;
}

const program = Effect.gen(function* () {
  const parsed = yield* parseAuditUiArgs(process.argv.slice(2));
  if (parsed.help) {
    yield* Console.log(auditUiUsage);
    return 0;
  }
  const fs = yield* FileSystem.FileSystem;
  const skillVersion = yield* skillVersionFor(fs);
  const result = yield* auditUi({
    ...(parsed.config !== undefined ? { configPath: parsed.config } : {}),
    root: parsed.root ?? process.cwd(),
    skillVersion,
    write: parsed.write,
  });
  yield* Console.log(JSON.stringify(sortKeysDeep(result), null, 2));
  return result.outcome === "blocked" ? 1 : 0;
});

const entrypointMeta: ImportMeta & { readonly main?: boolean } = import.meta;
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
