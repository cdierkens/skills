import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { ReportSchema } from "../../../core/contracts/report";
import { CliError } from "../../../core/errors";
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
      expect(result.metrics["ui.arbitrary_value_classes"]).toBe(1);
      expect(result.metrics["ui.raw_color_literals"]).toBe(2);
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

  it.effect("reserves distinct artifact suffixes for concurrent writes", () =>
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
      expect(run.stdout).toContain('"outcome": "pass"');
      expect(run.stdout).toContain("docs/audits/2026-");
    }),
  );

});
