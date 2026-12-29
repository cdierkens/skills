import { Effect, FileSystem, Path, PlatformError, Random, Result } from "effect";

export const writeTextFileSafely = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  destination: string,
  content: string,
): Effect.Effect<void, PlatformError.PlatformError> =>
  Effect.gen(function* () {
    const parent = path.dirname(destination);
    yield* fs.makeDirectory(parent, { recursive: true });
    const existing = yield* Effect.result(fs.lstat(destination));
    const mode =
      Result.isSuccess(existing) && existing.success.type === "File"
        ? existing.success.mode & 0o777
        : 0o644;
    const base = path.basename(destination);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const left = yield* Random.nextInt;
      const right = yield* Random.nextInt;
      const temporaryPath = path.join(
        parent,
        `.${base}.${left.toString(36)}-${right.toString(36)}.tmp`,
      );
      const written = yield* Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* Effect.result(
            fs.open(temporaryPath, {
              flag: "wx",
              mode,
              noFollow: true,
            }),
          );
          if (Result.isFailure(opened)) {
            return { error: opened.failure, kind: "open-failed" as const };
          }
          const writeResult = yield* Effect.result(
            opened.success.writeAll(new TextEncoder().encode(content)),
          );
          if (Result.isFailure(writeResult)) {
            return { error: writeResult.failure, kind: "write-failed" as const };
          }
          return { kind: "ok" as const };
        }),
      );
      if (written.kind === "open-failed") {
        if (written.error.reason._tag === "AlreadyExists") continue;
        return yield* Effect.fail(written.error);
      }
      if (written.kind === "write-failed") {
        yield* Effect.result(fs.remove(temporaryPath));
        return yield* Effect.fail(written.error);
      }
      const renamed = yield* Effect.result(
        fs.rename(temporaryPath, destination),
      );
      if (Result.isFailure(renamed)) {
        yield* Effect.result(fs.remove(temporaryPath));
        return yield* Effect.fail(renamed.failure);
      }
      return;
    }

    return yield* Effect.fail(
      PlatformError.systemError({
        _tag: "Unknown",
        description: "could not create a unique temporary file",
        method: "writeTextFileSafely",
        module: "FileSystem",
        pathOrDescriptor: destination,
      }),
    );
  });
