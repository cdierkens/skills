# Skills Library Plan

Status: accepted 2026-12-19
Last updated: 2026-12-19

## Goal

One canonical, harness-neutral library of personal agent skills. It should be easy to install, easy to test, easy to publish, and opinionated about how Chris works. Scripts are written in TypeScript with Effect and shipped through a build step so they can be tested.

This phase decides the repo layout and tooling shape. Skill content comes after.

## What the references require

| Source | What shapes the layout |
| --- | --- |
| Anthropic skill guide and best practices | A skill is a folder with `SKILL.md`, optional `scripts/`, `references/`, and `assets/`. Frontmatter carries `name` and `description`. Keep `SKILL.md` under 500 lines, push detail one level deep into referenced files, test with evals, and prefer deterministic scripts for fragile operations. |
| OpenCode skills docs | Directory form is preferred. IDs come from the folder path, not the frontmatter name. OpenCode discovers `.opencode/skills`, `.claude/skills`, `.agents/skills`, `~/.config/opencode/skills`, `~/.claude/skills`, and `~/.agents/skills`, plus explicit `skills` config entries. It searches up to six levels below a source root and skips hidden directories and `node_modules`. Duplicate IDs resolve by source precedence, and permission rules use the ID. |
| Copilot Studio | Skills are created with a lowercase hyphenated name, a description, and Markdown instructions, or uploaded from an existing file or package. Keep the core instructions portable across authoring surfaces. |
| `mattpocock/skills` | Bucketed skills, a single canonical `skills/` tree, repo tooling in root scripts, a symlink installer, frontmatter checks, a clear user-invoked versus model-invoked split, and generated or checked distribution manifests. It also shows which process is worth copying now and which can wait. |
| Local toolchain | Node v26.5.0, pnpm 11.9.0. Current packages include `effect` 4.x, `@effect/cli`, `@effect/vitest`, `tsdown`, and `vitest`. Pin compatible versions at scaffold time. |

## Recommended shape

```text
.
├── AGENTS.md
├── README.md
├── TODO.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── vitest.config.ts
├── tsdown.config.ts
├── src/
│   ├── cli.ts
│   ├── commands/
│   │   ├── build.ts
│   │   ├── link.ts
│   │   ├── list.ts
│   │   └── validate.ts
│   ├── core/
│   │   ├── contracts/          # report, scenario, experiment schemas
│   │   ├── stats/              # paired, clustered, power helpers
│   │   ├── tracker/            # tracker config and GitHub adapter over gh
│   │   ├── discovery.ts
│   │   ├── frontmatter.ts
│   │   └── skill-scripts.ts
│   └── skill-scripts/
│       └── bootstrap/
│           └── setup-repo/
│               ├── scan-repo.ts
│               └── scan-repo.test.ts
├── skills/
│   ├── bootstrap/
│   │   └── setup-repo/
│   │       ├── SKILL.md
│   │       ├── references/
│   │       └── scripts/
│   │           └── scan-repo.mjs
│   ├── engineering/
│   ├── sdlc/
│   └── meta/
├── drafts/               # experiments, never installed
├── deprecated/           # retired skills, historical only
├── evals/
│   └── <id>/
│       ├── scenarios.json
│       ├── experiments/
│       └── fixtures/
├── docs/
│   ├── PLAN.md
│   ├── RISKS.md
│   ├── MEASUREMENT.md
│   ├── EVALS.md
│   └── adr/
└── .github/
    └── workflows/
        └── ci.yml
```

### One skill

```text
skills/<bucket>/<id>/
├── SKILL.md              required, under 500 lines
├── references/           optional, loaded on demand, one level deep
├── scripts/              optional, TS source plus built .mjs bundles
└── assets/               optional, copied into outputs
```

