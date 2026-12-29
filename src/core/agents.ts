import { Effect, FileSystem, Path, type PlatformError } from "effect";

import { writeTextFileSafely } from "./atomic-write";
import { resolvePathWithSymlinks } from "./canonical-path";
import { AgentsPointerError, TrackerConfigError } from "./errors";
import { readOptionalTrackerConfigFile, trackerConfigPath } from "./tracker";

export const agentsPointerHeading = "## Agent skills";
export const agentsPointerTarget = "docs/agents/issue-tracker.md";

export type AgentsPointerAction = "created" | "unchanged" | "updated";

export interface AgentsPointerMerge {
  action: AgentsPointerAction;
  content: string;
}

export function agentsFilePath(
  repoRoot: string,
): Effect.Effect<string, never, Path.Path> {
  return Effect.gen(function* () {
    const path = yield* Path.Path;
    return path.join(path.resolve(repoRoot), "AGENTS.md");
  });
}

export function mergeAgentsPointer(
  raw: string | undefined,
): AgentsPointerMerge {
  if (raw === undefined) {
    return {
      action: "created",
      content: `# AGENTS.md\n\nGuidance for agents working in this repo.\n\n${renderAgentsPointerSection()}`,
    };
  }
  if (raw.trim().length === 0) {
    return {
      action: "updated",
      content: `# AGENTS.md\n\nGuidance for agents working in this repo.\n\n${renderAgentsPointerSection()}`,
    };
  }
  if (raw.includes(agentsPointerTarget)) {
    return { action: "unchanged", content: raw };
  }

  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(/\r?\n/);
  const headingIndex = lines.findIndex(
    (line) => line.trim() === agentsPointerHeading,
  );
  if (headingIndex !== -1) {
    const before = lines.slice(0, headingIndex + 1);
    let rest = lines.slice(headingIndex + 1);
    while (rest.length > 0 && (rest[0] ?? "").trim() === "") {
      rest = rest.slice(1);
    }
    const hasContent = rest.some((line) => line.trim().length > 0);
    const merged = hasContent
      ? [...before, "", pointerLine(), "", ...rest]
      : [...before, "", pointerLine(), ""];
    return { action: "updated", content: merged.join(eol) };
  }

  const trimmed = raw.replace(/\r?\n+$/, "");
  const section = renderAgentsPointerSection().replace(/\n/g, eol);
  return { action: "updated", content: `${trimmed}${eol}${eol}${section}` };
}

export function renderAgentsPointerSection(): string {
  return `${agentsPointerHeading}\n\n${pointerLine()}\n`;
}

export function writeAgentsPointerFile(options: {
  root: string;
}): Effect.Effect<
  { action: AgentsPointerAction; path: string; pointer: string },
  AgentsPointerError | PlatformError.PlatformError | TrackerConfigError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = path.resolve(options.root);
    const trackerPath = yield* trackerConfigPath(root);
    const trackerConfig = yield* readOptionalTrackerConfigFile(root);
    if (trackerConfig === null) {
      return yield* Effect.fail(
        new AgentsPointerError({
          message: `missing tracker config at ${trackerPath}; run init-tracker.mjs first`,
        }),
      );
    }

    const rootReal = yield* fs.realPath(root);
    const targetPath = path.join(root, "AGENTS.md");
    const realTargetPath = path.join(rootReal, "AGENTS.md");
    const resolved = yield* resolvePathWithSymlinks(
      rootReal,
      "AGENTS.md",
      true,
    );
    if (resolved.issue !== null || resolved.path !== realTargetPath) {
      return yield* Effect.fail(
        new AgentsPointerError({
          message: `AGENTS.md resolves outside its expected path at ${realTargetPath}`,
        }),
      );
    }
    const exists = yield* fs.exists(targetPath);
    const raw = exists ? yield* fs.readFileString(targetPath) : undefined;
    const merged = mergeAgentsPointer(raw);
    if (merged.action !== "unchanged") {
      yield* writeTextFileSafely(fs, path, targetPath, merged.content);
    }
    return {
      action: merged.action,
      path: targetPath,
      pointer: agentsPointerTarget,
    };
  });
}

function pointerLine(): string {
  return `Read [${agentsPointerTarget}](${agentsPointerTarget}) for tracker config, labels, and ticket rules.`;
}
