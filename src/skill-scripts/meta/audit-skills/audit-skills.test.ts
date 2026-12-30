import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  auditCheckIds,
  auditRepo,
  entrypointMatches,
  parseAuditArgs,
} from "./audit-skills";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function scenario(
  id: string,
  options?: { fixture?: string; rubric?: string; title?: string },
): Record<string, unknown> {
  return {
    id,
    prompt: "Do the thing.",
    rubric: [
      {
        description: "Task completed.",
        id: options?.rubric ?? "done",
      },
    ],
    skill: "demo-skill",
    tags: ["test"],
    title: options?.title ?? `Scenario ${id}`,
    ...(options?.fixture !== undefined ? { fixture: options.fixture } : {}),
  };
}

function skillMarkdown(
  id: string,
  body = "# Demo\n\nDo the thing.\n",
  overrides?: {
    description?: string;
    extra?: string;
    name?: string;
  },
): string {
  const name = overrides?.name ?? id;
  const description =
    overrides?.description ??
    "Demo skill for audit tests. Use when testing the audit script.";
  const extra = overrides?.extra ?? "";
  return `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n${body}`;
}

function tempRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-audit-"));
  tempRoots.push(root);
  return root;
}

function validRepo(id = "demo-skill", bucket = "meta"): string {
  const root = tempRepo();
  writeSkill(root, join("skills", bucket, id), id);
  writeScenarios(root, id);
  return root;
}

function writeFile(root: string, relativePath: string, contents: string): void {
  const full = join(root, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, contents, "utf8");
}

function writeScenarios(
  root: string,
  id: string,
  scenarios: readonly Record<string, unknown>[] = [
    {
      id: "scenario-1",
      prompt: "Do the thing.",
      rubric: [{ description: "Task completed.", id: "done" }],
      skill: id,
      tags: ["test"],
      title: "Scenario 1",
    },
    {
      id: "scenario-2",
      prompt: "Do the other thing.",
      rubric: [{ description: "Task completed.", id: "done" }],
      skill: id,
      tags: ["test"],
      title: "Scenario 2",
    },
    {
      id: "scenario-3",
      prompt: "Handle the failure.",
      rubric: [{ description: "Task blocked.", id: "blocked" }],
      skill: id,
      tags: ["test"],
      title: "Scenario 3",
    },
  ],
): void {
  writeFile(
    root,
    join("evals", id, "scenarios.json"),
    JSON.stringify({ scenarios, schemaVersion: 1, skill: id }, null, 2),
  );
}

function writeSkill(
  root: string,
  relativeDir: string,
  id: string,
  options?: {
    body?: string;
    description?: string;
    extra?: string;
    name?: string;
  },
): void {
  writeFile(
    root,
    join(relativeDir, "SKILL.md"),
    skillMarkdown(id, options?.body, {
      ...(options?.description !== undefined
        ? { description: options.description }
        : {}),
      ...(options?.extra !== undefined ? { extra: options.extra } : {}),
      ...(options?.name !== undefined ? { name: options.name } : {}),
    }),
  );
}

describe("parseAuditArgs", () => {
  it.effect("parses root, skill, and help options", () =>
    Effect.gen(function* () {
      const parsed = yield* parseAuditArgs([
        "--root",
        "repo",
        "--skill=demo",
      ]);
      expect(parsed.root).toBe("repo");
      expect(parsed.skillId).toBe("demo");
      expect(parsed.help).toBe(false);

      const help = yield* parseAuditArgs(["--help"]);
      expect(help.help).toBe(true);
    }),
  );

  it.effect("rejects unknown options and repeated skill flags", () =>
    Effect.gen(function* () {
      const unknown = yield* Effect.flip(parseAuditArgs(["--wat"]));
      expect(unknown.message).toContain("Unknown option");
      const repeated = yield* Effect.flip(
        parseAuditArgs(["--skill", "a", "--skill", "b"]),
      );
      expect(repeated.message).toContain("once");
    }),
  );
});

