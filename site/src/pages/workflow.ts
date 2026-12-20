import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";

const gates = [
  {
    gate: "H1",
    where: "After discovery on the Full route",
    why: "Choose the next thing to work on.",
  },
  {
    gate: "H2",
    where: "After spec on the Full route",
    why: "Approve problem, scope, and success criteria.",
  },
  {
    gate: "H3",
    where: "Before Full-route ticket creation",
    why: "Approve plan, slices, dependencies, and public issue creation.",
  },
  {
    gate: "H4",
    where: "Before merge, deploy, or release on every route",
    why: "Authorize hard-to-reverse actions.",
  },
  {
    gate: "H5",
    where: "After document or knowledge updates that change durable decisions on any route",
    why: "Approve durable decisions and glossary changes.",
  },
] as const;

export function WorkflowPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Workflow and gates"),
    h.p.class("lede").children(
      "Delivery is a chain of small stages. Each stage owns one artifact, an independent adversarial check tries to break that artifact, and human gates sit at decisions that need authority or priority.",
    ),
    h.section.children(
      h.h2("Quick and Full routes"),
      h.pre(
        h.code(
          "Quick: implement -> verify -> review -> integrate\nFull:  discover -> document -> spec -> plan -> split-tickets -> implement -> verify -> review -> integrate -> update knowledge",
        ),
      ),
      h.p(
        "Clear, low-risk, reversible changes use the Quick route: implement directly from the issue or request, verify, run a fresh review, then one H4 decision before merge; no discovery, brief, spec, plan, or ticket artifacts.",
      ),
      h.p(
        "The Full route keeps the complete chain for unclear direction, multiple slices, higher risk, cross-repo work, or durable decisions.",
      ),
      h.p(
        "Implementation requests authorize a local short-lived branch, worktree use per declared preference, and local commits without separate permission prompts. Branch creation and local commits are operational steps, not human gates.",
      ),
    ),
    h.section.children(
      h.h2("Escalation triggers"),
      h.p("Escalate from Quick to Full and record why when any of these appears:"),
      h.ul(
        h.li("Intent, acceptance criteria, or product behavior becomes unclear and needs a human choice."),
        h.li("Work spans multiple slices, tickets, repos, or public contracts."),
        h.li("Risk is high or critical, or the change touches auth, payments, security, production data, destructive actions, or public writes."),
        h.li("The change alters an accepted decision, architecture rule, glossary term, or ADR, which stops for H5."),
        h.li("Review finds design or scope problems larger than the quick change."),
        h.li("The user asks for a spec, plan, or ticket breakdown."),
      ),
    ),
    h.section.children(
      h.h2("Human gates"),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(h.tr(h.th("Gate"), h.th("Where"), h.th("Why"))),
          h.tbody(
            gates.map((item) =>
              h.tr.key(item.gate).children(
                h.td(item.gate),
                h.td(item.where),
                h.td(item.why),
              ),
            ),
          ),
        ),
      ),
      h.p(
        "Gates are risk-based. Quick work skips discovery and planning gates. Hard blockers, irreversible or high-risk changes, public ticket creation, and durable decisions need a human. H4 always requires explicit approval on every route.",
      ),
    ),
    h.section.children(
      h.h2("Artifact challenges, verification, and review"),
      h.p(
        "challenge-artifact runs an independent adversarial check on discovery, brief, spec, plan, ticket drafts, and knowledge updates before their gates. It returns only evidence-backed findings and never authorizes external side effects.",
      ),
      h.p(
        "After implementation, verify-change runs deterministic repository checks and maps each acceptance criterion to pass, fail, or not_run evidence. review-change then runs a fresh-context adversarial code review against the ticket, spec, plan, and verification report. Implementation is challenged in review-change after verification on every route.",
      ),
    ),
    h.section.children(
      h.h2("Reports and evidence"),
      h.p(
        "Every handoff carries a structured report with evidence, findings, assumptions, open questions, uncertainty, calibration state, and a gate input. Reports follow ReportSchema version 1 and use namespaced metrics where a stage needs them.",
      ),
      h.p(
        "Evidence before confidence: record objective signals first, such as commands run, checks passed, files covered, and findings with locations. Uncertainty is uncalibrated unless outcome data backs a specific skill version, model, and harness; numeric probabilities require documented calibration records.",
      ),
      h.p(
        "Reports with humanReview.required true need a human to resolve or explicitly waive the listed reasons. Unattended runs never assume consent.",
      ),
      h.p(
        "See ",
        h.a.attr("href", githubDocUrl("docs/SDLC.md")).children("docs/SDLC.md"),
        " and ",
        h.a
          .attr("href", githubDocUrl("docs/adr/0018-right-sized-routes-and-operational-authority.md"))
          .children("ADR 0018: Right-sized routes and operational authority"),
        " for the complete current policy.",
      ),
    ),
  );
}
