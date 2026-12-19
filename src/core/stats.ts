export type ScoredRun = {
  scenarioId: string;
  condition: string;
  value: number;
};

export type ScenarioConditionMean = {
  scenarioId: string;
  condition: string;
  n: number;
  mean: number;
};

export type PairedComparison = {
  conditionA: string;
  conditionB: string;
  scenarioIds: ReadonlyArray<string>;
  n: number;
  differences: ReadonlyArray<number>;
  meanDifference: number;
  standardDeviation: number;
  standardError: number;
  confidenceInterval: {
    level: 0.95;
    lower: number;
    upper: number;
  };
};

export type PowerPlan = {
  alpha: number;
  power: number;
  effect: number;
  standardDeviation: number;
  zAlpha: number;
  zPower: number;
  requiredScenarios: number;
};

const Z_975 = 1.96;

export function mean(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0;
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

export function sampleStandardDeviation(values: ReadonlyArray<number>): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  let squares = 0;
  for (const value of values) {
    const delta = value - average;
    squares += delta * delta;
  }
  return Math.sqrt(squares / (values.length - 1));
}

export function aggregateByScenario(runs: ReadonlyArray<ScoredRun>): Array<ScenarioConditionMean> {
  const groups = new Map<string, { scenarioId: string; condition: string; values: Array<number> }>();
  for (const run of runs) {
    const key = `${run.scenarioId}\u0000${run.condition}`;
    const existing = groups.get(key);
    if (existing) {
      existing.values.push(run.value);
    } else {
      groups.set(key, {
        scenarioId: run.scenarioId,
        condition: run.condition,
        values: [run.value],
      });
    }
  }
  return [...groups.values()]
    .map((group) => ({
      scenarioId: group.scenarioId,
      condition: group.condition,
      n: group.values.length,
      mean: mean(group.values),
    }))
    .sort((left, right) =>
      left.scenarioId === right.scenarioId
        ? left.condition.localeCompare(right.condition)
        : left.scenarioId.localeCompare(right.scenarioId),
    );
}

export function pairedComparison(
  runs: ReadonlyArray<ScoredRun>,
  conditionA: string,
  conditionB: string,
): PairedComparison {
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
    throw new Error(`No scenarios have both condition "${conditionA}" and condition "${conditionB}".`);
  }
  const differences = scenarioIds.map((scenarioId) => {
    const a = aByScenario.get(scenarioId);
    const b = bByScenario.get(scenarioId);
    return (a ?? 0) - (b ?? 0);
  });
  const meanDifference = mean(differences);
  const standardDeviation = sampleStandardDeviation(differences);
  const standardError = standardDeviation / Math.sqrt(scenarioIds.length);
  return {
    conditionA,
    conditionB,
    scenarioIds,
    n: scenarioIds.length,
    differences,
    meanDifference,
    standardDeviation,
    standardError,
    confidenceInterval: {
      level: 0.95,
      lower: meanDifference - Z_975 * standardError,
      upper: meanDifference + Z_975 * standardError,
    },
  };
}

export function normalQuantile(probability: number): number {
  if (!(probability > 0 && probability < 1)) {
    throw new Error("normalQuantile requires probability between 0 and 1.");
  }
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

export function planPairedSampleSize(options: {
  alpha: number;
  power: number;
  effect: number;
  standardDeviation: number;
}): PowerPlan {
  const { alpha, power, effect, standardDeviation } = options;
  if (!(alpha > 0 && alpha < 1)) throw new Error("alpha must be between 0 and 1.");
  if (!(power > 0 && power < 1)) throw new Error("power must be between 0 and 1.");
  if (effect === 0) throw new Error("effect must be non-zero.");
  if (!(standardDeviation > 0)) throw new Error("standardDeviation must be positive.");
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zPower = normalQuantile(power);
  const required = Math.ceil(((zAlpha + zPower) * standardDeviation / Math.abs(effect)) ** 2);
  return {
    alpha,
    power,
    effect,
    standardDeviation,
    zAlpha,
    zPower,
    requiredScenarios: Math.max(2, required),
  };
}