describe("committed bundle", () => {
  it("runs through a symlinked skill directory", () => {
    const temp = tempRepo();
    const linkedSkill = join(temp, "audit-skills");
    symlinkSync(
      join(process.cwd(), "skills", "meta", "audit-skills"),
      linkedSkill,
      "dir",
    );
    const fixtureRoot = join(
      process.cwd(),
      "evals",
      "audit-skills",
      "fixtures",
      "clean-skill",
    );
    const result = spawnSync(
      process.execPath,
      [
        join(linkedSkill, "scripts", "audit-skills.mjs"),
        "--root",
        fixtureRoot,
        "--skill",
        "clean-skill",
      ],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain('"ok": true');
    expect(result.stdout).toContain('"id": "clean-skill"');
  });
});

describe("entrypointMatches", () => {
  it.effect("canonicalizes symlinked entrypoint paths for the fallback", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      const target = join(root, "target.mjs");
      const other = join(root, "other.mjs");
      const link = join(root, "link.mjs");
      writeFileSync(target, "export {};\n", "utf8");
      writeFileSync(other, "export {};\n", "utf8");
      symlinkSync(target, link, "file");
      expect(
        yield* live(entrypointMatches(link, pathToFileURL(target).href)),
      ).toBe(true);
      expect(
        yield* live(entrypointMatches(link, pathToFileURL(other).href)),
      ).toBe(false);
    }),
  );
});

