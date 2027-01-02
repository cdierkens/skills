# Checklist

## Check ids

1. `inventory`: scan ran; reports file, source, primitive, story, unreadable, and symlink counts.
2. `config`: valid loaded config, missing default config, invalid default config, or blocked explicit config.
3. `primitives`: raw interactive controls outside primitive paths; requires `primitives.paths`.
4. `primitive-imports`: import bindings from configured `primitives.imports`; requires `primitives.imports`.
5. `stories`: story and state coverage; requires `primitives.paths`.
6. `tokens`: color literals, arbitrary bracketed classes, inline styles; runs with defaults.
7. `overrides`: primitive prop surface; requires `primitives.paths`.
8. `guardrails`: type assertions and raw try blocks; runs with defaults.
9. `evidence`: fail when a supported source or story file is unreadable, an escaping symlink would have entered the scan, a source or story file has parser parse errors or a parser exception, or a Vue file has unsupported-language or skipped-src blocks.

A check is `pass` when evaluated, including when drift findings exist. `fail` is only for config or evidence validation failure. `not_run` means required config or sources are missing. Evidence names counts, paths, missing fields, or `blocked scan: <blockedReason>`.

## Metrics

- Inventory: `ui.files_scanned`, `ui.source_files`, `ui.primitive_files`, `ui.stories`, `ui.unreadable_files`, `ui.symlinks_skipped`.
- Primitive reuse: `ui.raw_controls`, `ui.primitive_imports`, `ui.primitive_import_files`.
- Stories: `ui.components`, `ui.duplicate_component_names`, `ui.story_components`, `ui.ambiguous_story_components`, `ui.unmatched_stories`, `ui.story_coverage`, `ui.state_coverage`.
- Tokens: `ui.raw_color_literals`, `ui.arbitrary_value_classes`, `ui.inline_styles`, `ui.style_drift_total`.
- Overrides: `ui.primitive_boolean_props`, `ui.primitive_override_props`, `ui.primitive_class_escape_hatches`.
- Guardrails: `ui.type_assertions`, `ui.try_catch_blocks`, `ui.guardrail_violations_total`.
- Report: `ui.checks_total`, `ui.checks_failed`, `ui.checks_not_run`, `ui.findings_total`, `ui.findings_high_critical`, `ui.findings_medium`, `ui.findings_low`.

When a check is `not_run`, its associated metrics are 0. For blocked no-scan results all scan metrics are 0; output, suffix, and write failures retain completed scan metrics and check rows.

## Finding rules

Rule ids are exact summary prefixes `<rule-id>: `. Rules and severities:

- medium: `ui/config`, `ui/evidence-gap`, `ui/raw-control`, `ui/token-color`, `ui/arbitrary-value`, `ui/inline-style`, `ui/type-assertion`, `ui/try-catch`.
- low: `ui/missing-story`, `ui/missing-state`, `ui/override-prop`, `ui/class-escape-hatch`.

Evidence cites paths, line numbers, rule ids in summary prefixes, and counts only. Never copy source snippets or secret values. Findings sort by rule order, location path, line, then summary; ids are assigned F1, F2, and so on.

## Static limits and parser semantics

The scanner is parse-only and static. It uses the TypeScript compiler API `createSourceFile` for TS, TSX, JS, JSX, and Vue script blocks, and `@vue/compiler-sfc` `parse` with a `@vue/compiler-dom` parser wrapper for Vue SFC blocks, template AST, and collected errors. No Program, type checker, module resolution, emit, transpile, template code generation, preprocessor, or target command runs. `.ts` is non-JSX; `.tsx`, `.jsx`, and `.js` are JSX-capable. Vue template languages accepted are absent or `html`; Vue script languages accepted are absent, `js`, `jsx`, `ts`, and `tsx`; top-level `src` blocks are skipped with assumptions. Vue style and custom blocks are out of scope. Style block content is not scanned for CSS variables. Vue raw controls and template style metrics come only from template AST; Vue script blocks contribute imports, props, assertions, and try blocks only.

Type assertions count `AsExpression` nodes excluding `as const`; `satisfies`, non-null `!`, and angle-bracket assertions are not counted. Try blocks count `TryStatement`. Vue local prop types resolve only within the same script block; repeated `defineProps<Name>()` references to one local type contribute members once per block, while inline object, runtime object, and array forms contribute per call. Static class and style values are string literals, no-substitution template literals, JSX brace expressions around those, static `style={{ ... }}` object literals, and Vue bound static string or object expressions. Dynamic class expressions, ternary style expressions, substituted template literals, and dynamic style values count zero for color and arbitrary-value metrics while style still counts one inline occurrence.

