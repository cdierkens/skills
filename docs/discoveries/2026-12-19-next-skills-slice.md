---
title: Next highest-impact slice for the skills library
status: active
date: 2026-12-19
---

# Next highest-impact slice for the skills library

## Goal and constraints

Find the next unit of work that most improves real use of the skills library: reliable discovery in real harnesses, less agent overhead and ticket sprawl, and a library that stays usable as it grows.

The user reported on 2026-12-19 that agent work tends to run off into many tickets and follow-ups, and that personal ideas get lost in the noise. A dogfood run on `dierkens.dev` is starting to test an idea inbox and capture-only follow-up rule before it is codified here.

Constraints: keep slices small and reversible, respect R17 scope limits, leave open PRs to their owners, and do not create issues or implementation changes from this discovery. Open pull requests at discovery time are #10 `feat/setup-repo-agents-pointer`, #11 `feat/limited-comments`, #12 `feat/audit-skills`, and #2 Renovate config. Those are in progress and excluded from the candidate ranking.

## Signals observed

- `gh issue list --state open` returned no issues. The live repository work lives in `TODO.md`, `docs/RISKS.md`, `docs/SDLC.md` gaps, and accepted ADRs. `docs/PLAN.md:320` and `docs/agents/issue-tracker.md` define GitHub Issues as the backlog, with `idea`, `bug`, and `skill` labels and issue forms. That is public, H3-gated ticket capture, not a private capture-only inbox.
- Observed baseline: `main` at `deece42` on 2026-12-19 after PR #13. `pnpm check` and CI passed; 14 skills and 14 eval scenario files validate.
- The library has 14 `SKILL.md` files totaling 1,255 lines, 17 ADRs, and 1,053 lines across `README.md`, `AGENTS.md`, `TODO.md`, and top-level `docs/*.md`.
- `docs/RISKS.md` keeps R11 (context sprawl) and R12 (ADR/doc accumulation) open. `docs/SDLC.md:244-245` leaves report contract copies and artifact indexing open.
- R16 (harness discovery) is open. Before `pnpm dev link`, `~/.claude/skills` and `~/.agents/skills` contained no library links. After linking, this OpenCode session exposed the model-invoked skills. On this machine `claude`, `opencode`, `copilot`, and `gemini` CLIs are installed; `codex` and `cursor` are missing and `~/.codex` is absent.
- R18 reports that the current `gh` token has broad scopes for agent side effects.
- Session evidence from 2026-12-19: the user's main reported pain is that agent work creates too many small tickets and follow-ups and personal ideas become hard to track. The skills library has H3 and stage ownership rules, but no local inbox or capture-only destination for out-of-scope findings.
- Three skill slices are already in flight in open PRs: setup-repo AGENTS.md pointer, limited comments, and audit skill. They cover related backlog items and should not be re-ranked as new work.

## Pattern matching

Product category and user job: public, harness-neutral agent skill libraries that help a developer install, author, and run agent workflows in real repos.

