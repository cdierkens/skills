import { Effect, FileSystem, Path, type PlatformError } from "effect";

import { canonicalizePath, resolvePathWithSymlinks } from "./canonical-path";
import { getShippedSkills } from "./discovery";

export const targetNames = [
  "claude",
  "agents",
  "opencode",
  "copilot",
  "cursor",
  "gemini",
  "codex-legacy",
] as const;

export type TargetName = (typeof targetNames)[number];

export const defaultTargetNames: readonly TargetName[] = [
  "claude",
  "agents",
];

const globalPaths: Record<TargetName, readonly string[]> = {
  agents: [".agents", "skills"],
  claude: [".claude", "skills"],
  "codex-legacy": [".codex", "skills"],
  copilot: [".copilot", "skills"],
  cursor: [".cursor", "skills"],
  gemini: [".gemini", "skills"],
  opencode: [".config", "opencode", "skills"],
};

const projectPaths: Record<TargetName, readonly string[]> = {
  agents: [".agents", "skills"],
  claude: [".claude", "skills"],
  "codex-legacy": [".codex", "skills"],
  copilot: [".github", "skills"],
  cursor: [".cursor", "skills"],
  gemini: [".gemini", "skills"],
  opencode: [".opencode", "skills"],
};

export interface LinkCheckCollision extends LinkCheckEntry {
  reason: string;
}

export interface LinkCheckEntry {
  id: string;
  path: string;
}

export interface LinkCheckOptions {
  homeDir: string;
  probe?: LinkCheckProbe;
  project: boolean;
  projectRoot: string;
  repoRoot: string;
  targets: readonly TargetName[];
}

export interface LinkCheckProbe {
  lstat: (targetPath: string) => Effect.Effect<
    { readonly type: string },
    PlatformError.PlatformError
  >;
  readDirectoryEntries: (dir: string) => Effect.Effect<
    readonly { readonly name: string; readonly type: string }[],
    PlatformError.PlatformError
  >;
  readLink: (targetPath: string) => Effect.Effect<
    string,
    PlatformError.PlatformError
  >;
}

export interface LinkCheckReport {
  targets: TargetLinkCheckReport[];
}

export interface LinkOptions {
  force?: boolean;
  homeDir: string;
  project: boolean;
  projectRoot: string;
  repoRoot: string;
  targets: readonly TargetName[];
}

export interface LinkReport {
  errors: string[];
  installedIds: string[];
  targets: TargetLinkReport[];
}

export interface RelinkWorktreeAbsent {
  dir: string;
  target: TargetName;
}

export interface RelinkWorktreeAction {
  entry: string;
  linkPath: string;
  sourcePath: string;
  target: TargetName;
  targetPath: string;
  worktreePath: string;
}

export interface RelinkWorktreeApplyResult {
  message?: string;
  ok: boolean;
}

export type RelinkWorktreeError =
  | {
      entry: null;
      kind: "shipped-skills";
      linkPath: null;
      message: "unreadable";
      skillsPath: string;
      target: null;
      targetDir: null;
      worktreePath: null;
    }
  | {
      entry: null;
      kind: "target";
      linkPath: null;
      message: "unreadable";
      target: TargetName;
      targetDir: string;
      worktreePath: null;
    }
  | {
      entry: string;
      kind: "entry";
      linkPath: null | string;
      message: string;
      target: TargetName;
      targetDir: string;
      worktreePath: null | string;
    };

export interface RelinkWorktreeLinksOptions {
  homeDir: string;
  mainCheckout: string;
  onCanonicalize?: (targetPath: string) => void;
  worktreePaths: readonly string[];
  worktreeRoot: string;
}

export interface RelinkWorktreeLinksPlan {
  absentTargets: RelinkWorktreeAbsent[];
  actions: RelinkWorktreeAction[];
  errors: RelinkWorktreeError[];
}

export interface TargetLinkCheckReport {
  collisions: LinkCheckCollision[];
  current: string[];
  dir: string;
  errors: string[];
  mismatched: LinkCheckEntry[];
  missing: LinkCheckEntry[];
  missingDirectory: boolean;
  stale: LinkCheckEntry[];
  target: TargetName;
}

export interface TargetLinkReport {
  collisions: { id: string; path: string; reason: string }[];
  dir: string;
  linked: string[];
  removed: string[];
  target: TargetName;
  unchanged: string[];
  updated: string[];
}

