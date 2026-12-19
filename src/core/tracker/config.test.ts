import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";
import {
  defaultGitHubTrackerConfig,
  parseTrackerConfigMarkdown,
  readTrackerConfigFile,
  renderTrackerConfigMarkdown,
  trackerConfigPath,
  writeTrackerConfigFile,
} from "./config";

const tempRoots: Array<string> = [];

afterEach(() => {
  while (tempRoots.length > 0) {
    const root = tempRoots.pop();
    if (root) rmSync(root, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "chris-skills-tracker-"));
  tempRoots.push(root);
  return root;
}

describe("tracker config", () => {
  it("round trips the default GitHub config through Markdown frontmatter", () => {
    const markdown = renderTrackerConfigMarkdown();
    expect(markdown).toContain("# Issue Tracker");
    expect(markdown).toContain("gh issue list --json number,title,state,labels,url,body");
    const parsed = parseTrackerConfigMarkdown(markdown);
    expect(parsed).toEqual(defaultGitHubTrackerConfig);
  });

  it("writes the config once and requires force to replace it", () => {
    const root = tempRoot();
    const first = writeTrackerConfigFile({ root });
    expect(first.created).toBe(true);
    expect(first.path).toBe(trackerConfigPath(root));
    expect(existsSync(first.path)).toBe(true);
    expect(readTrackerConfigFile(root)).toEqual(defaultGitHubTrackerConfig);

    expect(() => writeTrackerConfigFile({ root })).toThrow(/already exists/);

    const changed = writeTrackerConfigFile({
      root,
      force: true,
      config: {
        ...defaultGitHubTrackerConfig,
        labels: { ...defaultGitHubTrackerConfig.labels, docs: "docs" },
      },
    });
    expect(readTrackerConfigFile(root).labels.docs).toBe("docs");
    expect(changed.created).toBe(true);
    expect(readFileSync(first.path, "utf8")).toContain("docs: docs");
  });

  it("rejects missing frontmatter, bad YAML, and unsupported config values", () => {
    expect(() => parseTrackerConfigMarkdown("# No frontmatter")).toThrow(/missing YAML frontmatter/);
    expect(() => parseTrackerConfigMarkdown("---\nprovider: [unclosed\n---\n")).toThrow(/invalid tracker config YAML/);
    expect(() =>
      parseTrackerConfigMarkdown(
        "---\nschemaVersion: 1\nprovider: gitlab\ncli: gh\nminVersion: 2.4.0\nlabels: {}\n---\n",
      ),
    ).toThrow(/invalid tracker config/);
  });
});
