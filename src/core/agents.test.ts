import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  agentsFilePath,
  agentsPointerHeading,
  agentsPointerTarget,
  mergeAgentsPointer,
  writeAgentsPointerFile,
} from "./agents";
import { writeTrackerConfigFile } from "./tracker";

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
  const root = mkdtempSync(join(tmpdir(), "chris-skills-agents-"));
  tempRoots.push(root);
  return root;
}

describe("AGENTS.md pointer", () => {
  it("creates AGENTS.md content with the agent skills section", () => {
    const result = mergeAgentsPointer(undefined);
    expect(result.action).toBe("created");
    expect(result.content).toContain("# AGENTS.md");
    expect(result.content).toContain(agentsPointerHeading);
    expect(result.content).toContain(agentsPointerTarget);
  });

  it("appends the section without changing existing content", () => {
    const result = mergeAgentsPointer("# AGENTS.md\n\nCustom rules.\n");
    expect(result.action).toBe("updated");
    expect(result.content).toContain("Custom rules.");
    expect(result.content).toContain(agentsPointerHeading);
    expect(result.content.indexOf("Custom rules.")).toBeLessThan(
      result.content.indexOf(agentsPointerHeading),
    );
  });

  it("adds the pointer under an existing agent skills heading", () => {
    const result = mergeAgentsPointer(
      "# AGENTS.md\n\n## Agent skills\n\nLocal notes.\n\n## Testing\n\nRun tests.\n",
    );
    expect(result.action).toBe("updated");
    expect(result.content).toBe(
      `# AGENTS.md\n\n## Agent skills\n\nRead [${agentsPointerTarget}](${agentsPointerTarget}) for tracker config, labels, and ticket rules.\n\nLocal notes.\n\n## Testing\n\nRun tests.\n`,
    );
  });

  it("separates the pointer from content directly under an existing heading", () => {
    const result = mergeAgentsPointer(
      "# AGENTS.md\n\n## Agent skills\nLocal notes.\n",
    );
    expect(result.action).toBe("updated");
    expect(result.content).toBe(
      `# AGENTS.md\n\n## Agent skills\n\nRead [${agentsPointerTarget}](${agentsPointerTarget}) for tracker config, labels, and ticket rules.\n\nLocal notes.\n`,
    );
  });

  it("preserves a trailing newline under a heading-only section", () => {
    const result = mergeAgentsPointer("# AGENTS.md\n\n## Agent skills\n");
    expect(result.action).toBe("updated");
    expect(result.content).toBe(
      `# AGENTS.md\n\n## Agent skills\n\nRead [${agentsPointerTarget}](${agentsPointerTarget}) for tracker config, labels, and ticket rules.\n`,
    );
  });

  it("leaves content unchanged when the tracker config is already linked", () => {
    const raw = `# AGENTS.md\n\nRead [${agentsPointerTarget}](${agentsPointerTarget}).\n`;
    const result = mergeAgentsPointer(raw);
    expect(result.action).toBe("unchanged");
    expect(result.content).toBe(raw);
  });

  it.effect("fails when the tracker config is missing", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const error = yield* Effect.flip(
        live(writeAgentsPointerFile({ root })),
      );
      expect(error.message).toContain("missing tracker config");
    }),
  );

  it.effect("rejects a redirected tracker config instead of treating it as missing", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      symlinkSync(
        "../missing.md",
        join(root, "docs", "agents", "issue-tracker.md"),
      );
      const error = yield* Effect.flip(
        live(writeAgentsPointerFile({ root })),
      );
      expect(error.message).toContain("resolves outside its expected path");
    }),
  );

  it.effect("rejects a symlinked AGENTS.md without writing through it", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      yield* live(writeTrackerConfigFile({ root }));
      const outsideRoot = tempRoot();
      const outsideFile = join(outsideRoot, "outside.md");
      writeFileSync(outsideFile, "outside content\n", "utf8");
      symlinkSync(outsideFile, join(root, "AGENTS.md"));

      const error = yield* Effect.flip(
        live(writeAgentsPointerFile({ root })),
      );
      expect(error.message).toContain("AGENTS.md resolves outside its expected path");
      expect(readFileSync(outsideFile, "utf8")).toBe("outside content\n");
    }),
  );

  it.effect("writes the pointer once and preserves existing instructions", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      yield* live(writeTrackerConfigFile({ root }));
      const agentsPath = yield* live(agentsFilePath(root));
      writeFileSync(agentsPath, "# AGENTS.md\n\nKeep comments limited.\n");

      const first = yield* live(writeAgentsPointerFile({ root }));
      expect(first.action).toBe("updated");
      expect(first.path).toBe(agentsPath);
      expect(first.pointer).toBe(agentsPointerTarget);
      expect(existsSync(agentsPath)).toBe(true);
      const written = readFileSync(agentsPath, "utf8");
      expect(written).toContain("Keep comments limited.");
      expect(written).toContain(agentsPointerHeading);

      const second = yield* live(writeAgentsPointerFile({ root }));
      expect(second.action).toBe("unchanged");
      expect(readFileSync(agentsPath, "utf8")).toBe(written);
    }),
  );
});
