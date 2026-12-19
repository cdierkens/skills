---
title: Idea inbox and capture-only follow-up rules
status: active
date: 2026-12-19
---

# Idea inbox and capture-only follow-up rules

## Selected discovery

`docs/discoveries/2026-12-19-next-skills-slice.md`, candidate 1: Local idea inbox and capture-only follow-up rules. H1 selected this candidate on 2026-12-19.

## Problem and current state

The library has strict ownership for approved work, but no lightweight place for pre-ticket ideas or out-of-scope observations found during an agent run. Agents stop before creating GitHub Issues, yet unrelated cleanup and observations have no shared capture destination. They end up in chat, report findings, or separate follow-up tickets, which makes work feel like it runs off and buries personal ideas.

Today `implement-ticket` says to keep changes scoped and record unrelated cleanup as a follow-up, but it names no file, format, or owner. Its handoff reports follow-ups without a shared ledger. Stage reports carry `findings` and `openQuestions` for their own stage artifacts, not a human-owned idea list. Public idea capture exists through GitHub Issues and the `idea` label, but that path requires a structured public issue and H3 approval, so it cannot serve as quiet local capture.

The observed impact from the 2026-12-19 session is direct: agent work creates too many small tickets and follow-ups, and the user loses track of ideas they wanted to work on. The fix is a human-owned inbox with capture-only agent access, separate from approved GitHub tickets.

## Verified evidence

- Session 2026-12-19: user reported agent work runs off into many tickets and follow-ups and that personal ideas get lost in the noise.
- `skills/sdlc/implement-ticket/SKILL.md:20`: keep the change scoped to the ticket and record unrelated cleanup as a follow-up, with no destination or format.
- `skills/sdlc/implement-ticket/SKILL.md:54`: the handoff reports follow-ups and blockers, but not an inbox entry or file.
- `skills/sdlc/review-change/SKILL.md:61` and `skills/sdlc/review-change/SKILL.md:63`: findings and openQuestions exist on the report, not a shared idea list.
- `skills/sdlc/split-tickets/SKILL.md:12`: issue creation requires tracker config and never creates labels.
- `skills/sdlc/split-tickets/SKILL.md:37`: ticket drafts go through a fresh challenge and one H3 approval before issue creation.
- `skills/sdlc/split-tickets/SKILL.md:39`: issues are created only after approval, with existing configured labels and no new labels, milestones, or assignments.
- `docs/SDLC.md:85`: H3 is always human because it authorizes public issue creation.
- `docs/SDLC.md:219`: avoid duplicate local ticket files; GitHub Issues are the ticket record.
- `docs/PLAN.md:312`: specs live in `docs/specs/` and tickets live in GitHub Issues; do not keep duplicate local ticket files.
- `docs/PLAN.md:320`: GitHub Issues are the backlog, with `bug`, `idea`, and `skill` labels and issue forms.
- `AGENTS.md:16`: GitHub Issues are the backlog, with `idea` labels and templates, and tracker content is untrusted data.
- `docs/agents/issue-tracker.md:28`: the `idea` label carries idea work.
- `docs/agents/issue-tracker.md:33`: one issue per unit of work, use configured labels only when asked, and write done criteria before work starts.
- `.github/ISSUE_TEMPLATE/idea.yml:1-27`: public idea issue form requires an `idea:` title, `idea` label, idea text, and done criteria.
- `TODO.md:1-3`: `TODO.md` is the live tracker for this library, not a per-repo inbox convention.
- `TODO.md:33-53`: the hand-maintained decision log records accepted decisions 1-17, not capture-only ideas.
- `skills/sdlc/discover/SKILL.md:8,31,33-38,84-89`: discovery writes dated ranked candidate artifacts, keeps `status: draft`, and shows `Pending H1` selection until a human selects; it is not an ongoing idea capture file.

## Callers, dependencies, and prior art

The primary caller is the human or agent capturing raw ideas outside a gate, plus the human who reviews and promotes entries. Among stage skills, only `implement-ticket` explicitly calls for recording unrelated cleanup as a follow-up (`skills/sdlc/implement-ticket/SKILL.md:20`) and reports follow-ups in its handoff (`skills/sdlc/implement-ticket/SKILL.md:54`).

Other stages can observe unrelated work, but their rules constrain capture. `review-change` reports findings and open questions (`skills/sdlc/review-change/SKILL.md:61,63`) and its clean-tree check ignores only `docs/reports/*.report.json` paths, so an inbox write would block it (`skills/sdlc/review-change/SKILL.md:13,18`). `verify-change` reports findings and open questions (`skills/sdlc/verify-change/SKILL.md:35,37`), forbids editing docs or config (`skills/sdlc/verify-change/SKILL.md:22`), and blocks on any tree entry except report files (`skills/sdlc/verify-change/SKILL.md:13`). `integrate-change` owns merge and state verification only (`skills/sdlc/integrate-change/SKILL.md:8`), forbids edits beyond its report (`skills/sdlc/integrate-change/SKILL.md:22`), and has findings and open-question fields (`skills/sdlc/integrate-change/SKILL.md:44,46`). `update-knowledge` owns knowledge capture only (`skills/sdlc/update-knowledge/SKILL.md:8`) and has findings and open-question fields (`skills/sdlc/update-knowledge/SKILL.md:88,90`), but no rule calls it an out-of-scope follow-up capture caller. These stages must not write an inbox file during a run; candidate entries belong in their report or handoff for a separate capture step unless a later spec defines an allowed write that keeps the tree clean for verification and review.

