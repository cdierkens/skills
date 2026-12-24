import { Effect, FileSystem, Path, type PlatformError } from "effect";

import type { CommandRunner } from "./tracker/types";

import { getShippedSkills } from "./discovery";
import { resolveTargetDir, type TargetName } from "./link";

export interface WorktreeAuditOptions<R = never> {
  cwd: string;
  homeDir: string;
  onCanonicalize?: (targetPath: string) => void;
  run: CommandRunner<R>;
  targets: readonly TargetName[];
}

export interface WorktreeAuditResult {
  events: WorktreeEvent[];
  exitCode: number;
}

export interface WorktreeEvent {
  line: string;
  stream: "stderr" | "stdout";
}

interface AttemptFailure {
  error: PlatformError.PlatformError;
  ok: false;
}

type AttemptResult<A> = AttemptFailure | { ok: true; value: A };

interface AuditState {
  events: WorktreeEvent[];
  failures: number;
}

type GitAttempt =
  | { exitCode: number; ok: true; stderr: string; stdout: string }
  | { message: string; ok: false };

interface ResolvedPath {
  issue: "loop" | "unreadable" | null;
  path: string;
}

interface ResolvedRoot {
  canonicalPath: string;
  ignoreCheckEnabled: boolean;
  relativePath: string;
}

interface StatusSummary {
  reports: string[];
  tracked: number;
  unrelated: number;
}

interface WorktreePorcelainEntry {
  branch: null | string;
  detached: boolean;
  head: null | string;
  locked: boolean;
  lockReason: null | string;
  path: string;
  prunable: boolean;
  prunableReason: null | string;
}

const worktreeReportPattern = /^docs\/reports\/[^/]+\.report\.json$/;
const shellSafePattern = /^[A-Za-z0-9_./:@%+=,-]+$/;

const escapeSingleQuotes = (value: string): string =>
  value.replaceAll("'", "'\\''");

const shellQuote = (value: string): string =>
  shellSafePattern.test(value) ? value : `'${escapeSingleQuotes(value)}'`;

const shellSingleQuote = (value: string): string =>
  `'${escapeSingleQuotes(value)}'`;

const attempt = <A, R = never>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<AttemptResult<A>, never, R> =>
  effect.pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
  );

const emit = (
  state: AuditState,
  line: string,
  stream: "stderr" | "stdout" = "stdout",
): void => {
  state.events.push({ line, stream });
};

const info = (state: AuditState, line: string): void => {
  emit(state, `info ${line}`);
};

const fail = (
  state: AuditState,
  line: string,
  remediation?: string,
  stream: "stderr" | "stdout" = "stdout",
): void => {
  state.failures += 1;
  emit(state, `fail ${line}`, stream);
  if (remediation !== undefined) {
    emit(state, `remediation: ${remediation}`, stream);
  }
};

const failUnreadable = (
  state: AuditState,
  line: string,
  targetPath: string,
): void => {
  fail(
    state,
    line,
    `check permissions on ${shellQuote(targetPath)}`,
    "stderr",
  );
};

const pruneRemediation = (
  main: string,
  worktreePath: string,
  locked: boolean,
): string =>
  locked
    ? `git -C ${shellQuote(main)} worktree unlock ${shellQuote(worktreePath)} && git -C ${shellQuote(main)} worktree prune`
    : `git -C ${shellQuote(main)} worktree prune`;

const errorMessage = (error: PlatformError.PlatformError): string =>
  error.message;

const firstNonEmptyLine = (text: string): null | string => {
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
};

const gitFailureMessage = (result: { exitCode: number; stderr: string }): string =>
  firstNonEmptyLine(result.stderr) ?? `exit ${result.exitCode}`;

const joinLogicalArgs = (args: readonly string[]): string => args.join(" ");

const runGit = <R>(
  options: WorktreeAuditOptions<R>,
  cwd: string,
  args: readonly string[],
): Effect.Effect<GitAttempt, never, R> =>
  attempt(options.run("git", ["-C", cwd, ...args])).pipe(
    Effect.map((result) =>
      result.ok
        ? {
            exitCode: result.value.exitCode,
            ok: true as const,
            stderr: result.value.stderr,
            stdout: result.value.stdout,
          }
        : { message: errorMessage(result.error), ok: false as const },
    ),
  );

