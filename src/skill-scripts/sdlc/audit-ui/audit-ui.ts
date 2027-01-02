import { NodeServices } from "@effect/platform-node";
import * as compilerDom from "@vue/compiler-dom";
import { parse as parseVueSfc } from "@vue/compiler-sfc";
import {
  Console,
  Effect,
  FileSystem,
  Path,
  type PlatformError,
  Result,
  Schema,
} from "effect";
import { Minimatch, type MinimatchOptions } from "minimatch";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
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

interface FileAnalysis {
  imports: { bindings: number; specifier: string }[];
  parseErrors: { count: number; firstLine: number };
  props: {
    assumptions: { impact: "low"; text: string }[];
    assumptionTexts: Set<string>;
    lines: Map<string, number>;
    props: { boolean: boolean; name: string }[];
  };
  rawControls: { count: number; firstLine: number };
  style: {
    arbitrary: number;
    colors: number;
    firstArbitrary: number;
    firstColor: number;
    firstInline: number;
    inline: number;
  };
  tryBlocks: { count: number; firstLine: number };
  typeAssertions: { count: number; firstLine: number };
  unsupportedBlocks: {
    assumptions: { impact: "low"; text: string }[];
    count: number;
    firstLine: number;
  };
}

const uiGlobMaxPatternLength = 1024;
const uiGlobMaxPathLength = 4096;
const uiGlobMaxNormalizedPatternLength = 2048;
const uiGlobMaxBraceAlternatives = 64;
const uiGlobMaxBraceExpandedChars = 65536;
const uiGlobMaxGlobstarRecursion = 200;

type UiGlobMatcher = (relativePosixPath: string) => boolean;

const uiGlobOptions: MinimatchOptions = {
  braceExpandMax: uiGlobMaxBraceAlternatives,
  dot: true,
  maxGlobstarRecursion: uiGlobMaxGlobstarRecursion,
  nocomment: true,
  noext: true,
  nonegate: true,
  preserveMultipleSlashes: true,
};

