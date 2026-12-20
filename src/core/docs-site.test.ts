import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const siteDist = join(root, "site", "dist");
const canonicalUrl = "https://skills.dierkens.dev";
const repositoryUrl = "https://github.com/cdierkens/skills";

const pages = [
  { file: "index.html", path: "/", title: "Chris's Skills" },
  { file: "getting-started.html", path: "/getting-started", title: "Getting started" },
  { file: "skills.html", path: "/skills", title: "Skills" },
  { file: "workflow.html", path: "/workflow", title: "Workflow and gates" },
  { file: "reference.html", path: "/reference", title: "Reference" },
  { file: "faq.html", path: "/faq", title: "FAQ and troubleshooting" },
] as const;

const navPaths = pages.map((page) => page.path);

const SiteCatalogSchema = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      bucket: Schema.String,
      description: Schema.String,
      id: Schema.String,
      invocation: Schema.String,
      path: Schema.String,
    }),
  ),
});

function collectSiteFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectSiteFiles(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
}

function readPage(file: string): string {
  const full = join(siteDist, file);
  expect(existsSync(full)).toBe(true);
  return readFileSync(full, "utf8");
}

describe("docs site", () => {
  it.effect("builds all six prerendered pages with shared navigation and canonical metadata", () =>
    Effect.gen(function* () {
      for (const page of pages) {
        const html = readPage(page.file);
        expect(html).toContain("<!doctype html>");
        expect(html).toMatch(/<html[^>]*lang="en"/);
        expect(html).toMatch(new RegExp(`<title[^>]*>${escapeRegex(page.title)}`));
        expect(html).toContain(canonicalUrl);
        const expectedCanonical =
          page.path === "/" ? `${canonicalUrl}/` : `${canonicalUrl}${page.path}`;
        const canonicalTag = [...html.matchAll(/<link[^>]*>/g)]
          .map((match) => match[0])
          .find((tag) => tag.includes('rel="canonical"'));
        expect(canonicalTag).toBeDefined();
        expect(canonicalTag).toContain(`href="${expectedCanonical}"`);
        for (const path of navPaths) {
          expect(html).toContain(`href="${path}"`);
        }
        const outputHrefs = hrefs(html);
        expect(outputHrefs.some((href) => href.startsWith("docs/"))).toBe(false);
        expect(outputHrefs.some((href) => href.startsWith("/docs/"))).toBe(false);
        expect(outputHrefs.some((href) => href.startsWith("../docs/"))).toBe(false);
      }
    }),
  );

  it("centralizes canonical URL, root base path, and GitHub links in one config", () => {
    const config = readFileSync(join(root, "site", "src", "config.ts"), "utf8");
    expect(config).toContain(canonicalUrl);
    expect(config).toContain('basePath: "/"');
    expect(config).toContain(repositoryUrl);
    expect(config).toContain("githubDocUrl");
    expect(config).not.toMatch(/astro|starlight/i);
  });

  it.effect("uses Vite and Effect UI in the root package without a second docs framework", () =>
    Effect.gen(function* () {
      const packageJson = readFileSync(join(root, "package.json"), "utf8");
      const parsed = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            devDependencies: Schema.Record(Schema.String, Schema.String),
          }),
        ),
      )(packageJson);
      expect(parsed.devDependencies.vite).toBeDefined();
      expect(Object.keys(parsed.devDependencies)).not.toContain("astro");
      expect(Object.keys(parsed.devDependencies)).not.toContain(
        "@astrojs/starlight",
      );
      expect(existsSync(join(root, "site", "package.json"))).toBe(false);
      const siteFiles = collectSiteFiles(join(root, "site", "src"));
      siteFiles.push(join(root, "site", "vite.config.ts"));
      for (const file of siteFiles) {
        const contents = readFileSync(file, "utf8");
        expect(contents).not.toMatch(/from\s+["']astro|@astrojs\/starlight/i);
      }
    }),
  );

  it("renders landing purpose, route summary, and primary quickstart links", () => {
    const html = readPage("index.html");
    expect(html).toContain("Personal agent skills library");
    expect(html).toContain("Quick");
    expect(html).toContain("Full");
    expect(html).toContain("Escalate from Quick to Full");
    expect(html).toContain("Quickstart");
    expect(html).toContain('href="/getting-started"');
    expect(html).toContain('href="/skills"');
  });

  it("renders getting started prerequisites, commands, targets, project scope, and success checks", () => {
    const html = readPage("getting-started.html");
    for (const text of [
      "Node.js 24.11.1",
      "Node.js 22",
      "git clone https://github.com/cdierkens/skills.git",
      "cd skills",
      "pnpm install",
      "pnpm dev link",
      "pnpm dev link --check",
      "pnpm dev validate",
      "--target",
      "--all-targets",
      "--project",
      "--check",
      "claude",
      "agents",
      "opencode",
      "copilot",
      "cursor",
      "gemini",
      "codex-legacy",
      "Success check",
    ]) {
      expect(html).toContain(text);
    }
  });

  it.effect("renders the generated skills catalog grouped by bucket for all 15 skills", () =>
    Effect.gen(function* () {
      const raw = readFileSync(
        join(root, "site", "src", "generated", "skills.json"),
        "utf8",
      );
      const catalog = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SiteCatalogSchema),
      )(raw);
      expect(catalog.skills).toHaveLength(15);
      const html = readPage("skills.html");
      const buckets = [...new Set(catalog.skills.map((skill) => skill.bucket))];
      expect(buckets).toEqual(["bootstrap", "engineering", "meta", "sdlc"]);
      for (const bucket of buckets) {
        const section = `data-bucket="${bucket}"`;
        expect(html).toContain(section);
        const bucketCount = catalog.skills.filter(
          (skill) => skill.bucket === bucket,
        ).length;
        expect(html).toContain(`${bucketCount} skill`);
      }
      for (const skill of catalog.skills) {
        expect(html).toContain(`data-skill-id="${skill.id}"`);
        expect(html).toContain(skill.description);
        expect(html).toContain(skill.path);
        expect(html).toContain(
          `href="${repositoryUrl}/blob/main/${skill.path}"`,
        );
      }
      expect([...html.matchAll(/data-skill-id="/g)]).toHaveLength(15);
      expect(html).toContain("model-invoked");
      expect(html).toContain("user-invoked");
    }),
  );

  it("renders workflow routes, escalation triggers, gates, challenges, verification, and report evidence", () => {
    const html = readPage("workflow.html");
    for (const text of [
      "Quick",
      "Full",
      "Escalate from Quick to Full",
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "challenge-artifact",
      "verify-change",
      "review-change",
      "report",
      "evidence",
      "uncertainty",
      "uncalibrated",
      "ADR 0018",
      "H4 always requires explicit approval",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("renders reference commands, layout, and configured GitHub doc links", () => {
    const html = readPage("reference.html");
    for (const text of [
      "pnpm dev validate",
      "pnpm dev list",
      "pnpm dev catalog --write",
      "pnpm dev catalog --check",
      "pnpm dev link",
      "pnpm dev link --check",
      "pnpm docs:dev",
      "pnpm docs:build",
      "skills/&lt;bucket&gt;/&lt;id&gt;/SKILL.md",
      "bootstrap",
      "engineering",
      "meta",
      "sdlc",
    ]) {
      expect(html).toContain(text);
    }
    for (const docPath of [
      "docs/PLAN.md",
      "docs/SDLC.md",
      "docs/adr/",
      "docs/MEASUREMENT.md",
      "docs/EVALS.md",
      "docs/RISKS.md",
    ]) {
      expect(html).toContain(`href="${repositoryUrl}/blob/main/${docPath}"`);
    }
  });

  it("renders FAQ troubleshooting, collision handling, harness compatibility, and route choice success checks", () => {
    const html = readPage("faq.html");
    for (const text of [
      "link freshness",
      "pnpm dev link --check",
      "collision",
      "by hand",
      "harness",
      "claude",
      "opencode",
      "Quick",
      "Full",
      "Success check",
    ]) {
      expect(html).toContain(text);
    }
    expect([...html.matchAll(/Success check/g)].length).toBeGreaterThanOrEqual(3);
  });
});
