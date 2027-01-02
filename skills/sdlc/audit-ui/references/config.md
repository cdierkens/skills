# Config

`audit-ui` reads optional config from `docs/agents/ui-audit.md` in the target repository or from a repository-relative path passed with `--config`.

Config is YAML frontmatter with `schemaVersion: 1`, strict keys, and unique keys. Validation is whole-config: any malformed YAML, missing delimiter, wrong version, unknown key, wrong type, or invalid entry rejects the entire config and no partial fields are used. Unknown top-level or `primitives` keys report the fixed error `unknown config key` without echoing the rejected key name or any secret value. Malformed YAML frontmatter reports the fixed error `invalid config YAML: malformed frontmatter` and never echoes YAML parser messages, alias names, anchor names, or token text.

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

Path and glob entries (`sources`, `stories`, `ignore`, `primitives.paths`) must be non-empty trimmed strings with no NUL. They reject absolute paths, dot segments (`.` or `..`), backslashes, empty segments, and entries longer than 1024 characters, so valid paths and glob patterns longer than 256 characters are accepted up to that 1024-character limit. Module entries (`primitives.imports`) accept package names and scoped packages with optional subpaths, dot-relative specifiers starting with `./`, and project-relative specifiers starting with a tilde followed by a slash. For the dot-relative and tilde-prefix forms the leading prefix is a marker, not a checked segment. Entries with whitespace, NUL, backslashes, a leading `/`, bare `.` or `..`, empty segments, or traversal segments are rejected. Valid examples include `./shared`, a tilde-prefix path to `components`, `@scope/ui`, and `pkg/subpath`.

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
- Output directory creation failures for `docs/audits` and `docs/reports` after containment resolution map to `artifact-write-failed`; containment and symlink redirect failures still map to `output-containment-failed`.
- Blocked reason precedence: `root-missing-or-unreadable`, then `config-path-unsafe`, then `config-content-invalid`, then `output-containment-failed`, then `artifact-suffix-exhausted`, then `artifact-write-failed`. The first applicable reason wins.

## Supported syntax

The scanner is parse-only and static. It parses `.ts`, `.tsx`, `.js`, and `.jsx` with the TypeScript compiler API `createSourceFile` using `ScriptKind.TS`, `TSX`, `JS`, and `JSX`, and Vue script blocks with the same API using the block `lang` mapping absent/`js` to `JS`, `jsx` to `JSX`, `ts` to `TS`, and `tsx` to `TSX`. `.ts` is non-JSX; `.tsx`, `.jsx`, and `.js` are JSX-capable. Vue files parse with `@vue/compiler-sfc` `parse` using a `@vue/compiler-dom` parser wrapper and a unique per-call synthetic filename so compiler-sfc parse caching cannot skip block classification. No Program, type checker, module resolution, emit, transpile, template code generation, precompile, preprocessor, or target command runs.

Supported Vue template languages are absent or `html`; supported Vue script languages are absent, `js`, `jsx`, `ts`, and `tsx`. Top-level blocks with a `src` attribute are not followed and record a skipped-src evidence gap and assumption. Vue style and custom blocks are out of scope; style block content is not scanned for CSS variables. Vue raw controls and template style metrics come only from template AST nodes; Vue script blocks, including JSX script blocks, contribute imports, props, assertions, and try blocks only.

Parse errors and unsupported Vue blocks aggregate into exactly one `ui/evidence-gap` medium finding per file. Parse errors only use summary `ui/evidence-gap: Unparseable source at <rel>; evidence is incomplete. Fix the syntax and rerun.` and evidence `path=<rel>; kind=parse; count=<n>; line=<line>`. Unsupported or skipped-src blocks only use summary `ui/evidence-gap: Unsupported block at <rel>; evidence is incomplete. Remove or convert the block and rerun.` and evidence `path=<rel>; kind=unsupported; count=<n>; line=<line>`. Both together use one combined finding with summary `ui/evidence-gap: Unparseable source and unsupported blocks at <rel>; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.` and evidence `path=<rel>; kind=parse+unsupported; count=<n>; line=<line>`. Parse errors, parser exceptions, unsupported blocks, or skipped `src` blocks fail the `evidence` check with exact evidence `skipped symlinks=<n>; unreadable=<n>; parse errors=<n>; unsupported blocks=<n>` and produce `partial`/`revise`; parser error text and source snippets are never emitted.

Imports count default, value named (excluding `type` specifiers), and namespace bindings on value import declarations; type-only declarations are skipped, while `import type from "@app/ui"` and `import type, { Button }` count as bindings. Type assertions count `AsExpression` nodes excluding `as const`; `satisfies`, non-null `!`, and angle-bracket assertions are not counted, and import/export aliases are not expressions. Try blocks count `TryStatement` nodes. Vue local prop types resolve only within the same script block; unresolved named types record the existing assumption. Repeated `defineProps<Name>()` references to one local type contribute members once per script block; inline object, runtime object, and array forms contribute per call.

Static class and style values are string literals, no-substitution template literals, JSX brace expressions around those, static `style={{ ... }}` object literals with static property values, and Vue bound expressions that are static string or object literals. Dynamic class expressions, ternary style expressions, substituted template literals, and dynamic style values contribute zero color and arbitrary-value metrics; a style occurrence still counts one inline style. Vue `<style vars>` blocks record a parse error at the block start line; a Vue file with no top-level template, script, or scriptSetup records a parse error at line 1; duplicate block and functional template errors keep their located lines. Glob patterns support `**/`, `**`, `*`, `?`, and non-nested simple `{a,b}` alternatives through bundled `minimatch` 11.0.18 with `dot: true`, `noext: true`, `nonegate: true`, `nocomment: true`, `preserveMultipleSlashes: true`, `braceExpandMax: 64`, and `maxGlobstarRecursion: 200`; bracket characters, brace ranges, nested/single/empty braces, all five extglob prefixes including `?(` and `*(`, backslashes, leading `!`, and leading `#` match literally; patterns are capped at 1024 characters (longer config glob entries are invalid entries and direct calls return false), paths at 4096 characters, normalized patterns at 2048 characters, simple brace alternatives at 64, and normalized length times alternatives at 65536, with over-cap patterns returning no match; on the pinned `**/a/` repeated shape, 200 and 201 non-adjacent globstars match while 202 through 204 return no match and 205 exceeds the pattern cap; configured patterns construct one `Minimatch` per configured pattern per scan and reuse it across files, while `matchesUiGlob` compiles on demand.

## Artifact writes

Sequential `--write` runs write each artifact through an exclusive no-follow temporary file and atomic rename, choose the next free numeric suffix for both paths, and never overwrite prior snapshots. No `.locks` directory or lock files are created or read, and existing `.locks` entries are ignored and left untouched. Concurrent `--write` runs are a non-goal in v1 and are not serialized, so callers must not run them against the same repository at once.

The retained suffix loop inspects audit then report paths; when an audit destination is an existing regular file it advances to the next suffix without inspecting that suffix's report destination, so an unselected report destination symlink at an occupied suffix is left untouched. A destination symlink considered for the selected suffix blocks with `output-containment-failed`. Directory containment and symlink redirects map to `output-containment-failed`; directory creation and artifact write failures after containment map to `artifact-write-failed`; suffix exhaustion maps to `artifact-suffix-exhausted`. Blocked containment, destination, or suffix-exhaustion results create no output directories or files; `docs/audits` and `docs/reports` are created only after a suffix pair is selected.
