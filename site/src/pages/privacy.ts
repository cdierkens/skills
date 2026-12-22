import { Html } from "effect/ui/html";

export function PrivacyPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Privacy notice"),
    h.p.class("lede").children(
      "How the Dierkens Agent Skills docs site handles analytics, links, and privacy choices. Effective December 22, 2026.",
    ),
    h.section.children(
      h.h2("Who is responsible"),
      h.p(
        "This docs site is run by Christopher Dierkens in Ohio, United States. For privacy questions or requests, email ",
        h.a
          .attr("href", "mailto:cjdierkens@gmail.com")
          .children("cjdierkens@gmail.com"),
        ".",
      ),
      h.p(
        "This notice covers skills.dierkens.dev. It does not cover the skills CLI or other sites.",
      ),
    ),
    h.section.children(
      h.h2("What this site collects"),
      h.p(
        "This is a static documentation site with no accounts and no forms. Information reaches the site in two ways:",
      ),
      h.ul(
        h.li(
          "Analytics. Self-hosted Umami records page views, the page title, the referring page, browser, operating system, device type, screen size, language, approximate location derived from your IP address, performance measurements, and clicks on tracked outbound and copy actions.",
        ),
        h.li(
          "Hosting logs. My hosting providers may keep standard request logs, including IP addresses, for security and operations.",
        ),
      ),
      h.p(
        "If you email me, I receive your email address and whatever you include in the message.",
      ),
    ),
    h.section.children(
      h.h2("How analytics works"),
      h.p(
        "Umami does not set cookies, store a persistent identifier in your browser, or track you across other websites. To group visits, my server turns your IP address and user agent into a rotating salted hash. The raw IP address is not stored in the analytics database. Each site has its own analytics ID, so visits are not linked across my other sites.",
      ),
      h.p(
        "I use this data to understand which docs are useful and to keep the site fast and reliable. I do not sell personal information, share it for cross-context behavioral advertising, or use it for targeted advertising.",
      ),
    ),
    h.section.children(
      h.h2("Cookies and browser storage"),
      h.p(
        "This site does not set cookies. Umami reads a single browser setting, umami.disabled, only to honor an analytics opt-out if one has been saved. There are no advertising pixels, social media widgets, or third-party analytics scripts on this site.",
      ),
      h.p(
        "I do not currently respond to browser Do Not Track signals. Because analytics here does not follow you across sites, there is no cross-site profile to turn off. You can object to analytics at any time by emailing me.",
      ),
    ),
    h.section.children(
      h.h2("Legal bases and retention"),
      h.p(
        "If you are in the EU or UK, I rely on my legitimate interest in running, securing, and improving this site for analytics and hosting logs, and in answering you when you email me. You have the right to object to processing based on legitimate interests.",
      ),
      h.p(
        "Analytics events are kept only as long as they are useful for understanding site usage and performance, and are reviewed at least once a year. Email is kept as long as needed to handle the conversation. Hosting logs are kept for a short period set by the hosting provider.",
      ),
    ),
    h.section.children(
      h.h2("Service providers and transfers"),
      h.p(
        "This site runs on Cloudflare with analytics stored in a Neon Postgres database on Google Cloud. These providers process data on my behalf and are based in or operate from the United States. Where personal data is transferred from the EU or UK, I rely on the providers' standard contractual clauses and UK addendum.",
      ),
      h.p(
        "Links to GitHub and other sites take you to services run by other companies. Their privacy notices apply once you leave this site.",
      ),
    ),
    h.section.children(
      h.h2("Your rights"),
      h.p(
        "Depending on where you live, you may have the right to access, correct, delete, restrict, or object to processing of your personal data, to data portability, to withdraw consent, and to complain to a data protection authority. To make a request, email ",
        h.a
          .attr("href", "mailto:cjdierkens@gmail.com")
          .children("cjdierkens@gmail.com"),
        ". I may ask for information that helps me locate the relevant records. Most analytics data is pseudonymous, so I may not be able to connect it to you.",
      ),
    ),
    h.section.children(
      h.h2("Children"),
      h.p(
        "This site is not directed to children under 13, and I do not knowingly collect personal information from them. If you believe a child has sent me personal information, email me and I will delete it.",
      ),
    ),
    h.section.children(
      h.h2("Changes to this notice"),
      h.p(
        "If this site's data practices change, I will update this page and its effective date. Material changes will be described here.",
      ),
    ),
  );
}