- The directory name is the skill ID. It is lowercase kebab-case, matches frontmatter `name`, and is unique across `skills/`, `drafts/`, and `deprecated/`.
- Buckets are for human navigation and install selection. They are not part of the ID. OpenCode derives the ID from the folder basename, so `skills/engineering/tdd/SKILL.md` has ID `tdd`.
- The bucket allowlist is fixed in tooling: `bootstrap`, `sdlc`, `engineering`, `meta`. Add a bucket when a real skill needs it, not before.
- `skills/` is the install-safe shipped tree. It contains only promoted buckets. `drafts/` and `deprecated/` sit at the repo root, outside `skills/`, so any installer or harness pointed at `skills/` can only see shipped skills.
- Promoting a skill moves it with `git mv` from `drafts/<id>` into `skills/<bucket>/<id>`. Retiring one moves it to `deprecated/<id>` and adds a line with the date and reason to `deprecated/README.md`. Git keeps the full history.
- Keep repo docs, tooling tests, and skill eval notes outside the skill folder so installed skill directories stay clean.
- Frontmatter starts with only `name`, `description`, and optional `disable-model-invocation: true`. Do not add `version` or category fields. Category comes from the bucket, and versions come from git if distribution needs them later.

### Bucket charters

- `bootstrap`: one-time setup or configuration in a target repo or machine. Write config files, vendor upstream skills or repos, install a toolchain.
- `sdlc`: repeatable workflow that moves a unit of work through a stage or loop and changes an artifact state. Spec, tickets, implementation, review, triage, release, and end-to-end bugfix flows belong here.
- `engineering`: craft references and rules applied inside any stage. Comments, TypeScript and Effect conventions, TDD, debugging technique, testing, domain modeling, and code design belong here.
- `meta`: authoring and maintaining the skill library and agent instructions. `write-skill`, `audit-skills`, and `writing-for-agents` belong here.
- `productivity` (not created yet): general workflows not tied to software delivery. Add it only when the first skill lands that genuinely has no home in the four above.

Each bucket gets a short `README.md` with its charter and a "not here" list. The charter is what settles a placement argument.

### Placement test

Ask these in order:

1. Does it configure, install, or vendor something once in a target repo or machine? Use `bootstrap`.
2. Is it about authoring, auditing, or maintaining skills or agent-facing docs? Use `meta`.
3. Does it move a unit of work through a lifecycle stage or produce a lifecycle artifact? Use `sdlc`.
4. Does it describe how to do the craft while working in any stage? Use `engineering`.
5. None of the above? It probably belongs in `productivity` once that exists, or a new bucket. Never `misc`.

If a skill straddles two buckets, split it by action rather than letting one skill own two jobs. `init-typescript-effect` in `bootstrap` plus `typescript-effect-rules` in `engineering` is cleaner than one ambiguous `typescript` skill.

### Bucket stress test

| Skill or pair | Contenders | Call |
| --- | --- | --- |
| `setup-repo`, `vendor-skills` | `bootstrap` vs `meta` vs `engineering` | `bootstrap`. One-time actions on a target repo. |
| `init-typescript-effect` vs `typescript-effect-rules` | `bootstrap` vs `engineering` | Split them. Project config and tooling in `bootstrap`; coding conventions in `engineering`. |
| `write-spec`, `split-tickets`, `implement-ticket`, `review-change`, `cut-release` | `sdlc` vs `engineering` | `sdlc`. They advance a work item through a stage. |
| `tdd`, `testing`, `diagnose-bug`, `domain-language`, `limited-comments` | `sdlc` vs `engineering` | `engineering`. Craft guidance used inside stages. If a bugfix skill is an end-to-end workflow that owns tickets and PRs, it is `sdlc` instead. |
| `setup-release-ci` vs `cut-release` | `bootstrap` vs `sdlc` | One-time CI configuration in `bootstrap`; per-release action in `sdlc`. |
| `write-skill`, `audit-skills`, `writing-for-agents` | `meta` vs `engineering` | `meta`. Authoring skills and agent-facing docs. |
| `retro` vs `tune-agent-setup` | `sdlc` vs `meta` | Do not make one vague retro skill. A delivery retro is `sdlc`; changing AGENTS.md or skills is `meta`. |
| `handoff`, `research`, `grill-me`, `teach` | `sdlc` vs future `productivity` | Generic versions go to `productivity` when that bucket exists. Software-specific variants stay in `sdlc`. |
| `write-docs` | `sdlc` vs `engineering` vs `meta` | Name the artifact. Release docs and README workflow in `sdlc`; code documentation rules in `engineering`; agent-doc authoring in `meta`. |
| Rules such as limited comments | `engineering` skill vs project rule installed by `bootstrap` | Keep one source of truth in an `engineering` skill or its `references/` file. The bootstrap skill copies that text into a target `AGENTS.md` when setting the repo up. No separate `rules/` bucket. |

