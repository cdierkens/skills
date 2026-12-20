import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";

const targets = [
  { flag: "--target claude", global: "~/.claude/skills", name: "claude", project: ".claude/skills" },
  { flag: "--target agents", global: "~/.agents/skills", name: "agents", project: ".agents/skills" },
  { flag: "--target opencode", global: "~/.config/opencode/skills", name: "opencode", project: ".opencode/skills" },
  { flag: "--target copilot", global: "~/.copilot/skills", name: "copilot", project: ".github/skills" },
  { flag: "--target cursor", global: "~/.cursor/skills", name: "cursor", project: ".cursor/skills" },
  { flag: "--target gemini", global: "~/.gemini/skills", name: "gemini", project: ".gemini/skills" },
  { flag: "--target codex-legacy", global: "~/.codex/skills", name: "codex-legacy", project: ".codex/skills" },
] as const;

export function GettingStartedPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Getting started"),
    h.p.class("lede").children(
      "Go from a fresh clone to verified local skill links in a few commands.",
    ),
    h.section.children(
      h.h2("Prerequisites"),
      h.ul(
        h.li("Node.js 24.11.1 or newer for repository tooling, docs, and deployment."),
        h.li("pnpm 11.9.0, declared in packageManager."),
        h.li("Git, plus gh 2.72.0 or newer when using GitHub tracker operations."),
        h.li(
          "Installed skill scripts keep their own Node.js 22 or newer runtime prerequisite. The higher Node floor applies to the repository, docs, and deploy tooling.",
        ),
      ),
    ),
    h.section.children(
      h.h2("Clone and install"),
      h.pre(
        h.code(
          "git clone https://github.com/cdierkens/skills.git\ncd skills\npnpm install",
        ),
      ),
    ),
    h.section.children(
      h.h2("Link and check"),
      h.pre(
        h.code("pnpm dev link\npnpm dev link --check\npnpm dev validate"),
      ),
      h.p(
        "pnpm dev link creates one symlink per shipped skill ID in the default targets. pnpm dev link --check is a local-only read-only diagnostic and is not run by pnpm check or CI.",
      ),
    ),
    h.section.children(
      h.h2("Targets and options"),
      h.p(
        "Use --target <name> (repeatable or comma-separated) for native harness directories, --all-targets to select every known target, or --project for repo-local links. --force replaces a symlink that points outside this repo. --check uses the same targets and defaults as link, cannot be combined with --force, and never creates target directories or changes files or symlinks.",
      ),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(
            h.tr(
              h.th("Target"),
              h.th("Flag"),
              h.th("Global path"),
              h.th("Project path (--project)"),
            ),
          ),
          h.tbody(
            targets.map((target) =>
              h.tr.key(target.name).children(
                h.td(h.code(target.name)),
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
          "pnpm dev link --check exits 0 and reports 15 current, 0 missing, 0 mismatched, 0 stale, and 0 collisions for both default targets.",
        ),
        h.li(
          "pnpm dev validate prints Validated 15 skill(s), 0 draft(s), 0 deprecated.",
        ),
        h.li(
          "pnpm dev catalog --check exits 0 with Catalog is up to date (15 skill(s)).",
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
