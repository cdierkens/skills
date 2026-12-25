import { Effect, FileSystem, Path, type PlatformError } from "effect";

export interface GitignoreWriteOps {
  removeTemp?: (
    path: string,
  ) => Effect.Effect<
    { message: string; ok: false } | { ok: true },
    never,
    FileSystem.FileSystem
  >;
  renameTemp?: (
    tempPath: string,
    targetPath: string,
  ) => Effect.Effect<
    { message: string; ok: false } | { ok: true },
    never,
    FileSystem.FileSystem | Path.Path
  >;
  writeTemp?: (
    path: string,
    content: string,
    mode: number,
  ) => Effect.Effect<
    { message: string; ok: false } | { ok: true },
    never,
    FileSystem.FileSystem
  >;
}

export type WriteGitignoreEntryResult =
  | { content: string; ok: true }
  | { message: string; ok: false; tempRemoved: boolean };

export const parseWorktreeRootConfig = (
  raw: string,
):
  | { ok: false; reason: string }
  | { ok: true; value: null | string } => {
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
  if (values.length === 0) return { ok: true, value: null };
  if (values.length > 1) {
    return { ok: false, reason: "duplicate Worktree root line" };
  }
  const value = values[0] ?? "";
  if (value.length === 0) {
    return { ok: false, reason: "empty Worktree root value" };
  }
  return { ok: true, value };
};

export const worktreeRootEntry = (relativeRoot: string): string =>
  `/${relativeRoot}/`;

export const appendGitignoreEntry = (
  existing: string,
  entry: string,
): string =>
  existing === ""
    ? `${entry}\n`
    : existing.endsWith("\n")
      ? `${existing}${entry}\n`
      : `${existing}\n${entry}\n`;

const attempt = <A, R = never>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<
  { error: PlatformError.PlatformError; ok: false } | { ok: true; value: A },
  never,
  R
> =>
  effect.pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
  );

const defaultWriteTemp = (
  path: string,
  content: string,
  mode: number,
): Effect.Effect<
  { message: string; ok: false } | { ok: true },
  never,
  FileSystem.FileSystem
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const written = yield* attempt(fs.writeFileString(path, content));
    if (!written.ok) {
      return { message: written.error.message, ok: false as const };
    }
    const changed = yield* attempt(fs.chmod(path, mode));
    if (!changed.ok) {
      return { message: changed.error.message, ok: false as const };
    }
    return { ok: true as const };
  });

const defaultRenameTemp = (
  tempPath: string,
  targetPath: string,
): Effect.Effect<
  { message: string; ok: false } | { ok: true },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const renamed = yield* attempt(fs.rename(tempPath, targetPath));
    if (!renamed.ok) {
      return { message: renamed.error.message, ok: false as const };
    }
    return { ok: true as const };
  });

const defaultRemoveTemp = (
  path: string,
): Effect.Effect<
  { message: string; ok: false } | { ok: true },
  never,
  FileSystem.FileSystem
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const removed = yield* attempt(fs.remove(path));
    if (!removed.ok) {
      return { message: removed.error.message, ok: false as const };
    }
    return { ok: true as const };
  });

export const writeGitignoreEntry = (options: {
  entry: string;
  existing: string;
  gitignorePath: string;
  ops?: GitignoreWriteOps;
  tempPath?: string;
}): Effect.Effect<
  WriteGitignoreEntryResult,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const content = appendGitignoreEntry(options.existing, options.entry);
    const tempPath = options.tempPath ?? `${options.gitignorePath}.tmp`;
    let mode = 0o644;
    const targetStat = yield* attempt(fs.lstat(options.gitignorePath));
    if (targetStat.ok && targetStat.value.type === "File") {
      mode = targetStat.value.mode & 0o777;
    }
    void path;
    const writeTemp = options.ops?.writeTemp ?? defaultWriteTemp;
    const renameTemp = options.ops?.renameTemp ?? defaultRenameTemp;
    const removeTemp = options.ops?.removeTemp ?? defaultRemoveTemp;
    const written = yield* writeTemp(tempPath, content, mode);
    if (!written.ok) {
      const removed = yield* removeTemp(tempPath);
      return {
        message: written.message,
        ok: false as const,
        tempRemoved: removed.ok,
      };
    }
    const renamed = yield* renameTemp(tempPath, options.gitignorePath);
    if (!renamed.ok) {
      const removed = yield* removeTemp(tempPath);
      return {
        message: renamed.message,
        ok: false as const,
        tempRemoved: removed.ok,
      };
    }
    return { content, ok: true as const };
  });