const isRelinkInside = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => {
  const relative = path.relative(parent, child);
  return (
    relative.length > 0 &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

const isRelinkContained = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => child === parent || isRelinkInside(child, parent, path);

const compareRelinkKeys = (
  left: { entry: null | string; linkPath: null | string; target: null | string },
  right: { entry: null | string; linkPath: null | string; target: null | string },
): number => {
  const leftKey = `${left.target ?? ""}\u0000${left.entry ?? ""}\u0000${left.linkPath ?? ""}`;
  const rightKey = `${right.target ?? ""}\u0000${right.entry ?? ""}\u0000${right.linkPath ?? ""}`;
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
};

export function applyRelinkAction(
  action: RelinkWorktreeAction,
): Effect.Effect<
  RelinkWorktreeApplyResult,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const attempt = <A>(
      effect: Effect.Effect<A, PlatformError.PlatformError>,
    ): Effect.Effect<
      { error: PlatformError.PlatformError; ok: false } | { ok: true; value: A }
    > =>
      effect.pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
      );
    const removed = yield* attempt(fs.remove(action.linkPath));
    if (!removed.ok) {
      return { message: removed.error.message, ok: false };
    }
    const linked = yield* attempt(fs.symlink(action.sourcePath, action.linkPath));
    if (!linked.ok) {
      return { message: linked.error.message, ok: false };
    }
    return { ok: true };
  });
}

