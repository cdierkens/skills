import { Html } from "effect/ui/html";

import { githubDocUrl, siteConfig } from "../config";
import { GitHubIcon } from "../github";

const commands = [
  { command: "npx skills add cdierkens/skills", meaning: "Install shipped skills without cloning this repo. Add -g for global, -a <agent> for a target, --skill <name> for a subset, --list to preview, or --copy to force copied files at every target. Single-target explicit installs copy files into that agent's directory by default; multi-target or detected-agent installs create canonical .agents/skills/ copies and symlink other target directories." },
  { command: "npx skills list", meaning: "List installed project skills and status. Add -g to list global skills." },
  { command: "npx skills check", meaning: "Check installed skills for upstream updates and local changes. Auto-detects project when project skills exist, otherwise global; use -p or -g to force scope." },
  { command: "npx skills update", meaning: "Update installed skills from tracked sources. Auto-detects project when project skills exist, otherwise global in non-interactive runs; interactive update prompts for scope; use -p or -g to force scope." },
  { command: "npx skills remove <skill>", meaning: "Remove an installed project skill. Add -g to remove a global skill." },
  { command: "pnpm dev validate", meaning: "Check skills, frontmatter, links, eval scenarios, and script mappings." },
  { command: "pnpm dev list [--json | --markdown]", meaning: "List shipped skills." },
  { command: "pnpm dev catalog --write", meaning: "Update the README catalog block from shipped skills and site/src/generated/skills.json with shipped entries plus deprecatedCount from shared discovery." },
  { command: "pnpm dev catalog --check", meaning: "Fail on catalog drift or invalid README markers without writing." },
  { command: "pnpm dev link [--target <name>]... [--all-targets] [--project] [--force]", meaning: "Symlink shipped skills into global or project target directories." },
  { command: "pnpm dev link --check", meaning: "Read-only installed link freshness diagnostic; exits 0 only when every selected target is clean." },
  { command: "pnpm dev worktree --check [--target <name>]...", meaning: "Read-only audit of main checkout branch and dirt, worktree root, linked worktrees, report artifacts, and global skill links pointing into worktrees." },
  { command: "pnpm dev worktree --create <branch>", meaning: "Create and prepare a ticket worktree under the ignored root." },
  { command: "pnpm dev worktree --apply", meaning: "Repair safe worktree drift, relink worktree links, and remove ancestor-merged clean worktrees." },
  { command: "pnpm dev worktree --remove <branch> --merged-head <sha>", meaning: "Remove a verified merged ticket worktree and its local branch." },
  { command: "pnpm dev sdlc status --ticket <n> [--json]", meaning: "Read the ticket-hosted stage record, gates, waivers, follow-up state, warnings, and next skill; --all paginates open issues for legacy and stale worktree warnings." },
  { command: "pnpm dev sdlc check --ticket <n> [--head <sha>] [--json]", meaning: "Validate the stage record, mirrored labels, evidence, gates, and expected head or evidence-only report delta." },
  { command: "pnpm dev sdlc check --pr <n> [--json]", meaning: "Validate a pull request against one current-repo ticket reference or skip with no-ticket; CI runs this gate on pull requests." },
  { command: "pnpm dev sdlc record --ticket <n> [options]", meaning: "Create or update the ticket-hosted stage record, evidence hashes, approvals, waivers, heads, worktree state, blockers, release completion, and follow-up completion." },
  { command: "pnpm dev build", meaning: "Bundle skill script sources into committed .mjs bundles." },
  { command: "pnpm docs:dev", meaning: "Run the local Effect UI docs dev server." },
  { command: "pnpm docs:build", meaning: "Build the static Effect UI docs site into site/dist." },
  { command: "pnpm run typecheck:site", meaning: "Typecheck the docs site TypeScript and Vite config." },
  { command: "pnpm check", meaning: "Run lint, typecheck, tests, site build, CLI build, validate, catalog freshness, and generated-bundle and diagram freshness." },
] as const;

const docLinks = [
  { label: "docs/PLAN.md", path: "docs/PLAN.md", summary: "Accepted layout, tooling design, and distribution options." },
  { label: "docs/SDLC.md", path: "docs/SDLC.md", summary: "Eight-stage SDLC map, grilling, confidence checks, and human stops." },
  { label: "docs/adr/", path: "docs/adr/", summary: "Accepted architecture and process decisions." },
  { label: "docs/MEASUREMENT.md", path: "docs/MEASUREMENT.md", summary: "Report schema, evidence, uncertainty, and human-review rules." },
  { label: "docs/EVALS.md", path: "docs/EVALS.md", summary: "Acceptance scenarios and paired experiment protocol." },
  { label: "docs/RISKS.md", path: "docs/RISKS.md", summary: "Known failure modes and mitigations." },
  { label: "docs/agents/release.md", path: "docs/agents/release.md", summary: "Repo release contract: release action, commands, rollback, observability, post-release checks, and follow-up window." },
] as const;

