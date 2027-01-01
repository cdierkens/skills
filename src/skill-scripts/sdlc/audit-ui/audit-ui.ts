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
import { CliError, errorMessage } from "../../../core/errors";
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

interface CodeBlock {
  index: DelimiterIndex;
  lineAt: (index: number) => number;
  masked: string;
  text: string;
}

interface DelimiterIndex {
  anglePairs: Map<number, number>;
  braceCloseToOpen: Map<number, number>;
  bracePairs: Map<number, number>;
  bracketPairs: Map<number, number>;
  openingBraces: number[];
  semicolons: number[];
}

interface FileAnalysis {
  blocks: CodeBlock[];
  tags: JsxTag[];
  templateTags: JsxTag[];
}

interface JsxTag {
  attrs: JsxTagAttribute[];
  line: number;
  name: string;
}

interface JsxTagAttribute {
  kind: "expr" | "none" | "string" | "unquoted";
  line: number;
  name: string;
  value: string;
}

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
  analysis: FileAnalysis;
  content: string;
  extension: string;
  isPrimitive: boolean;
  isStory: boolean;
  matchesPrimitivePaths: boolean;
  rel: string;
}

type Severity = "low" | "medium";

const supportedSourceExtensions = [".ts", ".tsx", ".js", ".jsx", ".vue"];
const supportedStoryExtensions = [".ts", ".tsx", ".js", ".jsx"];
const componentExtensions = [".tsx", ".jsx", ".vue"];
const rawControlTags = ["button", "input", "select", "textarea", "label"];
const regexEndMarker = "\u0001";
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

type GlobToken =
  | { alternatives: readonly string[]; kind: "group" }
  | { kind: "doubleStar" }
  | { kind: "globstarSlash" }
  | { kind: "literal"; value: string }
  | { kind: "qmark" }
  | { kind: "star" };

type LexFrame =
  | { attrBraceDepth: number; expr: boolean; jsx: boolean; kind: "code"; lastToken: string; returnInfo: "jsxChild" | "normal" | "tagAttr" | "template"; }
  | { attrs: JsxTagAttribute[]; closing: boolean; kind: "jsxTag"; line: number; name: string; pendingAttr: JsxTagAttribute | undefined; pendingExprStart: number; selfClosing: boolean; start: number; }
  | { jsx: boolean; kind: "template"; stackDepthBefore: number; start: number; }
  | { kind: "jsxChildren" };

interface ParsedObjectMember {
  line: number;
  name: string;
  type: string;
}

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
            if (!symlinksSkipped.includes(rel)) symlinksSkipped.push(rel);
            continue;
          }
          const read = yield* Effect.result(fs.readFileString(resolved.path));
          if (Result.isFailure(read)) {
            unreadableFiles.push(rel);
            continue;
          }
          const extension = extensionOf(rel);
          const matchesPrimitivePaths = matchesAny(rel, config.primitives.paths);
          scannedFiles.push({
            analysis: analyzeFile(read.success, extension),
            content: read.success,
            extension,
            isPrimitive: matchesPrimitivePaths && componentExtensions.includes(extension),
            isStory,
            matchesPrimitivePaths,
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
        if (file.matchesPrimitivePaths) continue;
        const matches = countRawControls(file);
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
        const fileBindings = countPrimitiveImports(file.analysis.blocks, config.primitives.imports);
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
        existing.contents.push(stripComments(file.content));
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
            ? parseVueProps(file.analysis.blocks, file.rel)
            : parseTsProps(file.analysis.blocks);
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
      if (countTypeAssertionsEnabled) {
        const assertions = countTypeAssertionsInBlocks(file.analysis.blocks);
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
        const attempts = countTryBlocksInBlocks(file.analysis.blocks);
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
  const tokens = tokenizeGlob(pattern);
  let current = new Set<number>();
  current.add(0);
  const pathLength = relativePosixPath.length;
  for (const token of tokens) {
    if (current.size === 0) return false;
    const next = new Set<number>();
    if (token.kind === "literal") {
      for (const position of current) {
        if (relativePosixPath[position] === token.value) next.add(position + 1);
      }
    } else if (token.kind === "qmark") {
      for (const position of current) {
        if (
          position < pathLength &&
          relativePosixPath[position] !== "/"
        ) {
          next.add(position + 1);
        }
      }
    } else if (token.kind === "group") {
      for (const position of current) {
        for (const alternative of token.alternatives) {
          if (relativePosixPath.startsWith(alternative, position)) {
            next.add(position + alternative.length);
          }
        }
      }
    } else if (token.kind === "star") {
      let active = false;
      for (let position = 0; position <= pathLength; position += 1) {
        const reachable = current.has(position);
        if (position === 0) {
          active = reachable;
          if (reachable) next.add(0);
        } else {
          const can: boolean = reachable || (active && relativePosixPath[position - 1] !== "/");
          if (can) next.add(position);
          active = can;
        }
      }
    } else if (token.kind === "doubleStar") {
      let minimum = pathLength + 1;
      for (const position of current) minimum = Math.min(minimum, position);
      for (let position = minimum; position <= pathLength; position += 1) {
        next.add(position);
      }
    } else {
      let minimum = pathLength + 1;
      for (const position of current) {
        minimum = Math.min(minimum, position);
        next.add(position);
      }
      for (let position = minimum + 1; position <= pathLength; position += 1) {
        if (relativePosixPath[position - 1] === "/") next.add(position);
      }
    }
    current = next;
  }
  return current.has(pathLength);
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
        configError("invalid config YAML: malformed frontmatter"),
      );
    }
    const data = yield* Effect.try({
      catch: (_error) => configError("invalid config YAML: malformed frontmatter"),
      try: () => document.toJS(),
    });
    return yield* parseConfigObject(data);
  });
}

function analyzeFile(content: string, extension: string): FileAnalysis {
  if (extension === ".vue") {
    const parts = extractVueParts(content);
    const blocks: CodeBlock[] = [];
    for (const script of parts.scripts) {
      const lineAt = makeLineLookup(script.text, script.baseLine);
      const lexed = lexMarkupCode(script.text, { baseLine: script.baseLine, jsx: false });
      blocks.push({
        index: buildDelimiterIndex(lexed.masked),
        lineAt,
        masked: lexed.masked,
        text: script.text,
      });
    }
    const templateTags =
      parts.template === undefined
        ? []
        : scanTemplateTags(parts.template.text, parts.template.baseLine);
    return { blocks, tags: [], templateTags };
  }
  const jsx = extension !== ".ts";
  const lineAt = makeLineLookup(content, 1);
  const lexed = lexMarkupCode(content, { baseLine: 1, jsx });
  return {
    blocks: [
      {
        index: buildDelimiterIndex(lexed.masked),
        lineAt,
        masked: lexed.masked,
        text: content,
      },
    ],
    tags: lexed.tags,
    templateTags: [],
  };
}

function asciiLower(text: string): string {
  const chars = text.split("");
  for (let index = 0; index < chars.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 65 && code <= 90) chars[index] = String.fromCharCode(code + 32);
  }
  return chars.join("");
}

function basenameOf(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index < 0 ? filePath : filePath.slice(index + 1);
}

