import { Html } from "effect/ui/html";

import generatedCatalog from "../generated/skills.json";
import { SiteRoute } from "../routes";

const skillCount = generatedCatalog.skills.length;

export function HomePage<M>(h: Html.H<M>) {
  return h.div(
    h.section.class("hero").children(
      h.p.class("eyebrow").children("Public docs"),
      h.h1("Chris's Skills"),
      h.p.class("lede").children(
        "Personal agent skills library and the tooling that keeps it installable.",
      ),
      h.p(
        "For developers and agents who want a repeatable, evidence-backed way to plan, build, verify, and ship software with AI coding assistants. The library ships focused skills for a right-sized SDLC plus an Effect-based CLI that validates, bundles, lists, and links them into local harness directories.",
      ),
      h.div.class("actions").children(
        h.a
          .class("button")
          .attr("href", SiteRoute.GettingStarted.href())
          .children("Quickstart: get started"),
        h.a
          .class("button secondary")
          .attr("href", SiteRoute.Skills.href())
          .children(`Browse the ${skillCount} skills`),
      ),
    ),
    h.section.children(
      h.h2("Start here"),
      h.div.class("card-grid").children(
        h.a.class("card").attr("href", SiteRoute.GettingStarted.href()).children(
          h.h3("Getting started"),
          h.p("Check prerequisites, clone the repo, install, link, and verify your local setup."),
        ),
        h.a.class("card").attr("href", SiteRoute.Skills.href()).children(
          h.h3("Skills catalog"),
          h.p(
            `Browse all ${skillCount} shipped skills grouped by bucket with invocation mode and source links.`,
          ),
        ),
        h.a.class("card").attr("href", SiteRoute.Workflow.href()).children(
          h.h3("Workflow and gates"),
          h.p("Understand right-sized Quick and Full routes, human gates, challenges, and evidence reports."),
        ),
        h.a.class("card").attr("href", SiteRoute.Reference.href()).children(
          h.h3("Reference"),
          h.p("Look up CLI commands, bucket layout, and links to internal planning and measurement docs."),
        ),
        h.a.class("card").attr("href", SiteRoute.Faq.href()).children(
          h.h3("FAQ and troubleshooting"),
          h.p("Get unstuck on link freshness, collisions, harness compatibility, and route choice."),
        ),
      ),
    ),
    h.section.children(
      h.h2("How work moves"),
      h.p(
        "Work is right-sized before it starts. Clear, low-risk, reversible changes use the Quick route: implement directly from the issue or request, verify, run a fresh review, then one H4 decision before merge; no discovery, brief, spec, plan, or ticket artifacts. The Full route keeps the complete chain for unclear direction, multiple slices, high risk, cross-repo work, or durable decisions.",
      ),
      h.pre(
        h.code(
          "Quick: implement -> verify -> review -> integrate\nFull:  discover -> document -> spec -> plan -> split-tickets -> implement -> verify -> review -> integrate -> update knowledge",
        ),
      ),
      h.p(
        "Escalate from Quick to Full when intent becomes unclear, work spans multiple slices or repos, risk is high or critical, reversibility is low, an accepted decision or glossary term changes, review finds design or scope problems, or the user asks for a spec, plan, or ticket breakdown.",
      ),
      h.p(
        h.a
          .attr("href", SiteRoute.Workflow.href())
          .children("Read the full workflow and gate summary"),
      ),
    ),
  );
}
