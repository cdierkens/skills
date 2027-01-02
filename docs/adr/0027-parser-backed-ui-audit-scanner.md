# 0027 Parser-backed UI audit scanner

Status: superseded in part by [0028](0028-ui-audit-scanner-glob-matcher-dependency.md)
Date: 2027-01-01

## Context

ADR 0026 added `audit-ui` with a static, deterministic scanner for one repository. The implementation used an in-repo hand-written lexical scanner to avoid a parser dependency. Review rounds 1 through 9 found repeated lexer and recovery defects, including false positives and negatives from comments, strings, templates, JSX text, Vue blocks, generic arrows, regex literals, and quote masking. The bounded scanner redesign and later review-fix specs kept adding state to the lexical scanner. The review-5 spec challenge failed rounds 1 through 5, with round 5 returning `partial`/`revise` at confidence 64 and remaining findings F1 through F3 on line-scanner performance and correctness.

On 2027-01-01 the human chose the recommended option to pivot from the hand-written scanner to framework parsers: the TypeScript compiler API for TS, TSX, JS, and JSX, and a Vue SFC parser such as `@vue/compiler-sfc` for Vue SFC files. The parser choice is a real tradeoff because it adds parser packages to the committed skill bundle and replaces pinned lexical heuristics with parser recovery semantics. The ticket, review reports, and active and superseded plans and specs stay immutable; a new plan and spec carry the parser-backed design.

## Decision

- Use the TypeScript compiler API from the existing `typescript` devDependency in parse-only mode (`ts.createSourceFile`) for `.ts`, `.tsx`, `.js`, `.jsx`, and Vue script blocks. Do not create a Program, resolve modules, run a type checker, emit, or transpile.
- Use `@vue/compiler-sfc` for Vue SFC block and template AST parsing, including its collected SFC and template error list, with `@vue/compiler-dom`'s parser passed once as its parser wrapper to capture top-level block metadata for `src` and `lang` classification. Do not run template code generation, script compilation, style compilation, or preprocessors, and do not follow SFC `src` attributes.
- Declare `@vue/compiler-sfc` and `@vue/compiler-dom` as direct devDependencies pinned to the same 3.5.x version and bundle the parser packages and their transitive dependencies into the committed self-contained `skills/sdlc/audit-ui/scripts/audit-ui.mjs` through the existing tsdown skill-script build. The installed skill still requires only Node; target repositories are never installed into or asked to resolve parser packages.
- Keep the public CLI, config schema and validation, glob semantics, report schema, metric keys and formulas, finding rules, artifact paths and writes, blocked reasons, outcome policy, and human review rules unchanged. Parse diagnostics and unsupported Vue blocks become evidence gaps under the existing `ui/evidence-gap` rule and produce `partial` outcomes; parser error text and source snippets are never emitted.
- Remove the hand-written lexical syntax scanner, delimiter index, recovery scanners, and generic-arrow machinery. Keep linear static-value token counters, story text matching, and the bounded glob matcher, with glob tokens compiled once per pattern per scan.
- Carry the independent review round 9 fixes R9-8 (no output directory creation on blocked writes) and R9-9 (precompiled glob reuse) into the parser migration.

This refines the static measurement implementation in ADR 0026 without changing the skill contract or measurement families in that ADR.

## Consequences

- Supported TS, TSX, JS, JSX, and Vue SFC syntax is analyzed from parser ASTs instead of hand-written lexical states, removing the scanner defects that caused review rounds 1 through 9 and the review-5 spec challenge cap.
- The committed bundle grows from about 348 KB to a multi-megabyte bundle and `pnpm dev build` takes longer. Parser packages are pinned through `pnpm-lock.yaml`, and TypeScript stays on 6.x under risk R20 until `typescript-eslint` supports TypeScript 7.
- Parse-only analysis keeps the scan static, read-only, and bounded by input size and AST node count. Unexpected parser failures, including stack exhaustion on extreme nesting, are caught at the parser boundary as typed errors and reported as evidence gaps instead of crashing the scan.
- Malformed files and unsupported Vue blocks change from silent lexical recovery to an explicit partial outcome with an evidence-gap finding. Recovered metrics remain when the parser returns a usable AST or descriptor.
- Old dated plans, specs, reports, and ADR 0026 remain immutable. A new parser-backed plan and spec supersede the scanner design.
