import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";
import generatedCatalog from "../generated/skills.json";

const skillCount = generatedCatalog.skills.length;

export function FaqPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("FAQ and troubleshooting"),
    h.p.class("lede").children(
      "Common questions and success checks for installing, linking, and using the skills library.",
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
      h.h2("How do I choose a workflow route?"),
      h.p(
        "Choose Quick for clear, low-risk, reversible changes in one repo or narrow surface with no durable decision or glossary change. Choose Full when direction is unclear, work spans multiple slices or repos, risk is high or critical, reversibility is low, an accepted decision or glossary term changes, or the user asks for a spec, plan, or ticket breakdown.",
      ),
      h.p(
        "Success check: record the route choice in the implementation handoff or issue note. Quick work skips discovery, brief, spec, plan, and ticket artifacts; Full work has active artifacts and the expected H1-H3 gates before implementation. Escalate from Quick to Full and record why if any escalation trigger appears.",
      ),
    ),
    h.section.children(
      h.h2("Why did catalog freshness fail?"),
      h.p(
        "A shipped skill description, invocation mode, skill list, README catalog block, site catalog data, or README marker changed without regenerating the catalog. Run pnpm dev catalog --write and commit the updated README.md and site/src/generated/skills.json. Success check: pnpm dev catalog --check exits 0 with Catalog is up to date and no generated diff remains.",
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
