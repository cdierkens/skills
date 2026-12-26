import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  defaultGitHubTrackerConfig,
  missingTicketBodySections,
  parseTrackerConfigMarkdown,
  readTrackerConfigFile,
  renderTrackerConfigMarkdown,
  trackerConfigPath,
  writeTrackerConfigFile,
} from "./config";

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
  const root = mkdtempSync(join(tmpdir(), "chris-skills-tracker-"));
  tempRoots.push(root);
  return root;
}

describe("tracker config", () => {
  it.effect("round trips the default GitHub config through Markdown frontmatter", () =>
    Effect.gen(function* () {
      const markdown = renderTrackerConfigMarkdown();
      expect(markdown).toContain("# Issue Tracker");
      expect(markdown).toContain("gh issue list --json number,title,state,labels,url,body");
      expect(markdown).toContain("gh pr list --state open --json number,title,state,body,baseRefName,headRefName,url,closingIssuesReferences");
      expect(markdown).toContain("gh pr view <number> -R owner/repo --json number,title,state,body,baseRefName,headRefName,url,closingIssuesReferences,mergeable,mergeStateStatus,mergedAt,mergeCommit,headRefOid");
      expect(markdown).toContain("gh pr diff <number> -R owner/repo");
      expect(markdown).toContain("gh pr checks <number> -R owner/repo --json name,state,link");
      expect(markdown).toContain("gh pr merge <number> --squash --delete-branch --match-head-commit <sha>");
      expect(markdown).toContain("minVersion: 2.72.0");
      expect(markdown).toContain("owner/repo#number");
      expect(markdown).toContain("Use configured labels only when the user or a skill asks");
      expect(markdown).toContain("without closing keywords");
      expect(markdown).not.toContain("with closing keywords");
      expect(markdown).not.toContain("Closes #");
      expect(markdown).toContain("## Ticket body");
      expect(markdown).toContain("## Problem");
      expect(markdown).toContain("## Intended outcome");
      expect(markdown).toContain("## Evidence or reproduction");
      expect(markdown).toContain("## Constraints and done criteria");
      expect(markdown).toContain("## Source artifact");
      expect(markdown).toContain("## Manual QA");
      expect(markdown).toContain("## Follow-up");
      expect(markdown).toContain("production follow-up or release report");
      expect(markdown).toContain("passing challenge report");
      expect(missingTicketBodySections(markdown)).toEqual([]);
      expect(missingTicketBodySections("# Issue Tracker\n\n## Ticket rules\n")).toEqual([
        "## Ticket body",
        "## Problem",
        "## Intended outcome",
        "## Evidence or reproduction",
        "## Constraints and done criteria",
        "## Source artifact",
        "## Manual QA",
        "## Follow-up",
      ]);
      for (const heading of [
        "## Problem",
        "## Intended outcome",
        "## Evidence or reproduction",
        "## Constraints and done criteria",
        "## Source artifact",
        "## Manual QA",
        "## Follow-up",
      ]) {
        const withoutHeading = markdown.replace(`${heading}\n`, "");
        expect(missingTicketBodySections(withoutHeading)).toEqual([heading]);
      }
      expect(
        missingTicketBodySections(
          markdown
            .replace("## Manual QA\n", "Manual QA appears only in prose.\n")
            .replace("## Follow-up\n", "### Follow-up\n"),
        ),
      ).toEqual(["## Manual QA", "## Follow-up"]);
      const parsed = yield* parseTrackerConfigMarkdown(markdown);
      expect(parsed).toEqual(defaultGitHubTrackerConfig);
    }),
  );

  it.effect("writes the config once and requires force to replace it", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const first = yield* live(writeTrackerConfigFile({ root }));
      expect(first.created).toBe(true);
      expect(first.path).toBe(yield* live(trackerConfigPath(root)));
      expect(existsSync(first.path)).toBe(true);
      expect(yield* live(readTrackerConfigFile(root))).toEqual(
        defaultGitHubTrackerConfig,
      );

      const duplicate = yield* Effect.flip(
        live(writeTrackerConfigFile({ root })),
      );
      expect(duplicate.message).toContain("already exists");

      const changed = yield* live(
        writeTrackerConfigFile({
          config: {
            ...defaultGitHubTrackerConfig,
            labels: { ...defaultGitHubTrackerConfig.labels, docs: "docs" },
          },
          force: true,
          root,
        }),
      );
      const reread = yield* live(readTrackerConfigFile(root));
      expect(reread.labels.docs).toBe("docs");
      expect(changed.created).toBe(true);
      expect(readFileSync(first.path, "utf8")).toContain("docs: docs");
    }),
  );

  it.effect("rejects a tracker config symlink that redirects inside the repo", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      mkdirSync(join(root, "docs", "other"), { recursive: true });
      writeFileSync(
        join(root, "docs", "other", "tracker.md"),
        renderTrackerConfigMarkdown(),
        "utf8",
      );
      symlinkSync(
        "../other/tracker.md",
        join(root, "docs", "agents", "issue-tracker.md"),
      );
      const error = yield* Effect.flip(live(readTrackerConfigFile(root)));
      expect(error.message).toContain("resolves outside its expected path");
    }),
  );

  it.effect("rejects missing frontmatter, bad YAML, and unsupported config values", () =>
    Effect.gen(function* () {
      const missing = yield* Effect.flip(
        parseTrackerConfigMarkdown("# No frontmatter"),
      );
      expect(missing.message).toContain("missing YAML frontmatter");

      const badYaml = yield* Effect.flip(
        parseTrackerConfigMarkdown("---\nprovider: [unclosed\n---\n"),
      );
      expect(badYaml.message).toContain("invalid tracker config YAML");

      const unsupported = yield* Effect.flip(
        parseTrackerConfigMarkdown(
          "---\nschemaVersion: 1\nprovider: gitlab\ncli: gh\nminVersion: 2.4.0\nlabels: {}\n---\n",
        ),
      );
      expect(unsupported.message).toContain("invalid tracker config");
    }),
  );
});