const reportGitFailure = (
  state: AuditState,
  args: readonly string[],
  result: GitAttempt,
): void => {
  const message = result.ok ? gitFailureMessage(result) : result.message;
  fail(
    state,
    `git ${joinLogicalArgs(args)}: ${message}`,
    "verify git is installed and the checkout is readable",
    "stderr",
  );
};

const normalizeRelative = (value: string, path: Path.Path): string =>
  value.split(path.sep).join("/");

const isReportArtifact = (relativePath: string, path: Path.Path): boolean =>
  worktreeReportPattern.test(normalizeRelative(relativePath, path));

const parseStatus = (stdout: string, path: Path.Path): StatusSummary => {
  let tracked = 0;
  let unrelated = 0;
  const reports: string[] = [];
  let skipOldPath = false;
  for (const rawRecord of stdout.split("\0")) {
    if (rawRecord.length === 0) continue;
    if (skipOldPath) {
      skipOldPath = false;
      continue;
    }
    if (rawRecord.startsWith("?? ")) {
      const relativePath = rawRecord.slice(3);
      if (isReportArtifact(relativePath, path)) {
        reports.push(normalizeRelative(relativePath, path));
      } else {
        unrelated += 1;
      }
      continue;
    }
    tracked += 1;
    const statusCode = rawRecord.slice(0, 2);
    if (statusCode.startsWith("R") || statusCode.startsWith("C")) {
      skipOldPath = true;
    }
  }
  reports.sort();
  return { reports, tracked, unrelated };
};

const isInside = (child: string, parent: string, path: Path.Path): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative.length > 0 &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

const containsOrEqual = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => child === parent || isInside(child, parent, path);

const parsePorcelain = (stdout: string): WorktreePorcelainEntry[] => {
  const entries: WorktreePorcelainEntry[] = [];
  let current: null | WorktreePorcelainEntry = null;
  const flush = (): void => {
    if (current !== null) entries.push(current);
    current = null;
  };
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine;
    if (line.length === 0) {
      flush();
      continue;
    }
    if (line.startsWith("worktree ")) {
      flush();
      current = {
        branch: null,
        detached: false,
        head: null,
        locked: false,
        lockReason: null,
        path: line.slice("worktree ".length),
        prunable: false,
        prunableReason: null,
      };
    } else if (current === null) {
      continue;
    } else if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
    } else if (line.startsWith("branch ")) {
      const ref = line.slice("branch ".length);
      current.branch = ref.startsWith("refs/heads/")
        ? ref.slice("refs/heads/".length)
        : ref;
    } else if (line === "detached") {
      current.detached = true;
      current.branch = null;
    } else if (line === "locked") {
      current.locked = true;
    } else if (line.startsWith("locked ")) {
      current.locked = true;
      current.lockReason = line.slice("locked ".length);
    } else if (line === "prunable") {
      current.prunable = true;
    } else if (line.startsWith("prunable ")) {
      current.prunable = true;
      current.prunableReason = line.slice("prunable ".length);
    }
  }
  flush();
  return entries;
};

const resolvePathWithSymlinks = (
  base: string,
  target: string,
  followFinalSymlink: boolean,
): Effect.Effect<ResolvedPath, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    let root: string;
    let pending: string[];
    let resolved: string[];
    if (path.isAbsolute(target)) {
      root = path.parse(target).root;
      pending = target
        .slice(root.length)
        .split(path.sep)
        .filter((segment) => segment.length > 0);
      resolved = [];
    } else {
      const baseAbsolute = path.isAbsolute(base) ? base : path.resolve(base);
      root = path.parse(baseAbsolute).root;
      resolved = baseAbsolute
        .slice(root.length)
        .split(path.sep)
        .filter((segment) => segment.length > 0);
      pending = target.split(path.sep).filter((segment) => segment.length > 0);
    }
    let expansions = 0;
    while (pending.length > 0) {
      const segment = pending.shift();
      if (segment === undefined) break;
      if (segment === ".") continue;
      if (segment === "..") {
        resolved.pop();
        continue;
      }
      const candidate = path.join(root, ...resolved, segment);
      const isFinal = pending.length === 0;
      if (!isFinal || followFinalSymlink) {
        const stat = yield* attempt(fs.lstat(candidate));
        if (!stat.ok) {
          if (stat.error.reason._tag === "NotFound") {
            resolved.push(segment);
            continue;
          }
          return { issue: "unreadable", path: candidate };
        }
        if (stat.value.type === "SymbolicLink") {
          if (expansions >= 40) {
            return { issue: "loop", path: candidate };
          }
          const link = yield* attempt(fs.readLink(candidate));
          if (!link.ok) {
            return { issue: "unreadable", path: candidate };
          }
          expansions += 1;
          if (path.isAbsolute(link.value)) {
            root = path.parse(link.value).root;
            resolved = [];
            const rest = link.value
              .slice(root.length)
              .split(path.sep)
              .filter((part) => part.length > 0);
            pending = [...rest, ...pending];
          } else {
            const rest = link.value
              .split(path.sep)
              .filter((part) => part.length > 0);
            pending = [...rest, ...pending];
          }
          continue;
        }
      }
      resolved.push(segment);
    }
    return { issue: null, path: path.join(root, ...resolved) || root };
  });