function blockedResult(
  input: AuditUiResult,
  reason: string,
  overrides: { auditPath?: string; subject?: string } = {},
): AuditUiResult {
  const effective = input.blockedReason ?? reason;
  return {
    ...input,
    ...(overrides.auditPath !== undefined ? { auditPath: overrides.auditPath } : {}),
    ...(overrides.subject !== undefined ? { subject: overrides.subject } : {}),
    blockedReason: effective,
    humanReview: {
      reasons: [
        ...new Set([
          ...input.humanReview.reasons.filter((reason) => reason !== "partial-scan"),
          "blocked-scan",
        ]),
      ].sort(),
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
}

function buildDelimiterIndex(masked: string): DelimiterIndex {
  const anglePairs = new Map<number, number>();
  const braceCloseToOpen = new Map<number, number>();
  const bracePairs = new Map<number, number>();
  const bracketPairs = new Map<number, number>();
  const openingBraces: number[] = [];
  const semicolons: number[] = [];
  const angleStack: number[] = [];
  const braceStack: number[] = [];
  const bracketStack: number[] = [];
  for (let index = 0; index < masked.length; index += 1) {
    const char = masked[index] ?? "";
    if (char === "{") {
      braceStack.push(index);
      openingBraces.push(index);
    } else if (char === "}") {
      const open = braceStack.pop();
      if (open !== undefined) {
        bracePairs.set(open, index);
        braceCloseToOpen.set(index, open);
      }
    } else if (char === "[") {
      bracketStack.push(index);
    } else if (char === "]") {
      const open = bracketStack.pop();
      if (open !== undefined) bracketPairs.set(open, index);
    } else if (char === "<") {
      angleStack.push(index);
    } else if (char === ">") {
      if (index > 0 && masked[index - 1] === "=") continue;
      const open = angleStack.pop();
      if (open !== undefined) anglePairs.set(open, index);
    } else if (char === ";") {
      semicolons.push(index);
    }
  }
  return {
    anglePairs,
    braceCloseToOpen,
    bracePairs,
    bracketPairs,
    openingBraces,
    semicolons,
  };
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

function countArbitraryTokens(value: string): number {
  let count = 0;
  let index = 0;
  while (index < value.length) {
    const open = value.indexOf("[", index);
    if (open < 0) break;
    const close = value.indexOf("]", open + 1);
    if (close < 0) break;
    if (close === open + 1) {
      index = open + 1;
      continue;
    }
    count += 1;
    index = close + 1;
  }
  return count;
}

function countColorLiterals(value: string): number {
  let count = 0;
  const lower = value.toLowerCase();
  let noClosingParen = false;
  let index = 0;
  while (index < value.length) {
    const char = value[index] ?? "";
    if (char === "#") {
      let end = index + 1;
      while (end < value.length && isHexDigit(value[end] ?? "")) end += 1;
      const run = end - index - 1;
      const next = value[end] ?? "";
      if (
        (run === 3 || run === 4 || run === 6 || run === 8) &&
        (end >= value.length || !isWordChar(next))
      ) {
        count += 1;
      }
      index = end > index + 1 ? end : index + 1;
      continue;
    }
    if (
      !noClosingParen &&
      (index === 0 ||
        !isWordChar(value[index - 1] ?? ""))
    ) {
      let open = -1;
      if (lower.startsWith("rgba(", index)) open = index + 4;
      else if (lower.startsWith("rgb(", index)) open = index + 3;
      else if (lower.startsWith("hsla(", index)) open = index + 4;
      else if (lower.startsWith("hsl(", index)) open = index + 3;
      if (open >= 0) {
        const close = value.indexOf(")", open + 1);
        if (close >= 0) {
          count += 1;
          index = close + 1;
          continue;
        }
        noClosingParen = true;
      }
    }
    index += 1;
  }
  return count;
}

function countPrimitiveImports(
  blocks: readonly CodeBlock[],
  allowedImports: readonly string[],
): number {
  let totalBindings = 0;
  for (const block of blocks) {
    const masked = block.masked;
    const original = block.text;
    let consumedUntil = -1;
    for (const match of masked.matchAll(/\bimport\b/g)) {
      const importIndex = match.index ?? 0;
      if (importIndex < consumedUntil) continue;
      if (importIndex > 0) {
        let previous = importIndex - 1;
        while (previous >= 0 && /\s/.test(masked[previous] ?? "")) previous -= 1;
        if (previous >= 0 && masked[previous] === ".") continue;
      }
      let cursor = skipWhitespace(masked, importIndex + 6);
      if (cursor >= masked.length) continue;
      const firstChar = masked[cursor] ?? "";
      if (firstChar === "." || firstChar === "(") continue;
      if (original[cursor] === "'" || original[cursor] === '"') continue;
      if (readWordAt(masked, cursor).word === "type") {
        const afterType = skipWhitespace(masked, cursor + 4);
        const nextChar = masked[afterType] ?? "";
        const nextWord = readWordAt(masked, afterType).word;
        const typeModifier =
          nextChar === "{" ||
          nextChar === "*" ||
          (nextWord !== "" && nextWord !== "from");
        if (typeModifier) {
          cursor = afterType;
          continue;
        }
      }
      let bindings = 0;
      const parseNamed = (open: number): undefined | { bindings: number; end: number } => {
        const close = block.index.bracePairs.get(open);
        if (close === undefined) return undefined;
        let count = 0;
        let segmentStart = open + 1;
        const finishSegment = (end: number) => {
          const segment = masked.slice(segmentStart, end).trim();
          if (segment === "") return;
          const word = readWordAt(segment, 0);
          if (word.word === "type" && word.end < segment.length) return;
          count += 1;
        };
        for (let scan = open + 1; scan <= close; scan += 1) {
          if (scan === close || masked[scan] === ",") {
            finishSegment(scan);
            segmentStart = scan + 1;
          }
        }
        return { bindings: count, end: close + 1 };
      };
      const parseNamespace = (at: number): undefined | { end: number } => {
        let scan = skipWhitespace(masked, at + 1);
        const asWord = readWordAt(masked, scan);
        if (asWord.word !== "as") return undefined;
        scan = skipWhitespace(masked, asWord.end);
        const local = readWordAt(masked, scan);
        if (local.word === "") return undefined;
        return { end: local.end };
      };
      const parseFrom = (at: number): undefined | { end: number; specifier: string } => {
        let scan = skipWhitespace(masked, at);
        const fromWord = readWordAt(masked, scan);
        if (fromWord.word !== "from") return undefined;
        scan = skipWhitespace(masked, fromWord.end);
        const quote = original[scan] ?? "";
        if (quote !== "'" && quote !== '"') return undefined;
        let end = scan + 1;
        while (end < original.length) {
          const c = original[end] ?? "";
          if (c === "\\") {
            end += 2;
            continue;
          }
          if (c === quote) break;
          if (c === "\n") return undefined;
          end += 1;
        }
        if (end >= original.length) return undefined;
        return { end: end + 1, specifier: original.slice(scan + 1, end) };
      };
      if (masked[cursor] === "*") {
        const namespace = parseNamespace(cursor);
        if (namespace !== undefined) {
          bindings += 1;
          cursor = namespace.end;
          const from = parseFrom(cursor);
          if (from !== undefined) {
            cursor = from.end;
            if (allowedImports.some((entry) => from.specifier === entry || from.specifier.startsWith(`${entry}/`))) {
              totalBindings += bindings;
            }
          }
        }
      } else if (masked[cursor] === "{") {
        const named = parseNamed(cursor);
        if (named !== undefined) {
          bindings += named.bindings;
          cursor = named.end;
          consumedUntil = named.end;
          const from = parseFrom(cursor);
          if (from !== undefined) {
            cursor = from.end;
            if (allowedImports.some((entry) => from.specifier === entry || from.specifier.startsWith(`${entry}/`))) {
              totalBindings += bindings;
            }
          }
        }
      } else {
        const defaultWord = readWordAt(masked, cursor);
        if (defaultWord.word === "") continue;
        bindings += 1;
        cursor = skipWhitespace(masked, defaultWord.end);
        if (masked[cursor] === ",") {
          cursor = skipWhitespace(masked, cursor + 1);
          if (masked[cursor] === "*") {
            const namespace = parseNamespace(cursor);
            if (namespace === undefined) continue;
            bindings += 1;
            cursor = namespace.end;
          } else if (masked[cursor] === "{") {
            const named = parseNamed(cursor);
            if (named === undefined) continue;
            bindings += named.bindings;
            cursor = named.end;
            consumedUntil = named.end;
          } else {
            continue;
          }
        }
        const from = parseFrom(cursor);
        if (from !== undefined) {
          cursor = from.end;
          if (allowedImports.some((entry) => from.specifier === entry || from.specifier.startsWith(`${entry}/`))) {
            totalBindings += bindings;
          }
        }
      }
    }
  }
  return totalBindings;
}

function countRawControls(file: ScannedFile): { count: number; firstLine: number } {
  if (file.extension === ".vue") {
    return countRawTags(file.analysis.templateTags);
  }
  if (file.extension === ".ts") {
    return countRawPlain(file.analysis.blocks);
  }
  return countRawTags(file.analysis.tags);
}

function countRawPlain(blocks: readonly CodeBlock[]): { count: number; firstLine: number } {
  const tagPattern = rawControlTags.join("|");
  const regex = new RegExp(`<(${tagPattern})(?=[\\s/>]|$)`, "g");
  let count = 0;
  let firstLine = 1;
  for (const block of blocks) {
    for (const match of block.masked.matchAll(regex)) {
      if (count === 0) firstLine = block.lineAt(match.index ?? 0);
      count += 1;
    }
  }
  return { count, firstLine };
}

function countRawTags(tags: readonly JsxTag[]): { count: number; firstLine: number } {
  let count = 0;
  let firstLine = 1;
  const sorted = [...tags].sort((left, right) => left.line - right.line);
  for (const tag of sorted) {
    if (!rawControlTags.includes(tag.name)) continue;
    if (count === 0) firstLine = tag.line;
    count += 1;
  }
  return { count, firstLine };
}

function countTryBlocksInBlocks(
  blocks: readonly CodeBlock[],
): { count: number; firstLine: number } {
  let total = 0;
  let firstLine = 1;
  for (const block of blocks) {
    const regex = /\btry\s*\{/g;
    let first = 1;
    let found = 0;
    for (const match of block.masked.matchAll(regex)) {
      if (found === 0) first = block.lineAt(match.index ?? 0);
      found += 1;
    }
    if (found > 0) {
      if (total === 0) firstLine = first;
      else firstLine = Math.min(firstLine, first);
      total += found;
    }
  }
  return { count: total, firstLine };
}

function countTypeAssertions(
  masked: string,
  lineAt: (index: number) => number,
): { count: number; firstLine: number } {
  const length = masked.length;
  const nonExpressionWords = new Set([
    "as",
    "async",
    "await",
    "catch",
    "class",
    "const",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "export",
    "extends",
    "finally",
    "for",
    "function",
    "if",
    "implements",
    "import",
    "in",
    "instanceof",
    "interface",
    "keyof",
    "let",
    "new",
    "of",
    "private",
    "protected",
    "public",
    "readonly",
    "return",
    "satisfies",
    "static",
    "switch",
    "throw",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "yield",
  ]);
  let count = 0;
  let firstLine = 1;
  let inImport = false;
  let importBraceDepth = 0;
  let inExportClause = false;
  let exportBraceDepth = 0;
  let awaitingExportStarAs = false;
  let previousSignificant = "";
  let previousCanEndExpression = false;
  let index = 0;
  while (index < length) {
    const char = masked[index] ?? "";
    if (!/[A-Za-z_$0-9]/.test(char)) {
      if (inImport) {
        if (char === "{") importBraceDepth += 1;
        else if (char === "}") {
          if (importBraceDepth > 0) importBraceDepth -= 1;
          if (importBraceDepth === 0) {
            const next = skipWhitespace(masked, index + 1);
            if (readWordAt(masked, next).word !== "from") inImport = false;
          }
        } else if (char === ";") {
          inImport = false;
          importBraceDepth = 0;
        }
      }
      if (inExportClause) {
        if (char === "{") exportBraceDepth += 1;
        else if (char === "}") {
          if (exportBraceDepth > 0) exportBraceDepth -= 1;
          if (exportBraceDepth === 0) inExportClause = false;
        } else if (char === ";") {
          inExportClause = false;
          exportBraceDepth = 0;
        }
      }
      if (char === ";" || char === "}") awaitingExportStarAs = false;
      if (!/\s/.test(char)) {
        previousSignificant = char;
        previousCanEndExpression =
          char === ")" ||
          char === "]" ||
          char === "}" ||
          char === "'" ||
          char === "\"" ||
          char === "`" ||
          char === "!" ||
          char === regexEndMarker;
      }
      index += 1;
      continue;
    }
    if (/[0-9]/.test(char)) {
      while (index < length && /[0-9]/.test(masked[index] ?? "")) index += 1;
      previousSignificant = "0";
      previousCanEndExpression = true;
      continue;
    }
    const tokenStart = index;
    let tokenEnd = index + 1;
    while (tokenEnd < length && /[A-Za-z0-9_$]/.test(masked[tokenEnd] ?? "")) tokenEnd += 1;
    const word = masked.slice(tokenStart, tokenEnd);
    const memberAccess = previousSignificant === ".";
    index = tokenEnd;
    if (awaitingExportStarAs) {
      awaitingExportStarAs = false;
      if (word === "as") {
        previousSignificant = word;
        previousCanEndExpression = false;
        continue;
      }
    }
    if (word === "export") {
      if (previousSignificant !== ".") {
        const next = skipWhitespace(masked, index);
        const nextChar = masked[next] ?? "";
        if (nextChar === "*") {
          awaitingExportStarAs = true;
        } else if (nextChar === "{") {
          inExportClause = true;
          exportBraceDepth = 0;
        } else {
          const nextWord = readWordAt(masked, next);
          if (nextWord.word === "type") {
            const afterType = skipWhitespace(masked, nextWord.end);
            const afterTypeChar = masked[afterType] ?? "";
            if (afterTypeChar === "{") {
              inExportClause = true;
              exportBraceDepth = 0;
            } else if (afterTypeChar === "*") {
              awaitingExportStarAs = true;
            }
          }
        }
      }
    }
    if (word === "import" && previousSignificant !== ".") {
      const next = skipWhitespace(masked, index);
      const nextChar = masked[next] ?? "";
      if (
        nextChar !== "." &&
        nextChar !== "(" &&
        nextChar !== "'" &&
        nextChar !== "\""
      ) {
        inImport = true;
        importBraceDepth = 0;
      }
    }
    if (inImport && word === "from" && importBraceDepth === 0) {
      const next = skipWhitespace(masked, index);
      const nextChar = masked[next] ?? "";
      if (nextChar === "'" || nextChar === "\"") inImport = false;
    }
    if (word === "as") {
      if (inImport || inExportClause) {
        previousSignificant = word;
        previousCanEndExpression = false;
        continue;
      }
      const next = skipWhitespace(masked, index);
      const nextChar = masked[next] ?? "";
      const nextWord = readWordAt(masked, next).word;
      const nextStartsType =
        /^[A-Za-z_$]$/.test(nextChar) || nextChar === "{" || nextChar === "[";
      const counted =
        previousCanEndExpression &&
        previousSignificant !== "." &&
        nextStartsType &&
        nextWord !== "const";
      if (counted) {
        count += 1;
        if (count === 1) firstLine = lineAt(tokenStart);
      }
      previousSignificant = word;
      previousCanEndExpression = !counted;
      continue;
    }
    previousSignificant = word;
    previousCanEndExpression = memberAccess || !nonExpressionWords.has(word);
  }
  return { count, firstLine };
}

function countTypeAssertionsInBlocks(
  blocks: readonly CodeBlock[],
): { count: number; firstLine: number } {
  let total = 0;
  let firstLine = 1;
  for (const block of blocks) {
    const result = countTypeAssertions(block.masked, block.lineAt);
    if (result.count > 0) {
      if (total === 0) firstLine = result.firstLine;
      else firstLine = Math.min(firstLine, result.firstLine);
      total += result.count;
    }
  }
  return { count: total, firstLine };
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

function enclosingKindsAt(
  masked: string,
  positions: readonly number[],
): Map<number, null | string> {
  const result = new Map<number, null | string>();
  if (positions.length === 0) return result;
  const sorted = [...new Set(positions)].sort((left, right) => left - right);
  const stack: string[] = [];
  const parenDepths: number[] = [];
  const braceDepths: number[] = [];
  const bracketDepths: number[] = [];
  const trimDepths = (minimum: number) => {
    while ((parenDepths.at(-1) ?? -1) >= minimum) parenDepths.pop();
    while ((braceDepths.at(-1) ?? -1) >= minimum) braceDepths.pop();
    while ((bracketDepths.at(-1) ?? -1) >= minimum) bracketDepths.pop();
  };
  let scan = 0;
  for (const position of sorted) {
    while (scan < position) {
      const char = masked[scan] ?? "";
      if (char === "(" || char === "{" || char === "[") {
        const depth = stack.length;
        stack.push(char);
        if (char === "(") parenDepths.push(depth);
        else if (char === "{") braceDepths.push(depth);
        else bracketDepths.push(depth);
      } else if (char === ")" || char === "}" || char === "]") {
        const open = char === ")" ? "(" : char === "}" ? "{" : "[";
        const depths =
          open === "(" ? parenDepths : open === "{" ? braceDepths : bracketDepths;
        const topIndex = depths.at(-1);
        if (topIndex !== undefined) {
          stack.length = topIndex;
          trimDepths(topIndex);
        }
      }
      scan += 1;
    }
    result.set(position, stack.length === 0 ? null : stack[stack.length - 1] ?? null);
  }
  return result;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extensionOf(filePath: string): string {
  const index = filePath.lastIndexOf(".");
  return index < 0 ? "" : filePath.slice(index).toLowerCase();
}

function extractStyleContexts(file: ScannedFile): {
  arbitrary: number;
  colors: number;
  firstArbitrary: number;
  firstColor: number;
  firstInline: number;
  inline: number;
} {
  const tags = file.extension === ".vue" ? file.analysis.templateTags : file.analysis.tags;
  let arbitrary = 0;
  let colors = 0;
  let inline = 0;
  let firstArbitrary = 1;
  let firstColor = 1;
  let firstInline = 1;
  const classNames = new Set([":class", "class", "className", "v-bind:class"]);
  const styleNames = new Set([":style", "style", "v-bind:style"]);
  for (const tag of tags) {
    for (const attr of tag.attrs) {
      if (attr.kind === "none") continue;
      const isClass = classNames.has(attr.name);
      const isStyle = styleNames.has(attr.name);
      if (!isClass && !isStyle) continue;
      const isBound = attr.name.startsWith(":") || attr.name.startsWith("v-bind:");
      const isExpressionValue = isBound || attr.kind === "expr";
      if (isStyle) {
        inline += 1;
        if (inline === 1) firstInline = attr.line;
        let staticValue: string | undefined;
        if (isExpressionValue) {
          const expression = attr.value.trim();
          const literal = parseStaticStringLiteral(expression);
          if (literal !== undefined) staticValue = literal;
          else staticValue = parseStaticStyleObjectValue(expression);
        } else {
          staticValue = attr.value;
        }
        if (staticValue !== undefined) {
          const found = countColorLiterals(staticValue);
          if (found > 0) {
            if (colors === 0) firstColor = attr.line;
            colors += found;
          }
        }
      } else {
        let staticValue: string | undefined;
        if (isExpressionValue) {
          staticValue = parseStaticStringLiteral(attr.value.trim());
        } else {
          staticValue = attr.value;
        }
        if (staticValue === undefined) continue;
        const foundArb = countArbitraryTokens(staticValue);
        if (foundArb > 0) {
          if (arbitrary === 0) firstArbitrary = attr.line;
          arbitrary += foundArb;
        }
        const foundColors = countColorLiterals(staticValue);
        if (foundColors > 0) {
          if (colors === 0) firstColor = attr.line;
          colors += foundColors;
        }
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
  };
}

function extractVueParts(source: string): {
  scripts: { baseLine: number; text: string }[];
  template: undefined | { baseLine: number; text: string };
} {
  const sourceLineAt = makeLineLookup(source, 1);
  const scripts: { baseLine: number; text: string }[] = [];
  const chars = source.split("");
  const lowerSource = asciiLower(source);
  let index = 0;
  while (index < source.length) {
    const open = lowerSource.indexOf("<script", index);
    if (open < 0) break;
    const nameEnd = open + 7;
    const boundary = lowerSource[nameEnd] ?? "";
    if (boundary !== "" && /[A-Za-z0-9_]/.test(boundary)) {
      index = open + 1;
      continue;
    }
    const tagClose = source.indexOf(">", nameEnd);
    if (tagClose < 0) break;
    let search = tagClose + 1;
    let closeStart = -1;
    let closeEnd = -1;
    while (search < source.length) {
      const closing = lowerSource.indexOf("</script", search);
      if (closing < 0) break;
      const closingAfter = closing + 8;
      const closingBoundary = lowerSource[closingAfter] ?? "";
      if (closingBoundary !== "" && /[A-Za-z0-9_]/.test(closingBoundary)) {
        search = closing + 1;
        continue;
      }
      let cursor = closingAfter;
      while (cursor < source.length && /\s/.test(source[cursor] ?? "")) cursor += 1;
      if (source[cursor] === ">") {
        closeStart = closing;
        closeEnd = cursor + 1;
        break;
      }
      search = closing + 1;
    }
    if (closeStart < 0) break;
    const bodyStart = tagClose + 1;
    scripts.push({
      baseLine: sourceLineAt(bodyStart),
      text: source.slice(bodyStart, closeStart),
    });
    for (let position = open; position < closeEnd; position += 1) {
      if (chars[position] !== "\n") chars[position] = " ";
    }
    index = closeEnd;
  }
  let commentIndex = 0;
  while (commentIndex < source.length) {
    const open = source.indexOf("<!--", commentIndex);
    if (open < 0) break;
    const close = source.indexOf("-->", open + 4);
    if (close < 0) break;
    for (let position = open; position < close + 3; position += 1) {
      if (chars[position] !== "\n") chars[position] = " ";
    }
    commentIndex = close + 3;
  }
  const cleaned = chars.join("");
  const cleanedLower = asciiLower(cleaned);
  let depth = 0;
  let contentStart = -1;
  let contentEnd = -1;
  let tagIndex = 0;
  while (tagIndex < cleaned.length) {
    const start = cleanedLower.indexOf("<", tagIndex);
    if (start < 0) break;
    let cursor = start + 1;
    let closing = false;
    if (cleanedLower[cursor] === "/") {
      closing = true;
      cursor += 1;
    }
    if (cleanedLower.slice(cursor, cursor + 8) === "template") {
      const afterName = cleanedLower[cursor + 8] ?? "";
      if (afterName === "" || !/[A-Za-z0-9_]/.test(afterName)) {
        const close = cleaned.indexOf(">", cursor + 8);
        if (close < 0) break;
        const tagLength = close + 1 - start;
        if (!closing) {
          if (depth === 0) contentStart = start + tagLength;
          depth += 1;
        } else if (depth > 0) {
          depth -= 1;
          if (depth === 0) {
            contentEnd = start;
            break;
          }
        }
        tagIndex = close + 1;
        continue;
      }
    }
    tagIndex = start + 1;
  }
  if (contentStart >= 0 && contentEnd >= contentStart) {
    return {
      scripts,
      template: {
        baseLine: sourceLineAt(contentStart),
        text: source.slice(contentStart, contentEnd),
      },
    };
  }
  return { scripts, template: undefined };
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

function findAngleBody(
  index: DelimiterIndex,
  start: number,
): undefined | { bodyStart: number; end: number } {
  const close = index.anglePairs.get(start);
  if (close === undefined) return undefined;
  return { bodyStart: start + 1, end: close + 1 };
}

function findBlockBodyAt(
  index: DelimiterIndex,
  masked: string,
  open: number,
): undefined | { body: string; end: number } {
  const close = index.bracePairs.get(open);
  if (close === undefined) return undefined;
  return { body: masked.slice(open + 1, close), end: close + 1 };
}

function findNextOpenBraceBounded(
  index: DelimiterIndex,
  start: number,
  limit: number,
): number {
  const brace = firstAtOrAfter(index.openingBraces, start);
  if (brace === undefined || brace >= limit) return -1;
  const semi = firstStrictlyAfter(index.semicolons, start);
  if (semi !== undefined && semi < brace) return -1;
  return brace;
}

function firstAtOrAfter(positions: readonly number[], start: number): number | undefined {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((positions[mid] ?? 0) < start) low = mid + 1;
    else high = mid;
  }
  return low < positions.length ? positions[low] : undefined;
}

function firstStrictlyAfter(positions: readonly number[], start: number): number | undefined {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if ((positions[mid] ?? 0) <= start) low = mid + 1;
    else high = mid;
  }
  return low < positions.length ? positions[low] : undefined;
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

function isHexDigit(char: string): boolean {
  return (
    (char >= "0" && char <= "9") ||
    (char >= "a" && char <= "f") ||
    (char >= "A" && char <= "F")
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

function isWordChar(char: string): boolean {
  return /[A-Za-z0-9_]/.test(char);
}

const jsxOpenerKeywords = new Set([
  "await",
  "case",
  "default",
  "do",
  "else",
  "in",
  "of",
  "return",
  "throw",
  "yield",
]);

const regexExpressionStartKeywords = new Set([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);

function buildGenericArrowLineMap(
  line: string,
  lineStart: number,
): Map<number, number | undefined> {
  const result = new Map<number, number | undefined>();
  const length = line.length;
  const commaPrefix = new Int32Array(length + 1);
  const extendsPrefix = new Int32Array(length + 1);
  for (let index = 0; index < length; index += 1) {
    const char = line[index] ?? "";
    commaPrefix[index + 1] = (commaPrefix[index] ?? 0) + (char === "," ? 1 : 0);
    let extendsHere = 0;
    if (line.startsWith("extends", index)) {
      const before = index === 0 ? "" : line[index - 1] ?? "";
      const after = line[index + 7] ?? "";
      const isWord = (value: string) => /[A-Za-z0-9_]/.test(value);
      if (
        (before === "" || !isWord(before)) &&
        (after === "" || !isWord(after))
      ) {
        extendsHere = 1;
      }
    }
    extendsPrefix[index + 1] = (extendsPrefix[index] ?? 0) + extendsHere;
  }
  const angleClose = new Map<number, number>();
  const angleStack: number[] = [];
  for (let index = 0; index < length; index += 1) {
    const char = line[index] ?? "";
    if (
      char === ";" ||
      char === "=" ||
      char === "'" ||
      char === "\"" ||
      char === "`"
    ) {
      angleStack.length = 0;
      continue;
    }
    if (char === "<") {
      angleStack.push(lineStart + index);
    } else if (char === ">") {
      const open = angleStack.pop();
      if (open !== undefined) angleClose.set(open, lineStart + index);
    }
  }
  const parenClose = new Map<number, number>();
  const genericParenStack: number[] = [];
  {
    let index = 0;
    while (index < length) {
      const char = line[index] ?? "";
      if (char === ";") {
        genericParenStack.length = 0;
        index += 1;
        continue;
      }
      if (char === "'" || char === "\"" || char === "`") {
        const quote = char;
        index += 1;
        let closed = false;
        while (index < length) {
          const current = line[index] ?? "";
          if (current === "\\") {
            index += 2;
            continue;
          }
          if (current === quote) {
            index += 1;
            closed = true;
            break;
          }
          index += 1;
        }
        if (!closed) {
          genericParenStack.length = 0;
          break;
        }
        continue;
      }
      if (char === "(") genericParenStack.push(lineStart + index);
      else if (char === ")") {
        const open = genericParenStack.pop();
        if (open !== undefined) parenClose.set(open, lineStart + index);
      }
      index += 1;
    }
  }
  const nextArrowAt = new Int32Array(length + 1).fill(-1);
  let nextArrow = -1;
  for (let index = length - 1; index >= 0; index -= 1) {
    const char = line[index] ?? "";
    if (char === ";") nextArrow = -1;
    else if (char === "=" && line[index + 1] === ">") nextArrow = index;
    nextArrowAt[index] = nextArrow;
  }
  for (const [open, close] of angleClose) {
    const localOpen = open - lineStart;
    const localClose = close - lineStart;
    const hasComma =
      (commaPrefix[localClose] ?? 0) - (commaPrefix[localOpen + 1] ?? 0) > 0;
    const hasExtends =
      (extendsPrefix[localClose] ?? 0) - (extendsPrefix[localOpen + 1] ?? 0) > 0;
    if (!hasComma && !hasExtends) {
      result.set(open, undefined);
      continue;
    }
    let probe = close + 1;
    while (
      probe < lineStart + length &&
      (line[probe - lineStart] === " " || line[probe - lineStart] === "\t")
    ) {
      probe += 1;
    }
    if (line[probe - lineStart] !== "(") {
      result.set(open, undefined);
      continue;
    }
    const paramClose = parenClose.get(probe);
    if (paramClose === undefined) {
      result.set(open, undefined);
      continue;
    }
    const arrowLocal = paramClose - lineStart + 1;
    const arrow = arrowLocal <= length ? nextArrowAt[arrowLocal] ?? -1 : -1;
    result.set(open, arrow >= 0 ? close + 1 : undefined);
  }
  return result;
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

function jsxStartAllowedAt(source: string, index: number): boolean {
  const previous = index > 0 ? source[index - 1] ?? "" : "";
  if (!/[A-Za-z0-9_$)\]]/.test(previous)) return true;
  if (previous === ")" || previous === "]") return false;
  if (!/[A-Za-z0-9_$]/.test(previous)) return true;
  let start = index - 1;
  while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1] ?? "")) start -= 1;
  return jsxOpenerKeywords.has(source.slice(start, index));
}

function lexMarkupCode(
  source: string,
  options: { baseLine: number; jsx: boolean },
): { masked: string; tags: JsxTag[] } {
  const chars = source.split("");
  const tags: JsxTag[] = [];
  const lineAt = makeLineLookup(source, options.baseLine);
  const genericArrowLineCache = new Map<number, Map<number, number | undefined>>();
  const length = source.length;
  let lineStarts: number[] | undefined;
  const buildGenericArrowMaskedLine = (
    lineStart: number,
    lineEnd: number,
    at: number,
    token: string,
  ): string => {
    const lineText = source.slice(lineStart, lineEnd);
    const lineLength = lineText.length;
    const lineChars = lineText.split("");
    for (let position = lineStart; position < at && position < lineEnd; position += 1) {
      const masked = chars[position];
      if (masked !== undefined) {
        lineChars[position - lineStart] = masked === "`" ? " " : masked;
      }
    }
    const blank = (position: number): void => {
      if (position >= lineStart && position < lineEnd) {
        lineChars[position - lineStart] = " ";
      }
    };
    const commaPrefix = new Int32Array(lineLength + 1);
    const extendsPrefix = new Int32Array(lineLength + 1);
    for (let index = 0; index < lineLength; index += 1) {
      const char = lineText[index] ?? "";
      commaPrefix[index + 1] = (commaPrefix[index] ?? 0) + (char === "," ? 1 : 0);
      let extendsHere = 0;
      if (lineText.startsWith("extends", index)) {
        const before = index === 0 ? "" : lineText[index - 1] ?? "";
        const after = lineText[index + 7] ?? "";
        const isWord = (value: string) => /[A-Za-z0-9_]/.test(value);
        if ((before === "" || !isWord(before)) && (after === "" || !isWord(after))) {
          extendsHere = 1;
        }
      }
      extendsPrefix[index + 1] = (extendsPrefix[index] ?? 0) + extendsHere;
    }
    const nextGreaterAt = new Int32Array(lineLength + 1).fill(-1);
    const nextSemicolonAt = new Int32Array(lineLength + 1).fill(-1);
    let nextGreater = -1;
    let nextSemicolon = -1;
    for (let index = lineLength - 1; index >= 0; index -= 1) {
      const char = lineText[index] ?? "";
      if (char === ">") nextGreater = index;
      else if (char === ";") nextSemicolon = index;
      nextGreaterAt[index] = nextGreater;
      nextSemicolonAt[index] = nextSemicolon;
    }
    const nextArrowAt = new Int32Array(lineLength + 1).fill(-1);
    let nextArrow = -1;
    for (let index = lineLength - 1; index >= 0; index -= 1) {
      const char = lineText[index] ?? "";
      if (char === ";") nextArrow = -1;
      else if (char === "=" && lineText[index + 1] === ">") nextArrow = index;
      nextArrowAt[index] = nextArrow;
    }
    const parenCloseCache = new Map<number, number | undefined>();
    const findParenClose = (openLocal: number): number | undefined => {
      if (parenCloseCache.has(openLocal)) return parenCloseCache.get(openLocal);
      const stack: number[] = [];
      let cursor = openLocal;
      let quote = "";
      while (cursor < lineLength) {
        const c = lineText[cursor] ?? "";
        if (quote !== "") {
          if (c === "\\") {
            cursor += 2;
            continue;
          }
          if (c === quote) quote = "";
          cursor += 1;
          continue;
        }
        if (c === "'" || c === "\"" || c === "`") {
          quote = c;
          cursor += 1;
          continue;
        }
        if (c === "(") stack.push(cursor);
        else if (c === ")") {
          const open = stack.pop();
          if (open !== undefined) {
            parenCloseCache.set(open, cursor);
            if (stack.length === 0) return cursor;
          }
        }
        cursor += 1;
      }
      for (const open of stack) parenCloseCache.set(open, undefined);
      return undefined;
    };
    const tailArrowCache = new Map<number, number>();
    const tailArrowAfterClose = (closeLocal: number): number => {
      if (tailArrowCache.has(closeLocal)) return tailArrowCache.get(closeLocal) ?? -1;
      let arrowLocal = -1;
      let probe = closeLocal + 1;
      while (
        probe < lineLength &&
        (lineText[probe] === " " || lineText[probe] === "\t")
      ) {
        probe += 1;
      }
      if (probe < lineLength && lineText[probe] === "(") {
        const parenClose = findParenClose(probe);
        if (parenClose !== undefined) {
          arrowLocal = nextArrowAt[parenClose + 1] ?? -1;
        }
      }
      tailArrowCache.set(closeLocal, arrowLocal);
      return arrowLocal;
    };
    const genericArrowLookaheadAt = (
      position: number,
    ): undefined | { close: number; end: number } => {
      const local = position - lineStart;
      if (local < 0 || local >= lineLength) return undefined;
      const start = local + 1;
      const close = nextGreaterAt[start] ?? -1;
      if (close < 0) return undefined;
      const semi = nextSemicolonAt[start] ?? -1;
      if (semi >= 0 && semi < close) return undefined;
      const hasComma = (commaPrefix[close] ?? 0) - (commaPrefix[start] ?? 0) > 0;
      const hasExtends = (extendsPrefix[close] ?? 0) - (extendsPrefix[start] ?? 0) > 0;
      if (!hasComma && !hasExtends) return undefined;
      const arrowLocal = tailArrowAfterClose(close);
      if (arrowLocal < 0) return undefined;
      return { close: lineStart + close, end: lineStart + arrowLocal + 2 };
    };
    const looksLikeGenericArrowAt = (position: number): boolean =>
      genericArrowLookaheadAt(position) !== undefined;
    const maskJsxTag = (
      start: number,
    ): { closing: boolean; end: number; fragment: boolean; selfClosing: boolean } => {
      blank(start);
      let cursor = start + 1;
      if (source[cursor] === "/") {
        blank(cursor);
        cursor += 1;
        while (cursor < lineEnd && /[A-Za-z0-9_.:-]/.test(source[cursor] ?? "")) {
          blank(cursor);
          cursor += 1;
        }
        while (cursor < lineEnd && source[cursor] !== ">") {
          blank(cursor);
          cursor += 1;
        }
        if (source[cursor] === ">") {
          blank(cursor);
          cursor += 1;
        }
        return { closing: true, end: cursor, fragment: false, selfClosing: false };
      }
      if (source[cursor] === ">") {
        blank(cursor);
        cursor += 1;
        return { closing: false, end: cursor, fragment: true, selfClosing: false };
      }
      while (cursor < lineEnd && /[A-Za-z0-9_.:-]/.test(source[cursor] ?? "")) {
        blank(cursor);
        cursor += 1;
      }
      let selfClosing = false;
      while (cursor < lineEnd) {
        const c = source[cursor] ?? "";
        if (c === ">") {
          blank(cursor);
          cursor += 1;
          break;
        }
        if (c === "/" && source[cursor + 1] === ">") {
          blank(cursor);
          blank(cursor + 1);
          cursor += 2;
          selfClosing = true;
          break;
        }
        if (c === "'" || c === "\"") {
          const quote = c;
          blank(cursor);
          cursor += 1;
          while (cursor < lineEnd) {
            const ch = source[cursor] ?? "";
            if (ch === "\\") {
              blank(cursor);
              if (cursor + 1 < lineEnd) blank(cursor + 1);
              cursor += 2;
              continue;
            }
            if (ch === quote) {
              blank(cursor);
              cursor += 1;
              break;
            }
            blank(cursor);
            cursor += 1;
          }
          continue;
        }
        if (c === "{") {
          let braceDepth = 0;
          let quote = "";
          while (cursor < lineEnd) {
            const ch = source[cursor] ?? "";
            if (quote !== "") {
              blank(cursor);
              if (ch === "\\") {
                if (cursor + 1 < lineEnd) blank(cursor + 1);
                cursor += 2;
                continue;
              }
              if (ch === quote) quote = "";
              cursor += 1;
              continue;
            }
            if (ch === "'" || ch === "\"" || ch === "`") {
              quote = ch;
              blank(cursor);
              cursor += 1;
              continue;
            }
            if (ch === "<") {
              const lookahead = genericArrowLookaheadAt(cursor);
              if (lookahead !== undefined) {
                const preserveEnd = Math.min(lookahead.end, lineEnd);
                while (cursor < preserveEnd) {
                  const preserved = source[cursor] ?? "";
                  if (preserved === "{") braceDepth += 1;
                  else if (preserved === "}") braceDepth -= 1;
                  cursor += 1;
                }
                continue;
              }
            }
            if (ch === "{") {
              braceDepth += 1;
              blank(cursor);
              cursor += 1;
              continue;
            }
            if (ch === "}") {
              braceDepth -= 1;
              blank(cursor);
              cursor += 1;
              if (braceDepth === 0) break;
              continue;
            }
            blank(cursor);
            cursor += 1;
          }
          continue;
        }
        blank(cursor);
        cursor += 1;
      }
      return { closing: false, end: cursor, fragment: false, selfClosing };
    };
    let currentToken = token;
    const jsxReturnModes: ("children" | "code")[] = [];
    let mode: "children" | "code" = "code";
    const expressionBraceDepths: number[] = [];
    let cursor = Math.max(at, lineStart);
    while (cursor < lineEnd) {
      const char = source[cursor] ?? "";
      const next = source[cursor + 1] ?? "";
      if (mode === "children") {
        if (char === "<") {
          const isClosing = next === "/";
          const isFragment = next === ">";
          const isAlpha = /[A-Za-z]/.test(next);
          if (isClosing || isFragment || isAlpha) {
            const tag = maskJsxTag(cursor);
            cursor = tag.end;
            currentToken = "jsx";
            if (tag.closing) {
              mode = jsxReturnModes.pop() ?? "code";
            } else if (!tag.selfClosing) {
              jsxReturnModes.push("children");
            }
            continue;
          }
        }
        if (char === "{") {
          expressionBraceDepths.push(1);
          mode = "code";
          currentToken = "{";
          cursor += 1;
          continue;
        }
        blank(cursor);
        cursor += 1;
        continue;
      }
      if (char === "/" && next === "/") {
        blank(cursor);
        blank(cursor + 1);
        cursor += 2;
        while (cursor < lineEnd) {
          blank(cursor);
          cursor += 1;
        }
        break;
      }
      if (char === "/" && next === "*") {
        blank(cursor);
        blank(cursor + 1);
        cursor += 2;
        while (
          cursor < lineEnd &&
          !(source[cursor] === "*" && source[cursor + 1] === "/")
        ) {
          blank(cursor);
          cursor += 1;
        }
        if (cursor < lineEnd) {
          blank(cursor);
          blank(cursor + 1);
          cursor += 2;
        }
        continue;
      }
      if (char === "'" || char === "\"") {
        const quote = char;
        cursor += 1;
        while (cursor < lineEnd) {
          const current = source[cursor] ?? "";
          if (current === "\\") {
            blank(cursor);
            if (cursor + 1 < lineEnd) blank(cursor + 1);
            cursor += 2;
            continue;
          }
          if (current === quote) {
            cursor += 1;
            break;
          }
          blank(cursor);
          cursor += 1;
        }
        currentToken = "string";
        continue;
      }
      if (char === "`") {
        cursor += 1;
        while (cursor < lineEnd) {
          const current = source[cursor] ?? "";
          if (current === "\\") {
            blank(cursor);
            if (cursor + 1 < lineEnd) blank(cursor + 1);
            cursor += 2;
            continue;
          }
          if (current === "`") {
            cursor += 1;
            break;
          }
          blank(cursor);
          cursor += 1;
        }
        currentToken = "template";
        continue;
      }
      if (char === "/") {
        if (currentToken !== "<" && regexAllowedAfterToken(currentToken)) {
          blank(cursor);
          cursor += 1;
          let inClass = false;
          while (cursor < lineEnd) {
            const current = source[cursor] ?? "";
            if (current === "\\") {
              blank(cursor);
              if (cursor + 1 < lineEnd) blank(cursor + 1);
              cursor += 2;
              continue;
            }
            if (current === "[") inClass = true;
            else if (current === "]") inClass = false;
            if (current === "/" && !inClass) {
              blank(cursor);
              cursor += 1;
              break;
            }
            blank(cursor);
            cursor += 1;
          }
          currentToken = "regex";
          continue;
        }
        currentToken = "/";
        cursor += 1;
        continue;
      }
      if (char === "<") {
        const isClosing = next === "/";
        const isFragment = next === ">";
        const isAlpha = /[A-Za-z]/.test(next);
        if (
          isClosing ||
          isFragment ||
          (isAlpha && !looksLikeGenericArrowAt(cursor))
        ) {
          const tag = maskJsxTag(cursor);
          cursor = tag.end;
          currentToken = "jsx";
          if (!tag.closing && !tag.selfClosing) {
            jsxReturnModes.push("code");
            mode = "children";
          }
          continue;
        }
        currentToken = char;
        cursor += 1;
        continue;
      }
      if (char === "{" && expressionBraceDepths.length > 0) {
        expressionBraceDepths[expressionBraceDepths.length - 1] =
          (expressionBraceDepths[expressionBraceDepths.length - 1] ?? 0) + 1;
        currentToken = "{";
        cursor += 1;
        continue;
      }
      if (char === "}" && expressionBraceDepths.length > 0) {
        const nextDepth =
          (expressionBraceDepths[expressionBraceDepths.length - 1] ?? 0) - 1;
        if (nextDepth <= 0) {
          expressionBraceDepths.pop();
          mode = "children";
        } else {
          expressionBraceDepths[expressionBraceDepths.length - 1] = nextDepth;
        }
        currentToken = "}";
        cursor += 1;
        continue;
      }
      if (/[A-Za-z_$]/.test(char)) {
        const word = readWordAt(source, cursor);
        currentToken = word.word;
        cursor = word.end;
        continue;
      }
      if (/[0-9]/.test(char)) {
        let end = cursor + 1;
        while (end < lineEnd && /[0-9A-Za-z_.]/.test(source[end] ?? "")) end += 1;
        currentToken = "number";
        cursor = end;
        continue;
      }
      if (/\s/.test(char)) {
        cursor += 1;
        continue;
      }
      currentToken = char;
      cursor += 1;
    }
    return lineChars.join("");
  };
  const genericArrowEndAt = (at: number, token: string): number | undefined => {
    if (lineStarts === undefined) {
      const starts = [0];
      for (let position = 0; position < length; position += 1) {
        if (source.charCodeAt(position) === 10) starts.push(position + 1);
      }
      lineStarts = starts;
    }
    const starts = lineStarts;
    let low = 0;
    let high = starts.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if ((starts[mid] ?? 0) <= at) low = mid + 1;
      else high = mid;
    }
    const lineIndex = Math.max(0, low - 1);
    const lineStart = starts[lineIndex] ?? 0;
    const lineEnd = lineIndex + 1 < starts.length ? (starts[lineIndex + 1] ?? length) - 1 : length;
    let lineMap = genericArrowLineCache.get(lineStart);
    if (lineMap === undefined) {
      const maskedLine = buildGenericArrowMaskedLine(lineStart, lineEnd, at, token);
      lineMap = buildGenericArrowLineMap(maskedLine, lineStart);
      genericArrowLineCache.set(lineStart, lineMap);
    }
    return lineMap.get(at);
  };
  let index = 0;
  let templateDisabled = false;
  const stack: LexFrame[] = [
    {
      attrBraceDepth: 0,
      expr: false,
      jsx: options.jsx,
      kind: "code",
      lastToken: "",
      returnInfo: "normal",
    },
  ];
  const mask = (position: number) => {
    if (position >= 0 && position < length && chars[position] !== "\n") chars[position] = " ";
  };
  const consumeRegexLiteral = (start: number): number => {
    mask(start);
    let cursor = start + 1;
    let inClass = false;
    while (cursor < length) {
      const current = source[cursor] ?? "";
      if (current === "\n") break;
      if (current === "\\") {
        mask(cursor);
        if (cursor + 1 < length && source[cursor + 1] !== "\n") mask(cursor + 1);
        cursor += 2;
        continue;
      }
      if (current === "[") {
        inClass = true;
        mask(cursor);
        cursor += 1;
        continue;
      }
      if (current === "]") {
        inClass = false;
        mask(cursor);
        cursor += 1;
        continue;
      }
      if (current === "/" && !inClass) {
        if (chars[cursor] !== "\n") chars[cursor] = regexEndMarker;
        cursor += 1;
        break;
      }
      mask(cursor);
      cursor += 1;
    }
    return cursor;
  };
  const finishTag = (frame: Extract<LexFrame, { kind: "jsxTag" }>) => {
    if (!frame.closing) {
      tags.push({ attrs: frame.attrs, line: frame.line, name: frame.name });
      if (!frame.selfClosing) stack.push({ kind: "jsxChildren" });
    } else {
      if (stack.at(-1)?.kind === "jsxChildren") stack.pop();
    }
  };
  const startTag = (name: string, closeIndex: number): void => {
    const start = index;
    for (let position = start; position <= closeIndex; position += 1) mask(position);
    index = closeIndex + 1;
    stack.push({
      attrs: [],
      closing: false,
      kind: "jsxTag",
      line: lineAt(start),
      name,
      pendingAttr: undefined,
      pendingExprStart: 0,
      selfClosing: false,
      start,
    });
  };
  const scanBraceExpression = (
    openIndex: number,
  ): undefined | { end: number; value: string } => {
    mask(openIndex);
    let cursor = openIndex + 1;
    let depth = 0;
    let lastToken = "";
    while (cursor < length) {
      const char = source[cursor] ?? "";
      const nextChar = source[cursor + 1] ?? "";
      if (char === "/" && nextChar === "/") {
        mask(cursor);
        mask(cursor + 1);
        cursor += 2;
        while (cursor < length && source[cursor] !== "\n") {
          mask(cursor);
          cursor += 1;
        }
        continue;
      }
      if (char === "/" && nextChar === "*") {
        mask(cursor);
        mask(cursor + 1);
        cursor += 2;
        while (
          cursor < length &&
          !(source[cursor] === "*" && source[cursor + 1] === "/")
        ) {
          if (source[cursor] !== "\n") mask(cursor);
          cursor += 1;
        }
        if (cursor < length) {
          mask(cursor);
          mask(cursor + 1);
          cursor += 2;
        }
        continue;
      }
      if (char === "'" || char === "\"") {
        const quote = char;
        cursor += 1;
        while (cursor < length) {
          const current = source[cursor] ?? "";
          if (current === "\n") break;
          if (current === "\\") {
            mask(cursor);
            if (cursor + 1 < length && source[cursor + 1] !== "\n") {
              mask(cursor + 1);
            }
            cursor += 2;
            continue;
          }
          if (current === quote) {
            cursor += 1;
            break;
          }
          mask(cursor);
          cursor += 1;
        }
        lastToken = "string";
        continue;
      }
      if (char === "`") {
        cursor += 1;
        let substitutionDepth = 0;
        while (cursor < length) {
          const current = source[cursor] ?? "";
          if (current === "\\") {
            mask(cursor);
            if (cursor + 1 < length && source[cursor + 1] !== "\n") {
              mask(cursor + 1);
            }
            cursor += 2;
            continue;
          }
          if (current === "`" && substitutionDepth === 0) {
            cursor += 1;
            break;
          }
          if (
            current === "$" &&
            source[cursor + 1] === "{" &&
            substitutionDepth === 0
          ) {
            mask(cursor);
            mask(cursor + 1);
            cursor += 2;
            substitutionDepth = 1;
            continue;
          }
          if (substitutionDepth > 0) {
            if (current === "{") substitutionDepth += 1;
            else if (current === "}") substitutionDepth -= 1;
          }
          if (current !== "\n") mask(cursor);
          cursor += 1;
        }
        lastToken = "template";
        continue;
      }
      if (char === "/") {
        if (regexAllowedAfterToken(lastToken)) {
          cursor = consumeRegexLiteral(cursor);
          lastToken = "regex";
          continue;
        }
        lastToken = "/";
        cursor += 1;
        continue;
      }
      if (char === "{") {
        depth += 1;
        lastToken = "{";
        cursor += 1;
        continue;
      }
      if (char === "}") {
        if (depth === 0) {
          mask(cursor);
          return { end: cursor + 1, value: source.slice(openIndex + 1, cursor) };
        }
        depth -= 1;
        lastToken = "}";
        cursor += 1;
        continue;
      }
      if (/[A-Za-z_$]/.test(char)) {
        const word = readWordAt(source, cursor);
        lastToken = word.word;
        cursor = word.end;
        continue;
      }
      if (/[0-9]/.test(char)) {
        let end = cursor + 1;
        while (end < length && /[0-9A-Za-z_.]/.test(source[end] ?? "")) end += 1;
        lastToken = "number";
        cursor = end;
        continue;
      }
      if (/\s/.test(char)) {
        cursor += 1;
        continue;
      }
      lastToken = char;
      cursor += 1;
    }
    return undefined;
  };
  while (index < length) {
    const top = stack.at(-1);
    if (top === undefined) break;
    if (top.kind === "template") {
      const char = source[index] ?? "";
      if (char === "\\") {
        mask(index);
        if (index + 1 < length && source[index + 1] !== "\n") mask(index + 1);
        index += 2;
      } else if (char === "`") {
        index += 1;
        stack.pop();
      } else if (char === "$" && source[index + 1] === "{") {
        mask(index);
        mask(index + 1);
        index += 2;
        stack.push({
          attrBraceDepth: 0,
          expr: true,
          jsx: top.jsx,
          kind: "code",
          lastToken: "",
          returnInfo: "template",
        });
      } else {
        if (char !== "\n") mask(index);
        index += 1;
      }
      continue;
    }
    if (top.kind === "jsxChildren") {
      const char = source[index] ?? "";
      if (char === "<") {
        const next = source[index + 1] ?? "";
        if (next === "/") {
          mask(index);
          mask(index + 1);
          index += 2;
          const nameStart = index;
          while (index < length && /[A-Za-z0-9_.:-]/.test(source[index] ?? "")) {
            mask(index);
            index += 1;
          }
          const name = source.slice(nameStart, index);
          stack.push({
            attrs: [],
            closing: true,
            kind: "jsxTag",
            line: lineAt(index),
            name,
            pendingAttr: undefined,
            pendingExprStart: 0,
            selfClosing: false,
            start: nameStart - 2,
          });
          continue;
        }
        if (next === ">") {
          mask(index);
          mask(index + 1);
          index += 2;
          stack.push({ kind: "jsxChildren" });
          continue;
        }
        if (/[A-Za-z]/.test(next)) {
          const nameStart = index + 1;
          let cursor = nameStart;
          while (cursor < length && /[A-Za-z0-9_.:-]/.test(source[cursor] ?? "")) cursor += 1;
          const name = source.slice(nameStart, cursor);
          startTag(name, cursor - 1);
          continue;
        }
        mask(index);
        index += 1;
        continue;
      }
      if (char === "{") {
        mask(index);
        index += 1;
        stack.push({
          attrBraceDepth: 0,
          expr: true,
          jsx: true,
          kind: "code",
          lastToken: "",
          returnInfo: "jsxChild",
        });
        continue;
      }
      if (char !== "\n") mask(index);
      index += 1;
      continue;
    }
    if (top.kind === "jsxTag") {
      const char = source[index] ?? "";
      if (/\s/.test(char)) {
        mask(index);
        index += 1;
        continue;
      }
      if (char === ">") {
        mask(index);
        index += 1;
        const frame = stack.pop();
        if (frame?.kind === "jsxTag") finishTag(frame);
        continue;
      }
      if (char === "/" && source[index + 1] === ">") {
        mask(index);
        mask(index + 1);
        index += 2;
        const frame = stack.pop();
        if (frame?.kind === "jsxTag") {
          frame.selfClosing = true;
          finishTag(frame);
        }
        continue;
      }
      if (char === "{") {
        mask(index);
        index += 1;
        stack.push({
          attrBraceDepth: 0,
          expr: true,
          jsx: options.jsx,
          kind: "code",
          lastToken: "",
          returnInfo: "jsxChild",
        });
        continue;
      }
      const attrLine = lineAt(index);
      const nameStart = index;
      while (
        index < length &&
        /[A-Za-z0-9_:.$@-]/.test(source[index] ?? "")
      ) {
        mask(index);
        index += 1;
      }
      if (index === nameStart) {
        stack.pop();
        continue;
      }
      const attrName = source.slice(nameStart, index);
      while (index < length && /\s/.test(source[index] ?? "")) {
        mask(index);
        index += 1;
      }
      if (source[index] === "=") {
        mask(index);
        index += 1;
        while (index < length && /\s/.test(source[index] ?? "")) {
          mask(index);
          index += 1;
        }
        const valueChar = source[index] ?? "";
        if (valueChar === '"' || valueChar === "'") {
          const quote = valueChar;
          mask(index);
          index += 1;
          const valueStart = index;
          let found = false;
          while (index < length) {
            const current = source[index] ?? "";
            if (current === "\\") {
              mask(index);
              if (index + 1 < length && source[index + 1] !== "\n") mask(index + 1);
              index += 2;
              continue;
            }
            if (current === quote) {
              found = true;
              break;
            }
            mask(index);
            index += 1;
          }
          if (!found) {
            index = valueStart;
            stack.pop();
            continue;
          }
          const value = source.slice(valueStart, index);
          mask(index);
          index += 1;
          top.attrs.push({ kind: "string", line: attrLine, name: attrName, value });
          continue;
        }
        if (valueChar === "{") {
          mask(index);
          const attr: JsxTagAttribute = {
            kind: "expr",
            line: attrLine,
            name: attrName,
            value: "",
          };
          top.pendingAttr = attr;
          top.pendingExprStart = index + 1;
          index += 1;
          stack.push({
            attrBraceDepth: 0,
            expr: true,
            jsx: options.jsx,
            kind: "code",
            lastToken: "",
            returnInfo: "tagAttr",
          });
          continue;
        }
        stack.pop();
        continue;
      }
      top.attrs.push({ kind: "none", line: attrLine, name: attrName, value: "" });
      continue;
    }
    if (top.kind === "code") {
      const char = source[index] ?? "";
      const next = source[index + 1] ?? "";
      if (top.expr && char === "}") {
        if (top.attrBraceDepth > 0) {
          top.attrBraceDepth -= 1;
          top.lastToken = "}";
          index += 1;
          continue;
        }
        const closingIndex = index;
        mask(index);
        index += 1;
        const finished = stack.pop();
        if (finished?.kind === "code" && finished.returnInfo === "tagAttr") {
          const parent = stack.at(-1);
          if (parent?.kind === "jsxTag" && parent.pendingAttr !== undefined) {
            parent.pendingAttr.value = source.slice(parent.pendingExprStart, closingIndex);
            parent.attrs.push(parent.pendingAttr);
            parent.pendingAttr = undefined;
          }
        }
        continue;
      }
      if (top.expr && char === "{") {
        top.attrBraceDepth += 1;
        top.lastToken = "{";
        index += 1;
        continue;
      }
      if (char === "/" && next === "/") {
        mask(index);
        mask(index + 1);
        index += 2;
        while (index < length && source[index] !== "\n") {
          mask(index);
          index += 1;
        }
        continue;
      }
      if (char === "/" && next === "*") {
        mask(index);
        mask(index + 1);
        index += 2;
        while (index < length && !(source[index] === "*" && source[index + 1] === "/")) {
          if (source[index] !== "\n") mask(index);
          index += 1;
        }
        if (index < length) {
          mask(index);
          mask(index + 1);
          index += 2;
        }
        continue;
      }
      if (char === "'" || char === '"') {
        const quote = char;
        index += 1;
        while (index < length) {
          const current = source[index] ?? "";
          if (current === "\n") break;
          if (current === "\\") {
            mask(index);
            if (index + 1 < length && source[index + 1] !== "\n") mask(index + 1);
            index += 2;
            continue;
          }
          if (current === quote) {
            index += 1;
            break;
          }
          mask(index);
          index += 1;
        }
        top.lastToken = "string";
        continue;
      }
      if (char === "`" && !templateDisabled) {
        const templateStart = index;
        const depthBefore = stack.length;
        top.lastToken = "template";
        index += 1;
        stack.push({
          jsx: top.jsx,
          kind: "template",
          stackDepthBefore: depthBefore,
          start: templateStart,
        });
        continue;
      }
      if (top.jsx && char === "<") {
        if (jsxStartAllowedAt(source, index)) {
          if (next === ">") {
            mask(index);
            mask(index + 1);
            index += 2;
            top.lastToken = "jsx";
            stack.push({ kind: "jsxChildren" });
            continue;
          }
          if (/[A-Za-z]/.test(next)) {
            const genericEnd = genericArrowEndAt(index, top.lastToken);
            if (genericEnd !== undefined) {
              top.lastToken = "typeparams";
              index = genericEnd;
              continue;
            }
            const nameStart = index + 1;
            let cursor = nameStart;
            while (cursor < length && /[A-Za-z0-9_.:-]/.test(source[cursor] ?? "")) cursor += 1;
            const name = source.slice(nameStart, cursor);
            top.lastToken = "jsx";
            startTag(name, cursor - 1);
            continue;
          }
        }
      }
      if (char === "/") {
        if (regexAllowedAfterToken(top.lastToken)) {
          index = consumeRegexLiteral(index);
          top.lastToken = "regex";
          continue;
        }
        top.lastToken = "/";
        index += 1;
        continue;
      }
      if (/[A-Za-z_$]/.test(char)) {
        const word = readWordAt(source, index);
        top.lastToken = word.word;
        index = word.end;
        continue;
      }
      if (/[0-9]/.test(char)) {
        let end = index + 1;
        while (end < length && /[0-9A-Za-z_.]/.test(source[end] ?? "")) end += 1;
        top.lastToken = "number";
        index = end;
        continue;
      }
      if (/\s/.test(char)) {
        index += 1;
        continue;
      }
      top.lastToken = char;
      index += 1;
      continue;
    }
  }
  if (stack.at(-1)?.kind === "template") {
    const frame = stack.at(-1);
    if (frame?.kind === "template") {
      for (let position = frame.start; position < length; position += 1) {
        chars[position] = source[position] ?? chars[position] ?? "";
      }
      stack.length = frame.stackDepthBefore;
      templateDisabled = true;
      index = frame.start + 1;
      let recoveryLastToken = "template";
      let recoveryJsxDepth = 0;
      while (index < length) {
        const rest = source[index] ?? "";
        if (recoveryJsxDepth > 0) {
          if (rest === "{") {
            const expression = scanBraceExpression(index);
            if (expression === undefined) {
              index = length;
              break;
            }
            recoveryLastToken = "}";
            index = expression.end;
            continue;
          }
          if (rest !== "<") {
            mask(index);
            index += 1;
            continue;
          }
        }
        if (rest === "`") {
          templateDisabled = true;
          recoveryLastToken = "template";
          index += 1;
          continue;
        }
        const next = source[index + 1] ?? "";
        if (rest === "'" || rest === '"') {
          const quote = rest;
          index += 1;
          while (index < length) {
            const current = source[index] ?? "";
            if (current === "\n") break;
            if (current === "\\") {
              mask(index);
              if (index + 1 < length && source[index + 1] !== "\n") mask(index + 1);
              index += 2;
              continue;
            }
            if (current === quote) {
              index += 1;
              break;
            }
            mask(index);
            index += 1;
          }
          recoveryLastToken = "string";
          continue;
        }
        if (rest === "/" && next === "/") {
          mask(index);
          mask(index + 1);
          index += 2;
          while (index < length && source[index] !== "\n") {
            mask(index);
            index += 1;
          }
          continue;
        }
        if (rest === "/" && next === "*") {
          mask(index);
          mask(index + 1);
          index += 2;
          while (index < length && !(source[index] === "*" && source[index + 1] === "/")) {
            if (source[index] !== "\n") mask(index);
            index += 1;
          }
          if (index < length) {
            mask(index);
            mask(index + 1);
            index += 2;
          }
          continue;
        }
        if (rest === "/") {
          if (regexAllowedAfterToken(recoveryLastToken)) {
            index = consumeRegexLiteral(index);
            recoveryLastToken = "regex";
            continue;
          }
          recoveryLastToken = "/";
          index += 1;
          continue;
        }
        if (rest === "<" && options.jsx) {
          const after = source[index + 1] ?? "";
          if (next === "/") {
            mask(index);
            mask(index + 1);
            index += 2;
            while (index < length && /[A-Za-z0-9_.:-]/.test(source[index] ?? "")) {
              mask(index);
              index += 1;
            }
            if (source[index] === ">") {
              mask(index);
              index += 1;
            }
            if (recoveryJsxDepth > 0) recoveryJsxDepth -= 1;
            recoveryLastToken = "jsx";
            continue;
          }
          if (jsxStartAllowedAt(source, index)) {
            if (after === ">") {
              mask(index);
              mask(index + 1);
              index += 2;
              recoveryJsxDepth += 1;
              recoveryLastToken = "jsx";
              continue;
            }
            if (/[A-Za-z]/.test(after)) {
              if (recoveryJsxDepth === 0) {
                const genericEnd = genericArrowEndAt(index, recoveryLastToken);
                if (genericEnd !== undefined) {
                  recoveryLastToken = "typeparams";
                  index = genericEnd;
                  continue;
                }
              }
              const nameStart = index + 1;
              let cursor = nameStart;
              while (cursor < length && /[A-Za-z0-9_.:-]/.test(source[cursor] ?? "")) cursor += 1;
              const name = source.slice(nameStart, cursor);
              const tagStart = index;
              for (let position = tagStart; position < cursor; position += 1) mask(position);
              index = cursor;
              const attrs: JsxTagAttribute[] = [];
              let closed = false;
              let selfClosing = false;
              while (index < length) {
                while (index < length && /\s/.test(source[index] ?? "")) {
                  mask(index);
                  index += 1;
                }
                const c = source[index] ?? "";
                if (c === ">") {
                  mask(index);
                  index += 1;
                  closed = true;
                  break;
                }
                if (c === "/" && source[index + 1] === ">") {
                  mask(index);
                  mask(index + 1);
                  index += 2;
                  closed = true;
                  selfClosing = true;
                  break;
                }
                const attrStart = index;
                while (index < length && /[A-Za-z0-9_:.$@-]/.test(source[index] ?? "")) {
                  mask(index);
                  index += 1;
                }
                if (index === attrStart) break;
                const attrName = source.slice(attrStart, index);
                const attrLine = lineAt(attrStart);
                while (index < length && /\s/.test(source[index] ?? "")) {
                  mask(index);
                  index += 1;
                }
                if (source[index] === "=") {
                  mask(index);
                  index += 1;
                  while (index < length && /\s/.test(source[index] ?? "")) {
                    mask(index);
                    index += 1;
                  }
                  const vc = source[index] ?? "";
                  if (vc === '"' || vc === "'") {
                    const quote = vc;
                    mask(index);
                    index += 1;
                    const valueStart = index;
                    let found = false;
                    while (index < length) {
                      const current = source[index] ?? "";
                      if (current === "\\") {
                        mask(index);
                        if (index + 1 < length && source[index + 1] !== "\n") {
                          mask(index + 1);
                        }
                        index += 2;
                        continue;
                      }
                      if (current === quote) {
                        found = true;
                        break;
                      }
                      mask(index);
                      index += 1;
                    }
                    if (!found) break;
                    attrs.push({
                      kind: "string",
                      line: attrLine,
                      name: attrName,
                      value: source.slice(valueStart, index),
                    });
                    mask(index);
                    index += 1;
                  } else if (vc === "{") {
                    const expression = scanBraceExpression(index);
                    if (expression === undefined) {
                      index = length;
                      break;
                    }
                    attrs.push({
                      kind: "expr",
                      line: attrLine,
                      name: attrName,
                      value: expression.value,
                    });
                    index = expression.end;
                  } else break;
                } else {
                  attrs.push({ kind: "none", line: attrLine, name: attrName, value: "" });
                }
              }
              recoveryLastToken = "jsx";
              if (closed) {
                tags.push({ attrs, line: lineAt(tagStart), name });
                if (!selfClosing) recoveryJsxDepth += 1;
              }
              continue;
            }
          }
        }
        if (/\s/.test(rest)) {
          index += 1;
          continue;
        }
        if (/[A-Za-z_$]/.test(rest)) {
          const word = readWordAt(source, index);
          recoveryLastToken = word.word;
          index = word.end;
          continue;
        }
        if (/[0-9]/.test(rest)) {
          let end = index + 1;
          while (end < length && /[0-9A-Za-z_.]/.test(source[end] ?? "")) end += 1;
          recoveryLastToken = "number";
          index = end;
          continue;
        }
        recoveryLastToken = rest;
        index += 1;
      }
    }
  }
  return { masked: chars.join(""), tags };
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

function makeLineLookup(text: string, baseLine: number): (index: number) => number {
  const newlines: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) newlines.push(index);
  }
  return (index: number) => {
    let low = 0;
    let high = newlines.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if ((newlines[mid] ?? 0) < index) low = mid + 1;
      else high = mid;
    }
    return baseLine + low;
  };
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
    if (!write) return input;
    const dirs = ["docs/audits", "docs/reports"];
    for (const dir of dirs) {
      const expected = path.join(rootReal, ...dir.split("/"));
      const resolved = yield* resolvePathWithSymlinks(rootReal, dir, true);
      if (resolved.issue !== null || resolved.path !== expected) {
        return blockedResult(input, "output-containment-failed");
      }
      const made = yield* Effect.result(fs.makeDirectory(expected, { recursive: true }));
      if (Result.isFailure(made)) return blockedResult(input, "artifact-write-failed");
    }
    const result = yield* Effect.gen(function* () {
      let selected: undefined | {
        auditAbs: string;
        auditRel: string;
        reportAbs: string;
        reportRel: string;
      };
      for (const suffix of ["", ...Array.from({ length: 99 }, (_, index) => `-${index + 2}`)]) {
        const auditRel = `docs/audits/${today}-ui-${slug}${suffix}.md`;
        const reportRel = `docs/reports/audit-ui-${today}-ui-${slug}${suffix}.report.json`;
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
        }
        if (unsafe) return blockedResult(input, "output-containment-failed");
        if (!conflict) {
          selected = {
            auditAbs: path.resolve(rootReal, auditRel),
            auditRel,
            reportAbs: path.resolve(rootReal, reportRel),
            reportRel,
          };
          break;
        }
      }
      if (selected === undefined) return blockedResult(input, "artifact-suffix-exhausted");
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
        return blockedResult(input, "artifact-write-failed");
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
        return blockedResult(input, "artifact-write-failed", {
          auditPath: selected.auditRel,
          subject: selected.auditRel,
        });
      }
      return writtenResult;
    });
    return result;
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
        return yield* Effect.fail(invalid("unknown config key"));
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
          return yield* Effect.fail(invalid("unknown config key"));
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

function parseObjectTypeMembers(
  body: string,
  bodyStart: number,
  lineAt: (index: number) => number,
): ParsedObjectMember[] {
  const members: ParsedObjectMember[] = [];
  let index = 0;
  while (index < body.length) {
    while (
      index < body.length &&
      /[\s,;]/.test(body[index] ?? "")
    ) {
      index += 1;
    }
    if (index >= body.length) break;
    if (body.startsWith("readonly", index)) {
      const after = index + 8;
      if (after >= body.length || /\s/.test(body[after] ?? "")) {
        index = after;
        while (index < body.length && /\s/.test(body[index] ?? "")) index += 1;
      }
    }
    if (index >= body.length) break;
    if (!/[A-Za-z_$]/.test(body[index] ?? "")) {
      index += 1;
      continue;
    }
    const nameStart = index;
    let cursor = index + 1;
    while (cursor < body.length && /[A-Za-z0-9_$]/.test(body[cursor] ?? "")) cursor += 1;
    const name = body.slice(nameStart, cursor);
    index = cursor;
    while (index < body.length && /\s/.test(body[index] ?? "")) index += 1;
    if (body[index] === "?") index += 1;
    while (index < body.length && /\s/.test(body[index] ?? "")) index += 1;
    if (body[index] !== ":") {
      while (
        index < body.length &&
        !(body[index] === ";" || body[index] === "\n" || body[index] === ",")
      ) {
        index += 1;
      }
      continue;
    }
    index += 1;
    while (index < body.length && /\s/.test(body[index] ?? "")) index += 1;
    const typeStart = index;
    let depth = 0;
    let typeEnd = index;
    while (index < body.length) {
      const char = body[index] ?? "";
      if (char === "<" || char === "(" || char === "{" || char === "[") depth += 1;
      else if (char === ">" || char === ")" || char === "}" || char === "]") {
        if (depth > 0) depth -= 1;
      } else if (depth === 0 && (char === ";" || char === "\n" || char === ",")) {
        break;
      } else if (depth === 0 && index === typeStart && char === "}") {
        break;
      }
      typeEnd = index + 1;
      index += 1;
    }
    const type = body.slice(typeStart, typeEnd).trim();
    if (type !== "") {
      members.push({
        line: lineAt(bodyStart + nameStart),
        name,
        type,
      });
    }
  }
  return members;
}

function parseStaticStringLiteral(expression: string): string | undefined {
  const trimmed = expression.trim();
  if (trimmed.length < 2) return undefined;
  const quote = trimmed[0] ?? "";
  if (quote !== "'" && quote !== '"' && quote !== "`") return undefined;
  let index = 1;
  const contentStart = 1;
  while (index < trimmed.length) {
    const char = trimmed[index] ?? "";
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (quote === "`" && char === "$" && trimmed[index + 1] === "{") {
      return undefined;
    }
    if (char === quote) {
      if (index !== trimmed.length - 1) return undefined;
      return trimmed.slice(contentStart, index);
    }
    if (quote !== "`" && char === "\n") return undefined;
    index += 1;
  }
  return undefined;
}

function parseStaticStyleObjectValue(expression: string): string | undefined {
  const trimmed = expression.trim();
  if (!trimmed.startsWith("{")) return undefined;
  let depth = 0;
  let quote = "";
  let closedAt = -1;
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index] ?? "";
    if (quote !== "") {
      if (char === "\\") index += 1;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        closedAt = index;
        break;
      }
    }
  }
  if (closedAt !== trimmed.length - 1) return undefined;
  const inner = trimmed.slice(1, -1);
  const values: string[] = [];
  let segmentStart = 0;
  let nestedDepth = 0;
  let segmentQuote = "";
  const finishSegment = (end: number) => {
    const segment = inner.slice(segmentStart, end);
    let colon = -1;
    let localDepth = 0;
    let localQuote = "";
    for (let c = 0; c < segment.length; c += 1) {
      const ch = segment[c] ?? "";
      if (localQuote !== "") {
        if (ch === "\\") c += 1;
        else if (ch === localQuote) localQuote = "";
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        localQuote = ch;
        continue;
      }
      if (ch === "{" || ch === "[" || ch === "(") localDepth += 1;
      else if (ch === "}" || ch === "]" || ch === ")") localDepth -= 1;
      else if (ch === ":" && localDepth === 0) {
        colon = c;
        break;
      }
    }
    if (colon < 0) return;
    const value = segment.slice(colon + 1).trim();
    const literal = parseStaticStringLiteral(value);
    if (literal !== undefined) values.push(literal);
  };
  for (let index = 0; index <= inner.length; index += 1) {
    const char = inner[index] ?? "";
    if (index === inner.length || (char === "," && nestedDepth === 0 && segmentQuote === "")) {
      finishSegment(index);
      segmentStart = index + 1;
      continue;
    }
    if (segmentQuote !== "") {
      if (char === "\\") index += 1;
      else if (char === segmentQuote) segmentQuote = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      segmentQuote = char;
      continue;
    }
    if (char === "{" || char === "[" || char === "(") nestedDepth += 1;
    else if (char === "}" || char === "]" || char === ")") nestedDepth -= 1;
  }
  return values.join(" ");
}

