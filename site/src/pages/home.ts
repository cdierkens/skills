import { Html } from "effect/ui/html";

import { siteConfig } from "../config";
import generatedCatalog from "../generated/skills.json";
import { GitHubIcon } from "../github";
import { SiteRoute } from "../routes";

const skillCount = generatedCatalog.skills.length;

export function HomePage<M>(h: Html.H<M>) {
  return h.div(
    h.section.class("hero").children(
      h.p.class("eyebrow").children("Public docs"),
      h.h1("Dierkens Agent Skills"),
      h.p.class("lede").children(
        "Personal agent skills library and the tooling that keeps it installable.",
      ),
      h.p(
        "For developers and agents who want a repeatable, evidence-backed way to plan, build, verify, and ship software with AI coding assistants. The library ships focused skills for an eight-stage SDLC plus an Effect-based CLI that validates, bundles, lists, and links them into local harness directories.",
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
        h.a
          .class("button secondary github-button")
          .attr("href", siteConfig.repositoryUrl)
          .attr("data-umami-event", "outbound-project")
          .attr("data-umami-event-network", "github")
          .children(GitHubIcon(h), " Source on GitHub"),
      ),
    ),
    h.section.children(
      h.h2("Start here"),
      h.div.class("card-grid").children(
        h.a.class("card").attr("href", SiteRoute.GettingStarted.href()).children(
          h.h3("Getting started"),
          h.p("Install the shipped skills with the skills CLI, or clone the repo to link and verify local development."),
        ),
        h.a.class("card").attr("href", SiteRoute.Skills.href()).children(
          h.h3("Skills catalog"),
          h.p(
            `Browse all ${skillCount} shipped skills grouped by bucket with invocation mode and source links.`,
          ),
        ),
        h.a.class("card").attr("href", SiteRoute.Workflow.href()).children(
          h.h3("Workflow and gates"),
          h.p("Understand the eight-stage lifecycle, confidence checks, decision overviews, and human stops."),
        ),
        h.a.class("card").attr("href", SiteRoute.Reference.href()).children(
          h.h3("Reference"),
          h.p("Look up CLI commands, bucket layout, and links to internal planning and measurement docs."),
        ),
        h.a.class("card").attr("href", SiteRoute.Faq.href()).children(
          h.h3("FAQ and troubleshooting"),
          h.p("Get unstuck on link freshness, collisions, harness compatibility, and the ticket lifecycle."),
        ),
      ),
    ),
    h.section.children(
      h.h2("How work moves"),
      h.p(
        "Work moves from discover or a direct ticket through plan, spec, implement, multi-lens review, other validation, release, and production follow-up. Tickets are the unit of work, status, and gate record. Plan and spec are approved separately; release requires explicit approval; low confidence, missing audits, blocked checks, and product, scope, behavior, or hard-to-reverse decisions escalate to the human.",
      ),
      h.pre(
        h.code(
          "discover/ticket -> plan -> spec -> implement -> multi-lens review\n-> other validation -> release -> production follow-up",
        ),
      ),
      h.p(
        "Planning uses design-tree grilling rounds with recommended answers and writes glossary terms and qualifying ADRs during the session. Specs are mechanical code-change plans, and implementation writes failing tests from the spec first. Task-surface planning lenses for UI, API, and data inspect existing pieces with paths and turn missing shared ones into early slices, or record None with a reason.",
      ),
      h.p(
        h.a
          .attr("href", SiteRoute.Workflow.href())
          .children("Read the full workflow and gate summary"),
      ),
    ),
  );
}