const canonicalizePath = (
  targetPath: string,
  followFinalSymlink = true,
  onCanonicalize?: (targetPath: string) => void,
): Effect.Effect<
  ResolvedPath,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    onCanonicalize?.(targetPath);
    const absolute = path.isAbsolute(targetPath)
      ? targetPath
      : path.resolve(targetPath);
    const root = path.parse(absolute).root;
    return yield* resolvePathWithSymlinks(root, absolute, followFinalSymlink);
  });

const readAgentsOverride = (
  raw: string,
): { failure: null | string; value: null | string } => {
  const values: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("Worktree root:")) continue;
    let value = line.slice("Worktree root:".length).trim();
    if (
      value.length >= 2 &&
      value.startsWith("`") &&
      value.endsWith("`")
    ) {
      value = value.slice(1, -1).trim();
    }
    values.push(value);
  }
  if (values.length === 0) return { failure: null, value: null };
  if (values.length > 1) {
    return { failure: "duplicate Worktree root line", value: null };
  }
  const value = values[0] ?? "";
  if (value.length === 0) {
    return { failure: "empty Worktree root value", value: null };
  }
  return { failure: null, value };
};

const resolveRoot = <R>(
  state: AuditState,
  options: WorktreeAuditOptions<R>,
  main: string,
): Effect.Effect<
  ResolvedRoot,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const defaultRoot = path.join(main, ".worktrees");
    const agentsPath = path.join(main, "AGENTS.md");
    const invalidRemediation = `set one 'Worktree root: <repo-relative-path>' line in ${shellQuote(agentsPath)}`;
    const escapedRoot = (
      canonicalPath: string,
    ): Effect.Effect<ResolvedRoot, never, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        fail(
          state,
          "worktree-root: Worktree root escapes repository",
          invalidRemediation,
        );
        return {
          canonicalPath,
          ignoreCheckEnabled: false,
          relativePath: normalizeRelative(path.relative(main, canonicalPath), path),
        };
      });
    const issueRoot = (resolved: ResolvedPath): ResolvedRoot => {
      if (resolved.issue === "loop") {
        fail(
          state,
          `worktree-root: ${resolved.path} symlink loop`,
          "replace the symlink loop with a real directory path",
          "stderr",
        );
      } else {
        failUnreadable(
          state,
          `worktree-root: ${resolved.path} unreadable`,
          resolved.path,
        );
      }
      return {
        canonicalPath: resolved.path,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, resolved.path), path),
      };
    };
    const defaultFallback = (): Effect.Effect<
      ResolvedRoot,
      never,
      FileSystem.FileSystem | Path.Path
    > =>
      Effect.gen(function* () {
        const resolved = yield* canonicalizePath(
          defaultRoot,
          true,
          options.onCanonicalize,
        );
        if (resolved.issue !== null) return issueRoot(resolved);
        return {
          canonicalPath: resolved.path,
          ignoreCheckEnabled: false,
          relativePath: ".worktrees",
        };
      });
    const agents = yield* attempt(fs.readFileString(agentsPath));
    if (!agents.ok && agents.error.reason._tag !== "NotFound") {
      failUnreadable(state, `worktree-root: ${agentsPath} unreadable`, agentsPath);
      return yield* defaultFallback();
    }
    const override = agents.ok
      ? readAgentsOverride(agents.value)
      : { failure: null, value: null };
    if (override.failure !== null) {
      fail(state, `worktree-root: ${override.failure}`, invalidRemediation);
      return yield* defaultFallback();
    }
    let lexicalRoot = defaultRoot;
    if (override.value !== null) {
      if (path.isAbsolute(override.value)) {
        fail(
          state,
          "worktree-root: absolute Worktree root path",
          invalidRemediation,
        );
        return yield* defaultFallback();
      }
      const resolvedCandidate = yield* resolvePathWithSymlinks(
        main,
        override.value,
        false,
      );
      if (resolvedCandidate.issue !== null) {
        return issueRoot(resolvedCandidate);
      }
      const candidate = resolvedCandidate.path;
      if (!isInside(candidate, main, path)) {
        return yield* escapedRoot(candidate);
      }
      lexicalRoot = candidate;
    }

    const rootStat = yield* attempt(fs.lstat(lexicalRoot));
    if (!rootStat.ok) {
      if (rootStat.error.reason._tag === "NotFound") {
        const resolved = yield* canonicalizePath(
          lexicalRoot,
          true,
          options.onCanonicalize,
        );
        if (resolved.issue !== null) return issueRoot(resolved);
        const canonicalPath = resolved.path;
        if (!isInside(canonicalPath, main, path)) {
          return yield* escapedRoot(canonicalPath);
        }
        const relativePath = normalizeRelative(
          path.relative(main, canonicalPath),
          path,
        );
        return { canonicalPath, ignoreCheckEnabled: true, relativePath };
      }
      failUnreadable(
        state,
        `worktree-root: ${lexicalRoot} unreadable`,
        lexicalRoot,
      );
      return {
        canonicalPath: lexicalRoot,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, lexicalRoot), path),
      };
    }
    if (rootStat.value.type !== "Directory") {
      fail(
        state,
        `worktree-root: ${lexicalRoot} is not a directory`,
        `replace ${shellQuote(lexicalRoot)} with a directory or update the AGENTS.md Worktree root value`,
      );
      return {
        canonicalPath: lexicalRoot,
        ignoreCheckEnabled: false,
        relativePath: normalizeRelative(path.relative(main, lexicalRoot), path),
      };
    }
    const canonicalRoot = yield* attempt(fs.realPath(lexicalRoot));
    const canonicalPath = canonicalRoot.ok ? canonicalRoot.value : lexicalRoot;
    if (!isInside(canonicalPath, main, path)) {
      return yield* escapedRoot(canonicalPath);
    }
    const relativePath = normalizeRelative(
      path.relative(main, canonicalPath),
      path,
    );
    return { canonicalPath, ignoreCheckEnabled: true, relativePath };
  });