function parseTsProps(blocks: readonly CodeBlock[]): {
  assumptions: { impact: "low"; text: string }[];
  lines: Map<string, number>;
  props: { boolean: boolean; name: string }[];
} {
  type PropsCandidate =
    | { item: { after: number; closeIndex: number }; kind: "destructured" }
    | { item: { matchIndex: number; open: number }; kind: "props" }
    | {
        kind: "declaration";
        limit: number;
        matchLength: number;
        name: string;
        start: number;
      };
  const props: { boolean: boolean; name: string }[] = [];
  const lines = new Map<string, number>();
  for (const block of blocks) {
    const masked = block.masked;
    const lineAt = block.lineAt;
    const delimiterIndex = block.index;
    const declarationRegex = /\b(?:interface|type)\s+([A-Za-z_$][\w$]*)\s*(?:=\s*)?/g;
    const declarationMatches = [...masked.matchAll(declarationRegex)];
    const destructuredRegex = /\}\s*:\s*/g;
    const destructuredItems: { after: number; closeIndex: number }[] = [];
    for (const match of masked.matchAll(destructuredRegex)) {
      const closeIndex = match.index ?? 0;
      const after = skipWhitespace(masked, closeIndex + (match[0] ?? "").length);
      if (masked[after] === "{") destructuredItems.push({ after, closeIndex });
    }
    const propsParamRegex = /\bprops\s*:\s*\{/g;
    const propsItems: { matchIndex: number; open: number }[] = [];
    for (const match of masked.matchAll(propsParamRegex)) {
      const matchIndex = match.index ?? 0;
      const open = matchIndex + (match[0] ?? "").length - 1;
      if (masked[open] === "{") propsItems.push({ matchIndex, open });
    }
    const enclosing = enclosingKindsAt(masked, [
      ...destructuredItems.map((item) => item.after),
      ...propsItems.map((item) => item.matchIndex),
    ]);
    const candidates: PropsCandidate[] = [];
    for (
      let declarationIndex = 0;
      declarationIndex < declarationMatches.length;
      declarationIndex += 1
    ) {
      const match = declarationMatches[declarationIndex];
      if (match === undefined) continue;
      const nextMatch = declarationMatches[declarationIndex + 1];
      candidates.push({
        kind: "declaration",
        limit: nextMatch?.index ?? masked.length,
        matchLength: (match[0] ?? "").length,
        name: match[1] ?? "",
        start: match.index ?? 0,
      });
    }
    for (const item of destructuredItems) {
      candidates.push({ item, kind: "destructured" });
    }
    for (const item of propsItems) {
      candidates.push({ item, kind: "props" });
    }
    const candidatePosition = (candidate: PropsCandidate): number =>
      candidate.kind === "declaration"
        ? candidate.start
        : candidate.kind === "destructured"
          ? candidate.item.closeIndex
          : candidate.item.matchIndex;
    candidates.sort((left, right) => candidatePosition(left) - candidatePosition(right));
    const addMembers = (bodyText: string, bodyStart: number) => {
      for (const member of parseObjectTypeMembers(bodyText, bodyStart, lineAt)) {
        props.push({ boolean: /\bboolean\b/.test(member.type), name: member.name });
        if (!lines.has(member.name)) lines.set(member.name, member.line);
      }
    };
    let consumedUntil = -1;
    for (const candidate of candidates) {
      const position = candidatePosition(candidate);
      if (position < consumedUntil) continue;
      if (candidate.kind === "declaration") {
        if (!candidate.name.endsWith("Props")) continue;
        const open = findNextOpenBraceBounded(
          delimiterIndex,
          candidate.start + candidate.matchLength,
          candidate.limit,
        );
        if (open < 0) continue;
        const body = findBlockBodyAt(delimiterIndex, masked, open);
        if (body === undefined) continue;
        addMembers(body.body, open + 1);
        consumedUntil = body.end;
        continue;
      }
      if (candidate.kind === "destructured") {
        if (enclosing.get(candidate.item.after) !== "(") continue;
        const open = delimiterIndex.braceCloseToOpen.get(candidate.item.closeIndex);
        if (open === undefined) continue;
        let before = open - 1;
        while (before >= 0 && /\s/.test(masked[before] ?? "")) before -= 1;
        const previousChar = masked[before] ?? "";
        if (previousChar !== "(" && previousChar !== ",") continue;
        const body = findBlockBodyAt(delimiterIndex, masked, candidate.item.after);
        if (body === undefined) continue;
        addMembers(body.body, candidate.item.after + 1);
        consumedUntil = body.end;
        continue;
      }
      if (enclosing.get(candidate.item.matchIndex) !== "(") continue;
      const body = findBlockBodyAt(delimiterIndex, masked, candidate.item.open);
      if (body === undefined) continue;
      addMembers(body.body, candidate.item.open + 1);
      consumedUntil = body.end;
    }
  }
  return { assumptions: [], lines, props };
}

