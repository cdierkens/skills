import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";

import { canonicalPageUrl, githubDocUrl, siteConfig } from "./config";
import { GitHubIcon } from "./github";
import { FaqPage } from "./pages/faq";
import { GettingStartedPage } from "./pages/getting-started";
import { HomePage } from "./pages/home";
import { PrivacyPage } from "./pages/privacy";
import { ReferencePage } from "./pages/reference";
import { SkillsPage } from "./pages/skills";
import { WorkflowPage } from "./pages/workflow";
import { SiteRoute } from "./routes";

type SiteRouteValue = typeof SiteRoute.Type;

const navItems = [
  { label: "Home", path: SiteRoute.Home.href(), tag: "Home" },
  { label: "Getting started", path: SiteRoute.GettingStarted.href(), tag: "GettingStarted" },
  { label: "Skills", path: SiteRoute.Skills.href(), tag: "Skills" },
  { label: "Workflow & gates", path: SiteRoute.Workflow.href(), tag: "Workflow" },
  { label: "Reference", path: SiteRoute.Reference.href(), tag: "Reference" },
  { label: "FAQ", path: SiteRoute.Faq.href(), tag: "Faq" },
] as const;

function pageDescription(route: SiteRouteValue): string {
  return SiteRoute.match(route, {
    Faq: () => "Troubleshooting and success checks for direct installation, link freshness, collisions, harness compatibility, and the ticket lifecycle.",
    GettingStarted: () => "Direct skills CLI installation, local clone and link setup, prerequisites, harness targets, and success checks for Dierkens Agent Skills.",
    Home: () => "Public docs for Dierkens Agent Skills, a personal agent skills library with direct skills CLI installation, an eight-stage SDLC workflow, grilling rounds, confidence checks, and decision overviews.",
    NotFound: () => "The requested docs page was not found.",
    Privacy: () => "How the Dierkens Agent Skills docs site handles analytics, links, and privacy choices.",
    Reference: () => "CLI and direct install commands, bucket layout, and links to planning, SDLC, ADR, measurement, eval, risk, and release docs.",
    Skills: () => "Generated catalog of shipped skills grouped by bucket with invocation mode and source links.",
    Workflow: () => "Eight-stage SDLC stages, periodic architecture audits, grilling rounds, confidence checks, multi-lens review, release contract, production follow-up, decision overviews, and human stops.",
  });
}

function pagePath(route: SiteRouteValue): string {
  return SiteRoute.match(route, {
    Faq: () => SiteRoute.Faq.href(),
    GettingStarted: () => SiteRoute.GettingStarted.href(),
    Home: () => SiteRoute.Home.href(),
    NotFound: () => "/404",
    Privacy: () => SiteRoute.Privacy.href(),
    Reference: () => SiteRoute.Reference.href(),
    Skills: () => SiteRoute.Skills.href(),
    Workflow: () => SiteRoute.Workflow.href(),
  });
}

function pageTitle(route: SiteRouteValue): string {
  return SiteRoute.match(route, {
    Faq: () => "FAQ and troubleshooting · Dierkens Agent Skills",
    GettingStarted: () => "Getting started · Dierkens Agent Skills",
    Home: () => "Dierkens Agent Skills",
    NotFound: () => "Page not found · Dierkens Agent Skills",
    Privacy: () => "Privacy notice · Dierkens Agent Skills",
    Reference: () => "Reference · Dierkens Agent Skills",
    Skills: () => "Skills · Dierkens Agent Skills",
    Workflow: () => "Workflow and gates · Dierkens Agent Skills",
  });
}

function SiteFooter<M>(h: Html.H<M>) {
  return h.footer.class("site-footer").children(
    h.p(
      "Public docs: ",
      h.a.attr("href", siteConfig.canonicalUrl).children(siteConfig.canonicalUrl),
    ),
    h.p.class("footer-links").children(
      h.a
        .class("github-link")
        .attr("href", siteConfig.repositoryUrl)
        .attr("data-umami-event", "outbound-project")
        .attr("data-umami-event-network", "github")
        .children(GitHubIcon(h), " Source on GitHub"),
      " · ",
      h.a.attr("href", githubDocUrl("README.md")).children("Repository README"),
      " · ",
      h.a.attr("href", githubDocUrl("docs/SDLC.md")).children("SDLC"),
      " · ",
      h.a.attr("href", githubDocUrl("docs/PLAN.md")).children("Plan"),
      " · ",
      h.a
        .attr("href", SiteRoute.Privacy.href())
        .children("Privacy"),
      " · ",
      h.a
        .attr("href", `${siteConfig.repositoryUrl}/issues`)
        .attr("data-umami-event", "feedback-click")
        .children("Feedback"),
    ),
  );
}

function SiteHeader<M>(h: Html.H<M>, route: SiteRouteValue) {
  return h.header.class("site-header").children(
    h.a.class("brand").attr("href", SiteRoute.Home.href()).children("Dierkens Agent Skills"),
    h.div.class("site-actions").children(
      h.nav.class("site-nav").attr("aria-label", "Docs").children(
        navItems.map((item) =>
          h.a
            .key(item.tag)
            .attr("href", item.path)
            .attrs(route._tag === item.tag ? { "aria-current": "page" } : {})
            .children(item.label),
        ),
      ),
      h.a
        .class("github-link")
        .attr("href", siteConfig.repositoryUrl)
        .attr("data-umami-event", "outbound-project")
        .attr("data-umami-event-network", "github")
        .attr("aria-label", "View source code on GitHub")
        .attr("title", "View source code on GitHub")
        .children(GitHubIcon(h)),
    ),
  );
}

export const App = Html.component({
  message: Schema.Never,
  model: Schema.Struct({ route: SiteRoute }),
  name: "DocsApp",
  props: Schema.Struct({ route: SiteRoute }),
}).make({
  head: ({ model }) => [
    Head.title(pageTitle(model.route)),
    HtmlHead.meta({ content: pageDescription(model.route), name: "description" }),
    HtmlHead.link({ href: "/favicon.svg", rel: "icon", type: "image/svg+xml" }),
    HtmlHead.link({ href: canonicalPageUrl(pagePath(model.route)), rel: "canonical" }),
    HtmlHead.lang("en"),
  ],
  init: ($) => ({ route: $.props.route }),
  update: ($) => $.model,
  view: (h, { route }) =>
    h.div.class("site-shell").children(
      SiteHeader(h, route),
      h.main.class("content").children(
        SiteRoute.match(route, {
          Faq: () => FaqPage(h),
          GettingStarted: () => GettingStartedPage(h),
          Home: () => HomePage(h),
          NotFound: () =>
            h.section(
              h.h1("Page not found"),
              h.p("The requested docs page was not found."),
              h.p(
                h.a.attr("href", SiteRoute.Home.href()).children("Back to home"),
              ),
            ),
          Privacy: () => PrivacyPage(h),
          Reference: () => ReferencePage(h),
          Skills: () => SkillsPage(h),
          Workflow: () => WorkflowPage(h),
        }),
      ),
      SiteFooter(h),
    ),
});