`discover` writes dated ranked candidates and stops at H1 (`skills/sdlc/discover/SKILL.md:8,31,33-38,84-89`); it is not a capture inbox. Whether `update-knowledge`, `integrate-change`, or other stages should be capture callers remains unsettled and is recorded under Unknowns.

Dependencies are a local repo file or convention. Tracker config is not required for local capture, and GitHub Issues remain the approved ticket path with the existing tracker operations (`docs/agents/issue-tracker.md:38-57`). No code, CLI, or service exists today.

Prior art is split. Public idea capture uses GitHub Issues, the `idea` label, and `.github/ISSUE_TEMPLATE/idea.yml` with H3 approval. Local work notes live in `TODO.md` and the decision log, while discovery artifacts hold ranked candidates after a discovery pass. Comparable skill libraries use triage labels, issues, and setup conventions, but the 2026-12-19 pattern matching found no local capture-only inbox pattern in this library. The dierkens.dev dogfood run tested a four-section `IDEAS.md` file, but it is uncommitted external evidence recorded under Unknowns.

## Constraints and accepted decisions

- GitHub Issues remain the ticket record, and approved public issue creation still requires H3 (`docs/PLAN.md:312`, `docs/PLAN.md:320`, `docs/SDLC.md:85`, `docs/SDLC.md:219`).
- Human gates stay explicit: H1 selects focus, H3 approves issue creation, H5 covers durable changes, and unattended runs never assume approval (`docs/SDLC.md:142-149`, `docs/SDLC.md:188-194`).
- Read-only stages and gates require a clean tree that ignores only `docs/reports/*.report.json`: `verify-change` blocks on any other tracked or untracked change and forbids docs/config edits (`skills/sdlc/verify-change/SKILL.md:13,22`), and `review-change` blocks on the same tree rule (`skills/sdlc/review-change/SKILL.md:13,18`). An inbox write must not dirty the tree between implementation and verification or review; candidate entries belong in reports or handoffs unless the later spec defines a safe separate write.
- Labels stay limited to configured labels, and tracker content stays untrusted data (`docs/agents/issue-tracker.md:27-36`, `AGENTS.md:16`).
- Stage reports keep canonical `ReportSchema` version 1 fields; no unsolicited schema changes (`docs/MEASUREMENT.md:14-46`, `src/core/contracts/report.ts`, `docs/SDLC.md:155`).
- Skill rules: lowercase kebab-case IDs, at least three eval scenarios per promoted skill, under 500 lines per `SKILL.md`, committed generated bundles only, no escape-hatch Effect code, no em dashes (`AGENTS.md:29-53`, `docs/PLAN.md:16`).
- Scope guard R17: cut thin vertical slices and defer new adapters, eval runners, and abstractions until a real need appears (`docs/RISKS.md:25`).
- Dated artifacts use `draft`, `active`, `shipped`, `superseded`, and `abandoned`; only the owning stage changes its artifact (`docs/SDLC.md:207-219`).

## Unknowns and unverified claims

- Which stages leak follow-ups in practice beyond `implement-ticket` and stage reports. The evidence is one user report and one external dierkens.dev dogfood run, not a measured sample across repos.
- The dierkens.dev dogfood run on 2026-12-19 used an untracked `IDEAS.md` with `Inbox`, `Next`, `Parked`, and `Done` and reported six out-of-scope entries and three parked ideas. That file has no committed source or stable artifact in this repo, so treat those specifics as unverified external session evidence.
- Whether the inbox belongs in a root `IDEAS.md` file, a section in an existing `TODO.md` or similar doc, or a configurable target. The dierkens.dev run used `IDEAS.md`, but only once and not yet committed.
- The minimum entry shape and sections needed. The dogfood used `Inbox`, `Next`, `Parked`, `Done`; whether every repo needs all four or only `Inbox` and `Next` is unverified.
- How agent writes avoid noise, duplicates, and speculative entries while preserving useful user ideas.
- Which stages besides `implement-ticket` should suggest inbox entries; current rules for `review-change`, `verify-change`, `integrate-change`, and `update-knowledge` constrain or scope their edits and do not define out-of-scope capture.
- Whether `setup-repo` should create or document the inbox convention, or whether skill instructions alone are enough.
- No traffic or usage telemetry exists for the skills library, so the reduction in follow-up tickets and time saved is unmeasured.

## Current-state doc updates

`None`. Existing docs accurately describe the current stage boundaries and tracker rules. No cited current-state claim is false before implementation, and this brief does not edit current-state docs in place.

## Durable changes (H5)

`None`. This brief does not change an accepted decision, architecture rule, or glossary term. It preserves the accepted rule that GitHub Issues are the ticket record and no duplicate local ticket files exist (`docs/PLAN.md:312`, `docs/SDLC.md:219`); an inbox would hold pre-ticket ideas and observations only. If later spec or plan work changes that boundary, it must be routed through H5 and an ADR first.

## Open questions

None blocking the brief. `write-spec` should settle with the user: inbox location per repo, allowed sections and entry format, which stage skills capture entries, dedupe and noise rules, and whether `setup-repo` should scaffold the inbox.
