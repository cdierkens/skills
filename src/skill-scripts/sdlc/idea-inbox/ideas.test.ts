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

const CompactEntrySchema = Schema.Struct({
  date: Schema.String,
  id: Schema.String,
  source: Schema.String,
  status: Schema.String,
  title: Schema.String,
});

const ListJsonSchema = Schema.Struct({
  entries: Schema.Array(CompactEntrySchema),
});

const ShowJsonSchema = Schema.Struct({
  entry: Schema.Struct({
    body: Schema.String,
    date: Schema.String,
    id: Schema.String,
    link: Schema.NullOr(Schema.String),
    promoted_to: Schema.NullOr(Schema.String),
    source: Schema.String,
    status: Schema.String,
    title: Schema.String,
  }),
});

function decodeListJson(text: string) {
  return Schema.decodeUnknownEffect(Schema.fromJsonString(ListJsonSchema))(text);
}

function decodeShowJson(text: string) {
  return Schema.decodeUnknownEffect(Schema.fromJsonString(ShowJsonSchema))(text);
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

  it.effect("manual normalization preserves legacy checklist text without auto-conversion", () =>
    Effect.gen(function* () {
      const legacy = readFileSync(
        join(process.cwd(), "evals/idea-inbox/fixtures/legacy-ideas.md"),
        "utf8",
      );
      const normalized = readFileSync(
        join(process.cwd(), "evals/idea-inbox/fixtures/legacy-ideas-normalized.md"),
        "utf8",
      );
      const root = tempDir();
      writeIdeas(root, legacy);
      const legacyText = legacy
        .split("\n")
        .filter((line) => line.startsWith("- [ ] "))
        .map((line) => line.slice("- [ ] ".length));
      expect(legacyText.length).toBe(2);
      expect((yield* run(root, ["check"])).exitCode).toBe(1);
      expect(readIdeas(root)).toBe(legacy);

      writeIdeas(root, normalized);
      const checked = yield* run(root, ["check"]);
      expect(checked.exitCode).toBe(0);
      const listedFull = yield* run(root, ["list", "--format", "json"]);
      const decoded = yield* decodeListJson(listedFull.stdout);
      const titles = decoded.entries.map((entry) => entry.title);
      for (const text of legacyText) {
        expect(titles).toContain(text);
      }
      expect(decoded.entries.map((entry) => entry.id)).toEqual([
        "IDEA-002",
        "IDEA-003",
        "IDEA-001",
      ]);
      expect(new Set(decoded.entries.map((entry) => entry.id)).size).toBe(3);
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
      const listed = spawnSync(
        process.execPath,
        [bundle, "list", "--format", "json", "--root", root],
        { encoding: "utf8", env },
      );
      expect(listed.status).toBe(0);
      expect(listed.stdout).toContain("\"id\": \"IDEA-001\"");
      const shown = spawnSync(
        process.execPath,
        [bundle, "show", "IDEA-001", "--root", root],
        { encoding: "utf8", env },
      );
      expect(shown.status).toBe(0);
      expect(shown.stdout).toContain("IDEA: IDEA-001");
      expect(shown.stdout).toContain("Status: inbox");
      const searched = spawnSync(
        process.execPath,
        [bundle, "search", "Offline", "--root", root],
        { encoding: "utf8", env },
      );
      expect(searched.status).toBe(0);
      expect(searched.stdout).toContain("IDEA-001");
      const moved = spawnSync(
        process.execPath,
        [bundle, "move", "IDEA-001", "next", "--root", root],
        { encoding: "utf8", env },
      );
      expect(moved.status).toBe(0);
      expect(moved.stdout.trim()).toBe("Moved IDEA-001 to next");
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

  it.effect("list, show, and search return exact compact and JSON shapes", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeFileSync(join(root, "notes.md"), "notes\n", "utf8");
      writeFileSync(join(root, "ops.md"), "ops\n", "utf8");
      writeIdeas(
        root,
        [
          "# Ideas",
          "",
          "## Inbox",
          "",
          "### IDEA-001",
          "- date: 2026-12-19",
          "- source: docs/notes.md",
          "- title: Rework About page",
          "- link: notes.md",
          "- promoted_to: #12",
          "",
          "Body nebula phrase.",
          "- dash bullet.",
          "",
          "## Next",
          "",
          "### IDEA-002",
          "- date: 2026-12-19",
          "- source: session:2026-12-19",
          "- title: Add case studies",
          "",
          "## Parked",
          "",
          "### IDEA-003",
          "- date: 2026-12-19",
          "- source: docs/ops.md",
          "- title: Park analytics",
          "",
          "## Done",
          "",
          "### IDEA-004",
          "- date: 2026-12-18",
          "- source: session:2026-12-18",
          "- title: Old search behavior",
          "",
          "Searchable DONE phrase.",
          "",
        ].join("\n"),
      );
      const list = yield* run(root, ["list"]);
      expect(list.exitCode).toBe(0);
      expect(list.stdout).toContain("IDEA-001\t2026-12-19\tinbox\tRework About page\tdocs/notes.md");
      expect(list.stdout).not.toContain("nebula");
      expect(list.stdout).toContain("IDEA-004\t2026-12-18\tdone\tOld search behavior\tsession:2026-12-18");

      const listJson = yield* run(root, ["list", "--status", "inbox", "--format", "json"]);
      expect(listJson.exitCode).toBe(0);
      const decodedList = yield* decodeListJson(listJson.stdout);
      expect(decodedList.entries.length).toBe(1);
      expect(decodedList.entries[0]?.status).toBe("inbox");
      expect(decodedList.entries[0]?.title).toBe("Rework About page");
      expect(listJson.stdout).not.toContain("Body nebula");

      const expectedByStatus = new Map([
        ["done", "IDEA-004"],
        ["inbox", "IDEA-001"],
        ["next", "IDEA-002"],
        ["parked", "IDEA-003"],
      ]);
      for (const [status, expectedId] of expectedByStatus) {
        const filtered = yield* run(root, ["list", "--status", status]);
        expect(filtered.exitCode).toBe(0);
        expect(filtered.stdout).toContain(expectedId);
        expect(filtered.stdout.split("\n").length).toBe(1);
      }

      const showFull = yield* run(root, ["show", "IDEA-001"]);
      expect(showFull.exitCode).toBe(0);
      expect(showFull.stdout).toContain("IDEA: IDEA-001");
      expect(showFull.stdout).toContain("Status: inbox");
      expect(showFull.stdout).not.toContain("### IDEA-001");
      expect(showFull.stdout).toContain("Link: notes.md");
      expect(showFull.stdout).toContain("Body nebula phrase.");

      const showJson = yield* run(root, ["show", "IDEA-001", "--format", "json"]);
      expect(showJson.exitCode).toBe(0);
      const decodedShow = yield* decodeShowJson(showJson.stdout);
      expect(decodedShow.entry.link).toBe("notes.md");
      expect(decodedShow.entry.promoted_to).toBe("#12");
      expect(decodedShow.entry.body).toContain("Body nebula phrase.");
      expect(decodedShow.entry.body).toContain("- dash bullet.");

      const showEmpty = yield* run(root, ["show", "IDEA-002", "--format", "json"]);
      const decodedEmpty = yield* decodeShowJson(showEmpty.stdout);
      expect(decodedEmpty.entry.link).toBeNull();
      expect(decodedEmpty.entry.promoted_to).toBeNull();
      expect(decodedEmpty.entry.body).toBe("");

      const missingShow = yield* run(root, ["show", "IDEA-999"]);
      expect(missingShow.exitCode).toBe(1);
      expect(missingShow.stderr).toContain("Entry not found");

      const search = yield* run(root, ["search", "done PHRASE", "--format", "json"]);
      expect(search.exitCode).toBe(0);
      const decodedSearch = yield* decodeListJson(search.stdout);
      expect(decodedSearch.entries.length).toBe(1);
      expect(decodedSearch.entries[0]?.id).toBe("IDEA-004");
      expect(decodedSearch.entries[0]?.status).toBe("done");
      expect(search.stdout).not.toContain("Searchable DONE phrase.");

      const searchTitle = yield* run(root, ["search", "CASE STUDIES"]);
      expect(searchTitle.exitCode).toBe(0);
      expect(searchTitle.stdout).toContain("IDEA-002\t2026-12-19\tnext\tAdd case studies\tsession:2026-12-19");
      expect(searchTitle.stdout).not.toContain("\n");

      const searchSource = yield* run(root, ["search", "docs/ops.md"]);
      expect(searchSource.exitCode).toBe(0);
      expect(searchSource.stdout).toContain("IDEA-003");
      const searchDash = yield* runIdeas([
        "--root",
        root,
        "search",
        "--",
        "- dash bullet",
      ]).pipe(Effect.provide(NodeServices.layer));
      expect(searchDash.exitCode).toBe(0);
      expect(searchDash.stdout).toContain("IDEA-001");
      const emptySearch = yield* run(root, ["search", "   "]);
      expect(emptySearch.exitCode).toBe(1);
      expect(emptySearch.stderr).toContain("must not be empty");
    }),
  );

  it.effect("move preserves content, allows Done collisions, and rejects destination duplicates", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeFileSync(join(root, "notes.md"), "notes\n", "utf8");
      const base = [
        "# Ideas",
        "",
        "## Inbox",
        "",
        "### IDEA-001",
        "- date: 2026-12-19",
        "- source: session:1",
        "- title: Ship docs",
        "- link: notes.md",
        "",
        "Body stays here.",
        "",
        "## Next",
        "",
        "## Parked",
        "",
        "## Done",
        "",
        "### IDEA-002",
        "- date: 2026-12-18",
        "- source: session:0",
        "- title: Ship docs",
      ].join("\n");
      writeIdeas(root, base);
      const before = readIdeas(root);
      const collision = yield* run(root, ["move", "IDEA-002", "next"]);
      expect(collision.exitCode).toBe(1);
      expect(collision.stderr).toContain("Move would duplicate");
      expect(readIdeas(root)).toBe(before);

      const toDone = yield* run(root, ["move", "IDEA-001", "done"]);
      expect(toDone.exitCode).toBe(0);
      expect(toDone.stdout).toBe("Moved IDEA-001 to done");
      const moved = readIdeas(root);
      expect(moved).toContain("- link: notes.md");
      expect(moved).toContain("Body stays here.");
      expect(moved.match(/### IDEA-001/g)?.length).toBe(1);
      expect((yield* run(root, ["check"])).exitCode).toBe(0);

      const unknown = yield* run(root, ["move", "IDEA-999", "parked"]);
      expect(unknown.exitCode).toBe(1);
      const badTarget = yield* run(root, ["move", "IDEA-002", "inbox"]);
      expect(badTarget.exitCode).toBe(1);
      const parked = yield* run(root, ["move", "IDEA-002", "parked"]);
      expect(parked.exitCode).toBe(0);
      expect(readIdeas(root)).toContain("## Parked\n\n### IDEA-002");
    }),
  );

  it.effect("brief list escapes tabs so compact fields stay unambiguous", () =>
    Effect.gen(function* () {
      const root = tempDir();
      writeIdeas(
        root,
        "# Ideas\n\n## Inbox\n\n### IDEA-001\n- date: 2026-12-19\n- source: src\tpath\n- title: Tab\tTitle\n\n## Next\n\n## Parked\n\n## Done\n",
      );
      const listed = yield* run(root, ["list"]);
      expect(listed.exitCode).toBe(0);
      expect(listed.stdout).toBe("IDEA-001\t2026-12-19\tinbox\tTab\\tTitle\tsrc\\tpath");
      expect(listed.stdout.split("\t").length).toBe(5);
      const searched = yield* run(root, ["search", "tab"]);
      expect(searched.exitCode).toBe(0);
      expect(searched.stdout).toBe("IDEA-001\t2026-12-19\tinbox\tTab\\tTitle\tsrc\\tpath");
      expect(searched.stdout.split("\t").length).toBe(5);
      const shown = yield* run(root, ["show", "IDEA-001", "--format", "json"]);
      const decoded = yield* decodeShowJson(shown.stdout);
      expect(decoded.entry.title).toBe("Tab\tTitle");
      expect(decoded.entry.source).toBe("src\tpath");
    }),
  );

  it.effect("query and move refuse malformed files and invalid roots without output", () =>
    Effect.gen(function* () {
      const root = tempDir();
      const legacy = "## Inbox\n\n- [ ] Legacy idea\n";
      writeIdeas(root, legacy);
      const before = readIdeas(root);
      for (const args of [
        ["list"],
        ["list", "--format", "json"],
        ["show", "IDEA-001"],
        ["search", "legacy"],
        ["move", "IDEA-001", "next"],
      ]) {
        const result = yield* run(root, args);
        expect(result.exitCode).toBe(1);
        expect(result.stdout).toBe("");
        expect(result.stderr).toContain("legacy-entry");
        expect(readIdeas(root)).toBe(before);
      }
      const missingRoot = join(root, "missing");
      const badRoot = yield* runIdeas(["--root", missingRoot, "list"]).pipe(
        Effect.provide(NodeServices.layer),
      );
      expect(badRoot.exitCode).toBe(1);
      expect(badRoot.stderr).toContain("Root path does not exist");
    }),
  );
});