export class AuditUiParserError extends Schema.TaggedError<AuditUiParserError>()(
  "AuditUiParserError",
  { message: Schema.String },
) {}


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

    const compiledSources = config.sources.map(createUiGlobMatcher);
    const compiledStories = config.stories.map(createUiGlobMatcher);
    const compiledIgnore = config.ignore.map(createUiGlobMatcher);
    const compiledPrimitivePaths = config.primitives.paths.map(createUiGlobMatcher);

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
              matchesAny(rel, compiledSources) ||
              matchesAny(rel, compiledStories) ||
              matchesAny(rel, compiledPrimitivePaths);
            if (matchesTarget && !matchesAny(rel, compiledIgnore)) {
              symlinksSkipped.push(rel);
            }
            continue;
          }
          if (entry.type !== "File") continue;
          const isStory =
            supportedStoryExtensions.includes(extensionOf(rel)) &&
            matchesAny(rel, compiledStories);
          const isSource =
            supportedSourceExtensions.includes(extensionOf(rel)) &&
            (matchesAny(rel, compiledSources) ||
              matchesAny(rel, compiledPrimitivePaths)) &&
            !matchesAny(rel, compiledStories);
          if (!isStory && !isSource) continue;
          if (matchesAny(rel, compiledIgnore)) continue;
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
          const matchesPrimitivePaths = matchesAny(rel, compiledPrimitivePaths);
          const parsed = yield* Effect.result(
            parseAuditSource(read.success, extension, rel),
          );
          const analysis =
            Result.isFailure(parsed)
              ? { ...emptyAnalysis(), parseErrors: { count: 1, firstLine: 1 } }
              : parsed.success;
          scannedFiles.push({
            analysis,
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
    const pathsConfigured = config.primitives.paths.length > 0;
    const importsConfigured = config.primitives.imports.length > 0;
    const assumptionTexts = new Set<string>();
    const addAssumption = (assumption: { impact: "low"; text: string }): void => {
      if (assumptionTexts.has(assumption.text)) return;
      assumptionTexts.add(assumption.text);
      assumptions.push(assumption);
    };
    for (const file of scannedFiles) {
      for (const assumption of file.analysis.unsupportedBlocks.assumptions) {
        addAssumption(assumption);
      }
    }
    if (pathsConfigured) {
      for (const file of primitiveFiles) {
        for (const assumption of file.analysis.props.assumptions) {
          addAssumption(assumption);
        }
      }
    }

    let parseErrorFiles = 0;
    let unsupportedBlockTotal = 0;
    for (const file of scannedFiles) {
      const parseErrors = file.analysis.parseErrors;
      const unsupported = file.analysis.unsupportedBlocks;
      if (parseErrors.count > 0) parseErrorFiles += 1;
      unsupportedBlockTotal += unsupported.count;
      if (parseErrors.count > 0 && unsupported.count > 0) {
        const line = Math.min(parseErrors.firstLine, unsupported.firstLine);
        rawFindings.push(
          makeFinding(
            "ui/evidence-gap",
            "medium",
            `Unparseable source and unsupported blocks at ${file.rel}; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.`,
            `path=${file.rel}; kind=parse+unsupported; count=${parseErrors.count + unsupported.count}; line=${line}`,
            file.rel,
            line,
          ),
        );
      } else if (parseErrors.count > 0) {
        rawFindings.push(
          makeFinding(
            "ui/evidence-gap",
            "medium",
            `Unparseable source at ${file.rel}; evidence is incomplete. Fix the syntax and rerun.`,
            `path=${file.rel}; kind=parse; count=${parseErrors.count}; line=${parseErrors.firstLine}`,
            file.rel,
            parseErrors.firstLine,
          ),
        );
      } else if (unsupported.count > 0) {
        rawFindings.push(
          makeFinding(
            "ui/evidence-gap",
            "medium",
            `Unsupported block at ${file.rel}; evidence is incomplete. Remove or convert the block and rerun.`,
            `path=${file.rel}; kind=unsupported; count=${unsupported.count}; line=${unsupported.firstLine}`,
            file.rel,
            unsupported.firstLine,
          ),
        );
      }
    }

    metrics["ui.primitive_files"] = primitiveFiles.length;

    if (pathsConfigured) {
      let rawTotal = 0;
      for (const file of sourceFiles) {
        if (file.matchesPrimitivePaths) continue;
        const matches = file.analysis.rawControls;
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
        let fileBindings = 0;
        for (const entry of file.analysis.imports) {
          if (
            config.primitives.imports.some(
              (allowed) =>
                entry.specifier === allowed || entry.specifier.startsWith(`${allowed}/`),
            )
          ) {
            fileBindings += entry.bindings;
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
      const storyByStem = new Map<string, { contents: string[]; paths: string[] }>();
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

    let colorTotal = 0;
    let arbitraryTotal = 0;
    let inlineTotal = 0;
    for (const file of sourceFiles) {
      const values = file.analysis.style;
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

    if (pathsConfigured) {
      let booleanCount = 0;
      let overrideCount = 0;
      let escapeCount = 0;
      for (const file of primitiveFiles) {
        const parsed = file.analysis.props;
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

    const guardrails = configStatus === "pass" ? config.guardrails : defaultGuardrails;
    let typeAssertionTotal = 0;
    let tryCatchTotal = 0;
    const countTypeAssertionsEnabled = guardrails.includes("type-assertions");
    const countTryCatchEnabled = guardrails.includes("try-catch");
    for (const file of sourceFiles) {
      if (countTypeAssertionsEnabled) {
        const assertions = file.analysis.typeAssertions;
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
        const attempts = file.analysis.tryBlocks;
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
      symlinksSkipped.length > 0 ||
      unreadableFiles.length > 0 ||
      parseErrorFiles > 0 ||
      unsupportedBlockTotal > 0
        ? "fail"
        : "pass";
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
          : `skipped symlinks=${symlinksSkipped.length}; unreadable=${unreadableFiles.length}; parse errors=${parseErrorFiles}; unsupported blocks=${unsupportedBlockTotal}`,
      ),
    );
    const finalFindings = finalizeFindings(rawFindings);
    let outcome: Outcome = "pass";
    let recommendation: Recommendation = "proceed";
    if (checks.some((check) => check.status === "not_run" || check.status === "fail")) {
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
  return createUiGlobMatcher(pattern)(relativePosixPath);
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
  const lower = value.toLowerCase();
  let count = 0;
  let noClosingParen = false;
  let index = 0;
  let nextHash = value.indexOf("#", index);
  let nextRgba = lower.indexOf("rgba(", index);
  let nextRgb = lower.indexOf("rgb(", index);
  let nextHsla = lower.indexOf("hsla(", index);
  let nextHsl = lower.indexOf("hsl(", index);
  while (index < value.length) {
    if (nextHash !== -1 && nextHash < index) nextHash = value.indexOf("#", index);
    if (nextRgba !== -1 && nextRgba < index) nextRgba = lower.indexOf("rgba(", index);
    if (nextRgb !== -1 && nextRgb < index) nextRgb = lower.indexOf("rgb(", index);
    if (nextHsla !== -1 && nextHsla < index) nextHsla = lower.indexOf("hsla(", index);
    if (nextHsl !== -1 && nextHsl < index) nextHsl = lower.indexOf("hsl(", index);

    let pos = nextHash;
    let prefixLength = 0;
    if (!noClosingParen) {
      if (nextRgba >= 0 && (pos < 0 || nextRgba < pos)) {
        pos = nextRgba;
        prefixLength = 5;
      }
      if (nextRgb >= 0 && (pos < 0 || nextRgb < pos)) {
        pos = nextRgb;
        prefixLength = 4;
      }
      if (nextHsla >= 0 && (pos < 0 || nextHsla < pos)) {
        pos = nextHsla;
        prefixLength = 5;
      }
      if (nextHsl >= 0 && (pos < 0 || nextHsl < pos)) {
        pos = nextHsl;
        prefixLength = 4;
      }
    }
    if (pos < 0 || pos >= value.length) break;

    if (prefixLength === 0) {
      let end = pos + 1;
      while (end < value.length && isHexCode(value.charCodeAt(end))) end += 1;
      const run = end - pos - 1;
      if (
        (run === 3 || run === 4 || run === 6 || run === 8) &&
        (end >= value.length || !isWordCode(value.charCodeAt(end)))
      ) {
        count += 1;
      }
      index = end > pos + 1 ? end : pos + 1;
    } else if (pos === 0 || !isWordCode(value.charCodeAt(pos - 1))) {
      const open = pos + prefixLength - 1;
      const close = value.indexOf(")", open + 1);
      if (close >= 0) {
        count += 1;
        index = close + 1;
      } else {
        noClosingParen = true;
        index = pos + 1;
      }
    } else {
      index = pos + 1;
    }
  }
  return count;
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

function isHexCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) ||
    (code >= 97 && code <= 102)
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


function isWordCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    code === 95 ||
    (code >= 97 && code <= 122)
  );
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


function matchesAny(relativePath: string, matchers: readonly UiGlobMatcher[]): boolean {
  return matchers.some((matcher) => matcher(relativePath));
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
      for (const dir of dirs) {
        const expected = path.join(rootReal, ...dir.split("/"));
        const made = yield* Effect.result(fs.makeDirectory(expected, { recursive: true }));
        if (Result.isFailure(made)) return blockedResult(input, "artifact-write-failed");
      }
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
    entry.length > uiGlobMaxPatternLength ||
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

let vueParseCallIndex = 0;

function emptyAnalysis(): FileAnalysis {
  return {
    imports: [],
    parseErrors: { count: 0, firstLine: 1 },
    props: { assumptions: [], assumptionTexts: new Set(), lines: new Map(), props: [] },
    rawControls: { count: 0, firstLine: 1 },
    style: {
      arbitrary: 0,
      colors: 0,
      firstArbitrary: 1,
      firstColor: 1,
      firstInline: 1,
      inline: 0,
    },
    tryBlocks: { count: 0, firstLine: 1 },
    typeAssertions: { count: 0, firstLine: 1 },
    unsupportedBlocks: { assumptions: [], count: 0, firstLine: 1 },
  };
}

const isRecordArray = (value: unknown): value is readonly Record<string, unknown>[] =>
  Array.isArray(value) && value.every((item: unknown) => isRecord(item));

const isDiagnosticArray = (value: unknown): value is readonly ts.Diagnostic[] =>
  Array.isArray(value);

interface ScriptAnalysisOptions {
  countJsxMetrics: boolean;
  rel: string;
  result: FileAnalysis;
  vueProps: boolean;
}

interface VueBlockInfo {
  attrs: Record<string, string | true>;
  children: readonly Record<string, unknown>[];
  content: string;
  innerLine: number;
  line: number;
  tag: string;
}

const uiGlobBraceForbiddenChars = new Set([
  "*",
  ",",
  "/",
  "?",
  "[",
  "\\",
  "]",
  "{",
  "}",
]);

export function parseAuditSource(
  source: string,
  extension: string,
  rel: string,
): Effect.Effect<FileAnalysis, AuditUiParserError> {
  return Effect.try({
    catch: () => new AuditUiParserError({ message: "parser failed" }),
    try: () => analyzeSource(source, extension, rel),
  });
}

function addCount(
  target: { count: number; firstLine: number },
  line: number,
  count = 1,
): void {
  if (target.count === 0) target.firstLine = line;
  target.count += count;
}

function addParseErrors(result: FileAnalysis, count: number, firstLine: number | undefined): void {
  if (count <= 0) return;
  const line = firstLine ?? 1;
  if (result.parseErrors.count === 0) {
    result.parseErrors = { count, firstLine: line };
  } else {
    result.parseErrors = {
      count: result.parseErrors.count + count,
      firstLine: Math.min(result.parseErrors.firstLine, line),
    };
  }
}

function addProps(
  result: FileAnalysis,
  props: { boolean: boolean; line: number; name: string }[],
): void {
  for (const prop of props) {
    result.props.props.push({ boolean: prop.boolean, name: prop.name });
    if (!result.props.lines.has(prop.name)) result.props.lines.set(prop.name, prop.line);
  }
}

function addTsParseDiagnostics(
  result: FileAnalysis,
  sourceFile: ts.SourceFile,
  baseLine: number,
): void {
  const diagnostics = sourceFileDiagnostics(sourceFile);
  if (diagnostics.length === 0) return;
  let first: number | undefined;
  for (const diagnostic of diagnostics) {
    const line = diagnosticLine(sourceFile, diagnostic, baseLine);
    if (line !== undefined && (first === undefined || line < first)) first = line;
  }
  addParseErrors(result, diagnostics.length, first);
}

function addUnsupportedBlock(
  result: FileAnalysis,
  rel: string,
  line: number,
  skippedSrc: boolean,
): void {
  addCount(result.unsupportedBlocks, line);
  if (skippedSrc) {
    result.unsupportedBlocks.assumptions.push({
      impact: "low",
      text: `Skipped external Vue SFC block: ${rel}:${line}; src attributes are not followed.`,
    });
  }
}

function addVueAssumption(result: FileAnalysis, text: string): void {
  if (result.props.assumptionTexts.has(text)) return;
  result.props.assumptionTexts.add(text);
  result.props.assumptions.push({ impact: "low", text });
}

function analyzeScriptSource(
  sourceFile: ts.SourceFile,
  baseLine: number,
  options: ScriptAnalysisOptions,
): void {
  const { countJsxMetrics, rel, result, vueProps } = options;
  const localTypes = new Map<string, { boolean: boolean; line: number; name: string }[]>();
  const definePropsCalls: ts.CallExpression[] = [];
  const emittedLocalTypes = new Set<string>();

  const addStyleValue = (value: string, line: number, includeArbitrary: boolean): void => {
    const arbitrary = includeArbitrary ? countArbitraryTokens(value) : 0;
    const colors = countColorLiterals(value);
    if (arbitrary > 0) {
      if (result.style.arbitrary === 0) result.style.firstArbitrary = line;
      result.style.arbitrary += arbitrary;
    }
    if (colors > 0) {
      if (result.style.colors === 0) result.style.firstColor = line;
      result.style.colors += colors;
    }
  };

  const stack: ts.Node[] = [sourceFile];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === undefined) continue;
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      if (clause !== undefined && !clause.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) {
        let bindings = 0;
        if (clause.name !== undefined) bindings += 1;
        const named = clause.namedBindings;
        if (named !== undefined) {
          if (ts.isNamespaceImport(named)) {
            bindings += 1;
          } else if (ts.isNamedImports(named)) {
            for (const element of named.elements) {
              if (!element.isTypeOnly) bindings += 1;
            }
          }
        }
        if (bindings > 0) {
          result.imports.push({ bindings, specifier: node.moduleSpecifier.text });
        }
      }
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      const name = node.name.text;
      let collected: { boolean: boolean; line: number; name: string }[] = [];
      if (ts.isInterfaceDeclaration(node)) {
        for (const member of node.members) {
          if (!ts.isPropertySignature(member) || member.name === undefined) continue;
          const memberName = ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) || ts.isNumericLiteral(member.name)
            ? member.name.text
            : member.name.getText(sourceFile);
          collected.push({
            boolean: member.type !== undefined && containsBooleanKeyword(member.type),
            line: nodeLine(sourceFile, member.name, baseLine),
            name: memberName,
          });
        }
      } else if (node.type !== undefined) {
        collected = typeMembersFromTypeNode(node.type, sourceFile, baseLine);
      }
      if (vueProps) {
        if (!localTypes.has(name)) localTypes.set(name, collected);
      } else if (name.endsWith("Props")) {
        addProps(result, collected);
      }
    } else if (ts.isParameter(node) && !vueProps) {
      if (
        node.type !== undefined &&
        ts.isTypeLiteralNode(node.type) &&
        (ts.isObjectBindingPattern(node.name) ||
          (ts.isIdentifier(node.name) && node.name.text === "props"))
      ) {
        addProps(result, typeLiteralMembers(node.type, sourceFile, baseLine));
      }
    } else if (countJsxMetrics && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tagName = node.tagName.getText(sourceFile);
      if (rawControlTags.includes(tagName)) {
        addCount(result.rawControls, nodeLine(sourceFile, node.tagName, baseLine));
      }
    } else if (countJsxMetrics && ts.isJsxAttribute(node)) {
      const attrName = node.name.getText(sourceFile);
      const isStyle = attrName === "style";
      const isClass = attrName === "class" || attrName === "className";
      if ((isStyle || isClass) && node.initializer !== undefined) {
        const line = nodeLine(sourceFile, node.name, baseLine);
        if (isStyle) {
          result.style.inline += 1;
          if (result.style.inline === 1) result.style.firstInline = line;
          const values = jsxStaticStyleValues(node.initializer);
          if (values !== undefined) {
            for (const value of values) addStyleValue(value, line, false);
          }
        } else {
          const value = jsxStaticString(node.initializer);
          if (value !== undefined) addStyleValue(value, line, true);
        }
      }
    } else if (ts.isAsExpression(node)) {
      const isConst =
        ts.isTypeReferenceNode(node.type) &&
        ts.isIdentifier(node.type.typeName) &&
        node.type.typeName.text === "const";
      if (!isConst) {
        addCount(result.typeAssertions, nodeLine(sourceFile, node, baseLine));
      }
    } else if (ts.isTryStatement(node)) {
      addCount(result.tryBlocks, nodeLine(sourceFile, node, baseLine));
    } else if (
      vueProps &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "defineProps"
    ) {
      definePropsCalls.push(node);
    }
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => {
      children.push(child);
    });
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index];
      if (child !== undefined) stack.push(child);
    }
  }

  if (vueProps) {
    for (const call of definePropsCalls) {
      const typeArg = call.typeArguments?.[0];
      if (typeArg !== undefined) {
        if (ts.isTypeLiteralNode(typeArg)) {
          addProps(result, typeLiteralMembers(typeArg, sourceFile, baseLine));
        } else if (ts.isTypeReferenceNode(typeArg) && ts.isIdentifier(typeArg.typeName)) {
          const typeName = typeArg.typeName.text;
          const local = localTypes.get(typeName);
          if (local === undefined) {
            addVueAssumption(result, `Unresolved Vue prop type ${typeName} in ${rel}`);
          } else if (!emittedLocalTypes.has(typeName)) {
            emittedLocalTypes.add(typeName);
            addProps(result, local);
          }
        }
      }
      const argument = call.arguments[0];
      if (argument === undefined) continue;
      if (ts.isObjectLiteralExpression(argument)) {
        for (const property of argument.properties) {
          if (!ts.isPropertyAssignment(property)) continue;
          if (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name)) continue;
          addProps(result, [{
            boolean: containsIdentifier(property.initializer, "Boolean"),
            line: nodeLine(sourceFile, property.name, baseLine),
            name: property.name.text,
          }]);
        }
      } else if (ts.isArrayLiteralExpression(argument)) {
        for (const element of argument.elements) {
          if (ts.isStringLiteral(element) || ts.isNoSubstitutionTemplateLiteral(element)) {
            addProps(result, [{
              boolean: false,
              line: nodeLine(sourceFile, element, baseLine),
              name: element.text,
            }]);
          }
        }
      }
    }
  }
}

function analyzeSource(source: string, extension: string, rel: string): FileAnalysis {
  if (extension === ".vue") return analyzeVueSource(source, rel);
  return analyzeTsSource(source, extension, rel);
}

function analyzeTsSource(source: string, extension: string, rel: string): FileAnalysis {
  const result = emptyAnalysis();
  const scriptKind = scriptKindForExtension(extension);
  const sourceFile = ts.createSourceFile(
    `${rel}`,
    source,
    ts.ScriptTarget.Latest,
    false,
    scriptKind,
  );
  addTsParseDiagnostics(result, sourceFile, 1);
  analyzeScriptSource(sourceFile, 1, {
    countJsxMetrics: extension !== ".ts",
    rel,
    result,
    vueProps: false,
  });
  return result;
}

function analyzeVueSource(source: string, rel: string): FileAnalysis {
  const result = emptyAnalysis();
  let capturedRoot: unknown;
  const callIndex = ++vueParseCallIndex;
  const parseResult = parseVueSfc(source, {
    compiler: {
      compile: compilerDom.compile,
      parse: (text, options) => {
        const ast = compilerDom.parse(text, options);
        const astRecord = isRecord(ast) ? ast : undefined;
        const astChildren =
          astRecord !== undefined && isRecordArray(astRecord.children) ? astRecord.children : [];
        for (const child of astChildren) {
          if (child.type !== 1 || child.tag !== "style") continue;
          const innerLoc = isRecord(child.innerLoc) ? child.innerLoc : undefined;
          const innerStart =
            innerLoc !== undefined && isRecord(innerLoc.start) ? innerLoc.start : undefined;
          if (innerLoc === undefined || innerStart === undefined) continue;
          child.innerLoc = {
            ...innerLoc,
            end: { ...innerStart },
            start: { ...innerStart },
          };
        }
        capturedRoot = ast;
        return ast;
      },
    },
    filename: `${rel}#${callIndex}`,
    sourceMap: false,
  });
  const root = isRecord(capturedRoot) ? capturedRoot : undefined;
  const children = root !== undefined && isRecordArray(root.children) ? root.children : [];
  const blocks: VueBlockInfo[] = [];
  for (const child of children) {
    if (child.type !== 1) continue;
    const block = vueElementBlock(child, source);
    if (block !== undefined) blocks.push(block);
  }
  const templateBlock = blocks.find(
    (block) =>
      block.tag === "template" &&
      block.attrs.src === undefined &&
      (block.attrs.lang === undefined || block.attrs.lang === "html"),
  );
  const scriptBlocks = blocks.filter((block) => block.tag === "script");
  const styleBlocks = blocks.filter((block) => block.tag === "style");
  const hasScriptSetup = scriptBlocks.some((block) => block.attrs.setup !== undefined);
  const hasTopLevel = blocks.some(
    (block) => block.tag === "template" || block.tag === "script",
  );
  const styleVarsBlocks = styleBlocks.filter((block) => block.attrs.vars !== undefined);
  const srcScriptSetup = scriptBlocks.some(
    (block) => block.attrs.setup !== undefined && block.attrs.src !== undefined,
  );
  const srcScriptWithSetup =
    hasScriptSetup && scriptBlocks.some((block) => block.attrs.setup === undefined && block.attrs.src !== undefined);
  const missingBlock = !hasTopLevel;

  let knownUnlocated = 0;
  if (srcScriptSetup) knownUnlocated += 1;
  if (srcScriptWithSetup) knownUnlocated += 1;
  knownUnlocated += styleVarsBlocks.length;
  if (missingBlock) knownUnlocated += 1;

  let locatedCount = 0;
  let locatedFirst: number | undefined;
  let extraUnlocated = 0;
  const errorsValue: unknown = parseResult.errors;
  const errorList: readonly unknown[] = Array.isArray(errorsValue) ? errorsValue : [];
  for (const error of errorList) {
    const line = vueErrorLine(error);
    if (line !== undefined) {
      locatedCount += 1;
      locatedFirst = locatedFirst === undefined ? line : Math.min(locatedFirst, line);
    } else if (knownUnlocated > 0) {
      knownUnlocated -= 1;
    } else {
      extraUnlocated += 1;
    }
  }

  let structuralCount = locatedCount + extraUnlocated;
  let structuralFirst = locatedFirst;
  for (const styleBlock of styleVarsBlocks) {
    structuralCount += 1;
    structuralFirst = structuralFirst === undefined ? styleBlock.line : Math.min(structuralFirst, styleBlock.line);
  }
  if (missingBlock) {
    structuralCount += 1;
    structuralFirst = structuralFirst === undefined ? 1 : Math.min(structuralFirst, 1);
  }
  if (extraUnlocated > 0) {
    structuralFirst = structuralFirst === undefined ? 1 : Math.min(structuralFirst, 1);
  }
  addParseErrors(result, structuralCount, structuralFirst);

  for (const block of blocks) {
    if (block.attrs.src !== undefined) {
      addUnsupportedBlock(result, rel, block.line, true);
      continue;
    }
    if (block.tag === "template") {
      const lang = block.attrs.lang;
      if (lang !== undefined && lang !== "html") {
        addUnsupportedBlock(result, rel, block.line, false);
        continue;
      }
      continue;
    }
    if (block.tag === "script") {
      const langValue = block.attrs.lang;
      const lang = typeof langValue === "string" ? langValue : undefined;
      const scriptKind = scriptKindForLang(lang);
      if (scriptKind === undefined) {
        addUnsupportedBlock(result, rel, block.line, false);
        continue;
      }
      const sourceFile = ts.createSourceFile(
        `${rel}#script`,
        block.content,
        ts.ScriptTarget.Latest,
        false,
        scriptKind,
      );
      addTsParseDiagnostics(result, sourceFile, block.innerLine);
      analyzeScriptSource(sourceFile, block.innerLine, {
        countJsxMetrics: false,
        rel,
        result,
        vueProps: true,
      });
    }
  }
  if (templateBlock !== undefined) {
    walkVueTemplate(templateBlock.children, result);
  }
  return result;
}

function containsBooleanKeyword(node: ts.Node): boolean {
  const stack: ts.Node[] = [node];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    if (current.kind === ts.SyntaxKind.BooleanKeyword) return true;
    const children: ts.Node[] = [];
    ts.forEachChild(current, (child) => {
      children.push(child);
    });
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index];
      if (child !== undefined) stack.push(child);
    }
  }
  return false;
}

