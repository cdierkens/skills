import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, FileSystem, PlatformError, Schema } from "effect";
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
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { ScenarioFileSchema } from "../../../core/contracts/evals";
import { ReportSchema } from "../../../core/contracts/report";
import { CliError } from "../../../core/errors";
import { validateRepo } from "../../../core/validate";
import {
  auditUi,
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
        ["--root", "a", "--root", "b"],
        ["--config"],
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
        "no frontmatter",
        configFrontmatter("schemaVersion: 2"),
        configFrontmatter("schemaVersion: 1\nextra: true"),
        configFrontmatter("schemaVersion: 1\nsources: nope"),
        configFrontmatter("schemaVersion: 1\nguardrails:\n  - other"),
        configFrontmatter("schemaVersion: 1\nsources:\n  - '/abs'"),
        configFrontmatter("schemaVersion: 1\nsources:\n  - '../x'"),
        configFrontmatter("schemaVersion: 1\nsources:\n  - 'a\\\\b'"),
        configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - '/abs'"),
        configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - '../x'"),
        configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - './../x'"),
        configFrontmatter("schemaVersion: 1\nprimitives:\n  imports:\n    - 'bad value'"),
      ];
      for (const raw of invalid) {
        const error = yield* Effect.flip(parseUiAuditConfig(raw));
        expect(error).toBeInstanceOf(CliError);
      }
      for (const spec of ["./shared", "~/components", "@scope/ui", "pkg/subpath"]) {
        const config = yield* parseUiAuditConfig(
          configFrontmatter(
            `schemaVersion: 1\nprimitives:\n  imports:\n    - '${spec}'`,
          ),
        );
        expect(config.primitives.imports).toEqual([spec]);
      }
      for (const spec of ["/abs", "../x", "./../x", ".", "..", "a b"]) {
        const error = yield* Effect.flip(
          parseUiAuditConfig(
            configFrontmatter(
              `schemaVersion: 1\nprimitives:\n  imports:\n    - '${spec}'`,
            ),
          ),
        );
        expect(error).toBeInstanceOf(CliError);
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
      expect(findCheck(missing, "config")).toMatchObject({
        evidence: "missing docs/agents/ui-audit.md. Add docs/agents/ui-audit.md to enable primitive, story, and override checks.",
        status: "not_run",
      });
      expect(findCheck(missing, "primitives")?.evidence).toContain(
        "primitives.paths missing: missing config file.",
      );
      expect(findCheck(missing, "primitive-imports")?.evidence).toContain(
        "primitives.imports missing: missing config file.",
      );
      expect(findCheck(missing, "inventory")?.status).toBe("pass");
      expect(findCheck(missing, "tokens")?.status).toBe("pass");
      expect(findCheck(missing, "guardrails")?.status).toBe("pass");
      expect(missing.metrics["ui.raw_controls"]).toBe(0);
      expect(missing.humanReview).toEqual({
        reasons: ["config-missing", "partial-scan"],
        required: true,
      });
      yield* decodeReport(missing);

      const invalidRoot = tempRepo("invalid-config");
      writeConfig(invalidRoot, "not yaml frontmatter");
      const invalid = yield* live(
        auditUi({ root: invalidRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(invalid.outcome).toBe("partial");
      expect(findCheck(invalid, "config")?.status).toBe("fail");
      expect(hasRule(invalid, "ui/config")).toBe(true);
      expect(invalid.humanReview.reasons).toEqual(["config-error", "partial-scan"]);

      const directoryRoot = tempRepo("directory-config");
      mkdir(directoryRoot, "docs/agents/ui-audit.md");
      writeFile(directoryRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const directory = yield* live(
        auditUi({ root: directoryRoot, skillVersion: "sha256:test", today: "2026-12-31" }),
      );
      expect(directory.outcome).toBe("partial");
      expect(findCheck(directory, "config")?.status).toBe("fail");
      expect(findCheck(directory, "config")?.evidence).toContain(
        "config path is not a regular file",
      );
    }),
  );

  it.effect("blocks explicit config path and content errors with exact evidence", () =>
    Effect.gen(function* () {
      const root = tempRepo("explicit-config");
      writeConfig(root);
      writeFile(root, "src/App.tsx", "export const App = () => <div />;\n");
      writeFile(root, "bad-config.md", "not yaml");

      const pathErrors = [
        { path: "missing.md", reason: "config-path-unsafe" },
        { path: "/etc/passwd", reason: "config-path-unsafe" },
        { path: "../outside.md", reason: "config-path-unsafe" },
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
        expect(result.blockedReason).toBe(item.reason ?? "config-path-unsafe");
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
        expect(result.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);
        expect(result.auditPath).toContain("docs/audits/2026-12-31-ui-");
        expect(result.reportPath).toBeDefined();
        expect(existsSync(join(root, result.auditPath ?? ""))).toBe(true);
        expect(existsSync(join(root, result.reportPath ?? ""))).toBe(true);
      }

      const content = yield* live(
        auditUi({
          configPath: "bad-config.md",
          root,
          skillVersion: "sha256:test",
          today: "2026-12-31",
          write: false,
        }),
      );
      expect(content.outcome).toBe("blocked");
      expect(content.blockedReason).toBe("config-content-invalid");
      expect(content.auditPath).toBeUndefined();
      expect(content.reportPath).toBeUndefined();
      expect(findCheck(content, "config")?.status).toBe("fail");
      const configFinding = content.findings[0];
      expect(configFinding?.summary).toBe(
        "ui/config: Invalid config at bad-config.md: missing YAML frontmatter block delimited by ---. Fix bad-config.md and rerun.",
      );
      expect(configFinding?.location).toBe("bad-config.md");
      expect(findCheck(content, "inventory")?.evidence).toBe(
        "blocked scan: config-content-invalid",
      );
      expect(content.humanReview.reasons).toEqual(["blocked-scan", "config-error"]);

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
      expect(result.blockedReason).toBe("root-missing-or-unreadable");
      expect(result.checks).toHaveLength(9);
      expect(result.checks.every((check) => check.status === "not_run")).toBe(true);
      expect(result.findings).toEqual([]);
      expect(result.metrics["ui.files_scanned"]).toBe(0);
      expect(result.humanReview).toEqual({ reasons: ["blocked-scan"], required: true });
      expect(result.uncertainty.level).toBe("high");
      yield* decodeReport(result);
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

  it.live("reserves distinct artifact suffixes for concurrent writes", () =>
    Effect.gen(function* () {
      const root = tempRepo("concurrent");
      writeConfig(root);
      componentWithStory(root);
      writeFile(root, "src/App.tsx", "import { Button } from '@app/ui';\nexport const App = () => <Button />;\n");
      const results = yield* live(
        Effect.all(
          [
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
            auditUi({ root, skillVersion: "sha256:test", today: "2026-12-31", write: true }),
          ],
          { concurrency: "unbounded" },
        ),
      );
      const paths = results.map((item) => item.auditPath);
      expect(new Set(paths).size).toBe(2);
      expect(paths).toContain("docs/audits/2026-12-31-ui-concurrent.md");
      expect(paths).toContain("docs/audits/2026-12-31-ui-concurrent-2.md");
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

function agePath(fullPath: string, millisecondsAgo: number): void {
  const date = new Date(Date.now() - millisecondsAgo);
  utimesSync(fullPath, date, date);
}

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

describe("audit-ui lock protocol and artifact failures", () => {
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

  function auditLockPath(root: string, slug: string): string {
    return join(root, `docs/audits/.locks/${today}-ui-${slug}.md.lock`);
  }

  function reportLockPath(root: string, slug: string): string {
    return join(root, `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock`);
  }

  it.effect("removes stale valid and malformed locks before acquiring", () =>
    Effect.gen(function* () {
      const validRoot = createWritableRepo("lock-stale-valid");
      writeFile(
        validRoot,
        `docs/audits/.locks/${today}-ui-lock-stale-valid.md.lock`,
        JSON.stringify({ createdUtc: new Date().toISOString(), pid: 123 }),
      );
      writeFile(
        validRoot,
        `docs/reports/.locks/audit-ui-${today}-ui-lock-stale-valid.report.json.lock`,
        JSON.stringify({ createdUtc: new Date().toISOString(), pid: 123 }),
      );
      agePath(auditLockPath(validRoot, "lock-stale-valid"), 2 * 60 * 60 * 1000);
      agePath(reportLockPath(validRoot, "lock-stale-valid"), 2 * 60 * 60 * 1000);
      const validResult = yield* live(
        auditUi({ root: validRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(validResult.outcome).toBe("pass");
      expect(validResult.auditPath).toBe(`docs/audits/${today}-ui-lock-stale-valid.md`);
      expect(existsSync(auditLockPath(validRoot, "lock-stale-valid"))).toBe(false);
      expect(existsSync(reportLockPath(validRoot, "lock-stale-valid"))).toBe(false);
      expect(readdirSync(join(validRoot, "docs/audits/.locks"))).toEqual([]);
      expect(readdirSync(join(validRoot, "docs/reports/.locks"))).toEqual([]);

      const malformedRoot = createWritableRepo("lock-stale-malformed");
      writeFile(
        malformedRoot,
        `docs/audits/.locks/${today}-ui-lock-stale-malformed.md.lock`,
        "",
      );
      writeFile(
        malformedRoot,
        `docs/reports/.locks/audit-ui-${today}-ui-lock-stale-malformed.report.json.lock`,
        '{"pid":',
      );
      agePath(auditLockPath(malformedRoot, "lock-stale-malformed"), 2 * 60 * 1000);
      agePath(reportLockPath(malformedRoot, "lock-stale-malformed"), 2 * 60 * 1000);
      const malformedResult = yield* live(
        auditUi({ root: malformedRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(malformedResult.outcome).toBe("pass");
      expect(malformedResult.auditPath).toBe(`docs/audits/${today}-ui-lock-stale-malformed.md`);
      expect(existsSync(auditLockPath(malformedRoot, "lock-stale-malformed"))).toBe(false);
      expect(existsSync(reportLockPath(malformedRoot, "lock-stale-malformed"))).toBe(false);
    }),
  );

  it.live("waits for live contention and acquires after retry", () =>
    Effect.gen(function* () {
      const root = createWritableRepo("lock-retry");
      const lockPath = auditLockPath(root, "lock-retry");
      writeFile(
        root,
        `docs/audits/.locks/${today}-ui-lock-retry.md.lock`,
        JSON.stringify({ createdUtc: new Date().toISOString(), pid: 321 }),
      );
      const remover = yield* Effect.forkChild(
        Effect.gen(function* () {
          yield* Effect.sleep("250 millis");
          yield* Effect.sync(() => {
            rmSync(lockPath, { force: true });
          });
        }),
      );
      const start = Date.now();
      const result = yield* live(
        auditUi({ root, skillVersion: "sha256:test", today, write: true }),
      );
      yield* Fiber.join(remover);
      expect(result.outcome).toBe("pass");
      expect(Date.now() - start).toBeGreaterThanOrEqual(150);
      expect(existsSync(lockPath)).toBe(false);
    }),
  );

  it.effect("blocks lock symlinks, lock directory redirects, and releases locks on failure", () =>
    Effect.gen(function* () {
      const lockRoot = createWritableRepo("lock-symlink");
      const outside = tempRepo("lock-outside");
      mkdir(outside, "docs/audits/.locks");
      mkdir(outside, "docs/reports/.locks");
      const target = join(outside, "target.txt");
      writeFileSync(target, "keep", "utf8");
      mkdir(lockRoot, "docs/audits/.locks");
      symlinkSync(target, auditLockPath(lockRoot, "lock-symlink"));
      const blocked = yield* live(
        auditUi({ root: lockRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(blocked.outcome).toBe("blocked");
      expect(blocked.blockedReason).toBe("output-containment-failed");
      expect(blocked.auditPath).toBeUndefined();
      expect(blocked.reportPath).toBeUndefined();
      expect(readFileSync(target, "utf8")).toBe("keep");

      const reportLockRoot = createWritableRepo("lock-report-symlink");
      mkdir(reportLockRoot, "docs/reports/.locks");
      symlinkSync(target, reportLockPath(reportLockRoot, "lock-report-symlink"));
      const reportBlocked = yield* live(
        auditUi({ root: reportLockRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(reportBlocked.outcome).toBe("blocked");
      expect(reportBlocked.blockedReason).toBe("output-containment-failed");
      expect(existsSync(auditLockPath(reportLockRoot, "lock-report-symlink"))).toBe(false);
      expect(existsSync(reportLockPath(reportLockRoot, "lock-report-symlink"))).toBe(true);

      const dirRoot = createWritableRepo("lock-dir-symlink");
      mkdir(dirRoot, "docs/audits");
      const outsideLocks = tempRepo("outside-locks");
      symlinkSync(outsideLocks, join(dirRoot, "docs/audits/.locks"));
      const dirBlocked = yield* live(
        auditUi({ root: dirRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(dirBlocked.outcome).toBe("blocked");
      expect(dirBlocked.blockedReason).toBe("output-containment-failed");
      expect(readdirSync(outsideLocks)).toEqual([]);
    }),
  );

  it.effect("maps lock create and stale remove failures to artifact-write-failed", () =>
    Effect.gen(function* () {
      const root = createWritableRepo("lock-create-failure");
      const denied = PlatformError.systemError({
        _tag: "PermissionDenied",
        description: "lock denied",
        method: "open",
        module: "FileSystem",
        pathOrDescriptor: auditLockPath(root, "lock-create-failure"),
      });
      const failed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          open: (targetPath, options) =>
            targetPath.endsWith(`docs/audits/.locks/${today}-ui-lock-create-failure.md.lock`)
              ? Effect.fail(denied)
              : fs.open(targetPath, options),
        }),
        auditUi({ root, skillVersion: "sha256:test", today, write: true }),
      );
      expect(failed.outcome).toBe("blocked");
      expect(failed.blockedReason).toBe("artifact-write-failed");

      const staleRoot = createWritableRepo("lock-stale-remove-failure");
      writeFile(
        staleRoot,
        `docs/audits/.locks/${today}-ui-lock-stale-remove-failure.md.lock`,
        JSON.stringify({ createdUtc: new Date().toISOString(), pid: 1 }),
      );
      agePath(auditLockPath(staleRoot, "lock-stale-remove-failure"), 2 * 60 * 60 * 1000);
      const removeDenied = PlatformError.systemError({
        _tag: "PermissionDenied",
        description: "remove denied",
        method: "remove",
        module: "FileSystem",
        pathOrDescriptor: auditLockPath(staleRoot, "lock-stale-remove-failure"),
      });
      const staleFailed = yield* liveWithFileSystem(
        (fs) => ({
          ...fs,
          remove: (targetPath, options) =>
            targetPath.endsWith(`docs/audits/.locks/${today}-ui-lock-stale-remove-failure.md.lock`)
              ? Effect.fail(removeDenied)
              : fs.remove(targetPath, options),
        }),
        auditUi({ root: staleRoot, skillVersion: "sha256:test", today, write: true }),
      );
      expect(staleFailed.outcome).toBe("blocked");
      expect(staleFailed.blockedReason).toBe("artifact-write-failed");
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
      expect(existsSync(auditLockPath(root, "report-write-failure"))).toBe(false);
      expect(existsSync(reportLockPath(root, "report-write-failure"))).toBe(false);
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
      expect(existsSync(auditLockPathFor(root))).toBe(false);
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

function auditLockPathFor(root: string): string {
  return join(root, "docs/audits/.locks/2026-12-31-ui-write-permission.md.lock");
}

describe("audit-ui CLI, scenarios, docs, and self-audit", () => {
  it.effect("handles CLI help, malformed args, blocked, partial, and sorted JSON output", () =>
    Effect.gen(function* () {
      const bundle = join(process.cwd(), "skills/sdlc/audit-ui/scripts/audit-ui.mjs");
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
      expect(blocked.stdout).toContain('"blockedReason": "root-missing-or-unreadable"');
      expect(blocked.stdout).toContain('"outcome": "blocked"');

      const partialRoot = tempRepo("cli-partial");
      writeFile(partialRoot, "src/App.tsx", "export const App = () => <div />;\n");
      const partial = spawnSync(process.execPath, [bundle, "--root", partialRoot], {
        encoding: "utf8",
      });
      expect(partial.status).toBe(0);
      expect(partial.stdout).toContain('"outcome": "partial"');
      const topKeys = [...partial.stdout.matchAll(/^  "([^"]+)":/gm)].map((match) => match[1]);
      expect(topKeys).toEqual([...topKeys].sort());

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
        ["healthy-tsx-pass", "Healthy TSX repo passes with complete metrics", ["happy-path", "tsx"]],
        ["drift-tsx-findings", "Drift TSX repo reports medium and low findings", ["drift", "tsx"]],
        ["vue-sfc-scan", "Vue SFC scan covers script and template without alias false positives", ["happy-path", "vue"]],
        ["default-config-partial", "Missing or invalid default config yields partial with generic checks", ["partial", "config"]],
        ["paths-imports-partial", "Partial primitive config leaves dependent checks not_run", ["partial", "config"]],
        ["explicit-config-blocked", "Malformed explicit config blocks without generic scan", ["failure-mode", "config"]],
        ["evidence-gap-partial", "Escaping symlink produces evidence gap partial report", ["failure-mode", "containment"]],
        ["unsafe-output-blocked", "Unsafe output path blocks without writing through symlink", ["failure-mode", "containment"]],
      ];
      expect(scenarios.scenarios.map((item) => item.id)).toEqual(expected.map((item) => item[0]));
      for (const [id, title, tags] of expected) {
        const scenario = scenarios.scenarios.find((item) => item.id === id);
        expect(scenario?.title).toBe(title);
        expect(scenario?.tags).toEqual(tags);
        expect(scenario?.rubric.length).toBeGreaterThan(0);
        expect(scenario?.fixture).toBeDefined();
        expect(existsSync(join(process.cwd(), scenario?.fixture ?? ""))).toBe(true);
        expect(lstatSync(join(process.cwd(), scenario?.fixture ?? "")).isSymbolicLink()).toBe(false);
      }
      const pathsScenario = scenarios.scenarios.find((item) => item.id === "paths-imports-partial");
      expect(pathsScenario?.prompt).toBe(
        "Run audit-ui with the two configs in evals/audit-ui/fixtures/paths-imports-partial on temporary copies.",
      );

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
