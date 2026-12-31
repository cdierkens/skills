import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  CommandOptions,
  CommandResult,
  CommandRunner,
} from "../../../core/tracker/types";

import { SdlcStatusJsonSchema } from "../../../core/sdlc-state";
import { defaultGitHubTrackerConfig } from "../../../core/tracker/config";
import { renderTrackerConfigMarkdown } from "../../../core/tracker/config";
import { entrypointMatches, runSdlcScript } from "./sdlc";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

const live = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> => Effect.provide(effect, NodeServices.layer);

const runSync = (
  command: string,
  args: readonly string[],
  options?: CommandOptions,
): CommandResult => {
  const result = spawnSync(command, [...args], {
    cwd: options?.cwd,
    encoding: "utf8",
    env: { ...process.env, ...(options?.env ?? {}) },
  });
  return {
    exitCode: result.status ?? 1,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? "",
  };
};

const write = (root: string, relative: string, content: string): void => {
  const full = join(root, relative);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, content, "utf8");
};

const setupRepo = (): string => {
  const root = mkdtempSync(join(tmpdir(), "route-sdlc-"));
  tempRoots.push(root);
  write(
    root,
    "docs/agents/issue-tracker.md",
    renderTrackerConfigMarkdown(defaultGitHubTrackerConfig),
  );
  const git = (args: readonly string[]): void => {
    const result = runSync("git", args, { cwd: root });
    expect(result.exitCode).toBe(0);
  };
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test"]);
  git(["config", "commit.gpgsign", "false"]);
  git(["add", "-A"]);
  git(["commit", "-q", "-m", "init"]);
  return root;
};

const ghRunner = (issueBody: string): CommandRunner => (command, args) => {
  if (command === "gh") {
    if (args[0] === "issue" && args[1] === "view") {
      return Effect.succeed({
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify({
          body: issueBody,
          labels: [{ name: "stage:plan" }],
          number: 71,
          state: "OPEN",
          title: "Route ticket",
          url: "https://github.com/owner/repo/issues/71",
        }),
      });
    }
    if (args[0] === "repo" && args[1] === "view") {
      return Effect.succeed({
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify({ nameWithOwner: "owner/repo" }),
      });
    }
    if (args[0] === "api") {
      return Effect.succeed({
        exitCode: 0,
        stderr: "",
        stdout: JSON.stringify([
          [
            {
              body: issueBody,
              html_url: "https://github.com/owner/repo/issues/71",
              labels: [{ name: "stage:plan" }],
              number: 71,
              state: "open",
              title: "Route ticket",
            },
          ],
        ]),
      });
    }
  }
  return Effect.succeed({ exitCode: 1, stderr: "unexpected", stdout: "" });
};

describe("route-sdlc script", () => {
  it.effect("extracts --root and returns status JSON", () =>
    live(
      Effect.gen(function* () {
        const root = setupRepo();
        const result = yield* runSdlcScript(
          ["status", "--ticket", "71", "--root", root, "--json"],
          ghRunner("## Problem\n\nBody\n"),
          () => "2026-12-31T00:00:00.000Z",
        );
        expect(result.exitCode).toBe(0);
        const decoded = yield* Schema.decodeUnknownEffect(
          Schema.fromJsonString(SdlcStatusJsonSchema),
        )(result.stdout);
        expect(decoded.ticket).toBe(71);
        expect(decoded.nextReason).toBe("legacy-missing-record");
        expect(decoded.warnings[0]?.kind).toBe("legacy-ticket");
      }),
    ),
  );

  it.effect("rejects missing and duplicate --root values", () =>
    live(
      Effect.gen(function* () {
        const missing = yield* runSdlcScript(
          ["status", "--ticket", "71", "--root"],
          ghRunner(""),
        );
        expect(missing.exitCode).toBe(1);
        expect(missing.stderr).toContain("error: --root requires a path");
        expect(missing.stderr).toContain(
          "remediation: node scripts/sdlc.mjs <status|check|record> [options]",
        );
        const duplicate = yield* runSdlcScript(
          ["status", "--ticket", "71", "--root", "/tmp/a", "--root=/tmp/b"],
          ghRunner(""),
        );
        expect(duplicate.exitCode).toBe(1);
        expect(duplicate.stderr).toContain("error: --root requires a path");
        const optionAsValue = yield* runSdlcScript(
          ["status", "--ticket", "71", "--root", "--json"],
          ghRunner(""),
        );
        expect(optionAsValue.exitCode).toBe(1);
        expect(optionAsValue.stderr).toContain("error: --root requires a path");
      }),
    ),
  );

  it.effect("recognizes a symlinked entrypoint and runs the linked bundle", () =>
    live(
      Effect.gen(function* () {
        const root = mkdtempSync(join(tmpdir(), "route-sdlc-link-"));
        tempRoots.push(root);
        const realScript = join(
          process.cwd(),
          "skills/sdlc/route-sdlc/scripts/sdlc.mjs",
        );
        symlinkSync(realScript, join(root, "sdlc.mjs"));
        const matches = yield* entrypointMatches(
          join(root, "sdlc.mjs"),
          pathToFileURL(realScript).href,
        );
        expect(matches).toBe(true);
        const result = spawnSync(
          process.execPath,
          [join(root, "sdlc.mjs"), "--help"],
          { encoding: "utf8" },
        );
        expect(result.status).toBe(0);
        expect(result.stdout).toContain("Usage: node scripts/sdlc.mjs");
      }),
    ),
  );

  it("ships the generated bundle with its banner", () => {
    const bundle = join(
      process.cwd(),
      "skills/sdlc/route-sdlc/scripts/sdlc.mjs",
    );
    expect(existsSync(bundle)).toBe(true);
    expect(readFileSync(bundle, "utf8")).toContain(
      "GENERATED from src/skill-scripts/sdlc/route-sdlc/sdlc.ts",
    );
  });
});