export function ReferencePage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Reference"),
    h.p.class("lede").children(
      "CLI commands, repository layout, and links to the owning docs.",
    ),
    h.section.children(
      h.h2("CLI commands"),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(h.tr(h.th("Command"), h.th("What it does"))),
          h.tbody(
            commands.map((item) =>
              h.tr.key(item.command).children(
                h.td(h.code(item.command)),
                h.td(item.meaning),
              ),
            ),
          ),
        ),
      ),
    ),
    h.section.children(
      h.h2("Buckets and layout"),
      h.ul(
        h.li(h.code("skills/<bucket>/<id>/SKILL.md"), ": shipped skills in bootstrap, sdlc, engineering, and meta."),
        h.li(h.code("drafts/<id>/"), ": experiments, never installed."),
        h.li(h.code("deprecated/<id>/"), ": retired skills with history in deprecated/README.md."),
        h.li(h.code("src/core/"), ": discovery, validation, install targets, tracker adapter, contracts, guardrails, stats helpers, and catalog generation."),
        h.li(h.code("src/skill-scripts/"), ": TypeScript sources for skill scripts, bundled to skills/.../scripts/*.mjs."),
        h.li(h.code("evals/<id>/"), ": eval scenarios and experiment records."),
        h.li(h.code("site/"), ": Effect UI docs source, generated catalog data, and Vite build output."),
        h.li(h.code("docs/"), ": plan, SDLC map, risks, measurement and eval protocols, ADRs."),
      ),
    ),
    h.section.children(
      h.h2("Docs site"),
      h.p(
        "The docs site lives in this repository under site/ and uses Effect UI with Vite static prerender. Canonical URL, root base path, and GitHub doc-link base come from site/src/config.ts. The canonical URL is ",
        h.a.attr("href", siteConfig.canonicalUrl).children(siteConfig.canonicalUrl),
        ".",
      ),
      h.pre(
        h.code(
          "pnpm docs:dev\npnpm docs:build\npnpm run typecheck:site",
        ),
      ),
      h.p(
        "pnpm docs:build writes static HTML for every page into site/dist with no backend or network credentials. Catalog regeneration uses pnpm dev catalog --write. Catalog regeneration writes shipped skill entries and deprecatedCount from shared discovery. The site is live at https://skills.dierkens.dev.",
      ),
    ),
    h.section.children(
      h.h2("Deployment"),
      h.p(
        "The Alchemy stack in alchemy.run.ts and site/src/deploy-config.ts declares Cloudflare.Website.EffectUI for the site/ directory with custom domain skills.dierkens.dev and returns a url stack output. Status: deployed to Cloudflare on 2026-12-20 at https://skills.dierkens.dev with pnpm exec alchemy deploy --stage prod --yes. Later deploys remain explicit, credentialed, approval-gated manual operations.",
      ),
      h.p(
        "Prerequisites: Node.js 24.11.1 or newer, a Cloudflare account with access to the dierkens.dev zone, and an Alchemy Cloudflare profile. Sign in locally with pnpm exec alchemy profile edit --add Cloudflare. Credentials stay in your Alchemy profile outside this repository and must never be committed.",
      ),
      h.pre(h.code("pnpm exec alchemy deploy --stage prod")),
      h.p(
        "Run the deploy command manually after explicit approval and credentials. In a non-interactive shell, review pnpm exec alchemy plan --stage prod first and then add --yes. On a new account, the first credentialed plan or deploy also bootstraps the Cloudflare state store. The stack targets skills.dierkens.dev and expects the existing dierkens.dev zone; the separate dierkens.dev site is untouched and can link out to https://skills.dierkens.dev. No test, CI job, or package script invokes deploy or changes DNS.",
      ),
      h.h3("Rollback and destroy"),
      h.p(
        "Before the live deploy, rollback was local: revert the site or stack changes. Now that the site is deployed, rollback is to redeploy a reverted revision, or remove the prod stage resources with the destroy command after explicit approval and review of the plan:",
      ),
      h.pre(h.code("pnpm exec alchemy destroy --stage prod")),
    ),
    h.section.children(
      h.h2("Documentation links"),
      h.p("Internal repo docs open through configured GitHub repository URLs."),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(h.tr(h.th("Document"), h.th("Purpose"))),
          h.tbody(
            docLinks.map((doc) =>
              h.tr.key(doc.path).children(
                h.td(
                  h.a
                    .class("github-source-link")
                    .attr("href", githubDocUrl(doc.path))
                    .children(GitHubIcon(h), " ", doc.label),
                ),
                h.td(doc.summary),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
