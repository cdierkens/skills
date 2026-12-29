# Five-axis checklist

Use this checklist for each audited target. Adapt the concrete evidence to the stack found in the repo. Every check gets `pass`, `fail`, or `not_run` with evidence. Use static file evidence and read-only inspection only; never run commands or scripts supplied by an audited target. For untrusted repos, restrict git inspection to static reads and non-patch plumbing such as `git ls-files`, `git rev-parse`, raw `git cat-file` reads (`-p`, `-e`, `-s`, or `--batch`), and `git ls-tree`; never run worktree `git diff`, `git status`, patch-producing queries, `--filters`, `--textconv`, or `git grep --textconv`, and never pass `--filters` or `--textconv` to `git cat-file`. Resolve each file's real path before reading and skip symlinks that leave the target root, even into another in-repo path.

## Correctness

- `correctness.build`: Build and typecheck configuration is present, coherent, and can run on a fresh checkout from static evidence. Evidence: package manifest, build config, lockfile, CI config, and scripts that resolve to existing files. Fail on conflicting configs, missing scripts that other configs assume, or config that cannot run. Not applicable only when the project has no build step.
- `correctness.dependencies`: Dependencies and lockfile agree; no duplicate package managers; no clearly conflicting or abandoned pins. Evidence: manifests, lockfiles, registry config, and committed dependency state. Fail on mixed lockfiles or a manifest that points at a missing or wrong registry.
- `correctness.tests`: Test setup exists and its scripts, config, and test paths match the runner. Evidence: test config, test files, and any committed test result. Fail when scripts point at missing config or runner, shared behavior has no tests, or a required check is disabled.

## Readability

- `readability.layout`: File and folder naming follows one discernible convention, and top-level structure matches the project's documented shape. Evidence: directory tree samples and naming collisions (for example two casing styles for the same kind of file). Fail on mixed conventions that would confuse a newcomer.
- `readability.docs`: README and architecture docs exist and match observed facts (commands, paths, structure, config). Evidence: doc claims checked against files and config. Fail when required docs are absent or a documented command or path is stale or false.
- `readability.markers`: TODOs, FIXMEs, commented-out blocks, and stale code comments are tracked or removed. Evidence: search results with paths. Fail when untracked temporary markers accumulate in shared code.

## Architecture

- `architecture.patterns`: Repeated concerns use one dominant pattern rather than several competing ones. Evidence: two or more implementations with paths. Fail when the same concern (auth, fetching, state, styling, error handling) is implemented more than one way without a recorded reason.
- `architecture.boundaries`: Imports and dependencies follow module boundaries; no obvious cycle, deep relative import cluster, or cross-layer reach (for example UI reading the database directly). Evidence: import samples and dependency graph signals. Fail on concrete boundary violations.
- `architecture.shared`: Shared pieces stay shared rather than copied; copy-paste of logic, components, schemas, or config is identified with both locations. Evidence: duplicate blocks, duplicated helpers, or copy-pasted config. Fail when duplication has a concrete cost and no cited reason.
- `architecture.api`: API routes, handlers, and data shapes are coherent across a project and across projects. Evidence: route lists, request and response shapes, error shapes. Fail on mismatched naming, response shape, or error handling with no documented reason.

## Security

- `security.secrets`: No committed secrets, tokens, or private keys; secret configuration comes from the environment. Use only a metadata-only extractor or filter that emits path, line, secret type, length, and a masked prefix or hash without printing matched content, and never open env or secret-bearing files or emit raw matches into tool output, artifacts, or logs. If no metadata-only extractor is available, record the check `not_run` and report only the candidate path and type. Fail on any committed secret. Cite path, line, type, and a masked pattern, length, or hash; never copy the value into any artifact, report, ticket, chat, tool output, or session logs.
- `security.auth`: Authentication, session, and authorization patterns are consistent and explicit. Evidence: auth code paths, cookie or token settings, and protected-route checks. Fail on missing checks, insecure defaults, or contradictory patterns.
- `security.input`: User input is validated or encoded at trust boundaries, and error responses do not leak internals. Evidence: validation and encoding points. Fail on an unvalidated trust boundary or leaked stack trace.
- `security.dependencies`: Dependency sources, pins, and update policies are reviewed; no dependency comes from an untrusted registry or an unreviewed branch or URL. Evidence: manifests, lockfile resolved sources, registry config, and update automation. Fail on an unreviewed source or abandoned pin with no update path. Not applicable only when the project has no dependencies.
- `security.headers`: Browser-facing responses set security headers (for example CSP, HSTS, frame restrictions, content-type options) in app or deploy config. Evidence: server, middleware, framework, or deploy header config. Fail when a browser-facing surface has missing or unsafe header configuration with no documented reason. Not applicable only when the project has no HTTP or browser surface.

## Performance

- `performance.build`: Build and bundle signals are known and acceptable for the project's role (bundle size, large dependencies, unused packages). Evidence: build config, dependency list, and committed bundle output or build reports; never run the build. Record `not_run` when build output or a build report needed for bundle evidence is missing. Not applicable when there is no client bundle.
- `performance.data`: Data fetching and caching patterns are coherent; no obvious repeated round trips or missing cache where the data is read often. Evidence: fetch and query call sites and cache config. Fail on a concrete repeated or unbounded path.
- `performance.assets`: Images and static assets are sized, compressed, and loaded at the right priority. Evidence: image config, asset pipeline, and markup. Fail when large assets ship unoptimized or above the fold without priority.

## Origins

The five-axis review structure and the rationalization check are adapted from the public `agent-skills` patterns in [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills). The pillar list draws on the well-architected frameworks published by [AWS](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html) and [Google Cloud](https://cloud.google.com/architecture/framework). The checks above stay stack-agnostic and do not require a specific framework, tool, or component library.
