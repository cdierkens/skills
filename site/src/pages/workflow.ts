import { Html } from "effect/ui/html";

import { githubDocUrl } from "../config";

const stages = [
  {
    name: "1. Discover and capture",
    output: "Ranked discovery in docs/discoveries and backlog tickets with problem, outcome, evidence, constraints, done criteria, links, manual QA, and follow-up checklists.",
    owner: "discover or direct ticket",
    stop: "You select candidates or ask for tickets for all of them.",
  },
  {
    name: "2. Plan",
    output: "Behavior and systems plan from design-tree grilling rounds, with task-surface planning lenses for UI, API, and data, GLOSSARY.md terms, and qualifying ADRs written during the session.",
    owner: "write-plan",
    stop: "You approve the plan after a fresh confidence check.",
  },
  {
    name: "3. Spec",
    output: "Mechanical code-change plan with concrete touchpoints, interfaces, data shapes, exact test cases, and verification commands.",
    owner: "write-spec",
    stop: "You approve the spec separately before any code.",
  },
  {
    name: "4. Implement",
    output: "Failing tests from the spec first, then minimum code and local commits.",
    owner: "implement-ticket",
    stop: "None unless blocked or the spec conflicts with code.",
  },
  {
    name: "5. Multi-lens review",
    output: "Four default fresh-context lenses hand findings to a judge that sets severity from confidence and impact.",
    owner: "review-change",
    stop: "Escalation for blocked, low confidence, high-impact ambiguity, or the 3-round cap.",
  },
  {
    name: "6. Other validation",
    output: "Commands, acceptance and end-to-end tests, migration dry runs, criteria evidence, and manual QA asks in the ticket.",
    owner: "verify-change",
    stop: "Manual QA or escalated validation gap.",
  },
  {
    name: "7. Release",
    output: "Release-readiness check against docs/agents/release.md, then merge, deploy or publish, and flag actions.",
    owner: "release-change",
    stop: "You approve the release after readiness passes.",
  },
  {
    name: "8. Production follow-up",
    output: "Health and success signals checked for the stated window, rollout and flag cleanup tracked, production issues linked, ticket closed.",
    owner: "production-follow-up",
    stop: "Production decisions or explicit risk acceptance.",
  },
] as const;

