import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  aggregateByScenario,
  mean,
  normalQuantile,
  pairedComparison,
  planPairedSampleSize,
  sampleStandardDeviation,
} from "./stats";

describe("stats", () => {
  it("computes mean and sample standard deviation", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([])).toBe(0);
    expect(sampleStandardDeviation([2, 4])).toBeCloseTo(Math.SQRT2, 10);
    expect(sampleStandardDeviation([2])).toBe(0);
  });

  it("aggregates repeated epochs per scenario and condition", () => {
    const aggregated = aggregateByScenario([
      { condition: "on", scenarioId: "s1", value: 1 },
      { condition: "on", scenarioId: "s1", value: 3 },
      { condition: "off", scenarioId: "s1", value: 2 },
      { condition: "on", scenarioId: "s2", value: 0 },
      { condition: "off", scenarioId: "s2", value: 4 },
      { condition: "off", scenarioId: "s2", value: 4 },
    ]);
    expect(aggregated).toEqual([
      { condition: "off", mean: 2, n: 1, scenarioId: "s1" },
      { condition: "on", mean: 2, n: 2, scenarioId: "s1" },
      { condition: "off", mean: 4, n: 2, scenarioId: "s2" },
      { condition: "on", mean: 0, n: 1, scenarioId: "s2" },
    ]);
  });

  it.effect("computes a paired comparison clustered by scenario", () =>
    Effect.gen(function* () {
      const result = yield* pairedComparison(
        [
          { condition: "on", scenarioId: "s1", value: 1 },
          { condition: "on", scenarioId: "s1", value: 3 },
          { condition: "off", scenarioId: "s1", value: 0 },
          { condition: "off", scenarioId: "s1", value: 0 },
          { condition: "on", scenarioId: "s2", value: 4 },
          { condition: "on", scenarioId: "s2", value: 4 },
          { condition: "off", scenarioId: "s2", value: 0 },
          { condition: "off", scenarioId: "s2", value: 0 },
        ],
        "on",
        "off",
      );
      expect(result.n).toBe(2);
      expect(result.differences).toEqual([2, 4]);
      expect(result.meanDifference).toBe(3);
      expect(result.standardDeviation).toBeCloseTo(Math.SQRT2, 10);
      expect(result.standardError).toBeCloseTo(1, 10);
      expect(result.confidenceInterval.lower).toBeCloseTo(1.04, 10);
      expect(result.confidenceInterval.upper).toBeCloseTo(4.96, 10);
    }),
  );

  it.effect("fails when no scenario has both conditions", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        pairedComparison(
          [{ condition: "on", scenarioId: "s1", value: 1 }],
          "on",
          "off",
        ),
      );
      expect(error.message).toContain("No scenarios");
    }),
  );

  it.effect("fails with fewer than two paired scenarios or zero variance", () =>
    Effect.gen(function* () {
      const single = yield* Effect.flip(
        pairedComparison(
          [
            { condition: "on", scenarioId: "s1", value: 1 },
            { condition: "off", scenarioId: "s1", value: 0 },
          ],
          "on",
          "off",
        ),
      );
      expect(single.message).toContain("at least 2 paired scenarios");

      const identical = yield* Effect.flip(
        pairedComparison(
          [
            { condition: "on", scenarioId: "s1", value: 2 },
            { condition: "off", scenarioId: "s1", value: 0 },
            { condition: "on", scenarioId: "s2", value: 3 },
            { condition: "off", scenarioId: "s2", value: 1 },
          ],
          "on",
          "off",
        ),
      );
      expect(identical.message).toContain("all paired differences are identical");
    }),
  );

  it.effect("computes normal quantiles", () =>
    Effect.gen(function* () {
      expect(yield* normalQuantile(0.5)).toBeCloseTo(0, 8);
      expect(yield* normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
      expect(yield* normalQuantile(0.8)).toBeCloseTo(0.841621, 5);
      expect(yield* normalQuantile(0.025)).toBeCloseTo(-1.959964, 5);
    }),
  );

  it.effect("plans a paired sample size", () =>
    Effect.gen(function* () {
      const plan = yield* planPairedSampleSize({
        alpha: 0.05,
        effect: 1,
        power: 0.8,
        standardDeviation: 1,
      });
      expect(plan.requiredScenarios).toBe(8);
      expect(plan.zAlpha).toBeCloseTo(1.959964, 5);
      expect(plan.zPower).toBeCloseTo(0.841621, 5);
      const tighter = yield* planPairedSampleSize({
        alpha: 0.05,
        effect: 0.5,
        power: 0.8,
        standardDeviation: 1,
      });
      expect(tighter.requiredScenarios).toBe(32);
    }),
  );
});