export function inspectWorktreeLinks(
  options: RelinkWorktreeLinksOptions,
): Effect.Effect<
  RelinkWorktreeLinksPlan,
  never,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const absentTargets: RelinkWorktreeAbsent[] = [];
    const actions: RelinkWorktreeAction[] = [];
    const errors: RelinkWorktreeError[] = [];
    const attempt = <A, R = never>(
      effect: Effect.Effect<A, PlatformError.PlatformError, R>,
    ): Effect.Effect<
      | { error: PlatformError.PlatformError; ok: false }
      | { ok: true; value: A },
      never,
      R
    > =>
      effect.pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
      );

    const mainResolved = yield* canonicalizePath(
      options.mainCheckout,
      true,
      options.onCanonicalize,
    );
    const mainCheckout = mainResolved.path;
    const rootResolved = yield* canonicalizePath(
      options.worktreeRoot,
      true,
      options.onCanonicalize,
    );
    const worktreeRoot = rootResolved.path;
    const worktreePaths: string[] = [];
    for (const worktreePath of options.worktreePaths) {
      const resolved = yield* canonicalizePath(
        worktreePath,
        true,
        options.onCanonicalize,
      );
      worktreePaths.push(resolved.path);
    }
    const skillsPath = path.join(mainCheckout, "skills");
    const shipped = yield* attempt(getShippedSkills(mainCheckout));
    if (!shipped.ok) {
      return {
        absentTargets: [],
        actions: [],
        errors: [
          {
            entry: null,
            kind: "shipped-skills",
            linkPath: null,
            message: "unreadable",
            skillsPath,
            target: null,
            targetDir: null,
            worktreePath: null,
          },
        ],
      };
    }

    for (const target of targetNames) {
      const resolvedTargetDir = yield* resolveTargetDir(target, {
        homeDir: options.homeDir,
        project: false,
        projectRoot: mainCheckout,
      });
      const targetStat = yield* attempt(fs.lstat(resolvedTargetDir));
      if (!targetStat.ok) {
        const resolvedDir = yield* canonicalizePath(
          resolvedTargetDir,
          false,
          options.onCanonicalize,
        );
        if (resolvedDir.issue !== null) {
          errors.push({
            entry: null,
            kind: "target",
            linkPath: null,
            message: "unreadable",
            target,
            targetDir: resolvedDir.path,
            worktreePath: null,
          });
          continue;
        }
        if (targetStat.error.reason._tag === "NotFound") {
          absentTargets.push({ dir: resolvedDir.path, target });
          continue;
        }
        errors.push({
          entry: null,
          kind: "target",
          linkPath: null,
          message: "unreadable",
          target,
          targetDir: resolvedDir.path,
          worktreePath: null,
        });
        continue;
      }
      const realDir = yield* attempt(fs.realPath(resolvedTargetDir));
      if (!realDir.ok) {
        const resolvedDir = yield* canonicalizePath(
          resolvedTargetDir,
          false,
          options.onCanonicalize,
        );
        if (resolvedDir.issue !== null) {
          errors.push({
            entry: null,
            kind: "target",
            linkPath: null,
            message: "unreadable",
            target,
            targetDir: resolvedDir.path,
            worktreePath: null,
          });
          continue;
        }
        if (realDir.error.reason._tag === "NotFound") {
          absentTargets.push({ dir: resolvedDir.path, target });
          continue;
        }
        errors.push({
          entry: null,
          kind: "target",
          linkPath: null,
          message: "unreadable",
          target,
          targetDir: resolvedDir.path,
          worktreePath: null,
        });
        continue;
      }
      const canonicalDir = realDir.value;
      const dirInfo = yield* attempt(fs.stat(canonicalDir));
      const directory = dirInfo.ok
        ? yield* attempt(fs.readDirectoryEntries(canonicalDir))
        : null;
      if (
        !dirInfo.ok ||
        dirInfo.value.type !== "Directory" ||
        !directory?.ok
      ) {
        errors.push({
          entry: null,
          kind: "target",
          linkPath: null,
          message: "unreadable",
          target,
          targetDir: canonicalDir,
          worktreePath: null,
        });
        continue;
      }

      for (const record of shipped.value) {
        const linkPath = path.join(canonicalDir, record.id);
        const stat = yield* attempt(fs.lstat(linkPath));
        if (!stat.ok) {
          if (stat.error.reason._tag === "NotFound") continue;
          errors.push({
            entry: record.id,
            kind: "entry",
            linkPath,
            message: stat.error.message,
            target,
            targetDir: canonicalDir,
            worktreePath: null,
          });
          continue;
        }
        if (stat.value.type !== "SymbolicLink") continue;
        const linkValue = yield* attempt(fs.readLink(linkPath));
        if (!linkValue.ok) {
          errors.push({
            entry: record.id,
            kind: "entry",
            linkPath,
            message: linkValue.error.message,
            target,
            targetDir: canonicalDir,
            worktreePath: null,
          });
          continue;
        }
        const resolvedTarget = yield* resolvePathWithSymlinks(
          canonicalDir,
          linkValue.value,
          true,
        );
        if (resolvedTarget.issue !== null) {
          errors.push({
            entry: record.id,
            kind: "entry",
            linkPath,
            message: "unreadable",
            target,
            targetDir: canonicalDir,
            worktreePath: null,
          });
          continue;
        }
        const targetPath = resolvedTarget.path;
        const sourcePath = path.resolve(record.dir);
        if (targetPath === sourcePath) continue;
        const owningWorktree = worktreePaths.find((worktreePath) =>
          isRelinkContained(targetPath, worktreePath, path),
        );
        let worktreePath: null | string = null;
        if (owningWorktree !== undefined) {
          worktreePath = owningWorktree;
        } else if (isRelinkContained(targetPath, worktreeRoot, path)) {
          worktreePath = worktreeRoot;
        }
        if (worktreePath === null) continue;
        actions.push({
          entry: record.id,
          linkPath,
          sourcePath,
          target,
          targetPath,
          worktreePath,
        });
      }
    }

    absentTargets.sort((left, right) =>
      left.target < right.target ? -1 : left.target > right.target ? 1 : 0,
    );
    actions.sort(compareRelinkKeys);
    errors.sort(compareRelinkKeys);
    return { absentTargets, actions, errors };
  });
}

const isRepoOwnedPath = (
  resolvedLink: string,
  skillsRoot: string,
  pathSeparator: string,
): boolean =>
  resolvedLink === skillsRoot ||
  resolvedLink.startsWith(`${skillsRoot}${pathSeparator}`);

const probeFromFileSystem = (fs: FileSystem.FileSystem): LinkCheckProbe => ({
  lstat: (targetPath) => fs.lstat(targetPath),
  readDirectoryEntries: (dir) => fs.readDirectoryEntries(dir),
  readLink: (targetPath) => fs.readLink(targetPath),
});