function containsIdentifier(node: ts.Node, text: string): boolean {
  const stack: ts.Node[] = [node];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    if (ts.isIdentifier(current) && current.text === text) return true;
    const children: ts.Node[] = [];
    ts.forEachChild(current, (child) => {
      children.push(child);
    });
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index];
      if (child !== undefined) stack.push(child);
    }
  }
  return false;
}

function createUiGlobMatcher(pattern: string): UiGlobMatcher {
  if (pattern.length > uiGlobMaxPatternLength) return () => false;
  const normalized = normalizeUiGlobPattern(pattern);
  if (normalized === undefined) return () => false;
  const matcher = new Minimatch(normalized, uiGlobOptions);
  return (relativePosixPath) => {
    if (relativePosixPath.length > uiGlobMaxPathLength) return false;
    return matcher.match(relativePosixPath);
  };
}

function diagnosticLine(
  sourceFile: ts.SourceFile,
  diagnostic: ts.Diagnostic,
  baseLine: number,
): number | undefined {
  const start = diagnostic.start;
  const zeroBasedLine =
    typeof start === "number"
      ? sourceFile.getLineAndCharacterOfPosition(start).line
      : undefined;
  return zeroBasedLine === undefined ? undefined : baseLine + zeroBasedLine;
}

function escapeUiGlobLiteral(region: string): string {
  let output = "";
  for (const char of region) {
    output +=
      char === "*" ||
      char === "?" ||
      char === "[" ||
      char === "]" ||
      char === "{" ||
      char === "}" ||
      char === "\\"
        ? `\\${char}`
        : char;
  }
  return output;
}

