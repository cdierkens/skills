# Config

`audit-ui` reads optional config from `docs/agents/ui-audit.md` in the target repository or from a repository-relative path passed with `--config`.

Config is YAML frontmatter with `schemaVersion: 1`, strict keys, and unique keys. Unknown keys, wrong types, empty entries, absolute paths, traversal segments, and symlinks invalidate the whole config; no partial config fields are used.

## Example

```markdown
---
schemaVersion: 1
sources:
  - "src/**/*.{ts,tsx,js,jsx,vue}"
primitives:
  paths:
    - "src/components/**/*.{tsx,vue}"
  imports:
    - "@app/ui"
    - "./shared/ui"
stories:
  - "src/components/**/*.stories.{ts,tsx}"
ignore:
  - "**/*.test.*"
states:
  - loading
  - empty
  - error
  - disabled
  - pending
guardrails:
  - type-assertions
  - try-catch
---
```

## Keys

- `sources`: repo-relative glob patterns for source files. Default `**/*.{ts,tsx,js,jsx,vue}`.
- `stories`: repo-relative glob patterns for story files. Default includes `.stories.` and `.story.` files with `.ts`, `.tsx`, `.js`, or `.jsx`.
- `ignore`: repo-relative glob patterns ignored during scanning.
- `states`: story state keywords. Defaults to `loading`, `empty`, `error`, `disabled`, `pending`.
- `guardrails`: enabled guardrail rules from `type-assertions` and `try-catch`. Each rule runs only when its token is present; an empty list disables both.
- `primitives.paths`: repo-relative globs for primitive component files. Required for `primitives`, `stories`, and `overrides`.
- `primitives.imports`: module specifiers counted as primitive imports. Allowed forms are package names and scoped packages with optional subpaths, dot-relative specifiers starting with `./`, and project-relative specifiers starting with a tilde followed by a slash. Entries with whitespace, NUL, backslashes, leading `/`, bare `.` or `..`, or traversal segments are rejected. Required for `primitive-imports`.

## Behavior

- Default ignore globs skip node_modules, .git, .worktrees, dist, build, coverage, .next, .nuxt, .output, and site/dist.
- Missing default config sets `config` to `not_run` with remediation `missing docs/agents/ui-audit.md. Add docs/agents/ui-audit.md to enable primitive, story, and override checks.`, runs generic checks, marks primitive-dependent checks `not_run`, and returns `partial`.
- Invalid default config sets `config` to `fail`, records one `ui/config` medium finding, runs generic checks, marks primitive-dependent checks `not_run`, and returns `partial`.
- Missing-field evidence uses `<field> missing: <reason>. Add or fix docs/agents/ui-audit.md.` with reason `not configured`, `missing config file`, or `invalid config file`.
- Explicit `--config` path errors set `config` to `not_run` and block before reading. Explicit content errors set `config` to `fail` and add one `ui/config` medium finding. Both block before scanning, set all other checks `not_run` with evidence `blocked scan: <blockedReason>`, and set scan metrics to zero.
- With `--write`, blocked explicit-config results write draft audit and blocked report only when output containment is safe. Without `--write`, no artifacts are written.
- Blocked reason precedence: `root-missing-or-unreadable`, then `config-path-unsafe`, then `config-content-invalid`, then `output-containment-failed`, then `artifact-suffix-exhausted`, then `artifact-write-failed`.

## Containment and error outcomes

- Default config must resolve to `docs/agents/ui-audit.md` under the root with no symlink redirect; redirect, non-regular file, or read failure is invalid default config content and returns `partial` with one `ui/config` finding.
- Explicit `--config` must be repo-relative inside the root with no absolute path, `..` segment, symlink redirect, or non-regular target; path errors set `config` to `not_run` and block, while readable content errors set `config` to `fail` and block.
- Both explicit-config block cases write draft audit and blocked report only with `--write` and safe output containment; without `--write` no artifacts are written. All non-config checks are `not_run` with evidence `blocked scan: <blockedReason>` and scan metrics are zero.
- Blocked reasons and precedence: `root-missing-or-unreadable`, `config-path-unsafe`, `config-content-invalid`, `output-containment-failed`, `artifact-suffix-exhausted`, `artifact-write-failed`.
