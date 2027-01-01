# Config

`audit-ui` reads optional config from `docs/agents/ui-audit.md` in the target repository or from a repository-relative path passed with `--config`.

Config is YAML frontmatter with `schemaVersion: 1`, strict keys, and unique keys. Validation is whole-config: any malformed YAML, missing delimiter, wrong version, unknown key, wrong type, or invalid entry rejects the entire config and no partial fields are used. Unknown top-level or `primitives` keys report the fixed error `unknown config key` without echoing the rejected key name or any secret value.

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

## Keys and validation

- `schemaVersion`: required literal number `1`.
- `sources`: repo-relative glob patterns for source files. Default `**/*.{ts,tsx,js,jsx,vue}`.
- `stories`: repo-relative glob patterns for story files. Default includes `.stories.` and `.story.` files with `.ts`, `.tsx`, `.js`, or `.jsx`.
- `ignore`: repo-relative glob patterns ignored during scanning.
- `states`: non-empty story state keywords without NUL. Defaults to `loading`, `empty`, `error`, `disabled`, `pending`.
- `guardrails`: enabled guardrail rules from `type-assertions` and `try-catch`. Each rule runs only when its token is present; an empty list disables both.
- `primitives.paths`: repo-relative globs for primitive component files. Required for `primitives`, `stories`, and `overrides`.
- `primitives.imports`: module specifiers counted as primitive imports. Required for `primitive-imports`.

Path and glob entries (`sources`, `stories`, `ignore`, `primitives.paths`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (`.` or `..`), backslashes, and empty segments; there is no length cap, so a valid path longer than 256 characters is accepted. Module entries (`primitives.imports`) accept package names and scoped packages with optional subpaths, dot-relative specifiers starting with `./`, and project-relative specifiers starting with a tilde followed by a slash. For the dot-relative and tilde-prefix forms the leading prefix is a marker, not a checked segment. Entries with whitespace, NUL, backslashes, a leading `/`, bare `.` or `..`, empty segments, or traversal segments are rejected. Valid examples include `./shared`, a tilde-prefix path to `components`, `@scope/ui`, and `pkg/subpath`.

Explicit `--config` paths must be repository-relative POSIX-style paths. Empty strings, absolute paths, `..` segments, backslashes, and NUL are rejected; the path must resolve inside the root with no symlink redirect to a readable regular file. Default config resolution requires `docs/agents/ui-audit.md` under the root with no symlink redirect; a symlink redirect, non-regular file, or read failure is treated as invalid default config content with first error `config path is a symlink redirect`, `config path is not a regular file`, or `config read failed: <message>`.

## Behavior

- Default ignore globs skip node_modules, .git, .worktrees, dist, build, coverage, .next, .nuxt, .output, and site/dist.
- Missing default config sets `config` to `not_run` with remediation `missing docs/agents/ui-audit.md. Add docs/agents/ui-audit.md to enable primitive, story, and override checks.`, runs generic checks, marks primitive-dependent checks `not_run`, and returns `partial`.
- Invalid default config sets `config` to `fail`, records one `ui/config` medium finding, runs generic checks, marks primitive-dependent checks `not_run`, and returns `partial`.
- Missing-field evidence uses `<field> missing: <reason>. Add or fix docs/agents/ui-audit.md.` with reason `not configured`, `missing config file`, or `invalid config file`.
- Explicit `--config` path errors set `config` to `not_run` and block before reading. Explicit content errors set `config` to `fail` and add one `ui/config` medium finding with summary `ui/config: Invalid config at <path>: <first error>. Fix <path> and rerun.` and evidence `config=<path>; error=<first error>`. Both block before scanning, set all other checks `not_run` with evidence `blocked scan: <blockedReason>`, and set scan metrics to zero.
- With `--write`, blocked explicit-config results write draft audit and blocked report only when output containment is safe. Without `--write`, no artifacts are written.

## Containment and error outcomes

- Default config must resolve to `docs/agents/ui-audit.md` under the root with no symlink redirect; redirect, non-regular file, or read failure is invalid default config content and returns `partial` with one `ui/config` finding.
- Explicit `--config` must be repo-relative inside the root with no absolute path, `..` segment, backslash, NUL, symlink redirect, or non-regular target; path errors set `config` to `not_run` and block with `config-path-unsafe`, while readable content errors set `config` to `fail` and block with `config-content-invalid`.
- Both explicit-config block cases write draft audit and blocked report only with `--write` and safe output containment; without `--write` no artifacts are written. All non-config checks are `not_run` with evidence `blocked scan: <blockedReason>` and scan metrics are zero. When output is unsafe during a config-blocked write, the config reason remains `blockedReason`, nothing is written, and human-review reasons stay those derived from the config reason.
- Blocked reason precedence: `root-missing-or-unreadable`, then `config-path-unsafe`, then `config-content-invalid`, then `output-containment-failed`, then `artifact-suffix-exhausted`, then `artifact-write-failed`. The first applicable reason wins.

## Supported syntax

The scanner uses bounded single-pass lexical scanning and a bounded glob matcher. Supported static class and style values are static quoted strings, brace-wrapped string literals, template literals without `${...}` substitution, and static `style={{ ... }}` object literals with static property values. Supported Vue prop declarations are runtime object, inline generic object, named local interface or type, `withDefaults` wrappers around `defineProps`, and array-form names. Imports with default, named, namespace, or combined default plus namespace bindings are recognized, including a binding named `from`. Type assertion counting ignores import and export specifier aliases, `export * as` clauses, `as const`, property access `.as`, and object-key `as`, while exported initializer assertions count.

Dynamic class expressions, ternary style expressions, and dynamic style values contribute zero color and arbitrary-value metrics; a style occurrence still counts one inline style. Unsupported or malformed syntax ends the affected construct at its semicolon, newline, closing quote, or balanced-brace terminator and records no guessed nested metrics; scanning resumes at the next terminator, and unclosed quotes or braces end the file scan safely. Glob patterns support `**/`, `**`, `*`, `?`, and non-nested `{a,b}` alternatives with linear-time matching.

## Lock recovery and artifact writes

Artifact writes use atomic temporary files plus rename and are serialized by non-canonical lock files at `docs/audits/.locks/${today}-ui-${slug}.md.lock` and `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock`. Locks are created with exclusive `wx` no-follow handles in audit-then-report order, written immediately with JSON `{pid, createdUtc}`, held through suffix selection and both artifact writes, and released on success or failure. Lock files and `.locks` directories follow output containment and reject symlinks with `output-containment-failed`.

A valid lock is stale after one hour by file mtime; an empty, partial, or malformed lock is stale after 60 seconds by mtime. The next run removes stale locks before acquiring and stale locks never become canonical artifacts. Live contention retries every 100 ms for up to 5 seconds, then blocks with `artifact-write-failed`; non-`AlreadyExists` create failures, content-write failures, read failures, and stale-remove failures also map to `artifact-write-failed`.
