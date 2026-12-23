import { Route } from "effect/ui";

export const SiteRoute = Route.union({
  Faq: Route.make("/faq"),
  GettingStarted: Route.make("/getting-started"),
  Home: Route.make("/"),
  NotFound: Route.make("/*"),
  Privacy: Route.make("/privacy"),
  Reference: Route.make("/reference"),
  Skills: Route.make("/skills"),
  Workflow: Route.make("/workflow"),
});
