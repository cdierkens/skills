import { Effect, FileSystem, Path, type PlatformError } from "effect";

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

export interface TargetLinkReport {
  collisions: { id: string; path: string; reason: string }[];
  dir: string;
  linked: string[];
  removed: string[];
  target: TargetName;
  unchanged: string[];
  updated: string[];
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
          const owned =
            resolvedLink === skillsRoot ||
            resolvedLink.startsWith(`${skillsRoot}${path.sep}`);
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
        const owned =
          currentTarget === skillsRoot ||
          currentTarget.startsWith(`${skillsRoot}${path.sep}`);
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
