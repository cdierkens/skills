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
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";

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
  parseAuditUiArgs,
  parseUiAuditConfig,
} from "./audit-ui";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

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

function mkdir(root: string, relativePath: string): void {
  mkdirSync(join(root, relativePath), { recursive: true });
}

function readJsonReport(relativePath: string) {
  return Schema.decodeUnknownEffect(
    Schema.fromJsonString(ReportSchema),
  )(readFileSync(relativePath, "utf8"));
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
      expect(result.assumptions.some((a) => a.text.includes("Unresolved Vue prop type UnknownProps"))).toBe(true);
      expect(result.metrics["ui.story_coverage"]).toBe(100);
      expect(hasRule(result, "ui/type-assertion")).toBe(true);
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

  it.effect("masks strings, JSX text, and attribute expressions correctly", () =>
    Effect.gen(function* () {
      const styleRoot = tempRepo("mask-style");
      writeConfig(
        styleRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        styleRoot,
        "src/App.tsx",
        [
          "const a = '<div className=\"bg-[#fff]\" style=\"color: #000\">';",
          "const b = () => return'<div className=\"bg-[#fff]\" /> as Foo';",
          "export const C = () => <div title=\"class='bg-[#fff]'\" />;",
          "export const D = () => <div data-note=\"style={{ color: '#fff' }}\" />;",
          "const less = a <b; const className = \"bg-[#fff]\";",
          "export const E = () => <button onClick={() => console.log(\"} >\")} className=\"bg-[#fff]\" />;",
        ].join("\n"),
      );
      const styled = yield* live(
        auditUi({ root: styleRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(styled.metrics["ui.inline_styles"]).toBe(0);
      expect(styled.metrics["ui.raw_color_literals"]).toBe(1);
      expect(styled.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(styled.metrics["ui.raw_controls"]).toBe(1);

      const textCases = [
        {
          expectedAssertions: 0,
          expectedControls: 1,
          id: "apostrophe",
          source: "<p>It's <button>x</button> don't</p>",
        },
        {
          expectedAssertions: 0,
          expectedControls: 1,
          id: "leading-apostrophe",
          source: "<p>'Tis fine</p><button className='x'>b</button>",
        },
        {
          expectedAssertions: 0,
          expectedControls: 1,
          id: "paired-apostrophes",
          source: "<p>Don't</p><button>x</button><p>can't</p>",
        },
        {
          expectedAssertions: 1,
          expectedControls: 0,
          id: "assertion-after-apostrophe",
          source: "<p>Don't</p>{raw as Foo}<p>can't</p>",
        },
        {
          expectedAssertions: 1,
          expectedControls: 0,
          id: "assertion-between-apostrophes",
          source: "<p>Don't {x as Foo} won't</p>",
        },
        {
          expectedAssertions: 0,
          expectedControls: 1,
          id: "unclosed-backtick",
          source: "const s = `oops\n<button>Go</button>\n",
        },
      ];
      for (const item of textCases) {
        const root = tempRepo(item.id);
        writeConfig(
          root,
          configFrontmatter(
            "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
          ),
        );
        writeFile(root, "src/App.tsx", `export const App = () => (\n${item.source}\n);\n`);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.raw_controls"], item.id).toBe(item.expectedControls);
        expect(result.metrics["ui.type_assertions"], item.id).toBe(item.expectedAssertions);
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
    const start = Date.now();
    expect(matchesUiGlob(target, pattern)).toBe(false);
    expect(Date.now() - start).toBeLessThan(200);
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

  it.effect("recovers from malformed syntax at terminators", () =>
    Effect.gen(function* () {
      const root = tempRepo("malformed");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        root,
        "src/App.tsx",
        [
          "const less = a <b;",
          "const unclosed = 'oops",
          "const cast = value as Foo;",
          "export const App = () => (",
          "  <p>Don't <button onClick={() => console.log(\"} >\")}>Go</button></p>",
          ");",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.raw_controls"]).toBe(1);
    }),
  );

  it.effect("scans large inputs within bounded time", () =>
    Effect.gen(function* () {
      const asRoot = tempRepo("perf-as");
      writeConfig(
        asRoot,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"),
      );
      writeFile(
        asRoot,
        "src/App.ts",
        `${Array.from({ length: 80000 }, (_, index) => `const v${index} = x as T;`).join("\n")}\n`,
      );
      let start = Date.now();
      const asResult = yield* live(
        auditUi({ root: asRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(asResult.metrics["ui.type_assertions"]).toBe(80000);
      expect(Date.now() - start).toBeLessThan(1200);

      const importRoot = tempRepo("perf-imports");
      writeConfig(
        importRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
        ),
      );
      writeFile(
        importRoot,
        "src/App.ts",
        `${"import { a } from '@app/ui';\n".repeat(200000)}`,
      );
      start = Date.now();
      const importResult = yield* live(
        auditUi({ root: importRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(importResult.metrics["ui.primitive_imports"]).toBe(200000);
      expect(Date.now() - start).toBeLessThan(2000);

      const quoteRoot = tempRepo("perf-quotes");
      writeConfig(
        quoteRoot,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"),
      );
      writeFile(
        quoteRoot,
        "src/App.ts",
        `const s = "${"\\\"".repeat(40000)}";\n`,
      );
      start = Date.now();
      yield* live(
        auditUi({ root: quoteRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(Date.now() - start).toBeLessThan(1200);

      const propsRoot = tempRepo("perf-props");
      writeConfig(
        propsRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
        ),
      );
      const members = Array.from(
        { length: 8000 },
        (_, index) => `  prop${index}?: boolean;`,
      ).join("\n");
      writeFile(
        propsRoot,
        "src/components/Big.tsx",
        `export interface BigProps {\n${members}\n}\nexport const Big = () => <div />;\n`,
      );
      start = Date.now();
      const propsResult = yield* live(
        auditUi({ root: propsRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(propsResult.metrics["ui.primitive_boolean_props"]).toBe(8000);
      expect(Date.now() - start).toBeLessThan(1200);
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

  it.effect("throws no errors and recovers malformed Vue templates", () =>
    Effect.gen(function* () {
      const root = tempRepo("vue-malformed");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.vue']"),
      );
      writeFile(
        root,
        "src/Page.vue",
        [
          "<script setup lang=\"ts\">",
          "const x = y as Foo;",
          "</script>",
          "<template>",
          "  <!-- <button>ignored</button> -->",
          "  <div :class=\"active ? 'bg-[#fff]' : ''\" class=\"bg-[#fff]\">",
          "  </div>",
          "</template>",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.raw_controls"]).toBe(0);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
    }),
  );
});

describe("audit-ui review round 5 fixes", () => {
  it.effect("completes malformed bounded scans in linear time", () =>
    Effect.gen(function* () {
      const tsxPathsConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
      );
      const vuePathsConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
      );
      const cases = [
        {
          config: configFrontmatter(
            "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
          ),
          id: "unclosed-imports",
          path: "src/Big.ts",
          primitiveFiles: 0,
          source: "import { a\n".repeat(12000),
        },
        {
          config: tsxPathsConfig,
          id: "unclosed-interface",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "interface XProps\n".repeat(10000),
        },
        {
          config: vuePathsConfig,
          id: "malformed-define-props",
          path: "src/components/Big.vue",
          primitiveFiles: 1,
          source: `<script setup lang="ts">\n${"defineProps<T\n".repeat(10000)}</script>\n`,
        },
        {
          config: tsxPathsConfig,
          id: "bodyless-type",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "type PProps =\n".repeat(8000),
        },
        {
          config: vuePathsConfig,
          id: "vue-bodyless-type",
          path: "src/components/Big.vue",
          primitiveFiles: 1,
          source: `<script setup lang="ts">\n${"type PProps =\n".repeat(8000)}</script>\n`,
        },
        {
          config: tsxPathsConfig,
          id: "nested-props",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "const x = cond ? { props: {\n".repeat(8000),
        },
        {
          config: tsxPathsConfig,
          id: "destructured-type",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "function f({}: {\n".repeat(8000),
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`bounded-${item.id}`);
        writeConfig(root, item.config);
        writeFile(root, item.path, item.source);
        const start = Date.now();
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, item.id).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], item.id).toBe(1);
        expect(result.metrics["ui.source_files"], item.id).toBe(1);
        expect(result.metrics["ui.primitive_files"], item.id).toBe(item.primitiveFiles);
        expect(Date.now() - start, item.id).toBeLessThan(1000);
      }
      const start = Date.now();
      expect(matchesUiGlob("x", "{".repeat(400000))).toBe(false);
      expect(Date.now() - start).toBeLessThan(1000);
    }),
  );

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

  it.effect("handles TSX generic arrows and keyword-adjacent JSX", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']\n  imports: ['@app/ui']",
      );
      const firstRoot = tempRepo("generic-arrow");
      writeConfig(firstRoot, config);
      writeFile(
        firstRoot,
        "src/App.tsx",
        [
          "const ident = <T extends unknown>(x: T) => x;",
          "interface CProps { open?: boolean }",
          "import { Button } from \"@app/ui\";",
          "const cast = raw as Foo;",
          "export const App = () => <button className=\"bg-[#fff]\">Go</button>;",
        ].join("\n"),
      );
      writeFile(
        firstRoot,
        "src/components/C.tsx",
        [
          "const ident = <T extends unknown>(x: T) => x;",
          "export interface CProps { open?: boolean }",
        ].join("\n"),
      );
      const first = yield* live(
        auditUi({ root: firstRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(first.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(first.metrics["ui.primitive_imports"]).toBe(1);
      expect(first.metrics["ui.type_assertions"]).toBe(1);
      expect(first.metrics["ui.raw_controls"]).toBe(1);
      expect(first.metrics["ui.raw_color_literals"]).toBe(1);
      expect(first.metrics["ui.arbitrary_value_classes"]).toBe(1);

      const cases = [
        {
          expected: { arbitrary: 1, colors: 1, controls: 1 },
          id: "return-adjacent",
          source:
            "export const App = () => { return<button className=\"bg-[#fff]\">Go</button>; };",
        },
        {
          expected: { arbitrary: 1, colors: 1, controls: 1 },
          id: "button-parens",
          source:
            "export const App = () => <button className=\"bg-[#fff]\">(Go)</button>;",
        },
        {
          expected: { arbitrary: 0, colors: 0, controls: 1 },
          id: "button-arrow-text",
          source: "export const App = () => <button>(Go) => x</button>;",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(item.id);
        writeConfig(root, config);
        writeFile(root, "src/App.tsx", item.source);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.metrics["ui.raw_controls"], item.id).toBe(item.expected.controls);
        expect(result.metrics["ui.raw_color_literals"], item.id).toBe(item.expected.colors);
        expect(result.metrics["ui.arbitrary_value_classes"], item.id).toBe(
          item.expected.arbitrary,
        );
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

  it.effect("lexes regex literals without masking later code", () =>
    Effect.gen(function* () {
      const root = tempRepo("regex-literals");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        root,
        "src/App.tsx",
        [
          "const cleaned = s.replace(/'/g, '');",
          "const re = /'/; const x = y as Foo;",
          "const commentLike = /a\\/*still-regex/;",
          "const cls = /['\"]/; const w = a as Baz;",
          "const z = a as Bar;",
          "export const App = () => <button className=\"bg-[#fff]\">Go</button>;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(3);
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(1);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
    }),
  );

  it.effect("counts only assertion as contexts", () =>
    Effect.gen(function* () {
      const root = tempRepo("as-contexts");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "interface Foo { as?: string }",
          "type T = { as?: string };",
          "const o = { as() { return 1; } };",
          "const as = 1;",
          "const shorthand = { as };",
          "const x = as;",
          "const y = value as Foo;",
          "const z = other as Bar;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(2);
    }),
  );

  it.effect("keeps attributes after recovery brace expressions", () =>
    Effect.gen(function* () {
      const root = tempRepo("recovery-attributes");
      writeConfig(
        root,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
        ),
      );
      writeFile(
        root,
        "src/App.tsx",
        [
          "const s = `oops",
          "export const App = () => (<button onClick={() => console.log('} >')} className=\"bg-[#fff]\" style={{ color: '#000' }}>Go</button>);",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(2);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(result.metrics["ui.inline_styles"]).toBe(1);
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
      const start = Date.now();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(Date.now() - start).toBeLessThan(2000);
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

  it.effect("handles positive multiline constructs and template tag bounds", () =>
    Effect.gen(function* () {
      const importRoot = tempRepo("multiline-imports-positive");
      writeConfig(
        importRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
        ),
      );
      writeFile(
        importRoot,
        "src/App.ts",
        [
          "import {",
          "  first,",
          "  second,",
          "} from \"@app/ui\";",
        ].join("\n"),
      );
      const importResult = yield* live(
        auditUi({ root: importRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(importResult.metrics["ui.primitive_imports"]).toBe(2);
      expect(importResult.metrics["ui.primitive_import_files"]).toBe(1);

      const declRoot = tempRepo("multiline-declarations-positive");
      writeConfig(
        declRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
        ),
      );
      writeFile(
        declRoot,
        "src/components/Multi.tsx",
        [
          "export interface MultiProps {",
          "  disabled?: boolean;",
          "}",
          "export type OtherProps = {",
          "  showFooter?: boolean;",
          "};",
        ].join("\n"),
      );
      const declResult = yield* live(
        auditUi({ root: declRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(declResult.metrics["ui.primitive_boolean_props"]).toBe(2);
      expect(declResult.metrics["ui.primitive_override_props"]).toBe(1);

      const vueRoot = tempRepo("multiline-define-props-positive");
      writeConfig(
        vueRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
        ),
      );
      writeFile(
        vueRoot,
        "src/components/Panel.vue",
        [
          "<script setup lang=\"ts\">",
          "interface Props {",
          "  disabled?: boolean;",
          "}",
          "const props = withDefaults(defineProps<",
          "  Props",
          ">(), {});",
          "const arrayProps = defineProps([",
          "  \"className\",",
          "]);",
          "</script>",
          "<template><div /></template>",
        ].join("\n"),
      );
      const vuePropsResult = yield* live(
        auditUi({ root: vueRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(vuePropsResult.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(vuePropsResult.metrics["ui.primitive_class_escape_hatches"]).toBe(1);

      const tagRoot = tempRepo("template-tag-bound");
      writeConfig(
        tagRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/primitives/**/*.vue']",
        ),
      );
      writeFile(
        tagRoot,
        "src/Page.vue",
        [
          "<template>",
          "<?bad",
          "<button>Go</button>",
          "</template>",
        ].join("\n"),
      );
      const tagResult = yield* live(
        auditUi({ root: tagRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(tagResult.metrics["ui.raw_controls"]).toBe(1);

      const timingRoot = tempRepo("template-tag-timing");
      writeConfig(
        timingRoot,
        configFrontmatter(
          "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/primitives/**/*.vue']",
        ),
      );
      writeFile(
        timingRoot,
        "src/Page.vue",
        [
          "<template>",
          "<?bad\n".repeat(8000) + "<button>Go</button>",
          "</template>",
        ].join("\n"),
      );
      const start = Date.now();
      const timingResult = yield* live(
        auditUi({ root: timingRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(Date.now() - start).toBeLessThan(1000);
      expect(timingResult.metrics["ui.raw_controls"]).toBe(1);
    }),
  );
});

describe("audit-ui review round 6 fixes", () => {
  it.effect("bounds balanced nested, mismatched, unclosed Vue, and repeated generic scans", () =>
    Effect.gen(function* () {
      const tsImportsConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.ts']\nprimitives:\n  imports: ['@app/ui']",
      );
      const tsxPathsConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
      );
      const vuePathsConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/components/**/*.vue']",
      );
      const vueNonPrimitiveConfig = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.vue']\nprimitives:\n  paths: ['src/primitives/**/*.vue']",
      );
      const cases: {
        config: string;
        expected?: Record<string, number>;
        id: string;
        path: string;
        primitiveFiles: number;
        source: string;
      }[] = [
        {
          config: tsImportsConfig,
          id: "nested-balanced-imports",
          path: "src/Big.ts",
          primitiveFiles: 0,
          source: "import { a\n".repeat(10000) + "}\n".repeat(10000),
        },
        {
          config: tsxPathsConfig,
          id: "nested-balanced-interface",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "interface XProps {\n".repeat(4000) + "}\n".repeat(4000),
        },
        {
          config: tsxPathsConfig,
          id: "nested-balanced-destructured",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "function f({}: {\n".repeat(4000) + "}\n".repeat(4000),
        },
        {
          config: vuePathsConfig,
          id: "nested-balanced-vue-object",
          path: "src/components/Big.vue",
          primitiveFiles: 1,
          source:
            "<script setup lang=\"ts\">\n" +
            "defineProps({\n".repeat(6000) +
            "}\n".repeat(6000) +
            "</script>\n",
        },
        {
          config: vuePathsConfig,
          id: "nested-balanced-vue-generic",
          path: "src/components/Big.vue",
          primitiveFiles: 1,
          source:
            "<script setup lang=\"ts\">\n" +
            "defineProps<{\n".repeat(4000) +
            "}>\n".repeat(4000) +
            "</script>\n",
        },
        {
          config: tsxPathsConfig,
          expected: {
            "ui.primitive_boolean_props": 1,
            "ui.primitive_override_props": 1,
          },
          id: "mismatched-closers",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source:
            "const x = " +
            "(".repeat(32000) +
            "}".repeat(32000) +
            "\nfunction C(props: { showFooter?: boolean }) { return <div />; }\n",
        },
        {
          config: vueNonPrimitiveConfig,
          id: "unclosed-vue-script-tags",
          path: "src/Page.vue",
          primitiveFiles: 0,
          source: "<script>\n".repeat(32000),
        },
        {
          config: vueNonPrimitiveConfig,
          id: "unclosed-vue-comments",
          path: "src/Page.vue",
          primitiveFiles: 0,
          source: "<!--\n".repeat(40000),
        },
        {
          config: vueNonPrimitiveConfig,
          id: "unclosed-vue-template-openers",
          path: "src/Page.vue",
          primitiveFiles: 0,
          source: "<template\n".repeat(16000),
        },
        {
          config: vueNonPrimitiveConfig,
          expected: { "ui.raw_controls": 0 },
          id: "malformed-vue-script-no-close",
          path: "src/Page.vue",
          primitiveFiles: 0,
          source: "<script>const x = 1;</script>\n<script\n",
        },
        {
          config: vueNonPrimitiveConfig,
          expected: {
            "ui.arbitrary_value_classes": 1,
            "ui.raw_color_literals": 1,
            "ui.raw_controls": 1,
          },
          id: "unicode-vue-case-fold",
          path: "src/Page.vue",
          primitiveFiles: 0,
          source:
            "<script setup lang=\"ts\">\n" +
            "const note = \"İ\";\n" +
            "</script>\n" +
            "<template>\n" +
            "<button className=\"bg-[#fff]\">İ</button>\n" +
            "</template>\n",
        },
        {
          config: tsxPathsConfig,
          id: "repeated-generic-openers",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "const z = " + "(<a".repeat(20000) + ";\n",
        },
        {
          config: tsxPathsConfig,
          id: "repeated-generic-openers-recovery",
          path: "src/components/Big.tsx",
          primitiveFiles: 1,
          source: "const s = `oops\nconst z = " + "(<a".repeat(20000) + ";\n",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`round6-bounded-${item.id}`);
        writeConfig(root, item.config);
        writeFile(root, item.path, item.source);
        const start = Date.now();
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, item.id).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], item.id).toBe(1);
        expect(result.metrics["ui.source_files"], item.id).toBe(1);
        expect(result.metrics["ui.primitive_files"], item.id).toBe(item.primitiveFiles);
        for (const [key, value] of Object.entries(item.expected ?? {})) {
          expect(result.metrics[key], `${item.id} ${key}`).toBe(value);
        }
        expect(Date.now() - start, item.id).toBeLessThan(1000);
      }
    }),
  );

  it.effect("matches normal metrics in recovery regex and closing-tag scans", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
      );
      const fixtures = [
        {
          expected: {
            "ui.arbitrary_value_classes": 1,
            "ui.raw_color_literals": 1,
            "ui.raw_controls": 1,
          },
          id: "quote-regex",
          normal: [
            "const cls = /'/;",
            "const commentLike = /a\\/*still-regex/;",
            "export const App = () => (<button onClick={() => /'/.test(s)} className=\"bg-[#fff]\">Go</button>);",
          ].join("\n"),
        },
        {
          expected: {
            "ui.arbitrary_value_classes": 1,
            "ui.inline_styles": 1,
            "ui.raw_color_literals": 2,
            "ui.raw_controls": 1,
          },
          id: "brace-regex",
          normal:
            "export const App = () => (<button onClick={() => /}/.test('x')} className=\"bg-[#fff]\" style={{ color: '#000' }}>Go</button>);",
        },
        {
          expected: {
            "ui.arbitrary_value_classes": 1,
            "ui.raw_color_literals": 1,
            "ui.raw_controls": 2,
          },
          id: "closing-tag",
          normal:
            "export const App = () => (<><button>Go</button><button className=\"bg-[#fff]\">Go</button></>);",
        },
      ];
      for (const item of fixtures) {
        for (const mode of ["normal", "recovery"]) {
          const root = tempRepo(`round6-recovery-${item.id}-${mode}`);
          writeConfig(root, config);
          writeFile(
            root,
            "src/App.tsx",
            mode === "recovery" ? `const s = \`oops\n${item.normal}` : item.normal,
          );
          const result = yield* live(
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
          );
          for (const [key, value] of Object.entries(item.expected)) {
            expect(result.metrics[key], `${item.id} ${mode} ${key}`).toBe(value);
          }
        }
      }
    }),
  );

  it.effect("counts assertions after members, regex, non-null, and as operands", () =>
    Effect.gen(function* () {
      const root = tempRepo("round6-assertions");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "const a = raw as Foo;",
          "value.type as Foo;",
          "obj.default as Bar;",
          "obj.is as Baz;",
          "obj.return as ReturnType;",
          "obj.case as CaseType;",
          "obj.as as Foo;",
          "as as Foo;",
          "const r = /x/ as RegExp;",
          "const s = foo! as Foo;",
          "`t` as string;",
          "'s' as string;",
          "1 as number;",
          "type as TypeName;",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(14);
    }),
  );

  it.effect("allows regex literals after else and do", () =>
    Effect.gen(function* () {
      const root = tempRepo("round6-else-do-regex");
      writeConfig(
        root,
        configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']"),
      );
      writeFile(
        root,
        "src/App.ts",
        [
          "if (cond) ok(); else /'/; const y = raw as Foo;",
          "do /'/; const y2 = raw as Foo; while (false);",
        ].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.metrics["ui.type_assertions"]).toBe(2);
    }),
  );
});

describe("audit-ui review round 7 fixes", () => {
  it.effect("keeps metrics after regex, comment, and JSX text quotes before generic arrows", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
      );
      const fixtures = [
        {
          firstLine: "const cls = /'/; const id = <T extends object>(x: T) => x;",
          id: "regex-quote",
        },
        {
          firstLine: "/* don't */ const id = <T extends object>(x: T) => x;",
          id: "block-comment-quote",
        },
        {
          firstLine:
            "export const App = () => <div>don't</div>; const id = <T extends object>(x: T) => x;",
          id: "jsx-text-quote",
        },
      ];
      for (const item of fixtures) {
        for (const mode of ["normal", "recovery"]) {
          const root = tempRepo(`round7-generic-${item.id}-${mode}`);
          writeConfig(root, config);
          const prefix = mode === "recovery" ? "const s = \`oops\n" : "";
          writeFile(
            root,
            "src/App.tsx",
            prefix +
              [
                item.firstLine,
                "const t = raw as Foo;",
                "export const AppView = () => <button className=\"bg-[#fff]\">Go</button>;",
              ].join("\n"),
          );
          writeFile(
            root,
            "src/components/C.tsx",
            prefix +
              [item.firstLine, "export interface CProps { open?: boolean }"].join("\n"),
          );
          const result = yield* live(
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
          );
          const label = `${item.id}-${mode}`;
          expect(result.outcome, label).not.toBe("blocked");
          expect(result.metrics["ui.files_scanned"], label).toBe(2);
          expect(result.metrics["ui.source_files"], label).toBe(2);
          expect(result.metrics["ui.primitive_files"], label).toBe(1);
          expect(result.metrics["ui.type_assertions"], label).toBe(1);
          expect(result.metrics["ui.primitive_boolean_props"], label).toBe(1);
          expect(result.metrics["ui.raw_controls"], label).toBe(1);
          expect(result.metrics["ui.raw_color_literals"], label).toBe(1);
          expect(result.metrics["ui.arbitrary_value_classes"], label).toBe(1);
        }
      }
    }),
  );

  it.effect("keeps metrics after a nested brace close followed by division", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
      );
      const source =
        "export const App = () => (<div data-x={{}/2} className=\"bg-[#fff]\"><button>Go</button><button>Go</button></div>);";
      for (const mode of ["normal", "recovery"]) {
        const root = tempRepo(`round7-nested-close-${mode}`);
        writeConfig(root, config);
        writeFile(
          root,
          "src/App.tsx",
          mode === "recovery" ? `const s = \`oops\n${source}` : source,
        );
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, mode).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], mode).toBe(1);
        expect(result.metrics["ui.source_files"], mode).toBe(1);
        expect(result.metrics["ui.raw_controls"], mode).toBe(2);
        expect(result.metrics["ui.raw_color_literals"], mode).toBe(1);
        expect(result.metrics["ui.arbitrary_value_classes"], mode).toBe(1);
      }
    }),
  );

  it.effect("matches normal type assertions in recovery template literal scans", () =>
    Effect.gen(function* () {
      const config = configFrontmatter("schemaVersion: 1\nsources: ['src/**/*.ts']");
      const source = "const t = `` / '/'; const y = raw as Foo;";
      for (const mode of ["normal", "recovery"]) {
        const root = tempRepo(`round7-recovery-template-${mode}`);
        writeConfig(root, config);
        writeFile(
          root,
          "src/App.ts",
          mode === "recovery" ? `const s = \`oops\n${source}` : source,
        );
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, mode).not.toBe("blocked");
        expect(result.metrics["ui.type_assertions"], mode).toBe(1);
      }
    }),
  );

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

  it.effect("bounds repeated incomplete recovery brace attributes", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
      );
      for (const count of [1000, 8000]) {
        const root = tempRepo(`round7-recovery-braces-${count}`);
        writeConfig(root, config);
        writeFile(
          root,
          "src/App.tsx",
          "const s = \`oops\n" + "<a b={".repeat(count),
        );
        const start = Date.now();
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, String(count)).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], String(count)).toBe(1);
        expect(result.metrics["ui.source_files"], String(count)).toBe(1);
        expect(result.metrics["ui.primitive_files"], String(count)).toBe(0);
        expect(result.metrics["ui.raw_controls"], String(count)).toBe(0);
        expect(Date.now() - start, String(count)).toBeLessThan(1000);
      }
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
      const start = Date.now();
      const scaling = yield* live(
        auditUi({ root: scalingRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(scaling.outcome).not.toBe("blocked");
      expect(scaling.metrics["ui.files_scanned"]).toBe(1);
      expect(scaling.metrics["ui.source_files"]).toBe(1);
      expect(scaling.metrics["ui.primitive_files"]).toBe(1);
      expect(scaling.metrics["ui.primitive_boolean_props"]).toBe(1000);
      expect(Date.now() - start).toBeLessThan(1000);
    }),
  );
});

describe("audit-ui review round 8 fixes", () => {
  it.effect("keeps metrics after nested JSX inside a JSX expression before a generic arrow", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
      );
      const root = tempRepo("round8-nested-jsx-expression");
      writeConfig(root, config);
      const firstLine =
        "export const App = () => { return <div>{cond ? <span>hi</span> : null}</div>; }; const id = <T extends object>(x: T) => x;";
      writeFile(
        root,
        "src/App.tsx",
        [
          firstLine,
          "const t = raw as Foo;",
          "export const AppView = () => <button className=\"bg-[#fff]\">Go</button>;",
        ].join("\n"),
      );
      writeFile(
        root,
        "src/components/C.tsx",
        [firstLine, "export interface CProps { open?: boolean }"].join("\n"),
      );
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(result.outcome).not.toBe("blocked");
      expect(result.metrics["ui.files_scanned"]).toBe(2);
      expect(result.metrics["ui.source_files"]).toBe(2);
      expect(result.metrics["ui.primitive_files"]).toBe(1);
      expect(result.metrics["ui.type_assertions"]).toBe(1);
      expect(result.metrics["ui.primitive_boolean_props"]).toBe(1);
      expect(result.metrics["ui.raw_controls"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(1);
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
    }),
  );

  it.effect("keeps metrics after template delimiters in normal multiline and recovery unclosed scans", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/components/**/*.tsx']",
      );
      const fixtures = [
        {
          appLines: [
            "const s = `",
            "hello",
            "world`; const id = <T extends object>(x: T) => x;",
          ],
          id: "multiline-template",
        },
        {
          appLines: [
            "const s = `oops; const id = <T extends object>(b: T) => b;",
          ],
          id: "unclosed-backtick",
        },
      ];
      for (const item of fixtures) {
        const root = tempRepo(`round8-template-${item.id}`);
        writeConfig(root, config);
        writeFile(
          root,
          "src/App.tsx",
          [
            ...item.appLines,
            "const t = raw as Foo;",
            "export const AppView = () => <button className=\"bg-[#fff]\">Go</button>;",
          ].join("\n"),
        );
        writeFile(
          root,
          "src/components/C.tsx",
          [
            ...item.appLines,
            "export interface CProps { open?: boolean }",
          ].join("\n"),
        );
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, item.id).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], item.id).toBe(2);
        expect(result.metrics["ui.source_files"], item.id).toBe(2);
        expect(result.metrics["ui.primitive_files"], item.id).toBe(1);
        expect(result.metrics["ui.type_assertions"], item.id).toBe(1);
        expect(result.metrics["ui.primitive_boolean_props"], item.id).toBe(1);
        expect(result.metrics["ui.raw_controls"], item.id).toBe(1);
        expect(result.metrics["ui.raw_color_literals"], item.id).toBe(1);
        expect(result.metrics["ui.arbitrary_value_classes"], item.id).toBe(1);
      }
    }),
  );

  it.effect("keeps generic arrow and assertion after JSX followed by division", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']",
      );
      const sources = [
        "export const App = () => <A /> / 2; const id = <T extends object>(x: T) => x; const y = raw as Foo;",
        "export const App = () => <div>hi</div> / 2; const id = <T extends object>(x: T) => x; const y = raw as Foo;",
      ];
      for (const [index, source] of sources.entries()) {
        const root = tempRepo(`round8-jsx-division-${index}`);
        writeConfig(root, config);
        writeFile(root, "src/App.tsx", source);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, String(index)).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], String(index)).toBe(1);
        expect(result.metrics["ui.source_files"], String(index)).toBe(1);
        expect(result.metrics["ui.type_assertions"], String(index)).toBe(1);
      }
    }),
  );

  it.effect("matches normal assertion counts in recovery JSX child brace expressions", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']",
      );
      const source = "export const App = () => <div>{raw as Foo} don't</div>;";
      for (const mode of ["normal", "recovery"]) {
        const root = tempRepo(`round8-recovery-jsx-child-${mode}`);
        writeConfig(root, config);
        writeFile(
          root,
          "src/App.tsx",
          mode === "recovery" ? `const s = \`oops\n${source}` : source,
        );
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, mode).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], mode).toBe(1);
        expect(result.metrics["ui.source_files"], mode).toBe(1);
        expect(result.metrics["ui.type_assertions"], mode).toBe(1);
      }
    }),
  );

  it.effect("keeps controls and style metrics with generic arrows in JSX attribute expressions", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']\nprimitives:\n  paths: ['src/primitives/**/*.tsx']",
      );
      const sources = [
        "export const App = () => <button title=\"a > b\" data-fn={<T extends object>(x: T) => x} className=\"bg-[#fff]\">Go</button>; const y = raw as Foo;",
        "export const App = () => <button onClick={() => {}} data-x={<T extends object>(x: T) => x} className=\"bg-[#fff]\">Go</button>; const y = raw as Foo;",
      ];
      for (const [index, source] of sources.entries()) {
        const root = tempRepo(`round8-jsx-attr-generic-${index}`);
        writeConfig(root, config);
        writeFile(root, "src/App.tsx", source);
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, String(index)).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], String(index)).toBe(1);
        expect(result.metrics["ui.source_files"], String(index)).toBe(1);
        expect(result.metrics["ui.raw_controls"], String(index)).toBe(1);
        expect(result.metrics["ui.raw_color_literals"], String(index)).toBe(1);
        expect(result.metrics["ui.arbitrary_value_classes"], String(index)).toBe(1);
        expect(result.metrics["ui.type_assertions"], String(index)).toBe(1);
      }
    }),
  );

  it.effect("bounds normal-mode generic arrow lookahead", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']",
      );
      const cases = [
        {
          id: "nested-openers",
          n: 32000,
          source: (n: number) => "const z = " + "(<a,".repeat(n) + ">(x)=>x;",
        },
        {
          id: "self-closing",
          n: 32000,
          source: (n: number) => "const z = " + "<a,/>()".repeat(n) + ";",
        },
        {
          id: "extends",
          n: 16000,
          source: (n: number) => "const z = " + "<T extends A/>(x:T)".repeat(n) + ";",
        },
        {
          id: "shared-close-nonparen",
          n: 32000,
          source: (n: number) =>
            "export const App = () => <div data-x={" +
            "(<a,".repeat(n) +
            ">" +
            " ".repeat(n) +
            "x} />;",
        },
        {
          id: "shared-close-unclosed-paren",
          n: 32000,
          source: (n: number) =>
            "export const App = () => <div data-x={" +
            "(<a,".repeat(n) +
            ">" +
            " ".repeat(n) +
            "(" +
            "x".repeat(n) +
            "} />;",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`round8-normal-lookahead-${item.id}`);
        writeConfig(root, config);
        writeFile(root, "src/App.tsx", item.source(item.n));
        const start = Date.now();
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, item.id).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], item.id).toBe(1);
        expect(result.metrics["ui.source_files"], item.id).toBe(1);
        expect(Date.now() - start, item.id).toBeLessThan(1000);
      }
    }),
  );

  it.effect("bounds recovery-mode generic arrow lookahead", () =>
    Effect.gen(function* () {
      const config = configFrontmatter(
        "schemaVersion: 1\nsources: ['src/**/*.tsx']",
      );
      const cases = [
        {
          id: "nested-openers",
          n: 32000,
          source: (n: number) => "const z = " + "(<a,".repeat(n) + ">(x)=>x;",
        },
        {
          id: "self-closing",
          n: 32000,
          source: (n: number) => "const z = " + "<a,/>()".repeat(n) + ";",
        },
        {
          id: "extends",
          n: 16000,
          source: (n: number) => "const z = " + "<T extends A/>(x:T)".repeat(n) + ";",
        },
        {
          id: "shared-close-nonparen",
          n: 32000,
          source: (n: number) =>
            "export const App = () => <div data-x={" +
            "(<a,".repeat(n) +
            ">" +
            " ".repeat(n) +
            "x} />;",
        },
        {
          id: "shared-close-unclosed-paren",
          n: 32000,
          source: (n: number) =>
            "export const App = () => <div data-x={" +
            "(<a,".repeat(n) +
            ">" +
            " ".repeat(n) +
            "(" +
            "x".repeat(n) +
            "} />;",
        },
      ];
      for (const item of cases) {
        const root = tempRepo(`round8-recovery-lookahead-${item.id}`);
        writeConfig(root, config);
        writeFile(root, "src/App.tsx", "const s = `oops\n" + item.source(item.n));
        const start = Date.now();
        const result = yield* live(
          auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
        );
        expect(result.outcome, item.id).not.toBe("blocked");
        expect(result.metrics["ui.files_scanned"], item.id).toBe(1);
        expect(result.metrics["ui.source_files"], item.id).toBe(1);
        expect(Date.now() - start, item.id).toBeLessThan(1000);
      }
    }),
  );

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
          const start = Date.now();
          const result = yield* live(
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31" }),
          );
          expect(result.outcome, label).not.toBe("blocked");
          expect(result.metrics["ui.files_scanned"], label).toBe(1);
          expect(result.metrics["ui.source_files"], label).toBe(1);
          expect(result.metrics["ui.raw_controls"], label).toBe(1);
          expect(result.metrics["ui.raw_color_literals"], label).toBe(0);
          expect(Date.now() - start, label).toBeLessThan(1000);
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
      const checklistDocs = readFileSync(
        join(process.cwd(), "skills/sdlc/audit-ui/references/checklist.md"),
        "utf8",
      );
      expect(checklistDocs).toContain("## Artifact writes");
      expect(checklistDocs).toContain("artifact-write-failed");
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
      expect(review4Frontmatter).toContain("status: active");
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
      expect(newPlan.split("---")[1] ?? "").toContain("status: active");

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
      expect(sdlc).toContain("Last updated: 2026-12-31");
      expect(sdlc).toContain("## UI health audits");
      const todo = readFileSync(join(process.cwd(), "TODO.md"), "utf8");
      expect(todo).toContain("Last updated: 2026-12-31");
      expect(todo).toContain("| 26 | UI health audit skill | accepted 2026-12-31 |");
      expect(todo).toContain("See ADR 0026. |");
      expect(existsSync(join(process.cwd(), "docs/adr/0026-ui-health-audit.md"))).toBe(true);
      expect(existsSync(join(process.cwd(), "docs/adr/0025-ticket-hosted-sdlc-stage-record.md"))).toBe(true);
      expect(existsSync(join(process.cwd(), "docs/adr/0025-ui-health-audit.md"))).toBe(false);
      const rightSize = readFileSync(join(process.cwd(), "src/core/right-size.test.ts"), "utf8");
      expect(rightSize).toContain('"Last updated: 2026-12-31"');
      const traceability = readFileSync(
        join(process.cwd(), "src/core/sdlc-traceability.test.ts"),
        "utf8",
      );
      expect(traceability).toContain('"Last updated: 2026-12-31"');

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