export function WorkflowPage<M>(h: Html.H<M>) {
  return h.div(
    h.h1("Workflow and gates"),
    h.p.class("lede").children(
      "Delivery is a chain of stages that moves one ticket from discovery to production follow-up. Adversarial checks run in fresh context, confidence gates automatic progression, and human stops sit at judgment and authority points.",
    ),
    h.figure.class("workflow-strip").children(
      h.img.attrs({
        alt: "SDLC workflow strip: eight stages in a row, numbered 1 to 8: Discover, Plan, Spec, Implement, Review, Validate, Release, Follow-up. A review revision loop returns from Review to Implement and caps at 3 rounds. Blocked or low-confidence checks at any stage escalate to the human.",
        src: "/diagrams/workflow-strip.svg",
      }),
      h.figcaption(
        "Eight stages from Discover to Follow-up. Review can send a ticket back to Implement up to 3 times; blocked or low-confidence checks escalate to the human.",
      ),
    ),
    h.section.children(
      h.h2("Stages"),
      h.div.class("table-wrap").children(
        h.table(
          h.thead(h.tr(h.th("Stage"), h.th("Skill"), h.th("Output"), h.th("Human stop"))),
          h.tbody(
            stages.map((stage) =>
              h.tr.key(stage.name).children(
                h.td(stage.name),
                h.td(stage.owner),
                h.td(stage.output),
                h.td(stage.stop),
              ),
            ),
          ),
        ),
      ),
    ),
    h.section.children(
      h.h2("How work moves"),
      h.p(
        "Tickets are the unit of work, status, and gate record. Each ticket hosts a hidden stage record managed through pnpm dev sdlc status, check, and record. The record carries stage, approvals, gates, waivers, evidence hashes, heads, worktree state, follow-up due, and completion; the readable ticket body keeps problem, intended outcome, evidence, constraints, done criteria, manual QA checklist, follow-up checklist, decision overviews, and report links. Plan and spec live in repo docs and structured reports live under docs/reports/.",
      ),
      h.p(
        "Stage labels mirror the stage record; the stage record is authoritative state. Use the sdlc command to update the record and labels. Labels are stage:plan, stage:spec, stage:implement, stage:review, stage:validate, stage:release, stage:follow-up, and blocked when escalated. Backlog tickets carry no stage label until pulled into planning. The read-only route-sdlc skill reads status JSON and names the next stage skill: plan to write-spec, spec to implement-ticket, implement to review-change, review to verify-change, validate and release to release-change, and follow-up to production-follow-up, stopping for the human on blocked, overdue, malformed, or missing-record cases.",
      ),
      h.p(
        "Open tickets with a configured stage label and no stage record produce legacy warnings; backlog tickets with no stage label, including ones carrying only non-stage labels such as skill, do not warn. Registered worktrees outside main warn unless referenced by an active, open, incomplete record. The PR gate runs pnpm dev sdlc check --pr <number> and requires one current-repo ticket reference (#<number> or a current-repo issue URL; qualified other-repo references and URLs are rejected) or the no-ticket label, release-stage evidence, a passing or waived release-readiness gate, recorded release approval, and reviewed and validated heads equal to the PR head or differing only by an evidence-only docs/reports/ commit delta.",
      ),
      h.p(
        "Planning is a behavior and systems thinking session. The agent maps decisions as a design tree, asks the frontier in numbered rounds with recommended answers, looks up facts itself, and waits between rounds. Settled glossary terms and qualifying ADRs are written during the session with in-round human confirmation. Product, scope, behavior, and hard-to-reverse tradeoffs go to you; routine reversible choices are recorded in the plan. Planning lenses for UI, API, and data inspect existing primitives, contracts, and schemas with paths and turn missing shared pieces into early slices; None with a reason records that no lens applies.",
      ),
      h.p(
        "The spec is mechanical. It stops and sends behavior or scope gaps back to planning instead of deciding them. Implementation writes failing tests from the spec first, then minimum code to pass them.",
      ),
    ),
    h.section.children(
      h.h2("Multi-lens review and validation"),
      h.p(
        "Multi-lens review runs four default lenses in fresh context: behavior and plan conformance, architecture and maintainability, tests and edge cases, and security and data safety. Extra risk lenses are added when needed. A judge dedupes findings, rejects weak ones with reasons, assigns final severity from confidence and impact, and returns one verdict and confidence. High confidence with high impact blocks; high confidence with lower impact goes to fix; low confidence with high impact escalates for audit; low confidence with low impact is advisory. Accepted findings route through the spec before implementation and the fix loop caps at 3 rounds.",
      ),
      h.p(
        "Accepted findings create a new dated revision with Supersedes pointing at the prior active spec; the active spec body stays immutable and only its status metadata changes to superseded after the revision passes.",
      ),
      h.p(
        "Other validation observes the built result against acceptance criteria. It runs required commands, acceptance and end-to-end tests, migration dry runs, and manual QA asks recorded in the ticket. Review reads the diff; validation proves behavior.",
      ),
    ),
    h.section.children(
      h.h2("Release and production follow-up"),
      h.p(
        "Release reads the repo contract in docs/agents/release.md for the deploy or publish command, environments, flags, rollback, observability, post-release checks, and follow-up window. A fresh release-readiness check uses caller key ticket-<n> and subject Release readiness for ticket #<n>, covers migrations and data changes, config and secrets, flags and rollout, rollback, observability, and release notes, and is recorded with release approval and a future follow-up due timestamp. Plan and spec artifacts stay valid when their frontmatter status is active or shipped because the recorded hash excludes the mutable status line. After explicit release approval the release skill performs merge, deploy or publish, and flag actions, records release completion with heads.cleanup and a pre-merge verification timestamp while branch objects exist, then cleans up the worktree with --merged-head heads.cleanup.",
      ),
      h.p(
        "Production follow-up verifies success and health signals for the stated window or verifies expected behavior for non-deployed work, tracks rollout and flag cleanup in the ticket, opens linked tickets for production issues, and closes the ticket when follow-up passes or the human explicitly accepts the risk. Follow-up reports stay local under docs/reports/ and are validated by recorded SHA-256. After ticket closure readback, completed follow-up records the completion timestamp; fresh clones and machines after branch cleanup pass post-merge checks using the recorded pre-merge verification timestamp and release commit ancestry instead of old commit objects.",
      ),
      h.p(
        "Pull requests reference current-repo tickets without closing keywords; only production-follow-up closes a ticket after follow-up passes or the human explicitly accepts remaining risk, and it must verify CLOSED readback. CI runs the PR gate with full git history and read-only contents, issues, and pull-requests permissions.",
      ),
    ),
    h.section.children(
      h.h2("Across every stage"),
      h.p(
        "Periodic architecture audits run audit-architecture beside the stage chain: static read-only evidence across correctness, readability, architecture, security, and performance, cross-project comparison, a fresh challenge check, and a human-selected improvement backlog that becomes backlog tickets only after selection.",
      ),
      h.p(
        "Adversarial checks run at plan, spec, review/diff, release readiness, and periodic architecture audits. Each returns pass, revise, or blocked plus confidence with tested evidence, risks, missing audits, and what would raise confidence. Pass with confidence at or above threshold (default 80) allows automatic progression. Revise loops automatically up to 3 fix-and-check rounds. Blocked checks, low confidence, missing audits, and product, scope, behavior, or hard-to-reverse decisions escalate to the human.",
      ),
      h.p(
        "Every human gate and escalation leads with a self-contained, one-screen decision overview: the situation, what the artifact does with named causes and decisions, the tradeoffs and risks, the recommendation and options with their costs, what the check covered, an explicit read-depth line saying whether at-a-glance is enough or which sections to open, the consequences, and artifact-first links, ending with the exact question and reply choices.",
      ),
      h.p(
        "Every stage emits a structured report with outcome, checks, findings, severity, confidence, missing audits, and human review triggers. Confidence is uncalibrated until outcome data exists.",
      ),
      h.p(
        "See ",
        h.a.attr("href", githubDocUrl("docs/SDLC.md")).children("docs/SDLC.md"),
        ", ",
        h.a
          .attr("href", githubDocUrl("docs/adr/0019-personal-sdlc-with-grilling-lenses-and-confidence.md"))
          .children("ADR 0019: Personal SDLC with grilling, lenses, and confidence"),
        ", ",
        h.a
          .attr("href", githubDocUrl("docs/adr/0022-substantive-decision-overviews.md"))
          .children("ADR 0022: Substantive decision overviews at human gates"),
        ", and ",
        h.a
          .attr("href", githubDocUrl("docs/adr/0020-no-auto-close-on-merge-and-required-stage-labels.md"))
          .children("ADR 0020: No auto-close on merge and required stage labels"),
        " for the complete policy.",
      ),
    ),
  );
}
