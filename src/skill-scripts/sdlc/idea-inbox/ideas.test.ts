import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  isSupportedNodeVersion,
  mainProgram,
  normalizeTitle,
  parseIdeas,
  renderIdeas,
  runIdeas,
  validateBody,
} from "./ideas";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root !== undefined) rmSync(root, { force: true, recursive: true });
  }
});

function readIdeas(root: string): string {
  return readFileSync(join(root, "IDEAS.md"), "utf8");
}

function run(root: string, args: readonly string[]) {
  return runIdeas([...args, "--root", root]).pipe(
    Effect.provide(NodeServices.layer),
  );
}

function tempDir(): string {
  const root = mkdtempSync(join(tmpdir(), "ideas-test-"));
  tempRoots.push(root);
  return root;
}

function writeIdeas(root: string, content: string): void {
  writeFileSync(join(root, "IDEAS.md"), content, "utf8");
}

const CheckJsonSchema = Schema.Struct({
  diagnostics: Schema.Array(
    Schema.Struct({
      code: Schema.String,
      file: Schema.String,
      line: Schema.Number,
      message: Schema.String,
    }),
  ),
  ok: Schema.Boolean,
});

function decodeCheckJson(text: string) {
  return Schema.decodeUnknownEffect(Schema.fromJsonString(CheckJsonSchema))(text);
}