- `https://github.com/anthropics/skills` (accessed 2026-12-19; selected as the official spec and reference library). The raw README shows official skill examples, the Agent Skills specification, a skill template, plugin marketplace install, and a license. The repository file `skills/skill-creator/SKILL.md` (accessed 2026-12-19) documents creating and evaluating skills with test prompts, benchmarks, and description optimization. Table stakes: a folder with `SKILL.md`, `name`, and `description`; supporting scripts and references; a published spec and template; many examples; a license. What works: official spec and template, marketplace install, and a documented skill evaluation loop. Gaps here: no public plugin or marketplace install, fewer examples, and no description-optimization tool. Do not copy: a sprawling demo gallery or upload and API packaging that personal use does not need. Differentiation: typed Effect tooling plus evidence and measurement contracts.
- `https://github.com/obra/superpowers` (accessed 2026-12-19; selected as the closest complete SDLC skill suite). The raw README shows composable SDLC skills for brainstorming, planning, worktrees, TDD, code review, and finishing a branch; an auto-trigger bootstrap; install paths across Claude Code, Codex, Cursor, Gemini CLI, Copilot CLI, OpenCode, and more; a Quorum eval harness; a diagnosing-superpowers flow that inspects session evidence; and telemetry opt-out notes. Table stakes: workflow skills, TDD and review loops, multi-harness install. What works: broad harness installation, workflow diagnostics from session evidence, and a skill eval harness. Gaps here: only local symlink install, no skill-misfire diagnosis, and no public harness matrix in this repo. Do not copy: a mandatory auto-trigger bootstrap, long autonomous methodology, or bundled visual telemetry. Differentiation: small stage-owned skills, explicit H1 to H5 gates, evidence reports, and independent challenges.
- `https://github.com/mattpocock/skills` (accessed 2026-12-19; selected as the closest small composable engineering and productivity skill set with a clear invocation model). The raw README shows small composable skills, an explicit user-invoked versus model-invoked split, plugin and skills.sh install, a per-repo setup skill, glossary and ADR conventions, issue tracker setup, and triage and retro workflows. Table stakes: clear invocation model, per-repo setup, domain docs, and install guidance. What works: explicit invocation split, per-repo setup, and shared glossary and decision docs. Gaps here: hand-maintained catalog and invocation cues, and no recurring workflow-friction diagnosis skill beyond the SDLC stages. Do not copy: a broad workflow suite or dual plugin and skills.sh install choices that duplicate skills in one environment. Differentiation: typed Effect scripts, report schema, adversarial checks, and H5 gates.
- `https://github.com/vercel-labs/skills` (accessed 2026-12-19; selected as the ecosystem distribution and install benchmark). The raw README shows CLI commands `find`, `add`, `use`, `check`, `update`, `remove`, and `init`; support for OpenCode, Claude Code, Codex, Cursor, and 74 more agents; `skills-lock.json` v2 with computed content hashes; and telemetry opt-out. Table stakes: discover, install, update, remove, lockfile, and multi-agent install. What works: clear install and update commands, content-hash lockfile, and broad harness support. Gaps here: no public install path, plugin manifest, lockfile, or version pinning yet. Do not copy: default-on telemetry or a sprawling 79-agent support matrix before real users need it. Differentiation: an opinionated personal SDLC library with evidence reports, measurement, and knowledge maintenance rather than a generic registry.

Cross-comparable table stakes: a standard `SKILL.md` folder with YAML name and description, optional supporting files and scripts, discoverable naming and buckets, validation, examples and README, install instructions, and a license. Cross-comparable non-example: large mandatory workflow bootstraps, default-on telemetry, and broad installer targets before demand. These findings support candidate 2 (multi-harness install and trigger parity), candidate 4 (skill catalog and entry points), and the deferred public install path. They do not change the top ranking because the current goal is personal library reliability, not public distribution.

Pages not audited: only the four raw README files above and the anthropics `skills/skill-creator/SKILL.md` repository file were reviewed on 2026-12-19. The live skills.sh directory, other individual skill files, issue trackers, help centers, pricing or auth pages, and login-gated or script-rendered pages were skipped.

## Candidates

### 1. Local idea inbox and capture-only follow-up rules

