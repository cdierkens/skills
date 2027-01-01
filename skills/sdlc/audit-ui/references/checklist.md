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
9. `evidence`: fail when a supported source or story file is unreadable or an escaping symlink would have entered the scan.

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

## Static limits and recovery

The scanner uses a bounded single-pass lexical scanner, not a full TypeScript or Vue AST. Comments, strings, template literals, JSX text, and JSX/template tags are tracked by explicit states; only actual opening-tag attributes in class and style contexts are counted. Supported static class and style values are static quoted strings, brace-wrapped string literals, template literals without `${...}` substitution, and static `style={{ ... }}` object literals. Dynamic class expressions, ternary style expressions, and substituted template literals count zero for color and arbitrary-value metrics while style still counts one inline occurrence. Vue style blocks are out of scope. SFC script blocks cover imports, props, and guardrails; template blocks cover raw controls, classes, and styles. Story matching compares component basenames case-insensitively, with `index` using its parent directory name; duplicate component names collapse to one component and increment `ui.duplicate_component_names`.

Malformed or unsupported syntax ends the affected construct at its semicolon, newline, closing quote, or balanced-brace terminator and records no guessed nested metrics; scanning resumes at the next terminator, and unclosed quotes or braces end the file scan safely. Glob matching supports `**/`, `**`, `*`, `?`, and non-nested `{a,b}` alternatives with bounded linear-time matching and no path length cap beyond valid path grammar. Config unknown top-level or `primitives` keys report the fixed text `unknown config key` without echoing key names or secret values.

## Lock recovery

Artifact writes are serialized with non-canonical lock files at `docs/audits/.locks/${today}-ui-${slug}.md.lock` and `docs/reports/.locks/audit-ui-${today}-ui-${slug}.report.json.lock` holding JSON `{pid, createdUtc}`. Locks are acquired with exclusive `wx` no-follow handles in audit-then-report order before suffix selection and released on success or failure. `.locks` directories and lock entries follow output containment; symlink redirects and lock symlinks block with `output-containment-failed`. Valid locks are stale after one hour by file mtime; malformed, empty, or partial locks are stale after 60 seconds by mtime. The next run removes stale locks before acquiring and stale locks never become canonical artifacts. Live contention retries every 100 ms for up to 5 seconds; exhaustion and non-`AlreadyExists` create, content-write, read, and stale-remove failures block with `artifact-write-failed`.

## Outcomes

- `pass`/`proceed`: all required checks evaluated, even with low or medium findings.
- `partial`/`revise`: default config missing or invalid, any non-blocked `not_run` check, or evidence failure.
- `blocked`/`escalate`: missing or unreadable root, explicit config path or content error, unsafe output containment, suffix exhaustion, or write failure.

`uncertainty.calibration` is always `uncalibrated`; levels are low for pass, medium for partial, high for blocked. `humanReview.required` is true for partial or blocked results and false for complete pass results with only low or medium findings. Calibration stays uncalibrated until documented outcome records exist.

## Formulas, exclusions, and report defaults

- `ui.story_coverage = Math.round(story_components / components * 100)` and `ui.state_coverage = Math.round(present_state_pairs / (components * states.length) * 100)`; both are 0 when the denominator is 0.
- Component names are case-insensitive; `index` files use their parent directory name; duplicate names collapse to one component and increment `ui.duplicate_component_names`.
- Type assertion counting excludes `as const`, alias tokens in import and export specifier lists, and namespace imports; exported initializer assertions count. Try blocks match `try` followed by a block.
- Default sources: `**/*.{ts,tsx,js,jsx,vue}`. Default stories: `.stories.` and `.story.` with `.ts`, `.tsx`, `.js`, or `.jsx`. Default states: `loading`, `empty`, `error`, `disabled`, `pending`. Default guardrails: `type-assertions` and `try-catch`.
- Blocked reasons: `root-missing-or-unreadable`, `config-path-unsafe`, `config-content-invalid`, `output-containment-failed`, `artifact-suffix-exhausted`, `artifact-write-failed`, in that precedence order. Blocked no-scan check evidence is `blocked scan: <blockedReason>`.
- Report path: `docs/reports/audit-ui-YYYY-MM-DD-ui-<slug>.report.json`; audit path: `docs/audits/YYYY-MM-DD-ui-<slug>.md`. Report fields: `schemaVersion`, `skill`, `skillVersion`, `subject`, `outcome`, `recommendation`, `checks`, `findings`, `assumptions`, `openQuestions`, `uncertainty`, `humanReview`, `metrics`.