export function checkLinks(
  options: LinkCheckOptions,
): Effect.Effect<
  LinkCheckReport,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repoRoot = path.resolve(options.repoRoot);
    const skillsRoot = path.join(repoRoot, "skills");
    const shipped = yield* getShippedSkills(repoRoot);
    const installedIds = shipped.map((record) => record.id);
    const validIds = new Set(installedIds);
    const selected =
      options.targets.length > 0
        ? [...new Set(options.targets)]
        : [...defaultTargetNames];
    const probe = options.probe ?? probeFromFileSystem(fs);
    const report: LinkCheckReport = { targets: [] };

    const attempt = <A>(
      effect: Effect.Effect<A, PlatformError.PlatformError>,
    ): Effect.Effect<
      { error: PlatformError.PlatformError; ok: false } | { ok: true; value: A }
    > =>
      effect.pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
      );

    for (const target of selected) {
      const dir = yield* resolveTargetDir(target, options);
      const targetReport: TargetLinkCheckReport = {
        collisions: [],
        current: [],
        dir,
        errors: [],
        mismatched: [],
        missing: [],
        missingDirectory: false,
        stale: [],
        target,
      };
      const directory = yield* attempt(probe.readDirectoryEntries(dir));
      if (!directory.ok) {
        if (directory.error.reason._tag === "NotFound") {
          targetReport.missingDirectory = true;
          for (const id of installedIds) {
            targetReport.missing.push({ id, path: path.join(dir, id) });
          }
        } else {
          targetReport.errors.push(
            `Could not read ${dir}: ${directory.error.message}`,
          );
        }
        report.targets.push(targetReport);
        continue;
      }

      const entries = [...directory.value].sort((left, right) =>
        left.name.localeCompare(right.name),
      );
      for (const entry of entries) {
        if (validIds.has(entry.name)) continue;
        const entryPath = path.join(dir, entry.name);
        const stat = yield* attempt(probe.lstat(entryPath));
        if (!stat.ok) {
          targetReport.errors.push(
            `Could not inspect ${entryPath}: ${stat.error.message}`,
          );
          continue;
        }
        if (stat.value.type !== "SymbolicLink") continue;
        const link = yield* attempt(probe.readLink(entryPath));
        if (!link.ok) {
          targetReport.errors.push(
            `Could not read link ${entryPath}: ${link.error.message}`,
          );
          continue;
        }
        const resolvedLink = path.resolve(dir, link.value);
        if (isRepoOwnedPath(resolvedLink, skillsRoot, path.sep)) {
          targetReport.stale.push({ id: entry.name, path: entryPath });
        }
      }

      for (const record of shipped) {
        const source = path.resolve(record.dir);
        const targetPath = path.join(dir, record.id);
        const stat = yield* attempt(probe.lstat(targetPath));
        if (!stat.ok) {
          if (stat.error.reason._tag === "NotFound") {
            targetReport.missing.push({ id: record.id, path: targetPath });
          } else {
            targetReport.errors.push(
              `Could not inspect ${targetPath}: ${stat.error.message}`,
            );
          }
          continue;
        }
        if (stat.value.type !== "SymbolicLink") {
          targetReport.collisions.push({
            id: record.id,
            path: targetPath,
            reason: "path exists and is not a symlink",
          });
          continue;
        }
        const current = yield* attempt(probe.readLink(targetPath));
        if (!current.ok) {
          targetReport.errors.push(
            `Could not read link ${targetPath}: ${current.error.message}`,
          );
          continue;
        }
        const currentTarget = path.resolve(dir, current.value);
        if (currentTarget === source) {
          targetReport.current.push(record.id);
          continue;
        }
        if (isRepoOwnedPath(currentTarget, skillsRoot, path.sep)) {
          targetReport.mismatched.push({ id: record.id, path: targetPath });
          continue;
        }
        targetReport.collisions.push({
          id: record.id,
          path: targetPath,
          reason: `symlink points outside this repo (${currentTarget})`,
        });
      }
      report.targets.push(targetReport);
    }

    return report;
  });
}

