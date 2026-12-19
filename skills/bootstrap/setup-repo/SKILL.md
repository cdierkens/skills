---
name: setup-repo
description: Set up a repo for agent work, including issue tracker config, tracker labels, an AGENTS.md pointer, and GitHub CLI prerequisites.
disable-model-invocation: true
---

# Set up a repo

Configure the target repo's agent setup without installing tools, logging in, or pushing anything automatically. The scripts take `--root <repo-root>` because they run from this skill's directory. Pass the absolute path of the repo being set up.

## 1. Inspect the target repo

Read:

- `AGENTS.md`, if it exists.
- `docs/agents/issue-tracker.md`, if it exists.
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

## 3. Write the tracker config

If `docs/agents/issue-tracker.md` already exists, show the user the current config and ask before replacing it. Only pass `--force` after the user agrees.

To write the default GitHub config, run:

```bash
node scripts/init-tracker.mjs --root <repo-root>
```

This writes `docs/agents/issue-tracker.md` with provider `github`, CLI `gh`, minimum version, and labels `bug`, `idea`, and `skill`.

## 4. Add the AGENTS.md pointer

Run after the tracker config exists:

```bash
node scripts/init-agents.mjs --root <repo-root>
```

This creates `AGENTS.md` when it is missing, or preserves existing content and adds an `## Agent skills` section linking `docs/agents/issue-tracker.md`. If `AGENTS.md` already references `docs/agents/issue-tracker.md`, the script leaves it unchanged. Read the JSON result: `ok`, `action`, `path`, and `pointer`.

## 5. Set up tracker labels when asked

Do not create or change labels unless the user asks. To preview which configured labels are missing, run:

```bash
node scripts/ensure-labels.mjs --root <repo-root>
```

To create only the missing labels, run:

```bash
node scripts/ensure-labels.mjs --root <repo-root> --apply
```

Existing labels are left alone. The script never uses `--force` and never overwrites label colors or descriptions.

## 6. Report

Summarize:

- Whether `gh` is installed, meets the minimum version, and is authenticated.
- Whether the tracker config was created, left alone, or replaced.
- Whether the `AGENTS.md` pointer was created, updated, or left unchanged.
- Which tracker labels exist, were created, or are still missing.
- Any remediation steps still needed from the user.

Do not commit, push, or create issues unless the user asks.

## Done when

- `gh` check result is `ok: true`.
- `docs/agents/issue-tracker.md` exists and parses as tracker config.
- `AGENTS.md` exists and references `docs/agents/issue-tracker.md`.
- Tracker labels were left alone, or the labels the user asked for were created.
- The user has the check result and any remediation still needed.