function parseVueProps(
  blocks: readonly CodeBlock[],
  rel: string,
): {
  assumptions: { impact: "low"; text: string }[];
  lines: Map<string, number>;
  props: { boolean: boolean; name: string }[];
} {
  const props: { boolean: boolean; name: string }[] = [];
  const lines = new Map<string, number>();
  const assumptions = new Map<string, { impact: "low"; text: string }>();
  for (const block of blocks) {
    const masked = block.masked;
    const original = block.text;
    const delimiterIndex = block.index;
    const localTypes = new Map<
      string,
      { boolean: boolean; line: number; name: string }[]
    >();
    const typeDeclRegex = /\b(?:interface|type)\s+([A-Za-z_$][\w$]*)\s*(?:=\s*)?/g;
    const typeDeclMatches = [...masked.matchAll(typeDeclRegex)];
    let typeConsumedUntil = -1;
    for (
      let declarationIndex = 0;
      declarationIndex < typeDeclMatches.length;
      declarationIndex += 1
    ) {
      const match = typeDeclMatches[declarationIndex];
      if (match === undefined) continue;
      const matchStart = match.index ?? 0;
      if (matchStart < typeConsumedUntil) continue;
      const name = match[1] ?? "";
      const nextMatch = typeDeclMatches[declarationIndex + 1];
      const limit = nextMatch?.index ?? masked.length;
      const open = findNextOpenBraceBounded(
        delimiterIndex,
        matchStart + (match[0] ?? "").length,
        limit,
      );
      if (open < 0) continue;
      const body = findBlockBodyAt(delimiterIndex, masked, open);
      if (body === undefined) continue;
      if (!localTypes.has(name)) {
        const members = parseObjectTypeMembers(body.body, open + 1, block.lineAt).map(
          (member) => ({
            boolean: /\bboolean\b/.test(member.type),
            line: member.line,
            name: member.name,
          }),
        );
        localTypes.set(name, members);
      }
      typeConsumedUntil = body.end;
    }
    const addProp = (name: string, boolean: boolean, line: number) => {
      props.push({ boolean, name });
      if (!lines.has(name)) lines.set(name, line);
    };
    const emittedLocalTypes = new Set<string>();
    let definePropsConsumedUntil = -1;
    for (const match of masked.matchAll(/\bdefineProps\b/g)) {
      const matchStart = match.index ?? 0;
      if (matchStart < definePropsConsumedUntil) continue;
      let constructEnd = matchStart + (match[0]?.length ?? 0);
      let cursor = constructEnd;
      cursor = skipWhitespace(masked, cursor);
      if (masked[cursor] === "<") {
        const angle = findAngleBody(delimiterIndex, cursor);
        if (angle === undefined) {
          definePropsConsumedUntil = Math.max(definePropsConsumedUntil, constructEnd);
          continue;
        }
        constructEnd = Math.max(constructEnd, angle.end);
        const typeSegment = masked.slice(angle.bodyStart, angle.end - 1);
        const trimmed = typeSegment.trim();
        const trimmedStart = angle.bodyStart + typeSegment.indexOf(trimmed);
        if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
          const open = trimmedStart;
          const body = findBlockBodyAt(delimiterIndex, masked, open);
          if (body !== undefined) {
            for (const member of parseObjectTypeMembers(body.body, open + 1, block.lineAt)) {
              addProp(member.name, /\bboolean\b/.test(member.type), member.line);
            }
          }
        } else if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) {
          const local = localTypes.get(trimmed);
          if (local === undefined) {
            assumptions.set(`Unresolved Vue prop type ${trimmed} in ${rel}`, {
              impact: "low",
              text: `Unresolved Vue prop type ${trimmed} in ${rel}`,
            });
          } else if (!emittedLocalTypes.has(trimmed)) {
            emittedLocalTypes.add(trimmed);
            for (const member of local) {
              addProp(member.name, member.boolean, member.line);
            }
          }
        }
        cursor = angle.end;
      }
      cursor = skipWhitespace(masked, cursor);
      if (masked[cursor] !== "(") {
        definePropsConsumedUntil = Math.max(definePropsConsumedUntil, constructEnd);
        continue;
      }
      cursor += 1;
      cursor = skipWhitespace(masked, cursor);
      if (masked[cursor] === "[") {
        const close = delimiterIndex.bracketPairs.get(cursor);
        if (close !== undefined) {
          constructEnd = Math.max(constructEnd, close + 1);
          const rawSlice = original.slice(cursor + 1, close);
          const itemRegex = /["']([^"']+)["']/g;
          for (const item of rawSlice.matchAll(itemRegex)) {
            const name = item[1] ?? "";
            if (name === "") continue;
            const quoteIndex = cursor + 1 + (item.index ?? 0);
            addProp(name, false, block.lineAt(quoteIndex));
          }
        }
      } else if (masked[cursor] === "{") {
        const open = cursor;
        const body = findBlockBodyAt(delimiterIndex, masked, open);
        if (body !== undefined) {
          constructEnd = Math.max(constructEnd, body.end);
          const parts = splitTopLevelParts(body.body, open + 1, ",");
          for (const part of parts) {
            let colon = -1;
            let depth = 0;
            let quote = "";
            for (let index = 0; index < part.text.length; index += 1) {
              const char = part.text[index] ?? "";
              if (quote !== "") {
                if (char === "\\") index += 1;
                else if (char === quote) quote = "";
                continue;
              }
              if (char === "'" || char === '"' || char === "`") {
                quote = char;
                continue;
              }
              if (char === "(" || char === "{" || char === "[") depth += 1;
              else if (char === ")" || char === "}" || char === "]") depth -= 1;
              else if (char === ":" && depth === 0) {
                colon = index;
                break;
              }
            }
            if (colon < 0) continue;
            const keyOriginal = original.slice(part.start, part.start + colon).trim();
            const keyMasked = part.text.slice(0, colon).trim();
            const trimmedMaskedKey = keyMasked;
            if (trimmedMaskedKey === "") continue;
            let key = keyOriginal;
            if (
              (keyOriginal.startsWith("'") && keyOriginal.endsWith("'")) ||
              (keyOriginal.startsWith('"') && keyOriginal.endsWith('"'))
            ) {
              key = keyOriginal.slice(1, -1);
            } else if (!/^[A-Za-z_$][\w$]*$/.test(keyOriginal)) {
              continue;
            }
            if (key === "") continue;
            const valueMasked = part.text.slice(colon + 1);
            const leading = part.text.slice(0, part.text.length - part.text.trimStart().length).length;
            addProp(
              key,
              /\bBoolean\b/.test(valueMasked),
              block.lineAt(part.start + leading),
            );
          }
        }
      }
      definePropsConsumedUntil = Math.max(definePropsConsumedUntil, constructEnd);
    }
  }
  return {
    assumptions: [...assumptions.values()],
    lines,
    props,
  };
}

