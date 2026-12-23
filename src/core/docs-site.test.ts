import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBuilder } from "vite";

import { siteConfig } from "../../site/src/config";
import { lifecycleCaption } from "../../site/src/lifecycle-figure";

const root = process.cwd();
const canonicalUrl = siteConfig.canonicalUrl;
const repositoryUrl = siteConfig.repositoryUrl;
const deployCommand = ["pnpm", "exec", "alchemy", "deploy", "--stage", "prod"].join(" ");
const destroyCommand = ["pnpm", "exec", "alchemy", "destroy", "--stage", "prod"].join(" ");
let siteDist = "";
let tempRoot = "";

beforeAll(async () => {
  tempRoot = mkdtempSync(join(tmpdir(), "chris-skills-docs-site-"));
  siteDist = join(tempRoot, "dist");
  const builder = await createBuilder({
    build: { emptyOutDir: true, outDir: siteDist },
    configFile: join(root, "site", "vite.config.ts"),
    logLevel: "silent",
  });
  await builder.buildApp();
});

afterAll(() => {
  if (tempRoot !== "") {
    rmSync(tempRoot, { force: true, recursive: true });
  }
});

const pages = [
  { file: "index.html", path: "/", title: "Dierkens Agent Skills" },
  { file: "getting-started.html", path: "/getting-started", title: "Getting started" },
  { file: "skills.html", path: "/skills", title: "Skills" },
  { file: "workflow.html", path: "/workflow", title: "Workflow and gates" },
  { file: "reference.html", path: "/reference", title: "Reference" },
  { file: "faq.html", path: "/faq", title: "FAQ and troubleshooting" },
] as const;

const navPaths = pages.map((page) => page.path);

