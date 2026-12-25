import { Effect, FileSystem, Path, type PlatformError } from "effect";

export interface ResolvedPath {
  issue: "loop" | "unreadable" | null;
  path: string;
}

interface AttemptFailure {
  error: PlatformError.PlatformError;
  ok: false;
}

type AttemptResult<A> = AttemptFailure | { ok: true; value: A };

const attempt = <A, R = never>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<AttemptResult<A>, never, R> =>
  effect.pipe(
    Effect.map((value) => ({ ok: true as const, value })),
    Effect.catch((error) => Effect.succeed({ error, ok: false as const })),
  );

export const resolvePathWithSymlinks = (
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

export const isInside = (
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

export const containsOrEqual = (
  child: string,
  parent: string,
  path: Path.Path,
): boolean => child === parent || isInside(child, parent, path);

export const canonicalizePath = (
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