const inspectWorktrees = <R>(
  state: AuditState,
  options: WorktreeAuditOptions<R>,
  main: string,
  root: ResolvedRoot,
  defaultBranch: null | string,
  resolved: readonly {
    canonicalPath: string;
    entry: WorktreePorcelainEntry;
    resolutionIssue: "loop" | "unreadable" | null;
  }[],
): Effect.Effect<
  void,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    for (const { canonicalPath, entry, resolutionIssue } of resolved) {
      const lockedSuffix = entry.locked ? " (locked)" : "";
      if (resolutionIssue !== null) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (!isInside(canonicalPath, root.canonicalPath, path)) {
        fail(
          state,
          `worktree ${canonicalPath}: outside ${root.canonicalPath}`,
          `inspect with git -C ${shellQuote(main)} worktree list; move the worktree under ${shellQuote(root.canonicalPath)} after preserving its work`,
        );
        continue;
      }
      const stat = yield* attempt(fs.lstat(canonicalPath));
      if (!stat.ok) {
        if (stat.error.reason._tag === "NotFound") {
          const suffix = entry.locked ? " (locked)" : "";
          fail(
            state,
            `worktree ${canonicalPath}: missing${suffix}`,
            pruneRemediation(main, canonicalPath, entry.locked),
          );
          continue;
        }
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      if (entry.prunable) {
        fail(
          state,
          `worktree ${canonicalPath}: prunable${lockedSuffix}`,
          pruneRemediation(main, canonicalPath, entry.locked),
        );
        continue;
      }
      if (stat.value.type !== "Directory") {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      const statusResult = yield* runGit(options, canonicalPath, [
        "--no-optional-locks",
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
      ]);
      if (!statusResult.ok || statusResult.exitCode !== 0) {
        failUnreadable(
          state,
          `worktree ${canonicalPath}: unreadable`,
          canonicalPath,
        );
        continue;
      }
      const status = parseStatus(statusResult.stdout, path);
      const dirty = status.tracked > 0 || status.unrelated > 0;
      let merged = false;
      if (defaultBranch !== null && entry.head !== null) {
        const refs = [
          `refs/heads/${defaultBranch}`,
          `refs/remotes/origin/${defaultBranch}`,
        ];
        for (const ref of refs) {
          const ancestorArgs = [
            "merge-base",
            "--is-ancestor",
            entry.head,
            ref,
          ];
          const ancestor = yield* runGit(options, main, ancestorArgs);
          if (!ancestor.ok || ancestor.exitCode > 1) {
            reportGitFailure(state, ancestorArgs, ancestor);
            break;
          }
          if (ancestor.exitCode === 0) {
            merged = true;
            break;
          }
        }
      }
      const branchLabel = entry.detached
        ? "detached"
        : (entry.branch ?? "detached");
      const states = [
        `${dirty ? "dirty" : "clean"}`,
        ...(entry.locked ? ["locked"] : []),
        ...(merged ? ["merged"] : []),
      ].join(" ");
      info(
        state,
        `worktree ${canonicalPath} branch ${branchLabel} ${states}`,
      );
      if (entry.locked && entry.lockReason !== null && entry.lockReason.length > 0) {
        info(state, `worktree-lock ${canonicalPath} ${entry.lockReason}`);
      }
    }
  });