function jsxStaticString(initializer: ts.JsxAttributeValue | undefined): string | undefined {
  if (initializer === undefined) return undefined;
  if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
    return initializer.text;
  }
  if (ts.isJsxExpression(initializer) && initializer.expression !== undefined) {
    const expression = unwrapParenthesized(initializer.expression);
    if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
      return expression.text;
    }
  }
  return undefined;
}

function jsxStaticStyleValues(initializer: ts.JsxAttributeValue | undefined): string[] | undefined {
  if (initializer === undefined) return undefined;
  if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
    return [initializer.text];
  }
  if (ts.isJsxExpression(initializer) && initializer.expression !== undefined) {
    const expression = unwrapParenthesized(initializer.expression);
    if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
      return [expression.text];
    }
    if (ts.isObjectLiteralExpression(expression)) {
      const values: string[] = [];
      for (const property of expression.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        if (ts.isComputedPropertyName(property.name)) continue;
        const value = unwrapParenthesized(property.initializer);
        if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
          values.push(value.text);
        }
      }
      return values;
    }
  }
  return undefined;
}

function nodeLine(sourceFile: ts.SourceFile, node: ts.Node, baseLine: number): number {
  return baseLine + sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line;
}

function normalizeUiGlobPattern(pattern: string): string | undefined {
  const braceMatches = new Map<number, number>();
  const nestedBraceOpens = new Set<number>();
  const stack: { index: number; nested: boolean }[] = [];
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "{") {
      const parent = stack[stack.length - 1];
      if (parent !== undefined) parent.nested = true;
      stack.push({ index, nested: false });
    } else if (char === "}") {
      const frame = stack.pop();
      if (frame !== undefined) {
        braceMatches.set(frame.index, index);
        if (frame.nested) nestedBraceOpens.add(frame.index);
      }
    }
  }

  let normalized = "";
  let braceAlternatives = 1;
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index] ?? "";
    const next = pattern[index + 1];
    if (
      (char === "@" || char === "+" || char === "!" || char === "?" || char === "*") &&
      next === "("
    ) {
      normalized += `\\${char}`;
      index += 1;
      continue;
    }
    if (char === "{") {
      const close = braceMatches.get(index);
      if (close === undefined) {
        normalized += "\\{";
        index += 1;
        continue;
      }
      const region = pattern.slice(index, close + 1);
      if (!nestedBraceOpens.has(index)) {
        const alternatives = pattern.slice(index + 1, close).split(",");
        const valid =
          alternatives.length >= 2 &&
          alternatives.every((alternative) => {
            if (alternative.length === 0 || alternative.includes("..")) return false;
            for (const alternativeChar of alternative) {
              const codePoint = alternativeChar.codePointAt(0) ?? 0;
              if (
                codePoint <= 0x1f ||
                codePoint === 0x7f ||
                uiGlobBraceForbiddenChars.has(alternativeChar)
              ) {
                return false;
              }
            }
            return true;
          });
        if (valid) {
          braceAlternatives *= alternatives.length;
          if (braceAlternatives > uiGlobMaxBraceAlternatives) return undefined;
          normalized += region;
          index = close + 1;
          continue;
        }
      }
      normalized += escapeUiGlobLiteral(region);
      index = close + 1;
      continue;
    }
    if (char === "}") {
      normalized += "\\}";
      index += 1;
      continue;
    }
    if (char === "[") {
      normalized += "\\[";
      index += 1;
      continue;
    }
    if (char === "]") {
      normalized += "\\]";
      index += 1;
      continue;
    }
    if (char === "\\") {
      normalized += "\\\\";
      index += 1;
      continue;
    }
    normalized += char;
    index += 1;
  }
  if (normalized.length > uiGlobMaxNormalizedPatternLength) return undefined;
  if (normalized.length * braceAlternatives > uiGlobMaxBraceExpandedChars) return undefined;
  return normalized;
}

