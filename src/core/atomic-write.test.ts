import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { writeTextFileSafely } from "./atomic-write";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-atomic-write-"));
  tempRoots.push(root);
  return root;
}

const writeSafely = (destination: string, content: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* writeTextFileSafely(fs, path, destination, content);
  });

describe("writeTextFileSafely", () => {
  it.effect("writes a new file with default mode and preserves existing mode", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const destination = join(root, "file.txt");
      yield* live(writeSafely(destination, "first\n"));
      expect(readFileSync(destination, "utf8")).toBe("first\n");
      expect(statSync(destination).mode & 0o777).toBe(0o644);

      chmodSync(destination, 0o600);
      yield* live(writeSafely(destination, "second\n"));
      expect(readFileSync(destination, "utf8")).toBe("second\n");
      expect(statSync(destination).mode & 0o777).toBe(0o600);
    }),
  );

  it.effect("removes its own temporary file when rename fails", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const destination = join(root, "destination");
      mkdirSync(destination);
      const error = yield* Effect.flip(live(writeSafely(destination, "content\n")));
      expect(error).toBeDefined();
      expect(readdirSync(root).filter((entry) => entry.endsWith(".tmp"))).toEqual([]);
      expect(existsSync(destination)).toBe(true);
    }),
  );

  it.effect("returns the open failure without deleting an existing sibling", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const destination = join(root, "readonly", "file.txt");
      mkdirSync(join(root, "readonly"));
      writeFileSync(join(root, "readonly", "existing.txt"), "keep\n", "utf8");
      chmodSync(join(root, "readonly"), 0o555);
      const error = yield* Effect.flip(live(writeSafely(destination, "content\n")));
      expect(error).toBeDefined();
      expect(readFileSync(join(root, "readonly", "existing.txt"), "utf8")).toBe("keep\n");
      chmodSync(join(root, "readonly"), 0o755);
    }),
  );
});
