import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { auditRepo } from "../skill-scripts/meta/audit-skills/audit-skills";
import { validateRepo } from "./validate";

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

function skillMarkdown(id: string, body = "# Demo\n\nDo the thing.\n"): string {
  return `---\nname: ${id}\ndescription: Demo skill for tests. Use when testing the validator.\n---\n\n${body}`;
}

function tempRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-validate-"));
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

function writeScenarios(root: string, id: string, count = 3): void {
  const scenarios = Array.from({ length: count }, (_, index) => ({
    id: `scenario-${index + 1}`,
    prompt: "Do the thing.",
    rubric: [{ description: "Task completed.", id: "done" }],
    skill: id,
    tags: ["test"],
    title: `Scenario ${index + 1}`,
  }));
  writeFile(
    root,
    join("evals", id, "scenarios.json"),
    JSON.stringify({ scenarios, schemaVersion: 1, skill: id }, null, 2),
  );
}

function writeSkill(root: string, relativeDir: string, id: string, body?: string): void {
  writeFile(root, join(relativeDir, "SKILL.md"), skillMarkdown(id, body));
}

describe("validateRepo", () => {
  it.effect("accepts a valid promoted skill", () =>
    Effect.gen(function* () {
      const result = yield* live(validateRepo(validRepo()));
      expect(result.issues).toEqual([]);
      expect(result.ok).toBe(true);
      expect(result.skills).toBe(1);
    }),
  );

  it.effect("requires three scenarios for a promoted skill", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeScenarios(root, "demo-skill", 2);
      const result = yield* live(validateRepo(root));
      expect(result.ok).toBe(false);
      expect(result.issues.some((issue) => issue.message.includes("at least 3 scenarios"))).toBe(true);
    }),
  );

  it.effect("requires the scenarios file for a promoted skill", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeSkill(root, "skills/meta/demo-skill", "demo-skill");
      const result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("missing eval scenarios"))).toBe(true);
    }),
  );

  it.effect("exempts drafts and deprecated skills from scenarios but checks uniqueness", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "drafts/experiment", "experiment");
      writeSkill(root, "deprecated/old-skill", "old-skill");
      let result = yield* live(validateRepo(root));
      expect(result.issues).toEqual([]);
      expect(result.drafts).toBe(1);
      expect(result.deprecated).toBe(1);

      writeSkill(root, "drafts/demo-skill", "demo-skill");
      result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("duplicate skill ID"))).toBe(true);
    }),
  );

  it.effect("rejects an unknown bucket under skills/", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(root, "skills/misc/oops", "oops");
      writeScenarios(root, "oops");
      const result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes('unknown bucket "misc"'))).toBe(true);
    }),
  );

  it.effect("rejects name mismatch, long lines, and XML in the description", () =>
    Effect.gen(function* () {
      const root = tempRepo();
      writeFile(
        root,
        "skills/meta/demo-skill/SKILL.md",
        `---\nname: other-name\ndescription: Has <b>tags</b>.\n---\n\n${"line\n".repeat(501)}`,
      );
      const result = yield* live(validateRepo(root));
      const messages = result.issues.map((issue) => issue.message).join("\n");
      expect(messages).toContain("must match directory name");
      expect(messages).toContain("must not contain XML tags");
      expect(messages).toContain("at most 500 lines");
    }),
  );

  it.effect("rejects broken and escaping markdown links", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(
        root,
        "skills/meta/demo-skill",
        "demo-skill",
        "See [missing](references/missing.md) and [outside](../../../../etc/passwd).\n",
      );
      const result = yield* live(validateRepo(root));
      const messages = result.issues.map((issue) => issue.message).join("\n");
      expect(messages).toContain("does not resolve");
      expect(messages).toContain("escapes the skill folder");
    }),
  );

  it.effect("checks script references, sources, bundles, and orphans", () =>
    Effect.gen(function* () {
      const root = validRepo();
      writeSkill(
        root,
        "skills/meta/demo-skill",
        "demo-skill",
        "Run `node scripts/hello.mjs` from this skill's directory.\n",
      );
      let result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes('referenced script "scripts/hello.mjs" does not exist'))).toBe(true);

      writeFile(root, "src/skill-scripts/meta/demo-skill/hello.ts", "export const hello = 1;\n");
      result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("missing generated bundle"))).toBe(true);

      writeFile(root, "skills/meta/demo-skill/scripts/hello.mjs", "export const hello = 1;\n");
      result = yield* live(validateRepo(root));
      expect(result.issues).toEqual([]);

      writeFile(root, "skills/meta/demo-skill/scripts/orphan.mjs", "export const x = 1;\n");
      result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("no matching source"))).toBe(true);
    }),
  );

  it.effect("validates scenario fixture paths and existence", () =>
    Effect.gen(function* () {
      const root = validRepo();
      const scenarioPath = join(root, "evals", "demo-skill", "scenarios.json");
      const writeFixtureScenarios = (fixture: string) => {
        const scenarios = [1, 2, 3].map((index) => ({
          ...(index === 1 ? { fixture } : {}),
          id: `scenario-${String(index)}`,
          prompt: "Do the thing.",
          rubric: [{ description: "Task completed.", id: "done" }],
          skill: "demo-skill",
          tags: ["test"],
          title: `Scenario ${String(index)}`,
        }));
        writeFileSync(
          scenarioPath,
          JSON.stringify({ scenarios, schemaVersion: 1, skill: "demo-skill" }, null, 2),
          "utf8",
        );
      };

      writeFixtureScenarios("evals/demo-skill/fixtures/missing.md");
      let result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("does not exist"))).toBe(true);

      writeFile(root, "evals/demo-skill/fixtures/exists.md", "fixture\n");
      writeFixtureScenarios("evals/demo-skill/fixtures/exists.md");
      result = yield* live(validateRepo(root));
      expect(result.issues).toEqual([]);

      writeFile(root, "evals/demo-skill/fixtures/..notes.md", "dotdot-prefixed name\n");
      writeFixtureScenarios("evals/demo-skill/fixtures/..notes.md");
      result = yield* live(validateRepo(root));
      expect(result.issues).toEqual([]);

      const outsideRoot = tempRepo();
      writeFile(outsideRoot, "outside.md", "outside\n");
      symlinkSync(
        join(outsideRoot, "outside.md"),
        join(root, "evals/demo-skill/fixtures/link.md"),
      );
      writeFixtureScenarios("evals/demo-skill/fixtures/link.md");
      result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("without a symlink redirect"))).toBe(true);

      writeFixtureScenarios("../outside.md");
      result = yield* live(validateRepo(root));
      expect(result.issues.some((issue) => issue.message.includes("must stay inside"))).toBe(true);
    }),
  );

  it.effect("keeps shipped skills passing the audit-skills report checks", () =>
    Effect.gen(function* () {
      const result = yield* live(auditRepo({ root: process.cwd() }));
      expect(result.repositoryFindings).toEqual([]);
      expect(result.skills.filter((skill) => skill.findings.length > 0)).toEqual([]);
      expect(
        result.skills.every((skill) =>
          skill.checks.every((check) => check.status === "pass"),
        ),
      ).toBe(true);
      expect(result.ok).toBe(true);
    }),
  );
});
