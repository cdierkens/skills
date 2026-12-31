import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CommandResult, CommandRunner, TrackerConfig } from "../../../core/tracker";

import {
  defaultGitHubTrackerConfig,
  renderTrackerConfigMarkdown,
  requiredLabelsForConfig,
} from "../../../core/tracker";
import { ensureLabels } from "./ensure-labels";

const tempRoots: string[] = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { force: true, recursive: true });
  }
});

function fakeGh(config: TrackerConfig, options?: { existing?: boolean }): {
  calls: (readonly string[])[];
  run: CommandRunner;
} {
  const calls: (readonly string[])[] = [];
  const labels = requiredLabelsForConfig(config).map((label) => ({
    color: label.color ?? "",
    description: label.description ?? "",
    name: label.name,
  }));
  const run: CommandRunner = (_command, args) =>
    Effect.sync((): CommandResult => {
      calls.push([...args]);
      if (args[0] === "label" && args[1] === "list") {
        return {
          exitCode: 0,
          stderr: "",
          stdout: JSON.stringify(options?.existing === true ? labels : []),
        };
      }
      if (args[0] === "label" && args[1] === "create") {
        return { exitCode: 0, stderr: "", stdout: "" };
      }
      return { exitCode: 1, stderr: "unexpected", stdout: "" };
    });
  return { calls, run };
}

function live<A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> {
  return Effect.provide(effect, NodeServices.layer);
}

function tempRepo(markdown: string): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-ensure-labels-"));
  tempRoots.push(root);
  mkdirSync(join(root, "docs", "agents"), { recursive: true });
  writeFileSync(join(root, "docs", "agents", "issue-tracker.md"), markdown, "utf8");
  return root;
}

describe("ensureLabels", () => {
  it.effect("reports missing ticket-body sections in preview without creating labels", () =>
    Effect.gen(function* () {
      const root = tempRepo(
        renderTrackerConfigMarkdown().replace("## Follow-up\n", ""),
      );
      const { calls, run } = fakeGh(defaultGitHubTrackerConfig);
      const result = yield* live(
        ensureLabels({ root, run }),
      );
      expect(result.applied).toBe(false);
      expect(result.ok).toBe(false);
      expect(result.missingConfigKeys).toEqual([]);
      expect(result.missingConfigSections).toEqual(["## Follow-up"]);
      expect(calls.some((args) => args[1] === "create")).toBe(false);
    }),
  );

  it.effect("reports missing config keys for an old config", () =>
    Effect.gen(function* () {
      const root = tempRepo(
        renderTrackerConfigMarkdown({
          ...defaultGitHubTrackerConfig,
          labels: { bug: "bug" },
        }),
      );
      const { calls, run } = fakeGh(defaultGitHubTrackerConfig);
      const result = yield* live(ensureLabels({ root, run }));
      expect(result.ok).toBe(false);
      expect(result.missingConfigKeys.length).toBeGreaterThan(0);
      expect(result.missingConfigSections).toEqual([]);
      expect(calls.some((args) => args[1] === "create")).toBe(false);
    }),
  );

  it.effect("reports combined key and section gaps", () =>
    Effect.gen(function* () {
      const root = tempRepo(
        renderTrackerConfigMarkdown({
          ...defaultGitHubTrackerConfig,
          labels: { bug: "bug" },
        }).replace("## Problem\n", ""),
      );
      const { run } = fakeGh(defaultGitHubTrackerConfig);
      const result = yield* live(ensureLabels({ root, run }));
      expect(result.ok).toBe(false);
      expect(result.missingConfigKeys.length).toBeGreaterThan(0);
      expect(result.missingConfigSections).toEqual(["## Problem"]);
    }),
  );

  it.effect("previews and applies no-ticket from defaults for an old config", () =>
    Effect.gen(function* () {
      const oldConfig = {
        ...defaultGitHubTrackerConfig,
        labels: { ...defaultGitHubTrackerConfig.labels, "no-ticket": "" },
      };
      const root = tempRepo(renderTrackerConfigMarkdown(oldConfig));
      const preview = yield* live(
        ensureLabels({ root, run: fakeGh(defaultGitHubTrackerConfig, { existing: false }).run }),
      );
      expect(preview.ok).toBe(true);
      expect(preview.missingConfigKeys).toEqual([]);
      expect(preview.missing).toContain("no-ticket");
      const apply = yield* live(
        ensureLabels({
          apply: true,
          root,
          run: fakeGh(defaultGitHubTrackerConfig, { existing: false }).run,
        }),
      );
      expect(apply.ok).toBe(true);
      expect(apply.created).toContain("no-ticket");
    }),
  );

  it.effect("applies a complete config without creating existing labels", () =>
    Effect.gen(function* () {
      const root = tempRepo(renderTrackerConfigMarkdown());
      const { calls, run } = fakeGh(defaultGitHubTrackerConfig, {
        existing: true,
      });
      const result = yield* live(ensureLabels({ apply: true, root, run }));
      expect(result.applied).toBe(true);
      expect(result.ok).toBe(true);
      expect(result.existing.length).toBeGreaterThan(0);
      expect(result.existing).toContain("blocked");
      expect(result.created).toEqual([]);
      expect(result.missing).toEqual([]);
      expect(result.missingConfigKeys).toEqual([]);
      expect(result.missingConfigSections).toEqual([]);
      expect(calls.some((args) => args[1] === "create")).toBe(false);
    }),
  );

  it.effect("apply creates missing labels and reports created names", () =>
    Effect.gen(function* () {
      const root = tempRepo(renderTrackerConfigMarkdown());
      const { calls, run } = fakeGh(defaultGitHubTrackerConfig, {
        existing: false,
      });
      const result = yield* live(ensureLabels({ apply: true, root, run }));
      const expectedNames = requiredLabelsForConfig(defaultGitHubTrackerConfig).map(
        (label) => label.name,
      );
      expect(result.applied).toBe(true);
      expect(result.ok).toBe(true);
      expect(result.existing).toEqual([]);
      expect(result.created).toEqual(expectedNames);
      const createCalls = calls.filter((args) => args[0] === "label" && args[1] === "create");
      expect(createCalls).toHaveLength(expectedNames.length);
      expect(createCalls.map((args) => args[2])).toEqual(expectedNames);
    }),
  );

  it.effect("keeps apply not ok with missing sections and creates no labels when all exist", () =>
    Effect.gen(function* () {
      const root = tempRepo(
        renderTrackerConfigMarkdown().replace("## Manual QA\n", ""),
      );
      const { calls, run } = fakeGh(defaultGitHubTrackerConfig, {
        existing: true,
      });
      const result = yield* live(ensureLabels({ apply: true, root, run }));
      expect(result.applied).toBe(true);
      expect(result.ok).toBe(false);
      expect(result.created).toEqual([]);
      expect(result.missingConfigSections).toEqual(["## Manual QA"]);
      expect(calls.some((args) => args[1] === "create")).toBe(false);
    }),
  );

  it("runs the CLI through a symlinked script directory", () => {
    const root = tempRepo(renderTrackerConfigMarkdown());
    const linkedSkill = join(root, "linked-setup-repo");
    symlinkSync(
      join(process.cwd(), "skills", "bootstrap", "setup-repo"),
      linkedSkill,
    );
    const result = spawnSync(
      process.execPath,
      [join(linkedSkill, "scripts", "ensure-labels.mjs"), "--help"],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Usage: node scripts/ensure-labels.mjs");
  });
});
