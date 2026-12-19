import { describe, expect, it } from "@effect/vitest";

import { defaultGitHubTrackerConfig } from "./config";
import { labelsForConfig, planLabelSync } from "./labels";

describe("tracker labels", () => {
  it("builds default labels with presets sorted by kind", () => {
    expect(labelsForConfig(defaultGitHubTrackerConfig)).toEqual([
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
    expect(plan.missing.map((label) => label.name)).toEqual(["idea", "skill"]);
  });
});
