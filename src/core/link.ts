import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { join, resolve, sep } from "node:path";
import { Effect } from "effect";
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

export const defaultTargetNames: ReadonlyArray<TargetName> = ["claude", "agents"];

const globalPaths: Record<TargetName, ReadonlyArray<string>> = {
  claude: [".claude", "skills"],
  agents: [".agents", "skills"],
  opencode: [".config", "opencode", "skills"],
  copilot: [".copilot", "skills"],
  cursor: [".cursor", "skills"],
  gemini: [".gemini", "skills"],
  "codex-legacy": [".codex", "skills"],
};

const projectPaths: Record<TargetName, ReadonlyArray<string>> = {
  claude: [".claude", "skills"],
  agents: [".agents", "skills"],
  opencode: [".opencode", "skills"],
  copilot: [".github", "skills"],
  cursor: [".cursor", "skills"],
  gemini: [".gemini", "skills"],
  "codex-legacy": [".codex", "skills"],
};

export type TargetLinkReport = {
  target: TargetName;
  dir: string;
  linked: Array<string>;
  updated: Array<string>;
  unchanged: Array<string>;
  removed: Array<string>;
  collisions: Array<{ id: string; path: string; reason: string }>;
};

export type LinkReport = {
  targets: Array<TargetLinkReport>;
  installedIds: Array<string>;
  errors: Array<string>;
};

export type LinkOptions = {
  repoRoot: string;
  homeDir: string;
  projectRoot: string;
  project: boolean;
  targets: ReadonlyArray<TargetName>;
  force?: boolean;
};

export function resolveTargetDir(
  name: TargetName,
  options: Pick<LinkOptions, "homeDir" | "projectRoot" | "project">,
): string {
  const segments = options.project ? projectPaths[name] : globalPaths[name];
  const base = options.project ? options.projectRoot : options.homeDir;
  return resolve(base, ...segments);
}

export function linkSkills(options: LinkOptions): Effect.Effect<LinkReport> {
  return Effect.sync(() => linkSkillsSync(options));
}

function linkSkillsSync(options: LinkOptions): LinkReport {
  const repoRoot = resolve(options.repoRoot);
  const skillsRoot = join(repoRoot, "skills");
  const shipped = getShippedSkills(repoRoot);
  const installedIds = shipped.map((record) => record.id);
  const validIds = new Set(installedIds);
  const selected = options.targets.length > 0 ? [...new Set(options.targets)] : [...defaultTargetNames];
  const report: LinkReport = { targets: [], installedIds, errors: [] };

  for (const target of selected) {
    const dir = resolveTargetDir(target, options);
    const targetReport: TargetLinkReport = {
      target,
      dir,
      linked: [],
      updated: [],
      unchanged: [],
      removed: [],
      collisions: [],
    };
    try {
      mkdirSync(dir, { recursive: true });
    } catch (error) {
      report.errors.push(`Could not create ${dir}: ${errorMessage(error)}`);
      report.targets.push(targetReport);
      continue;
    }

    for (const entry of safeReaddir(dir)) {
      const entryPath = join(dir, entry);
      let stat;
      try {
        stat = lstatSync(entryPath);
      } catch {
        continue;
      }
      if (!stat.isSymbolicLink()) continue;
      let resolvedLink: string;
      try {
        resolvedLink = resolve(dir, readlinkSync(entryPath));
      } catch {
        continue;
      }
      const owned = resolvedLink === skillsRoot || resolvedLink.startsWith(skillsRoot + sep);
      if (owned && !validIds.has(entry)) {
        try {
          unlinkSync(entryPath);
          targetReport.removed.push(entry);
        } catch (error) {
          report.errors.push(`Could not remove stale link ${entryPath}: ${errorMessage(error)}`);
        }
      }
    }

    for (const record of shipped) {
      const source = resolve(record.dir);
      const targetPath = join(dir, record.id);
      if (!existsSync(targetPath) && !isSymlink(targetPath)) {
        try {
          symlinkSync(source, targetPath, "dir");
          targetReport.linked.push(record.id);
        } catch (error) {
          report.errors.push(`Could not link ${targetPath}: ${errorMessage(error)}`);
        }
        continue;
      }
      let stat;
      try {
        stat = lstatSync(targetPath);
      } catch (error) {
        report.errors.push(`Could not inspect ${targetPath}: ${errorMessage(error)}`);
        continue;
      }
      if (!stat.isSymbolicLink()) {
        targetReport.collisions.push({
          id: record.id,
          path: targetPath,
          reason: "path exists and is not a symlink",
        });
        continue;
      }
      let currentTarget: string;
      try {
        currentTarget = resolve(dir, readlinkSync(targetPath));
      } catch (error) {
        report.errors.push(`Could not read link ${targetPath}: ${errorMessage(error)}`);
        continue;
      }
      if (currentTarget === source) {
        targetReport.unchanged.push(record.id);
        continue;
      }
      const owned = currentTarget === skillsRoot || currentTarget.startsWith(skillsRoot + sep);
      if (!owned && !options.force) {
        targetReport.collisions.push({
          id: record.id,
          path: targetPath,
          reason: `symlink points outside this repo (${currentTarget})`,
        });
        continue;
      }
      try {
        unlinkSync(targetPath);
        symlinkSync(source, targetPath, "dir");
        targetReport.updated.push(record.id);
      } catch (error) {
        report.errors.push(`Could not update ${targetPath}: ${errorMessage(error)}`);
      }
    }

    report.targets.push(targetReport);
  }

  return report;
}

function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function safeReaddir(dir: string): Array<string> {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
