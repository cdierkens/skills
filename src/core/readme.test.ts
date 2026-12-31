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
    expect(readme).toContain("pnpm dev worktree --check");
    expect(readme).toContain("pnpm dev validate");
  });

  it("documents direct skills CLI installation before local development", () => {
    const directStart = readme.indexOf("### Install for use");
    const localStart = readme.indexOf("### Local development");
    expect(directStart).toBeGreaterThan(-1);
    expect(localStart).toBeGreaterThan(directStart);
    expect(readme.indexOf("npx skills add cdierkens/skills")).toBeLessThan(
      readme.indexOf("git clone"),
    );
    const direct = readme.slice(directStart, localStart).replaceAll("`", "");
    expect(direct).toMatch(/(?:^|\n)npx skills add cdierkens\/skills(?:\n|$)/);
    expect(direct).toMatch(
      /(?:^|\n)npx skills add -g cdierkens\/skills(?:\n|$)/,
    );
    expect(direct).toMatch(
      /(?:^|\n)npx skills add cdierkens\/skills --list(?:\n|$)/,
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
      "./.agents/skills/",
      "./.claude/skills/",
      "~/.agents/skills/",
      "~/.claude/skills/",
      "skills-lock.json",
      "record source, commit, and content hash",
      "Node.js with npx and network access",
      "Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default.",
      "Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them.",
      "Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove <skill>.",
      "list and remove default to project scope; add -g for global installs",
      "check and update auto-detect scope when no flag is given",
      "non-interactive runs use project scope when project skills exist and otherwise global",
      "interactive update prompts for scope",
      "npx skills list -g",
      "npx skills check -p",
      "npx skills check -g",
      "npx skills update -p",
      "npx skills update -g",
      "npx skills remove -g <skill>",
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
      "other harnesses remain unverified (R16)",
      "docs/reports/manual-validation-skills-cli-install.md",
    ]) {
      expect(direct).toContain(text);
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
    expect(readme).toContain(
      "Decision overviews at every gate or escalation are a self-contained, one-screen brief in plain language: the situation, what the artifact does, the tradeoffs and risks, the recommendation and options with their costs, what the check covered, an explicit read-depth line saying whether at-a-glance is enough or which sections to open, the consequences, and artifact-first links, ending with the exact question and reply choices.",
    );
    expect(readme).toContain("[ADR 0022](docs/adr/0022-substantive-decision-overviews.md)");
    expect(readme).toContain(
      "- **Plan** is a behavior and systems thinking session: design-tree grilling rounds with recommended answers, task-surface planning lenses for UI, API, and data that inventory existing pieces and map missing shared ones to early slices, glossary terms in `GLOSSARY.md` and qualifying ADRs written during the session, and a human plan approval after a fresh confidence check.",
    );
  });

  it("lists route-sdlc as user-invoked in the catalog", () => {
    expect(readme).toContain("`route-sdlc`");
    expect(readme).toContain("user-invoked");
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
      "pnpm dev worktree --check",
      "pnpm dev worktree --create <branch>",
      "pnpm dev worktree --apply",
      "pnpm dev worktree --remove <branch> --merged-head <sha>",
      "pnpm dev sdlc status --ticket <n>",
      "pnpm dev sdlc check --pr <number>",
      "pnpm dev catalog --write",
      "pnpm dev catalog --check",
    ]) {
      expect(readme).toContain(command);
    }
    for (const text of [
      ".worktrees/",
      "Worktree root: <relative-path>",
      "Worktree include: <relative-path>",
      "read-only worktree audit",
      "informational and exit 0",
      "fail and exit 1",
      "usage errors go to stderr",
      "Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release.",
      "Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main.",
      "Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing.",
    ]) {
      expect(readme).toContain(text);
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

  it("documents the runnable worktree audit command in docs/PLAN.md", () => {
    const plan = readFileSync(join(process.cwd(), "docs/PLAN.md"), "utf8");
    expect(plan).toContain("pnpm dev worktree --check [--target <name>]...");
    expect(plan).not.toContain("pnpm worktree --check");
    for (const text of [
      "pnpm dev worktree --create <branch>",
      "pnpm dev worktree --apply",
      "pnpm dev worktree --remove <branch> --merged-head <sha>",
      "Worktree include: <relative-path>",
      "Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release.",
      "Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main.",
      "Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing.",
    ]) {
      expect(plan).toContain(text);
    }
  });
});
