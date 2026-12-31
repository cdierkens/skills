import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";
import generatedCatalog from "../generated/skills.json";

const skillCount = generatedCatalog.skills.length;
const deprecatedCount = generatedCatalog.deprecatedCount;

const targets = [
  { flag: "--target claude", global: "~/.claude/skills", name: "claude", project: ".claude/skills", scope: "Default" },
  { flag: "--target agents", global: "~/.agents/skills", name: "agents", project: ".agents/skills", scope: "Default" },
  { flag: "--target opencode", global: "~/.config/opencode/skills", name: "opencode", project: ".opencode/skills", scope: "Optional" },
  { flag: "--target copilot", global: "~/.copilot/skills", name: "copilot", project: ".github/skills", scope: "Optional" },
  { flag: "--target cursor", global: "~/.cursor/skills", name: "cursor", project: ".cursor/skills", scope: "Optional" },
  { flag: "--target gemini", global: "~/.gemini/skills", name: "gemini", project: ".gemini/skills", scope: "Optional" },
  { flag: "--target codex-legacy", global: "~/.codex/skills", name: "codex-legacy", project: ".codex/skills", scope: "Optional" },
] as const;

export function GettingStartedPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Getting started"),
    h.p.class("lede").children(
      "Install the shipped skills with the skills CLI, or clone the repository to link and verify local development.",
    ),
    h.section.children(
      h.h2("Prerequisites"),
      h.ul(
        h.li("Node.js with npx and network access for direct installation through the skills CLI."),
        h.li("Node.js 24.11.1 or newer for repository tooling, docs, and deployment."),
        h.li("pnpm 11.9.0, declared in packageManager."),
        h.li("Git, plus gh 2.72.0 or newer when using GitHub tracker operations."),
        h.li(
          "Installed skill scripts keep their own Node.js 22 or newer runtime prerequisite. The higher Node floor applies to the repository, docs, and deploy tooling.",
        ),
      ),
    ),
    h.section.children(
      h.h2("Install for use"),
      h.p(
        "Install the shipped skills without cloning this repository using the community skills CLI. Project installs are the default; global installs add -g. This path needs Node.js with npx and network access.",
      ),
      h.pre(
        h.code(
          "npx skills add cdierkens/skills\nnpx skills add -g cdierkens/skills\nnpx skills add cdierkens/skills --list",
        ),
      ),
      h.p(
        "Project installs with -a opencode write ./.agents/skills/ and global installs write ~/.agents/skills/; with -a claude-code they write ./.claude/skills/ and ~/.claude/skills/. Other agents use their own CLI target directories. Project installs record source, commit, and content hash in skills-lock.json; global installs use the CLI's global lock.",
      ),
      h.p(
        "Use -a <agent> to choose an agent, --skill <name> or --skill '*' to select skills, --list to preview, and --copy to force copied files at every target instead of links. Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default. Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them. The CLI detects installed agents when no agent is specified. Use -y only for trusted sources or automation because it skips all confirmation prompts, including security-risk warnings; without -y, critical security findings fail closed in non-interactive runs.",
      ),
      h.p(
        "Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove <skill>. list and remove default to project scope; add -g for global installs (npx skills list -g, npx skills remove -g <skill>). check and update auto-detect scope when no flag is given: non-interactive runs use project scope when project skills exist and otherwise global, while interactive update prompts for scope. Use -p to force project scope or -g to force global scope (npx skills check -p, npx skills check -g, npx skills update -p, npx skills update -g).",
      ),
      h.p(
        "The skills CLI sends anonymous usage telemetry by default. DISABLE_TELEMETRY=1 and DO_NOT_TRACK=1 disable both anonymous telemetry and skills.sh security-audit requests. For a telemetry-only opt-out that keeps security audits enabled, pass --no-telemetry to add, check, update, or remove; list rejects --no-telemetry (listing performs no audit request), so use the environment variables or omit the flag for list.",
      ),
      h.p(
        "As of 2026-12-21, this repository does not appear in skills.sh search; install directly from GitHub. Only OpenCode model-invoked discovery has been smoke-tested in this repository; other harnesses remain unverified (R16). See ",
        h.a
          .attr("href", githubDocUrl("docs/reports/manual-validation-skills-cli-install.md"))
          .children("docs/reports/manual-validation-skills-cli-install.md"),
        " for the tested CLI version and scope.",
      ),
    ),
    h.section.children(
      h.h2("Clone for local development"),
      h.pre(
        h.code(
          "git clone https://github.com/cdierkens/skills.git\ncd skills\npnpm install",
        ),
      ),
    ),
    h.section.children(
      h.h2("Link and check"),
      h.pre(
        h.code("pnpm dev link\npnpm dev link --check\npnpm dev worktree --check\npnpm dev worktree --create <branch>\npnpm dev worktree --apply\npnpm dev worktree --remove <branch> --merged-head <sha>\npnpm dev sdlc status --ticket <n> [--json]\npnpm dev sdlc check --ticket <n> [--head <sha>] [--json]\npnpm dev sdlc record --ticket <n> [options]\npnpm dev validate"),
      ),
      h.p(
        "pnpm dev link creates one symlink per shipped skill ID in the default targets. pnpm dev link --check is a local-only read-only diagnostic and is not run by pnpm check or CI. pnpm dev worktree --check is a local-only read-only worktree audit. It checks the main checkout branch and dirt, the .worktrees/ root or a literal Worktree root: <relative-path> override in AGENTS.md, linked worktrees, exact docs/reports/*.report.json report artifacts, and global shipped-skill links pointing into worktrees. Clean, dirty, locked, and merged worktree states and exact untracked report artifacts are informational and exit 0; off-default branch, tracked or unrelated dirt, invalid or unignored root, nonstandard, missing, or unreadable worktrees, unreadable link targets or skills, and links into worktrees fail and exit 1. Read errors and usage errors go to stderr. It accepts --target <name> and is not run by pnpm check or CI.",
      ),
      h.p(
        "Additional worktree commands prepare and clean up ticket worktrees. pnpm dev worktree --create <branch> creates a worktree under the ignored root and copies gitignored files declared by literal Worktree include: <relative-path> lines in AGENTS.md. pnpm dev worktree --apply repairs safe drift, relinks worktree links, and removes ancestor-merged clean worktrees. pnpm dev worktree --remove <branch> --merged-head <sha> removes a verified merged ticket worktree and its local branch. Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release. Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main. Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing. Ticket-hosted stage state is read and updated with pnpm dev sdlc status --ticket <n>, check --ticket <n>, check --pr <n>, and record --ticket <n>; stage labels mirror the stage record and CI runs the PR gate.",
      ),
    ),
    h.section.children(
      h.h2("Targets and options"),
      h.p(
        "Default targets: claude and agents. Optional targets: opencode, copilot, cursor, gemini, and codex-legacy. Use --target <name> (repeatable or comma-separated) for native harness directories, --all-targets to select every known target, or --project for repo-local links. --force replaces a symlink that points outside this repo. --check uses the same targets and defaults as link, cannot be combined with --force, and never creates target directories or changes files or symlinks.",
      ),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(
            h.tr(
              h.th("Target"),
              h.th("Scope"),
              h.th("Flag"),
              h.th("Global path"),
              h.th("Project path (--project)"),
            ),
          ),
          h.tbody(
            targets.map((target) =>
              h.tr
                .key(target.name)
                .attr("data-target", target.name)
                .children(
                  h.td(h.code(target.name)),
                  h.td(target.scope),
                  h.td(h.code(target.flag)),
                  h.td(h.code(target.global)),
                  h.td(h.code(target.project)),
                ),
            ),
          ),
        ),
      ),
    ),
    h.section.children(
      h.h2("Project scope"),
      h.p(
        "Pass --project to link into project-local directories instead of home directories. Project links are local dev links and should not be committed. Use --target with --project to narrow the targets if your project only uses one harness.",
      ),
    ),
    h.section.children(
      h.h2("Success check"),
      h.ul(
        h.li(
          "Direct install: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.",
        ),
        h.li(
          `Local development: pnpm dev link --check exits 0 and reports ${skillCount} current, 0 missing, 0 mismatched, 0 stale, and 0 collisions for both default targets.`,
        ),
        h.li(
          `Local development: pnpm dev validate prints Validated ${skillCount} skill(s), 0 draft(s), ${deprecatedCount} deprecated.`,
        ),
        h.li(
          `Local development: pnpm dev catalog --check exits 0 with Catalog is up to date (${skillCount} skill(s)).`,
        ),
      ),
      h.p(
        h.a
          .attr("href", githubDocUrl("docs/SDLC.md"))
          .children("Read the SDLC map"),
        " for the workflow these skills support.",
      ),
    ),
  );
}
