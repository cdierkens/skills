import { describe, expect, it } from "@effect/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { siteConfig } from "../../site/src/config";

const readme = readFileSync(join(process.cwd(), "README.md"), "utf8");
const deployCommand = ["pnpm", "exec", "alchemy", "deploy", "--stage", "prod"].join(" ");
const destroyCommand = ["pnpm", "exec", "alchemy", "destroy", "--stage", "prod"].join(" ");

describe("README", () => {
  it("has public positioning, audience, and prerequisites", () => {
    expect(readme).toMatch(/^# Dierkens Agent Skills\n/);
    expect(readme).toContain("Personal agent skills library");
    expect(readme).toContain("For developers and agents");
    expect(readme).toContain("Node.js 24.11.1 or newer");
    expect(readme).toContain("`>=24.11.1`");
    expect(readme).toContain("Node.js 22 or newer");
  });

  it("includes a copyable clone, install, link, and check quickstart", () => {
    expect(readme).toContain(`git clone ${siteConfig.repositoryUrl}.git`);
    expect(readme).toContain("cd skills");
    expect(readme).toContain("pnpm install");
    expect(readme).toContain("pnpm dev link");
    expect(readme).toContain("pnpm dev link --check");
    expect(readme).toContain("pnpm dev validate");
  });

  it("documents direct skills CLI installation before local development", () => {
    const direct = readme.indexOf("### Install for use");
    const local = readme.indexOf("### Local development");
    expect(direct).toBeGreaterThan(-1);
    expect(local).toBeGreaterThan(direct);
    expect(readme.indexOf("npx skills add cdierkens/skills")).toBeLessThan(
      readme.indexOf("git clone"),
    );
    for (const text of [
      "npx skills add cdierkens/skills",
      "npx skills add -g cdierkens/skills",
      "npx skills add cdierkens/skills --list",
      "-a <agent>",
      "-a opencode",
      "-a claude-code",
      "--skill <name>",
      "--skill '*'",
      "--copy",
      "-y",
      "./.agents/skills/",
      "./.claude/skills/",
      "~/.agents/skills/",
      "~/.claude/skills/",
      "skills-lock.json",
      "record source, commit, and content hash",
      "Node.js with npx and network access",
      "npx skills list",
      "npx skills check",
      "npx skills update",
      "npx skills remove",
      "DISABLE_TELEMETRY=1",
      "DO_NOT_TRACK=1",
      "As of 2026-12-21",
      "does not appear in skills.sh search",
      "R16",
      "docs/reports/manual-validation-skills-cli-install.md",
    ]) {
      expect(readme).toContain(text);
    }
  });

  it("links the canonical docs site and internal documentation map", () => {
    expect(readme).toContain(siteConfig.canonicalUrl);
    for (const target of [
      "[docs/SDLC.md](docs/SDLC.md)",
      "[docs/PLAN.md](docs/PLAN.md)",
      "[docs/adr/](docs/adr/)",
      "[docs/MEASUREMENT.md](docs/MEASUREMENT.md)",
      "[docs/EVALS.md](docs/EVALS.md)",
      "[docs/RISKS.md](docs/RISKS.md)",
    ]) {
      expect(readme).toContain(target);
    }
  });

  it("includes generated catalog markers and table header", () => {
    expect(readme).toContain("<!-- skill-catalog:start -->");
    expect(readme).toContain("<!-- skill-catalog:end -->");
    expect(readme).toContain("| ID | Bucket | Invocation | Description |");
  });

  it("summarizes the eight-stage SDLC, decision overviews, and confidence checks", () => {
    expect(readme).toContain("## SDLC stages and gates");
    expect(readme).toContain("discover/ticket -> plan -> spec -> implement -> multi-lens review");
    expect(readme).toContain("production-follow-up");
    expect(readme).toContain("GLOSSARY.md");
    expect(readme).toContain("docs/agents/release.md");
    expect(readme).toContain("Multi-lens review");
    expect(readme).toContain("Decision overviews");
  });

  it("includes target flags, development commands, and catalog regeneration", () => {
    for (const value of [
      "claude",
      "agents",
      "opencode",
      "copilot",
      "cursor",
      "gemini",
      "codex-legacy",
      "--target",
      "--all-targets",
      "--project",
      "--check",
    ]) {
      expect(readme).toContain(value);
    }
    for (const command of [
      "pnpm lint",
      "pnpm typecheck",
      "pnpm test",
      "pnpm check",
      "pnpm dev catalog --write",
      "pnpm dev catalog --check",
    ]) {
      expect(readme).toContain(command);
    }
  });

  it("records OpenCode smoke-test scope and honest R16 status", () => {
    expect(readme).toContain(
      "OpenCode model-invoked skill discovery and the `limited-comments` trigger were smoke-tested on 2026-12-20",
    );
    expect(readme).toContain("other harnesses remain unverified (R16)");
    expect(readme).toContain(
      "docs/reports/manual-validation-opencode-smoke.md",
    );
  });

  it("states honest docs site and deployment status plus the MIT license", () => {
    expect(readme).toContain("deployed to Cloudflare on 2026-12-20");
    expect(readme).toContain("https://skills.dierkens.dev");
    expect(readme).not.toContain("No live deployment exists yet.");
    expect(readme).toContain("## License");
    expect(readme).toContain("MIT");
  });

  it("documents Alchemy Cloudflare prerequisites, manual deploy, and rollback", () => {
    for (const text of [
      deployCommand,
      destroyCommand,
      "deployed to Cloudflare on 2026-12-20",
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
      expect(readme).toContain(text);
    }
  });
});