function scriptKindForExtension(extension: string): ts.ScriptKind {
  if (extension === ".ts") return ts.ScriptKind.TS;
  if (extension === ".tsx") return ts.ScriptKind.TSX;
  if (extension === ".jsx") return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function scriptKindForLang(lang: string | undefined): ts.ScriptKind | undefined {
  if (lang === undefined || lang === "js") return ts.ScriptKind.JS;
  if (lang === "jsx") return ts.ScriptKind.JSX;
  if (lang === "ts") return ts.ScriptKind.TS;
  if (lang === "tsx") return ts.ScriptKind.TSX;
  return undefined;
}

function sourceFileDiagnostics(sourceFile: ts.SourceFile): readonly ts.Diagnostic[] {
  const value: unknown = Reflect.get(sourceFile, "parseDiagnostics");
  return isDiagnosticArray(value) ? value : [];
}

function staticExpression(
  content: string,
): undefined | { kind: "object"; values: string[] } | { kind: "string"; value: string } {
  const sourceFile = ts.createSourceFile(
    "expr.ts",
    `(${content})`,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  const statement = sourceFile.statements[0];
  if (statement === undefined || !ts.isExpressionStatement(statement)) return undefined;
  const expression = unwrapParenthesized(statement.expression);
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
    return { kind: "string", value: expression.text };
  }
  if (ts.isObjectLiteralExpression(expression)) {
    const values: string[] = [];
    for (const property of expression.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      if (ts.isComputedPropertyName(property.name)) continue;
      const initializer = unwrapParenthesized(property.initializer);
      if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) {
        values.push(initializer.text);
      }
    }
    return { kind: "object", values };
  }
  return undefined;
}