describe("auditRepo", () => {
  it.effect("passes a clean promoted skill with every check recorded", () =>
    Effect.gen(function* () {
      const root = validRepo();
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);
      expect(result.repositoryFindings).toEqual([]);
      expect(result.skills).toHaveLength(1);
      const skill = result.skills[0];
      expect(skill?.id).toBe("demo-skill");
      expect(skill?.path).toBe("skills/meta/demo-skill");
      expect(skill?.findings).toEqual([]);
      expect(skill?.checks.map((check) => check.id)).toEqual([
        ...auditCheckIds,
      ]);
      expect(skill?.checks.every((check) => check.status === "pass")).toBe(
        true,
      );
      expect(result.summary.checks).toBe(auditCheckIds.length);
      expect(result.summary.findings).toBe(0);
    }),
  );

  it.effect("filters to one skill and fails on unknown IDs", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "skills/engineering/other-skill", "other-skill");
      writeScenarios(root, "other-skill");

      const filtered = yield* live(
        auditRepo({ root, skillId: "other-skill" }),
      );
      expect(filtered.ok).toBe(true);
      expect(filtered.skills.map((skill) => skill.id)).toEqual([
        "other-skill",
      ]);

      const error = yield* Effect.flip(
        live(auditRepo({ root, skillId: "missing-skill" })),
      );
      expect(error._tag).toBe("AuditError");
      if (error._tag === "AuditError") {
        expect(error.message).toContain("Unknown shipped skill ID");
        expect(error.message).toContain("other-skill");
      }
    }),
  );

  it.effect("finds layout, link, portability, and style defects", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      const body =
        "# Demo\n\nSee [missing](references/missing.md).\n\n" +
        "Use /Users/chris/project and keep this \u2014 clear.\n";
      writeSkill(root, "skills/meta/demo-skill", "demo-skill", {
        body,
        description: "Demo <b>tags</b> skill for tests.",
        extra: "version: 1\n",
        name: "wrong-name",
      });
      writeFile(
        root,
        "skills/meta/demo-skill/README.md",
        "# Stray doc\n\nShould not be in the skill folder.\n",
      );
      writeFile(
        root,
        "skills/meta/demo-skill/references/nested/file.md",
        "# Nested\n",
      );
      writeScenarios(root, "demo-skill");
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(false);
      const skill = result.skills[0];
      const rules = new Set(skill?.findings.map((item) => item.rule));
      expect(rules.has("layout.id")).toBe(true);
      expect(rules.has("layout.frontmatter")).toBe(true);
      expect(rules.has("layout.structure")).toBe(true);
      expect(rules.has("layout.links")).toBe(true);
      expect(rules.has("layout.portability")).toBe(true);
      expect(rules.has("layout.style")).toBe(true);
      const frontmatter = skill?.findings.filter(
        (item) => item.rule === "layout.frontmatter",
      );
      expect(
        frontmatter?.some((item) => item.message.includes("XML tags")),
      ).toBe(true);
      expect(
        frontmatter?.some((item) => item.message.includes("unsupported field")),
      ).toBe(true);
      const style = skill?.findings.find(
        (item) => item.rule === "layout.style",
      );
      expect(style?.line).toBe(11);
      expect(style?.severity).toBe("low");
      expect(
        skill?.checks.find((check) => check.id === "layout.links")?.status,
      ).toBe("fail");
    }),
  );

  it.effect("flags quoted unsupported frontmatter keys", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill", {
        extra: '"version": 1\n',
      });
      writeScenarios(root, "demo-skill");
      const result = yield* live(auditRepo({ root }));
      const frontmatter = result.skills[0]?.findings.filter(
        (item) => item.rule === "layout.frontmatter",
      );
      expect(
        frontmatter?.some(
          (item) =>
            item.message.includes("unsupported field") &&
            item.message.includes("version"),
        ),
      ).toBe(true);
    }),
  );

  it.effect("flags deep links from SKILL.md", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill", {
        body: "# Demo\n\nSee [deep](references/nested/file.md).\n",
      });
      writeFile(
        root,
        "skills/meta/demo-skill/references/nested/file.md",
        "# Nested\n",
      );
      writeScenarios(root, "demo-skill");
      const result = yield* live(auditRepo({ root }));
      const skill = result.skills[0];
      const linkFinding = skill?.findings.find(
        (item) => item.rule === "layout.links",
      );
      expect(linkFinding?.severity).toBe("medium");
      expect(linkFinding?.message).toContain("deeper than one level");
      expect(
        skill?.findings.some((item) => item.rule === "layout.structure"),
      ).toBe(true);
    }),
  );

  it.effect("handles invalid frontmatter with a not_run ID check", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeFile(root, "skills/meta/demo-skill/SKILL.md", "# No frontmatter\n");
      writeScenarios(root, "demo-skill");
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(false);
      const skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "layout.frontmatter")
          ?.status,
      ).toBe("fail");
      expect(
        skill?.checks.find((check) => check.id === "layout.id")?.status,
      ).toBe("not_run");
      expect(result.summary.notRunChecks).toBe(1);
    }),
  );

  it.effect("requires three scenarios and reports missing scenarios", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill");
      let result = yield* live(auditRepo({ root }));
      let skill = result.skills[0];
      expect(
        skill?.findings.some((item) =>
          item.message.includes("missing eval scenarios"),
        ),
      ).toBe(true);
      expect(
        skill?.checks.find((check) => check.id === "eval.scenario-fields")
          ?.status,
      ).toBe("not_run");
      expect(
        skill?.checks.find((check) => check.id === "eval.fixtures")?.status,
      ).toBe("not_run");

      writeScenarios(root, "demo-skill", [
        {
          id: "scenario-1",
          prompt: "Do the thing.",
          rubric: [{ description: "Task completed.", id: "done" }],
          skill: "demo-skill",
          tags: ["test"],
          title: "Scenario 1",
        },
      ]);
      result = yield* live(auditRepo({ root }));
      skill = result.skills[0];
      expect(
        skill?.findings.some((item) =>
          item.message.includes("at least 3 scenarios"),
        ),
      ).toBe(true);
    }),
  );

  it.effect("validates scenario fields and fixtures", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill");
      const outsideRoot = tempRepo();
      writeFile(outsideRoot, "outside.md", "outside\n");
      const fixturesDir = join(root, "evals", "demo-skill", "fixtures");
      mkdirSync(fixturesDir, { recursive: true });
      writeFile(root, "evals/demo-skill/fixtures/..notes.md", "valid dotdot name\n");
      symlinkSync(join(outsideRoot, "outside.md"), join(fixturesDir, "link.md"));
      writeScenarios(root, "demo-skill", [
        {
          id: "bad-fields",
          prompt: "",
          rubric: [
            { description: "First.", id: "same" },
            { description: "Second.", id: "same" },
          ],
          skill: "demo-skill",
          tags: ["test"],
          title: "",
        },
        scenario("missing-fixture", {
          fixture: "evals/demo-skill/fixtures/missing.md",
        }),
        {
          fixture: "evals/other/fixtures/outside.md",
          id: "outside-fixture",
          prompt: "Do the thing.",
          rubric: [{ description: "Done.", id: "done" }],
          skill: "demo-skill",
          tags: ["test"],
          title: "Outside fixture",
        },
        scenario("symlink-fixture", {
          fixture: "evals/demo-skill/fixtures/link.md",
        }),
        scenario("dotdot-prefixed-fixture", {
          fixture: "evals/demo-skill/fixtures/..notes.md",
        }),
      ]);
      const result = yield* live(auditRepo({ root }));
      const skill = result.skills[0];
      const fieldMessages = skill?.findings
        .filter((item) => item.rule === "eval.scenario-fields")
        .map((item) => item.message)
        .join("\n");
      expect(fieldMessages).toContain("must have a title");
      expect(fieldMessages).toContain("must have a prompt");
      expect(fieldMessages).toContain("duplicate rubric id");
      expect(
        skill?.findings.some((item) =>
          item.message.includes("does not exist"),
        ),
      ).toBe(true);
      expect(
        skill?.findings.some((item) =>
          item.message.includes("must live under"),
        ),
      ).toBe(true);
      expect(
        skill?.findings.some((item) =>
          item.message.includes("without a symlink redirect"),
        ),
      ).toBe(true);
      expect(
        skill?.findings.some((item) =>
          item.message.includes("fixtures/..notes.md") &&
          item.rule === "eval.fixtures",
        ),
      ).toBe(false);
    }),
  );

  it.effect("accepts valid experiments and flags weak design", () =>
    Effect.gen(function* () {
      const root = validRepo();
      const experimentPath = "evals/demo-skill/experiments/paired.json";
      const base = {
        alpha: 0.05,
        conditions: ["skill-off", "skill-on"],
        description: "Test whether the skill improves task scores.",
        harnesses: ["claude-code"],
        id: "paired",
        minDetectableEffect: 0.2,
        models: ["test-model"],
        plannedRepeats: 2,
        primaryMetric: "score",
        runs: [
          {
            condition: "skill-off",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-1",
            score: 0.4,
          },
          {
            condition: "skill-off",
            epoch: 2,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-1",
            score: 0.5,
          },
          {
            condition: "skill-on",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-1",
            score: 0.8,
          },
          {
            condition: "skill-on",
            epoch: 2,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-1",
            score: 0.9,
          },
          {
            condition: "skill-off",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-2",
            score: 0.3,
          },
          {
            condition: "skill-off",
            epoch: 2,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-2",
            score: 0.4,
          },
          {
            condition: "skill-on",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-2",
            score: 0.7,
          },
          {
            condition: "skill-on",
            epoch: 2,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-2",
            score: 0.8,
          },
        ],
        schemaVersion: 1,
        skill: "demo-skill",
        skillVersion: "git:abc123",
        targetPower: 0.8,
      };
      writeFile(root, experimentPath, JSON.stringify(base, null, 2));
      let result = yield* live(auditRepo({ root }));
      let skill = result.skills[0];
      expect(result.ok).toBe(true);
      expect(
        skill?.checks.find((check) => check.id === "eval.experiments")
          ?.status,
      ).toBe("pass");

      const weak = {
        ...base,
        conditions: ["skill-off"],
        id: "weak",
        minDetectableEffect: 0,
        plannedRepeats: 1,
        runs: [
          {
            condition: "skill-off",
            epoch: 1,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-1",
            score: 0.4,
          },
          {
            condition: "skill-off",
            epoch: 2,
            harness: "claude-code",
            model: "test-model",
            scenarioId: "scenario-2",
            score: 0.5,
          },
        ],
        skillVersion: undefined,
      };
      const weakWithoutSkillVersion = {
        alpha: weak.alpha,
        conditions: weak.conditions,
        description: weak.description,
        harnesses: weak.harnesses,
        id: weak.id,
        minDetectableEffect: weak.minDetectableEffect,
        models: weak.models,
        plannedRepeats: weak.plannedRepeats,
        primaryMetric: weak.primaryMetric,
        runs: weak.runs,
        schemaVersion: weak.schemaVersion,
        skill: weak.skill,
        targetPower: weak.targetPower,
      };
      writeFile(
        root,
        experimentPath,
        JSON.stringify(weakWithoutSkillVersion, null, 2),
      );
      result = yield* live(auditRepo({ root }));
      skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "eval.experiment-design")
          ?.status,
      ).toBe("fail");
      const designMessages = skill?.findings
        .filter((item) => item.rule === "eval.experiment-design")
        .map((item) => item.message)
        .join("\n");
      expect(designMessages).toContain("at least two conditions");
      expect(designMessages).toContain("plannedRepeats should be at least 2");
      expect(designMessages).toContain("skillVersion");
      expect(designMessages).toContain("minDetectableEffect must be positive");
      expect(
        skill?.checks.find((check) => check.id === "eval.experiments")
          ?.status,
      ).toBe("fail");
    }),
  );

  it.effect("marks experiment design not_run when an experiment fails to decode", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeFile(root, "evals/demo-skill/experiments/bad.json", "{not json");
      const result = yield* live(auditRepo({ root }));
      const skill = result.skills[0];
      const experiments = skill?.checks.find(
        (check) => check.id === "eval.experiments",
      );
      expect(experiments?.status).toBe("fail");
      const design = skill?.checks.find(
        (check) => check.id === "eval.experiment-design",
      );
      expect(design?.status).toBe("not_run");
      expect(design?.evidence).toContain("bad.json");
      expect(design?.evidence).toContain("could not be decoded");
    }),
  );

  it.effect("marks experiment design not_run when experiments is a file", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeFile(root, "evals/demo-skill/experiments", "not a directory");
      const result = yield* live(auditRepo({ root }));
      const skill = result.skills[0];
      const experiments = skill?.checks.find(
        (check) => check.id === "eval.experiments",
      );
      expect(experiments?.status).toBe("fail");
      const design = skill?.checks.find(
        (check) => check.id === "eval.experiment-design",
      );
      expect(design?.status).toBe("not_run");
      expect(design?.evidence).toContain("not a directory");
    }),
  );

  it.effect("rejects unknown experiment scenarios and run declarations", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeFile(
        root,
        "evals/demo-skill/experiments/bad.json",
        JSON.stringify(
          {
            alpha: 0.05,
            conditions: ["skill-on"],
            description: "Bad experiment.",
            harnesses: ["claude-code"],
            id: "bad",
            minDetectableEffect: 0.2,
            models: ["test-model"],
            plannedRepeats: 2,
            primaryMetric: "score",
            runs: [
              {
                condition: "skill-off",
                epoch: 1,
                harness: "other-harness",
                model: "other-model",
                scenarioId: "unknown-scenario",
                score: 1,
              },
            ],
            schemaVersion: 1,
            skill: "demo-skill",
            targetPower: 0.8,
          },
          null,
          2,
        ),
      );
      const result = yield* live(auditRepo({ root }));
      const messages = result.skills[0]?.findings
        .filter((item) => item.rule === "eval.experiments")
        .map((item) => item.message)
        .join("\n");
      expect(messages).toContain("unknown scenario");
      expect(messages).toContain("not declared in conditions");
      expect(messages).toContain("not declared in models");
      expect(messages).toContain("not declared in harnesses");
    }),
  );

  it.effect("checks script references, sources, bundles, and leaky TS", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill", {
        body: "# Demo\n\nRun `node scripts/helper.mjs` from the skill directory.\n",
      });
      writeScenarios(root, "demo-skill");
      let result = yield* live(auditRepo({ root }));
      let skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "layout.scripts")?.status,
      ).toBe("fail");
      expect(
        skill?.findings.some((item) =>
          item.message.includes("does not exist"),
        ),
      ).toBe(true);

      writeFile(
        root,
        "src/skill-scripts/meta/demo-skill/helper.ts",
        "export const helper = 1;\n",
      );
      result = yield* live(auditRepo({ root }));
      skill = result.skills[0];
      expect(
        skill?.findings.some((item) =>
          item.message.includes("missing generated bundle"),
        ),
      ).toBe(true);

      const banner =
        "// GENERATED from src/skill-scripts/meta/demo-skill/helper.ts. Do not edit by hand.\n";
      writeFile(
        root,
        "skills/meta/demo-skill/scripts/helper.mjs",
        `${banner}export const helper = 1;\n`,
      );
      result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);

      writeFile(
        root,
        "skills/meta/demo-skill/scripts/helper.mjs",
        `${banner}export const helper = 2;\n`,
      );
      result = yield* live(auditRepo({ root }));
      skill = result.skills[0];
      expect(result.ok).toBe(true);
      expect(
        skill?.checks.find((check) => check.id === "layout.scripts")
          ?.status,
      ).toBe("pass");

      writeFile(
        root,
        "skills/meta/demo-skill/scripts/leak.ts",
        "export const leak = 1;\n",
      );
      result = yield* live(auditRepo({ root }));
      skill = result.skills[0];
      expect(
        skill?.findings.some((item) =>
          item.message.includes("TypeScript source belongs"),
        ),
      ).toBe(true);
    }),
  );

  it.effect("checks report contract fields and policy for report skills", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/sdlc/demo-skill", "demo-skill", {
        body: "# Demo\n\nWrite `docs/reports/demo-skill-<subject>.report.json` as a `ReportSchema` version 1 JSON object.\n\nSet confidence as a 0.93 probability.\n",
      });
      writeScenarios(root, "demo-skill");
      let result = yield* live(auditRepo({ root }));
      let skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "measurement.report-fields")
          ?.status,
      ).toBe("fail");
      expect(
        skill?.checks.find((check) => check.id === "measurement.report-policy")
          ?.status,
      ).toBe("fail");
      const missingFields = skill?.findings.find(
        (item) => item.rule === "measurement.report-fields",
      );
      expect(missingFields?.message).toContain("skill");
      expect(missingFields?.message).toContain("subject");

      const completeBody = [
        "# Demo",
        "",
        "Write `docs/reports/demo-skill-<subject>.report.json` as a `ReportSchema` version 1 JSON object.",
        "",
        "Use fields `schemaVersion`, `skill`, `skillVersion`, `subject`, `outcome`, `recommendation`, `checks` with `evidence`, `findings`, `assumptions`, `openQuestions`, `uncertainty`, `humanReview`, and `metrics`.",
        "",
        "Leave calibration `uncalibrated` and allow `probability` only when `calibrated` records exist. Set `humanReview.required` when checks fail or findings are high severity.",
        "",
      ].join("\n");
      writeSkill(root, "skills/sdlc/demo-skill", "demo-skill", {
        body: completeBody,
      });
      result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);
      skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "measurement.report-fields")
          ?.status,
      ).toBe("pass");
    }),
  );

  it.effect("ignores incidental ReportSchema mentions without report emission", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill", {
        body:
          "# Demo\n\n## Follow-up candidates\n\n- Title: Check notes | Source: session:2026-12-19\n\n`ReportSchema` version 1 is unchanged.\n",
      });
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);
      const skill = result.skills[0];
      const reportFields = skill?.checks.find(
        (check) => check.id === "measurement.report-fields",
      );
      expect(reportFields?.status).toBe("pass");
      expect(reportFields?.evidence).toContain("does not emit");
    }),
  );

  it.effect("flags handoff skills that omit a structured report", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/sdlc/demo-skill", "demo-skill", {
        body: "# Demo\n\n## Handoff\n\nHand off to `write-skill`.\n",
      });
      writeScenarios(root, "demo-skill");
      const result = yield* live(auditRepo({ root }));
      const skill = result.skills[0];
      expect(
        skill?.checks.find((check) => check.id === "measurement.report-fields")
          ?.status,
      ).toBe("fail");
      expect(
        skill?.checks.find((check) => check.id === "measurement.report-policy")
          ?.status,
      ).toBe("not_run");
    }),
  );

  it.effect("reports duplicate IDs, invalid paths, and orphan sources", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "drafts/demo-skill", "demo-skill");
      writeSkill(root, "skills/misc/bad-bucket", "bad-bucket");
      writeScenarios(root, "bad-bucket");
      writeFile(
        root,
        "src/skill-scripts/meta/ghost-skill/run.ts",
        "export const run = 1;\n",
      );
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(false);
      const rules = new Set(
        result.repositoryFindings.map((item) => item.rule),
      );
      expect(rules.has("layout.unique-id")).toBe(true);
      expect(rules.has("layout.scripts")).toBe(true);
      const bucketSkill = result.skills.find(
        (skill) => skill.id === "bad-bucket",
      );
      expect(
        bucketSkill?.findings.some((item) =>
          item.message.includes('unknown bucket "misc"'),
        ),
      ).toBe(true);
    }),
  );

  it.effect("ignores draft and deprecated tree defects", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "drafts/bad-draft/nested", "bad-draft");
      writeSkill(root, "deprecated/gone/nested", "gone");
      writeFile(
        root,
        "src/skill-scripts/drafts/no-bundle/helper.ts",
        "export const helper = 1;\n",
      );
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);
      expect(result.repositoryFindings).toEqual([]);
    }),
  );

  it.effect("audits every shipped skill when no skill filter is given", () =>
    Effect.gen(function* () {
      const root = join(
        process.cwd(),
        "evals",
        "audit-skills",
        "fixtures",
        "library-scope",
      );
      const result = yield* live(auditRepo({ root }));
      expect(result.ok).toBe(true);
      expect(result.skills.map((skill) => skill.id)).toEqual([
        "alpha-check",
        "beta-check",
      ]);
      expect(result.summary.skills).toBe(2);
      expect(result.summary.checks).toBe(auditCheckIds.length * 2);
    }),
  );

  it.effect("reports only medium findings for the partial fixture", () =>
    Effect.gen(function* () {
      const root = join(
        process.cwd(),
        "evals",
        "audit-skills",
        "fixtures",
        "partial-findings",
      );
      const result = yield* live(
        auditRepo({ root, skillId: "soft-finding" }),
      );
      expect(result.ok).toBe(false);
      expect(result.summary.bySeverity).toEqual({
        critical: 0,
        high: 0,
        low: 0,
        medium: 1,
      });
      expect(result.summary.failedChecks).toBe(1);
      expect(result.summary.notRunChecks).toBe(0);
      expect(result.skills[0]?.findings[0]?.rule).toBe("layout.structure");
    }),
  );
});
