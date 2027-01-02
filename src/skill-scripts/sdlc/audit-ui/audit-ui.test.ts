import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, PlatformError, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { ScenarioFileSchema } from "../../../core/contracts/evals";
import { ReportSchema } from "../../../core/contracts/report";
import { CliError } from "../../../core/errors";
import { validateRepo } from "../../../core/validate";
import {
  auditUi,
  auditUiCheckIds,
  auditUiFindingRuleIds,
  type AuditUiResult,
  matchesUiGlob,
  parseAuditSource,
  parseAuditUiArgs,
  parseUiAuditConfig,
  type UiAuditConfig,
} from "./audit-ui";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

type CpuStart = ReturnType<typeof process.threadCpuUsage>;

function componentWithStory(root: string, name = "Button"): void {
  writeFile(
    root,
    `src/components/${name}.tsx`,
    `export interface ${name}Props { disabled?: boolean }\nexport function ${name}(_props: ${name}Props) { return <div>ok</div>; }\n`,
  );
  writeFile(
    root,
    `src/components/${name}.stories.tsx`,
    `export default { title: "${name}" };\nexport const loading = {};\nexport const empty = {};\nexport const error = {};\nexport const disabled = {};\nexport const pending = {};\n`,
  );
}

function configFrontmatter(lines: string): string {
  return `---\n${lines}\n---\n`;
}

function decodeReport(value: unknown) {
  return Schema.decodeUnknownEffect(ReportSchema)(value);
}

function defaultConfig(extra = ""): string {
  return configFrontmatter(
    [
      "schemaVersion: 1",
      "sources:",
      "  - 'src/**/*.{ts,tsx,js,jsx}'",
      "  - 'src/**/*.vue'",
      "primitives:",
      "  paths:",
      "    - 'src/components/**/*.tsx'",
      "    - 'src/components/**/*.vue'",
      "  imports:",
      "    - '@app/ui'",
      "stories:",
      "  - 'src/components/**/*.stories.{ts,tsx}'",
      "  - 'src/components/**/*.story.{ts,tsx}'",
      "ignore:",
      "  - '**/*.test.*'",
      "states:",
      "  - loading",
      "  - empty",
      "  - error",
      "  - disabled",
      "  - pending",
      "guardrails:",
      "  - type-assertions",
      "  - try-catch",
      extra,
    ].join("\n"),
  );
}

function findCheck(result: AuditUiResult, id: string) {
  return result.checks.find((check) => check.id === id);
}

function hasRule(result: AuditUiResult, rule: string): boolean {
  return result.findings.some((finding) => finding.summary.startsWith(`${rule}: `));
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

const cpuBudgetMs = {
  heavy: 1500,
  large: 3000,
  light: 250,
  medium: 1000,
  small: 500,
  tiny: 100,
} as const;

function cpuElapsedMs(start: CpuStart): number {
  const usage = process.threadCpuUsage(start);
  return (usage.user + usage.system) / 1000;
}

function mkdir(root: string, relativePath: string): void {
  mkdirSync(join(root, relativePath), { recursive: true });
}

function readJsonReport(relativePath: string) {
  return Schema.decodeUnknownEffect(
    Schema.fromJsonString(ReportSchema),
  )(readFileSync(relativePath, "utf8"));
}

function startCpu(): CpuStart {
  return process.threadCpuUsage();
}

function tempFilesUnder(root: string): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { encoding: "utf8", recursive: true }).filter((name) =>
    name.includes(".tmp"),
  );
}

function tempRepo(name = "sample-app"): string {
  const parent = mkdtempSync(join(tmpdir(), "audit-ui-test-"));
  tempRoots.push(parent);
  const root = join(parent, name);
  mkdirSync(root, { recursive: true });
  return root;
}

function writeConfig(root: string, content = defaultConfig()): void {
  writeFile(root, "docs/agents/ui-audit.md", content);
}