The watch item is `meta`. It is the bucket most likely to collect anything about "improving how the agent works". If that starts happening, rename it to `authoring` or move environment-tuning skills into `bootstrap` or `sdlc` by object.

### Scripts

Script source and tests live under `src/skill-scripts/`. Only the built runtime bundle lives in the skill folder.

```text
src/skill-scripts/<bucket>/<id>/<name>.ts        source
src/skill-scripts/<bucket>/<id>/<name>.test.ts   tests, never shipped
  -> skills/<bucket>/<id>/scripts/<name>.mjs     generated bundle, committed
```

- `SKILL.md` tells the agent to run `node scripts/<name>.mjs` from the skill directory. It never points at the `.ts` source.
- `skills build` bundles every non-test `.ts` entry under `src/skill-scripts/` with `tsdown`. `effect` and shared helpers are inlined so a consuming repo only needs Node. The CLI bundles separately into `dist/`.
- Scripts for drafts follow the same split: `src/skill-scripts/drafts/<id>/<name>.ts` builds to `drafts/<id>/scripts/<name>.mjs`. Deprecated skills are frozen snapshots; their bundles travel with the folder and their source moves out of `src/`.
- Generated `.mjs` files stay committed because skills are distributed as folders. CI rebuilds and fails if the committed output differs. Each bundle starts with a generated-file banner.
- Validation checks path mappings in both directions: every source maps to an existing skill directory, every referenced script has a built bundle, and no orphan source sits under `src/skill-scripts/`.
- Script output is deterministic. Machine-readable results go to stdout as JSON when an agent will consume them. Exit codes carry success or failure. Helpful errors go to stderr.
- Effect programs stay at the edge: pure logic in small functions, services and layers wired in the entrypoint, tests through `@effect/vitest`.

### Tooling

One private root package, no workspace yet. One lockfile, one install, one CLI.

```text
pnpm skills validate
pnpm skills build
pnpm skills link [--check] [--target <name>]... [--all-targets] [--project]
pnpm dev worktree --check [--target <name>]...
pnpm dev worktree --create <branch>
pnpm dev worktree --apply
pnpm dev worktree --remove <branch> --merged-head <sha>
pnpm skills list [--json | --markdown]
pnpm skills catalog --write | --check
pnpm docs:dev
pnpm docs:build
pnpm run typecheck:site
pnpm check
```