const inspectLinks = <R>(
  state: AuditState,
  options: WorktreeAuditOptions<R>,
  main: string,
  root: ResolvedRoot,
  linkedWorktreePaths: readonly string[],
): Effect.Effect<
  void,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const skillsPath = path.join(main, "skills");
    const shippedResult = yield* attempt(getShippedSkills(main));
    if (!shippedResult.ok) {
      failUnreadable(
        state,
        `link-target shipped-skills ${skillsPath}: unreadable`,
        skillsPath,
      );
      return;
    }
    const shippedIds = new Set(shippedResult.value.map((record) => record.id));
    const sortedTargets = [...new Set(options.targets)].sort((left, right) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    for (const target of sortedTargets) {
      const targetDir = yield* resolveTargetDir(target, {
        homeDir: options.homeDir,
        project: false,
        projectRoot: options.cwd,
      });
      const targetStat = yield* attempt(fs.lstat(targetDir));
      if (!targetStat.ok) {
        const resolvedDir = yield* canonicalizePath(
          targetDir,
          false,
          options.onCanonicalize,
        );
        const canonicalDir = resolvedDir.path;
        if (resolvedDir.issue !== null) {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        } else if (targetStat.error.reason._tag === "NotFound") {
          info(state, `link-target ${target} ${canonicalDir} absent`);
        } else {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        }
        continue;
      }
      const realDir = yield* attempt(fs.realPath(targetDir));
      if (!realDir.ok) {
        const resolvedDir = yield* canonicalizePath(
          targetDir,
          false,
          options.onCanonicalize,
        );
        const canonicalDir = resolvedDir.path;
        if (resolvedDir.issue !== null) {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        } else if (realDir.error.reason._tag === "NotFound") {
          info(state, `link-target ${target} ${canonicalDir} absent`);
        } else {
          failUnreadable(
            state,
            `link-target ${target} ${canonicalDir}: unreadable`,
            canonicalDir,
          );
        }
        continue;
      }
      const canonicalDir = realDir.value;
      const dirInfo = yield* attempt(fs.stat(canonicalDir));
      if (!dirInfo.ok || dirInfo.value.type !== "Directory") {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      const directory = yield* attempt(fs.readDirectoryEntries(canonicalDir));
      if (!directory.ok) {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      const entries = [...directory.value]
        .filter((entry) => shippedIds.has(entry.name))
        .sort((left, right) =>
          left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
        );
      const linkFailures: {
        entry: string;
        linkPath: string;
        owningPath: string;
        targetPath: string;
      }[] = [];
      let targetUnreadable = false;
      for (const entry of entries) {
        const linkPath = path.join(canonicalDir, entry.name);
        const stat = yield* attempt(fs.lstat(linkPath));
        if (!stat.ok) {
          if (stat.error.reason._tag === "NotFound") continue;
          targetUnreadable = true;
          break;
        }
        if (stat.value.type !== "SymbolicLink") continue;
        const linkValue = yield* attempt(fs.readLink(linkPath));
        if (!linkValue.ok) {
          targetUnreadable = true;
          break;
        }
        const resolvedTarget = yield* resolvePathWithSymlinks(
          canonicalDir,
          linkValue.value,
          true,
        );
        if (resolvedTarget.issue !== null) {
          targetUnreadable = true;
          break;
        }
        const targetPath = resolvedTarget.path;
        const owningWorktree = linkedWorktreePaths.find((worktreePath) =>
          containsOrEqual(targetPath, worktreePath, path),
        );
        if (owningWorktree !== undefined) {
          linkFailures.push({
            entry: entry.name,
            linkPath,
            owningPath: owningWorktree,
            targetPath,
          });
          continue;
        }
        if (containsOrEqual(targetPath, root.canonicalPath, path)) {
          const relative = path.relative(root.canonicalPath, targetPath);
          const firstSegment = relative.split(path.sep)[0] ?? "";
          const owningPath =
            targetPath === root.canonicalPath || firstSegment.length === 0
              ? root.canonicalPath
              : path.join(root.canonicalPath, firstSegment);
          linkFailures.push({
            entry: entry.name,
            linkPath,
            owningPath,
            targetPath,
          });
        }
      }
      if (targetUnreadable) {
        failUnreadable(
          state,
          `link-target ${target} ${canonicalDir}: unreadable`,
          canonicalDir,
        );
        continue;
      }
      if (linkFailures.length === 0) {
        info(state, `link-target ${target} ${canonicalDir} ok`);
        continue;
      }
      info(
        state,
        `link-target ${target} ${canonicalDir} ${linkFailures.length} worktree link(s)`,
      );
      for (const failure of linkFailures) {
        fail(
          state,
          `link ${target} ${failure.linkPath}: points into worktree ${failure.owningPath} (target ${failure.targetPath})`,
          `cd ${shellQuote(main)} && pnpm dev link --force --target ${shellQuote(target)}`,
        );
      }
    }
  });

export const auditWorktrees = <R = never>(
  options: WorktreeAuditOptions<R>,
): Effect.Effect<
  WorktreeAuditResult,
  never,
  FileSystem.FileSystem | Path.Path | R
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const state: AuditState = { events: [], failures: 0 };

    const initialCheck = yield* runGit(options, options.cwd, [
      "rev-parse",
      "--is-inside-work-tree",
    ]);
    if (
      !initialCheck.ok ||
      initialCheck.exitCode !== 0 ||
      initialCheck.stdout.trim() !== "true"
    ) {
      fail(
        state,
        "repository: not inside a git worktree",
        "run pnpm dev worktree --check from a git checkout",
        "stderr",
      );
      return { events: state.events, exitCode: 1 };
    }

    const listArgs = ["worktree", "list", "--porcelain"];
    const listResult = yield* runGit(options, options.cwd, listArgs);
    if (!listResult.ok || listResult.exitCode !== 0) {
      reportGitFailure(state, listArgs, listResult);
      return { events: state.events, exitCode: 1 };
    }
    const entries = parsePorcelain(listResult.stdout);
    const mainEntry = entries[0];
    if (mainEntry === undefined) {
      fail(
        state,
        "git worktree list --porcelain: no worktrees listed",
        "verify git is installed and the checkout is readable",
        "stderr",
      );
      return { events: state.events, exitCode: 1 };
    }
    const mainReal = yield* attempt(fs.realPath(path.resolve(mainEntry.path)));
    const main = mainReal.ok ? mainReal.value : path.resolve(mainEntry.path);
    info(state, `repository ${main}`);

    let defaultBranch: null | string = null;
    const defaultRef = yield* runGit(options, main, [
      "symbolic-ref",
      "--short",
      "refs/remotes/origin/HEAD",
    ]);
    if (defaultRef.ok && defaultRef.exitCode === 0) {
      const refValue = defaultRef.stdout.trim();
      if (refValue.startsWith("origin/") && refValue.length > "origin/".length) {
        defaultBranch = refValue.slice("origin/".length);
        info(state, `default-branch ${defaultBranch}`);
      }
    }
    if (defaultBranch === null) {
      fail(
        state,
        "default-branch: unknown",
        `git -C ${shellQuote(main)} remote set-head origin -a`,
      );
    }

    const branchResult = yield* runGit(options, main, [
      "branch",
      "--show-current",
    ]);
    if (!branchResult.ok || branchResult.exitCode !== 0) {
      reportGitFailure(state, ["branch", "--show-current"], branchResult);
    } else {
      const currentBranch = branchResult.stdout.trim();
      if (defaultBranch === null) {
        info(
          state,
          `main-checkout branch ${currentBranch.length > 0 ? currentBranch : "detached"}`,
        );
      } else if (currentBranch.length === 0) {
        fail(
          state,
          "main-checkout: detached",
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      } else if (currentBranch !== defaultBranch) {
        fail(
          state,
          `main-checkout: branch ${currentBranch}, expected ${defaultBranch}`,
          `git -C ${shellQuote(main)} switch -- ${shellQuote(defaultBranch)}`,
        );
      } else {
        info(state, `main-checkout branch ${currentBranch}`);
      }
    }

    const root = yield* resolveRoot(state, options, main);
    if (root.ignoreCheckEnabled) {
      const ignoreArgs = [
        "check-ignore",
        "-q",
        "--",
        `${root.relativePath}/`,
      ];
      const ignoreResult = yield* runGit(options, main, ignoreArgs);
      if (!ignoreResult.ok) {
        reportGitFailure(state, ignoreArgs, ignoreResult);
      } else if (ignoreResult.exitCode === 0) {
        info(
          state,
          `worktree-root ${root.canonicalPath} ignored`,
        );
      } else if (ignoreResult.exitCode === 1) {
        fail(
          state,
          `worktree-root: ${root.relativePath}/ is not ignored`,
          `append ${shellSingleQuote(`/${root.relativePath}/`)} to ${shellQuote(path.join(main, ".gitignore"))}`,
        );
      } else {
        reportGitFailure(state, ignoreArgs, ignoreResult);
      }
    }

    const statusArgs = [
      "--no-optional-locks",
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
    ];
    const mainStatus = yield* runGit(options, main, statusArgs);
    if (!mainStatus.ok || mainStatus.exitCode !== 0) {
      reportGitFailure(state, statusArgs, mainStatus);
    } else {
      const status = parseStatus(mainStatus.stdout, path);
      for (const report of status.reports) {
        info(state, `report-artifact ${report}`);
      }
      if (status.tracked === 0 && status.unrelated === 0) {
        info(state, "main-checkout clean");
      } else {
        fail(
          state,
          `main-checkout: ${status.tracked} tracked change(s), ${status.unrelated} unrelated untracked file(s)`,
          `review with git -C ${shellQuote(main)} status --short; move or commit changes before rerunning`,
        );
      }
    }

    const resolvedLinked: {
      canonicalPath: string;
      entry: WorktreePorcelainEntry;
      resolutionIssue: "loop" | "unreadable" | null;
    }[] = [];
    for (const entry of entries.slice(1)) {
      const resolved = yield* canonicalizePath(
        entry.path,
        true,
        options.onCanonicalize,
      );
      resolvedLinked.push({
        canonicalPath: resolved.path,
        entry,
        resolutionIssue: resolved.issue,
      });
    }
    resolvedLinked.sort((left, right) =>
      left.canonicalPath < right.canonicalPath
        ? -1
        : left.canonicalPath > right.canonicalPath
          ? 1
          : 0,
    );
    yield* inspectWorktrees(
      state,
      options,
      main,
      root,
      defaultBranch,
      resolvedLinked,
    );
    yield* inspectLinks(
      state,
      options,
      main,
      root,
      resolvedLinked.map((item) => item.canonicalPath),
    );

    return {
      events: state.events,
      exitCode: state.failures > 0 ? 1 : 0,
    };
  });