- **Outcome:** one human-owned local inbox per repo holds raw ideas and agent observations as one-line entries. Agents may append to Inbox but cannot promote items, create follow-up tickets, or chase unrelated findings. Human selection stays at H1 and approved tickets stay at H3.
- **Evidence:** Session 2026-12-19 user report; `skills/sdlc/implement-ticket/SKILL.md` constrains scope but gives no destination for out-of-scope findings; `skills/sdlc/split-tickets/SKILL.md:39` creates issues only after H3 and never creates labels; no inbox convention or file exists under `docs/` or `skills/`. Existing prior art is public GitHub idea capture: `.github/ISSUE_TEMPLATE/idea.yml`, `docs/agents/issue-tracker.md` `idea` label, `docs/PLAN.md:320`, and `skills/bootstrap/setup-repo/SKILL.md:43`. That flow requires an issue creation side effect and H3 approval, so it cannot serve as a quiet local inbox for raw ideas or agent follow-ups without adding to the ticket pile.
- **Impact:** high. Directly addresses the reported loss of track and ticket sprawl across every repo using the skills.
- **Confidence:** medium. The behavior pain is direct user evidence; the exact minimal rule needs the `dierkens.dev` dogfood run to confirm where leaks happen.
- **Effort:** small to medium. Likely a convention plus small updates to the relevant stage skills, fixtures, and evals; no new service.
- **Risk:** low. A bad wording choice could add inbox noise or skip capturing genuine issues, caught by dogfood use and scenario checks.
- **Reversibility:** reversible. Documentation and skill instruction changes are easy to replace.
- **Unknowns:** which stages leak the most follow-ups in practice; whether `TODO.md`/`IDEAS.md` should be separate or unified in repos that already have a TODO; how the local inbox relates to the public GitHub `idea` issues and H3 approval flow.
- **What would change the ranking:** if the dogfood run shows H3 and existing stage boundaries already prevent ticket sprawl, lower this or keep only the idea inbox. If agents create unapproved issues or branches in real use, raise it.

### 2. Harness discovery checks and trigger smoke tests

- **Outcome:** documented, repeatable checks prove two separate things: deterministic link and discovery behavior for installed skills, and model-backed skill trigger behavior in active harnesses. Record tested CLI versions, auth prerequisites, and a fallback for harnesses that are unavailable.
- **Evidence:** `docs/RISKS.md:24` R16 open; `TODO.md:127`; `docs/PLAN.md:244-249` harness compatibility claims; session evidence that linking was required before this OpenCode session loaded the skills; CLI availability on 2026-12-19: `claude`, `opencode`, `copilot`, and `gemini` installed, `codex` and `cursor` missing, `~/.codex` absent.
- **Impact:** high. If a harness does not discover or trigger the skills, every other library improvement is unusable in that harness.
- **Confidence:** medium. OpenCode discovery worked after linking in this session; other harnesses and user-invoked skill visibility are not verified.
- **Effort:** medium. Deterministic link and listing checks are small. Model-backed trigger checks need per-harness auth, non-interactive invocation, and probably paid model calls; Codex needs install or auth first.
- **Risk:** medium. Missing CLIs, auth, or model access can block an unattended run; deterministic checks can pass while trigger behavior stays unverified.
- **Reversibility:** reversible.
- **Unknowns:** whether symlinks and `disable-model-invocation` behave the same across Claude Code, Copilot, Gemini CLI, and OpenCode; whether Codex should be installed for this test; what auth and cost each trigger run requires; whether one sample skill per harness is enough evidence.
- **What would change the ranking:** a failed discovery or trigger in an active harness raises this to the top. If active harnesses already work and model-backed runs are too costly now, do the deterministic checks first and defer trigger tests.

### 3. Narrow and document the agent `gh` token

- **Outcome:** agents use a narrowly scoped token or documented credential path for the tracker operations they need, reducing the blast radius of side-effectful or prompt-injected actions.
- **Evidence:** `docs/RISKS.md:26` R18 open; `TODO.md:128`; `docs/agents/issue-tracker.md` relies on authenticated `gh`. Side effects are split across skills: `skills/sdlc/split-tickets/SKILL.md:39` creates approved issues using existing configured labels and never creates labels; `skills/sdlc/integrate-change/SKILL.md:28-31` merges, closes linked issues, and never creates labels or tracker config; `skills/bootstrap/setup-repo/SKILL.md:45-59` is the only label-creation path through `ensure-labels.mjs`.
- **Impact:** high risk reduction if agents run unattended against repos with write access.
- **Confidence:** medium. The risk is documented, but current token scopes and actual unattended exposure are not measured in this discovery.
- **Effort:** small to medium. Investigate required operations, choose token scopes or credential separation, update setup guidance.
- **Risk:** medium. A too-narrow token can break issue or merge flows; changing auth may interrupt other windows.
- **Reversibility:** reversible with account and config changes.
- **Unknowns:** whether personal `gh` auth is shared with day-job or other tools, and which least-privilege token modes GitHub offers for the configured operations.
- **What would change the ranking:** if unattended agents will not get write access soon, lower this; if they will, raise it above documentation work.

