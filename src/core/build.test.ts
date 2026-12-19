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
import { dirname, join } from "node:path";

import { buildSkillScripts } from "./build";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function tempDir(): string {
  const dir = mkdtempSync(join(process.cwd(), ".tmp-build-"));
  tempRoots.push(dir);
  return dir;
}

function writeFile(root: string, relativePath: string, contents: string): void {
  const full = join(root, relativePath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, contents, "utf8");
}

describe("buildSkillScripts", () => {
  it.effect("bundles Effect into a self-contained .mjs next to the skill", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeFile(root, "package.json", JSON.stringify({ type: "module" }));
      writeFile(
        root,
        "skills/meta/demo-skill/SKILL.md",
        "---\nname: demo-skill\ndescription: Demo.\n---\n\nRun `node scripts/hello.mjs`.\n",
      );
      writeFile(
        root,
        "src/skill-scripts/meta/demo-skill/hello.ts",
        'import { Effect } from "effect";\nexport const message = Effect.runSync(Effect.succeed("hello"));\nconsole.log(message);\n',
      );

      const result = yield* buildSkillScripts(root).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(result.issues).toEqual([]);
      expect(result.built).toEqual(["skills/meta/demo-skill/scripts/hello.mjs"]);
      const bundlePath = join(root, "skills/meta/demo-skill/scripts/hello.mjs");
      expect(existsSync(bundlePath)).toBe(true);
      const bundle = readFileSync(bundlePath, "utf8");
      expect(bundle).toContain(
        "GENERATED from src/skill-scripts/meta/demo-skill/hello.ts",
      );
      expect(bundle).not.toMatch(/^import\s+[^\n]*from\s+["']effect["']/m);
    }),
  );
});