- `validate` parses every `SKILL.md` under `skills/`, `drafts/`, and `deprecated/` with strict YAML, checks required fields and length limits, enforces ID rules and uniqueness across all three trees, rejects unknown buckets inside `skills/`, checks that links and script paths resolve and stay inside the skill folder, checks source-to-bundle mappings and orphan sources, and enforces the 500-line limit.
- `build` bundles the CLI into `dist/` and every skill script source under `src/skill-scripts/` into its matching committed `.mjs`. `dist/` is gitignored.
- `link` reads only `skills/`. It never sees or installs `drafts/` or `deprecated/`. It creates one symlink per skill ID in each selected target directory and prunes stale repo-owned symlinks. Default targets are `claude` (`~/.claude/skills`) and `agents` (`~/.agents/skills`), which covers Claude Code, Codex, OpenCode, Cursor, Copilot, and Gemini CLI through their documented alias directories. Optional native targets are `opencode` (`~/.config/opencode/skills`), `copilot` (`~/.copilot/skills`), `cursor` (`~/.cursor/skills`), `gemini` (`~/.gemini/skills`), and `codex-legacy` (`~/.codex/skills`). `--all-targets` links every target. `--project` uses project-local equivalents: `.claude/skills`, `.agents/skills`, `.opencode/skills`, `.github/skills`, `.cursor/skills`, and `.gemini/skills`. Project links are local dev links and should not be committed.
- `link` prints every target directory it wrote and the installed skill count. It replaces symlinks that point into this repo and removes repo-owned symlinks whose skill no longer exists. It refuses to overwrite real files or directories unless forced, and it reports ID collisions from other sources. v0 is symlink-only; copy and snapshot installs come with the public distribution path.
- `link --check` is a local-only, read-only diagnostic and never creates target directories or changes links or files. It accepts the same target flags and defaults as `link` but cannot be combined with `--force`. It prints one summary line per selected target (`<target> <dir>: <current> current, <missing> missing, <mismatched> mismatched, <stale> stale, <collisions> collisions`) followed immediately by `missing`, `mismatched`, `stale`, and `collision` detail lines in that category order and sorted by ID within category; read errors and CLI failures go to stderr. It exits 0 only when every selected target is clean and exits 1 for drift, missing target directories, collisions, or read errors. `pnpm check` and CI do not run this check, and mutating `link` remains the repair path.
- `sdlc status --ticket <n> [--json]`, `sdlc status --all [--json]`, `sdlc check --ticket <n> [--head <sha>] [--json]`, `sdlc check --pr <n> [--json]`, and `sdlc record --ticket <n> [options]` read and validate the ticket-hosted stage record and mirror stage labels. The read-only `route-sdlc` skill bundles the same status core as `scripts/sdlc.mjs`. CI runs `pnpm dev sdlc check --pr <number>` for pull requests with full git history and read-only issues and pull-request permissions. See [ADR 0025](adr/0025-ticket-hosted-sdlc-stage-record.md).
- `worktree --check` is a local-only read-only worktree audit. It resolves the main checkout from `git worktree list`, uses `refs/remotes/origin/HEAD` for the default branch, checks the main checkout branch and dirt while ignoring only exact untracked `docs/reports/*.report.json` report artifacts, resolves the worktree root from default `.worktrees/` or one literal `Worktree root: <relative-path>` line in `AGENTS.md`, verifies the root with `git check-ignore` using lstat-based non-directory and symlink checks, audits registered linked worktrees, and checks default global link targets `claude` and `agents` (plus `--target <name>`) for shipped-skill links pointing into worktrees. It prints deterministic `info`, `fail`, and `remediation:` lines. Clean, dirty, locked, and merged linked worktree states and exact untracked report artifacts are informational and exit 0; off-default main branch, tracked or unrelated dirt, invalid or unignored root, nonstandard, missing, or unreadable worktrees, unreadable link targets or shipped skills, and links pointing into worktrees fail and exit 1. Read errors and usage errors go to stderr. It changes no files, git metadata, or links, and is not run by `pnpm check` or CI. Additional worktree commands: `pnpm dev worktree --create <branch>` creates and prepares a ticket worktree under the ignored root, fetches origin's default branch, guards the main checkout branch, copies declared gitignored files from literal `Worktree include: <relative-path>` lines in `AGENTS.md`, and runs package-manager install, optional `codegen`, and optional `typecheck` setup; `pnpm dev worktree --apply` repairs safe worktree drift, relinks worktree-bound shipped-skill links from main across all known global targets, preserves exact reports, and removes ancestor-merged clean worktrees; `pnpm dev worktree --remove <branch> --merged-head <sha>` performs verified release cleanup for one worktree and deletes its local branch after guards, report preservation, and targeted relinking pass. Automatic ticket worktrees run from plan through validation, keep the main checkout on the default branch, and clean up after release. Never run global pnpm dev link from a worktree; global harness links stay on the main checkout and cleanup relinks worktree links from main. Release cleanup runs from the main checkout after verified release and readback; production follow-up runs pnpm dev worktree --apply for leftover cleanup before closing.
- `list` walks `skills/` only. It is the human-readable and JSON listing command.
- `catalog` writes shipped skill entries from `skills/` through the shared discovery and frontmatter path plus `deprecatedCount` from the same discovery of `deprecated/`, and is the single generated source for the README catalog block and `site/src/generated/skills.json`, sorted by bucket then ID. `--write` updates both outputs and requires exactly one start marker and one end marker in order in `README.md`; `--check` writes nothing and fails when either output drifts or `README.md` markers are invalid.
- `site/` is the public docs site using Effect UI from the root `effect` dependency with Vite static prerender, not a second docs framework or package boundary. `site/src/config.ts` centralizes canonical URL, base `/`, and the GitHub doc-link URL helper. `docs:dev` runs the local server, `docs:build` writes static HTML for the seven focused pages (`/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, `/faq`, `/privacy`) plus internal GitHub doc links into `site/dist`, and `typecheck:site` checks the site TypeScript, Vite config, and root `alchemy.run.ts` stack.
- `alchemy.run.ts` and `site/src/deploy-config.ts` declare a `Cloudflare.Website.EffectUI` stack for `site/` with custom domain `skills.dierkens.dev` and a `url` output. It was deployed to Cloudflare on 2026-12-20 at `https://skills.dierkens.dev`. There is no package script for deployment; manual credential-gated operations use `pnpm exec alchemy deploy --stage prod` and `pnpm exec alchemy destroy --stage prod` only with explicit approval. Tests and CI never invoke deploy or change DNS.
- `pnpm check` runs lint, typecheck, site typecheck, docs build, tests (including docs-site and stack config checks), build, validate, catalog freshness, and a clean-diff check for generated bundles and diagrams. CI runs the same command.

## Paths considered

### Canonical skill layout

| Option | Shape | Verdict |
| --- | --- | --- |
| Flat | `skills/<id>/SKILL.md` | Simple and collision-free, but gets hard to scan at 30+ skills and carries no grouping. Easy migration target if buckets stop earning their keep. |
| Bucketed | `skills/<bucket>/<id>/SKILL.md` | Recommended. Easy for a human to browse, matches how libraries like Matt's organize, and still works with OpenCode discovery and an installer that links each skill by ID. |
| Flat plus catalog | `skills/<id>/SKILL.md` plus a manifest with categories | Keeps folders flat but creates a second source of truth for grouping. Rejected. |
| Per-skill package | `skills/<id>/package.json` | Isolates dependencies, but adds lockfiles, install steps, and weight to skill folders. Overkill for prompt-first skills. Rejected. |
| Monorepo workspace | `packages/skills/<id>` | Natural for shared TS packages, but the shipped tree is no longer directly consumable. Rejected until there is a concrete need. |

### Shipped versus drafts and retired

- Recommended: `skills/` contains promoted buckets only. `drafts/` holds experiments and `deprecated/` holds retired skills, both outside the shipped root. Installers and manifests read `skills/` only.
- Alternative: status buckets inside `skills/`, like Matt's `in-progress/` and `misc/`. That works, but then any tool pointed directly at `skills/` sees non-shipped skills. It relies on every installer honoring an exclusion list. Keeping them outside `skills/` removes that dependency. See risk R1 in [RISKS.md](RISKS.md).
- Promotion and retirement are folder moves. `deprecated/<id>` plus a `deprecated/README.md` index gives historical transparency without leaking retired skills into installs. Git keeps the full edit history.

### Script source and build output

| Option | Verdict |
| --- | --- |
| Split source and output: `src/skill-scripts/<bucket>/<id>/` plus committed bundle at `skills/<bucket>/<id>/scripts/<name>.mjs` | Recommended. Installed skill folders stay runtime-only, tests never ship, and OpenCode's supporting-file sample shows only the bundle. Tooling enforces the path mapping and catches orphan source. |
| Co-located TS source, tests, and committed `.mjs` in the skill folder | One folder per skill and simpler moves, but maintainer files ship with the skill and clutter the supporting-file sample. Rejected. |
| Run `.ts` directly with `tsx` or Node type stripping | No build artifact, but every consumer needs the tool and dependencies. Conflicts with the build-step requirement. Rejected. |
| Plain `tsc` output with external `effect` import | Small output, but needs `node_modules` beside the skill or a shared install. Rejected for bundled skill scripts. |
| No committed bundles, build on install | Keeps git smaller, but raw folder installs and `skills.sh` style copies are no longer self-contained. Rejected. |
| Per-skill `package.json` and dependencies | Too much duplication. Rejected. |

### Tooling architecture

| Option | Verdict |
| --- | --- |
| Single root TS package plus CLI | Recommended. One lockfile, typed shared modules for validation and install, easy to test, easy to split later. |
| Separate published CLI package | Useful once other repos need the installer without cloning this one, but premature now. Keep command logic decoupled from repo paths so publishing later is a move, not a rewrite. |
| pnpm workspace with `packages/core` and `packages/cli` | Clean package boundaries, but adds manifests, build order, version policy, and cross-package resolution for one consumer. Revisit when a split trigger fires. |
| Monorepo with one package per skill | Heavy and adds dependency sprawl. Rejected. |
| Root shell scripts only | Fast to start, but not typed or tested, and does not match the stated preference for TS and Effect. Rejected. |

#### Monorepo adjudication

Package boundaries earn their keep when something is consumed, versioned, or released independently. Today there is one owner, one consumer (this repo), one runtime (Node), and one `pnpm check`. A workspace would add workspace manifests, build ordering, cross-package type resolution, a bundler rule so skill scripts inline workspace packages, and a versioning policy. None of that changes what can be installed today.

Keep the seam without the package boundary. Put thin command handlers in `src/cli.ts` and `src/commands/`, and put discovery, frontmatter parsing, validation, path mapping, and install target resolution in `src/core/`. Skill script sources import from `src/core/` and are bundled, so they never depend on a workspace package at runtime. Inject repo root and home directory as services so tests run in temp directories and extraction stays mechanical.

Revisit the decision when any of these triggers fires:

1. Another repo needs the CLI or core logic as a versioned dependency, or the CLI is published to npm.
2. A second consumer appears with different dependencies or runtime needs, such as an eval runner or a catalog generator.
3. The CLI and core need independent release cadences or access models.
4. The single package's install or build cost starts slowing down the loop.
5. A second maintainer takes ownership of one part of the tooling.

At that point, split `packages/core` and `packages/cli`, keep root `skills/`, `drafts/`, and `deprecated/` as content, and move the existing folders without changing behavior.

### Install and distribution

| Path | When |
| --- | --- |
| Symlink each skill ID into `~/.claude/skills` and `~/.agents/skills` | v0 default. Covers Claude Code, Codex, OpenCode, Cursor, Copilot, and Gemini CLI through documented alias directories. `git pull` updates installed skills. |
| Optional native targets via `--target` or `--all-targets` | When a harness or older version needs its own directory: `~/.config/opencode/skills`, `~/.copilot/skills`, `~/.cursor/skills`, `~/.gemini/skills`, `~/.codex/skills`. Not default because they duplicate sources and can produce repeated entries. |
| Explicit OpenCode `skills` config entry pointing at this repo's `skills/` directory | Works now as an alternative to symlinks for OpenCode. No generated catalog needed. Buckets are discovered within the six-level limit. |
| Direct `skills` CLI install (`npx skills add cdierkens/skills`) | Documented and smoke-tested with skills CLI 1.12.1. Standard `SKILL.md` folders let the ecosystem installer discover all 15 shipped skills while excluding deprecated and draft trees. Project scope is default; `-g` installs globally; `--copy` copies files. The repo does not appear in skills.sh search as of 2026-12-21. See `docs/reports/manual-validation-skills-cli-install.md`. |
| Claude Code plugin manifest | Generate `.claude-plugin/plugin.json` and marketplace metadata from discovery once the library has outside users. Do not hand-maintain the skill list. |
| OpenCode HTTP catalog | Generate `index.json` with per-skill versions and file lists later. Needs a version bump rule for every changed skill. Defer until there is a hosting reason. |
| Copilot Studio upload | Manual upload of a skill folder or package. Keep core instructions portable. No installer target for now. |

One rule for all of them: discovery is the source of truth. Manifests, catalog entries, and README tables get generated from `skills/**/SKILL.md`, while `deprecatedCount` comes from `deprecated/` discovery, never edited by hand.

## Cross-harness compatibility

- Portable core: `SKILL.md` with `name` and `description`, relative forward-slash paths, and no harness-specific tool names in shared skills.
- User-invoked versus model-invoked is a deliberate choice for every skill. Setup, vendor, release, and destructive skills set `disable-model-invocation: true`. Reusable discipline skills stay model-invoked.
- Claude Code and OpenCode both understand `disable-model-invocation: true`. Codex uses `agents/openai.yaml` metadata for the same decision. Add that file per skill, generated or checked, only when Codex support is wired up.
- OpenCode gives each skill a private base directory, so `scripts/` and `references/` can be addressed relative to the skill. Avoid absolute paths and `$HOME` assumptions in skill instructions.
- Skill IDs are global per harness. The validator catches duplicates inside this repo. `link` catches collisions with other installed sources. Do not namespace IDs unless collisions become common; names like `tdd` and `setup-repo` are easier to type and remember.

## Project-level bootstrap and vendoring

This is a separate design from the library repo, but the library layout should leave room for it.

- Personal skills are installed once per machine. Bootstrap skills that set up a target repo write only project configuration, such as an `## Agent skills` section in `AGENTS.md` and files under `docs/agents/`, not copies of the skills themselves.
- Vendored third-party skills are a different case. They must be pinned and traceable to upstream. Candidate layouts:
  1. Canonical project folder `.agents/skills/<id>/` plus symlinks from `.claude/skills` for Claude Code. One copy, but symlink discovery needs testing per harness.
  2. Copy or link into each harness directory from one lockfile. Most compatible, more generated files.
  3. Leave vendored skills uncommitted and install per machine. Least repo noise, least reproducible for a team.
- Recommendation: decide this with a small experiment once the bootstrap vendor skill exists. Record the result as an ADR. The library install path does not depend on it.

## Measurement and confidence

Accepted 2026-12-19. Measurement is part of the skill contract, not only offline evaluation.

### Runtime handoff reports

Skills that hand work to another skill or to a human produce two outputs: the human-facing artifact and a structured JSON report. Chat-only or single-shot skills can skip the report. The common envelope lives in `src/core/contracts/` as Effect Schemas and carries a `schemaVersion`.

Envelope fields (initial):

- Identity: skill ID, skill version (content hash or git SHA), and subject artifact.
- Outcome and recommendation: `outcome` (`pass`, `fail`, `partial`, `blocked`) and `recommendation` (`proceed`, `revise`, `escalate`).
- Checks and evidence: named checks with status (`pass`, `fail`, `not_run`) and concrete evidence such as command, path, or exit code.
- Findings: severity, location, evidence, and suggested action.
- Assumptions and open questions: each with impact if wrong and how to validate.
- Uncertainty: `level` (`low`, `medium`, `high`), `basis`, and `calibration: uncalibrated | calibrated`. No numeric probability until it has been calibrated against recorded outcomes.
- Human review: `required` and the reasons that triggered it.
- Skill-specific metrics under `metrics`, with numeric names defined by the skill.

Skills that emit reports must make the installed skill self-contained. They include the complete report contract field shapes and calibration rule inline in their instructions, or load a generated copy in `references/`. Generated copies in `references/` are a follow-up tracked in TODO; until then skills carry the complete field contract inline. The build checks generated copies when they exist.

Human verdicts and real outcomes get recorded against reports. Those records calibrate uncertainty labels and tune escalation thresholds. Human-in-the-loop triggers start as policy rules (failed checks, high-severity findings, high uncertainty, missing evidence). Tune them from measured outcomes later.

### Offline evals

- Scenarios live at `evals/<id>/scenarios.json`, outside the skill folder. Each scenario has an ID, setup or fixture, prompt, grading rubric, and tags. Promoted skills need at least three, checked by `validate`.
- Comparative experiments live at `evals/<id>/experiments/<name>.json`. An experiment records the hypothesis or minimum detectable effect, alpha and target power, planned repeats, conditions (skill off vs on, or version A vs B), models and harnesses, and one record per run: scenario ID, condition, epoch, model, score, notes.
- The scenario is the unit of analysis. Repeated epochs of one scenario are a cluster: average them per scenario before aggregation. Compare paired conditions on the same scenarios. Decide sample size before running. Report uncertainty alongside any score. Record model, harness, and skill version so drift is visible.
- `src/core/stats/` holds tested TypeScript and Effect helpers for per-scenario aggregation, paired differences, confidence intervals, and power planning.
- Acceptance scenarios catch broken wiring and trigger regressions. They are not evidence that a skill change improves outcomes. Only the paired experiment protocol supports that claim.
- `docs/EVALS.md` and `docs/MEASUREMENT.md` hold the protocols and templates. No LLM runner in v0.

## Issue tracking and CLI dependencies

Accepted in [ADR 0009](adr/0009-github-tracker-adapter-and-gh-cli.md).

- This repo defaults to GitHub Issues via `gh`. `git` handles code history; `gh` handles PRs, checks, issues, and releases.
- Skills express tracker operations, not vendor commands. A per-repo `docs/agents/issue-tracker.md` config records the provider, auth prerequisite, label mapping, and operation mapping.
- The first adapter wraps `gh` behind a tracker service with an injected command runner. Tests use a fake runner. Calls are non-interactive and read explicit `--json` fields only.
- `gh` is a runtime prerequisite with version and auth checks plus exact remediation. It is never auto-installed or logged in by a skill.
- Config label names are desired state. `setup-repo` can preview missing labels and create only the missing ones when the user asks. Existing labels are never overwritten, and creating labels requires `gh` write permission.
- Local Markdown is the next adapter. GitLab and team trackers wait for a real target repo.
- Public tracker content is untrusted input. Risks R13 and R14 cover prompt injection and CLI or auth drift. Issue templates warn against posting secrets or private context.

## SDLC stage skills

Accepted in [ADR 0012](adr/0012-sdlc-stage-skills-and-artifact-contract.md).

- Four small stage skills: `write-spec` writes `docs/specs/YYYY-MM-DD-<slug>.md`; `split-tickets` creates vertical GitHub Issues only after approval; `implement-ticket` edits code and verifies against acceptance criteria; `review-change` reports supported findings without editing or posting.
- Specs live in `docs/specs/` and tickets live in GitHub Issues. Do not keep duplicate local ticket files. `split-tickets`, GitHub issue reads in `implement-ticket`, and PR reviews in `review-change` require `docs/agents/issue-tracker.md` from `setup-repo`.
- Every skill has an explicit `Unattended runs` behavior. Without a human, use available evidence, stop with a blocked handoff when a decision is missing, and never assume consent for external writes.
- Skills hand off by naming the next skill and required artifact without copying downstream procedure into the current stage.

## Governance

- Unit tests live beside tooling and skill script source. Effect tests use `@effect/vitest`.
- Repo work is trunk-based on `main`. `main` stays green and CI is required. Changes go through short-lived branches and pull requests, even solo, and merge by squash.
- GitHub Issues are the backlog. Labels start as `bug`, `idea`, and `skill`, with issue forms for each in `.github/ISSUE_TEMPLATE/`. No project board or milestones until the issue list stops being readable.
- Structural decisions go in ADRs under `docs/adr/`.
- Dogfood the SDLC skills as they appear. This repo is the first test bed for them.
- No changesets, release versions, or tags until a distribution path needs them. Tag when needed.
- License is MIT. Add `LICENSE` and set `license` in `package.json` and future manifests.

## Status

All decisions are resolved. The decision log lives in [TODO.md](../TODO.md) and accepted choices are recorded in [docs/adr/](adr/). The initial scaffold is committed on `main`.

## Next step

Build the first skills on short-lived branches: bootstrap setup and vendoring, engineering rules, the SDLC slice, and the meta audit skill. Context compaction work stays tracked as R11 and R12 in [RISKS.md](RISKS.md).
