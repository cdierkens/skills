import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { collectScriptMappings } from "./script-mapping";
import { renderTrackerConfigMarkdown } from "./tracker/config";
import { validateRepo } from "./validate";

const read = (path: string): string =>
  readFileSync(join(process.cwd(), path), "utf8");

const live = <A, E>(
  effect: Effect.Effect<A, E, NodeServices.NodeServices>,
): Effect.Effect<A, E> => Effect.provide(effect, NodeServices.layer);

describe("SDLC workflow and tracker docs", () => {
  it("wires the pull request gate with read permissions and full history", () => {
    const workflow = read(".github/workflows/ci.yml");
    expect(workflow).toContain("permissions:");
    expect(workflow).toContain("contents: read");
    expect(workflow).toContain("issues: read");
    expect(workflow).toContain("pull-requests: read");
    expect(workflow).toContain("actions/checkout@v7");
    expect(workflow).toContain("fetch-depth: 0");
    expect(workflow).toContain("name: Sdlc gate");
    expect(workflow).toContain("if: github.event_name == 'pull_request'");
    expect(workflow).toContain(
      "pnpm dev sdlc check --pr \"${{ github.event.pull_request.number }}\"",
    );
    expect(workflow).toContain("GH_TOKEN: ${{ github.token }}");
    expect(workflow).not.toContain("alchemy");
    expect(workflow).not.toContain("destroy");
    expect(workflow).not.toContain("dns");
  });

  it("renders current-repo tracker guidance and the no-ticket label", () => {
    const markdown = renderTrackerConfigMarkdown();
    const trackerDoc = read("docs/agents/issue-tracker.md");
    for (const content of [markdown, trackerDoc]) {
      expect(content).not.toContain("-R owner/repo");
      expect(content).not.toContain("owner/repo#number");
      expect(content).toContain("Commands use the current repository only.");
      expect(content).toContain(
        "Pull requests reference current-repo tickets with `#<number>` or a current-repo issue URL",
      );
      expect(content).toContain(
        "Stage labels mirror the stage record; the stage record is authoritative state. Use the sdlc command to update the record and labels.",
      );
      expect(content).toContain(
        "- no-ticket: `no-ticket` marks a pull request with no SDLC ticket.",
      );
    }
    expect(trackerDoc).toContain("no-ticket: no-ticket");
    expect(read("docs/agents/release.md")).toContain(
      "--merged-head <heads.cleanup>",
    );
    expect(read("docs/agents/release.md")).not.toContain(
      "<reviewed-full-sha>",
    );
  });

  it.effect("validates the real repository including route-sdlc and script mapping", () =>
    live(
      Effect.gen(function* () {
        const result = yield* validateRepo(process.cwd());
        expect(result.issues).toEqual([]);
        expect(result.ok).toBe(true);
        const mappings = yield* collectScriptMappings(process.cwd());
        expect(mappings.issues).toEqual([]);
        const route = mappings.mappings.find(
          (mapping) => mapping.id === "route-sdlc",
        );
        expect(route?.relativeSource).toBe(
          "src/skill-scripts/sdlc/route-sdlc/sdlc.ts",
        );
        expect(route?.relativeBundle).toBe(
          "skills/sdlc/route-sdlc/scripts/sdlc.mjs",
        );
        const scenarios = read("evals/route-sdlc/scenarios.json");
        expect(
          [...scenarios.matchAll(/"skill": "route-sdlc"/g)].length,
        ).toBeGreaterThanOrEqual(7);
      }),
    ),
  );
});
