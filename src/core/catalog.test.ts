import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  catalogEndMarker,
  catalogStartMarker,
  parseCatalogArgs,
  runCatalog,
} from "./catalog";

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

function readmeFixture(body = "old generated content"): string {
  return `# Demo\n\nBefore catalog.\n\n${catalogStartMarker}\n${body}\n${catalogEndMarker}\n\nAfter catalog.\n`;
}

function sampleRepo(): string {
  const root = tempRepo();
  writeFile(root, "README.md", readmeFixture());
  writeSkill(root, "sdlc", "zeta", "Zeta skill.");
  writeSkill(root, "bootstrap", "setup-repo", "Set up a repo.", {
    disableModelInvocation: true,
  });
  writeSkill(
    root,
    "meta",
    "write-skill",
    "Write a skill with pipes | and a newline\nsecond line.",
  );
  writeFile(
    root,
    "drafts/ignored/SKILL.md",
    "---\nname: ignored\ndescription: Draft skill.\n---\n\n# Draft\n",
  );
  writeFile(
    root,
    "deprecated/old-skill/SKILL.md",
    "---\nname: old-skill\ndescription: Old skill.\n---\n\n# Old\n",
  );
  return root;
}

function tempRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-catalog-"));
  tempRoots.push(root);
  return root;
}

function writeFile(root: string, relativePath: string, contents: string): void {
  const full = join(root, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, contents, "utf8");
}

function writeSkill(
  root: string,
  bucket: string,
  id: string,
  description: string,
  options: { disableModelInvocation?: boolean } = {},
): void {
  const disableLine =
    options.disableModelInvocation === true
      ? "disable-model-invocation: true\n"
      : "";
  const descriptionValue = description.includes("\n")
    ? `|-\n  ${description.replace(/\n/g, "\n  ")}`
    : description;
  writeFile(
    root,
    `skills/${bucket}/${id}/SKILL.md`,
    `---\nname: ${id}\ndescription: ${descriptionValue}\n${disableLine}---\n\n# ${id}\n`,
  );
}

describe("parseCatalogArgs", () => {
  it.effect("accepts --write or --check and rejects invalid arguments", () =>
    Effect.gen(function* () {
      expect(yield* parseCatalogArgs(["--write"])).toBe("write");
      expect(yield* parseCatalogArgs(["--check"])).toBe("check");

      const missing = yield* Effect.flip(parseCatalogArgs([]));
      expect(missing.message).toContain("--write");
      const both = yield* Effect.flip(
        parseCatalogArgs(["--write", "--check"]),
      );
      expect(both.message).toContain("--write");
      const unknown = yield* Effect.flip(parseCatalogArgs(["--bogus"]));
      expect(unknown.message).toContain('Unknown catalog option "--bogus"');
    }),
  );
});