### 4. Pointer-first skill catalog and doc map

- **Outcome:** agents can find the right skill and doc with less loading: a generated skill catalog with one-line descriptions and TOC pointers into docs and ADRs, smallest-file navigation, and a measured baseline for context cost.
- **Evidence:** `docs/RISKS.md:19` R11 open; `TODO.md:137-138`; 14 skills, 14 eval dirs, 17 ADRs, 1,255 lines of skill instructions, and 1,053 lines of top-level docs. Existing entry points are hand-maintained pointers in `README.md` and `AGENTS.md:5-11`.
- **Impact:** medium to high. Protects trigger quality and reduces token load as the library grows.
- **Confidence:** medium. The volume is measured; the actual context cost and navigation failure rate are not measured yet.
- **Effort:** medium. Requires catalog or doc-map generation, validation, and a context-size baseline.
- **Risk:** medium. A second index can drift or add indirection if not generated and checked from source.
- **Reversibility:** reversible.
- **Unknowns:** which docs agents actually load in real sessions, and whether generated catalogs are needed before more skills arrive.
- **What would change the ranking:** real session evidence of wrong or missed skill selection raises it. If models still find skills easily, keep it smaller.

### 5. Active-decisions summary and ADR supersession links

- **Outcome:** a generated or checked active-decisions summary shows accepted decisions with links, statuses, and supersession chains, with archived ADR history kept separate. The existing `TODO.md` decision log is extended or replaced deliberately rather than duplicated.
- **Evidence:** `docs/RISKS.md:20` R12 open; `TODO.md:139-140`; 17 ADRs with accepted status; `TODO.md:33-53` holds a hand-maintained decision log for decisions 1-17, referenced from `AGENTS.md:8`, but without supersession links or generated status checks.
- **Impact:** medium. Prevents stale decisions from steering new work as ADR history grows.
- **Confidence:** medium. The need is documented and the ADR count is real; current navigation errors from stale decisions are not measured.
- **Effort:** medium. May start with metadata and links in existing ADRs plus a generated summary; compaction of old ADRs is larger.
- **Risk:** medium. Two decision summaries can drift if the TODO log and ADR statuses are not reconciled.
- **Reversibility:** reversible.
- **Unknowns:** whether the summary should generate from ADRs first and retire the TODO decision log, or extend the existing log; how much history to archive.
- **What would change the ranking:** a wrong decision taken from a stale summary raises it. If the hand-maintained log stays accurate at the current size, defer.

## Ranking

1. **Local idea inbox and capture-only follow-up rules.** Highest impact on the reported pain and small enough to test through the current dierkens.dev dogfood run. The tradeoff is deciding how it relates to existing public GitHub `idea` issues and keeping the rule light enough to use.
2. **Harness discovery checks and trigger smoke tests.** A reliability prerequisite for every other improvement. Start with deterministic link/discovery checks across available harnesses, then add model-backed trigger checks with explicit auth and cost limits.
3. **Narrow and document the agent `gh` token.** High risk reduction for write-capable agents. The tradeoff is auth work that touches the user's machine and may need coordination with other active windows.
4. **Pointer-first skill catalog and doc map.** Valuable as the library grows. Lower urgency until usage shows navigation or context problems, and larger than the first two.
5. **Active-decisions summary and ADR supersession links.** Useful before decision drift or history accumulation hurts. Start small by reconciling the existing TODO decision log with ADR metadata.