Parse errors and unsupported Vue blocks aggregate into exactly one `ui/evidence-gap` medium finding per file. Parse errors only use summary `ui/evidence-gap: Unparseable source at <rel>; evidence is incomplete. Fix the syntax and rerun.` and evidence `path=<rel>; kind=parse; count=<n>; line=<line>`. Unsupported or skipped-src blocks only use summary `ui/evidence-gap: Unsupported block at <rel>; evidence is incomplete. Remove or convert the block and rerun.` and evidence `path=<rel>; kind=unsupported; count=<n>; line=<line>`. Both together use one combined finding with summary `ui/evidence-gap: Unparseable source and unsupported blocks at <rel>; evidence is incomplete. Fix the syntax and unsupported blocks and rerun.` and evidence `path=<rel>; kind=parse+unsupported; count=<n>; line=<line>`. Parse errors, parser exceptions, unsupported blocks, or skipped `src` blocks fail the `evidence` check with exact evidence `skipped symlinks=<n>; unreadable=<n>; parse errors=<n>; unsupported blocks=<n>` and produce `partial`/`revise`; parser error text and source snippets are never emitted. Glob matching supports `**/`, `**`, `*`, `?`, and non-nested simple `{a,b}` alternatives through bundled `minimatch` 11.0.18 with literal brackets, brace ranges, nested/single/empty braces, all five extglob prefixes including `?(` and `*(`, backslashes, leading `!`, and leading `#`, dotfile matching, preserved multiple slashes, `braceExpandMax: 64`, and `maxGlobstarRecursion: 200`; pattern length 1024, path length 4096, normalized length 2048, brace alternatives 64, and normalized-times-alternatives 65536 are hard caps with deterministic config-invalid or no-match behavior, the pinned `**/a/` shape matches 200 and 201 non-adjacent globstars while 202 through 204 return no match and 205 exceeds the pattern cap, one `Minimatch` per configured pattern per scan, and on-demand `matchesUiGlob` compilation. Config unknown top-level or `primitives` keys report the fixed text `unknown config key` without echoing key names or secret values, and malformed YAML reports the fixed text `invalid config YAML: malformed frontmatter`.

## Artifact writes

Sequential `--write` runs write each artifact through an exclusive no-follow temporary file and atomic rename, choose the next free numeric suffix for both paths, and never overwrite prior snapshots. No `.locks` directory or lock files are created or read, and existing `.locks` entries are ignored and left untouched. Concurrent `--write` runs are a non-goal in v1 and are not serialized, so callers must not run them against the same repository at once.

The retained suffix loop inspects audit then report paths; when an audit destination is an existing regular file it advances to the next suffix without inspecting that suffix's report destination, so an unselected report destination symlink at an occupied suffix is left untouched. A destination symlink considered for the selected suffix blocks with `output-containment-failed`. Directory containment and symlink redirects map to `output-containment-failed`; directory creation and artifact write failures after containment map to `artifact-write-failed`; suffix exhaustion maps to `artifact-suffix-exhausted`. Blocked containment, destination, or suffix-exhaustion results create no output directories or files; output directories are created only after a suffix pair is selected.

## Outcomes

- `pass`/`proceed`: all required checks evaluated, even with low or medium findings.
- `partial`/`revise`: default config missing or invalid, any non-blocked `not_run` check, or evidence failure.
- `blocked`/`escalate`: missing or unreadable root, explicit config path or content error, unsafe output containment, suffix exhaustion, or write failure.

`uncertainty.calibration` is always `uncalibrated`; levels are low for pass, medium for partial, high for blocked. `humanReview.required` is true for partial or blocked results and false for complete pass results with only low or medium findings. Calibration stays uncalibrated until documented outcome records exist.

## Formulas, exclusions, and report defaults

- `ui.story_coverage = Math.round(story_components / components * 100)` and `ui.state_coverage = Math.round(present_state_pairs / (components * states.length) * 100)`; both are 0 when the denominator is 0.
- Component names are case-insensitive; `index` files use their parent directory name; duplicate names collapse to one component and increment `ui.duplicate_component_names`.
- Type assertions count `AsExpression` nodes excluding `as const`; `satisfies`, non-null `!`, and angle-bracket assertions are not counted; import/export aliases are not expressions. Try blocks count `TryStatement` nodes.
- Default sources: `**/*.{ts,tsx,js,jsx,vue}`. Default stories: `.stories.` and `.story.` with `.ts`, `.tsx`, `.js`, or `.jsx`. Default states: `loading`, `empty`, `error`, `disabled`, `pending`. Default guardrails: `type-assertions` and `try-catch`.
- Blocked reasons: `root-missing-or-unreadable`, `config-path-unsafe`, `config-content-invalid`, `output-containment-failed`, `artifact-suffix-exhausted`, `artifact-write-failed`, in that precedence order. Blocked no-scan check evidence is `blocked scan: <blockedReason>`.
- Report path: `docs/reports/audit-ui-YYYY-MM-DD-ui-<slug>.report.json`; audit path: `docs/audits/YYYY-MM-DD-ui-<slug>.md`. Report fields: `schemaVersion`, `skill`, `skillVersion`, `subject`, `outcome`, `recommendation`, `checks`, `findings`, `assumptions`, `openQuestions`, `uncertainty`, `humanReview`, `metrics`.