export function linkSkills(
  options: LinkOptions,
): Effect.Effect<
  LinkReport,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repoRoot = path.resolve(options.repoRoot);
    const skillsRoot = path.join(repoRoot, "skills");
    const shipped = yield* getShippedSkills(repoRoot);
    const installedIds = shipped.map((record) => record.id);
    const validIds = new Set(installedIds);
    const selected =
      options.targets.length > 0
        ? [...new Set(options.targets)]
        : [...defaultTargetNames];
    const report: LinkReport = { errors: [], installedIds, targets: [] };

    const attempt = <A>(
      effect: Effect.Effect<A, PlatformError.PlatformError>,
    ): Effect.Effect<
      { error: PlatformError.PlatformError; ok: false } | { ok: true; value: A }
    > =>
      effect.pipe(
        Effect.map((value) => ({ ok: true as const, value })),
        Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
      );

    for (const target of selected) {
      const dir = yield* resolveTargetDir(target, options);
      const targetReport: TargetLinkReport = {
        collisions: [],
        dir,
        linked: [],
        removed: [],
        target,
        unchanged: [],
        updated: [],
      };
      const made = yield* attempt(fs.makeDirectory(dir, { recursive: true }));
      if (!made.ok) {
        report.errors.push(`Could not create ${dir}: ${made.error.message}`);
        report.targets.push(targetReport);
        continue;
      }

      const directory = yield* attempt(fs.readDirectoryEntries(dir));
      if (!directory.ok) {
        report.errors.push(`Could not read ${dir}: ${directory.error.message}`);
      } else {
        for (const entry of directory.value) {
          if (entry.type !== "SymbolicLink") continue;
          const entryPath = path.join(dir, entry.name);
          const link = yield* attempt(fs.readLink(entryPath));
          if (!link.ok) {
            report.errors.push(
              `Could not read link ${entryPath}: ${link.error.message}`,
            );
            continue;
          }
          const resolvedLink = path.resolve(dir, link.value);
          const owned = isRepoOwnedPath(resolvedLink, skillsRoot, path.sep);
          if (owned && !validIds.has(entry.name)) {
            const removed = yield* attempt(fs.remove(entryPath));
            if (removed.ok) {
              targetReport.removed.push(entry.name);
            } else {
              report.errors.push(
                `Could not remove stale link ${entryPath}: ${removed.error.message}`,
              );
            }
          }
        }
      }

      for (const record of shipped) {
        const source = path.resolve(record.dir);
        const targetPath = path.join(dir, record.id);
        const stat = yield* attempt(fs.lstat(targetPath));
        if (!stat.ok) {
          if (stat.error.reason._tag !== "NotFound") {
            report.errors.push(
              `Could not inspect ${targetPath}: ${stat.error.message}`,
            );
            continue;
          }
          const linked = yield* attempt(fs.symlink(source, targetPath));
          if (linked.ok) {
            targetReport.linked.push(record.id);
          } else {
            report.errors.push(
              `Could not link ${targetPath}: ${linked.error.message}`,
            );
          }
          continue;
        }
        if (stat.value.type !== "SymbolicLink") {
          targetReport.collisions.push({
            id: record.id,
            path: targetPath,
            reason: "path exists and is not a symlink",
          });
          continue;
        }
        const current = yield* attempt(fs.readLink(targetPath));
        if (!current.ok) {
          report.errors.push(
            `Could not read link ${targetPath}: ${current.error.message}`,
          );
          continue;
        }
        const currentTarget = path.resolve(dir, current.value);
        if (currentTarget === source) {
          targetReport.unchanged.push(record.id);
          continue;
        }
        const owned = isRepoOwnedPath(currentTarget, skillsRoot, path.sep);
        if (!owned && options.force !== true) {
          targetReport.collisions.push({
            id: record.id,
            path: targetPath,
            reason: `symlink points outside this repo (${currentTarget})`,
          });
          continue;
        }
        const removed = yield* attempt(fs.remove(targetPath));
        if (!removed.ok) {
          report.errors.push(
            `Could not replace ${targetPath}: ${removed.error.message}`,
          );
          continue;
        }
        const linked = yield* attempt(fs.symlink(source, targetPath));
        if (linked.ok) {
          targetReport.updated.push(record.id);
        } else {
          report.errors.push(
            `Could not update ${targetPath}: ${linked.error.message}`,
          );
        }
      }

      report.targets.push(targetReport);
    }

    return report;
  });
}

export function resolveTargetDir(
  name: TargetName,
  options: Pick<LinkOptions, "homeDir" | "project" | "projectRoot">,
): Effect.Effect<string, never, Path.Path> {
  return Effect.gen(function* () {
    const path = yield* Path.Path;
    const segments = options.project ? projectPaths[name] : globalPaths[name];
    const base = options.project ? options.projectRoot : options.homeDir;
    return path.resolve(base, ...segments);
  });
}