const SiteCatalogSchema = Schema.Struct({
  deprecatedCount: Schema.Number,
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

function sectionFor(html: string, heading: string): string {
  const marker = `<h2>${heading}</h2>`;
  const start = html.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  const end = html.indexOf("</section>", start);
  expect(end).toBeGreaterThan(-1);
  return html.slice(start, end);
}

function targetRowFor(html: string, target: string): string {
  const marker = `data-target="${target}"`;
  const start = html.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  const end = html.indexOf("</tr>", start);
  expect(end).toBeGreaterThan(-1);
  return html.slice(start, end);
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
        const iconTag = [...html.matchAll(/<link[^>]*>/g)]
          .map((match) => match[0])
          .find((tag) => tag.includes('rel="icon"'));
        expect(iconTag).toBeDefined();
        expect(iconTag).toContain('href="/favicon.svg"');
        expect(iconTag).toContain('type="image/svg+xml"');
        for (const path of navPaths) {
          expect(html).toContain(`href="${path}"`);
        }
        expect(html).toContain('aria-label="View source code on GitHub"');
        expect(html).toContain("Source on GitHub");
        expect([...html.matchAll(/class="github-icon"/g)].length).toBeGreaterThanOrEqual(2);
        const outputHrefs = hrefs(html);
        expect(outputHrefs.some((href) => href.startsWith("docs/"))).toBe(false);
        expect(outputHrefs.some((href) => href.startsWith("/docs/"))).toBe(false);
        expect(outputHrefs.some((href) => href.startsWith("../docs/"))).toBe(false);
      }
      expect(existsSync(join(siteDist, "favicon.svg"))).toBe(true);
    }),
  );

  it("centralizes canonical URL, root base path, and GitHub links in one config", () => {
    const config = readFileSync(join(root, "site", "src", "config.ts"), "utf8");
    expect(siteConfig.basePath).toBe("/");
    expect(config).toContain(`canonicalUrl: "${siteConfig.canonicalUrl}"`);
    expect(config).toContain(`basePath: "${siteConfig.basePath}"`);
    expect(config).toContain(`repositoryUrl: "${siteConfig.repositoryUrl}"`);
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

  it.effect("enforces diagram asset freshness after the docs build", () =>
    Effect.gen(function* () {
      const packageJson = readFileSync(join(root, "package.json"), "utf8");
      const parsed = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            scripts: Schema.Record(Schema.String, Schema.String),
          }),
        ),
      )(packageJson);
      expect(parsed.scripts["check:generated"]).toBe(
        'test -z "$(git status --porcelain -- skills drafts site/public/diagrams)"',
      );
      const check = parsed.scripts.check ?? "";
      expect(check).toContain("pnpm docs:build");
      expect(check).toContain("pnpm check:generated");
      const docsBuildIndex = check.indexOf("pnpm docs:build");
      const generatedIndex = check.indexOf("pnpm check:generated");
      expect(docsBuildIndex).toBeGreaterThanOrEqual(0);
      expect(generatedIndex).toBeGreaterThan(docsBuildIndex);
    }),
  );

  it("renders landing purpose, stage summary, and primary quickstart links", () => {
    const html = readPage("index.html");
    expect(html).toContain("Personal agent skills library");
    expect(html).toContain("Dierkens Agent Skills");
    expect(html).toContain("eight-stage lifecycle");
    expect(html).toContain('<figure class="lifecycle-diagram">');
    expect(html).toContain('class="diagram-grid"');
    expect(html).toContain(
      'alt="Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds."',
    );
    expect(html).toContain(`<figcaption>${lifecycleCaption}</figcaption>`);
    expect([...html.matchAll(/class="lifecycle-diagram"/g)].length).toBe(1);
    expect(html).not.toContain("discover/ticket -&gt;");
    expect(html).toContain("Quickstart");
    expect(html).toContain('href="/getting-started"');
    expect(html).toContain('href="/skills"');
    expect(html).toContain(
      "Public docs for Dierkens Agent Skills, a personal agent skills library with direct skills CLI installation, an eight-stage SDLC workflow, grilling rounds, confidence checks, and decision overviews.",
    );
    expect(html).toContain(
      "Install the shipped skills with the skills CLI, or clone the repo to link and verify local development.",
    );
    expect(html).not.toContain(
      "Check prerequisites, clone the repo, install, link, and verify your local setup.",
    );
    expect(html).toContain("product, scope, behavior, or hard-to-reverse decisions escalate to the human");
    expect(html).not.toContain("product or hard-to-reverse decisions escalate");
    expect(html).not.toContain("right-sized SDLC");
    expect(html).not.toContain("Quick and Full");
    expect(html).toContain('class="button secondary github-button"');
    expect(html).toContain("Source on GitHub");
  });

  it("renders exact page meta descriptions for the current SDLC", () => {
    const descriptions = [
      {
        description:
          "Public docs for Dierkens Agent Skills, a personal agent skills library with direct skills CLI installation, an eight-stage SDLC workflow, grilling rounds, confidence checks, and decision overviews.",
        file: "index.html",
      },
      {
        description:
          "Eight-stage SDLC stages, grilling rounds, confidence checks, multi-lens review, release contract, production follow-up, decision overviews, and human stops.",
        file: "workflow.html",
      },
      {
        description:
          "Troubleshooting and success checks for direct installation, link freshness, collisions, harness compatibility, and the ticket lifecycle.",
        file: "faq.html",
      },
      {
        description:
          "CLI and direct install commands, bucket layout, and links to planning, SDLC, ADR, measurement, eval, risk, and release docs.",
        file: "reference.html",
      },
      {
        description:
          "Direct skills CLI installation, local clone and link setup, prerequisites, harness targets, and success checks for Dierkens Agent Skills.",
        file: "getting-started.html",
      },
    ] as const;
    for (const item of descriptions) {
      const html = readPage(item.file);
      expect(html).toContain(
        `<meta name="description" content="${item.description}"`,
      );
      expect(html).not.toContain("right-sized SDLC");
      expect(html).not.toContain("Quick and Full");
      expect(html).not.toContain("H1-H5");
    }
  });

  it("renders getting started prerequisites, commands, targets, project scope, and success checks", () => {
    const html = readPage("getting-started.html");
    const directInstall = html.indexOf("Install for use");
    const localDevelopment = html.indexOf("Clone for local development");
    expect(directInstall).toBeGreaterThan(-1);
    expect(localDevelopment).toBeGreaterThan(directInstall);
    expect(html).toContain(
      "<pre><code>npx skills add cdierkens/skills\nnpx skills add -g cdierkens/skills\nnpx skills add cdierkens/skills --list</code></pre>",
    );
    for (const text of [
      "Node.js 24.11.1",
      "Node.js 22",
      "Node.js with npx and network access",
      "Install the shipped skills with the skills CLI, or clone the repository to link and verify local development.",
      `git clone ${siteConfig.repositoryUrl}.git`,
      "cd skills",
      "pnpm install",
      "pnpm dev link",
      "pnpm dev link --check",
      "pnpm dev validate",
      "npx skills add cdierkens/skills",
      "npx skills add -g cdierkens/skills",
      "npx skills add cdierkens/skills --list",
      "-a &lt;agent&gt;",
      "-a opencode",
      "-a claude-code",
      "--skill &lt;name&gt;",
      "--skill '*'",
      "--copy",
      "-y",
      "./.agents/skills/",
      "./.claude/skills/",
      "~/.agents/skills/",
      "~/.claude/skills/",
      "skills-lock.json",
      "record source, commit, and content hash",
      "Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default.",
      "Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them.",
      "Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove &lt;skill&gt;.",
      "list and remove default to project scope; add -g for global installs",
      "check and update auto-detect scope when no flag is given",
      "non-interactive runs use project scope when project skills exist and otherwise global",
      "interactive update prompts for scope",
      "npx skills list -g",
      "npx skills check -p",
      "npx skills check -g",
      "npx skills update -p",
      "npx skills update -g",
      "npx skills remove -g &lt;skill&gt;",
      "DISABLE_TELEMETRY=1",
      "DO_NOT_TRACK=1",
      "disable both anonymous telemetry and skills.sh security-audit requests",
      "pass --no-telemetry to add, check, update, or remove",
      "list rejects --no-telemetry",
      "listing performs no audit request",
      "use the environment variables or omit the flag for list",
      "keeps security audits enabled",
      "-y only for trusted sources or automation",
      "skips all confirmation prompts, including security-risk warnings",
      "As of 2026-12-21",
      "does not appear in skills.sh search",
      "R16",
      "docs/reports/manual-validation-skills-cli-install.md",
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
      "Default targets: claude and agents.",
      "Optional targets: opencode, copilot, cursor, gemini, and codex-legacy.",
    ]) {
      expect(html).toContain(text);
    }
    expect(targetRowFor(html, "claude")).toContain("Default");
    expect(targetRowFor(html, "agents")).toContain("Default");
    for (const optionalTarget of [
      "opencode",
      "copilot",
      "cursor",
      "gemini",
      "codex-legacy",
    ]) {
      expect(targetRowFor(html, optionalTarget)).toContain("Optional");
    }
    const projectSection = sectionFor(html, "Project scope");
    expect(projectSection).toContain("--project");
    expect(projectSection).toContain("project-local directories");
    expect(projectSection).toContain("local dev links");
    expect(projectSection).toContain("should not be committed");
    expect(projectSection).toContain("--target with --project");
    const successCheck = sectionFor(html, "Success check");
    for (const text of [
      "Direct install: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.",
      "Local development: pnpm dev link --check exits 0",
      "Local development: pnpm dev validate prints",
      "Local development: pnpm dev catalog --check exits 0",
    ]) {
      expect(successCheck).toContain(text);
    }
  });

  it.effect("renders the generated skills catalog and derived counts across pages", () =>
    Effect.gen(function* () {
      const raw = readFileSync(
        join(root, "site", "src", "generated", "skills.json"),
        "utf8",
      );
      const catalog = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(SiteCatalogSchema),
      )(raw);
      expect(catalog.skills.length).toBeGreaterThan(0);
      const count = catalog.skills.length;
      const html = readPage("skills.html");
      const buckets = [...new Set(catalog.skills.map((skill) => skill.bucket))];
      expect(buckets).toEqual(["bootstrap", "engineering", "meta", "sdlc"]);
      for (const bucket of buckets) {
        const bucketStart = html.indexOf(`data-bucket="${bucket}"`);
        expect(bucketStart).toBeGreaterThan(-1);
        const nextBucket = html.indexOf('data-bucket="', bucketStart + 1);
        const bucketHtml = html.slice(
          bucketStart,
          nextBucket === -1 ? html.length : nextBucket,
        );
        const bucketSkills = catalog.skills.filter(
          (skill) => skill.bucket === bucket,
        );
        expect(bucketHtml).toContain(
          `${bucketSkills.length} skill${bucketSkills.length === 1 ? "" : "s"}`,
        );
        for (const skill of bucketSkills) {
          const cardStart = bucketHtml.indexOf(
            `data-skill-id="${skill.id}"`,
          );
          expect(cardStart).toBeGreaterThan(-1);
          const nextCard = bucketHtml.indexOf(
            'data-skill-id="',
            cardStart + 1,
          );
          const card = bucketHtml.slice(
            cardStart,
            nextCard === -1 ? bucketHtml.length : nextCard,
          );
          expect(card).toContain(skill.description);
          expect(card).toContain(
            `Invocation: <code>${skill.invocation}</code>`,
          );
          expect(card).toContain(skill.path);
          expect(card).toContain(
            `href="${repositoryUrl}/blob/${siteConfig.repositoryBranch}/${skill.path}"`,
          );
          expect(card).toContain('class="github-source-link"');
          expect(card).toContain(
            `aria-label="View ${skill.path} source on GitHub"`,
          );
        }
      }
      expect([...html.matchAll(/data-skill-id="/g)]).toHaveLength(count);
      expect([...html.matchAll(/class="github-source-link"/g)]).toHaveLength(count);
      expect(html).toContain("Catalog entries list shipped skills; generated data also includes deprecatedCount.");

      const homeHtml = readPage("index.html");
      expect(homeHtml).toContain(`Browse the ${count} skills`);
      expect(homeHtml).toContain(`Browse all ${count} shipped skills`);
      expect(Number.isInteger(catalog.deprecatedCount)).toBe(true);
      expect(catalog.deprecatedCount).toBeGreaterThanOrEqual(0);
      const faqHtml = readPage("faq.html");
      expect(faqHtml).toContain(
        `claude ~/.claude/skills: ${count} current, 0 missing`,
      );
      expect(faqHtml).toContain(
        `Validated ${count} skill(s), 0 draft(s), ${catalog.deprecatedCount} deprecated. The getting-started page reads deprecatedCount from generated site data.`,
      );
      expect(faqHtml).toContain("How are deprecated skills reported?");
      expect(faqHtml).toContain("Backlog tickets have no stage label until planning.");
      expect(faqHtml).toContain("Direct tickets skip discovery.");
      expect(faqHtml).toContain(
        "Only production-follow-up closes tickets after follow-up passes or risk is accepted.",
      );
      const catalogFreshness = sectionFor(
        faqHtml,
        "Why did catalog freshness fail?",
      );
      expect(catalogFreshness).toContain("deprecated skill added or removed");
      expect(catalogFreshness).toContain("deprecatedCount");
      const gettingStartedHtml = readPage("getting-started.html");
      expect(gettingStartedHtml).toContain(
        `reports ${count} current, 0 missing`,
      );
      expect(gettingStartedHtml).toContain(
        `Validated ${count} skill(s), 0 draft(s), ${catalog.deprecatedCount} deprecated.`,
      );
      expect(gettingStartedHtml).toContain(
        `Catalog is up to date (${count} skill(s)).`,
      );
    }),
  );

  it("renders the ticket lifecycle diagram and caption on the FAQ", () => {
    const html = readPage("faq.html");
    const section = sectionFor(html, "How does a ticket move through the SDLC?");
    expect(section).toContain('<figure class="lifecycle-diagram">');
    expect(section).toContain('src="/diagrams/ticket-lifecycle.svg"');
    expect(section).toContain(
      'alt="Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds."',
    );
    expect(section).toContain(`<figcaption>${lifecycleCaption}</figcaption>`);
    expect([...section.matchAll(/class="lifecycle-diagram"/g)].length).toBe(1);
    const figureIndex = section.indexOf('class="lifecycle-diagram"');
    const introIndex = section.indexOf(
      "Tickets move from discover or a direct ticket",
    );
    const successIndex = section.indexOf(
      "Success check: the ticket carries a current stage label",
    );
    expect(introIndex).toBeGreaterThan(-1);
    expect(figureIndex).toBeGreaterThan(introIndex);
    expect(successIndex).toBeGreaterThan(figureIndex);
    expect(section).toContain("Backlog tickets have no stage label until planning.");
    expect(section).toContain("Direct tickets skip discovery.");
    expect(section).toContain(
      "Only production-follow-up closes tickets after follow-up passes or risk is accepted.",
    );
  });

  it("renders workflow stages, decision overviews, confidence, lens review, and reports", () => {
    const html = readPage("workflow.html");
    expect(html).toContain('<figure class="lifecycle-diagram">');
    expect(html).toContain('class="diagram-grid"');
    expect(html).toContain('src="/diagrams/ticket-lifecycle.svg"');
    expect(html).toContain(
      'alt="Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds."',
    );
    expect(html).toContain(`<figcaption>${lifecycleCaption}</figcaption>`);
    expect([...html.matchAll(/class="lifecycle-diagram"/g)].length).toBe(1);
    expect(html).not.toContain("workflow-diagram");
    expect(html).not.toContain("The lifecycle is:");
    for (const text of [
      "Discover and capture",
      "write-plan",
      "write-spec",
      "implement-ticket",
      "review-change",
      "verify-change",
      "release-change",
      "production-follow-up",
      "GLOSSARY.md",
      "docs/agents/release.md",
      "confidence",
      "default 80",
      "3-round cap",
      "the choice, recommendation, options, consequences, and links",
      "report",
      "uncalibrated",
      "ADR 0019",
      "stage:plan",
      "stage:spec",
      "stage:implement",
      "stage:review",
      "stage:validate",
      "stage:release",
      "stage:follow-up",
      "Stage labels are stage:plan, stage:spec, stage:implement, stage:review, stage:validate, stage:release, stage:follow-up, and blocked when escalated.",
      "Backlog tickets carry no stage label until pulled into planning",
      "new dated revision",
      "active spec body stays immutable",
      "Supersedes",
      "without closing keywords",
      "CLOSED",
      "follow-up window",
      `href="${repositoryUrl}/blob/${siteConfig.repositoryBranch}/docs/adr/0020-no-auto-close-on-merge-and-required-stage-labels.md"`,
    ]) {
      expect(html).toContain(text);
    }
  });

  it("no longer ships the retired workflow diagram asset", () => {
    expect(existsSync(join(siteDist, "diagrams", "sdlc-workflow.svg"))).toBe(
      false,
    );
  });

  it("ships the self-contained animated ticket lifecycle diagram asset", () => {
    const svg = readFileSync(
      join(siteDist, "diagrams", "ticket-lifecycle.svg"),
      "utf8",
    );
    expect(svg).toContain('id="ticket-lifecycle"');
    expect(svg).toContain(
      '<title id="ticket-lifecycle-title">Ticket lifecycle</title>',
    );
    expect(svg).toContain(
      '<desc id="ticket-lifecycle-desc">A ticket moves from Backlog with no stage label',
    );
    expect(svg).toContain('aria-labelledby="ticket-lifecycle-title"');
    expect(svg).toContain('aria-describedby="ticket-lifecycle-desc"');
    expect(svg).toContain('data-mermaid-motion="true"');
    expect(svg).toContain('data-mm-mode="load"');
    expect(svg).toContain('width="404"');
    expect(svg).toContain('height="840"');
    expect(svg).toContain("@keyframes mm-draw");
    expect(svg).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(svg).not.toContain("<script");
    for (const label of [
      "stage:plan",
      "stage:spec",
      "stage:implement",
      "stage:review",
      "stage:validate",
      "stage:release",
      "stage:follow-up",
    ]) {
      expect(svg).toContain(label);
    }
    expect(svg).toContain('data-ast="n:Blocked"');
    expect(svg).toContain("revise, max 3");
    const appended = svg.slice(svg.lastIndexOf("<style>"));
    expect(
      appended.startsWith(
        '<style>@media (prefers-reduced-motion: no-preference){',
      ),
    ).toBe(true);
    const mediaStart = appended.indexOf("{");
    let depth = 0;
    let mediaEnd = -1;
    for (let index = mediaStart; index < appended.length; index += 1) {
      if (appended[index] === "{") depth += 1;
      else if (appended[index] === "}") {
        depth -= 1;
        if (depth === 0) {
          mediaEnd = index;
          break;
        }
      }
    }
    expect(mediaEnd).toBeGreaterThan(mediaStart);
    const inside = appended.slice(mediaStart, mediaEnd + 1);
    expect(inside).toContain("mm-loop-");
    expect(inside).toContain("animation-iteration-count:infinite !important");
    expect(inside).toContain("animation-delay:0s !important");
    const durations = [
      ...inside.matchAll(/animation-duration:(\d+)ms !important/g),
    ].map((match) => match[1]);
    expect(durations.length).toBeGreaterThan(0);
    expect(new Set(durations).size).toBe(1);
    const body = svg.slice(0, svg.lastIndexOf("<style>"));
    const loopSlots = [...body.matchAll(/data-mm-loop="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(loopSlots.length).toBe(46);
    const ruleSlots = [...inside.matchAll(/\[data-mm-loop="([^"]+)"\]/g)].map(
      (match) => match[1],
    );
    const uniqueBody = [...new Set(loopSlots)].sort();
    const uniqueRules = [...new Set(ruleSlots)].sort();
    expect(uniqueRules).toEqual(uniqueBody);
    expect(uniqueRules.length).toBe(uniqueBody.length);
    expect(appended.slice(mediaEnd)).not.toContain("mm-loop-");
  });

  it("lays out the lifecycle figure in a capped two-column grid", () => {
    const css = readFileSync(join(root, "site", "src", "styles.css"), "utf8");
    const block = (marker: string): string => {
      const start = css.indexOf(marker);
      expect(start).toBeGreaterThan(-1);
      let depth = 0;
      for (let index = start; index < css.length; index += 1) {
        if (css[index] === "{") depth += 1;
        else if (css[index] === "}") {
          depth -= 1;
          if (depth === 0) return css.slice(start, index + 1);
        }
      }
      return "";
    };
    expect(block(".diagram-grid {")).toContain(
      "grid-template-columns: minmax(0, 1fr) 438px;",
    );
    expect(css).toMatch(
      /@media \(max-width: 68rem\) \{\n  \.diagram-grid \{\n    grid-template-columns: minmax\(0, 1fr\);/,
    );
    const narrow = block("@media (max-width: 30rem) {");
    expect(narrow).toContain("margin-inline: -1rem;");
    expect(narrow).toMatch(/\.lifecycle-diagram img \{\n    padding: 0\.5rem;/);
    expect(css).toContain(".diagram-grid .lifecycle-diagram {\n  margin-block: 0;\n}");
    expect(css).not.toMatch(/\.diagram-grid \.lifecycle-diagram \{\n  margin: 0;/);
    const svg = readFileSync(
      join(siteDist, "diagrams", "ticket-lifecycle.svg"),
      "utf8",
    );
    const width = Number(/width="(\d+)"/.exec(svg)?.[1]);
    expect(width + 32 + 2).toBe(438);
  });

  it("does not reference the retired workflow diagram", () => {
    for (const page of pages) {
      expect(readPage(page.file)).not.toContain("sdlc-workflow");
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
      "npx skills add cdierkens/skills",
      "npx skills list",
      "npx skills check",
      "npx skills update",
      "npx skills remove",
      "Install shipped skills without cloning this repo. Add -g for global, -a &lt;agent&gt; for a target, --skill &lt;name&gt; for a subset, --list to preview, or --copy to force copied files at every target. Single-target explicit installs copy files into that agent's directory by default; multi-target or detected-agent installs create canonical .agents/skills/ copies and symlink other target directories.",
      "List installed project skills and status. Add -g to list global skills.",
      "Check installed skills for upstream updates and local changes. Auto-detects project when project skills exist, otherwise global; use -p or -g to force scope.",
      "Update installed skills from tracked sources. Auto-detects project when project skills exist, otherwise global in non-interactive runs; interactive update prompts for scope; use -p or -g to force scope.",
      "Remove an installed project skill. Add -g to remove a global skill.",
      "skills/&lt;bucket&gt;/&lt;id&gt;/SKILL.md",
      "bootstrap",
      "engineering",
      "meta",
      "sdlc",
      "Update the README catalog block from shipped skills and site/src/generated/skills.json with shipped entries plus deprecatedCount from shared discovery.",
      "Repo release contract: release action, commands, rollback, observability, post-release checks, and follow-up window.",
      "Catalog regeneration writes shipped skill entries and deprecatedCount from shared discovery.",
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
      "docs/agents/release.md",
    ]) {
      expect(html).toContain(
        `href="${repositoryUrl}/blob/${siteConfig.repositoryBranch}/${docPath}"`,
      );
    }
    expect([...html.matchAll(/class="github-source-link"/g)]).toHaveLength(7);
  });

  it("renders Reference deployment prerequisites, manual command, domain, and rollback", () => {
    const html = readPage("reference.html");
    for (const text of [
      deployCommand,
      destroyCommand,
      "deployed to Cloudflare on 2026-12-20",
      "live at https://skills.dierkens.dev",
      "Cloudflare.Website.EffectUI",
      "Node.js 24.11.1",
      "alchemy profile edit --add Cloudflare",
      "skills.dierkens.dev",
      "dierkens.dev",
      "alchemy.run.ts",
      "site/src/deploy-config.ts",
      "site/src/config.ts",
      "Rollback",
      "pnpm dev catalog --write",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("renders FAQ troubleshooting, collision handling, harness compatibility, and route choice success checks", () => {
    const html = readPage("faq.html");
    const directInstall = sectionFor(
      html,
      "How do I install skills without cloning?",
    );
    expect(directInstall).toContain(
      "Run npx skills add cdierkens/skills for a project install or npx skills add -g cdierkens/skills for a global install.",
    );
    for (const text of [
      "How do I install skills without cloning?",
      "npx skills add cdierkens/skills",
      "npx skills add -g cdierkens/skills",
      "-a &lt;agent&gt;",
      "--skill &lt;name&gt;",
      "--list",
      "--copy",
      "Node.js with npx and network access",
      "Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default.",
      "Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them.",
      "Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove &lt;skill&gt;.",
      "list and remove default to project scope; add -g for global installs",
      "check and update auto-detect scope when no flag is given",
      "non-interactive runs use project scope when project skills exist and otherwise global",
      "interactive update prompts for scope",
      "npx skills list -g",
      "npx skills check -p",
      "npx skills check -g",
      "npx skills update -p",
      "npx skills update -g",
      "npx skills remove -g &lt;skill&gt;",
      "DISABLE_TELEMETRY=1",
      "DO_NOT_TRACK=1",
      "disable both anonymous telemetry and skills.sh security-audit requests",
      "pass --no-telemetry to add, check, update, or remove",
      "list rejects --no-telemetry",
      "listing performs no audit request",
      "use the environment variables or omit the flag for list",
      "As of 2026-12-21",
      "does not appear in skills.sh search",
      "R16 remains open for other harnesses",
      "Success check: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.",
      "docs/reports/manual-validation-skills-cli-install.md",
    ]) {
      expect(directInstall).toContain(text);
    }
    for (const text of [
      "link freshness",
      "pnpm dev link --check",
      "collision",
      "by hand",
      "harness",
      "claude",
      "opencode",
      "OpenCode model-invoked skill discovery",
      "smoke-tested on 2026-12-20",
      "risk R16 remains open",
      "ticket move through the SDLC",
      "Success check",
    ]) {
      expect(html).toContain(text);
    }
    expect([...html.matchAll(/Success check/g)].length).toBeGreaterThanOrEqual(3);
  });
});
