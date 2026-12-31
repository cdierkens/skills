import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";
import generatedCatalog from "../generated/skills.json";

const skillCount = generatedCatalog.skills.length;
const deprecatedCount = generatedCatalog.deprecatedCount;

export function FaqPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("FAQ and troubleshooting"),
    h.p.class("lede").children(
      "Common questions and success checks for installing, linking, and using the skills library.",
    ),
    h.section.children(
      h.h2("How do I install skills without cloning?"),
      h.p(
        "Run npx skills add cdierkens/skills for a project install or npx skills add -g cdierkens/skills for a global install. Add -a <agent> to choose an agent, --skill <name> or --skill '*' to select a subset or all shipped skills, --list to preview, and --copy to force copied files at every target instead of links. Single-target explicit installs (-a opencode or -a claude-code) write copied files into that agent's directory by default. Multi-target or detected-agent installs create canonical copies under .agents/skills/ and symlink other target directories to them. Direct installation needs Node.js with npx and network access.",
      ),
      h.p(
        "Manage installed skills with npx skills list, npx skills check, npx skills update, and npx skills remove <skill>. list and remove default to project scope; add -g for global installs (npx skills list -g, npx skills remove -g <skill>). check and update auto-detect scope when no flag is given: non-interactive runs use project scope when project skills exist and otherwise global, while interactive update prompts for scope. Use -p to force project scope or -g to force global scope (npx skills check -p, npx skills check -g, npx skills update -p, npx skills update -g). The skills CLI sends anonymous usage telemetry by default. DISABLE_TELEMETRY=1 and DO_NOT_TRACK=1 disable both anonymous telemetry and skills.sh security-audit requests. For a telemetry-only opt-out that keeps security audits enabled, pass --no-telemetry to add, check, update, or remove; list rejects --no-telemetry (listing performs no audit request), so use the environment variables or omit the flag for list.",
      ),
      h.p(
        "As of 2026-12-21, this repository does not appear in skills.sh search, so install directly from GitHub. Only OpenCode model-invoked discovery has been smoke-tested in this repository; R16 remains open for other harnesses. See ",
        h.a
          .attr("href", githubDocUrl("docs/reports/manual-validation-skills-cli-install.md"))
          .children("docs/reports/manual-validation-skills-cli-install.md"),
        " for the tested CLI version and scope.",
      ),
      h.p(
        "Success check: npx skills list shows installed skills, and project skills-lock.json records source, commit, and content hash; global installs use -g and the CLI's global lock.",
      ),
    ),
    h.section.children(
      h.h2("How do I check link freshness?"),
      h.p(
        "Run pnpm dev link --check. It checks whether the local harness target directories match the shipped skill set without changing installed symlinks. It accepts the same target flags and defaults as link, cannot be combined with --force, and never creates target directories or changes files.",
      ),
      h.p(
        `Success check: pnpm dev link --check exits 0 and prints one summary line per selected target in the shape claude ~/.claude/skills: ${skillCount} current, 0 missing, 0 mismatched, 0 stale, 0 collisions, with no missing, mismatched, stale, or collision detail lines.`,
      ),
    ),
    h.section.children(
      h.h2("Should I repair a link or resolve a collision by hand?"),
      h.p(
        "Run pnpm dev link to repair missing, mismatched, or stale repo-owned links. Resolve collisions by hand at the conflicting path, because another tool or manual copy owns that entry. Then re-run pnpm dev link --check. Do not use --force as a shortcut for collisions; --force only replaces a symlink that points outside this repo, and it is not a substitute for inspecting the conflict.",
      ),
      h.p(
        "Success check: after repair or manual collision cleanup, pnpm dev link --check exits 0 for every selected target and reports zero missing, mismatched, stale, and collision entries. If a read error appears, clear the filesystem error before re-running the check.",
      ),
    ),
    h.section.children(
      h.h2("Which harnesses are compatible?"),
      h.p(
        "The default claude and agents targets cover Claude Code, Codex, OpenCode, Cursor, Copilot, and Gemini CLI through their documented alias directories. Optional native targets are opencode, copilot, cursor, gemini, and codex-legacy. Use --target <name>, --all-targets, or --project for repo-local links, which are local dev links and should not be committed.",
      ),
      h.p(
        "OpenCode model-invoked skill discovery and the limited-comments trigger were smoke-tested on 2026-12-20 with opencode-go. Other harnesses have not been smoke-tested, so risk R16 remains open. Verify the target in your harness before assuming it loads. Success check: pnpm dev link --check exits 0 for the target you use, and the harness lists the expected shipped skill IDs.",
      ),
    ),
    h.section.children(
      h.h2("How does a ticket move through the SDLC?"),
      h.p(
        "Tickets move from discover or a direct ticket through plan, spec, implement, multi-lens review, other validation, release, and production follow-up. The ticket hosts a hidden stage record managed through pnpm dev sdlc status, check, and record; stage labels mirror it. Plan and spec are approved separately, and release requires explicit approval. Low confidence, missing audits, blocked checks, and product, scope, behavior, or hard-to-reverse decisions escalate to the human. Backlog tickets have no stage label until planning. Direct tickets skip discovery. Only production-follow-up closes tickets after follow-up passes or risk is accepted.",
      ),
      h.p(
        "The PR gate runs pnpm dev sdlc check --pr <number> in CI. It requires one current-repo ticket reference or the no-ticket label, release-stage evidence, recorded release approval, and reviewed and validated heads equal to the PR head or an evidence-only docs/reports/ delta. Open staged tickets without a record warn as legacy; backlog tickets with no stage label do not warn. Stale worktrees outside main warn unless an active, open, incomplete record references them. Plan and spec artifacts stay valid as active or shipped, and post-merge release and follow-up checks validate local report hashes and the recorded pre-merge verification timestamp instead of old commits, so fresh clones pass.",
      ),
      h.p(
        "Success check: pnpm dev sdlc status --ticket <n> shows the current stage, gate states, and next skill; the ticket carries mirrored labels and a stage record; its plan and spec docs are approved before implementation; and every stage report lives under docs/reports/ and is linked from the ticket.",
      ),
    ),
    h.section.children(
      h.h2("How are deprecated skills reported?"),
      h.p(
        `pnpm dev validate prints Validated ${skillCount} skill(s), 0 draft(s), ${deprecatedCount} deprecated. The getting-started page reads deprecatedCount from generated site data.`,
      ),
    ),
    h.section.children(
      h.h2("Why did catalog freshness fail?"),
      h.p(
        "A shipped skill description, invocation mode, skill list, deprecated skill added or removed, README catalog block, site catalog data, or README marker changed without regenerating the catalog. When a deprecated skill is added or removed, deprecatedCount changes and the catalog must be regenerated. Run pnpm dev catalog --write and commit the updated README.md and site/src/generated/skills.json. Success check: pnpm dev catalog --check exits 0 with Catalog is up to date and no generated diff remains.",
      ),
      h.p(
        "See ",
        h.a.attr("href", githubDocUrl("docs/SDLC.md")).children("docs/SDLC.md"),
        " and ",
        h.a.attr("href", githubDocUrl("docs/RISKS.md")).children("docs/RISKS.md"),
        " for more detail.",
      ),
    ),
  );
}
