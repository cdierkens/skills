import { Effect } from "effect";

import { StatsError } from "./errors";

export interface PairedComparison {
  conditionA: string;
  conditionB: string;
  confidenceInterval: {
    level: 0.95;
    lower: number;
    upper: number;
  };
  differences: readonly number[];
  meanDifference: number;
  n: number;
  scenarioIds: readonly string[];
  standardDeviation: number;
  standardError: number;
}

export interface PowerPlan {
  alpha: number;
  effect: number;
  power: number;
  requiredScenarios: number;
  standardDeviation: number;
  zAlpha: number;
  zPower: number;
}

export interface ScenarioConditionMean {
  condition: string;
  mean: number;
  n: number;
  scenarioId: string;
}

export interface ScoredRun {
  condition: string;
  scenarioId: string;
  value: number;
}

const Z_975 = 1.96;

export function aggregateByScenario(runs: readonly ScoredRun[]): ScenarioConditionMean[] {
  const groups = new Map<string, { condition: string; scenarioId: string; values: number[] }>();
  for (const run of runs) {
    const key = `${run.scenarioId}\u0000${run.condition}`;
    const existing = groups.get(key);
    if (existing) {
      existing.values.push(run.value);
    } else {
      groups.set(key, {
        condition: run.condition,
        scenarioId: run.scenarioId,
        values: [run.value],
      });
    }
  }
  return [...groups.values()]
    .map((group) => ({
      condition: group.condition,
      mean: mean(group.values),
      n: group.values.length,
      scenarioId: group.scenarioId,
    }))
    .sort((left, right) =>
      left.scenarioId === right.scenarioId
        ? left.condition.localeCompare(right.condition)
        : left.scenarioId.localeCompare(right.scenarioId),
    );
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

export function normalQuantile(
  probability: number,
): Effect.Effect<number, StatsError> {
  if (!(probability > 0 && probability < 1)) {
    return Effect.fail(
      new StatsError({
        message: "normalQuantile requires probability between 0 and 1.",
      }),
    );
  }
  return Effect.succeed(normalQuantileValue(probability));
}

export function pairedComparison(
  runs: readonly ScoredRun[],
  conditionA: string,
  conditionB: string,
): Effect.Effect<PairedComparison, StatsError> {
  return Effect.gen(function* () {
    const means = aggregateByScenario(runs);
    const aByScenario = new Map<string, number>();
    const bByScenario = new Map<string, number>();
    for (const cell of means) {
      if (cell.condition === conditionA) aByScenario.set(cell.scenarioId, cell.mean);
      if (cell.condition === conditionB) bByScenario.set(cell.scenarioId, cell.mean);
    }
    const scenarioIds = [...aByScenario.keys()]
      .filter((scenarioId) => bByScenario.has(scenarioId))
      .sort();
    if (scenarioIds.length === 0) {
      return yield* Effect.fail(
        new StatsError({
          message: `No scenarios have both condition "${conditionA}" and condition "${conditionB}".`,
        }),
      );
    }
    if (scenarioIds.length < 2) {
      return yield* Effect.fail(
        new StatsError({
          message: `pairedComparison requires at least 2 paired scenarios (got ${scenarioIds.length}).`,
        }),
      );
    }
    const differences = scenarioIds.map((scenarioId) => {
      const a = aByScenario.get(scenarioId);
      const b = bByScenario.get(scenarioId);
      return (a ?? 0) - (b ?? 0);
    });
    const meanDifference = mean(differences);
    const standardDeviation = sampleStandardDeviation(differences);
    if (standardDeviation === 0) {
      return yield* Effect.fail(
        new StatsError({
          message:
            "pairedComparison cannot estimate a confidence interval because all paired differences are identical.",
        }),
      );
    }
    const standardError = standardDeviation / Math.sqrt(scenarioIds.length);
    return {
      conditionA,
      conditionB,
      confidenceInterval: {
        level: 0.95,
        lower: meanDifference - Z_975 * standardError,
        upper: meanDifference + Z_975 * standardError,
      },
      differences,
      meanDifference,
      n: scenarioIds.length,
      scenarioIds,
      standardDeviation,
      standardError,
    };
  });
}

export function planPairedSampleSize(options: {
  alpha: number;
  effect: number;
  power: number;
  standardDeviation: number;
}): Effect.Effect<PowerPlan, StatsError> {
  return Effect.gen(function* () {
    const { alpha, effect, power, standardDeviation } = options;
    if (!(alpha > 0 && alpha < 1)) {
      return yield* Effect.fail(
        new StatsError({ message: "alpha must be between 0 and 1." }),
      );
    }
    if (!(power > 0 && power < 1)) {
      return yield* Effect.fail(
        new StatsError({ message: "power must be between 0 and 1." }),
      );
    }
    if (effect === 0) {
      return yield* Effect.fail(
        new StatsError({ message: "effect must be non-zero." }),
      );
    }
    if (!(standardDeviation > 0)) {
      return yield* Effect.fail(
        new StatsError({ message: "standardDeviation must be positive." }),
      );
    }
    const zAlpha = yield* normalQuantile(1 - alpha / 2);
    const zPower = yield* normalQuantile(power);
    const required = Math.ceil(
      (((zAlpha + zPower) * standardDeviation) / Math.abs(effect)) ** 2,
    );
    return {
      alpha,
      effect,
      power,
      requiredScenarios: Math.max(2, required),
      standardDeviation,
      zAlpha,
      zPower,
    };
  });
}

export function sampleStandardDeviation(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  let squares = 0;
  for (const value of values) {
    const delta = value - average;
    squares += delta * delta;
  }
  return Math.sqrt(squares / (values.length - 1));
}

function normalQuantileValue(probability: number): number {
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ] as const;
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ] as const;
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ] as const;
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1,
    2.445134137142996, 3.754408661907416,
  ] as const;
  const lowerTail = 0.02425;
  const upperTail = 1 - lowerTail;
  if (probability < lowerTail) {
    const q = Math.sqrt(-2 * Math.log(probability));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (probability > upperTail) {
    const q = Math.sqrt(-2 * Math.log(1 - probability));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = probability - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
