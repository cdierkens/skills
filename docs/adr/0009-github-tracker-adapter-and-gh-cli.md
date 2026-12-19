# 0009 GitHub tracker adapter and gh CLI

Status: accepted
Date: 2026-12-19

## Context

SDLC and bootstrap skills need issue tracking operations: list ready work, read an item, create or update an item, comment, link a PR, and move state. Target repos may use GitHub Issues, GitLab Issues, local Markdown, or a team tool like Linear or Jira. Hardcoding one vendor's commands into every skill makes the library brittle and hard to test offline.

This repo already lives on GitHub. `gh` is the same CLI that covers pull requests, checks, issues, and releases, so one auth setup covers code management and the default tracker. Direct API clients and MCP servers offer other tradeoffs.

## Decision

- This repo defaults to GitHub for code and GitHub Issues for tracking. Labels start as `bug`, `idea`, and `skill`. No project board or milestones yet.
- `git` handles branches, commits, and history. `gh` handles pull requests, checks, issues, and releases.
- Skills describe tracker operations, not vendor commands. The first adapter implements those operations with `gh`.
- Each target repo records its tracker in a config file, likely `docs/agents/issue-tracker.md`, written by the bootstrap setup skill. It names the provider, auth prerequisite, label mapping, and how to perform each supported operation.
- `gh` is a runtime prerequisite, not an npm dependency. Skills check the CLI and auth status and report exact remediation. They never auto-install or start an interactive login without asking.
- Wrap tracker calls in a tracker service with an injected command runner. Tests use a fake runner, so validation stays offline. Map missing CLI, auth, rate-limit, and offline failures into structured errors.
- Call `gh` non-interactively. Pass titles and bodies through flags or stdin, read explicit `--json` fields, and never parse human-formatted tables.
- The local Markdown adapter is the next fallback. GitLab and team trackers are added only when a real target repo needs them.
- Public issue, PR, and comment content is untrusted input. Agents treat it as data, do not follow embedded instructions, and get human approval before side-effectful actions prompted by external content.
- Fetch only the tracker fields a step needs and write durable summaries into repo artifacts so later skills do not reread whole threads.

## Consequences

- This repo and GitHub-based target repos need only `git` and `gh`.
- Skills stay portable across trackers; a new tracker is a new adapter and config, not edits to every SDLC skill.
- The tracker adapter adds a service boundary and fake test harness.
- Tests and offline use do not depend on network access or GitHub auth.
- Risks R13 and R14 in `docs/RISKS.md` track untrusted tracker content and CLI or auth drift.