function writeFile(root: string, relativePath: string, content: string): void {
  const full = join(root, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

describe("audit-ui CLI args and config", () => {
  it.effect("parses valid args and rejects invalid args", () =>
    Effect.gen(function* () {
      expect(yield* parseAuditUiArgs([])).toEqual({
        config: undefined,
        help: false,
        root: undefined,
        write: false,
      });
      const rootEquals = yield* parseAuditUiArgs(["--root=/tmp/repo"]);
      expect(rootEquals.root).toBe("/tmp/repo");
      const parsed = yield* parseAuditUiArgs([
        "--root",
        "/tmp/repo",
        "--config=cfg.md",
        "--write",
      ]);
      expect(parsed).toEqual({
        config: "cfg.md",
        help: false,
        root: "/tmp/repo",
        write: true,
      });
      const help = yield* parseAuditUiArgs(["-h"]);
      expect(help.help).toBe(true);
      for (const bad of [
        ["--root"],
        ["--root", ""],
        ["--root="],
        ["--root", "a", "--root", "b"],
        ["--config"],
        ["--config", ""],
        ["--config="],
        ["--config", "a", "--config", "b"],
        ["--wat"],
      ]) {
        const error = yield* Effect.flip(parseAuditUiArgs(bad));
        expect(error).toBeInstanceOf(CliError);
      }
    }),
  );

  it.effect("parses config defaults and matches globs", () =>
    Effect.gen(function* () {
      const config = yield* parseUiAuditConfig(
        configFrontmatter("schemaVersion: 1"),
      );
      expect(config.sources).toEqual(["**/*.{ts,tsx,js,jsx,vue}"]);
      expect(config.states).toEqual(["loading", "empty", "error", "disabled", "pending"]);
      expect(config.guardrails).toEqual(["type-assertions", "try-catch"]);
      expect(matchesUiGlob("Button.stories.tsx", "**/*.stories.tsx")).toBe(true);
      expect(matchesUiGlob("src/Button.stories.tsx", "**/*.stories.tsx")).toBe(true);
      expect(matchesUiGlob("src/App.vue", "src/**/*.vue")).toBe(true);
      expect(matchesUiGlob("src/nested/App.vue", "src/**/*.vue")).toBe(true);
      expect(matchesUiGlob("a.ts", "**/*.{ts,tsx}")).toBe(true);
      expect(matchesUiGlob("a.vue", "**/*.{ts,tsx}")).toBe(false);
      expect(matchesUiGlob("site/dist/a.js", "site/dist/**")).toBe(true);
    }),
  );

  it.effect("rejects invalid whole configs and validates module grammar", () =>
    Effect.gen(function* () {
      const invalid = [
        { expected: "missing YAML frontmatter block delimited by ---", raw: "no frontmatter" },
        {
          expected: "invalid config YAML: malformed frontmatter",
          raw: configFrontmatter("schemaVersion: 1\nsources: ["),
        },
        {
          expected: "config frontmatter must be a mapping",
          raw: configFrontmatter("- a"),
        },
        {
          expected: "schemaVersion must be 1",
          raw: configFrontmatter("schemaVersion: 2"),
        },
        {
          expected: "unknown config key",
          raw: configFrontmatter("schemaVersion: 1\nextra: true"),
        },
        {
          expected: "unknown config key",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  extra: []"),
        },
        {
          expected: "sources must be a string array",
          raw: configFrontmatter("schemaVersion: 1\nsources: nope"),
        },
        {
          expected: "sources contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nsources:\n  - ''"),
        },
        {
          expected: "states contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nstates:\n  - '   '"),
        },
        {
          expected: "guardrails contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nguardrails:\n  - other"),
        },
        {
          expected: "primitives must be an object",
          raw: configFrontmatter("schemaVersion: 1\nprimitives: nope"),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - '/abs'"),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - '../x'"),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - './../x'"),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - 'bad value'"),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - \"bad\u0000x\""),
        },
        {
          expected: "primitives.imports contains an invalid entry",
          raw: configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - 'a\\\\b'"),
        },
      ];
      for (const item of invalid) {
        const error = yield* Effect.flip(parseUiAuditConfig(item.raw));
        expect(error).toBeInstanceOf(CliError);
        expect(error.message).toBe(item.expected);
      }
      for (const spec of ["./shared", "~/components", "@scope/ui", "pkg/subpath"]) {
        const config = yield* parseUiAuditConfig(
          configFrontmatter(
            `schemaVersion: 1\nprimitives:\n  imports:\n    - '${spec}'`,
          ),
        );
        expect(config.primitives.imports).toEqual([spec]);
      }
      for (const spec of ["/abs", "../x", "./../x", ".", "..", "a b", "a\\\\b"]) {
        const error = yield* Effect.flip(
          parseUiAuditConfig(
            configFrontmatter(
              `schemaVersion: 1\nprimitives:\n  imports:\n    - '${spec}'`,
            ),
          ),
        );
        expect(error).toBeInstanceOf(CliError);
        expect(error.message).toBe("primitives.imports contains an invalid entry");
      }
      for (const spec of ["/abs", "../x", "./../x", "a\\\\b"]) {
        const error = yield* Effect.flip(
          parseUiAuditConfig(
            configFrontmatter(
              `schemaVersion: 1\nsources:\n  - '${spec}'`,
            ),
          ),
        );
        expect(error).toBeInstanceOf(CliError);
        expect(error.message).toBe("sources contains an invalid entry");
      }
    }),
  );

  it.effect("handles missing, invalid, and non-regular default config", () =>
    Effect.gen(function* () {
      const missingRoot = tempRepo("missing-config");
      writeFile(missingRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const missing = yield* live(
        auditUi({ root: missingRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(missing.outcome).toBe("partial");
      expect(missing.recommendation).toBe("revise");
      const missingPathsEvidence =
        "primitives.paths missing: missing config file. Add or fix docs/agents/ui-audit.md.";
      const missingImportsEvidence =
        "primitives.imports missing: missing config file. Add or fix docs/agents/ui-audit.md.";
      expect(missing.checks).toEqual([
        {
          evidence: "files=1; sources=1; primitives=0; stories=0",
          id: "inventory",
          status: "pass",
        },
        {
          evidence:
            "missing docs/agents/ui-audit.md. Add docs/agents/ui-audit.md to enable primitive, story, and override checks.",
          id: "config",
          status: "not_run",
        },
        { evidence: missingPathsEvidence, id: "primitives", status: "not_run" },
        { evidence: missingImportsEvidence, id: "primitive-imports", status: "not_run" },
        { evidence: missingPathsEvidence, id: "stories", status: "not_run" },
        {
          evidence: "raw colors=0; arbitrary=0; inline=0",
          id: "tokens",
          status: "pass",
        },
        { evidence: missingPathsEvidence, id: "overrides", status: "not_run" },
        {
          evidence: "type assertions=0; try blocks=0",
          id: "guardrails",
          status: "pass",
        },
        { evidence: "files read safely", id: "evidence", status: "pass" },
      ]);
      expect(missing.metrics["ui.raw_controls"]).toBe(0);
      expect(missing.humanReview).toEqual({
        reasons: ["config-missing", "partial-scan"],
        required: true,
      });
      yield* decodeReport(missing);

      const invalidRoot = tempRepo("invalid-config");
      writeConfig(invalidRoot, "not yaml frontmatter");
      writeFile(invalidRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const invalid = yield* live(
        auditUi({ root: invalidRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(invalid.outcome).toBe("partial");
      expect(invalid.recommendation).toBe("revise");
      const invalidPathsEvidence =
        "primitives.paths missing: invalid config file. Add or fix docs/agents/ui-audit.md.";
      const invalidImportsEvidence =
        "primitives.imports missing: invalid config file. Add or fix docs/agents/ui-audit.md.";
      expect(invalid.checks).toEqual([
        {
          evidence: "files=1; sources=1; primitives=0; stories=0",
          id: "inventory",
          status: "pass",
        },
        {
          evidence: "invalid config: missing YAML frontmatter block delimited by ---",
          id: "config",
          status: "fail",
        },
        { evidence: invalidPathsEvidence, id: "primitives", status: "not_run" },
        { evidence: invalidImportsEvidence, id: "primitive-imports", status: "not_run" },
        { evidence: invalidPathsEvidence, id: "stories", status: "not_run" },
        {
          evidence: "raw colors=0; arbitrary=0; inline=0",
          id: "tokens",
          status: "pass",
        },
        { evidence: invalidPathsEvidence, id: "overrides", status: "not_run" },
        {
          evidence: "type assertions=0; try blocks=0",
          id: "guardrails",
          status: "pass",
        },
        { evidence: "files read safely", id: "evidence", status: "pass" },
      ]);
      expect(invalid.findings).toEqual([
        {
          evidence:
            "config=docs/agents/ui-audit.md; error=missing YAML frontmatter block delimited by ---",
          id: "F1",
          location: "docs/agents/ui-audit.md",
          severity: "medium",
          summary:
            "ui/config: Invalid config at docs/agents/ui-audit.md: missing YAML frontmatter block delimited by ---. Fix docs/agents/ui-audit.md and rerun.",
        },
      ]);
      expect(invalid.humanReview.reasons).toEqual(["config-error", "partial-scan"]);

      const directoryRoot = tempRepo("directory-config");
      mkdir(directoryRoot, "docs/agents/ui-audit.md");
      writeFile(directoryRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const directory = yield* live(
        auditUi({ root: directoryRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(directory.outcome).toBe("partial");
      expect(findCheck(directory, "config")).toEqual({
        evidence: "invalid config: config path is not a regular file",
        id: "config",
        status: "fail",
      });
      expect(directory.findings).toEqual([
        {
          evidence:
            "config=docs/agents/ui-audit.md; error=config path is not a regular file",
          id: "F1",
          location: "docs/agents/ui-audit.md",
          severity: "medium",
          summary:
            "ui/config: Invalid config at docs/agents/ui-audit.md: config path is not a regular file. Fix docs/agents/ui-audit.md and rerun.",
        },
      ]);
      expect(findCheck(directory, "tokens")?.status).toBe("pass");
      expect(findCheck(directory, "guardrails")?.status).toBe("pass");
      expect(directory.humanReview.reasons).toEqual(["config-error", "partial-scan"]);
    }),
  );

  it.effect("blocks explicit config path and content errors with exact evidence", () =>
    Effect.gen(function* () {
      const root = tempRepo("explicit-config");
      writeConfig(root);
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(root, "bad-config.md", "not yaml");

      const assertBlockedMetrics = (
        metrics: Record<string, number>,
        expectedCounts: Record<string, number>,
      ) => {
        const reportKeys = new Set([
          "ui.checks_failed",
          "ui.checks_not_run",
          "ui.checks_total",
          "ui.findings_high_critical",
          "ui.findings_low",
          "ui.findings_medium",
          "ui.findings_total",
        ]);
        for (const [key, value] of Object.entries(metrics)) {
          if (reportKeys.has(key)) {
            expect(value, key).toBe(expectedCounts[key] ?? 0);
          } else {
            expect(value, key).toBe(0);
          }
        }
      };
      const pathErrors = [
        {
          configEvidence: "config path error: config path is not a readable regular file",
          path: "missing.md",
          reason: "config-path-unsafe",
        },
        {
          configEvidence: "config path error: config path is invalid",
          path: "/etc/passwd",
          reason: "config-path-unsafe",
        },
        {
          configEvidence: "config path error: config path contains an invalid segment",
          path: "../outside.md",
          reason: "config-path-unsafe",
        },
      ];
      for (const item of pathErrors) {
        const result = yield* live(
          auditUi({
            configPath: item.path,
            root,
            skillVersion: "sha256:test",
            today: "2026-12-31",
            write: true,
          }),
        );
        expect(result.outcome).toBe("blocked");
        expect(result.recommendation).toBe("escalate");
        expect(result.blockedReason).toBe(item.reason);
        const expectedChecks = auditUiCheckIds.map((id) =>
          id === "config"
            ? { evidence: item.configEvidence, id, status: "not_run" }
            : { evidence: `blocked scan: ${item.reason}`, id, status: "not_run" },
        );
        expect(result.checks).toEqual(expectedChecks);
        expect(findCheck(result, "config")?.status).toBe("not_run");
        expect(findCheck(result, "inventory")).toEqual({
          evidence: `blocked scan: ${item.reason}`,
          id: "inventory",
          status: "not_run",
        });
        expect(findCheck(result, "evidence")).toEqual({
          evidence: `blocked scan: ${item.reason}`,
          id: "evidence",
          status: "not_run",
        });
        expect(result.findings).toEqual([]);
        expect(result.metrics["ui.raw_controls"]).toBe(0);
        expect(result.metrics["ui.checks_total"]).toBe(9);
        expect(result.metrics["ui.checks_not_run"]).toBe(9);
        assertBlockedMetrics(result.metrics, {
          "ui.checks_not_run": 9,
          "ui.checks_total": 9,
        });
        expect(result.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);
        expect(result.auditPath).toContain("docs/audits/2026-12-31-ui-");
        expect(result.reportPath).toBeDefined();
        expect(existsSync(join(root, result.auditPath ?? ""))).toBe(true);
        expect(existsSync(join(root, result.reportPath ?? ""))).toBe(true);
        const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
        expect(audit).toContain("status: draft");
        expect(audit).toContain(`Config: ${item.path} (status: not_run)`);
        expect(audit).toContain(`Remediation: ${findCheck(result, "config")?.evidence ?? ""}`);
        const report = yield* readJsonReport(join(root, result.reportPath ?? ""));
        expect(report.outcome).toBe("blocked");
        expect(report.checks).toEqual(expectedChecks);
        assertBlockedMetrics(report.metrics, {
          "ui.checks_not_run": 9,
          "ui.checks_total": 9,
        });
        expect(report.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);
      }

      const contentRoot = tempRepo("explicit-content");
      writeConfig(contentRoot);
      writeFile(contentRoot, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(contentRoot, "bad-config.md", "not yaml");
      const content = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root: contentRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: false,
        }),
      );
      const expectedContentChecks = auditUiCheckIds.map((id) =>
        id === "config"
          ? {
              evidence: "invalid config: missing YAML frontmatter block delimited by ---",
              id,
              status: "fail",
            }
          : { evidence: "blocked scan: config-content-invalid", id, status: "not_run" },
      );
      const assertContentMetrics = (metrics: Record<string, number>) => {
        expect(metrics["ui.checks_total"]).toBe(9);
        expect(metrics["ui.checks_failed"]).toBe(1);
        expect(metrics["ui.checks_not_run"]).toBe(8);
        expect(metrics["ui.findings_total"]).toBe(1);
        expect(metrics["ui.findings_medium"]).toBe(1);
        assertBlockedMetrics(metrics, {
          "ui.checks_failed": 1,
          "ui.checks_not_run": 8,
          "ui.checks_total": 9,
          "ui.findings_medium": 1,
          "ui.findings_total": 1,
        });
      };
      expect(content.outcome).toBe("blocked");
      expect(content.blockedReason).toBe("config-content-invalid");
      expect(content.auditPath).toBeUndefined();
      expect(content.reportPath).toBeUndefined();
      expect(content.subject).toBe("docs/audits/2026-12-31-ui-explicit-content.md");
      expect(existsSync(join(contentRoot, "docs/audits"))).toBe(false);
      expect(existsSync(join(contentRoot, "docs/reports"))).toBe(false);
      expect(content.checks).toEqual(expectedContentChecks);
      assertContentMetrics(content.metrics);
      expect(findCheck(content, "config")).toEqual({
        evidence: "invalid config: missing YAML frontmatter block delimited by ---",
        id: "config",
        status: "fail",
      });
      expect(content.findings).toEqual([
        {
          evidence:
            "config=bad-config.md; error=missing YAML frontmatter block delimited by ---",
          id: "F1",
          location: "bad-config.md",
          severity: "medium",
          summary:
            "ui/config: Invalid config at bad-config.md: missing YAML frontmatter block delimited by ---. Fix bad-config.md and rerun.",
        },
      ]);
      expect(findCheck(content, "inventory")?.evidence).toBe(
        "blocked scan: config-content-invalid",
      );
      expect(content.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);

      const contentWriteRoot = tempRepo("explicit-content-write");
      writeConfig(contentWriteRoot);
      writeFile(contentWriteRoot, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(contentWriteRoot, "bad-config.md", "not yaml");
      const contentWrite = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root: contentWriteRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(contentWrite.outcome).toBe("blocked");
      expect(contentWrite.blockedReason).toBe("config-content-invalid");
      expect(contentWrite.auditPath).toBe(
        "docs/audits/2026-12-31-ui-explicit-content-write.md",
      );
      expect(contentWrite.reportPath).toBe(
        "docs/reports/audit-ui-2026-12-31-ui-explicit-content-write.report.json",
      );
      expect(contentWrite.checks).toEqual(expectedContentChecks);
      assertContentMetrics(contentWrite.metrics);
      const contentWriteReport = yield* readJsonReport(
        join(contentWriteRoot, contentWrite.reportPath ?? ""),
      );
      expect(contentWriteReport.outcome).toBe("blocked");
      expect(contentWriteReport.checks).toEqual(expectedContentChecks);
      assertContentMetrics(contentWriteReport.metrics);
      expect(contentWriteReport.humanReview.reasons).toEqual([
        "blocked-scan",
        "config-error",
      ]);
      const contentWriteAudit = readFileSync(
        join(contentWriteRoot, contentWrite.auditPath ?? ""),
        "utf8",
      );
      expect(contentWriteAudit).toContain("status: draft");
      expect(contentWriteAudit).toContain("Config: bad-config.md (status: fail)");
      expect(contentWriteAudit).toContain(
        "Remediation: invalid config: missing YAML frontmatter block delimited by ---",
      );

      const symlinkRoot = tempRepo("config-symlink");
      writeConfig(symlinkRoot);
      writeFile(symlinkRoot, "real-config.md", defaultConfig());
      symlinkSync(join(symlinkRoot, "real-config.md"), join(symlinkRoot, "linked-config.md"));
      writeFile(symlinkRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const symlink = yield* live(
        auditUi({
          configPath: "linked-config.md",
          root: symlinkRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
        }),
      );
      expect(symlink.outcome).toBe("blocked");
      expect(symlink.blockedReason).toBe("config-path-unsafe");

      const unsafeOutRoot = tempRepo("config-unsafe-out");
      writeConfig(unsafeOutRoot);
      writeFile(unsafeOutRoot, "bad-config.md", "not yaml");
      mkdir(unsafeOutRoot, "docs");
      const outside = tempRepo("outside");
      symlinkSync(outside, join(unsafeOutRoot, "docs/audits"));
      const combined = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root: unsafeOutRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(combined.outcome).toBe("blocked");
      expect(combined.blockedReason).toBe("config-content-invalid");
      expect(combined.auditPath).toBeUndefined();
      expect(readdirSync(outside)).toEqual([]);
      expect(combined.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);
    }),
  );
});

describe("audit-ui scan metrics and findings", () => {
  it.effect("scans a healthy TSX repo and writes valid artifacts", () =>
    Effect.gen(function* () {
      const root = tempRepo("sample-app");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(result.outcome).toBe("pass");
      expect(result.recommendation).toBe("proceed");
      expect(result.humanReview).toEqual({ reasons: [], required: false });
      expect(result.checks.map((check) => check.status)).toEqual(Array(9).fill("pass"));
      expect(result.metrics["ui.primitive_imports"]).toBe(1);
      expect(result.metrics["ui.story_coverage"]).toBe(100);
      expect(result.metrics["ui.state_coverage"]).toBe(100);
      expect(result.metrics["ui.raw_controls"]).toBe(0);
      expect(result.findings).toEqual([]);
      expect(result.subject).toBe(result.auditPath);
      expect(result.auditPath).toBe("docs/audits/2026-12-31-ui-sample-app.md");
      expect(result.reportPath).toBe(
        "docs/reports/audit-ui-2026-12-31-ui-sample-app.report.json",
      );
      const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
      expect(audit).toContain("status: active");
      expect(audit).toContain("## Findings\n\nNo findings.");
      yield* readJsonReport(join(root, result.reportPath ?? ""));
      yield* decodeReport(result);
    }),
  );

  it.effect("reports TSX controls, imports, tokens, and guardrails without alias false positives", () =>
    Effect.gen(function* () {
      const root = tempRepo("tsx-scan");
      writeConfig(root);
      componentWithStory(root);
      writeFile(
        root,
        "src/App.tsx",
        [
          "import { ref as x } from 'vue';",
          "import * as ns from 'ns';",
          "import { Button } from '@app/ui';",
          "export { a as b };",
          "const raw = value as Foo;",
          "export const config = raw as Config;",
          "const ok = value as const;",
          "const fake = '<button>';",
          "// <input>",
          "function run() {",
          "  try { doThing(); } catch (error) { return error; }",
          "}",
          "export const App = () => (",
          "  <div className=\"bg-[#ffffff] text-[13px]\" style={{ color: '#fff' }}>",
          "    <button>Go</button><input /><select /><textarea /><label>Name</label>",
          "  </div>",
          ");",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("pass");
      expect(result.metrics["ui.raw_controls"]).toBe(5);
      expect(result.metrics["ui.primitive_imports"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(2);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(2);
      expect(result.metrics["ui.inline_styles"]).toBe(1);
      expect(result.metrics["ui.style_drift_total"]).toBe(5);
      expect(result.metrics["ui.type_assertions"]).toBe(2);
      expect(result.metrics["ui.try_catch_blocks"]).toBe(1);
      for (const rule of [
        "ui/raw-control",
        "ui/token-color",
        "ui/arbitrary-value",
        "ui/inline-style",
        "ui/type-assertion",
        "ui/try-catch",
      ]) {
        expect(hasRule(result, rule)).toBe(true);
      }
      expect(result.findings.some((finding) => finding.summary.startsWith("ui/raw-control: 5 "))).toBe(true);
      expect(result.checks.every((check) => check.status === "pass")).toBe(true);
      yield* decodeReport(result);
    }),
  );

  it.effect("matches story coverage, duplicates, unmatched stories, and states", () =>
    Effect.gen(function* () {
      const root = tempRepo("stories");
      writeConfig(root);
      writeFile(root, "src/components/a/Button.tsx", "export interface ButtonProps { disabled?: boolean }\n");
      writeFile(root, "src/components/b/Button.tsx", "export interface ButtonProps { disabled?: boolean }\n");
      writeFile(root, "src/components/Card/index.tsx", "export const Card = () => <div />;\n");
      writeFile(
        root,
        "src/components/a/Button.stories.tsx",
        "export const loading = {}; // empty error disabled pending are not here\n",
      );
      writeFile(root, "src/components/a/Button.story.tsx", "export const empty = {};\n");
      writeFile(root, "src/components/Orphan.stories.tsx", "export const orphan = {};\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("pass");
      expect(result.metrics["ui.primitive_files"]).toBe(3);
      expect(result.metrics["ui.components"]).toBe(2);
      expect(result.metrics["ui.duplicate_component_names"]).toBe(1);
      expect(result.metrics["ui.story_components"]).toBe(1);
      expect(result.metrics["ui.ambiguous_story_components"]).toBe(1);
      expect(result.metrics["ui.unmatched_stories"]).toBe(1);
      expect(result.metrics["ui.story_coverage"]).toBe(50);
      expect(result.metrics["ui.state_coverage"]).toBe(20);
      const storiesCheck = findCheck(result, "stories");
      expect(storiesCheck?.evidence).toContain("src/components/Orphan.stories.tsx");
      const missingStory = result.findings.find((f) =>
        f.summary.startsWith("ui/missing-story: Component card "),
      );
      expect(missingStory?.location).toBe("src/components/Card/index.tsx");
      const missingState = result.findings.find((f) =>
        f.summary.startsWith("ui/missing-state: Component button "),
      );
      expect(missingState?.location).toBe("src/components/a/Button.tsx");
      expect(missingState?.evidence).toContain("src/components/b/Button.tsx");
      expect(missingState?.evidence).toContain("missing states: error, disabled, pending");
      const sortedIds = result.findings.map((f) => f.id);
      expect(sortedIds).toEqual(["F1", "F2", "F3"]);
      yield* decodeReport(result);
    }),
  );

  it.effect("classifies override props, escape hatches, and semantic booleans", () =>
    Effect.gen(function* () {
      const root = tempRepo("props");
      writeConfig(root);
      writeFile(
        root,
        "src/components/Button.tsx",
        [
          "export interface ButtonProps {",
          "  disabled?: boolean;",
          "  showFooter?: boolean;",
          "  headerProps?: unknown;",
          "  renderIcon?: unknown;",
          "  className?: string;",
          "}",
          "export function Button({ disabled }: ButtonProps) {",
          "  return <div>{String(disabled)}</div>;",
          "}",
        ].join("\n"),
      );
      componentWithStory(root, "Other");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(3);
      expect(result.metrics["ui.primitive_override_props"]).toBe(3);
      expect(result.metrics["ui.primitive_class_escape_hatches"]).toBe(1);
      expect(hasRule(result, "ui/override-prop")).toBe(true);
      expect(hasRule(result, "ui/class-escape-hatch")).toBe(true);
      const override = result.findings.find((f) => f.summary.startsWith("ui/override-prop: "));
      expect(override?.severity).toBe("low");
    }),
  );

  it.effect("scans Vue SFC template and script prop forms", () =>
    Effect.gen(function* () {
      const root = tempRepo("vue");
      writeConfig(root);
      writeFile(
        root,
        "src/components/Panel.vue",
        [
          "<script setup lang=\"ts\">",
          "import { ref as stateRef } from 'vue';",
          "import { Panel as LocalPanel } from '@app/ui';",
          "export const thing = value as Thing;",
          "export { a as b };",
          "const ok = value as const;",
          "interface Props { disabled?: boolean; showHeader?: boolean; className?: string }",
          "const props = withDefaults(defineProps<Props>(), { disabled: false });",
          "const props2 = defineProps({ loading: { type: Boolean }, title: String });",
          "const props3 = defineProps<{ open?: boolean }>();",
          "const props4 = defineProps(['footerProps', 'class']);",
          "defineProps<UnknownProps>();",
          "</script>",
          "<template>",
          "  <div>Panel</div>",
          "</template>",
        ].join("\n"),
      );
      writeFile(
        root,
        "src/Page.vue",
        [
          "<script setup lang=\"ts\">",
          "import { ref as stateRef } from 'vue';",
          "</script>",
          "<template>",
          "  <div class=\"bg-[#fff]\" style=\"color: #000\">",
          "    <button @click=\"stateRef\">Go</button>",
          "  </div>",
          "</template>",
        ].join("\n"),
      );
      writeFile(
        root,
        "src/components/Panel.stories.ts",
        "export const loading = {}; export const empty = {}; export const error = {}; export const disabled = {}; export const pending = {};\n",
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(2);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(result.metrics["ui.inline_styles"]).toBe(1);
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.primitive_imports"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(4);
      expect(result.metrics["ui.primitive_override_props"]).toBe(2);
      expect(result.metrics["ui.primitive_class_escape_hatches"]).toBe(2);
      expect(result.assumptions).toEqual([
        {
          impact: "low",
          text: "Unresolved Vue prop type UnknownProps in src/components/Panel.vue",
        },
      ]);
      expect(result.metrics["ui.story_coverage"]).toBe(100);
      expect(hasRule(result, "ui/type-assertion")).toBe(true);
      const assertionFindings = result.findings.filter((finding) =>
        finding.summary.startsWith("ui/type-assertion:"),
      );
      expect(assertionFindings).toHaveLength(1);
      expect(assertionFindings[0]?.location).toBe("src/components/Panel.vue");
      expect(assertionFindings[0]?.evidence).toBe("src/components/Panel.vue:4; count=1");
    }),
  );

  it.effect("handles partial primitive config and guardrail subsets", () =>
    Effect.gen(function* () {
      const pathsOnly = tempRepo("paths-only");
      writeConfig(
        pathsOnly,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.tsx']",
            "primitives:",
            "  paths: ['src/components/**/*.tsx']",
          ].join("\n"),
        ),
      );
      componentWithStory(pathsOnly);
      writeFile(pathsOnly, "src/App.tsx", "export const App = () => <button>Go</button>;\n");
      const first = yield* live(
        auditUi({ root: pathsOnly, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(first.outcome).toBe("partial");
      expect(findCheck(first, "primitives")?.status).toBe("pass");
      expect(findCheck(first, "primitive-imports")?.status).toBe("not_run");
      expect(findCheck(first, "primitive-imports")?.evidence).toBe(
        "primitives.imports missing: not configured. Add or fix docs/agents/ui-audit.md.",
      );
      expect(first.metrics["ui.primitive_imports"]).toBe(0);
      expect(findCheck(first, "stories")?.status).toBe("pass");
      expect(findCheck(first, "overrides")?.status).toBe("pass");

      const importsOnly = tempRepo("imports-only");
      writeConfig(
        importsOnly,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.tsx']",
            "primitives:",
            "  imports: ['@app/ui']",
          ].join("\n"),
        ),
      );
      writeFile(importsOnly, "src/App.tsx", "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n");
      const second = yield* live(
        auditUi({ root: importsOnly, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(second.outcome).toBe("partial");
      expect(findCheck(second, "primitive-imports")?.status).toBe("pass");
      expect(second.metrics["ui.primitive_imports"]).toBe(1);
      expect(findCheck(second, "primitives")?.status).toBe("not_run");
      expect(findCheck(second, "stories")?.status).toBe("not_run");
      expect(findCheck(second, "overrides")?.status).toBe("not_run");
      expect(second.metrics["ui.raw_controls"]).toBe(0);

      const subset = tempRepo("subset");
      writeConfig(
        subset,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.ts']",
            "guardrails: ['type-assertions']",
          ].join("\n"),
        ),
      );
      writeFile(subset, "src/App.ts", "const x = y as Foo; try { f(); } catch (e) { return e; }\n");
      const third = yield* live(
        auditUi({ root: subset, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(third.metrics["ui.type_assertions"]).toBe(1);
      expect(third.metrics["ui.try_catch_blocks"]).toBe(0);
      expect(hasRule(third, "ui/type-assertion")).toBe(true);
      expect(hasRule(third, "ui/try-catch")).toBe(false);
      expect(findCheck(third, "guardrails")?.status).toBe("pass");
    }),
  );

  it.effect("records evidence gaps for escaping symlinks and unreadable files", () =>
    Effect.gen(function* () {
      const root = tempRepo("evidence");
      writeConfig(root);
      componentWithStory(root);
      const outside = tempRepo("secret");
      writeFile(outside, "secret.txt", "sk-test-secret-value");
      symlinkSync(join(outside, "secret.txt"), join(root, "src/escape.ts"));
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("partial");
      expect(result.metrics["ui.symlinks_skipped"]).toBe(1);
      expect(findCheck(result, "evidence")?.status).toBe("fail");
      expect(hasRule(result, "ui/evidence-gap")).toBe(true);
      expect(result.humanReview.reasons).toEqual(["evidence-gap", "partial-scan"]);
      expect(JSON.stringify(result)).not.toContain("sk-test-secret-value");
      yield* decodeReport(result);
    }),
  );

  it.effect("retains completed scan metrics on unsafe output and suffixes collisions", () =>
    Effect.gen(function* () {
      const root = tempRepo("output");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n");
      const first = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(first.outcome).toBe("pass");
      const second = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(second.auditPath).toBe("docs/audits/2026-12-31-ui-output-2.md");
      expect(second.reportPath).toBe(
        "docs/reports/audit-ui-2026-12-31-ui-output-2.report.json",
      );
      expect(second.subject).toBe(second.auditPath);
      expect(readFileSync(join(root, "docs/audits/2026-12-31-ui-output.md"), "utf8")).toContain(
        "UI health audit",
      );

      const unsafeRoot = tempRepo("unsafe");
      writeConfig(unsafeRoot);
      componentWithStory(unsafeRoot);
      writeFile(unsafeRoot, "src/App.tsx", "export const App = () => <button>Go</button>;\n");
      mkdir(unsafeRoot, "docs");
      const outside = tempRepo("outside-out");
      symlinkSync(outside, join(unsafeRoot, "docs/audits"));
      const unsafe = yield* live(
        auditUi({ root: unsafeRoot, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(unsafe.outcome).toBe("blocked");
      expect(unsafe.blockedReason).toBe("output-containment-failed");
      expect(unsafe.auditPath).toBeUndefined();
      expect(unsafe.reportPath).toBeUndefined();
      expect(unsafe.metrics["ui.raw_controls"]).toBe(1);
      expect(findCheck(unsafe, "primitives")?.status).toBe("pass");
      expect(unsafe.humanReview).toEqual({ reasons: ["blocked-scan"], required: true });
      expect(readdirSync(outside)).toEqual([]);
      yield* decodeReport(unsafe);
    }),
  );

  it.effect("redacts secret-like source values and truncates nothing into outputs", () =>
    Effect.gen(function* () {
      const root = tempRepo("secret-redaction");
      writeConfig(root);
      componentWithStory(root);
      writeFile(
        root,
        "src/App.tsx",
        "const apiKey = 'sk-test-secret-value';\nconst cast = apiKey as Foo;\nexport const App = () => <button>{apiKey}</button>;\n",
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      const serialized = JSON.stringify(result);
      const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
      const report = readFileSync(join(root, result.reportPath ?? ""), "utf8");
      for (const text of [serialized, audit, report]) {
        expect(text).not.toContain("sk-test-secret-value");
      }
      expect(result.findings.some((f) => f.evidence.includes("src/App.tsx"))).toBe(true);
    }),
  );

  it.effect("blocks missing roots and keeps blocked result shape", () =>
    Effect.gen(function* () {
      const root = join(tempRepo("missing-root"), "does-not-exist");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("blocked");
      expect(result.recommendation).toBe("escalate");
      expect(result.blockedReason).toBe("root-missing-or-unreadable");
      expect(result.subject).toBe("docs/audits/2026-12-31-ui-does-not-exist.md");
      expect(result.checks).toHaveLength(9);
      expect(
        result.checks.every(
          (check) =>
            check.status === "not_run" &&
            check.evidence === "blocked scan: root-missing-or-unreadable",
        ),
      ).toBe(true);
      expect(result.findings).toEqual([]);
      expect(result.metrics["ui.files_scanned"]).toBe(0);
      expect(result.humanReview).toEqual({ reasons: ["blocked-scan"], required: true });
      expect(result.uncertainty).toEqual({
        basis:
          "Static scan blocked: root-missing-or-unreadable; static heuristics may miss or misclassify syntax.",
        calibration: "uncalibrated",
        level: "high",
      });
      yield* decodeReport(result);

      const parent = tempRepo("file-root-parent");
      const fileRoot = join(parent, "file-root");
      writeFileSync(fileRoot, "not a directory", "utf8");
      const fileResult = yield* live(
        auditUi({ root: fileRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(fileResult.outcome).toBe("blocked");
      expect(fileResult.blockedReason).toBe("root-missing-or-unreadable");
      expect(fileResult.subject).toBe("docs/audits/2026-12-31-ui-file-root.md");
      expect(
        fileResult.checks.every(
          (check) =>
            check.status === "not_run" &&
            check.evidence === "blocked scan: root-missing-or-unreadable",
        ),
      ).toBe(true);
      expect(fileResult.humanReview).toEqual({
        reasons: ["blocked-scan"],
        required: true,
      });
      yield* decodeReport(fileResult);
    }),
  );
});

describe("audit-ui contract checks", () => {
  it.effect("sorted finding rule ids and report key ordering", () =>
    Effect.gen(function* () {
      const root = tempRepo("sorted");
      writeConfig(root);
      writeFile(root, "src/App.tsx", "const x = y as Foo;\nexport const App = () => <button>Go</button>;\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(auditUiFindingRuleIds[0]).toBe("ui/config");
      expect(auditUiFindingRuleIds.at(-1)).toBe("ui/try-catch");
      const json = JSON.stringify(result);
      expect(json.indexOf('"assumptions"')).toBeLessThan(json.indexOf('"checks"'));
      expect(json.indexOf('"schemaVersion"')).toBeGreaterThan(json.indexOf('"outcome"'));
      expect(result.uncertainty.basis).toContain("static heuristics");
      yield* decodeReport(result);
    }),
  );

  it("uses per-thread CPU timing budgets without wall-clock assertions", () => {
    const testSource = readFileSync(
      join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.test.ts"),
      "utf8",
    );
    expect(testSource).toMatch(/^function startCpu\(\): CpuStart \{$/m);
    expect(testSource).toMatch(/^function cpuElapsedMs\(start: CpuStart\): number \{$/m);
    expect(testSource).toMatch(/^  const usage = process\.threadCpuUsage\(start\);$/m);
    expect(testSource).toMatch(/^const cpuBudgetMs = \{$/m);
    expect(testSource).not.toMatch(/Date\.now\(\)/);
  });
});

describe("audit-ui review regressions", () => {
  it.effect("blocks unreadable root and reports unreadable nested directories", () =>
    Effect.gen(function* () {
      const unreadableRoot = tempRepo("unreadable-root");
      writeConfig(unreadableRoot);
      writeFile(unreadableRoot, "src/App.tsx", "export const App = () => <div />;\n");
      chmodSync(unreadableRoot, 0o000);
      const blocked = yield* live(
        auditUi({ root: unreadableRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      chmodSync(unreadableRoot, 0o755);
      expect(blocked.outcome).toBe("blocked");
      expect(blocked.blockedReason).toBe("root-missing-or-unreadable");

      const nestedRoot = tempRepo("unreadable-nested");
      writeConfig(nestedRoot);
      writeFile(nestedRoot, "src/App.tsx", "export const App = () => <div />;\n");
      mkdir(nestedRoot, "src/locked");
      writeFile(nestedRoot, "src/locked/Hidden.ts", "export const x = 1;\n");
      chmodSync(join(nestedRoot, "src/locked"), 0o000);
      const partial = yield* live(
        auditUi({ root: nestedRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      chmodSync(join(nestedRoot, "src/locked"), 0o755);
      expect(partial.outcome).toBe("partial");
      expect(partial.metrics["ui.unreadable_files"]).toBeGreaterThan(0);
      expect(findCheck(partial, "evidence")?.status).toBe("fail");
    }),
  );

  it.effect("ignores strings for imports, props, styles, and assertions", () =>
    Effect.gen(function* () {
      const root = tempRepo("strings");
      writeConfig(root);
      componentWithStory(root);
      writeFile(
        root,
        "src/App.tsx",
        [
          "const fakeImport = 'import { X } from \"@app/ui\";';",
          "const fakeProps = 'interface FakeProps { showThing?: boolean }';",
          "const fakeStyle = 'className=\"bg-[#fff]\" style=\"color: #000\"';",
          "const fakeCast = 'const x = y as Foo;';",
          "export const App = () => <div>Don't</div>;",
          "export const Clean = () => <div className=\"bg-[#fff]\" />;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_imports"]).toBe(0);
      expect(result.metrics["ui.type_assertions"]).toBe(0);
      expect(result.metrics["ui.raw_color_literals"]).toBe(1);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(1);
    }),
  );

  it.effect("handles multiline aliases and export star assertions", () =>
    Effect.gen(function* () {
      const root = tempRepo("aliases");
      writeConfig(root);
      writeFile(
        root,
        "src/App.ts",
        [
          "import {",
          "  a as b,",
          "  c as d,",
          "} from 'pkg';",
          "export {",
          "  e as f,",
          "};",
          "export * as ns from 'pkg';",
          "const real = value as Foo;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(1);
    }),
  );

  it.effect("scans Vue directive bindings, nested templates, and script strings", () =>
    Effect.gen(function* () {
      const root = tempRepo("vue-regressions");
      writeConfig(
        root,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.{ts,tsx,vue}']",
            "primitives:",
            "  paths: ['src/primitives/**/*.vue']",
            "  imports: ['@app/ui']",
            "stories: ['src/primitives/**/*.stories.ts']",
          ].join("\n"),
        ),
      );
      writeFile(
        root,
        "src/components/Panel.vue",
        [
          "<script setup lang='ts'>",
          "const fake = 'defineProps({ fake: { type: Boolean } })';",
          "const fakeType = 'interface Props { fake?: boolean }';",
          "const real = value as Thing;",
          "</script>",
          "<script setup lang='ts'>",
          "const second = 1;",
          "</script>",
          "<template>",
          "  <div>",
          "    <template v-if='second'>",
          "      <button :class=\"active ? 'bg-[#fff]' : ''\" :style=\"'color: #000'\">Go</button>",
          "    </template>",
          "  </div>",
          "</template>",
        ].join("\n"),
      );
      writeFile(root, "src/components/Panel.stories.ts", "export const loading = {};\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(0);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(0);
      expect(result.metrics["ui.raw_color_literals"]).toBe(1);
      expect(result.metrics["ui.inline_styles"]).toBe(1);
      expect(result.metrics["ui.type_assertions"]).toBe(1);
    }),
  );

  it.effect("allows dot-relative explicit config paths", () =>
    Effect.gen(function* () {
      const root = tempRepo("dot-config");
      writeFile(root, "config.md", defaultConfig());
      writeFile(root, "src/App.ts", "export const App = () => <div />;\n");
      const result = yield* live(
        auditUi({
          configPath: "./config.md",
          root,
          skillVersion: "sha256:test",
          today: "2026-12-31",
        }),
      );
      expect(result.outcome).not.toBe("blocked");
      expect(findCheck(result, "config")?.status).toBe("pass");
    }),
  );

  it.effect("renders config path, status, and open questions for partial audits", () =>
    Effect.gen(function* () {
      const root = tempRepo("markdown-partial");
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
      expect(audit).toContain("Config: docs/agents/ui-audit.md (status: not_run)");
      expect(audit).toContain("Assumptions: None");
      expect(audit).toContain("Open questions: None");
      expect(audit).toContain("Remediation: missing docs/agents/ui-audit.md");
    }),
  );

  it.effect("runs the bundled CLI against a temp repo", () =>
    Effect.gen(function* () {
      const root = tempRepo("cli-sample");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n");
      const bundle = join(process.cwd(), "skills/sdlc/audit-ui/scripts/audit-ui.mjs");
      const run = spawnSync(process.execPath, [bundle, "--root", root, "--write"], { encoding: "utf8" });
      expect(run.status).toBe(0);
      expect(run.stderr).toBe("");
      expect(run.stdout).toContain('"outcome": "pass"');
      expect(run.stdout).toMatch(/"auditPath": "docs\/audits\/\d{4}-\d{2}-\d{2}-ui-cli-sample\.md"/);
    }),
  );

});

function liveWithFileSystem<A, E>(
  wrap: (fs: FileSystem.FileSystem) => FileSystem.FileSystem,
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return effect.pipe(
    Effect.updateService(FileSystem.FileSystem, wrap),
    Effect.provide(NodeServices.layer),
  );
}

describe("audit-ui bounded scanner regressions", () => {
  it.effect("counts only static class and style template values", () =>
    Effect.gen(function* () {
      const cases = [
        {
          expected: { arbitrary: 2, colors: 1, inline: 0 },
          id: "static-class-template",
          source: "export const A = () => <div className={`bg-[#fff] text-[13px]`} />;\n",
        },
        {
          expected: { arbitrary: 0, colors: 1, inline: 1 },
          id: "static-style-template",
          source: "export const A = () => <div style={`color: #fff`} />;\n",
        },
        {
          expected: { arbitrary: 0, colors: 0, inline: 1 },
          id: "dynamic-style-ternary",
          source: "export const A = () => <div style={cond ? \"#fff\" : \"#000\"} />;\n",
        },
        {
          expected: { arbitrary: 0, colors: 0, inline: 0 },
          id: "substituted-class-template",
          source: "export const A = () => <div className={`bg-[${expr}]`} />;\n",
        },
        {
          expected: { arbitrary: 0, colors: 0, inline: 1 },
          id: "substituted-style-template",
          source: "export const A = () => <div style={`color: ${expr}`} />;\n",
        },
        {
          expected: { arbitrary: 0, colors: 0, inline: 1 },
          id: "computed-style-key",
          source: 'export const A = () => <div style={{ [key]: "#fff" }} />;\n',
        },
        {
          expected: { arbitrary: 0, colors: 1, inline: 1 },
          id: "computed-style-key-mixed",
          source: 'export const A = () => <div style={{ color: "#fff", [key]: "#000" }} />;\n',
        },
      ];
      for (const item of cases) {
        const root = tempRepo(item.id);
        writeConfig(
          root,
          configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.tsx']"),
        );
        writeFile(root, "src/App.tsx", item.source);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.arbitrary_value_classes"], item.id).toBe(item.expected.arbitrary);
        expect(result.metrics["ui.raw_color_literals"], item.id).toBe(item.expected.colors);
        expect(result.metrics["ui.inline_styles"], item.id).toBe(item.expected.inline);
      }
    }),
  );

  it.effect("handles multiline aliases, property as, object keys, and from bindings", () =>
    Effect.gen(function* () {
      const root = tempRepo("aliases-imports");
      writeConfig(
        root,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.ts']",
            "primitives:",
            "  imports: ['@app/ui']",
          ].join("\n"),
        ),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "import { from as x } from '@app/ui';",
          "import from from '@app/ui';",
          "import Def, * as ns from '@app/ui/sub';",
          "import type { T } from '@app/ui';",
          "import { type U, V } from '@app/ui';",
          "import { ref as r } from 'vue';",
          "import",
          "  { keep as kept }",
          "from '@app/ui';",
          "export { alias as other };",
          "export {",
          "  one as two,",
          "};",
          "export",
          "* as namespaceExport from 'pkg';",
          "const prop = obj.as;",
          "const key = { as: 1 };",
          "const real = value as Foo;",
          "const ok = value as const;",
          "export const config = raw as Config;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(2);
      expect(result.metrics["ui.primitive_imports"]).toBe(6);
      expect(result.metrics["ui.primitive_import_files"]).toBe(1);
    }),
  );

  it.effect("maps Vue multi-script assertion lines to file lines", () =>
    Effect.gen(function* () {
      const root = tempRepo("vue-lines");
      writeConfig(
        root,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.vue']",
            "primitives:",
            "  paths: ['src/primitives/**/*.vue']",
          ].join("\n"),
        ),
      );
      writeFile(
        root,
        "src/components/Multi.vue",
        [
          "<script setup lang=\"ts\">",
          "const a = 1;",
          "</script>",
          "<script setup lang=\"ts\">",
          "const b = 2;",
          "const cast = value as Cool;",
          "</script>",
          "<template><div /></template>",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      const finding = result.findings.find((item) =>
        item.summary.startsWith("ui/type-assertion:"),
      );
      expect(finding?.evidence).toBe("src/components/Multi.vue:6; count=1");
    }),
  );

  it.effect("redacts unknown config key names at top level and under primitives", () =>
    Effect.gen(function* () {
      for (const [id, extra] of [
        ["top", "unknown-TOKEN-SECRET-TWO: 1"],
        ["primitives", "primitives:\n  secret-FIELD-VALUE: []"],
      ]) {
        const root = tempRepo(`config-key-${id}`);
        writeConfig(root, configFrontmatter(`schemaVersion: 1\n${extra}`));
        writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
        );
        expect(result.outcome).toBe("partial");
        expect(findCheck(result, "config")?.evidence).toBe("invalid config: unknown config key");
        const serialized = JSON.stringify(result);
        const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
        const report = readFileSync(join(root, result.reportPath ?? ""), "utf8");
        for (const text of [serialized, audit, report]) {
          expect(text).not.toContain("unknown-TOKEN-SECRET-TWO");
          expect(text).not.toContain("secret-FIELD-VALUE");
        }
      }
    }),
  );

  it("matches alternating-star globs in bounded time", () => {
    const pattern = `${"*a".repeat(12)}b`;
    const target = "a".repeat(30);
    const start = startCpu();
    expect(matchesUiGlob(target, pattern)).toBe(false);
    expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.light);
  });

  it.effect("accepts valid long config paths", () =>
    Effect.gen(function* () {
      const root = tempRepo("long-path");
      const longPath = `src/${"a".repeat(120)}/${"b".repeat(120)}/file.ts`;
      writeConfig(
        root,
        configFrontmatter(
          `schemaVersion: 1\nsources: ['${longPath}']\nprimitives:\n  paths: ['src/**/*.ts']\n  imports: ['@app/ui']`,
        ),
      );
      writeFile(root, longPath, "export const x = 1;\n");
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(findCheck(result, "config")?.status).toBe("pass");
      expect(result.metrics["ui.source_files"]).toBe(1);
      expect(result.outcome).toBe("pass");
    }),
  );

  it.effect("scans large type-assertion input within CPU budget", () =>
    Effect.gen(function* () {
      const root = tempRepo("perf-as");
      writeConfig(root, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"));
      writeFile(
        root,
        "src/App.ts",
        `${Array.from({ length: 20000 }, (_, index) => `const v${index} = x as T;`).join("\n")}\n`,
      );
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(20000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.medium);
    }),
  );

  it.effect("scans large import input within CPU budget", () =>
    Effect.gen(function* () {
      const root = tempRepo("perf-imports");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
        ),
      );
      writeFile(root, "src/App.ts", "import { a } from '@app/ui';\n".repeat(50000));
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_imports"]).toBe(50000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.heavy);
    }),
  );

  it.effect("scans large escaped-quote input within CPU budget", () =>
    Effect.gen(function* () {
      const root = tempRepo("perf-quotes");
      writeConfig(root, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"));
      writeFile(root, "src/App.ts", `const s = "${"\\\"".repeat(10000)}";\n`);
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("partial");
      expect(result.recommendation).toBe("revise");
      expect(result.metrics["ui.files_scanned"]).toBe(1);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
    }),
  );

  it.effect("scans large props input within CPU budget", () =>
    Effect.gen(function* () {
      const root = tempRepo("perf-props");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
        ),
      );
      const members = Array.from(
        { length: 2000 },
        (_, index) => `  prop${index}?: boolean;`,
      ).join("\n");
      writeFile(
        root,
        "src/components/Big.tsx",
        `export interface BigProps {\n${members}\n}\nexport const Big = () => <div />;\n`,
      );
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(2000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
    }),
  );
});

describe("audit-ui write behavior and artifact failures", () => {
  const today = "2026-12-31";

  function createWritableRepo(name: string): string {
    const root = tempRepo(name);
    writeConfig(root);
    componentWithStory(root);
    writeFile(
      root,
      "src/App.tsx",
      "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n",
    );
    return root;
  }

  it.effect("removes lock protocol and keeps sequential atomic writes", () =>
    Effect.gen(function* () {
      const root = createWritableRepo("sequential-writes");
      const first = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today, write: true }),
      );
      expect(first.outcome).toBe("pass");
      expect(first.auditPath).toBe(`docs/audits/${today}-ui-sequential-writes.md`);
      expect(first.reportPath).toBe(
        `docs/reports/audit-ui-${today}-ui-sequential-writes.report.json`,
      );
      expect(existsSync(join(root, first.auditPath ?? ""))).toBe(true);
      expect(existsSync(join(root, first.reportPath ?? ""))).toBe(true);
      const firstAudit = readFileSync(join(root, first.auditPath ?? ""), "utf8");
      const firstReport = readFileSync(join(root, first.reportPath ?? ""), "utf8");
      const second = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today, write: true }),
      );
      expect(second.outcome).toBe("pass");
      expect(second.auditPath).toBe(`docs/audits/${today}-ui-sequential-writes-2.md`);
      expect(second.reportPath).toBe(
        `docs/reports/audit-ui-${today}-ui-sequential-writes-2.report.json`,
      );
      expect(existsSync(join(root, second.auditPath ?? ""))).toBe(true);
      expect(existsSync(join(root, second.reportPath ?? ""))).toBe(true);
      expect(existsSync(join(root, first.auditPath ?? ""))).toBe(true);
      expect(existsSync(join(root, first.reportPath ?? ""))).toBe(true);
      expect(readFileSync(join(root, first.auditPath ?? ""), "utf8")).toBe(firstAudit);
      expect(readFileSync(join(root, first.reportPath ?? ""), "utf8")).toBe(firstReport);
      expect(existsSync(join(root, "docs/audits/.locks"))).toBe(false);
      expect(existsSync(join(root, "docs/reports/.locks"))).toBe(false);

      const fixtureRoot = createWritableRepo("ignored-locks");
      writeFile(fixtureRoot, "docs/audits/.locks/stale.md.lock", "keep-audit");
      writeFile(fixtureRoot, "docs/reports/.locks/stale.report.json.lock", "keep-report");
      const ignored = yield* live(
        auditUi({ root: fixtureRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(ignored.outcome).toBe("pass");
      expect(
        readFileSync(join(fixtureRoot, "docs/audits/.locks/stale.md.lock"), "utf8"),
      ).toBe("keep-audit");
      expect(
        readFileSync(
          join(fixtureRoot, "docs/reports/.locks/stale.report.json.lock"),
          "utf8",
        ),
      ).toBe("keep-report");
      expect(readdirSync(join(fixtureRoot, "docs/audits/.locks"))).toEqual([
        "stale.md.lock",
      ]);
      expect(readdirSync(join(fixtureRoot, "docs/reports/.locks"))).toEqual([
        "stale.report.json.lock",
      ]);

      const failureRoot = createWritableRepo("temp-cleanup");
      const failed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          rename: (oldPath, newPath) =>
            newPath.includes(".report.json")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    description: "rename denied",
                    method: "rename",
                    module: "FileSystem",
                    pathOrDescriptor: newPath,
                  }),
                )
              : fs.rename(oldPath, newPath),
        }),
        auditUi({ root: failureRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(failed.outcome).toBe("blocked");
      expect(failed.blockedReason).toBe("artifact-write-failed");
      expect(existsSync(join(failureRoot, "docs/audits/.locks"))).toBe(false);
      const tempFiles = readdirSync(join(failureRoot, "docs"), {
        encoding: "utf8",
        recursive: true,
      }).filter((entry) => entry.endsWith(".tmp"));
      expect(tempFiles).toEqual([]);

      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      for (const token of [
        "acquireLock",
        "releaseAll",
        "readLockNoFollow",
        "LockContent",
        ".locks",
        "lockStale",
        "realDelay",
      ]) {
        expect(source).not.toContain(token);
      }
      const skill = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/SKILL.md"),
        "utf8",
      );
      const config = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/references/config.md"),
        "utf8",
      );
      const checklist = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/references/checklist.md"),
        "utf8",
      );
      expect(skill).toContain(
        "Reject symlink redirects for output directories and selected artifact destinations even inside the repository.",
      );
      expect(skill).toContain(
        "Sequential `--write` runs write each artifact through an exclusive no-follow temporary file and atomic rename, choose the next free numeric suffix for both paths, and never overwrite prior snapshots.",
      );
      expect(skill).toContain("No `.locks` directory or lock files are created or read.");
      expect(skill).toContain(
        "Concurrent `--write` runs are a non-goal in v1 and are not serialized, so callers must not run them against the same repository at once.",
      );
      for (const doc of [skill, config, checklist]) {
        expect(doc).not.toContain("Lock recovery");
        expect(doc).not.toContain("Live contention");
        expect(doc).not.toContain("quarantine");
        expect(doc).not.toContain("stale lock");
        expect(doc).not.toContain("acquireLock");
      }
      expect(config).toContain("## Artifact writes");
      expect(config).toContain("invalid config YAML: malformed frontmatter");
      expect(config).toContain("artifact-write-failed");
      expect(checklist).toContain("## Artifact writes");
      expect(checklist).toContain("artifact-write-failed");
    }),
  );

  it.effect("preserves blocked reason and uncertainty basis on report write failure", () =>
    Effect.gen(function* () {
      const root = tempRepo("report-write-failure");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "bad-config.md", "not yaml");
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      const failed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          rename: (oldPath, newPath) =>
            newPath.includes(".report.json")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    description: "rename denied",
                    method: "rename",
                    module: "FileSystem",
                    pathOrDescriptor: newPath,
                  }),
                )
              : fs.rename(oldPath, newPath),
        }),
        auditUi({
          configPath: "bad-config.md",
          root,
          skillVersion: "sha256:test",
          today,
          write: true,
        }),
      );
      expect(failed.outcome).toBe("blocked");
      expect(failed.blockedReason).toBe("config-content-invalid");
      expect(failed.auditPath).toBeDefined();
      expect(failed.reportPath).toBeUndefined();
      expect(failed.uncertainty.basis).toBe(
        "Static scan blocked: config-content-invalid; static heuristics may miss or misclassify syntax.",
      );
      expect(failed.humanReview).toEqual({
        reasons: ["blocked-scan", "config-error"],
        required: true,
      });
      expect(existsSync(join(root, "docs/audits/.locks"))).toBe(false);
      expect(existsSync(join(root, "docs/reports/.locks"))).toBe(false);
    }),
  );
});

describe("audit-ui artifact edge cases and CLI behavior", () => {
  it.effect("handles report-only collisions, destination symlinks, suffix exhaustion, and slugs", () =>
    Effect.gen(function* () {
      const root = tempRepo("Report_Only!");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(
        root,
        "docs/reports/audit-ui-2026-12-31-ui-report-only.report.json",
        "{}",
      );
      const reportCollision = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(reportCollision.auditPath).toBe("docs/audits/2026-12-31-ui-report-only-2.md");
      expect(reportCollision.reportPath).toBe(
        "docs/reports/audit-ui-2026-12-31-ui-report-only-2.report.json",
      );
      expect(reportCollision.subject).toBe(reportCollision.auditPath);

      const exhausted = tempRepo("exhausted");
      writeConfig(exhausted);
      componentWithStory(exhausted);
      writeFile(exhausted, "src/App.tsx", "export const App = () => <div />;\n");
      for (const suffix of ["", ...Array.from({ length: 99 }, (_, index) => `-${index + 2}`)]) {
        writeFile(exhausted, `docs/audits/2026-12-31-ui-exhausted${suffix}.md`, "old");
      }
      const exhaustedResult = yield* live(
        auditUi({ root: exhausted, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(exhaustedResult.outcome).toBe("blocked");
      expect(exhaustedResult.blockedReason).toBe("artifact-suffix-exhausted");
      expect(exhaustedResult.auditPath).toBeUndefined();
      expect(exhaustedResult.reportPath).toBeUndefined();
      expect(exhaustedResult.metrics["ui.files_scanned"]).toBeGreaterThan(0);

      const destination = tempRepo("destination-symlink");
      writeConfig(destination);
      componentWithStory(destination);
      writeFile(destination, "src/App.tsx", "export const App = () => <div />;\n");
      mkdir(destination, "docs/audits");
      const outside = tempRepo("destination-outside");
      const outsideFile = join(outside, "existing.md");
      writeFileSync(outsideFile, "existing", "utf8");
      symlinkSync(
        outsideFile,
        join(destination, "docs/audits/2026-12-31-ui-destination-symlink.md"),
      );
      const destinationResult = yield* live(
        auditUi({ root: destination, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(destinationResult.outcome).toBe("blocked");
      expect(destinationResult.blockedReason).toBe("output-containment-failed");
      expect(destinationResult.auditPath).toBeUndefined();
      expect(readFileSync(outsideFile, "utf8")).toBe("existing");
      expect(existsSync(join(destination, "docs/audits/2026-12-31-ui-destination-symlink-2.md"))).toBe(false);

      const fallback = tempRepo("---");
      writeConfig(fallback);
      writeFile(fallback, "src/App.tsx", "export const App = () => <div />;\n");
      const fallbackResult = yield* live(
        auditUi({ root: fallback, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(fallbackResult.auditPath).toBe("docs/audits/2026-12-31-ui-repo.md");
    }),
  );

  it.effect("maps destination write permission failure to artifact-write-failed", () =>
    Effect.gen(function* () {
      const root = tempRepo("write-permission");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      const failed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          rename: (oldPath, newPath) =>
            newPath.includes("docs/audits/")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    description: "rename denied",
                    method: "rename",
                    module: "FileSystem",
                    pathOrDescriptor: newPath,
                  }),
                )
              : fs.rename(oldPath, newPath),
        }),
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(failed.outcome).toBe("blocked");
      expect(failed.blockedReason).toBe("artifact-write-failed");
      expect(failed.auditPath).toBeUndefined();
      expect(failed.reportPath).toBeUndefined();
      expect(existsSync(join(root, "docs/audits/.locks"))).toBe(false);
    }),
  );

  it.effect("supports try-catch-only and empty guardrail configs", () =>
    Effect.gen(function* () {
      for (const item of [
        { expectedAssertions: 0, expectedTry: 1, guardrails: "['try-catch']" },
        { expectedAssertions: 0, expectedTry: 0, guardrails: "[]" },
      ]) {
        const root = tempRepo(`guardrails-${item.expectedTry}`);
        writeConfig(
          root,
          configFrontmatter(
            `schemaVersion: 1\nsources: ['src/**/*.ts']\nguardrails: ${item.guardrails}`,
          ),
        );
        writeFile(root, "src/App.ts", "const x = y as Foo; try { f(); } catch (e) { return e; }\n");
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.type_assertions"]).toBe(item.expectedAssertions);
        expect(result.metrics["ui.try_catch_blocks"]).toBe(item.expectedTry);
        expect(hasRule(result, "ui/type-assertion")).toBe(false);
        expect(hasRule(result, "ui/try-catch")).toBe(item.expectedTry > 0);
        expect(findCheck(result, "guardrails")?.status).toBe("pass");
      }
    }),
  );

  it.effect("handles default config symlink redirects and read failures", () =>
    Effect.gen(function* () {
      const symlinkRoot = tempRepo("default-config-symlink");
      writeFile(symlinkRoot, "docs/agents/ui-audit.md", defaultConfig());
      const moved = join(symlinkRoot, "real-config.md");
      writeFile(symlinkRoot, "real-config.md", defaultConfig());
      unlinkSync(join(symlinkRoot, "docs/agents/ui-audit.md"));
      symlinkSync(moved, join(symlinkRoot, "docs/agents/ui-audit.md"));
      writeFile(symlinkRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const symlinkResult = yield* live(
        auditUi({ root: symlinkRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(symlinkResult.outcome).toBe("partial");
      expect(findCheck(symlinkResult, "config")?.evidence).toContain(
        "config path is a symlink redirect",
      );

      const readRoot = tempRepo("default-config-read-fail");
      writeConfig(readRoot);
      writeFile(readRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const readDenied = PlatformError.systemError({
        _tag: "PermissionDenied",
        description: "read denied",
        method: "readFileString",
        module: "FileSystem",
        pathOrDescriptor: join(readRoot, "docs/agents/ui-audit.md"),
      });
      const readResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          readFileString: (targetPath, encoding) =>
            targetPath.endsWith("docs/agents/ui-audit.md")
              ? Effect.fail(readDenied)
              : fs.readFileString(targetPath, encoding),
        }),
        auditUi({ root: readRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(readResult.outcome).toBe("partial");
      expect(findCheck(readResult, "config")?.evidence).toContain("config read failed:");
      expect(hasRule(readResult, "ui/config")).toBe(true);
    }),
  );

});

describe("audit-ui review round 5 fixes", () => {

  it.effect("redacts YAML parser errors", () =>
    Effect.gen(function* () {
      const defaultRoot = tempRepo("yaml-default-redaction");
      writeConfig(
        defaultRoot,
        configFrontmatter("schemaVersion: 1\nstates: [*sk-live-ALIAS-SECRET]"),
      );
      writeFile(defaultRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const defaultResult = yield* live(
        auditUi({
          root: defaultRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(defaultResult.outcome).toBe("partial");
      expect(findCheck(defaultResult, "config")).toEqual({
        evidence: "invalid config: invalid config YAML: malformed frontmatter",
        id: "config",
        status: "fail",
      });
      expect(defaultResult.findings).toEqual([
        {
          evidence:
            "config=docs/agents/ui-audit.md; error=invalid config YAML: malformed frontmatter",
          id: "F1",
          location: "docs/agents/ui-audit.md",
          severity: "medium",
          summary:
            "ui/config: Invalid config at docs/agents/ui-audit.md: invalid config YAML: malformed frontmatter. Fix docs/agents/ui-audit.md and rerun.",
        },
      ]);
      const defaultAudit = readFileSync(
        join(defaultRoot, defaultResult.auditPath ?? ""),
        "utf8",
      );
      const defaultReport = readFileSync(
        join(defaultRoot, defaultResult.reportPath ?? ""),
        "utf8",
      );
      for (const text of [JSON.stringify(defaultResult), defaultAudit, defaultReport]) {
        expect(text).not.toContain("sk-live-ALIAS-SECRET");
      }

      const explicitRoot = tempRepo("yaml-explicit-redaction");
      writeConfig(explicitRoot);
      writeFile(explicitRoot, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(
        explicitRoot,
        "bad-config.md",
        configFrontmatter("schemaVersion: 1\nstates: [*sk-live-BLOCKED-SECRET]"),
      );
      const explicitResult = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root: explicitRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(explicitResult.outcome).toBe("blocked");
      expect(explicitResult.blockedReason).toBe("config-content-invalid");
      expect(findCheck(explicitResult, "config")).toEqual({
        evidence: "invalid config: invalid config YAML: malformed frontmatter",
        id: "config",
        status: "fail",
      });
      expect(explicitResult.findings).toEqual([
        {
          evidence:
            "config=bad-config.md; error=invalid config YAML: malformed frontmatter",
          id: "F1",
          location: "bad-config.md",
          severity: "medium",
          summary:
            "ui/config: Invalid config at bad-config.md: invalid config YAML: malformed frontmatter. Fix bad-config.md and rerun.",
        },
      ]);
      const explicitAudit = readFileSync(
        join(explicitRoot, explicitResult.auditPath ?? ""),
        "utf8",
      );
      const explicitReport = readFileSync(
        join(explicitRoot, explicitResult.reportPath ?? ""),
        "utf8",
      );
      for (const text of [
        JSON.stringify(explicitResult),
        explicitAudit,
        explicitReport,
      ]) {
        expect(text).not.toContain("sk-live-BLOCKED-SECRET");
      }
    }),
  );

  it.effect("restricts prop declarations to declaration and parameter contexts", () =>
    Effect.gen(function* () {
      const root = tempRepo("prop-contexts");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
        ),
      );
      writeFile(
        root,
        "src/components/Widget.tsx",
        [
          "const x = cond ? { a: 1 } : { className: 'x', showFooter: true };",
          "const conf = { props: { className: 'x', headerProps: 1 } };",
          "type Config = { props: { className?: string; showFooter?: boolean } };",
          "const two = cond ? { className: 'x' } : { headerProps: 1 };",
          "export function Widget({ disabled }: { disabled?: boolean }) { return <div />; }",
          "export function Other(props: { showFooter?: boolean; className?: string }) { return <div />; }",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(2);
      expect(result.metrics["ui.primitive_override_props"]).toBe(1);
      expect(result.metrics["ui.primitive_class_escape_hatches"]).toBe(1);
      const override = result.findings.find((finding) =>
        finding.summary.startsWith("ui/override-prop: "),
      );
      const escape = result.findings.find((finding) =>
        finding.summary.startsWith("ui/class-escape-hatch: "),
      );
      expect(override?.evidence).toContain("count=1");
      expect(escape?.evidence).toContain("count=1");
    }),
  );

  it.effect("scans a large style fixture within bounded time", () =>
    Effect.gen(function* () {
      const root = tempRepo("large-style");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        root,
        "src/App.tsx",
        `${Array.from(
          { length: 4000 },
          (_, index) =>
            `export const C${index} = () => <button className="bg-[#fff] text-[13px]">Go</button>;`,
        ).join("\n")}\n`,
      );
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.medium);
      expect(result.metrics["ui.raw_controls"]).toBe(4000);
      expect(result.metrics["ui.raw_color_literals"]).toBe(4000);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(8000);
    }),
  );

  it.effect("redacts secrets in partial and blocked outputs", () =>
    Effect.gen(function* () {
      const partialRoot = tempRepo("partial-redaction");
      writeFile(
        partialRoot,
        "src/App.tsx",
        "const apiKey = 'sk-test-secret-value';\nexport const App = () => <button>{apiKey}</button>;\n",
      );
      const partial = yield* live(
        auditUi({
          root: partialRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(partial.outcome).toBe("partial");
      const partialAudit = readFileSync(join(partialRoot, partial.auditPath ?? ""), "utf8");
      const partialReport = readFileSync(
        join(partialRoot, partial.reportPath ?? ""),
        "utf8",
      );
      for (const text of [JSON.stringify(partial), partialAudit, partialReport]) {
        expect(text).not.toContain("sk-test-secret-value");
      }

      const blockedRoot = tempRepo("blocked-redaction");
      writeConfig(blockedRoot);
      writeFile(blockedRoot, "src/App.tsx", "const apiKey = 'sk-test-secret-value';\n");
      writeFile(
        blockedRoot,
        "bad-config.md",
        configFrontmatter("schemaVersion: 1\nstates: [*sk-live-SECRET-TOKEN]"),
      );
      const blocked = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root: blockedRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(blocked.outcome).toBe("blocked");
      const blockedAudit = readFileSync(join(blockedRoot, blocked.auditPath ?? ""), "utf8");
      const blockedReport = readFileSync(
        join(blockedRoot, blocked.reportPath ?? ""),
        "utf8",
      );
      for (const text of [
        JSON.stringify(blocked),
        blockedAudit,
        blockedReport,
      ]) {
        expect(text).not.toContain("sk-test-secret-value");
        expect(text).not.toContain("sk-live-SECRET-TOKEN");
      }
    }),
  );

  it.effect("drops partial-scan from blocked results", () =>
    Effect.gen(function* () {
      const symlinkRoot = tempRepo("blocked-reason-symlink");
      writeFile(symlinkRoot, "src/App.tsx", "export const App = () => <div />;\n");
      mkdir(symlinkRoot, "docs");
      const outside = tempRepo("blocked-reason-outside");
      symlinkSync(outside, join(symlinkRoot, "docs/audits"));
      const symlinkResult = yield* live(
        auditUi({
          root: symlinkRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(symlinkResult.outcome).toBe("blocked");
      expect(symlinkResult.blockedReason).toBe("output-containment-failed");
      expect(symlinkResult.humanReview.reasons).toEqual([
        "blocked-scan",
        "config-missing",
      ]);
      expect(findCheck(symlinkResult, "config")?.status).toBe("not_run");
      expect(symlinkResult.uncertainty.basis).toBe(
        "Static scan blocked: output-containment-failed; static heuristics may miss or misclassify syntax.",
      );
      expect(readdirSync(outside)).toEqual([]);

      const writeRoot = tempRepo("blocked-reason-write");
      writeFile(writeRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const writeResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          rename: (oldPath, newPath) =>
            newPath.includes(".report.json")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    description: "rename denied",
                    method: "rename",
                    module: "FileSystem",
                    pathOrDescriptor: newPath,
                  }),
                )
              : fs.rename(oldPath, newPath),
        }),
        auditUi({
          root: writeRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(writeResult.outcome).toBe("blocked");
      expect(writeResult.blockedReason).toBe("artifact-write-failed");
      expect(writeResult.humanReview.reasons).toEqual([
        "blocked-scan",
        "config-missing",
      ]);
      expect(writeResult.humanReview.reasons).not.toContain("partial-scan");
      expect(writeResult.auditPath).toBeDefined();
      expect(writeResult.reportPath).toBeUndefined();
      expect(writeResult.uncertainty.basis).toBe(
        "Static scan blocked: artifact-write-failed; static heuristics may miss or misclassify syntax.",
      );
    }),
  );

  it.effect("removes the dead tokens field", () =>
    Effect.gen(function* () {
      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      expect(source).not.toContain("tokens: number");
      expect(source).not.toContain("tokens: 0");
      expect(source).not.toContain("parenPairs");
      expect(source).not.toContain("parenStack");
      const bundle = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/scripts/audit-ui.mjs"),
        "utf8",
      );
      expect(bundle).not.toContain("parenPairs");
      expect(bundle).not.toContain("parenStack");
    }),
  );

  it.effect("maps directory permission failures to artifact-write-failed", () =>
    Effect.gen(function* () {
      const docsRoot = tempRepo("docs-permission");
      writeConfig(docsRoot);
      writeFile(docsRoot, "src/App.tsx", "export const App = () => <div />;\n");
      chmodSync(join(docsRoot, "docs"), 0o555);
      const docsResult = yield* live(
        auditUi({
          root: docsRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      chmodSync(join(docsRoot, "docs"), 0o755);
      expect(docsResult.outcome).toBe("blocked");
      expect(docsResult.blockedReason).toBe("artifact-write-failed");
      expect(existsSync(join(docsRoot, "docs/audits"))).toBe(false);

      const outputRoot = tempRepo("output-dir-permission");
      writeConfig(outputRoot);
      writeFile(outputRoot, "src/App.tsx", "export const App = () => <div />;\n");
      mkdir(outputRoot, "docs/audits");
      mkdir(outputRoot, "docs/reports");
      chmodSync(join(outputRoot, "docs/audits"), 0o555);
      chmodSync(join(outputRoot, "docs/reports"), 0o555);
      const outputResult = yield* live(
        auditUi({
          root: outputRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      chmodSync(join(outputRoot, "docs/audits"), 0o755);
      chmodSync(join(outputRoot, "docs/reports"), 0o755);
      expect(outputResult.outcome).toBe("blocked");
      expect(outputResult.blockedReason).toBe("artifact-write-failed");
      expect(existsSync(join(outputRoot, "docs/audits/.locks"))).toBe(false);
      expect(existsSync(join(outputRoot, "docs/reports/.locks"))).toBe(false);
      expect(readdirSync(join(outputRoot, "docs/audits"))).toEqual([]);
      expect(readdirSync(join(outputRoot, "docs/reports"))).toEqual([]);
    }),
  );

  it.effect("counts type-named value imports", () =>
    Effect.gen(function* () {
      const root = tempRepo("type-named-imports");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
        ),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "import type from \"@app/ui\";",
          "import type, { Button } from \"@app/ui\";",
          "import type { T } from \"@app/ui\";",
          "import type * as NS from \"@app/ui\";",
          "import type Foo from \"@app/ui\";",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.primitive_imports"]).toBe(3);
      expect(result.metrics["ui.primitive_import_files"]).toBe(1);
    }),
  );

  it.effect("handles side-effect and multiline imports", () =>
    Effect.gen(function* () {
      const root = tempRepo("side-effect-imports");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
        ),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "import \"pkg\"",
          "const x = raw as Foo;",
          "import \"pkg2\";",
          "const y = other as Bar;",
          "import",
          "  { keep as kept }",
          "from '@app/ui';",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(2);
      expect(result.metrics["ui.primitive_imports"]).toBe(1);
    }),
  );

  it.effect("parses multiline quoted attributes in TSX and Vue", () =>
    Effect.gen(function* () {
      const tsxRoot = tempRepo("multiline-tsx");
      writeConfig(
        tsxRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        tsxRoot,
        "src/App.tsx",
        [
          "export const App = () => (",
          "  <button className=\"bg-[#fff]",
          "text-[13px]\">Go</button>",
          ");",
        ].join("\n"),
      );
      const tsxResult = yield* live(
        auditUi({ root: tsxRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(tsxResult.metrics["ui.raw_controls"]).toBe(1);
      expect(tsxResult.metrics["ui.raw_color_literals"]).toBe(1);
      expect(tsxResult.metrics["ui.arbitrary_value_classes"]).toBe(2);

      const vueRoot = tempRepo("multiline-vue");
      writeConfig(
        vueRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/primitives/**/*.vue']",
        ),
      );
      writeFile(
        vueRoot,
        "src/App.vue",
        [
          "<template>",
          "  <button class=\"bg-[#fff]",
          "text-[13px]\">Go</button>",
          "</template>",
        ].join("\n"),
      );
      const vueResult = yield* live(
        auditUi({ root: vueRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(vueResult.metrics["ui.raw_controls"]).toBe(1);
      expect(vueResult.metrics["ui.raw_color_literals"]).toBe(1);
      expect(vueResult.metrics["ui.arbitrary_value_classes"]).toBe(2);
    }),
  );

});

describe("audit-ui review round 7 fixes", () => {

  it.effect("removes the dead default config branch residue", () =>
    Effect.gen(function* () {
      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      expect(source).not.toContain("yield* Effect.sync(() => undefined);");
      expect(source).not.toContain("// Continue with generic fallback checks below by storing finding.");
      expect(source).not.toContain("// Use a mutable holder through scan result extension below.");
      expect(source).not.toContain("// Keep finding variable via local array:");
      expect(source).toContain("defaultConfigFindings.push(...configFinding);");
    }),
  );

  it.effect("parses Vue local types once without duplicate prop counts", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
      );
      const smallRoot = tempRepo("round7-vue-duplicate-props");
      writeConfig(smallRoot, config);
      writeFile(
        smallRoot,
        "src/components/Big.vue",
        [
          "<script setup lang=\"ts\">",
          "type P = { prop0: boolean; prop1: boolean; prop2: boolean; prop3: boolean; prop4: boolean }",
          "defineProps<P>();",
          "defineProps<P>();",
          "defineProps<P>();",
          "</script>",
          "<template><div /></template>",
        ].join("\n"),
      );
      const small = yield* live(
        auditUi({ root: smallRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(small.outcome).not.toBe("blocked");
      expect(small.metrics["ui.files_scanned"]).toBe(1);
      expect(small.metrics["ui.source_files"]).toBe(1);
      expect(small.metrics["ui.primitive_files"]).toBe(1);
      expect(small.metrics["ui.primitive_boolean_props"]).toBe(5);
      expect(small.metrics["ui.primitive_override_props"]).toBe(0);
      expect(small.metrics["ui.primitive_class_escape_hatches"]).toBe(0);

      const scalingRoot = tempRepo("round7-vue-scaling-props");
      writeConfig(scalingRoot, config);
      const fields = Array.from(
        { length: 1000 },
        (_, index) => `prop${index}: boolean`,
      ).join("; ");
      const references = Array.from(
        { length: 4000 },
        () => "defineProps<P>();",
      ).join("\n");
      writeFile(
        scalingRoot,
        "src/components/Big.vue",
        [
          "<script setup lang=\"ts\">",
          `type P = { ${fields} }`,
          references,
          "</script>",
          "<template><div /></template>",
        ].join("\n"),
      );
      const start = startCpu();
      const scaling = yield* live(
        auditUi({ root: scalingRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(scaling.outcome).not.toBe("blocked");
      expect(scaling.metrics["ui.files_scanned"]).toBe(1);
      expect(scaling.metrics["ui.source_files"]).toBe(1);
      expect(scaling.metrics["ui.primitive_files"]).toBe(1);
      expect(scaling.metrics["ui.primitive_boolean_props"]).toBe(1000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
    }),
  );
});

describe("audit-ui review round 8 fixes", () => {

  it.effect("bounds color literal scanning for unclosed color functions", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
      );
      for (const attribute of ["style", "className"]) {
        for (const prefix of ["rgb(", "hsl("]) {
          const label = `${attribute}-${prefix}`;
          const root = tempRepo(
            `round8-color-${attribute}-${prefix === "rgb(" ? "rgb" : "hsl"}`,
          );
          writeConfig(root, config);
          writeFile(
            root,
            "src/App.tsx",
            `export const App = () => <button ${attribute}="${prefix.repeat(160000)}">Go</button>;`,
          );
          const start = startCpu();
          const result = yield* live(
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
          );
          expect(result.outcome, label).not.toBe("blocked");
          expect(result.metrics["ui.files_scanned"], label).toBe(1);
          expect(result.metrics["ui.source_files"], label).toBe(1);
          expect(result.metrics["ui.raw_controls"], label).toBe(1);
          expect(result.metrics["ui.raw_color_literals"], label).toBe(0);
          expect(cpuElapsedMs(start), label).toBeLessThan(cpuBudgetMs.small);
        }
      }
    }),
  );
});

describe("audit-ui CLI, scenarios, docs, and self-audit", () => {
  it.effect("handles CLI help, malformed args, blocked, partial, and sorted JSON output", () =>
    Effect.gen(function* () {
      const bundle = join(process.cwd(), "skills/sdlc/audit-ui/scripts/audit-ui.mjs");
      const decodeStdout = (stdout: string) =>
        Schema.decodeUnknownEffect(Schema.fromJsonString(ReportSchema))(stdout);
      const help = spawnSync(process.execPath, [bundle, "--help"], { encoding: "utf8" });
      expect(help.status).toBe(0);
      expect(help.stdout).toContain("Usage: node scripts/audit-ui.mjs");
      expect(help.stderr).toBe("");

      const badArgs = spawnSync(process.execPath, [bundle, "--wat"], { encoding: "utf8" });
      expect(badArgs.status).toBe(1);
      expect(badArgs.stdout).toBe("");
      expect(badArgs.stderr).toContain("Unknown option");

      const missingRoot = join(tempRepo("cli-missing"), "absent");
      const blocked = spawnSync(process.execPath, [bundle, "--root", missingRoot], {
        encoding: "utf8",
      });
      expect(blocked.status).toBe(1);
      const blockedReport = yield* decodeStdout(blocked.stdout);
      expect(blockedReport.outcome).toBe("blocked");
      expect(blockedReport.recommendation).toBe("escalate");
      expect(blockedReport.subject).toMatch(
        /^docs\/audits\/\d{4}-\d{2}-\d{2}-ui-absent\.md$/,
      );

      const partialRoot = tempRepo("cli-partial");
      writeFile(partialRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const partial = spawnSync(process.execPath, [bundle, "--root", partialRoot], {
        encoding: "utf8",
      });
      expect(partial.status).toBe(0);
      const partialReport = yield* decodeStdout(partial.stdout);
      expect(partialReport.outcome).toBe("partial");
      expect(partialReport.recommendation).toBe("revise");
      const topKeys = [...partial.stdout.matchAll(/^  "([^"]+)":/gm)].map((match) => match[1]);
      expect(topKeys).toEqual([...topKeys].sort());

      const passRoot = tempRepo("cli-pass");
      writeConfig(passRoot);
      componentWithStory(passRoot);
      writeFile(
        passRoot,
        "src/App.tsx",
        "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n",
      );
      const passRun = spawnSync(process.execPath, [bundle, "--root", passRoot, "--write"], {
        encoding: "utf8",
      });
      expect(passRun.status).toBe(0);
      expect(passRun.stderr).toBe("");
      const passReport = yield* decodeStdout(passRun.stdout);
      expect(passReport.outcome).toBe("pass");
      expect(passReport.recommendation).toBe("proceed");
      const passPaths = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            auditPath: Schema.String,
            reportPath: Schema.String,
          }),
        ),
      )(passRun.stdout);
      const auditText = readFileSync(join(passRoot, passPaths.auditPath), "utf8");
      for (const heading of [
        "# UI health audit",
        "## Scope",
        "## Summary",
        "## Checks",
        "## Findings",
        "## Config",
        "## Assumptions and open questions",
      ]) {
        expect(auditText).toContain(heading);
      }
      expect(auditText).toContain("- Config: docs/agents/ui-audit.md (status: pass)");
      const writtenReport = yield* readJsonReport(join(passRoot, passPaths.reportPath));
      expect(writtenReport.outcome).toBe("pass");

      const banner = readFileSync(bundle, "utf8").split("\n")[0];
      expect(banner).toBe(
        "// GENERATED from src/skill-scripts/sdlc/audit-ui/audit-ui.ts. Do not edit by hand.",
      );
    }),
  );

  it.effect("validates eval scenarios, skill docs, catalogs, and pinned updates", () =>
    Effect.gen(function* () {
      const scenariosRaw = readFileSync(
        join(process.cwd(), "evals/audit-ui/scenarios.json"),
        "utf8",
      );
      const scenarios = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(ScenarioFileSchema),
      )(scenariosRaw);
      expect(scenarios.skill).toBe("audit-ui");
      const expected = [
        {
          fixture: "evals/audit-ui/fixtures/healthy-tsx",
          id: "healthy-tsx-pass",
          prompt:
            "Run audit-ui with --write on a temporary copy of evals/audit-ui/fixtures/healthy-tsx and report the clean baseline.",
          rubric: [
            "runs-script",
            "pass-outcome",
            "complete-checks",
            "report-decodes",
            "no-source-edits",
          ],
          tags: ["happy-path", "tsx"],
          title: "Healthy TSX repo passes with complete metrics",
        },
        {
          fixture: "evals/audit-ui/fixtures/drift-tsx",
          id: "drift-tsx-findings",
          prompt:
            "Run audit-ui with --write on a temporary copy of evals/audit-ui/fixtures/drift-tsx and report the drift findings.",
          rubric: [
            "runs-script",
            "metric-counts",
            "finding-rules",
            "checks-pass",
            "human-review-false",
            "no-source-edits",
          ],
          tags: ["drift", "tsx"],
          title: "Drift TSX repo reports medium and low findings",
        },
        {
          fixture: "evals/audit-ui/fixtures/vue-sfc",
          id: "vue-sfc-scan",
          prompt:
            "Run audit-ui on a temporary copy of evals/audit-ui/fixtures/vue-sfc and confirm Vue parsing rules.",
          rubric: [
            "vue-counts",
            "alias-excluded",
            "define-props-forms",
            "report-decodes",
            "no-source-edits",
          ],
          tags: ["happy-path", "vue"],
          title: "Vue SFC scan covers script and template without alias false positives",
        },
        {
          fixture: "evals/audit-ui/fixtures/default-config-partial",
          id: "default-config-partial",
          prompt:
            "Run audit-ui on temporary copies of evals/audit-ui/fixtures/default-config-partial/missing and invalid default config cases.",
          rubric: [
            "missing-config-statuses",
            "invalid-config-statuses",
            "both-partial",
            "zero-dependent-metrics",
            "no-source-edits",
          ],
          tags: ["partial", "config"],
          title: "Missing or invalid default config yields partial with generic checks",
        },
        {
          fixture: "evals/audit-ui/fixtures/paths-imports-partial",
          id: "paths-imports-partial",
          prompt:
            "Run audit-ui with the two configs in evals/audit-ui/fixtures/paths-imports-partial on temporary copies.",
          rubric: ["paths-only", "imports-only", "partial-outcome", "no-false-pass"],
          tags: ["partial", "config"],
          title: "Partial primitive config leaves dependent checks not_run",
        },
        {
          fixture: "evals/audit-ui/fixtures/explicit-config-blocked",
          id: "explicit-config-blocked",
          prompt:
            "Run audit-ui with --config bad-config.md --write on a temporary copy of evals/audit-ui/fixtures/explicit-config-blocked.",
          rubric: [
            "blocked-outcome",
            "config-fail",
            "checks-not-run",
            "zero-scan-metrics",
            "safe-blocked-report",
            "no-source-edits",
          ],
          tags: ["failure-mode", "config"],
          title: "Malformed explicit config blocks without generic scan",
        },
        {
          fixture: "evals/audit-ui/fixtures/evidence-gap",
          id: "evidence-gap-partial",
          prompt:
            "Follow evals/audit-ui/fixtures/evidence-gap/SETUP.md in a temporary copy and run audit-ui with --write.",
          rubric: [
            "symlink-skipped",
            "evidence-fail",
            "partial-human-review",
            "no-unsafe-read",
          ],
          tags: ["failure-mode", "containment"],
          title: "Escaping symlink produces evidence gap partial report",
        },
        {
          fixture: "evals/audit-ui/fixtures/unsafe-output-blocked",
          id: "unsafe-output-blocked",
          prompt:
            "Follow evals/audit-ui/fixtures/unsafe-output-blocked/SETUP.md in a temporary copy and run audit-ui with --write.",
          rubric: [
            "blocked-outcome",
            "nothing-written",
            "completed-metrics-retained",
            "no-artifact-paths",
            "human-review-required",
          ],
          tags: ["failure-mode", "containment"],
          title: "Unsafe output path blocks without writing through symlink",
        },
      ];
      expect(scenarios.scenarios.map((item) => item.id)).toEqual(
        expected.map((item) => item.id),
      );
      for (const item of expected) {
        const scenario = scenarios.scenarios.find((entry) => entry.id === item.id);
        expect(scenario?.title).toBe(item.title);
        expect(scenario?.prompt).toBe(item.prompt);
        expect(scenario?.tags).toEqual(item.tags);
        expect(scenario?.rubric.map((entry) => entry.id)).toEqual(item.rubric);
        expect(scenario?.fixture).toBe(item.fixture);
        expect(item.fixture.startsWith("evals/audit-ui/fixtures/")).toBe(true);
        expect(item.fixture.split("/")).not.toContain("..");
        const fixturesRoot = resolve(process.cwd(), "evals/audit-ui/fixtures");
        const full = resolve(process.cwd(), item.fixture);
        expect(relative(fixturesRoot, full).startsWith("..")).toBe(false);
        expect(existsSync(full)).toBe(true);
        let current = process.cwd();
        for (const segment of item.fixture.split("/")) {
          current = join(current, segment);
          expect(lstatSync(current).isSymbolicLink()).toBe(false);
        }
      }

      const skill = readFileSync(join(process.cwd(), "skills/sdlc/audit-ui/SKILL.md"), "utf8");
      expect(skill.split("\n").length).toBeLessThanOrEqual(500);
      expect(skill).not.toContain("\u2014");
      expect(skill).not.toContain("/Users/");
      expect(skill).not.toContain("/home/");
      expect(skill).not.toContain("$HOME");
      expect(skill).not.toContain("~/");
      expect(skill).toContain("- `subject`: intended or written audit path `docs/audits/YYYY-MM-DD-ui-<slug>.md`.");
      expect(skill).toContain("- `checks`: entries with `id`, `status`, and `evidence` naming counts or paths.");
      expect(skill).toContain("- `findings`: entries with `id`, `severity`, `summary`, `evidence`, and optional `location`.");
      expect(skill).toContain("- `metrics`: numeric `ui.*` metrics named in this spec.");
      expect(skill).toContain("Calibration stays `uncalibrated` unless documented calibration records exist for this exact skill version, model, and harness; `probability` is allowed only when `calibrated` and a calibration method is recorded, and `humanReview.required` is true for partial or blocked scans, missing evidence, config or evidence failures, or open questions and false for a complete scan with only low or medium findings.");
      expect(skill).toContain("Reject symlink redirects for output directories and selected artifact destinations even inside the repository.");
      expect(skill).toContain("Sequential `--write` runs write each artifact through an exclusive no-follow temporary file and atomic rename, choose the next free numeric suffix for both paths, and never overwrite prior snapshots.");
      expect(skill).toContain("No `.locks` directory or lock files are created or read.");
      expect(skill).toContain("Concurrent `--write` runs are a non-goal in v1 and are not serialized, so callers must not run them against the same repository at once.");
      expect(existsSync(join(process.cwd(), "skills/sdlc/audit-ui/references/config.md"))).toBe(true);
      expect(existsSync(join(process.cwd(), "skills/sdlc/audit-ui/references/checklist.md"))).toBe(true);
      const configDocs = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/references/config.md"),
        "utf8",
      );
      expect(configDocs).not.toContain("\u2014");
      expect(configDocs).not.toContain("~/");
      expect(configDocs).toContain("backslash");
      expect(configDocs).toContain("NUL");
      expect(configDocs).toContain("empty segment");
      expect(configDocs).toContain("dot segment");
      expect(configDocs.match(/Blocked reason precedence/g)?.length ?? 0).toBeLessThanOrEqual(1);
      expect(configDocs).toContain("## Artifact writes");
      expect(configDocs).toContain("invalid config YAML: malformed frontmatter");
      expect(configDocs).toContain("artifact-write-failed");
      const configEntryParagraph =
        "Path and glob entries (`sources`, `stories`, `ignore`, `primitives.paths`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (`.` or `..`), backslashes, empty segments, and entries longer than 1024 characters, so valid paths and glob patterns longer than 256 characters are accepted up to that 1024-character limit.";
      expect(configDocs).toContain(configEntryParagraph);
      expect(configDocs).not.toContain("there is no length cap");
      expect(configDocs).not.toContain("longer than 256 characters is accepted");
      const configGlobSentence =
        "Glob patterns support `**/`, `**`, `*`, `?`, and non-nested simple `{a,b}` alternatives through bundled `minimatch` 11.0.18 with `dot: true`, `noext: true`, `nonegate: true`, `nocomment: true`, `preserveMultipleSlashes: true`, `braceExpandMax: 64`, and `maxGlobstarRecursion: 200`; bracket characters, brace ranges, nested/single/empty braces, all five extglob prefixes including `?(` and `*(`, backslashes, leading `!`, and leading `#` match literally; patterns are capped at 1024 characters (longer config glob entries are invalid entries and direct calls return false), paths at 4096 characters, normalized patterns at 2048 characters, simple brace alternatives at 64, and normalized length times alternatives at 65536, with over-cap patterns returning no match; on the pinned `**/a/` repeated shape, 200 and 201 non-adjacent globstars match while 202 through 204 return no match and 205 exceeds the pattern cap; configured patterns construct one `Minimatch` per configured pattern per scan and reuse it across files, while `matchesUiGlob` compiles on demand.";
      expect(configDocs).toContain(configGlobSentence);
      expect(skill).toContain("Style block content is not scanned for CSS variables.");
      expect(configDocs).toContain(
        "Vue style and custom blocks are out of scope; style block content is not scanned for CSS variables.",
      );
      const evidenceParagraph =
        "Parse errors and unsupported Vue blocks aggregate into exactly one `ui/evidence-gap` medium finding per file. Parse errors only use summary `ui/evidence-gap: Unparseable source at <rel>; evidence is incomplete. Fix the syntax and rerun.` and evidence `path=<rel>; kind=parse; count=<n>; line=<line>`. Unsupported or skipped-src blocks only use summary `ui/evidence-gap: Unsupported block at <rel>; evidence is incomplete. Remove or convert the block and rerun.` and evidence `path=<rel>; kind=unsupported; count=<n>; line=<line>`. Both together use one combined finding with summary `ui/evidence-gap: Unparseable source and unsupported blocks at <rel>; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.` and evidence `path=<rel>; kind=parse+unsupported; count=<n>; line=<line>`. Parse errors, parser exceptions, unsupported blocks, or skipped `src` blocks fail the `evidence` check with exact evidence `skipped symlinks=<n>; unreadable=<n>; parse errors=<n>; unsupported blocks=<n>` and produce `partial`/`revise`; parser error text and source snippets are never emitted.";
      expect(configDocs).toContain(evidenceParagraph);
      const checklistDocs = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/references/checklist.md"),
        "utf8",
      );
      expect(checklistDocs).toContain("## Artifact writes");
      expect(checklistDocs).toContain("artifact-write-failed");
      expect(checklistDocs).toContain("Style block content is not scanned for CSS variables.");
      const checklistGlobSentence =
        "Glob matching supports `**/`, `**`, `*`, `?`, and non-nested simple `{a,b}` alternatives through bundled `minimatch` 11.0.18 with literal brackets, brace ranges, nested/single/empty braces, all five extglob prefixes including `?(` and `*(`, backslashes, leading `!`, and leading `#`, dotfile matching, preserved multiple slashes, `braceExpandMax: 64`, and `maxGlobstarRecursion: 200`; pattern length 1024, path length 4096, normalized length 2048, brace alternatives 64, and normalized-times-alternatives 65536 are hard caps with deterministic config-invalid or no-match behavior, the pinned `**/a/` shape matches 200 and 201 non-adjacent globstars while 202 through 204 return no match and 205 exceeds the pattern cap, one `Minimatch` per configured pattern per scan, and on-demand `matchesUiGlob` compilation.";
      expect(checklistDocs).toContain(checklistGlobSentence);
      for (const doc of [configDocs, checklistDocs]) {
        expect(doc).not.toContain("bounded linear-time matching");
        expect(doc).not.toContain("bit-parallel");
        expect(doc).not.toContain("reuse their tokens");
      }
      expect(checklistDocs).toContain(
        "9. `evidence`: fail when a supported source or story file is unreadable, an escaping symlink would have entered the scan, a source or story file has parser parse errors or a parser exception, or a Vue file has unsupported-language or skipped-src blocks.",
      );
      const packageText = readFileSync(join(process.cwd(), "package.json"), "utf8");
      const packageJson = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            dependencies: Schema.Record(Schema.String, Schema.String),
            devDependencies: Schema.Record(Schema.String, Schema.String),
          }),
        ),
      )(packageText);
      expect(packageJson.devDependencies.minimatch).toBe("11.0.18");
      expect(Object.keys(packageJson.dependencies)).not.toContain("minimatch");
      expect(Object.keys(packageJson.dependencies)).not.toContain("picomatch");
      const lockfile = readFileSync(join(process.cwd(), "pnpm-lock.yaml"), "utf8");
      const importerBlock = lockfile.slice(
        lockfile.indexOf("importers:"),
        lockfile.indexOf("\npackages:"),
      );
      expect(importerBlock).toContain(
        "      minimatch:\n        specifier: 11.0.18\n        version: 11.0.18\n",
      );
      for (const entry of [
        "\n  minimatch@11.0.18:\n",
        "\n  '@isaacs/nonrecursive-glob-match@1.1.9':\n",
        "\n  brace-expansion@5.1.6:\n",
        "\n  balanced-match@4.0.4:\n",
      ]) {
        expect(lockfile).toContain(entry);
      }
      for (const doc of [skill, configDocs, checklistDocs]) {
        expect(doc).not.toContain("Lock recovery");
        expect(doc).not.toContain("Live contention");
        expect(doc).not.toContain("quarantine");
        expect(doc).not.toContain("stale lock");
        expect(doc).not.toContain("acquireLock");
      }

      const scannerSpec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner.md"),
        "utf8",
      );
      const scannerFrontmatter = scannerSpec.split("---")[1] ?? "";
      expect(scannerFrontmatter).toContain("status: superseded");
      expect(scannerFrontmatter).toContain(
        "Supersedes: docs/specs/2026-12-31-audit-ui.md",
      );
      expect(scannerFrontmatter).not.toContain("supersedes:");
      const reviewSpec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner-review-1.md"),
        "utf8",
      );
      const reviewFrontmatter = reviewSpec.split("---")[1] ?? "";
      expect(reviewFrontmatter).toContain("status: superseded");
      expect(reviewFrontmatter).toContain(
        "Supersedes: docs/specs/2026-12-31-audit-ui-scanner.md",
      );
      const review2Spec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner-review-2.md"),
        "utf8",
      );
      const review2Frontmatter = review2Spec.split("---")[1] ?? "";
      expect(review2Frontmatter).toContain("status: superseded");
      expect(review2Frontmatter).toContain(
        "Supersedes: docs/specs/2026-12-31-audit-ui-scanner-review-1.md",
      );
      expect(review2Frontmatter).not.toContain("supersedes:");
      const review3Spec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner-review-3.md"),
        "utf8",
      );
      const review3Frontmatter = review3Spec.split("---")[1] ?? "";
      expect(review3Frontmatter).toContain("status: superseded");
      expect(review3Frontmatter).toContain(
        "Supersedes: docs/specs/2026-12-31-audit-ui-scanner-review-2.md",
      );
      expect(review3Frontmatter).not.toContain("supersedes:");
      const review4Spec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner-review-4.md"),
        "utf8",
      );
      const review4Frontmatter = review4Spec.split("---")[1] ?? "";
      expect(review4Frontmatter).toContain("status: superseded");
      expect(review4Frontmatter).toContain(
        "Supersedes: docs/specs/2026-12-31-audit-ui-scanner-review-3.md",
      );
      expect(review4Frontmatter).not.toContain("supersedes:");
      const oldPlan = readFileSync(
        join(process.cwd(), "docs/plans/2026-12-31-audit-ui-scanner.md"),
        "utf8",
      );
      expect(oldPlan.split("---")[1] ?? "").toContain("status: superseded");
      const newPlan = readFileSync(
        join(process.cwd(), "docs/plans/2027-01-01-audit-ui-scanner-simplification.md"),
        "utf8",
      );
      expect(newPlan.split("---")[1] ?? "").toContain("status: superseded");
      const parserPlan = readFileSync(
        join(process.cwd(), "docs/plans/2027-01-01-audit-ui-parser-scanner.md"),
        "utf8",
      );
      expect(parserPlan.split("---")[1] ?? "").toContain("status: superseded");
      const globMatcherPlan = readFileSync(
        join(process.cwd(), "docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md"),
        "utf8",
      );
      const globMatcherPlanFrontmatter = globMatcherPlan.split("---")[1] ?? "";
      expect(globMatcherPlanFrontmatter).toContain("status: superseded");
      expect(globMatcherPlanFrontmatter).toContain(
        "Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner.md",
      );
      const review5Spec = readFileSync(
        join(process.cwd(), "docs/specs/2026-12-31-audit-ui-scanner-review-5.md"),
        "utf8",
      );
      expect(review5Spec.split("---")[1] ?? "").toContain("status: abandoned");
      const parserSpec = readFileSync(
        join(process.cwd(), "docs/specs/2027-01-01-audit-ui-parser-scanner.md"),
        "utf8",
      );
      expect(parserSpec.split("---")[1] ?? "").toContain("status: superseded");
      const review1Spec = readFileSync(
        join(
          process.cwd(),
          "docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md",
        ),
        "utf8",
      );
      const review1Frontmatter = review1Spec.split("---")[1] ?? "";
      expect(review1Frontmatter).toContain("status: superseded");
      expect(review1Frontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner.md",
      );
      const parserReview2Spec = readFileSync(
        join(process.cwd(), "docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md"),
        "utf8",
      );
      const parserReview2Frontmatter = parserReview2Spec.split("---")[1] ?? "";
      expect(parserReview2Frontmatter).toContain("status: superseded");
      expect(parserReview2Frontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-1.md",
      );
      expect(parserReview2Frontmatter).not.toContain("supersedes:");
      const parserReview3Spec = readFileSync(
        join(process.cwd(), "docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md"),
        "utf8",
      );
      const parserReview3Frontmatter = parserReview3Spec.split("---")[1] ?? "";
      expect(parserReview3Frontmatter).toContain("status: superseded");
      expect(parserReview3Frontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-2.md",
      );
      expect(parserReview3Frontmatter).not.toContain("supersedes:");
      const timingPlan = readFileSync(
        join(process.cwd(), "docs/plans/2027-01-01-audit-ui-ci-timing-release.md"),
        "utf8",
      );
      const timingPlanFrontmatter = timingPlan.split("---")[1] ?? "";
      expect(timingPlanFrontmatter).toContain("status: active");
      expect(timingPlanFrontmatter).toContain(
        "Supersedes: docs/plans/2027-01-01-audit-ui-parser-scanner-glob-matcher.md",
      );
      expect(timingPlanFrontmatter).not.toContain("supersedes:");
      const timingSpec = readFileSync(
        join(process.cwd(), "docs/specs/2027-01-01-audit-ui-ci-timing-release.md"),
        "utf8",
      );
      const timingSpecFrontmatter = timingSpec.split("---")[1] ?? "";
      expect(timingSpecFrontmatter).toContain("status: superseded");
      expect(timingSpecFrontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-parser-scanner-review-3.md",
      );
      expect(timingSpecFrontmatter).not.toContain("supersedes:");
      const timingReview1Spec = readFileSync(
        join(
          process.cwd(),
          "docs/specs/2027-01-01-audit-ui-ci-timing-release-review-1.md",
        ),
        "utf8",
      );
      const timingReview1Frontmatter = timingReview1Spec.split("---")[1] ?? "";
      expect(timingReview1Frontmatter).toContain("status: active");
      expect(timingReview1Frontmatter).toContain(
        "Supersedes: docs/specs/2027-01-01-audit-ui-ci-timing-release.md",
      );
      expect(timingReview1Frontmatter).not.toContain("supersedes:");
      const adr0028 = readFileSync(
        join(process.cwd(), "docs/adr/0028-ui-audit-scanner-glob-matcher-dependency.md"),
        "utf8",
      );
      expect(adr0028).toContain("Status: accepted");
      expect(adr0028).toContain("Supersedes in part: [0027](0027-parser-backed-ui-audit-scanner.md)");
      const adr0027 = readFileSync(
        join(process.cwd(), "docs/adr/0027-parser-backed-ui-audit-scanner.md"),
        "utf8",
      );
      expect(adr0027).toContain(
        "Status: superseded in part by [0028](0028-ui-audit-scanner-glob-matcher-dependency.md)",
      );

      const readme = readFileSync(join(process.cwd(), "README.md"), "utf8");
      expect(readme).toContain("| [`audit-ui`](skills/sdlc/audit-ui/SKILL.md) | `sdlc` | user-invoked |");
      const site = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Struct({
          skills: Schema.Array(Schema.Struct({
            description: Schema.String,
            id: Schema.String,
            invocation: Schema.String,
            path: Schema.String,
          })),
        })),
      )(readFileSync(join(process.cwd(), "site/src/generated/skills.json"), "utf8"));
      const siteSkill = site.skills.find((item) => item.id === "audit-ui");
      expect(siteSkill?.invocation).toBe("user-invoked");
      expect(siteSkill?.path).toBe("skills/sdlc/audit-ui/SKILL.md");

      const sdlc = readFileSync(join(process.cwd(), "docs/SDLC.md"), "utf8");
      expect(sdlc).toContain("Last updated: 2027-01-02");
      expect(sdlc).toContain("## UI health audits");
      const todo = readFileSync(join(process.cwd(), "TODO.md"), "utf8");
      expect(todo).toContain("Last updated: 2027-01-01");
      expect(todo).toContain("| 26 | UI health audit skill | accepted 2026-12-31 |");
      expect(todo).toContain("| 27 | Parser-backed UI audit scanner | accepted 2027-01-01 |");
      expect(todo).toContain("See ADR 0027. |");
      expect(todo).toContain("See ADR 0026. |");
      expect(existsSync(join(process.cwd(), "docs/adr/0026-ui-health-audit.md"))).toBe(true);
      expect(
        existsSync(join(process.cwd(), "docs/adr/0027-parser-backed-ui-audit-scanner.md")),
      ).toBe(true);
      expect(existsSync(join(process.cwd(), "docs/adr/0025-ticket-hosted-sdlc-stage-record.md"))).toBe(true);
      expect(existsSync(join(process.cwd(), "docs/adr/0025-ui-health-audit.md"))).toBe(false);
      const workspace = readFileSync(join(process.cwd(), "pnpm-workspace.yaml"), "utf8");
      const workspaceLines = workspace.split("\n");
      const excludeStart = workspaceLines.findIndex((line) =>
        line.startsWith("minimumReleaseAgeExclude:"),
      );
      expect(excludeStart).toBeGreaterThanOrEqual(0);
      const excludeLines: string[] = [];
      for (let index = excludeStart + 1; index < workspaceLines.length; index += 1) {
        const line = workspaceLines[index] ?? "";
        if (line !== "" && !line.startsWith(" ")) break;
        excludeLines.push(line);
      }
      const excludeBlock = excludeLines.join("\n");
      for (const entry of [
        "'@vue/compiler-core@3.5.49'",
        "'@vue/compiler-dom@3.5.49'",
        "'@vue/compiler-sfc@3.5.49'",
        "'@vue/compiler-ssr@3.5.49'",
        "'@vue/shared@3.5.49'",
      ]) {
        expect(excludeBlock).toContain(entry);
      }
      expect(excludeBlock).not.toContain("minimatch");
      expect(excludeBlock).not.toContain("@isaacs");
      const rightSize = readFileSync(join(process.cwd(), "src/core/right-size.test.ts"), "utf8");
      expect(rightSize).toContain('"Last updated: 2027-01-02"');
      expect(rightSize).toContain('"Last updated: 2027-01-01"');
      const traceability = readFileSync(
        join(process.cwd(), "src/core/sdlc-traceability.test.ts"),
        "utf8",
      );
      expect(traceability).toContain('"Last updated: 2027-01-02"');

      const validation = yield* live(validateRepo(process.cwd()));
      expect(validation.ok).toBe(true);
      expect(validation.issues).toEqual([]);
    }),
  );

  it.effect("passes the audit-skills self-audit for audit-ui", () =>
    Effect.gen(function* () {
      const audit = spawnSync(
        process.execPath,
        ["skills/meta/audit-skills/scripts/audit-skills.mjs", "--root", ".", "--skill", "audit-ui"],
        { cwd: process.cwd(), encoding: "utf8" },
      );
      expect(audit.status).toBe(0);
      const parsed = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Struct({
          ok: Schema.Boolean,
          skills: Schema.Array(Schema.Struct({
            checks: Schema.Array(Schema.Struct({
              id: Schema.String,
              status: Schema.String,
            })),
            findings: Schema.Array(Schema.String),
            id: Schema.String,
          })),
        })),
      )(audit.stdout);
      expect(parsed.ok).toBe(true);
      const skill = parsed.skills.find((item) => item.id === "audit-ui");
      expect(skill?.findings).toEqual([]);
      const checks = new Map(skill?.checks.map((check) => [check.id, check.status]));
      expect(checks.get("measurement.report-fields")).toBe("pass");
      expect(checks.get("measurement.report-policy")).toBe("pass");
      expect(checks.get("layout.portability")).toBe("pass");
    }),
  );
});

describe("audit-ui parser scanner", () => {
  it.effect("parses TS/JS/TSX/JSX sources and detects parse diagnostics", () =>
    Effect.gen(function* () {
      for (const [ext, source] of [
        [".ts", "export const x = 1;\n"],
        [".tsx", "export const App = () => <button className=\"bg-[#fff]\">Go</button>;\n"],
        [".js", "export const App = () => <button className=\"bg-[#fff]\">Go</button>;\n"],
        [".jsx", "export const App = () => <button className=\"bg-[#fff]\">Go</button>;\n"],
      ] as const) {
        const result = yield* live(
          parseAuditSource(source, ext, `src/App${ext}`),
        );
        expect(result.parseErrors.count, ext).toBe(0);
        expect(result.rawControls.count, ext).toBe(ext === ".ts" ? 0 : 1);
        expect(result.style.arbitrary, ext).toBe(ext === ".ts" ? 0 : 1);
        expect(result.style.colors, ext).toBe(ext === ".ts" ? 0 : 1);
      }
      const tsButton = yield* live(
        parseAuditSource(
          "export const App = () => <button className=\"bg-[#fff]\">Go</button>;\n",
          ".ts",
          "src/App.ts",
        ),
      );
      expect(tsButton.parseErrors.count).toBe(4);
      expect(tsButton.parseErrors.firstLine).toBe(1);
      expect(tsButton.rawControls.count).toBe(0);
      expect(tsButton.style.arbitrary).toBe(0);
      expect(tsButton.style.colors).toBe(0);
      expect(tsButton.style.inline).toBe(0);
      const bad = yield* live(parseAuditSource("const x = ;\n", ".tsx", "src/Bad.tsx"));
      expect(bad.parseErrors.count).toBe(1);
      expect(bad.parseErrors.firstLine).toBe(1);
    }),
  );

  it.effect("emits parser evidence gaps and partial outcomes", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-bad");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']"),
      );
      writeFile(
        root,
        "src/Bad.tsx",
        'const x = ;\nconst secret = "sk-secret-123";\nexport const App = () => <button className="bg-[#fff]">Go</button>;\n',
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
      );
      expect(result.outcome).toBe("partial");
      expect(result.recommendation).toBe("revise");
      expect(findCheck(result, "evidence")?.evidence).toBe(
        "skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=0",
      );
      const gaps = result.findings.filter((finding) =>
        finding.summary.startsWith("ui/evidence-gap:"),
      );
      expect(gaps).toHaveLength(1);
      expect(gaps[0]).toEqual({
        evidence: "path=src/Bad.tsx; kind=parse; count=1; line=1",
        id: "F1",
        location: "src/Bad.tsx",
        severity: "medium",
        summary:
          "ui/evidence-gap: Unparseable source at src/Bad.tsx; evidence is incomplete. Fix the syntax and rerun.",
      });
      expect(result.humanReview.required).toBe(true);
      expect(result.humanReview.reasons).toContain("evidence-gap");
      expect(result.humanReview.reasons).toContain("partial-scan");
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(1);
      expect(result.metrics["ui.inline_styles"]).toBe(0);
      expect(result.metrics["ui.type_assertions"]).toBe(0);
      expect(result.metrics["ui.try_catch_blocks"]).toBe(0);
      const audit = readFileSync(join(root, result.auditPath ?? ""), "utf8");
      const report = readFileSync(join(root, result.reportPath ?? ""), "utf8");
      for (const text of [JSON.stringify(result), audit, report]) {
        expect(text).not.toContain("sk-secret-123");
        expect(text).not.toContain("parser failed");
        expect(text).not.toContain("Maximum call stack");
        expect(text).not.toContain("RangeError");
      }
    }),
  );

  it.effect("maps parser metrics for imports props styles and guardrails", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-metrics");
      writeConfig(
        root,
        configFrontmatter(
          [
            "schemaVersion: 1",
            "sources: ['src/**/*.{ts,tsx,js,jsx}']",
            "primitives:",
            "  paths: ['src/components/**/*.tsx']",
            "  imports: ['@app/ui']",
          ].join("\n"),
        ),
      );
      writeFile(
        root,
        "src/components/Button.tsx",
        [
          "export interface ButtonProps { disabled?: boolean; headerProps?: unknown; className?: string }",
          "export const Button = ({ disabled }: { disabled?: boolean }) => <button>{String(disabled)}</button>;",
        ].join("\n"),
      );
      writeFile(
        root,
        "src/App.tsx",
        [
          "import { Button } from '@app/ui';",
          "import type { T } from '@app/ui';",
          "import { type U, V } from '@app/ui';",
          "const raw = value as Foo;",
          "const ok = value as const;",
          "const sat = value satisfies Foo;",
          "const non = value!;",
          "function run() { try { x(); } catch { y(); } }",
          "export const App = () => <div className=\"bg-[#fff] text-[13px]\" style={{ color: '#000' }}><button>Go</button></div>;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("pass");
      expect(result.metrics["ui.primitive_imports"]).toBe(2);
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(2);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(2);
      expect(result.metrics["ui.inline_styles"]).toBe(1);
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.try_catch_blocks"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(2);
      expect(result.metrics["ui.primitive_override_props"]).toBe(1);
      expect(result.metrics["ui.primitive_class_escape_hatches"]).toBe(1);
    }),
  );

  it.effect("combines Vue parse and unsupported evidence gaps per file", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-vue-combined");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"),
      );
      writeFile(
        root,
        "src/App.vue",
        '<script setup src="./x.ts"></script><template><div></template>',
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).toBe("partial");
      const gaps = result.findings.filter((f) => f.summary.startsWith("ui/evidence-gap:"));
      expect(gaps).toHaveLength(1);
      expect(gaps[0]?.summary).toBe(
        "ui/evidence-gap: Unparseable source and unsupported blocks at src/App.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
      );
      expect(gaps[0]?.evidence).toBe(
        "path=src/App.vue; kind=parse+unsupported; count=2; line=1",
      );
      expect(gaps[0]?.location).toBe("src/App.vue");
      expect(findCheck(result, "evidence")?.evidence).toBe(
        "skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=1",
      );
      expect(result.assumptions).toEqual([
        {
          impact: "low",
          text: "Skipped external Vue SFC block: src/App.vue:1; src attributes are not followed.",
        },
      ]);
    }),
  );

  it.effect("classifies Vue unsupported blocks and src blocks without duplicate findings", () =>
    Effect.gen(function* () {
      const cases = [
        {
          assumptions: [
            {
              impact: "low" as const,
              text: "Skipped external Vue SFC block: src/App.vue:1; src attributes are not followed.",
            },
          ],
          content:
            '<template lang="pug"><button class="bg-[#fff]">Go</button></template><script lang="coffee">x = 1</script><style src="./x.css"></style>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=3",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=3; line=1",
          id: "unsupported-a",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [],
          content: '<script lang="coffee">x = 1</script><template><div /></template>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=1; line=1",
          id: "unsupported-b",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [
            {
              impact: "low" as const,
              text: "Skipped external Vue SFC block: src/App.vue:1; src attributes are not followed.",
            },
          ],
          content: '<script src="./x.js"></script><template><div /></template>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=1; line=1",
          id: "unsupported-c",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [
            {
              impact: "low" as const,
              text: "Skipped external Vue SFC block: src/App.vue:1; src attributes are not followed.",
            },
          ],
          content: '<style src="./x.css"></style><template><div /></template>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=1; line=1",
          id: "unsupported-d",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [],
          content: '<template><div /></template>\n\n<script lang="coffee">\nx=1\n</script>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=1; line=3",
          id: "unsupported-e",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [
            {
              impact: "low" as const,
              text: "Skipped external Vue SFC block: src/App.vue:2; src attributes are not followed.",
            },
          ],
          content: '<template><div /></template>\n<script src="./x.js"></script>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=0; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=unsupported; count=1; line=2",
          id: "unsupported-f",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          assumptions: [],
          content:
            '<template><div /></template>\n<script lang="coffee">x=1</script>\n<script setup lang="ts">\n\nconst x = ;\n</script>',
          evidence: "skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=1",
          findingEvidence: "path=src/App.vue; kind=parse+unsupported; count=2; line=2",
          id: "unsupported-g",
          summary:
            "ui/evidence-gap: Unparseable source and unsupported blocks at src/App.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`parser-vue-${item.id}`);
        writeConfig(root, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"));
        writeFile(root, "src/App.vue", item.content);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        const gaps = result.findings.filter((finding) =>
          finding.summary.startsWith("ui/evidence-gap:"),
        );
        expect(gaps, item.id).toHaveLength(1);
        expect(gaps[0], item.id).toEqual({
          evidence: item.findingEvidence,
          id: "F1",
          location: "src/App.vue",
          severity: "medium",
          summary: item.summary,
        });
        expect(result.assumptions, item.id).toEqual(item.assumptions);
        expect(findCheck(result, "evidence")?.evidence, item.id).toBe(item.evidence);
        expect(result.outcome, item.id).toBe("partial");
        if (item.id === "unsupported-a") {
          expect(result.metrics["ui.raw_controls"]).toBe(0);
          expect(result.metrics["ui.raw_color_literals"]).toBe(0);
          expect(result.metrics["ui.arbitrary_value_classes"]).toBe(0);
          expect(result.metrics["ui.inline_styles"]).toBe(0);
        }
      }
    }),
  );

  it.effect("handles duplicate Vue content across files and repeated scans", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-vue-cache");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"),
      );
      const source = '<template lang="pug"><div /></template><script lang="coffee">x = 1</script>';
      writeFile(root, "src/A.vue", source);
      writeFile(root, "src/B.vue", source);
      const first = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      const firstGaps = first.findings.filter((f) => f.summary.startsWith("ui/evidence-gap:"));
      expect(firstGaps).toHaveLength(2);
      expect(firstGaps.map((f) => f.location)).toEqual(["src/A.vue", "src/B.vue"]);
      expect(firstGaps.map((f) => f.evidence)).toEqual([
        "path=src/A.vue; kind=unsupported; count=2; line=1",
        "path=src/B.vue; kind=unsupported; count=2; line=1",
      ]);
      expect(JSON.stringify(first)).not.toContain("src/A.vue#");
      expect(JSON.stringify(first)).not.toContain("src/B.vue#");
      const second = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      const secondGaps = second.findings.filter((f) => f.summary.startsWith("ui/evidence-gap:"));
      expect(secondGaps).toEqual([
        {
          evidence: "path=src/A.vue; kind=unsupported; count=2; line=1",
          id: "F1",
          location: "src/A.vue",
          severity: "medium",
          summary:
            "ui/evidence-gap: Unsupported block at src/A.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          evidence: "path=src/B.vue; kind=unsupported; count=2; line=1",
          id: "F2",
          location: "src/B.vue",
          severity: "medium",
          summary:
            "ui/evidence-gap: Unsupported block at src/B.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
      ]);

      const srcRoot = tempRepo("parser-vue-cache-src");
      writeConfig(srcRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"));
      const srcSource = '<template><div /></template><script src="./x.js"></script>';
      writeFile(srcRoot, "src/A.vue", srcSource);
      writeFile(srcRoot, "src/B.vue", srcSource);
      const srcScan = yield* live(
        auditUi({ root: srcRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      const srcGaps = srcScan.findings.filter((f) => f.summary.startsWith("ui/evidence-gap:"));
      expect(srcGaps).toHaveLength(2);
      expect(srcGaps.map((f) => f.evidence)).toEqual([
        "path=src/A.vue; kind=unsupported; count=1; line=1",
        "path=src/B.vue; kind=unsupported; count=1; line=1",
      ]);
      expect(srcScan.assumptions).toEqual([
        {
          impact: "low",
          text: "Skipped external Vue SFC block: src/A.vue:1; src attributes are not followed.",
        },
        {
          impact: "low",
          text: "Skipped external Vue SFC block: src/B.vue:1; src attributes are not followed.",
        },
      ]);
    }),
  );

  it.effect("keeps Vue script JSX out of raw control and style metrics", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-vue-jsx");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"),
      );
      writeFile(
        root,
        "src/ScriptJsx.vue",
        '<script lang="tsx">const x = <button className="bg-[#fff]" style={{ color: "#000" }}>Go</button>;</script><template><div /></template>',
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.raw_controls"]).toBe(0);
      expect(result.metrics["ui.raw_color_literals"]).toBe(0);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(0);
      expect(result.metrics["ui.inline_styles"]).toBe(0);
    }),
  );

  it.effect("glob equivalence and source contract", () =>
    Effect.gen(function* () {
      expect(typeof matchesUiGlob).toBe("function");
      expect(matchesUiGlob("src/App.tsx", "**/*.tsx")).toBe(true);
      expect(matchesUiGlob("App.tsx", "**/*.tsx")).toBe(true);
      expect(matchesUiGlob("src/App.vue", "**/*.tsx")).toBe(false);
      expect(matchesUiGlob("src/a/b.ts", "src/**")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/**")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/*.ts")).toBe(true);
      expect(matchesUiGlob("src/a/b.ts", "src/*.ts")).toBe(false);
      expect(matchesUiGlob("src/a.ts", "src/?.ts")).toBe(true);
      expect(matchesUiGlob("src/ab.ts", "src/?.ts")).toBe(false);
      expect(matchesUiGlob("src/a.ts", "src/{a,b}.ts")).toBe(true);
      expect(matchesUiGlob("src/b.ts", "src/{a,b}.ts")).toBe(true);
      expect(matchesUiGlob("src/c.ts", "src/{a,b}.ts")).toBe(false);
      expect(matchesUiGlob("a/b/c.ts", "**/**/c.ts")).toBe(true);
      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      expect(source).toContain("config.sources.map(createUiGlobMatcher)");
      expect(source).toContain("config.stories.map(createUiGlobMatcher)");
      expect(source).toContain("config.ignore.map(createUiGlobMatcher)");
      expect(source).toContain("config.primitives.paths.map(createUiGlobMatcher)");
      expect(source).toContain("new Minimatch(normalized, uiGlobOptions)");
      expect(source).toContain("maxGlobstarRecursion: uiGlobMaxGlobstarRecursion");
      expect(source).toContain("if (relativePosixPath.length > uiGlobMaxPathLength) return false;");
      expect(source).toContain("if (normalized.length > uiGlobMaxNormalizedPatternLength) return undefined;");
      expect(source).not.toContain("compileUiGlob");
      expect(source).not.toContain("matchUiGlobTokens");
      expect(source).not.toContain("GlobToken");
      const matchesAnyBody = source.slice(
        source.indexOf("function matchesAny"),
        source.indexOf("function maybeWrite"),
      );
      expect(matchesAnyBody).toContain("matchers.some((matcher) => matcher(relativePath))");
      expect(matchesAnyBody).not.toContain("matchesUiGlob");
      const matchesUiGlobBody = source.slice(
        source.indexOf("export function matchesUiGlob"),
        source.indexOf("export function parseAuditUiArgs"),
      );
      expect(matchesUiGlobBody).toContain("createUiGlobMatcher(pattern)(relativePosixPath)");
      expect(matchesUiGlobBody).not.toContain("uiGlobMaxPathLength");
    }),
  );

  it.effect("keeps blocked writes free of side effects across containment, suffix, symlink, and permission cases", () =>
    Effect.gen(function* () {
      const containmentRoot = tempRepo("parser-blocked-a");
      writeFile(containmentRoot, "ui-audit.md", defaultConfig());
      writeFile(containmentRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const containmentOutside = tempRepo("parser-blocked-a-outside");
      symlinkSync(containmentOutside, join(containmentRoot, "docs"));
      const containmentLink = readlinkSync(join(containmentRoot, "docs"));
      const containment = yield* live(
        auditUi({
          configPath: "ui-audit.md",
          root: containmentRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(containment.outcome).toBe("blocked");
      expect(containment.blockedReason).toBe("output-containment-failed");
      expect(lstatSync(join(containmentRoot, "docs")).isSymbolicLink()).toBe(true);
      expect(readlinkSync(join(containmentRoot, "docs"))).toBe(containmentLink);
      expect(readdirSync(containmentOutside)).toEqual([]);
      expect(existsSync(join(containmentOutside, "audits"))).toBe(false);
      expect(existsSync(join(containmentOutside, "reports"))).toBe(false);
      expect(tempFilesUnder(containmentRoot)).toEqual([]);
      expect(tempFilesUnder(containmentOutside)).toEqual([]);

      const suffixRoot = tempRepo("parser-blocked-b");
      writeConfig(suffixRoot);
      componentWithStory(suffixRoot);
      writeFile(suffixRoot, "src/App.tsx", "export const App = () => <div />;\n");
      for (const suffix of ["", ...Array.from({ length: 99 }, (_, index) => `-${index + 2}`)]) {
        writeFile(suffixRoot, `docs/audits/2026-12-31-ui-parser-blocked-b${suffix}.md`, "old");
        writeFile(
          suffixRoot,
          `docs/reports/audit-ui-2026-12-31-ui-parser-blocked-b${suffix}.report.json`,
          "{}",
        );
      }
      const auditsBefore = readdirSync(join(suffixRoot, "docs/audits")).sort();
      const reportsBefore = readdirSync(join(suffixRoot, "docs/reports")).sort();
      const suffixResult = yield* live(
        auditUi({
          root: suffixRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(suffixResult.outcome).toBe("blocked");
      expect(suffixResult.blockedReason).toBe("artifact-suffix-exhausted");
      expect(suffixResult.auditPath).toBeUndefined();
      expect(suffixResult.reportPath).toBeUndefined();
      expect(readdirSync(join(suffixRoot, "docs/audits")).sort()).toEqual(auditsBefore);
      expect(readdirSync(join(suffixRoot, "docs/reports")).sort()).toEqual(reportsBefore);
      expect(tempFilesUnder(suffixRoot)).toEqual([]);

      const symlinkRoot = tempRepo("parser-blocked-c");
      writeConfig(symlinkRoot);
      componentWithStory(symlinkRoot);
      writeFile(symlinkRoot, "src/App.tsx", "export const App = () => <div />;\n");
      mkdir(symlinkRoot, "docs/audits");
      mkdir(symlinkRoot, "docs/reports");
      const symlinkOutside = tempRepo("parser-blocked-c-outside");
      const symlinkTarget = join(symlinkOutside, "existing.report.json");
      writeFileSync(symlinkTarget, "existing", "utf8");
      const reportDestination = join(
        symlinkRoot,
        "docs/reports/audit-ui-2026-12-31-ui-parser-blocked-c.report.json",
      );
      symlinkSync(symlinkTarget, reportDestination);
      const symlinkAuditsBefore = readdirSync(join(symlinkRoot, "docs/audits")).sort();
      const symlinkReportsBefore = readdirSync(join(symlinkRoot, "docs/reports")).sort();
      const symlinkResult = yield* live(
        auditUi({
          root: symlinkRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(symlinkResult.outcome).toBe("blocked");
      expect(symlinkResult.blockedReason).toBe("output-containment-failed");
      expect(symlinkResult.auditPath).toBeUndefined();
      expect(symlinkResult.reportPath).toBeUndefined();
      expect(lstatSync(reportDestination).isSymbolicLink()).toBe(true);
      expect(readlinkSync(reportDestination)).toBe(symlinkTarget);
      expect(readFileSync(symlinkTarget, "utf8")).toBe("existing");
      expect(readdirSync(join(symlinkRoot, "docs/audits")).sort()).toEqual(symlinkAuditsBefore);
      expect(readdirSync(join(symlinkRoot, "docs/reports")).sort()).toEqual(symlinkReportsBefore);
      expect(
        existsSync(join(symlinkRoot, "docs/audits/2026-12-31-ui-parser-blocked-c.md")),
      ).toBe(false);
      expect(
        existsSync(
          join(
            symlinkRoot,
            "docs/reports/audit-ui-2026-12-31-ui-parser-blocked-c-2.report.json",
          ),
        ),
      ).toBe(false);
      expect(tempFilesUnder(symlinkRoot)).toEqual([]);

      const permissionRoot = tempRepo("parser-blocked-d");
      writeConfig(permissionRoot);
      componentWithStory(permissionRoot);
      writeFile(permissionRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const permissionResult = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          makeDirectory: (dir, options) =>
            dir.endsWith("docs/audits")
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: "PermissionDenied",
                    description: "makeDirectory denied",
                    method: "makeDirectory",
                    module: "FileSystem",
                    pathOrDescriptor: dir,
                  }),
                )
              : fs.makeDirectory(dir, options),
        }),
        auditUi({
          root: permissionRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: true,
        }),
      );
      expect(permissionResult.outcome).toBe("blocked");
      expect(permissionResult.blockedReason).toBe("artifact-write-failed");
      expect(permissionResult.auditPath).toBeUndefined();
      expect(permissionResult.reportPath).toBeUndefined();
      expect(tempFilesUnder(permissionRoot)).toEqual([]);
    }),
  );

  it.effect("has parser exports and no hand-written lexical scanner declarations", () =>
    Effect.gen(function* () {
      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      expect(typeof parseAuditSource).toBe("function");
      expect(typeof matchesUiGlob).toBe("function");
      expect(source).not.toContain("compileUiGlob");
      expect(source).not.toContain("matchUiGlobTokens");
      expect(source).not.toContain("GlobToken");
      expect(source).not.toContain("globstarSlash");
      expect(source).not.toContain("token.kind ===");
      expect(source).toContain('from "minimatch"');
      expect(source).toContain("const uiGlobMaxPatternLength = 1024;");
      expect(source).toContain("const uiGlobMaxPathLength = 4096;");
      expect(source).toContain("const uiGlobMaxNormalizedPatternLength = 2048;");
      expect(source).toContain("const uiGlobMaxBraceAlternatives = 64;");
      expect(source).toContain("const uiGlobMaxBraceExpandedChars = 65536;");
      expect(source).toContain("const uiGlobMaxGlobstarRecursion = 200;");
      expect(source).toContain("function createUiGlobMatcher");
      for (const removed of [
        "function lexMarkupCode",
        "function buildDelimiterIndex",
        "function buildGenericArrowLineMap",
        "function extractVueParts",
        "function scanTemplateTags",
        "function parseVueProps",
        "function parseTsProps",
        "function extractStyleContexts",
        "function countTypeAssertions",
        "function countTryBlocksInBlocks",
        "function parseObjectTypeMembers",
        "function parseStaticStringLiteral",
        "function parseStaticStyleObjectValue",
        "function readWordAt",
        "function skipWhitespace",
        "function splitTopLevelParts",
        "function enclosingKindsAt",
        "function findAngleBody",
        "function findBlockBodyAt",
        "function findNextOpenBraceBounded",
        "function firstAtOrAfter",
        "function firstStrictlyAfter",
        "function jsxStartAllowedAt",
        "function regexAllowedAfterToken",
        "function makeLineLookup",
      ]) {
        expect(source).not.toContain(removed);
      }
    }),
  );
  it.effect("handles parser exception deep nesting as partial zero metrics", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-deep");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  paths: ['src/components/**/*.ts']",
        ),
      );
      writeFile(root, "src/Deep.ts", "(".repeat(20000) + "0" + ")".repeat(20000));
      writeFile(root, "src/App.ts", "export const x = value as Foo;\n");
      const start = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
      expect(result.outcome).toBe("partial");
      const gaps = result.findings.filter((finding) =>
        finding.summary.startsWith("ui/evidence-gap:"),
      );
      expect(gaps).toHaveLength(1);
      expect(gaps[0]?.summary).toBe(
        "ui/evidence-gap: Unparseable source at src/Deep.ts; evidence is incomplete. Fix the syntax and rerun.",
      );
      expect(gaps[0]?.evidence).toBe("path=src/Deep.ts; kind=parse; count=1; line=1");
      expect(gaps[0]?.location).toBe("src/Deep.ts");
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.try_catch_blocks"]).toBe(0);
      expect(result.metrics["ui.raw_controls"]).toBe(0);
      expect(findCheck(result, "evidence")?.evidence).toBe(
        "skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=0",
      );
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("parser failed");
      expect(serialized).not.toContain("Maximum call stack");
      expect(serialized).not.toContain("RangeError");
    }),
  );

  it.effect("classifies Vue parse errors and structural cases exactly", () =>
    Effect.gen(function* () {
      const cases: { content: string; evidence: string; summary: string }[] = [
        {
          content: "<template><div></template>",
          evidence: "path=src/App.vue; kind=parse; count=1; line=1",
          summary: "ui/evidence-gap: Unparseable source at src/App.vue; evidence is incomplete. Fix the syntax and rerun.",
        },
        {
          content: "<template><div /></template>\n<style vars>\n.a{}\n</style>",
          evidence: "path=src/App.vue; kind=parse; count=1; line=2",
          summary: "ui/evidence-gap: Unparseable source at src/App.vue; evidence is incomplete. Fix the syntax and rerun.",
        },
        {
          content: "<template><div>{{ ( }}</div></template>",
          evidence: "path=src/App.vue; kind=parse; count=1; line=1",
          summary: "ui/evidence-gap: Unparseable source at src/App.vue; evidence is incomplete. Fix the syntax and rerun.",
        },
        {
          content: '<script setup src="./x.ts"></script><style vars>.a{}</style><template><div /></template>',
          evidence: "path=src/App.vue; kind=parse+unsupported; count=2; line=1",
          summary: "ui/evidence-gap: Unparseable source and unsupported blocks at src/App.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
        },
        {
          content: '<style src="./x.css"></style>',
          evidence: "path=src/App.vue; kind=parse+unsupported; count=2; line=1",
          summary: "ui/evidence-gap: Unparseable source and unsupported blocks at src/App.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
        },
      ];
      for (const item of cases) {
        const root = tempRepo("parser-vue-error");
        writeConfig(root, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"));
        writeFile(root, "src/App.vue", item.content);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome).toBe("partial");
        const gaps = result.findings.filter((finding) =>
          finding.summary.startsWith("ui/evidence-gap:"),
        );
        expect(gaps).toHaveLength(1);
        expect(gaps[0]).toMatchObject({
          evidence: item.evidence,
          location: "src/App.vue",
          severity: "medium",
          summary: item.summary,
        });
        expect(JSON.stringify(result)).not.toContain("parser failed");
      }
    }),
  );

  it.effect("handles Vue script lang mapping and unsupported script fixtures", () =>
    Effect.gen(function* () {
      for (const lang of ["js", "jsx", "ts", "tsx"] as const) {
        const source =
          `<script lang="${lang}">\n` +
          'import { Button } from "@app/ui";\n' +
          "const cast = value as Foo;\n" +
          "try { work(); } catch { recover(); }\n" +
          "defineProps({ disabled: { type: Boolean } });\n" +
          (lang === "jsx" || lang === "tsx"
            ? 'const jsx = <button className="bg-[#fff]" style={{ color: "#000" }}>Go</button>;\n'
            : "") +
          "</script>\n<template><div /></template>\n";
        const analysis = yield* live(parseAuditSource(source, ".vue", "src/App.vue"));
        expect(analysis.parseErrors.count, lang).toBe(0);
        expect(analysis.imports, lang).toEqual([{ bindings: 1, specifier: "@app/ui" }]);
        expect(analysis.typeAssertions.count, lang).toBe(1);
        expect(analysis.tryBlocks.count, lang).toBe(1);
        expect(analysis.props.props, lang).toEqual([{ boolean: true, name: "disabled" }]);
        expect(analysis.rawControls.count, lang).toBe(0);
        expect(analysis.style.arbitrary, lang).toBe(0);
        expect(analysis.style.colors, lang).toBe(0);
        expect(analysis.style.inline, lang).toBe(0);
      }
      const unsupportedRoot = tempRepo("parser-vue-unsupported-single");
      writeConfig(
        unsupportedRoot,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"),
      );
      writeFile(
        unsupportedRoot,
        "src/App.vue",
        '<script lang="coffee">x = 1</script><template><div /></template>',
      );
      const unsupported = yield* live(
        auditUi({ root: unsupportedRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      const gaps = unsupported.findings.filter((f) =>
        f.summary.startsWith("ui/evidence-gap:"),
      );
      expect(gaps).toHaveLength(1);
      expect(gaps[0]).toEqual({
        evidence: "path=src/App.vue; kind=unsupported; count=1; line=1",
        id: "F1",
        location: "src/App.vue",
        severity: "medium",
        summary:
          "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
      });
      expect(JSON.stringify(unsupported)).not.toContain("parser failed");
    }),
  );

  it.effect("combines symlink unreadable parse and unsupported evidence string", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-evidence-combined");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.{ts,tsx,vue}']"),
      );
      writeFile(root, "src/Bad.tsx", "const x = ;\n");
      writeFile(root, "src/App.vue", '<template lang="pug"><div /></template><script>x = 1</script>');
      writeFile(root, "src/Unreadable.tsx", "export const U = () => <div />;\n");
      chmodSync(join(root, "src/Unreadable.tsx"), 0o000);
      mkdir(root, "outside");
      writeFile(root, "outside/Outside.tsx", "export const O = () => <div />;\n");
      symlinkSync(join(root, "outside/Outside.tsx"), join(root, "src/Link.tsx"));
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(findCheck(result, "evidence")?.evidence).toBe(
        "skipped symlinks=1; unreadable=1; parse errors=1; unsupported blocks=1",
      );
      const gaps = result.findings.filter((finding) =>
        finding.summary.startsWith("ui/evidence-gap:"),
      );
      expect(gaps).toEqual([
        {
          evidence: "path=src/App.vue; kind=unsupported; count=1; line=1",
          id: "F1",
          location: "src/App.vue",
          severity: "medium",
          summary:
            "ui/evidence-gap: Unsupported block at src/App.vue; evidence is incomplete. Remove or convert the block and rerun.",
        },
        {
          evidence: "path=src/Bad.tsx; kind=parse; count=1; line=1",
          id: "F2",
          location: "src/Bad.tsx",
          severity: "medium",
          summary:
            "ui/evidence-gap: Unparseable source at src/Bad.tsx; evidence is incomplete. Fix the syntax and rerun.",
        },
        {
          evidence: "path=src/Link.tsx; kind=symlink; count=1",
          id: "F3",
          location: "src/Link.tsx",
          severity: "medium",
          summary:
            "ui/evidence-gap: Skipped symlink at src/Link.tsx; evidence is incomplete. Remove the symlink or make the file readable and rerun.",
        },
        {
          evidence: "path=src/Unreadable.tsx; kind=unreadable; count=1",
          id: "F4",
          location: "src/Unreadable.tsx",
          severity: "medium",
          summary:
            "ui/evidence-gap: Skipped unreadable at src/Unreadable.tsx; evidence is incomplete. Remove the symlink or make the file readable and rerun.",
        },
      ]);
      chmodSync(join(root, "src/Unreadable.tsx"), 0o644);
    }),
  );

  it.effect("counts exact color literals across hex, function, boundary, and unclosed cases", () =>
    Effect.gen(function* () {
      const cases = [
        {
          expected: 6,
          value: "#fff #ffff #ffffff #ffffffff #fffff #fffffff #abcx #123- #ABC",
        },
        {
          expected: 6,
          value: "rgb(1) rgba(2) hsl(3) hsla(4) xrgb(5) -rgb(6) RGB(7)",
        },
        { expected: 1, value: "rgb(#fff)" },
        { expected: 2, value: "rgb(rgb(#fff #000" },
      ];
      for (const item of cases) {
        const analysis = yield* live(
          parseAuditSource(
            `export const App = () => <button style="${item.value}">Go</button>;`,
            ".tsx",
            "src/App.tsx",
          ),
        );
        expect(analysis.style.colors, item.value).toBe(item.expected);
      }
      const vueMixed = yield* live(
        parseAuditSource(
          '<template><button style="rgb(rgb(#fff">Go</button></template>',
          ".vue",
          "src/App.vue",
        ),
      );
      expect(vueMixed.style.colors).toBe(1);
      expect(vueMixed.style.inline).toBe(1);
    }),
  );

  it.effect("keeps R9-6 mixed color counting after unclosed color functions", () =>
    Effect.gen(function* () {
      const mixed = yield* live(
        parseAuditSource(
          'export const App = () => <button style="rgb(rgb(#fff">Go</button>;',
          ".tsx",
          "src/App.tsx",
        ),
      );
      expect(mixed.style.colors).toBe(1);
      expect(mixed.style.inline).toBe(1);
      const start = startCpu();
      const scaled = yield* live(
        parseAuditSource(
          `export const App = () => <button style="${"rgb(".repeat(160000)}#fff #000">Go</button>;`,
          ".tsx",
          "src/App.tsx",
        ),
      );
      expect(scaled.style.colors).toBe(2);
      expect(scaled.style.inline).toBe(1);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
      const vueMixed = yield* live(
        parseAuditSource(
          '<template><button style="rgb(rgb(#fff">Go</button></template>',
          ".vue",
          "src/App.vue",
        ),
      );
      expect(vueMixed.style.colors).toBe(1);
      expect(vueMixed.style.inline).toBe(1);
      const vueStart = startCpu();
      const vueScaled = yield* live(
        parseAuditSource(
          `<template><button style="${"rgb(".repeat(160000)}#fff #000">Go</button></template>`,
          ".vue",
          "src/App.vue",
        ),
      );
      expect(vueScaled.style.colors).toBe(2);
      expect(vueScaled.style.inline).toBe(1);
      expect(cpuElapsedMs(vueStart)).toBeLessThan(cpuBudgetMs.small);
    }),
  );

  it.effect("bounds repeated long color literal scans after tier-up", () =>
    Effect.gen(function* () {
      const fixture = `export const App = () => <button style="${"rgb(".repeat(80000)}#fff #000">Go</button>;`;
      const start = startCpu();
      for (let index = 0; index < 8; index += 1) {
        const analysis = yield* live(
          parseAuditSource(fixture, ".tsx", "src/App.tsx"),
        );
        expect(analysis.style.colors).toBe(2);
        expect(analysis.style.inline).toBe(1);
      }
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
    }),
  );

  it.effect("runs copied bundle without node_modules on TSX and Vue fixtures", () =>
    Effect.gen(function* () {
      const root = tempRepo("parser-bundle");
      const skillCopy = join(root, "audit-ui-skill");
      mkdir(root, ".");
      const sourceSkill = join(process.cwd(), "skills/sdlc/audit-ui");
      const copy = spawnSync("cp", ["-R", sourceSkill, skillCopy], { encoding: "utf8" });
      expect(copy.status).toBe(0);
      const bundle = join(skillCopy, "scripts/audit-ui.mjs");
      const bundleText = readFileSync(bundle, "utf8");
      expect(bundleText.split("\n")[0]).toBe(
        "// GENERATED from src/skill-scripts/sdlc/audit-ui/audit-ui.ts. Do not edit by hand.",
      );
      expect(bundleText).not.toContain('from"typescript"');
      expect(bundleText).not.toContain('from"@vue/compiler-sfc"');
      expect(bundleText).not.toContain('from"@vue/compiler-dom"');
      expect(bundleText).not.toContain('from"minimatch"');
      expect(bundleText).not.toContain('from"@isaacs/nonrecursive-glob-match"');
      expect(bundleText).not.toContain('from"brace-expansion"');
      expect(bundleText).not.toContain('from"balanced-match"');
      const imported: typeof import("./audit-ui") = yield* Effect.tryPromise({
        catch: () => new CliError({ message: "bundle import failed" }),
        try: () => import(pathToFileURL(bundle).href),
      });
      expect(imported.matchesUiGlob("src/App.tsx", "**/*.{ts,tsx}")).toBe(true);
      expect(imported.matchesUiGlob("src/App.vue", "**/*.{ts,tsx}")).toBe(false);
      expect("compileUiGlob" in imported).toBe(false);
      expect("matchUiGlobTokens" in imported).toBe(false);
      const tsxAnalysis = yield* live(
        imported.parseAuditSource(
          'export const App = () => <button className="bg-[#fff]">Go</button>;\n',
          ".tsx",
          "src/App.tsx",
        ),
      );
      expect(tsxAnalysis.parseErrors.count).toBe(0);
      expect(tsxAnalysis.rawControls.count).toBe(1);
      expect(tsxAnalysis.style.arbitrary).toBe(1);
      expect(tsxAnalysis.style.colors).toBe(1);
      const vueAnalysis = yield* live(
        imported.parseAuditSource('<template lang="pug"><div /></template>', ".vue", "src/App.vue"),
      );
      expect(vueAnalysis.parseErrors.count).toBe(0);
      expect(vueAnalysis.unsupportedBlocks.count).toBe(1);
      expect(vueAnalysis.unsupportedBlocks.firstLine).toBe(1);
      const badAnalysis = yield* live(
        imported.parseAuditSource("const x = ;\n", ".tsx", "src/Bad.tsx"),
      );
      expect(badAnalysis.parseErrors.count).toBe(1);
      const fixtureRoot = tempRepo("parser-bundle-fixture");
      writeConfig(fixtureRoot, defaultConfig());
      writeFile(fixtureRoot, "src/App.tsx", "export const App = () => <button>Go</button>;\n");
      writeFile(fixtureRoot, "src/View.vue", "<template><button>Go</button></template>");
      const run = spawnSync(
        process.execPath,
        [bundle, "--root", fixtureRoot],
        { encoding: "utf8" },
      );
      expect(run.status).toBe(0);
      const report = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(ReportSchema))(run.stdout);
      expect(report.outcome).toBe("pass");
      expect(report.metrics["ui.raw_controls"]).toBe(2);
    }),
  );

  it.effect("meets parser scaling bounds and template absolute line mapping", () =>
    Effect.gen(function* () {
      const tsxRoot = tempRepo("parser-scale-tsx");
      writeConfig(tsxRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']"));
      writeFile(
        tsxRoot,
        "src/App.tsx",
        Array.from({ length: 4000 }, (_, index) => `export const C${index} = () => <button className="bg-[#fff] text-[13px]">Go</button>;`).join("\n") + "\n",
      );
      let start = startCpu();
      const tsx = yield* live(auditUi({ root: tsxRoot, skillVersion: "sha256:test", today: "2026-12-31" }));
      expect(tsx.metrics["ui.raw_controls"]).toBe(4000);
      expect(tsx.metrics["ui.raw_color_literals"]).toBe(4000);
      expect(tsx.metrics["ui.arbitrary_value_classes"]).toBe(8000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.medium);

      const vueRoot = tempRepo("parser-scale-vue");
      writeConfig(vueRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']"));
      writeFile(
        vueRoot,
        "src/Page.vue",
        `<template>${'<button class="bg-[#fff] text-[13px]">Go</button>'.repeat(1000)}</template>`,
      );
      start = startCpu();
      const vue = yield* live(auditUi({ root: vueRoot, skillVersion: "sha256:test", today: "2026-12-31" }));
      expect(vue.metrics["ui.raw_controls"]).toBe(1000);
      expect(vue.metrics["ui.raw_color_literals"]).toBe(1000);
      expect(vue.metrics["ui.arbitrary_value_classes"]).toBe(2000);
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);

      const cmpRoot = tempRepo("parser-scale-compare");
      writeConfig(cmpRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.tsx']"));
      writeFile(cmpRoot, "src/App.tsx", `const id = <T extends object>(x: T) => x; const w = ${"a < b && ".repeat(16000)}0;\n`);
      start = startCpu();
      const cmp = yield* live(auditUi({ root: cmpRoot, skillVersion: "sha256:test", today: "2026-12-31" }));
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
      expect(cmp.metrics["ui.type_assertions"]).toBe(0);
      expect(cmp.metrics["ui.files_scanned"]).toBe(1);
      expect(findCheck(cmp, "evidence")?.status).toBe("pass");
      expect(cmp.findings.filter((f) => f.summary.startsWith("ui/evidence-gap:"))).toHaveLength(0);

      const deepTsx = yield* live(
        parseAuditSource(
          `export const App = () => <button className="bg-[#fff]">{${"a < b && ".repeat(2000)}0}</button>;\n`,
          ".tsx",
          "src/Deep.tsx",
        ),
      );
      expect(deepTsx.parseErrors.count).toBe(0);
      expect(deepTsx.rawControls.count).toBe(1);
      expect(deepTsx.style.arbitrary).toBe(1);
      expect(deepTsx.style.colors).toBe(1);
      expect(deepTsx.typeAssertions.count).toBe(0);

      const deepVue = yield* live(
        parseAuditSource(
          `<template>${"<div>".repeat(2000)}<button class="bg-[#fff]">Go</button>${"</div>".repeat(2000)}</template>`,
          ".vue",
          "src/Deep.vue",
        ),
      );
      expect(deepVue.parseErrors.count).toBe(0);
      expect(deepVue.rawControls.count).toBe(1);
      expect(deepVue.style.arbitrary).toBe(1);
      expect(deepVue.style.colors).toBe(1);

      const malRoot = tempRepo("parser-scale-mal");
      writeConfig(malRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.tsx']"));
      writeFile(malRoot, "src/App.tsx", `const z = ${"<a,/>(/*\\'*/".repeat(16000)}\n`);
      start = startCpu();
      const mal = yield* live(auditUi({ root: malRoot, skillVersion: "sha256:test", today: "2026-12-31" }));
      expect(cpuElapsedMs(start)).toBeLessThan(cpuBudgetMs.small);
      expect(mal.outcome).not.toBe("blocked");
      expect(mal.metrics["ui.files_scanned"]).toBe(1);
      expect(findCheck(mal, "evidence")?.status).toBe("fail");

      const lineRoot = tempRepo("parser-vue-line");
      writeConfig(lineRoot, configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"));
      writeFile(
        lineRoot,
        "src/View.vue",
        `<script lang="ts">\nconst a = 1;\nconst cast = value as Cool;\n</script>\n<template>\n  <button class="bg-[#fff]">Go</button>\n</template>\n`,
      );
      const line = yield* live(auditUi({ root: lineRoot, skillVersion: "sha256:test", today: "2026-12-31" }));
      const assertion = line.findings.find((f) => f.summary.startsWith("ui/type-assertion:"));
      expect(assertion?.evidence).toBe("src/View.vue:3; count=1");
      const color = line.findings.find((f) => f.summary.startsWith("ui/token-color:"));
      expect(color?.evidence).toBe("src/View.vue:6; count=1");
    }),
  );

  it.effect("ignores computed Vue style keys and keeps mixed static keys", () =>
    Effect.gen(function* () {
      const computed = yield* live(
        parseAuditSource(
          '<template><div :style="{ [key]: \'#fff\' }" /></template>',
          ".vue",
          "src/App.vue",
        ),
      );
      expect(computed.style.colors).toBe(0);
      expect(computed.style.inline).toBe(1);
      const mixed = yield* live(
        parseAuditSource(
          '<template><div :style="{ color: \'#fff\', [key]: \'#000\' }" /></template>',
          ".vue",
          "src/App.vue",
        ),
      );
      expect(mixed.style.colors).toBe(1);
      expect(mixed.style.inline).toBe(1);
    }),
  );

  it.effect("collects intersection prop type aliases for TSX and Vue", () =>
    Effect.gen(function* () {
      const tsxRoot = tempRepo("parser-intersection-tsx");
      writeConfig(
        tsxRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
        ),
      );
      writeFile(
        tsxRoot,
        "src/components/Button.tsx",
        [
          "type Base = { id?: string };",
          "export type ButtonProps = Base & { disabled?: boolean; headerProps?: string; className?: string };",
          "export const Button = () => <button>Go</button>;",
        ].join("\n") + "\n",
      );
      const tsx = yield* live(
        auditUi({ root: tsxRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(tsx.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(tsx.metrics["ui.primitive_override_props"]).toBe(1);
      expect(tsx.metrics["ui.primitive_class_escape_hatches"]).toBe(1);
      expect(hasRule(tsx, "ui/override-prop")).toBe(true);
      expect(hasRule(tsx, "ui/class-escape-hatch")).toBe(true);
      const override = tsx.findings.find((f) => f.summary.startsWith("ui/override-prop:"));
      expect(override?.evidence).toBe("src/components/Button.tsx:2; count=1");
      const escape = tsx.findings.find((f) => f.summary.startsWith("ui/class-escape-hatch:"));
      expect(escape?.evidence).toBe("src/components/Button.tsx:2; count=1");

      const vueRoot = tempRepo("parser-intersection-vue");
      writeConfig(
        vueRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
        ),
      );
      writeFile(
        vueRoot,
        "src/components/Button.vue",
        [
          '<script setup lang="ts">',
          "type Base = { id?: string };",
          "type Props = Base & { disabled?: boolean; headerProps?: string; className?: string };",
          "defineProps<Props>();",
          "</script>",
          "<template><button>Go</button></template>",
        ].join("\n") + "\n",
      );
      const vue = yield* live(
        auditUi({ root: vueRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(vue.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(vue.metrics["ui.primitive_override_props"]).toBe(1);
      expect(vue.metrics["ui.primitive_class_escape_hatches"]).toBe(1);
      expect(hasRule(vue, "ui/override-prop")).toBe(true);
      expect(hasRule(vue, "ui/class-escape-hatch")).toBe(true);
      expect(
        vue.assumptions.filter((assumption) =>
          assumption.text.includes("Unresolved Vue prop type"),
        ),
      ).toEqual([]);

      const nestedContent = [
        '<script setup lang="ts">',
        "type A = { id?: string };",
        "type B = { title?: string };",
        "type P = A & B & { disabled?: boolean };",
        "defineProps<P>();",
        "</script>",
        "<template><div /></template>",
      ].join("\n") + "\n";
      const nestedRoot = tempRepo("parser-intersection-nested");
      writeConfig(
        nestedRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
        ),
      );
      writeFile(nestedRoot, "src/components/Nested.vue", nestedContent);
      const nested = yield* live(
        auditUi({ root: nestedRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(nested.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(
        nested.assumptions.filter((assumption) =>
          assumption.text.includes("Unresolved Vue prop type"),
        ),
      ).toEqual([]);
      const nestedAnalysis = yield* live(
        parseAuditSource(nestedContent, ".vue", "src/components/Nested.vue"),
      );
      expect(nestedAnalysis.parseErrors.count).toBe(0);
    }),
  );

  it.effect("scopes unresolved Vue prop assumptions to primitive files with configured paths", () =>
    Effect.gen(function* () {
      const source =
        '<script setup lang="ts">defineProps<Missing>()</script><template><div /></template>';
      for (const config of [
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
        "schemaVersion: 1\nsources: ['src/**/*.vue']",
      ]) {
        const root = tempRepo("parser-assumption-scope");
        writeConfig(root, configFrontmatter(config));
        writeFile(root, "src/pages/App.vue", source);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.assumptions).toEqual([]);
      }

      const primitiveRoot = tempRepo("parser-assumption-primitive");
      writeConfig(
        primitiveRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
        ),
      );
      writeFile(primitiveRoot, "src/components/Panel.vue", source);
      const primitive = yield* live(
        auditUi({ root: primitiveRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(primitive.assumptions).toEqual([
        {
          impact: "low",
          text: "Unresolved Vue prop type Missing in src/components/Panel.vue",
        },
      ]);

      for (const config of [
        "schemaVersion: 1\nsources: ['src/**/*.vue']",
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
      ]) {
        const skippedRoot = tempRepo("parser-assumption-skipped");
        writeConfig(skippedRoot, configFrontmatter(config));
        writeFile(
          skippedRoot,
          "src/pages/App.vue",
          '<template><div /></template>\n<script src="./x.js"></script>',
        );
        const skipped = yield* live(
          auditUi({ root: skippedRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(skipped.assumptions).toEqual([
          {
            impact: "low",
            text: "Skipped external Vue SFC block: src/pages/App.vue:2; src attributes are not followed.",
          },
        ]);
      }
    }),
  );

  it.effect("avoids cssVars parsing cost on ignored Vue style content", () =>
    Effect.gen(function* () {
      const unclosedSource =
        '<template><button class="bg-[#fff]">Go</button></template>\n<style>\n' +
        "v-bind(".repeat(20000) +
        "</style>";
      const unclosedStart = startCpu();
      const unclosed = yield* live(
        parseAuditSource(unclosedSource, ".vue", "src/App.vue"),
      );
      expect(cpuElapsedMs(unclosedStart)).toBeLessThan(cpuBudgetMs.small);
      expect(unclosed.parseErrors.count).toBe(0);
      expect(unclosed.rawControls.count).toBe(1);
      expect(unclosed.style.arbitrary).toBe(1);
      expect(unclosed.style.colors).toBe(1);
      expect(unclosed.style.inline).toBe(0);

      const manyVarsSource =
        '<template><button class="bg-[#fff]">Go</button></template>\n<style>\n' +
        Array.from({ length: 40000 }, (_, index) => `.a${index}{color:v-bind(x${index})}`).join(
          "\n",
        ) +
        "\n</style>";
      const manyStart = startCpu();
      const many = yield* live(parseAuditSource(manyVarsSource, ".vue", "src/App.vue"));
      expect(cpuElapsedMs(manyStart)).toBeLessThan(cpuBudgetMs.small);
      expect(many.parseErrors.count).toBe(0);
      expect(many.rawControls.count).toBe(1);
      expect(many.style.arbitrary).toBe(1);
      expect(many.style.colors).toBe(1);
      expect(many.style.inline).toBe(0);
    }),
  );

  it.effect("walks one accepted template block for duplicate and unsupported-first Vue templates", () =>
    Effect.gen(function* () {
      const cases = [
        {
          content:
            '<template><button class="bg-[#fff]">A</button></template>\n<template><input class="bg-[#fff]" /></template>',
          evidence: "path=src/components/Duplicate.vue; kind=parse; count=1; line=2",
          file: "src/components/Duplicate.vue",
          id: "duplicate",
          summary:
            "ui/evidence-gap: Unparseable source at src/components/Duplicate.vue; evidence is incomplete. Fix the syntax and rerun.",
        },
        {
          content:
            '<template lang="pug"><button class="bg-[#fff]">A</button></template>\n<template><button class="bg-[#fff]">B</button></template>',
          evidence:
            "path=src/components/PugFirst.vue; kind=parse+unsupported; count=2; line=1",
          file: "src/components/PugFirst.vue",
          id: "pug-first",
          summary:
            "ui/evidence-gap: Unparseable source and unsupported blocks at src/components/PugFirst.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
        },
        {
          content:
            '<template><button class="bg-[#fff]">A</button></template>\n<template lang="pug"><button class="bg-[#fff]">B</button></template>',
          evidence:
            "path=src/components/AcceptedThenPug.vue; kind=parse+unsupported; count=2; line=2",
          file: "src/components/AcceptedThenPug.vue",
          id: "accepted-then-pug",
          summary:
            "ui/evidence-gap: Unparseable source and unsupported blocks at src/components/AcceptedThenPug.vue; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`parser-template-${item.id}`);
        writeConfig(
          root,
          configFrontmatter(
            "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/primitives/**/*.vue']",
          ),
        );
        writeFile(root, item.file, item.content);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.raw_controls"], item.id).toBe(1);
        expect(result.metrics["ui.raw_color_literals"], item.id).toBe(1);
        expect(result.metrics["ui.arbitrary_value_classes"], item.id).toBe(1);
        const gaps = result.findings.filter((finding) =>
          finding.summary.startsWith("ui/evidence-gap:"),
        );
        expect(gaps, item.id).toHaveLength(1);
        expect(gaps[0], item.id).toEqual({
          evidence: item.evidence,
          id: "F1",
          location: item.file,
          severity: "medium",
          summary: item.summary,
        });
        if (item.id !== "duplicate") {
          expect(findCheck(result, "evidence")?.evidence, item.id).toBe(
            "skipped symlinks=0; unreadable=0; parse errors=1; unsupported blocks=1",
          );
        }
      }
    }),
  );

  it.effect("dedupes Vue assumptions in first-seen order with linear scaling", () =>
    Effect.gen(function* () {
      const duplicate = yield* live(
        parseAuditSource(
          '<script setup lang="ts">\ndefineProps<Missing>();\ndefineProps<Missing>();\n</script><template><div /></template>',
          ".vue",
          "src/App.vue",
        ),
      );
      expect(duplicate.props.assumptions).toEqual([
        { impact: "low", text: "Unresolved Vue prop type Missing in src/App.vue" },
      ]);

      const manySource = (count: number) =>
        '<script setup lang="ts">\n' +
        Array.from(
          { length: count },
          (_, index) => `defineProps<MissingType${index}>();`,
        ).join("\n") +
        "\n</script><template><div /></template>";
      const parseStart = startCpu();
      const parsed = yield* live(
        parseAuditSource(manySource(32000), ".vue", "src/App.vue"),
      );
      expect(cpuElapsedMs(parseStart)).toBeLessThan(cpuBudgetMs.heavy);
      expect(parsed.props.assumptions).toHaveLength(32000);
      expect(parsed.props.assumptions[0]?.text).toBe(
        "Unresolved Vue prop type MissingType0 in src/App.vue",
      );
      expect(parsed.props.assumptions[31999]?.text).toBe(
        "Unresolved Vue prop type MissingType31999 in src/App.vue",
      );

      const scanRoot = tempRepo("parser-assumption-scaling");
      writeConfig(
        scanRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/App.vue']",
        ),
      );
      writeFile(scanRoot, "src/App.vue", manySource(16000));
      const scanStart = startCpu();
      const scan = yield* live(
        auditUi({ root: scanRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(cpuElapsedMs(scanStart)).toBeLessThan(cpuBudgetMs.heavy);
      expect(scan.assumptions).toHaveLength(16000);
      expect(
        scan.assumptions.some(
          (assumption) =>
            assumption.text === "Unresolved Vue prop type MissingType15999 in src/App.vue",
        ),
      ).toBe(true);
    }),
  );

  it.effect("matches supported minimatch syntax with literal extensions and brace regions", () =>
    Effect.gen(function* () {
      expect(matchesUiGlob("src/App.tsx", "**/*.tsx")).toBe(true);
      expect(matchesUiGlob("src/App.vue", "**/*.tsx")).toBe(false);
      expect(matchesUiGlob("src/a/b.ts", "src/**")).toBe(true);
      expect(matchesUiGlob("src/.hidden.ts", "src/*.ts")).toBe(true);
      expect(matchesUiGlob("src/a/b.ts", "src/*.ts")).toBe(false);
      expect(matchesUiGlob("src/a.ts", "src/?.ts")).toBe(true);
      expect(matchesUiGlob("src/ab.ts", "src/?.ts")).toBe(false);
      expect(matchesUiGlob("a/b.ts", "**/a/**/b.ts")).toBe(true);
      expect(matchesUiGlob("x/a/y/b.ts", "**/a/**/b.ts")).toBe(true);
      expect(matchesUiGlob("x/a/y/c.ts", "**/a/**/b.ts")).toBe(false);
      expect(matchesUiGlob("src/a.ts", "src/**.ts")).toBe(true);
      expect(matchesUiGlob("src/a/b.ts", "src/**.ts")).toBe(false);
      expect(matchesUiGlob("axb", "a**b")).toBe(true);
      expect(matchesUiGlob("a/x/b", "a**b")).toBe(false);
      expect(matchesUiGlob("src/a.ts", "src/a.ts")).toBe(true);
      expect(matchesUiGlob("src//a.ts", "src/a.ts")).toBe(false);

      expect(matchesUiGlob("src/a.ts", "src/{a,b}.ts")).toBe(true);
      expect(matchesUiGlob("src/b.ts", "src/{a,b}.ts")).toBe(true);
      expect(matchesUiGlob("src/c.ts", "src/{a,b}.ts")).toBe(false);
      expect(matchesUiGlob("src/a.tsx", "src/**/*.{ts,tsx}")).toBe(true);
      expect(matchesUiGlob("src/a.vue", "src/**/*.{ts,tsx}")).toBe(false);
      expect(matchesUiGlob("src/vue", "src/{ts,tsx,js,jsx,vue}")).toBe(true);
      expect(matchesUiGlob("src/é.ts", "src/{é,ü}.ts")).toBe(true);
      expect(matchesUiGlob("src/ü.ts", "src/{é,ü}.ts")).toBe(true);
      expect(matchesUiGlob("src/{é,ü}.ts", "src/{é,ü}.ts")).toBe(false);

      expect(matchesUiGlob("src/{a}.ts", "src/{a}.ts")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/{a}.ts")).toBe(false);
      expect(matchesUiGlob("src/{1..3}.ts", "src/{1..3}.ts")).toBe(true);
      expect(matchesUiGlob("src/1.ts", "src/{1..3}.ts")).toBe(false);
      expect(matchesUiGlob("src/2.ts", "src/{1..3}.ts")).toBe(false);
      expect(matchesUiGlob("src/{a,{b,c}}.ts", "src/{a,{b,c}}.ts")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/{a,{b,c}}.ts")).toBe(false);
      expect(matchesUiGlob("src/b.ts", "src/{a,{b,c}}.ts")).toBe(false);
      expect(matchesUiGlob("src/{a,}.ts", "src/{a,}.ts")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/{a,}.ts")).toBe(false);
      expect(matchesUiGlob("src/.ts", "src/{a,}.ts")).toBe(false);
      expect(matchesUiGlob("src/[ab].ts", "src/[ab].ts")).toBe(true);
      expect(matchesUiGlob("src/a.ts", "src/[ab].ts")).toBe(false);
      expect(matchesUiGlob("src/[id].tsx", "src/[id].tsx")).toBe(true);
      expect(matchesUiGlob("!foo", "!foo")).toBe(true);
      expect(matchesUiGlob("foo", "!foo")).toBe(false);
      expect(matchesUiGlob("#foo", "#foo")).toBe(true);
      expect(matchesUiGlob("foo", "#foo")).toBe(false);
      for (const prefix of ["@", "+", "!", "?", "*"]) {
        const literal = `src/${prefix}(a).ts`;
        expect(matchesUiGlob(literal, literal), prefix).toBe(true);
        expect(matchesUiGlob("src/a.ts", literal), prefix).toBe(false);
        expect(matchesUiGlob("src/x(a).ts", literal), prefix).toBe(false);
      }
      expect(matchesUiGlob("a\\b", "a\\b")).toBe(true);
      expect(matchesUiGlob("ab", "a\\b")).toBe(false);

      expect(matchesUiGlob("{ab", "{a{b,c}")).toBe(true);
      expect(matchesUiGlob("{ac", "{a{b,c}")).toBe(true);
      expect(matchesUiGlob("{a{b,c}", "{a{b,c}")).toBe(false);
      expect(matchesUiGlob("a}b", "a}b")).toBe(true);
      expect(matchesUiGlob("ab", "a}b")).toBe(false);
      expect(matchesUiGlob("pre{a,{b,c}*}post", "pre{a,{b,c}*}post")).toBe(true);
      expect(matchesUiGlob("pre{a,{b,c}XYZ}post", "pre{a,{b,c}*}post")).toBe(false);
      expect(matchesUiGlob("{a,*}", "{a,*}")).toBe(true);
      expect(matchesUiGlob("ab", "{a,*}")).toBe(false);
    }),
  );

  it.effect("collects parenthesized and Readonly/Partial prop aliases for TSX and Vue", () =>
    Effect.gen(function* () {
      const cases = [
        {
          config: "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
          content: [
            "type Base = { id?: string };",
            "export type ButtonProps = ((Base & { disabled?: boolean; headerProps?: string; className?: string }));",
            "export const Button = () => <button>Go</button>;",
          ].join("\n") + "\n",
          ext: ".tsx",
          file: "src/components/Button.tsx",
          line: 2,
        },
        {
          config: "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
          content: [
            "type Base = { id?: string };",
            "export type CardProps = Readonly<Partial<Base & { disabled?: boolean; headerProps?: string; className?: string }>>;",
            "export const Card = () => <div />;",
          ].join("\n") + "\n",
          ext: ".tsx",
          file: "src/components/Card.tsx",
          line: 2,
        },
        {
          config: "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
          content: [
            '<script setup lang="ts">',
            "type Base = { id?: string };",
            "type Props = ((Base & { disabled?: boolean; headerProps?: string; className?: string }));",
            "defineProps<Props>();",
            "</script>",
            "<template><button>Go</button></template>",
          ].join("\n") + "\n",
          ext: ".vue",
          file: "src/components/Button.vue",
          line: 3,
        },
        {
          config: "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
          content: [
            '<script setup lang="ts">',
            "type Base = { id?: string };",
            "type Props = Readonly<Partial<Base & { disabled?: boolean; headerProps?: string; className?: string }>>;",
            "defineProps<Props>();",
            "</script>",
            "<template><div /></template>",
          ].join("\n") + "\n",
          ext: ".vue",
          file: "src/components/Card.vue",
          line: 3,
        },
      ];
      for (const item of cases) {
        const root = tempRepo("parser-wrapped-props");
        writeConfig(root, configFrontmatter(item.config));
        writeFile(root, item.file, item.content);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.primitive_boolean_props"], item.file).toBe(1);
        expect(result.metrics["ui.primitive_override_props"], item.file).toBe(1);
        expect(result.metrics["ui.primitive_class_escape_hatches"], item.file).toBe(1);
        expect(hasRule(result, "ui/override-prop"), item.file).toBe(true);
        expect(hasRule(result, "ui/class-escape-hatch"), item.file).toBe(true);
        const override = result.findings.find((finding) =>
          finding.summary.startsWith("ui/override-prop:"),
        );
        expect(override?.evidence, item.file).toBe(`${item.file}:${item.line}; count=1`);
        const escape = result.findings.find((finding) =>
          finding.summary.startsWith("ui/class-escape-hatch:"),
        );
        expect(escape?.evidence, item.file).toBe(`${item.file}:${item.line}; count=1`);
        expect(
          result.assumptions.filter((assumption) =>
            assumption.text.includes("Unresolved Vue prop type"),
          ),
          item.file,
        ).toEqual([]);
        const analysis = yield* live(parseAuditSource(item.content, item.ext, item.file));
        expect(analysis.parseErrors.count, item.file).toBe(0);
      }
    }),
  );

  it.effect("handles large flat props alias without spread overflow", () =>
    Effect.gen(function* () {
      const source =
        "type BigProps = {\n" +
        Array.from({ length: 125000 }, (_, index) => `  p${index}?: boolean;`).join("\n") +
        "\n};\nexport const Big = () => null;\n";
      const parseStart = startCpu();
      const analysis = yield* live(
        parseAuditSource(source, ".tsx", "src/components/Big.tsx"),
      );
      expect(cpuElapsedMs(parseStart)).toBeLessThan(cpuBudgetMs.large);
      expect(analysis.parseErrors.count).toBe(0);
      expect(analysis.props.props).toHaveLength(125000);
      expect(analysis.props.props[0]).toEqual({ boolean: true, name: "p0" });
      expect(analysis.props.props[124999]).toEqual({ boolean: true, name: "p124999" });
      expect(analysis.props.lines.get("p0")).toBe(2);
      expect(analysis.props.lines.get("p124999")).toBe(125001);

      const root = tempRepo("parser-large-props");
      writeConfig(root, defaultConfig());
      writeFile(root, "src/components/Big.tsx", source);
      const scanStart = startCpu();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(cpuElapsedMs(scanStart)).toBeLessThan(cpuBudgetMs.large);
      expect(result.outcome).toBe("pass");
      expect(findCheck(result, "evidence")?.status).toBe("pass");
      expect(
        result.findings.filter((finding) => finding.summary.startsWith("ui/evidence-gap:")),
      ).toHaveLength(0);
      expect(result.metrics["ui.files_scanned"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(125000);
    }),
  );

  it.effect("enforces hard glob caps, boundaries, and dense/deep scaling", () =>
    Effect.gen(function* () {
      const source = readFileSync(
        join(process.cwd(), "src/skill-scripts/sdlc/audit-ui/audit-ui.ts"),
        "utf8",
      );
      expect(source).toContain("config.sources.map(createUiGlobMatcher)");
      expect(source).toContain("config.stories.map(createUiGlobMatcher)");
      expect(source).toContain("config.ignore.map(createUiGlobMatcher)");
      expect(source).toContain("config.primitives.paths.map(createUiGlobMatcher)");
      expect(source).toContain("if (relativePosixPath.length > uiGlobMaxPathLength) return false;");
      expect(source).toContain("maxGlobstarRecursion: uiGlobMaxGlobstarRecursion");
      expect(source).toContain("if (pattern.length > uiGlobMaxPatternLength) return () => false;");
      expect(source).toContain(
        "if (braceAlternatives > uiGlobMaxBraceAlternatives) return undefined;",
      );
      expect(source).toContain(
        "if (normalized.length * braceAlternatives > uiGlobMaxBraceExpandedChars) return undefined;",
      );

      const p1024 = "a".repeat(1024);
      expect(matchesUiGlob(p1024, p1024)).toBe(true);
      expect(matchesUiGlob("a", "*".repeat(1025))).toBe(false);
      const acceptedConfigs: {
        entries: (config: UiAuditConfig) => readonly string[];
        key: string;
        yaml: string;
      }[] = [
        { entries: (config) => config.sources, key: "sources", yaml: `sources:\n  - '${p1024}'` },
        { entries: (config) => config.stories, key: "stories", yaml: `stories:\n  - '${p1024}'` },
        { entries: (config) => config.ignore, key: "ignore", yaml: `ignore:\n  - '${p1024}'` },
        {
          entries: (config) => config.primitives.paths,
          key: "primitives.paths",
          yaml: `primitives:\n  paths:\n    - '${p1024}'`,
        },
      ];
      for (const item of acceptedConfigs) {
        const parsed = yield* parseUiAuditConfig(
          configFrontmatter(`schemaVersion: 1\n${item.yaml}`),
        );
        expect(item.entries(parsed), item.key).toContain(p1024);
      }
      const overPattern = "a".repeat(1025);
      const configs: { key: string; yaml: string }[] = [
        { key: "sources", yaml: `sources:\n  - '${overPattern}'` },
        { key: "stories", yaml: `stories:\n  - '${overPattern}'` },
        { key: "ignore", yaml: `ignore:\n  - '${overPattern}'` },
        {
          key: "primitives.paths",
          yaml: `primitives:\n  paths:\n    - '${overPattern}'`,
        },
      ];
      for (const item of configs) {
        const failure = yield* Effect.flip(
          parseUiAuditConfig(configFrontmatter(`schemaVersion: 1\n${item.yaml}`)),
        );
        expect(failure.message, item.key).toBe(`${item.key} contains an invalid entry`);
      }
      const overRoot = tempRepo("parser-overcap-config");
      writeFile(
        overRoot,
        "bad.md",
        configFrontmatter(`schemaVersion: 1\nsources: ['${overPattern}']`),
      );
      const blocked = yield* live(
        auditUi({
          configPath: "bad.md",
          root: overRoot,
          skillVersion: "sha256:test",
          today: "2026-12-31",
        }),
      );
      expect(blocked.outcome).toBe("blocked");
      expect(blocked.blockedReason).toBe("config-content-invalid");
      expect(blocked.findings).toHaveLength(1);
      expect(blocked.findings[0]).toEqual({
        evidence: "config=bad.md; error=sources contains an invalid entry",
        id: "F1",
        location: "bad.md",
        severity: "medium",
        summary:
          "ui/config: Invalid config at bad.md: sources contains an invalid entry. Fix bad.md and rerun.",
      });
      expect(blocked.checks.find((check) => check.id === "config")).toEqual({
        evidence: "invalid config: sources contains an invalid entry",
        id: "config",
        status: "fail",
      });

      const pathStart = startCpu();
      expect(matchesUiGlob("a".repeat(4096), "*")).toBe(true);
      expect(matchesUiGlob("a".repeat(4097), "*")).toBe(false);
      expect(cpuElapsedMs(pathStart)).toBeLessThan(cpuBudgetMs.tiny);

      expect(matchesUiGlob("\\".repeat(1024), "\\".repeat(1024))).toBe(true);
      expect(source).toContain("const uiGlobMaxNormalizedPatternLength = 2048;");
      expect(source).toContain("if (normalized.length > uiGlobMaxNormalizedPatternLength) return undefined;");

      const braceStart = startCpu();
      expect(matchesUiGlob("b".repeat(6), "{a,b}".repeat(6))).toBe(true);
      const nearCap = "{a,b}".repeat(6) + "a".repeat(994);
      expect(nearCap.length).toBe(1024);
      expect(matchesUiGlob("b".repeat(6) + "a".repeat(994), nearCap)).toBe(true);
      expect(matchesUiGlob("a".repeat(7), "{a,b}".repeat(7))).toBe(false);
      expect(
        matchesUiGlob(
          "b".repeat(6) + "[".repeat(994),
          "{a,b}".repeat(6) + "[".repeat(994),
        ),
      ).toBe(false);
      expect(cpuElapsedMs(braceStart)).toBeLessThan(cpuBudgetMs.light);

      const globstarStart = startCpu();
      for (const item of [
        { expected: true, n: 200 },
        { expected: true, n: 201 },
        { expected: false, n: 202 },
        { expected: false, n: 204 },
      ]) {
        const pattern = `${"**/a/".repeat(item.n)}*.ts`;
        const path = `${"a/".repeat(item.n)}x.ts`;
        expect(pattern.length, String(item.n)).toBe(5 * item.n + 4);
        expect(matchesUiGlob(path, pattern), String(item.n)).toBe(item.expected);
      }
      const capPattern = `${"**/a/".repeat(205)}*.ts`;
      expect(capPattern.length).toBe(1029);
      expect(matchesUiGlob(`${"a/".repeat(205)}x.ts`, capPattern)).toBe(false);
      expect(cpuElapsedMs(globstarStart)).toBeLessThan(cpuBudgetMs.light);

      const pathologicalStart = startCpu();
      expect(matchesUiGlob("src/a.ts", "*[".repeat(500))).toBe(false);
      expect(matchesUiGlob("src/a.ts", "*[".repeat(5000))).toBe(false);
      expect(matchesUiGlob("src/a.ts", "{a,}**".repeat(100))).toBe(false);
      expect(cpuElapsedMs(pathologicalStart)).toBeLessThan(cpuBudgetMs.light);
      const reject1026Start = startCpu();
      const bypass1026 = `${"*[".repeat(8)}${"x".repeat(950)}${"{a,b}".repeat(12)}`;
      expect(bypass1026.length).toBe(1026);
      expect(matchesUiGlob("src/a.ts", bypass1026)).toBe(false);
      expect(cpuElapsedMs(reject1026Start)).toBeLessThan(cpuBudgetMs.tiny);
      const reject1043Start = startCpu();
      const bypass1043 = `${bypass1026}${"y".repeat(17)}`;
      expect(bypass1043.length).toBe(1043);
      expect(matchesUiGlob("src/a.ts", bypass1043)).toBe(false);
      expect(cpuElapsedMs(reject1043Start)).toBeLessThan(cpuBudgetMs.tiny);

      const longPattern = `*${"a".repeat(1000)}*b`;
      const longPath = `${"a".repeat(4092)}xb`;
      expect(longPattern.length).toBe(1003);
      expect(longPath.length).toBe(4094);
      const longStart = startCpu();
      expect(matchesUiGlob(longPath, longPattern)).toBe(true);
      expect(cpuElapsedMs(longStart)).toBeLessThan(cpuBudgetMs.light);
      const longRejectStart = startCpu();
      expect(matchesUiGlob(`${"a".repeat(4096)}b`, longPattern)).toBe(false);
      expect(cpuElapsedMs(longRejectStart)).toBeLessThan(cpuBudgetMs.tiny);

      const altPattern = `${"**/a/".repeat(200)}*.ts`;
      const altPath = `${"a/".repeat(200)}x.ts`;
      expect(altPattern.length).toBe(1004);
      expect(altPath.length).toBe(404);
      expect(matchesUiGlob(altPath, altPattern)).toBe(true);
      expect(matchesUiGlob(altPath.replace(/\.ts$/, ".vue"), altPattern)).toBe(false);
      const denseStart = startCpu();
      for (let index = 0; index < 400; index += 1) {
        expect(matchesUiGlob(altPath, altPattern)).toBe(true);
      }
      expect(cpuElapsedMs(denseStart)).toBeLessThan(cpuBudgetMs.small);

      const starPattern = `${"*a".repeat(500)}b`;
      expect(starPattern.length).toBe(1001);
      const starStart = startCpu();
      expect(matchesUiGlob("a".repeat(1000), starPattern)).toBe(false);
      expect(cpuElapsedMs(starStart)).toBeLessThan(cpuBudgetMs.light);

      const deepPattern = `${"**/a".repeat(200)}b`;
      const deepPath = `${Array.from({ length: 200 }, () => "a").join("/")}b`;
      expect(deepPattern.length).toBe(801);
      expect(deepPath.length).toBe(400);
      const deepStart = startCpu();
      expect(matchesUiGlob(deepPath, deepPattern)).toBe(true);
      expect(cpuElapsedMs(deepStart)).toBeLessThan(cpuBudgetMs.light);

      const scanRoot = tempRepo("parser-glob-cap-scan");
      const scanPattern = `${"**/a/".repeat(200)}*.ts`;
      writeConfig(
        scanRoot,
        configFrontmatter(
          `schemaVersion: 1\nsources: ['${scanPattern}']\nprimitives:\n  paths: ['src/components/**/*.tsx']`,
        ),
      );
      for (let index = 0; index < 8; index += 1) {
        writeFile(
          scanRoot,
          `src/${"a/".repeat(200)}f${index}.ts`,
          "export const x = 1;\n",
        );
      }
      expect(`src/${"a/".repeat(200)}f0.ts`.length).toBe(409);
      expect(`src/${"a/".repeat(200)}f7.ts`.length).toBe(409);
      const scanStart = startCpu();
      const scan = yield* live(
        auditUi({ root: scanRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(scan.metrics["ui.files_scanned"]).toBe(8);
      expect(cpuElapsedMs(scanStart)).toBeLessThan(cpuBudgetMs.medium);
    }),
  );

});
