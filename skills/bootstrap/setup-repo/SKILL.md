---
name: setup-repo
description: Set up a repo for agent work, including issue tracker config, tracker labels, an AGENTS.md pointer, a repo release contract, and GitHub CLI prerequisites.
disable-model-invocation: true
---

# Set up a repo

Configure the target repo's agent setup without installing tools, logging in, or pushing anything automatically. The scripts take `--root <repo-root>` because they run from this skill's directory. Pass the absolute path of the repo being set up.

## 1. Inspect the target repo

Read:

- `AGENTS.md`, if it exists.
- `docs/agents/issue-tracker.md` path status, if it exists, only after confirming it resolves to its expected path under the repo root with no symlink redirect even in-repo; do not read or display a redirected config.
- `git remote -v` and the current branch.
- The target repo root path.

If the remote is not GitHub and there is no tracker config, stop and tell the user only the GitHub adapter exists today. Do not write a GitHub config for a GitLab or other remote without asking.

## 2. Check GitHub CLI prerequisites

Run from this skill's directory:

```bash
node scripts/check-github.mjs --root <repo-root>
```

Read the JSON result: `ok`, `version`, `minVersion`, `versionOk`, `authOk`, `remediation`, and `detail`.

If `ok` is false, show the remediation steps to the user and stop. Never install `gh`, run `gh auth login`, or set a token yourself.

## 3. Write or validate the tracker config

If `docs/agents/issue-tracker.md` already exists, first verify it resolves to its expected path under the repo root with no symlink redirect even in-repo; if redirected or unreadable, do not read or display it, and report blocking remediation requiring the user to remove the redirect. Otherwise show the user the current config and ask before replacing it. Only pass `--force` after the user agrees. Check that its labels include `blocked` and all seven stage keys: `stage-plan`, `stage-spec`, `stage-implement`, `stage-review`, `stage-validate`, `stage-release`, and `stage-follow-up`, and that it contains the `## Ticket body` section with all seven required body headings: `## Problem`, `## Intended outcome`, `## Evidence or reproduction`, `## Constraints and done criteria`, `## Source artifact`, `## Manual QA`, and `## Follow-up`. If required keys or sections are missing, report each missing config key as blocking remediation and each missing ticket-body section as blocking remediation, and offer the refresh path: after user approval, run `init-tracker.mjs --root <repo-root> --update` to preserve existing frontmatter and custom labels while updating the ticket body contract. Do not replace the config without approval; `--force` remains only for replacing a config with the default template.

To write the default GitHub config, run:

```bash
node scripts/init-tracker.mjs --root <repo-root>
```

This writes `docs/agents/issue-tracker.md` with provider `github`, CLI `gh`, minimum version, and default labels including ticket stage labels and `blocked`.

## 4. Add the AGENTS.md pointer

Run after the tracker config exists:

```bash
node scripts/init-agents.mjs --root <repo-root>
```

This creates `AGENTS.md` when it is missing, or preserves existing content and adds an `## Agent skills` section linking `docs/agents/issue-tracker.md`. If `AGENTS.md` already references `docs/agents/issue-tracker.md`, the script leaves it unchanged. Read the JSON result: `ok`, `action`, `path`, and `pointer`.

## Ensure worktree ignore

After the AGENTS.md pointer exists, run from this skill's directory:

```bash
node scripts/ensure-gitignore.mjs --root <repo-root>
```

Read the JSON result fields `ok/action/path/entry/root/remediation`. The script appends the root-only gitignore entry for the worktree root (default `/.worktrees/`, or the `Worktree root:` override in `AGENTS.md`) when it is not already ignored and reports `action` as `appended`, `unchanged`, or `error`. If `ok` is false, stop with the JSON `remediation` and do not claim setup is ready. Include the action in the final report.

## 6. Write the repo release contract

Release behavior depends on the repo. Inspect its deploy and publish configuration, docs, scripts, workflows, environments, feature flags, and observability before writing anything. When the release path is clear, create or update `docs/agents/release.md` with:

```markdown
# Release Contract

- **Release action:** merge, deploy, publish, or other outward path.
- **Environments:**
- **Commands:**
- **Feature flags and rollout:**
- **Rollback path:**
- **Observability and health signals:**
- **Post-release checks and success signals:**
- **Follow-up window:**
```

If the repo has no release path yet or a required detail is unknown, leave a clearly marked `Unknown` and tell the user what is missing. Do not invent deploy commands or credentials.

## 7. Verify required tracker labels

Downstream SDLC stages use configured labels including `stage:plan`, `stage:spec`, `stage:implement`, `stage:review`, `stage:validate`, `stage:release`, `stage:follow-up`, and `blocked`. Create or change labels only after telling the user and getting approval. Preview which configured labels are missing and which required config keys are absent from the tracker config:

```bash
node scripts/ensure-labels.mjs --root <repo-root>
```

Read `missing`, `missingConfigKeys`, and `missingConfigSections` from the JSON result. With user approval, create only the missing labels:

```bash
node scripts/ensure-labels.mjs --root <repo-root> --apply
```

Existing labels are left alone. The script never uses `--force` and never overwrites label colors or descriptions. If `missingConfigKeys` or `missingConfigSections` is non-empty, the config is incomplete and setup is not ready: report the exact missing config keys or sections and missing labels as blocking remediation, and provide the approved refresh path from step 3. Even with an old config, the script treats required labels as desired state. If any required stage or `blocked` label remains missing, setup is not ready: report the exact missing labels as blocking remediation.

## 8. Report

Summarize:

- Whether `gh` is installed, meets the minimum version, and is authenticated.
- Whether the tracker config was created, left alone, or replaced.
- Whether the `AGENTS.md` pointer was created, updated, or left unchanged.
- The worktree ignore action (`appended`, `unchanged`, or blocking `error` with remediation).
- Whether `docs/agents/release.md` was created, updated, or needs details from the user.
- Which required tracker labels exist, were created with approval, or are still missing and blocking work.
- Any remediation steps still needed from the user.

Do not commit, push, or create issues unless the user asks.

## Done when

- `gh` check result is `ok: true`.
- `docs/agents/issue-tracker.md` exists and parses as tracker config with every required label key including `blocked` and all seven stage keys, and contains the `## Ticket body` section with `## Problem`, `## Intended outcome`, `## Evidence or reproduction`, `## Constraints and done criteria`, `## Source artifact`, `## Manual QA`, and `## Follow-up`; otherwise missing keys or sections are reported as blocking remediation with the approved refresh path.
- `AGENTS.md` exists and references `docs/agents/issue-tracker.md`.
- The worktree root ignore entry exists or `ensure-gitignore.mjs` reports a blocking remediation.
- `docs/agents/release.md` exists with the repo release path and follow-up window, or clearly marked unknowns are reported.
- All configured stage labels and `blocked` exist, or missing labels are reported as blocking remediation requiring approval to create.
- The user has the check result and any remediation still needed.

The optional `no-ticket` label is optional for old configs and sync creates it from defaults when absent.