function typeLiteralMembers(
  typeNode: ts.TypeLiteralNode,
  sourceFile: ts.SourceFile,
  baseLine: number,
): { boolean: boolean; line: number; name: string }[] {
  const members: { boolean: boolean; line: number; name: string }[] = [];
  for (const member of typeNode.members) {
    if (!ts.isPropertySignature(member) || member.name === undefined) continue;
    const name = ts.isIdentifier(member.name) || ts.isStringLiteral(member.name) || ts.isNumericLiteral(member.name)
      ? member.name.text
      : member.name.getText(sourceFile);
    const typeNodeMember = member.type;
    members.push({
      boolean: typeNodeMember !== undefined && containsBooleanKeyword(typeNodeMember),
      line: nodeLine(sourceFile, member.name, baseLine),
      name,
    });
  }
  return members;
}

function typeMembersFromTypeNode(
  typeNode: ts.TypeNode,
  sourceFile: ts.SourceFile,
  baseLine: number,
): { boolean: boolean; line: number; name: string }[] {
  const members: { boolean: boolean; line: number; name: string }[] = [];
  const stack: ts.TypeNode[] = [typeNode];
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    if (ts.isParenthesizedTypeNode(current)) {
      stack.push(current.type);
    } else if (
      ts.isTypeReferenceNode(current) &&
      ts.isIdentifier(current.typeName) &&
      (current.typeName.text === "Readonly" || current.typeName.text === "Partial") &&
      current.typeArguments?.length === 1
    ) {
      const typeArgument = current.typeArguments[0];
      if (typeArgument !== undefined) stack.push(typeArgument);
    } else if (ts.isTypeLiteralNode(current)) {
      for (const member of typeLiteralMembers(current, sourceFile, baseLine)) {
        members.push(member);
      }
    } else if (ts.isIntersectionTypeNode(current)) {
      for (let index = current.types.length - 1; index >= 0; index -= 1) {
        const branch = current.types[index];
        if (branch !== undefined) stack.push(branch);
      }
    }
  }
  return members;
}

