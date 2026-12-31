import { NodeServices } from "@effect/platform-node";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  defaultGitHubTrackerConfig,
  missingTicketBodySections,
  parseTrackerConfigMarkdown,
  readOptionalTrackerConfigFile,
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
      expect(markdown).toContain("gh pr view <number> --json number,title,state,body,baseRefName,headRefName,url,closingIssuesReferences,mergeable,mergeStateStatus,mergedAt,mergeCommit,headRefOid");
      expect(markdown).toContain("gh pr diff <number>");
      expect(markdown).toContain("gh pr checks <number> --json name,state,link");
      expect(markdown).toContain("gh pr merge <number> --squash --delete-branch --match-head-commit <sha>");
      expect(markdown).toContain("minVersion: 2.72.0");
      expect(markdown).not.toContain("-R owner/repo");
      expect(markdown).not.toContain("owner/repo#number");
      expect(markdown).toContain("Commands use the current repository only.");
      expect(markdown).toContain("qualified other-repo references and other-repo issue URLs are rejected");
      expect(markdown).toContain("Stage labels mirror the stage record; the stage record is authoritative state. Use the sdlc command to update the record and labels.");
      expect(markdown).toContain("- no-ticket: `no-ticket` marks a pull request with no SDLC ticket.");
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

  it.effect("rejects a dangling tracker config symlink on read and write", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      symlinkSync(
        "../missing.md",
        join(root, "docs", "agents", "issue-tracker.md"),
      );
      const readError = yield* Effect.flip(live(readTrackerConfigFile(root)));
      expect(readError.message).toContain("resolves outside its expected path");
      const optionalError = yield* Effect.flip(
        live(readOptionalTrackerConfigFile(root)),
      );
      expect(optionalError.message).toContain("resolves outside its expected path");
      const writeError = yield* Effect.flip(
        live(writeTrackerConfigFile({ force: true, root })),
      );
      expect(writeError.message).toContain(
        "resolves outside its expected path",
      );
    }),
  );

  it.effect("rejects a symlinked tracker config parent directory on read and write", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "other"), { recursive: true });
      symlinkSync("other", join(root, "docs", "agents"));
      const readError = yield* Effect.flip(live(readTrackerConfigFile(root)));
      expect(readError.message).toContain("resolves outside its expected path");
      const writeError = yield* Effect.flip(
        live(writeTrackerConfigFile({ root })),
      );
      expect(writeError.message).toContain(
        "resolves outside its expected path",
      );
    }),
  );

  it.effect("rejects writing through an existing redirected tracker config", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      writeFileSync(join(root, "docs", "private.md"), "private\n", "utf8");
      symlinkSync(
        "../private.md",
        join(root, "docs", "agents", "issue-tracker.md"),
      );
      const writeError = yield* Effect.flip(
        live(writeTrackerConfigFile({ force: true, root })),
      );
      expect(writeError.message).toContain(
        "resolves outside its expected path",
      );
      expect(readFileSync(join(root, "docs", "private.md"), "utf8")).toBe(
        "private\n",
      );
    }),
  );

  it.effect("updates the ticket body while preserving custom labels and frontmatter", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      const custom = `---\ncli: gh\n# keep this comment\nlabels:\n  bug: custom-bug\n  blocked: blocked\nminVersion: 2.72.0\nprovider: github\nschemaVersion: 1\ncustomField: keep-me\n---\n\n# Issue Tracker\n\nOld body without ticket contract.\n`;
      writeFileSync(
        join(root, "docs", "agents", "issue-tracker.md"),
        custom,
        "utf8",
      );
      const updated = yield* live(
        writeTrackerConfigFile({ root, update: true }),
      );
      expect(updated.created).toBe(false);
      expect(updated.config.labels.bug).toBe("custom-bug");
      const content = readFileSync(
        join(root, "docs", "agents", "issue-tracker.md"),
        "utf8",
      );
      expect(content).toContain("bug: custom-bug");
      expect(content).toContain("customField: keep-me");
      expect(content).toContain("# keep this comment");
      expect(content).toContain("stage-plan: stage:plan");
      expect(updated.config.labels["stage-plan"]).toBe("stage:plan");
      expect(content).toContain("## Ticket body");
      expect(content).toContain("## Source artifact");
      expect(content).toContain("no-ticket: no-ticket");
      expect(content).toContain("Stage labels mirror the stage record");
      expect(content).toContain("no-ticket` marks a pull request with no SDLC ticket");
      expect(content).not.toContain("-R owner/repo");
      expect(content).not.toContain("owner/repo#number");
      expect(content).toContain("Commands use the current repository only.");
      expect(missingTicketBodySections(content)).toEqual([]);
    }),
  );

  it.effect("preserves flow-style labels, CRLF, and inline comments on update", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      mkdirSync(join(root, "docs", "agents"), { recursive: true });
      const configPath = join(root, "docs", "agents", "issue-tracker.md");
      const flow = `---\ncli: gh\nlabels: {bug: custom-bug, blocked: blocked} # inline\nminVersion: 2.72.0\nprovider: github\nschemaVersion: 1\n---\n\n# Issue Tracker\n\nOld body.\n`;
      writeFileSync(configPath, flow, "utf8");
      yield* live(writeTrackerConfigFile({ root, update: true }));
      const updatedFlow = readFileSync(configPath, "utf8");
      expect(updatedFlow).toContain("labels: {bug: custom-bug, blocked: blocked");
      expect(updatedFlow).toContain("stage-plan: stage:plan");
      expect(updatedFlow).toContain("# inline");

      const crlf = `---\r\ncli: gh\r\nlabels:\r\n  bug: custom-bug\r\n  blocked: blocked\r\nminVersion: 2.72.0\r\nprovider: github\r\nschemaVersion: 1\r\n---\r\n\r\n# Issue Tracker\r\n\r\nOld body.\r\n`;
      writeFileSync(configPath, crlf, "utf8");
      yield* live(writeTrackerConfigFile({ root, update: true }));
      const updatedCrlf = readFileSync(configPath, "utf8");
      expect(updatedCrlf).toContain("\r\n");
      expect(updatedCrlf.replace(/\r\n/g, "")).not.toContain("\n");
      expect(updatedCrlf).toContain("bug: custom-bug");
      expect(updatedCrlf).toContain("stage-plan: stage:plan");
    }),
  );

  it.effect("preserves an existing tracker config file mode when replacing it", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const first = yield* live(writeTrackerConfigFile({ root }));
      chmodSync(first.path, 0o600);
      yield* live(writeTrackerConfigFile({ force: true, root }));
      expect(statSync(first.path).mode & 0o777).toBe(0o600);
    }),
  );

  it.effect("leaves pre-existing temp paths untouched when writing the tracker config", () =>
    Effect.gen(function* () {
      const root = tempRoot();
      const agentsDir = join(root, "docs", "agents");
      mkdirSync(agentsDir, { recursive: true });
      const existingNext = join(agentsDir, "issue-tracker.md.next");
      writeFileSync(existingNext, "pre-existing\n", "utf8");
      yield* live(writeTrackerConfigFile({ root }));
      expect(readFileSync(existingNext, "utf8")).toBe("pre-existing\n");

      const root2 = tempRoot();
      const agentsDir2 = join(root2, "docs", "agents");
      mkdirSync(agentsDir2, { recursive: true });
      const privateFile = join(root2, "private.md");
      writeFileSync(privateFile, "private\n", "utf8");
      const symlinkNext = join(agentsDir2, "issue-tracker.md.next");
      symlinkSync(privateFile, symlinkNext);
      yield* live(writeTrackerConfigFile({ root: root2 }));
      expect(lstatSync(symlinkNext).isSymbolicLink()).toBe(true);
      expect(readFileSync(privateFile, "utf8")).toBe("private\n");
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
