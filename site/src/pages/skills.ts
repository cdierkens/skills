import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";
import generatedCatalog from "../generated/skills.json";
import { GitHubIcon } from "../github";

interface CatalogSkill {
  bucket: string;
  description: string;
  id: string;
  invocation: string;
  path: string;
}

const skills: CatalogSkill[] = generatedCatalog.skills;
const buckets = [...new Set(skills.map((skill) => skill.bucket))];

export function SkillsPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Skills"),
    h.p.class("lede").children(
      "All shipped skills generated from skills/**/SKILL.md, grouped by bucket.",
    ),
    h.p.class("notice").children(
      "This catalog is generated data from site/src/generated/skills.json. Update it with pnpm dev catalog --write; pnpm check fails when it drifts from skill source.",
    ),
    h.p.class("notice").children(
      "Catalog entries list shipped skills; generated data also includes deprecatedCount.",
    ),
    ...buckets.map((bucket) => {
      const bucketSkills = skills.filter((skill) => skill.bucket === bucket);
      return h.section
        .key(bucket)
        .attr("id", `bucket-${bucket}`)
        .attr("data-bucket", bucket)
        .children(
          h.h2(`${bucket} (${bucketSkills.length} skill${bucketSkills.length === 1 ? "" : "s"})`),
          h.div.class("skill-list").children(
            bucketSkills.map((skill) =>
              h.article
                .key(skill.id)
                .class("skill-card")
                .attr("data-skill-id", skill.id)
                .children(
                  h.h3(h.code(skill.id)),
                  h.p.class("skill-meta").children(
                    "Invocation: ",
                    h.code(skill.invocation),
                  ),
                  h.p(skill.description),
                  h.p.class("skill-source").children(
                    "Source: ",
                    h.a
                      .class("github-source-link")
                      .attr("href", githubDocUrl(skill.path))
                      .attr("data-umami-event", "outbound-source")
                      .attr("data-umami-event-skill", skill.id)
                      .attr(
                        "aria-label",
                        `View ${skill.path} source on GitHub`,
                      )
                      .children(GitHubIcon(h), " ", skill.path),
                  ),
                ),
            ),
          ),
        );
    }),
  );
}