function unwrapParenthesized(expression: ts.Expression): ts.Expression {
  let current = expression;
  while (ts.isParenthesizedExpression(current)) current = current.expression;
  return current;
}

function vueElementBlock(
  node: Record<string, unknown>,
  source: string,
): undefined | VueBlockInfo {
  const tag = typeof node.tag === "string" ? node.tag : "";
  if (tag === "") return undefined;
  const loc = isRecord(node.loc) ? node.loc : undefined;
  const locStart = loc !== undefined && isRecord(loc.start) ? loc.start : undefined;
  const line = locStart !== undefined && typeof locStart.line === "number" ? locStart.line : 1;
  const innerLoc = isRecord(node.innerLoc) ? node.innerLoc : undefined;
  const innerStart = innerLoc !== undefined && isRecord(innerLoc.start) ? innerLoc.start : undefined;
  const innerEnd = innerLoc !== undefined && isRecord(innerLoc.end) ? innerLoc.end : undefined;
  const innerLine = innerStart !== undefined && typeof innerStart.line === "number" ? innerStart.line : line;
  const startOffset = innerStart !== undefined && typeof innerStart.offset === "number" ? innerStart.offset : 0;
  const endOffset = innerEnd !== undefined && typeof innerEnd.offset === "number" ? innerEnd.offset : startOffset;
  const attrs: Record<string, string | true> = {};
  const props = isRecordArray(node.props) ? node.props : [];
  for (const prop of props) {
    if (prop.type !== 6 || typeof prop.name !== "string") continue;
    const value = isRecord(prop.value) ? prop.value : undefined;
    const content = value !== undefined && typeof value.content === "string" ? value.content : undefined;
    attrs[prop.name] = content === undefined || content === "" ? true : content;
  }
  return {
    attrs,
    children: isRecordArray(node.children) ? node.children : [],
    content: source.slice(startOffset, endOffset),
    innerLine,
    line,
    tag,
  };
}