## Duplicates and already-solved work

- Issue scan passed: no open GitHub issues on `2026-12-19`. The work backlog lives in `TODO.md`, `docs/RISKS.md`, and `docs/SDLC.md`.
- Open PRs #10, #11, and #12 already implement the setup-repo AGENTS.md pointer, limited-comments, and audit-skills slices. They are excluded from new candidates.
- Renovate PR #2 is open and unrelated to these candidates.
- Candidate 1 has public prior art: the `idea` label and `.github/ISSUE_TEMPLATE/idea.yml` configured by `setup-repo`, plus `docs/PLAN.md:320` declaring GitHub Issues the backlog. It is structured issue creation gated by H3, not a private capture-only idea inbox, so it does not solve the reported ticket sprawl. The two could coexist with humans promoting inbox items into issues, or the inbox could replace local TODO lists for pre-ticket ideas.
- H3 approval before issue creation already limits public ticket creation from `split-tickets`, and `review-change` reports findings without creating issues. That partially covers ticket sprawl, but there is no inbox or capture-only rule for non-stage agents or personal ideas.
- Candidate 2 is partially tested: OpenCode exposed the linked skills in this session. No repeatable script or recorded matrix exists for the other harnesses. `claude`, `opencode`, `copilot`, and `gemini` are installed; `codex` and `cursor` are missing.
- Candidate 3 is documented as risk R18 but no narrower token or scope matrix exists yet.
- Candidate 4 has hand-maintained pointers in `README.md` and `AGENTS.md:5-11`, but no generated catalog, doc map, or context baseline.
- Candidate 5 has partial prior art in the `TODO.md:33-53` decision log (decisions 1-17). It is hand-maintained, lacks generated status and supersession links, and would be extended or replaced rather than duplicated.
- Report contract copies and artifact indexes are not candidates here because they are lower direct-impact maintenance work. See Alternatives and non-goals.
- No `evals/<id>/experiments/` directories exist yet, so an eval runner or paired experiment work is premature under R17.

## Alternatives and non-goals

- **Generated report contract copies** (`docs/SDLC.md:244`, `TODO.md:22,108`): defer until contract drift or token pressure is observed. It touches build, validation, and installed-skill reference layout.
- **Generated artifact indexes** (`docs/SDLC.md:245`, `TODO.md:22`): defer with report copies. Indexes across discoveries, briefs, specs, plans, and knowledge are useful when artifact volume grows.
- **Ticket state labels** (`TODO.md:21`, `docs/SDLC.md:242`): defer. There are no open issues, so triage pressure is not yet observed.
- **Local Markdown tracker** (`TODO.md:120`): defer until a real target repo without GitHub needs it (R17).
- **Eval runner and model experiments**: defer until real sessions generate outcome questions (R17, R19).
- **Public install path, release tags, and plugin manifests**: defer until outside users exist.
- **Vendor skill and project-level vendoring layout**: defer until a target repo needs them.
- **Periodic ADR compaction workflow**: defer beyond the smaller decision summary and supersession checks in Candidate 5.

## Assumptions and open questions

- The primary priority is reducing agent overhead and lost ideas while keeping the current stage boundaries. If job-hunting or public distribution becomes the goal, the ranking changes.
- The dierkens.dev dogfood run is expected to show which stage leaks follow-ups and whether an inbox stays clean enough to reuse.
- Harness smoke testing can start with deterministic link and discovery checks on installed harnesses, then model-backed trigger checks where auth and cost are acceptable.
- Open questions: `None` blocking ranking. H1 will choose whether the local inbox complements or replaces parts of the public GitHub `idea` flow. H1 focus selection is pending.

## Selection

H1 selected candidate 1: Local idea inbox and capture-only follow-up rules, on 2026-12-19.
