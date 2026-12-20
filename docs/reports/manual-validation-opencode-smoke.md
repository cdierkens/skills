# Manual validation: OpenCode skill discovery and trigger smoke test

Date: 2026-12-20
Skill or command used: `pnpm dev link --check`, `pnpm dev link`, `opencode run` with `opencode-go/iceman-contributor-free`
Harness: OpenCode v2.6.6
Provider and model: `opencode-go/iceman-contributor-free`

This is a local smoke test of installed skill discovery and one model-invoked skill trigger in OpenCode. It does not change source, tests, generated files, or committed skills. R16 remains open for the other harnesses.

## Link freshness before the run

`pnpm dev link --check` exited 1 on the default targets:

```text
claude /Users/chris/.claude/skills: 15 current, 2 missing, 0 mismatched, 0 stale, 0 collisions
missing audit-skills at /Users/chris/.claude/skills/audit-skills
missing limited-comments at /Users/chris/.claude/skills/limited-comments
agents /Users/chris/.agents/skills: 15 current, 2 missing, 0 mismatched, 0 stale, 0 collisions
missing audit-skills at /Users/chris/.agents/skills/audit-skills
missing limited-comments at /Users/chris/.agents/skills/limited-comments
```

## Link refresh and verification

`pnpm dev link` exited 0:

```text
claude /Users/chris/.claude/skills: 2 linked, 0 updated, 15 unchanged, 0 removed
agents /Users/chris/.agents/skills: 2 linked, 0 updated, 15 unchanged, 0 removed
Installed 17 skill(s) into 2 target(s).
```

`pnpm dev link --check` then exited 0:

```text
claude /Users/chris/.claude/skills: 17 current, 0 missing, 0 mismatched, 0 stale, 0 collisions
agents /Users/chris/.agents/skills: 17 current, 0 missing, 0 mismatched, 0 stale, 0 collisions
```

`readlink ~/.agents/skills/limited-comments` and `readlink ~/.agents/skills/audit-skills` resolved to their shipped directories under this repository's `skills/` tree. The same links existed under `~/.claude/skills`.

## OpenCode discovery check

A fresh non-interactive OpenCode session ran:

```bash
opencode run --format json -m opencode-go/iceman-contributor-free --title "skills discovery smoke test" "<prompt>"
```

The prompt told the model not to use tools or edit files and asked only whether `limited-comments` was available and which skill ID handles cleaning up code comments. The command exited 0 with no stderr and a recorded step cost of 0. The text response confirmed that `limited-comments` was available and quoted its description:

```text
Use when writing, editing, reviewing, or cleaning up code comments. Decides when a comment earns its place and when to delete it or replace it with clearer code.
```

## OpenCode trigger check

A second fresh session ran:

```bash
opencode run --format json -m opencode-go/iceman-contributor-free --title "limited-comments trigger smoke test" "<prompt>"
```

The prompt asked OpenCode to use the `limited-comments` skill to review a comment that restates its code and to delete or keep it. The command exited 0 with no stderr and a recorded step cost of 0. The JSON event stream contained a completed `skill` tool call with input `{"id":"limited-comments"}`. The loaded skill content reported base directory `/Users/chris/.agents/skills/limited-comments`, which is the repository symlink. The final response identified `limited-comments`, recommended deleting the restating comment, and cited the rule against comments that restate code.

## Scope and limitations

- Verified in OpenCode v2.6.6 with `opencode-go/iceman-contributor-free`: model-invoked `limited-comments` discovery through `~/.agents/skills` and loading it through the `skill` tool.
- `audit-skills`, `setup-repo`, and `write-skill` have `disable-model-invocation: true`, so they are intentionally not in the model-visible skill list. Their installed symlinks were checked, but user-invoked discovery was not exercised.
- Claude Code 2.1.326 is installed, but its CLI exposes no skill-list subcommand found here, its auth expired on 2026-11-18, and `claude doctor` reports not signed in to claude.ai. It was not smoke-tested.
- The user has access only to OpenCode with `opencode-go` at this time, so Copilot CLI and Gemini CLI were not smoke-tested.
- Codex and Cursor are not installed and were not smoke-tested.
- R16 stays open for the untested harnesses. No cross-harness support claim is made from this single-harness run.