function readWordAt(text: string, start: number): { end: number; word: string } {
  if (start >= text.length || !/[A-Za-z_$]/.test(text[start] ?? "")) {
    return { end: start, word: "" };
  }
  let end = start + 1;
  while (end < text.length && /[A-Za-z0-9_$]/.test(text[end] ?? "")) end += 1;
  return { end, word: text.slice(start, end) };
}

function regexAllowedAfterToken(token: string): boolean {
  if (token === "") return true;
  if (regexExpressionStartKeywords.has(token)) return true;
  if (
    token === "number" ||
    token === "string" ||
    token === "template" ||
    token === "regex" ||
    token === "jsx" ||
    token === "typeparams"
  ) {
    return false;
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(token)) return false;
  if (token === ")" || token === "]" || token === "}") return false;
  return true;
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

function scanTemplateTags(template: string, baseLine: number): JsxTag[] {
  const tags: JsxTag[] = [];
  const lineAt = makeLineLookup(template, baseLine);
  let index = 0;
  const length = template.length;
  const findTagClose = (start: number): number => {
    let cursor = start;
    while (cursor < length) {
      const current = template[cursor] ?? "";
      if (current === ">" || current === "\n") return cursor + 1;
      cursor += 1;
    }
    return length;
  };
  while (index < length) {
    const char = template[index] ?? "";
    if (char === "<" && template.startsWith("<!--", index)) {
      const close = template.indexOf("-->", index + 4);
      index = close < 0 ? length : close + 3;
      continue;
    }
    if (char !== "<") {
      index += 1;
      continue;
    }
    const next = template[index + 1] ?? "";
    if (next === "/" || next === "!" || next === "?") {
      index = findTagClose(index + 2);
      continue;
    }
    if (!/[A-Za-z]/.test(next)) {
      index += 1;
      continue;
    }
    const tagStart = index;
    const tagLine = lineAt(tagStart);
    index += 1;
    const nameStart = index;
    while (index < length && /[A-Za-z0-9:-]/.test(template[index] ?? "")) index += 1;
    const name = template.slice(nameStart, index);
    const attrs: JsxTagAttribute[] = [];
    let closed = false;
    let aborted = false;
    while (index < length) {
      while (index < length && /\s/.test(template[index] ?? "")) index += 1;
      if (index >= length) break;
      const c = template[index] ?? "";
      if (c === ">") {
        index += 1;
        closed = true;
        break;
      }
      if (c === "/" && template[index + 1] === ">") {
        index += 2;
        closed = true;
        break;
      }
      const attrStart = index;
      const attrLine = lineAt(attrStart);
      while (
        index < length &&
        !/[\s=>]/.test(template[index] ?? "") &&
        !((template[index] ?? "") === "/" && template[index + 1] === ">")
      ) {
        index += 1;
      }
      const attrName = template.slice(attrStart, index);
      if (attrName === "") {
        aborted = true;
        break;
      }
      while (index < length && /\s/.test(template[index] ?? "")) index += 1;
      if (template[index] === "=") {
        index += 1;
        while (index < length && /\s/.test(template[index] ?? "")) index += 1;
        const valueChar = template[index] ?? "";
        if (valueChar === '"' || valueChar === "'") {
          const quote = valueChar;
          index += 1;
          const valueStart = index;
          let found = false;
          while (index < length) {
            const current = template[index] ?? "";
            if (current === quote) {
              found = true;
              break;
            }
            index += 1;
          }
          if (!found) {
            aborted = true;
            break;
          }
          const value = template.slice(valueStart, index);
          index += 1;
          const attr: JsxTagAttribute = {
            kind: "string",
            line: attrLine,
            name: attrName,
            value,
          };
          attrs.push(attr);
        } else {
          const valueStart = index;
          while (index < length && !/[\s>]/.test(template[index] ?? "")) index += 1;
          const value = template.slice(valueStart, index);
          attrs.push({ kind: "unquoted", line: attrLine, name: attrName, value });
        }
      } else {
        attrs.push({ kind: "none", line: attrLine, name: attrName, value: "" });
      }
    }
    if (closed && !aborted) {
      tags.push({ attrs, line: tagLine, name });
    }
    if (aborted) {
      if (index === tagStart) index += 1;
    }
  }
  return tags;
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

function skipWhitespace(text: string, start: number): number {
  let index = start;
  while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  return index;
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

function splitTopLevelParts(
  text: string,
  offset: number,
  separator: string,
): { start: number; text: string }[] {
  const parts: { start: number; text: string }[] = [];
  let depth = 0;
  let partStart = 0;
  let quote = "";
  for (let index = 0; index <= text.length; index += 1) {
    const char = text[index] ?? "";
    if (index === text.length || (char === separator && depth === 0 && quote === "")) {
      parts.push({ start: offset + partStart, text: text.slice(partStart, index) });
      partStart = index + 1;
      continue;
    }
    if (quote !== "") {
      if (char === "\\") index += 1;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      continue;
    }
    if (char === "(" || char === "{" || char === "[") depth += 1;
    else if (char === ")" || char === "}" || char === "]") depth -= 1;
  }
  return parts;
}

function stripComments(source: string): string {
  const chars = source.split("");
  let state: "block" | "double" | "line" | "normal" | "single" | "template" = "normal";
  for (let index = 0; index < chars.length; index += 1) {
    const char = source[index] ?? "";
    const next = source[index + 1] ?? "";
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
      } else if (char === "'") {
        state = "single";
      } else if (char === '"') {
        state = "double";
      } else if (char === "`") {
        state = "template";
      }
    } else if (state === "line") {
      if (char === "\n") state = "normal";
      else chars[index] = " ";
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
      if (char === "\\") index += 1;
      else if (char === quote) state = "normal";
    }
  }
  return chars.join("");
}

function tokenizeGlob(pattern: string): GlobToken[] {
  const tokens: GlobToken[] = [];
  const nearestClose = new Array<number>(pattern.length + 1).fill(-1);
  let nextClose = -1;
  for (let position = pattern.length - 1; position >= 0; position -= 1) {
    if (pattern[position] === "}") nextClose = position;
    nearestClose[position] = nextClose;
  }
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index] ?? "";
    if (char === "*") {
      let run = index;
      while (pattern[run] === "*") run += 1;
      if (run - index >= 2) {
        if (pattern[run] === "/") {
          tokens.push({ kind: "globstarSlash" });
          index = run + 1;
        } else {
          tokens.push({ kind: "doubleStar" });
          index = run;
        }
      } else {
        tokens.push({ kind: "star" });
        index = run;
      }
    } else if (char === "?") {
      tokens.push({ kind: "qmark" });
      index += 1;
    } else if (char === "{") {
      const close = nearestClose[index + 1] ?? -1;
      if (close > index + 1) {
        const alternatives = pattern.slice(index + 1, close).split(",");
        tokens.push({ alternatives, kind: "group" });
        index = close + 1;
      } else {
        tokens.push({ kind: "literal", value: "{" });
        index += 1;
      }
    } else {
      tokens.push({ kind: "literal", value: char });
      index += 1;
    }
  }
  return tokens;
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
