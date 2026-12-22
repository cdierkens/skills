import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "./app";
import { SiteRoute } from "./routes";

export default layerHttp(App, {
  base: import.meta.env.BASE_URL,
  document,
  routes: SiteRoute,
});

export const prerender = [
  SiteRoute.Home.href(),
  SiteRoute.GettingStarted.href(),
  SiteRoute.Skills.href(),
  SiteRoute.Workflow.href(),
  SiteRoute.Reference.href(),
  SiteRoute.Faq.href(),
  SiteRoute.Privacy.href(),
];