describe("idea inbox CLI slice 1", () => {
  it.effect("init, add, and check preserve body boundary and optional fields", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeFileSync(join(root, "notes.md"), "notes\n", "utf8");
      writeFileSync(join(root, "link.md"), "linked\n", "utf8");
      const init = yield* run(root, ["init"]);
      expect(init.exitCode).toBe(0);
      expect(init.stdout).toContain("Initialized IDEAS.md");
      expect(readIdeas(root)).toContain("## Inbox");

      const body = [
        "Body line",
        "#### Subheading",
        "```",
        "### not-a-heading",
        "```",
        "- link: notes.md",
      ].join("\n");
      const added = yield* run(root, [
        "add",
        "--title",
        "Rework About",
        "--source",
        "notes.md",
        "--body",
        body,
      ]);
      expect(added.exitCode).toBe(0);
      expect(added.stdout).toBe("IDEA-001");
      const saved = readIdeas(root);
      expect(saved).toContain("- title: Rework About");
      expect(saved).toContain("- source: notes.md");
      expect(saved).toContain("#### Subheading");
      expect(saved).toContain("- link: notes.md");
      expect(saved).toMatch(/- date: \d{4}-\d{2}-\d{2}/);

      const second = yield* run(root, [
        "add",
        "--title",
        "Add project case studies",
        "--source",
        "session:2026-12-19",
        "--link",
        "link.md",
        "--promoted-to",
        "cdierkens/skills#14",
      ]);
      expect(second.exitCode).toBe(0);
      expect(second.stdout).toBe("IDEA-002");
      expect(readIdeas(root)).toContain("- link: link.md");
      expect(readIdeas(root)).toContain("- promoted_to: cdierkens/skills#14");

      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(0);
      expect(checked.stdout).toContain("IDEAS.md: ok");

      const json = yield* run(root, ["check", "--format", "json"]);
      expect(json.exitCode).toBe(0);
      const decoded = yield* decodeCheckJson(json.stdout);
      expect(decoded.ok).toBe(true);
      expect(decoded.diagnostics).toEqual([]);
    }),
  );

  it.effect("init refuses overwrite without force and force replaces template", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const first = yield* run(root, ["init"]);
      expect(first.exitCode).toBe(0);
      writeFileSync(join(root, "IDEAS.md"), "do not lose me\n", "utf8");
      const second = yield* run(root, ["init"]);
      expect(second.exitCode).toBe(1);
      expect(readIdeas(root)).toBe("do not lose me\n");
      const forced = yield* run(root, ["init", "--force"]);
      expect(forced.exitCode).toBe(0);
      expect(forced.stdout).toContain("Replaced IDEAS.md");
      expect(readIdeas(root)).toContain("# Ideas");
      expect(readIdeas(root)).not.toContain("do not lose me");
    }),
  );

  it.effect("add refuses missing file, bad inputs, invalid body, and invalid references without writing", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const missing = yield* run(root, [
        "add",
        "--title",
        "Idea",
        "--source",
        "session:1",
      ]);
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr).toContain("run ideas init");
      expect(existsSync(join(root, "IDEAS.md"))).toBe(false);

      yield* run(root, ["init"]);
      const before = readIdeas(root);
      const cases: readonly (readonly string[])[] = [
        ["add", "--source", "session:1"],
        ["add", "--title", "   ", "--source", "session:1"],
        ["add", "--title", "Idea\nInjected", "--source", "session:1"],
        ["add", "--title", "Idea\rBad", "--source", "session:1"],
        ["add", "--title", "Idea", "--source", ""],
        ["add", "--title", "Idea", "--source", "session:1\rbad"],
        ["add", "--title", "Idea", "--source", "session:1", "--body", "### bad heading"],
        ["add", "--title", "Idea", "--source", "session:1", "--body", "```\nunclosed"],
        ["add", "--title", "Idea", "--source", "session:1", "--link", "missing.md"],
        ["add", "--title", "Idea", "--source", "session:1", "--promoted-to", "https://example.com"],
        ["add", "--title", "Idea", "--source", "session:1", "--promoted-to", "https://example.com/issue"],
      ];
      for (const args of cases) {
        const result = yield* run(root, args);
        expect(result.exitCode).toBe(1);
        expect(readIdeas(root)).toBe(before);
      }

      writeFileSync(join(root, "notes.md"), "notes\n", "utf8");
      const absolutePath = join(root, "notes.md");
      const malformed = yield* run(root, [
        "add",
        "--title",
        "Refs",
        "--source",
        "session:1",
        "--link",
        absolutePath,
      ]);
      expect(malformed.exitCode).toBe(1);
      expect(readIdeas(root)).toBe(before);
      const badPromotion = yield* run(root, [
        "add",
        "--title",
        "Refs",
        "--source",
        "session:1",
        "--promoted-to",
        "../notes#1",
      ]);
      expect(badPromotion.exitCode).toBe(1);
      expect(readIdeas(root)).toBe(before);
      const absolutePromotion = yield* run(root, [
        "add",
        "--title",
        "Refs",
        "--source",
        "session:1",
        "--promoted-to",
        absolutePath,
      ]);
      expect(absolutePromotion.exitCode).toBe(1);
      expect(readIdeas(root)).toBe(before);

      const malformedFile = "# Ideas\n\n## Inbox\n\n- [ ] legacy\n";
      writeIdeas(root, malformedFile);
      const refused = yield* run(root, [
        "add",
        "--title",
        "Blocked by malformed file",
        "--source",
        "session:1",
      ]);
      expect(refused.exitCode).toBe(1);
      expect(readFileSync(join(root, "IDEAS.md"), "utf8")).toBe(malformedFile);
    }),
  );

  it.effect("accepts #number promoted references and rejects non-conforming references in check", () =>
    Effect.gen(function* () {
      const root = tempDir();
      yield* run(root, ["init"]);
      const added = yield* run(root, [
        "add",
        "--title",
        "Issue ref",
        "--source",
        "session:1",
        "--promoted-to",
        "#45",
      ]);
      expect(added.exitCode).toBe(0);
      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(0);
      expect(readIdeas(root)).toContain("- promoted_to: #45");

      const raw = readIdeas(root);
      writeFileSync(join(root, "notes.md"), "notes\n", "utf8");
      writeIdeas(
        root,
        raw.replace(
          "- title: Issue ref",
          `- title: Issue ref\n- link: ${join(root, "notes.md")}`,
        ),
      );
      const badLink = yield* run(root, ["check"]);
      expect(badLink.exitCode).toBe(1);
      expect(badLink.stderr).toContain("invalid-link");

      writeIdeas(
        root,
        raw.replace(
          "- promoted_to: #45",
          `- promoted_to: ${join(root, "notes.md")}`,
        ),
      );
      const badAbsolutePromotion = yield* run(root, ["check"]);
      expect(badAbsolutePromotion.exitCode).toBe(1);
      expect(badAbsolutePromotion.stderr).toContain("invalid-promoted-to");
    }),
  );

  it.effect("add rejects duplicate non-Done titles and allows a Done duplicate", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeIdeas(root, "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: Same title\n\n## Next\n\n## Parked\n\n## Done\n");
      const duplicate = yield* run(root, [
        "add",
        "--title",
        " same   title ",
        "--source",
        "session:2",
      ]);
      expect(duplicate.exitCode).toBe(1);
      expect(duplicate.stderr).toContain("Duplicate title matches IDEA-001");
      expect(readIdeas(root).match(/### IDEA-/g)?.length).toBe(1);

      writeIdeas(root, "# Ideas\n\n## Inbox\n\n## Next\n\n## Parked\n\n## Done\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: Repeated title\n");
      const allowed = yield* run(root, [
        "add",
        "--title",
        "Repeated title",
        "--source",
        "session:2",
      ]);
      expect(allowed.exitCode).toBe(0);
      expect(allowed.stdout).toBe("IDEA-002");

      writeIdeas(root, "# Ideas\n\n## Inbox\n\n## Next\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: In Next\n\n## Parked\n\n### IDEA-002\n- date: 2026-12-19\n- source: session:1\n- title: In Parked\n\n## Done\n");
      const nextDuplicate = yield* run(root, [
        "add",
        "--title",
        "in next",
        "--source",
        "session:2",
      ]);
      expect(nextDuplicate.exitCode).toBe(1);
      expect(nextDuplicate.stderr).toContain("Duplicate title matches IDEA-001");
      const parkedDuplicate = yield* run(root, [
        "add",
        "--title",
        "In Parked",
        "--source",
        "session:2",
      ]);
      expect(parkedDuplicate.exitCode).toBe(1);
      expect(parkedDuplicate.stderr).toContain("Duplicate title matches IDEA-002");
    }),
  );

  it.effect("check reports malformed sections, fields, dates, IDs, duplicates, and body boundaries", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const bad = [
        "# Ideas",
        "stray content",
        "## Inbox",
        "### IDEA-001",
        "- date: 2026-13-40",
        "- source: ",
        "- title: ",
        "body without separator?",
        "### IDEA-1",
        "## Next",
        "### IDEA-002",
        "- date: 2026-12-19",
        "- source: s",
        "- title: Dup",
        "- link: ",
        "## Inbox",
        "### IDEA-002",
        "- date: 2026-12-19",
        "- source: s",
        "- title: dup",
        "## Unknown",
        "## Parked",
        "### IDEA-003",
        "- date: 2026-12-19",
        "- source: s",
        "- title: Bad fence",
        "",
        "```",
        "### not a heading",
      ].join("\n");
      writeIdeas(root, bad);
      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(1);
      for (const code of [
        "unknown-section",
        "unexpected-content",
        "missing-section",
        "invalid-entry-heading",
        "invalid-date",
        "missing-field",
        "empty-field",
        "body-before-separator",
        "duplicate-id",
        "duplicate-title",
        "unclosed-fence",
      ]) {
        expect(checked.stderr).toContain(code);
      }
      expect(checked.stderr).toContain("IDEAS.md:");
    }),
  );

  it.effect("check treats legacy fixture as legacy-entry, preserves bytes, and reports JSON diagnostics", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const fixture = readFileSync(
        join(process.cwd(), "evals/idea-inbox/fixtures/legacy-ideas.md"),
        "utf8",
      );
      writeIdeas(root, fixture);
      const before = readFileSync(join(root, "IDEAS.md"));
      const text = yield* run(root, ["check"]);
      expect(text.exitCode).toBe(1);
      expect(text.stderr).toContain("legacy-entry");
      expect(text.stderr).toContain("IDEAS.md:3");
      const after = readFileSync(join(root, "IDEAS.md"));
      expect(after.equals(before)).toBe(true);

      const json = yield* run(root, ["check", "--format", "json"]);
      expect(json.exitCode).toBe(1);
      const decoded = yield* decodeCheckJson(json.stdout);
      expect(decoded.ok).toBe(false);
      expect(decoded.diagnostics.some((item) => item.code === "legacy-entry")).toBe(true);
      expect(readFileSync(join(root, "IDEAS.md")).equals(before)).toBe(true);
    }),
  );

  it.effect("root validation, command help, and version guard are clear", () =>
    Effect.gen(function* () {
      const missingRoot = join(tempDir(), "missing");
      const badRoot = yield* runIdeas(["--root", missingRoot, "init"]).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(badRoot.exitCode).toBe(1);
      expect(badRoot.stderr).toContain("Root path does not exist");
      const emptyRoot = yield* runIdeas(["--root", "", "init"]).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(emptyRoot.exitCode).toBe(1);
      expect(emptyRoot.stderr).toContain("non-empty path");
      const emptyRootEquals = yield* runIdeas(["--root=", "init"]).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(emptyRootEquals.exitCode).toBe(1);
      expect(emptyRootEquals.stderr).toContain("non-empty path");
      const help = yield* runIdeas(["--help"]).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(help.exitCode).toBe(0);
      expect(help.stdout).toContain("Usage: node scripts/ideas.mjs");
      expect(isSupportedNodeVersion("20.19.0")).toBe(false);
      expect(isSupportedNodeVersion("21.9.9")).toBe(false);
      expect(isSupportedNodeVersion("22.0.0")).toBe(true);
      expect(isSupportedNodeVersion("v24.1.0")).toBe(true);
      const unsupported = yield* mainProgram(["--help"], "20.19.0").pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(unsupported).toBe(1);
    }),
  );

  it.effect("parse/render round-trip preserves metadata-like body lines and normalizes titles", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeIdeas(
        root,
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\nBody\n#### Four\n- link: notes.md\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      const parsed = parseIdeas(readIdeas(root));
      expect(parsed.diagnostics).toEqual([]);
      expect(parsed.entries[0]?.body).toContain("- link: notes.md");
      expect(parsed.entries[0]?.body).toContain("#### Four");
      const rendered = renderIdeas(parsed.entries);
      expect(rendered).toContain("- link: notes.md");
      expect(rendered).toContain("#### Four");
      expect(normalizeTitle("  A   B  ")).toBe("a b");
      expect(validateBody("body\n### heading").error).toContain("level 1 to 3");
      expect(validateBody("```\n### inside\n```").error).toBeUndefined();
      expect(validateBody("```\ncode\n``` trailing").error).toContain("unclosed");
      expect(validateBody("~~~\n### inside\n~~~").error).toBeUndefined();
      expect(validateBody("~~~\ncode\n").error).toContain("unclosed");
      expect(validateBody("   ### indented").error).toContain("level 1 to 3");
      expect(validateBody("###").error).toContain("level 1 to 3");
      expect(validateBody("    ```\n### heading").error).toContain("level 1 to 3");
      expect(validateBody("    ~~~\n    code").error).toBeUndefined();
      expect(validateBody("###   ").error).toContain("level 1 to 3");
      const tildeParsed = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n~~~\n### not a heading\n~~~\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(tildeParsed.diagnostics).toEqual([]);
      expect(tildeParsed.entries[0]?.body).toContain("### not a heading");
      const indented = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n   ### indented heading\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(indented.diagnostics.some((item) => item.code === "invalid-entry-heading")).toBe(true);
      const two = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\nBody\n### IDEA-002\n- date: 2026-12-19\n- source: session:1\n- title: Two\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(two.entries.length).toBe(2);
      expect(two.entries[0]?.body).toBe("Body");
      expect(two.entries[1]?.title).toBe("Two");
      const unclosedTilde = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n~~~\ncode\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(
        unclosedTilde.diagnostics.some((item) => item.code === "unclosed-fence"),
      ).toBe(true);
      const indentedFence = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n    ```\n    code\n### IDEA-002\n- date: 2026-12-19\n- source: session:1\n- title: Two\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(indentedFence.entries.length).toBe(2);
      expect(indentedFence.entries[1]?.title).toBe("Two");
      const indentedTilde = parseIdeas(
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n    ~~~\n    code\n### IDEA-002\n- date: 2026-12-19\n- source: session:1\n- title: Two\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      expect(indentedTilde.entries.length).toBe(2);
      expect(indentedTilde.diagnostics.some((item) => item.code === "unclosed-fence")).toBe(false);
    }),
  );

  it.effect("check reports bare heading and unclosed tilde fence diagnostics", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeIdeas(
        root,
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: One\n\n###   \n### IDEA-002\n- date: 2026-12-19\n- source: session:1\n- title: Two\n\n~~~\ncode\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(1);
      expect(checked.stderr).toContain("invalid-entry-heading");
      expect(checked.stderr).toContain("unclosed-fence");
    }),
  );

  it.effect("duplicate entry IDs keep per-entry field lines for reference diagnostics", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeIdeas(
        root,
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: First\n- link: missing-one.md\n\n### IDEA-001\n- date: 2026-12-19\n- source: session:1\n- title: Second\n- link: missing-two.md\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(1);
      expect(checked.stderr).toContain("IDEAS.md:9: invalid-link");
      expect(checked.stderr).toContain("IDEAS.md:15: invalid-link");
      expect(checked.stderr).not.toContain("IDEAS.md:0:");
    }),
  );

  it.effect("bundled CLI works offline without gh on PATH and rejects bad tracker refs", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const bundle = join(
        process.cwd(),
        "skills/sdlc/idea-inbox/scripts/ideas.mjs",
      );
      const env = { ...process.env, PATH: "/nonexistent" };
      const init = spawnSync(
        process.execPath,
        [bundle, "init", "--root", root],
        { encoding: "utf8", env },
      );
      expect(init.status).toBe(0);
      const added = spawnSync(
        process.execPath,
        [
          bundle,
          "add",
          "--title",
          "Offline idea",
          "--source",
          "session:1",
          "--promoted-to",
          "owner/repo#123",
          "--link",
          "https://example.com/reference",
          "--root",
          root,
        ],
        { encoding: "utf8", env },
      );
      expect(added.status).toBe(0);
      expect(added.stdout.trim()).toBe("IDEA-001");
      const checked = spawnSync(
        process.execPath,
        [bundle, "check", "--root", root],
        { encoding: "utf8", env },
      );
      expect(checked.status).toBe(0);
      const before = readFileSync(join(root, "IDEAS.md"), "utf8");
      const bad = spawnSync(
        process.execPath,
        [
          bundle,
          "add",
          "--title",
          "Bad promotion",
          "--source",
          "session:1",
          "--promoted-to",
          "https://example.com/issue",
          "--root",
          root,
        ],
        { encoding: "utf8", env },
      );
      expect(bad.status).toBe(1);
      expect(readFileSync(join(root, "IDEAS.md"), "utf8")).toBe(before);
    }),
  );
});