function vueErrorLine(error: unknown): number | undefined {
  const loc = isRecord(error) ? error.loc : undefined;
  const start = isRecord(loc) ? loc.start : undefined;
  const line = isRecord(start) ? start.line : undefined;
  return typeof line === "number" ? line : undefined;
}

function walkVueTemplate(
  children: readonly Record<string, unknown>[],
  result: FileAnalysis,
): void {
  const stack: Record<string, unknown>[] = [];
  for (let index = children.length - 1; index >= 0; index -= 1) {
    const child = children[index];
    if (child !== undefined) stack.push(child);
  }
  while (stack.length > 0) {
    const child = stack.pop();
    if (child === undefined) continue;
    const nodeChildren = isRecordArray(child.children) ? child.children : [];
    for (let index = nodeChildren.length - 1; index >= 0; index -= 1) {
      const nested = nodeChildren[index];
      if (nested !== undefined) stack.push(nested);
    }
    if (child.type !== 1) continue;
    const tag = typeof child.tag === "string" ? child.tag : "";
    const loc = isRecord(child.loc) ? child.loc : undefined;
    const locStart = loc !== undefined && isRecord(loc.start) ? loc.start : undefined;
    const line = locStart !== undefined && typeof locStart.line === "number" ? locStart.line : 1;
    if (rawControlTags.includes(tag)) addCount(result.rawControls, line);
    const props = isRecordArray(child.props) ? child.props : [];
    for (const prop of props) {
      if (prop.type === 6 && typeof prop.name === "string") {
        const name = prop.name;
        const value = isRecord(prop.value) ? prop.value : undefined;
        const content = value !== undefined && typeof value.content === "string" ? value.content : undefined;
        if (content === undefined) continue;
        const propLoc = isRecord(prop.loc) ? prop.loc : undefined;
        const propStart = propLoc !== undefined && isRecord(propLoc.start) ? propLoc.start : undefined;
        const propLine = propStart !== undefined && typeof propStart.line === "number" ? propStart.line : line;
        if (name === "class" || name === "className") {
          const arbitrary = countArbitraryTokens(content);
          const colors = countColorLiterals(content);
          if (arbitrary > 0) {
            if (result.style.arbitrary === 0) result.style.firstArbitrary = propLine;
            result.style.arbitrary += arbitrary;
          }
          if (colors > 0) {
            if (result.style.colors === 0) result.style.firstColor = propLine;
            result.style.colors += colors;
          }
        } else if (name === "style") {
          result.style.inline += 1;
          if (result.style.inline === 1) result.style.firstInline = propLine;
          const colors = countColorLiterals(content);
          if (colors > 0) {
            if (result.style.colors === 0) result.style.firstColor = propLine;
            result.style.colors += colors;
          }
        }
      } else if (prop.type === 7 && prop.name === "bind") {
        const arg = isRecord(prop.arg) ? prop.arg : undefined;
        const argName = arg !== undefined && typeof arg.content === "string" ? arg.content : undefined;
        if (argName !== "class" && argName !== "style") continue;
        const exp = isRecord(prop.exp) ? prop.exp : undefined;
        const content = exp !== undefined && typeof exp.content === "string" ? exp.content : undefined;
        if (content === undefined) continue;
        const propLoc = isRecord(prop.loc) ? prop.loc : undefined;
        const propStart = propLoc !== undefined && isRecord(propLoc.start) ? propLoc.start : undefined;
        const propLine = propStart !== undefined && typeof propStart.line === "number" ? propStart.line : line;
        if (argName === "style") {
          result.style.inline += 1;
          if (result.style.inline === 1) result.style.firstInline = propLine;
        }
        const staticValue = staticExpression(content);
        if (argName === "class" && staticValue?.kind === "string") {
          const arbitrary = countArbitraryTokens(staticValue.value);
          const colors = countColorLiterals(staticValue.value);
          if (arbitrary > 0) {
            if (result.style.arbitrary === 0) result.style.firstArbitrary = propLine;
            result.style.arbitrary += arbitrary;
          }
          if (colors > 0) {
            if (result.style.colors === 0) result.style.firstColor = propLine;
            result.style.colors += colors;
          }
        } else if (argName === "style" && staticValue !== undefined) {
          const values = staticValue.kind === "string" ? [staticValue.value] : staticValue.values;
          for (const value of values) {
            const colors = countColorLiterals(value);
            if (colors > 0) {
              if (result.style.colors === 0) result.style.firstColor = propLine;
              result.style.colors += colors;
            }
          }
        }
      }
    }
  }
}

