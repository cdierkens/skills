import type { TrackerConfig } from "./config";
import type { TrackerLabelInput } from "./types";

export const defaultLabelPresets: Readonly<
  Record<string, Omit<TrackerLabelInput, "name">>
> = {
  blocked: { color: "b60205", description: "Blocked or escalated for a human decision" },
  bug: { color: "d73a4a", description: "Something isn't working" },
  idea: { color: "1d76db", description: "New idea or improvement" },
  skill: { color: "5319e7", description: "New or updated skill" },
  "stage-follow-up": { color: "0e8a16", description: "Production follow-up stage" },
  "stage-implement": { color: "1d76db", description: "Implementation stage" },
  "stage-plan": { color: "1d76db", description: "Planning stage" },
  "stage-release": { color: "0e8a16", description: "Release stage" },
  "stage-review": { color: "1d76db", description: "Multi-lens review stage" },
  "stage-spec": { color: "1d76db", description: "Spec stage" },
  "stage-validate": { color: "1d76db", description: "Validation stage" },
};

export interface LabelSyncPlan {
  readonly existing: readonly string[];
  readonly missing: readonly TrackerLabelInput[];
}

export function labelsForConfig(
  config: TrackerConfig,
): readonly TrackerLabelInput[] {
  const seen = new Set<string>();
  const labels: TrackerLabelInput[] = [];
  for (const kind of Object.keys(config.labels).sort()) {
    const name = config.labels[kind]?.trim() ?? "";
    if (name === "") continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const preset = defaultLabelPresets[kind];
    labels.push({
      name,
      ...(preset?.color !== undefined ? { color: preset.color } : {}),
      ...(preset?.description !== undefined
        ? { description: preset.description }
        : {}),
    });
  }
  return labels;
}

export function planLabelSync(
  desired: readonly TrackerLabelInput[],
  current: readonly { readonly name: string }[],
): LabelSyncPlan {
  const currentNames = new Set(
    current.map((label) => label.name.toLowerCase()),
  );
  const seen = new Set<string>();
  const existing: string[] = [];
  const missing: TrackerLabelInput[] = [];
  for (const label of desired) {
    const key = label.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (currentNames.has(key)) {
      existing.push(label.name);
    } else {
      missing.push(label);
    }
  }
  return { existing, missing };
}
