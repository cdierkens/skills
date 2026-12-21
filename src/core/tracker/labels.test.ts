import { describe, expect, it } from "@effect/vitest";

import { defaultGitHubTrackerConfig } from "./config";
import { labelsForConfig, planLabelSync } from "./labels";

describe("tracker labels", () => {
  it("builds default labels with presets sorted by kind", () => {
    expect(labelsForConfig(defaultGitHubTrackerConfig)).toEqual([
      {
        color: "b60205",
        description: "Blocked or escalated for a human decision",
        name: "blocked",
      },
      {
        color: "d73a4a",
        description: "Something isn't working",
        name: "bug",
      },
      {
        color: "1d76db",
        description: "New idea or improvement",
        name: "idea",
      },
      {
        color: "5319e7",
        description: "New or updated skill",
        name: "skill",
      },
      {
        color: "0e8a16",
        description: "Production follow-up stage",
        name: "stage:follow-up",
      },
      {
        color: "1d76db",
        description: "Implementation stage",
        name: "stage:implement",
      },
      {
        color: "1d76db",
        description: "Planning stage",
        name: "stage:plan",
      },
      {
        color: "0e8a16",
        description: "Release stage",
        name: "stage:release",
      },
      {
        color: "1d76db",
        description: "Multi-lens review stage",
        name: "stage:review",
      },
      {
        color: "1d76db",
        description: "Spec stage",
        name: "stage:spec",
      },
      {
        color: "1d76db",
        description: "Validation stage",
        name: "stage:validate",
      },
    ]);
  });

  it("deduplicates label names case-insensitively and skips blank names", () => {
    expect(
      labelsForConfig({
        ...defaultGitHubTrackerConfig,
        labels: {
          alias: "DEFECT",
          bug: "defect",
          empty: "  ",
          zeta: "zeta",
        },
      }),
    ).toEqual([{ name: "DEFECT" }, { name: "zeta" }]);
  });

  it("plans missing labels without modifying existing ones", () => {
    const desired = labelsForConfig(defaultGitHubTrackerConfig);
    const plan = planLabelSync(desired, [
      { name: "BUG" },
      { name: "unrelated" },
    ]);
    expect(plan.existing).toEqual(["bug"]);
    expect(plan.missing.map((label) => label.name)).toEqual([
      "blocked",
      "idea",
      "skill",
      "stage:follow-up",
      "stage:implement",
      "stage:plan",
      "stage:release",
      "stage:review",
      "stage:spec",
      "stage:validate",
    ]);
  });
});