describe("runCatalog", () => {
  it.effect("writes deterministic sorted README and site catalog data", () =>
    Effect.gen(function* () {
      const root = sampleRepo();
      const first = yield* live(runCatalog(root, "write"));
      expect(first).toEqual({
        drift: [],
        mode: "write",
        skillsCount: 3,
      });

      const readme = readFileSync(join(root, "README.md"), "utf8");
      expect(readme).toContain("# Demo\n\nBefore catalog.\n\n");
      expect(readme).toContain("\n\nAfter catalog.\n");
      expect(readme).not.toContain("old generated content");
      expect(readme).toContain(catalogStartMarker);
      expect(readme).toContain(catalogEndMarker);
      expect(readme).toContain("| ID | Bucket | Invocation | Description |");

      const setupRow =
        "| [`setup-repo`](skills/bootstrap/setup-repo/SKILL.md) | `bootstrap` | user-invoked | Set up a repo. |";
      const writeRow =
        "| [`write-skill`](skills/meta/write-skill/SKILL.md) | `meta` | model-invoked | Write a skill with pipes \\| and a newline second line. |";
      const zetaRow =
        "| [`zeta`](skills/sdlc/zeta/SKILL.md) | `sdlc` | model-invoked | Zeta skill. |";
      expect(readme).toContain(setupRow);
      expect(readme).toContain(writeRow);
      expect(readme).toContain(zetaRow);
      expect(readme.indexOf(setupRow)).toBeLessThan(readme.indexOf(writeRow));
      expect(readme.indexOf(writeRow)).toBeLessThan(readme.indexOf(zetaRow));
      expect(readme).not.toContain("ignored");
      expect(readme).not.toContain("old-skill");

      const siteData = readFileSync(
        join(root, "site/src/generated/skills.json"),
        "utf8",
      );
      expect(siteData.endsWith("\n")).toBe(true);
      expect(siteData).toContain(
        JSON.stringify(
          {
            deprecatedCount: 1,
            skills: [
              {
                bucket: "bootstrap",
                description: "Set up a repo.",
                id: "setup-repo",
                invocation: "user-invoked",
                path: "skills/bootstrap/setup-repo/SKILL.md",
              },
              {
                bucket: "meta",
                description: "Write a skill with pipes | and a newline\nsecond line.",
                id: "write-skill",
                invocation: "model-invoked",
                path: "skills/meta/write-skill/SKILL.md",
              },
              {
                bucket: "sdlc",
                description: "Zeta skill.",
                id: "zeta",
                invocation: "model-invoked",
                path: "skills/sdlc/zeta/SKILL.md",
              },
            ],
          },
          null,
          2,
        ),
      );

      const second = yield* live(runCatalog(root, "write"));
      expect(second).toEqual(first);
      expect(readFileSync(join(root, "README.md"), "utf8")).toBe(readme);
      expect(
        readFileSync(join(root, "site/src/generated/skills.json"), "utf8"),
      ).toBe(siteData);
    }),
  );

  it.effect("checks clean generated output without writing", () =>
    Effect.gen(function* () {
      const root = sampleRepo();
      yield* live(runCatalog(root, "write"));
      const readmeBefore = readFileSync(join(root, "README.md"), "utf8");
      const siteBefore = readFileSync(
        join(root, "site/src/generated/skills.json"),
        "utf8",
      );

      const result = yield* live(runCatalog(root, "check"));
      expect(result).toEqual({
        drift: [],
        mode: "check",
        skillsCount: 3,
      });
      expect(readFileSync(join(root, "README.md"), "utf8")).toBe(readmeBefore);
      expect(
        readFileSync(join(root, "site/src/generated/skills.json"), "utf8"),
      ).toBe(siteBefore);
    }),
  );

  it.effect("counts deprecated skills including two, zero, empty, and drift cases", () =>
    Effect.gen(function* () {
      const two = sampleRepo();
      writeFile(
        two,
        "deprecated/older-skill/SKILL.md",
        "---\nname: older-skill\ndescription: Older skill.\n---\n\n# Older\n",
      );
      yield* live(runCatalog(two, "write"));
      const twoData = readFileSync(
        join(two, "site/src/generated/skills.json"),
        "utf8",
      );
      expect(twoData).toContain('"deprecatedCount": 2');

      const empty = sampleRepo();
      rmSync(join(empty, "deprecated"), { force: true, recursive: true });
      mkdirSync(join(empty, "deprecated"));
      yield* live(runCatalog(empty, "write"));
      const emptyData = readFileSync(
        join(empty, "site/src/generated/skills.json"),
        "utf8",
      );
      expect(emptyData).toContain('"deprecatedCount": 0');

      const missing = sampleRepo();
      rmSync(join(missing, "deprecated"), { force: true, recursive: true });
      yield* live(runCatalog(missing, "write"));
      const missingData = readFileSync(
        join(missing, "site/src/generated/skills.json"),
        "utf8",
      );
      expect(missingData).toContain('"deprecatedCount": 0');

      const drift = sampleRepo();
      yield* live(runCatalog(drift, "write"));
      writeFile(
        drift,
        "deprecated/new-skill/SKILL.md",
        "---\nname: new-skill\ndescription: New deprecated skill.\n---\n\n# New\n",
      );
      const checked = yield* live(runCatalog(drift, "check"));
      expect(checked.drift).toEqual([
        "site/src/generated/skills.json is out of date; run pnpm dev catalog --write.",
      ]);
    }),
  );

  it.effect("reports README and site data drift and writes nothing in check mode", () =>
    Effect.gen(function* () {
      const root = sampleRepo();
      yield* live(runCatalog(root, "write"));
      writeFile(
        root,
        "README.md",
        readFileSync(join(root, "README.md"), "utf8").replace(
          "Zeta skill.",
          "Hand edited.",
        ),
      );
      writeFile(root, "site/src/generated/skills.json", "{}\n");
      const readmeBefore = readFileSync(join(root, "README.md"), "utf8");
      const siteBefore = readFileSync(
        join(root, "site/src/generated/skills.json"),
        "utf8",
      );

      const result = yield* live(runCatalog(root, "check"));
      expect(result.skillsCount).toBe(3);
      expect(result.drift).toEqual([
        "README.md catalog block is out of date; run pnpm dev catalog --write.",
        "site/src/generated/skills.json is out of date; run pnpm dev catalog --write.",
      ]);
      expect(readFileSync(join(root, "README.md"), "utf8")).toBe(readmeBefore);
      expect(
        readFileSync(join(root, "site/src/generated/skills.json"), "utf8"),
      ).toBe(siteBefore);

      writeSkill(root, "sdlc", "zeta", "Changed skill description.");
      const skillDrift = yield* live(runCatalog(root, "check"));
      expect(skillDrift.drift).toHaveLength(2);
      expect(readFileSync(join(root, "README.md"), "utf8")).toBe(readmeBefore);
      expect(
        readFileSync(join(root, "site/src/generated/skills.json"), "utf8"),
      ).toBe(siteBefore);
    }),
  );

  it.effect("reports missing site data in check mode without creating it", () =>
    Effect.gen(function* () {
      const root = sampleRepo();
      yield* live(runCatalog(root, "write"));
      rmSync(join(root, "site/src/generated/skills.json"));

      const result = yield* live(runCatalog(root, "check"));
      expect(result.drift).toEqual([
        "site/src/generated/skills.json is missing; run pnpm dev catalog --write.",
      ]);
      expect(existsSync(join(root, "site/src/generated/skills.json"))).toBe(
        false,
      );
    }),
  );

  it.effect("rejects invalid README markers without writing in both modes", () =>
    Effect.gen(function* () {
      const cases: { name: string; readme: string }[] = [
        {
          name: "missing markers",
          readme: "# Demo\n\nNo markers here.\n",
        },
        {
          name: "missing end marker",
          readme: `# Demo\n\n${catalogStartMarker}\nold\n`,
        },
        {
          name: "duplicate start marker",
          readme: `${catalogStartMarker}\n${catalogStartMarker}\nold\n${catalogEndMarker}\n`,
        },
        {
          name: "duplicate end marker",
          readme: `${catalogStartMarker}\nold\n${catalogEndMarker}\n${catalogEndMarker}\n`,
        },
        {
          name: "reversed markers",
          readme: `# Demo\n\n${catalogEndMarker}\nold\n${catalogStartMarker}\n`,
        },
      ];

      for (const testCase of cases) {
        for (const mode of ["write", "check"] as const) {
          const root = sampleRepo();
          writeFile(root, "README.md", testCase.readme);
          const sitePath = join(root, "site/src/generated/skills.json");
          const sentinel = "sentinel\n";
          if (mode === "check") {
            writeFile(root, "site/src/generated/skills.json", sentinel);
          }

          const error = yield* Effect.flip(live(runCatalog(root, mode)));
          expect(error.message).toContain("README.md");
          expect(error.message).toContain(catalogStartMarker);
          expect(error.message).toContain(catalogEndMarker);
          expect(readFileSync(join(root, "README.md"), "utf8")).toBe(
            testCase.readme,
          );
          if (mode === "write") {
            expect(existsSync(sitePath)).toBe(false);
          } else {
            expect(readFileSync(sitePath, "utf8")).toBe(sentinel);
          }
        }
      }
    }),
  );
});
