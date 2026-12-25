import {
  Effect,
  FileSystem,
  Path,
  type PlatformError,
  Random,
} from "effect";

export interface GitignoreWriteOps {
  candidate?: (
    attempt: number,
    directory: string,
  ) => Effect.Effect<string, never>;
  createTempFile?: (
    directory: string,
    content: string,
    mode: number,
  ) => Effect.Effect<
    | { alreadyExists?: boolean; message: string; ok: false; }
    | { ok: true; tempPath: string },
    never,
    FileSystem.FileSystem | Path.Path
  >;
  removeTemp?: (
    tempPath: string,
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

const defaultRemoveTemp = (
  tempPath: string,
): Effect.Effect<
  { message: string; ok: false } | { ok: true },
  never,
  FileSystem.FileSystem
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const removed = yield* attempt(fs.remove(tempPath));
    if (!removed.ok) {
      return { message: removed.error.message, ok: false as const };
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

const defaultCandidate =
  (path: Path.Path) =>
  (
    _attempt: number,
    directory: string,
  ): Effect.Effect<string, never> =>
    Effect.gen(function* () {
      const left = yield* Random.nextInt;
      const right = yield* Random.nextInt;
      return path.join(
        directory,
        `.gitignore-${left.toString(36)}-${right.toString(36)}.tmp`,
      );
    });

const defaultCreateTempFile = (
  ops: GitignoreWriteOps,
  attemptNumber: number,
  directory: string,
  content: string,
  mode: number,
): Effect.Effect<
  | { alreadyExists?: boolean; message: string; ok: false; }
  | { ok: true; tempPath: string },
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const candidate = yield* (
      ops.candidate ?? defaultCandidate(path)
    )(attemptNumber, directory);
    const created = yield* Effect.scoped(
      Effect.gen(function* () {
        const opened = yield* attempt(
          fs.open(candidate, { flag: "wx", mode, noFollow: true }),
        );
        if (!opened.ok) {
          if (opened.error.reason._tag === "AlreadyExists") {
            return {
              kind: "already-exists" as const,
              message: opened.error.message,
            };
          }
          return { kind: "error" as const, message: opened.error.message };
        }
        const written = yield* attempt(
          opened.value.writeAll(new TextEncoder().encode(content)),
        );
        if (!written.ok) {
          return { kind: "write-error" as const, message: written.error.message };
        }
        return { kind: "ok" as const, tempPath: candidate };
      }),
    );
    if (created.kind === "already-exists") {
      return {
        alreadyExists: true,
        message: created.message,
        ok: false as const,
      };
    }
    if (created.kind === "error") {
      return { message: created.message, ok: false as const };
    }
    if (created.kind === "write-error") {
      yield* defaultRemoveTemp(candidate);
      return { message: created.message, ok: false as const };
    }
    return { ok: true as const, tempPath: created.tempPath };
  });

export const writeGitignoreEntry = (options: {
  entry: string;
  existing: string;
  gitignorePath: string;
  ops?: GitignoreWriteOps;
}): Effect.Effect<
  WriteGitignoreEntryResult,
  never,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const content = appendGitignoreEntry(options.existing, options.entry);
    const directory = path.dirname(options.gitignorePath);
    const ops = options.ops ?? {};
    let mode = 0o644;
    const targetStat = yield* attempt(fs.lstat(options.gitignorePath));
    if (targetStat.ok && targetStat.value.type === "File") {
      mode = targetStat.value.mode & 0o777;
    }
    let created: null | { tempPath: string } = null;
    for (let attemptNumber = 1; attemptNumber <= 10; attemptNumber += 1) {
      const result =
        ops.createTempFile === undefined
          ? yield* defaultCreateTempFile(
              ops,
              attemptNumber,
              directory,
              content,
              mode,
            )
          : yield* ops.createTempFile(directory, content, mode);
      if (result.ok) {
        created = { tempPath: result.tempPath };
        break;
      }
      if (result.alreadyExists === true) continue;
      return {
        message: result.message,
        ok: false as const,
        tempRemoved: false,
      };
    }
    if (created === null) {
      return {
        message: "could not create unique temp file",
        ok: false as const,
        tempRemoved: false,
      };
    }
    const renameTemp = ops.renameTemp ?? defaultRenameTemp;
    const renamed = yield* renameTemp(created.tempPath, options.gitignorePath);
    if (!renamed.ok) {
      const removeTemp = ops.removeTemp ?? defaultRemoveTemp;
      const removed = yield* removeTemp(created.tempPath);
      return {
        message: renamed.message,
        ok: false as const,
        tempRemoved: removed.ok,
      };
    }
    return { content, ok: true as const };
  });
