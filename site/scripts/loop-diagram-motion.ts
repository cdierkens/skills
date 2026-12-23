import { Effect, Schema } from "effect";

export class LoopMotionError extends Schema.TaggedError<LoopMotionError>()(
  "LoopMotionError",
  { message: Schema.String },
) {}

export const LOOP_PAUSE_MS = 2000;
export const LOOP_FADE_OUT_MS = 200;
export const LOOP_SLOWDOWN = 1.5;

export const effectDurations = {
  draw: 320,
  marker: 180,
  pop: 260,
  rise: 220,
} as const;

type EffectKey = keyof typeof effectDurations;

interface Keyframes {
  readonly from: string;
  readonly to: string;
}

interface Slot {
  readonly delayMs: number;
  readonly effect: EffectKey;
  readonly tagIndex: number;
}

const keyframeNames: Record<EffectKey, string> = {
  draw: "mm-draw",
  marker: "mm-fade",
  pop: "mm-pop",
  rise: "mm-rise",
};

const expectedClasses: Record<EffectKey, readonly string[]> = {
  draw: ["mm-draw", "marker mm-marker"],
  marker: ["marker mm-marker"],
  pop: ["mm-body"],
  rise: [],
};

const formatPercent = (value: number): string =>
  value.toFixed(4).replace(/\.?0+$/, "");

export function withLoopingMotion(
  svg: string,
): Effect.Effect<string, LoopMotionError> {
  return Effect.suspend(() => {
    const slots = collectSlots(svg);
    if (slots instanceof LoopMotionError) return Effect.fail(slots);
    if (slots.length === 0) {
      return Effect.fail(new LoopMotionError({ message: "no animated elements" }));
    }
    const tagIndices = new Set(slots.map((slot) => slot.tagIndex));
    if (tagIndices.size !== slots.length) {
      return Effect.fail(new LoopMotionError({ message: "duplicate slot tag" }));
    }
    const keyframes: Record<EffectKey, Keyframes> = {
      draw: { from: "", to: "" },
      marker: { from: "", to: "" },
      pop: { from: "", to: "" },
      rise: { from: "", to: "" },
    };
    const effectKeys: readonly EffectKey[] = ["draw", "marker", "pop", "rise"];
    for (const effect of effectKeys) {
      const frames = readKeyframes(svg, effect);
      if (frames instanceof LoopMotionError) return Effect.fail(frames);
      keyframes[effect] = frames;
    }
    const scaledDelay = (delayMs: number) => delayMs * LOOP_SLOWDOWN;
    const maxDelay = Math.max(...slots.map((slot) => scaledDelay(slot.delayMs)));
    const cycle = maxDelay + effectDurations.draw + LOOP_PAUSE_MS;
    const holdEnd = 100 - (LOOP_FADE_OUT_MS / cycle) * 100;
    const unique = new Map<string, Slot>();
    for (const slot of slots) {
      unique.set(`${slot.effect}-${slot.delayMs}`, slot);
    }
    const keyframeCss: string[] = [];
    const ruleCss: string[] = [];
    for (const [key, slot] of unique) {
      const start = (scaledDelay(slot.delayMs) / cycle) * 100;
      const revealEnd =
        ((scaledDelay(slot.delayMs) + effectDurations[slot.effect]) / cycle) *
        100;
      const startStop = start > 0 ? `0%,${formatPercent(start)}%` : "0%";
      const { from, to } = keyframes[slot.effect];
      keyframeCss.push(
        `@keyframes mm-loop-${key}{${startStop}{${from}}${formatPercent(revealEnd)}%,${formatPercent(holdEnd)}%{${to}}100%{${from}}}`,
      );
      ruleCss.push(
        `[data-mm-loop="${key}"]{animation-name:mm-loop-${key} !important;animation-delay:0s !important;animation-duration:${cycle}ms !important;animation-iteration-count:infinite !important;animation-fill-mode:both !important;animation-timing-function:cubic-bezier(.2,.8,.2,1) !important}`,
      );
    }
    let cursor = 0;
    let body = "";
    for (const slot of [...slots].sort((left, right) => left.tagIndex - right.tagIndex)) {
      body += svg.slice(cursor, slot.tagIndex);
      body += ` data-mm-loop="${slot.effect}-${slot.delayMs}"`;
      cursor = slot.tagIndex;
    }
    body += svg.slice(cursor);
    const style = `<style>@media (prefers-reduced-motion: no-preference){${keyframeCss.join("")}${ruleCss.join("")}}</style>`;
    return Effect.succeed(body.replace("</svg>", `${style}</svg>`));
  });
}

function checkAnimatedClasses(
  svg: string,
  from: number,
  to: number,
  effect: EffectKey,
  group: string,
): LoopMotionError | undefined {
  const allowed = expectedClasses[effect];
  for (const match of svg.slice(from, to).matchAll(/class="([^"]*mm-[^"]*)"/g)) {
    const value = match[1] ?? "";
    if (!allowed.includes(value)) {
      return new LoopMotionError({
        message: `group ${group}: unmapped animated class ${value}`,
      });
    }
  }
  return undefined;
}

function collectSlots(svg: string): LoopMotionError | readonly Slot[] {
  const slots: Slot[] = [];
  const groups = [...svg.matchAll(/<g\b[^>]*\bdata-mm="([^"]+)"[^>]*>/g)];
  for (const [index, match] of groups.entries()) {
    const tag = match[0];
    const kind = match[1] ?? "";
    const id = groupId(tag, index);
    const segmentStart = (match.index ?? 0) + tag.length;
    const segmentEnd = groups[index + 1]?.index ?? svg.length;

    if (kind === "label") {
      const delayMs = readDelay(tag, "--mm-delay");
      if (delayMs === undefined) {
        return new LoopMotionError({
          message: `group ${id}: label has no delay`,
        });
      }
      const problem = checkAnimatedClasses(
        svg,
        segmentStart,
        segmentEnd,
        "rise",
        id,
      );
      if (problem) return problem;
      slots.push({
        delayMs,
        effect: "rise",
        tagIndex: tagIndexAfterName(svg, match.index ?? 0),
      });
      continue;
    }

    if (kind === "node") {
      const effect = /data-mm-effect="([^"]*)"/.exec(tag)?.[1];
      if (effect !== "pop") {
        return new LoopMotionError({
          message: `group ${id}: unsupported node effect ${effect ?? "missing"}`,
        });
      }
      const delayMs = readDelay(tag, "--mm-delay");
      if (delayMs === undefined) {
        return new LoopMotionError({ message: `group ${id}: node has no delay` });
      }
      const child = findChildTag(svg, segmentStart, segmentEnd, "mm-body", id);
      if (child instanceof LoopMotionError) return child;
      const problem = checkAnimatedClasses(
        svg,
        segmentStart,
        segmentEnd,
        "pop",
        id,
      );
      if (problem) return problem;
      slots.push({
        delayMs,
        effect: "pop",
        tagIndex: tagIndexAfterName(svg, child.tagStart),
      });
      continue;
    }

    if (kind !== "edge") {
      return new LoopMotionError({
        message: `group ${id}: unsupported data-mm ${kind}`,
      });
    }

    const drawDelay = readDelay(tag, "--mm-delay");
    const markerDelay = readDelay(tag, "--mm-marker-delay");
    if (drawDelay === undefined) {
      return new LoopMotionError({ message: `group ${id}: edge has no draw delay` });
    }
    if (markerDelay === undefined) {
      return new LoopMotionError({
        message: `group ${id}: edge has no marker delay`,
      });
    }
    const draw = findChildTag(svg, segmentStart, segmentEnd, "mm-draw", id);
    if (draw instanceof LoopMotionError) return draw;
    const marker = findChildTag(
      svg,
      segmentStart,
      segmentEnd,
      "marker mm-marker",
      id,
    );
    if (marker instanceof LoopMotionError) return marker;
    const problem = checkAnimatedClasses(
      svg,
      segmentStart,
      segmentEnd,
      "draw",
      id,
    );
    if (problem) return problem;
    slots.push(
      {
        delayMs: drawDelay,
        effect: "draw",
        tagIndex: tagIndexAfterName(svg, draw.tagStart),
      },
      {
        delayMs: markerDelay,
        effect: "marker",
        tagIndex: tagIndexAfterName(svg, marker.tagStart),
      },
    );
  }
  return slots;
}

function findChildTag(
  svg: string,
  from: number,
  to: number,
  className: string,
  group: string,
): LoopMotionError | { tag: string; tagStart: number } {
  const marker = `class="${className}"`;
  const first = svg.indexOf(marker, from);
  if (first === -1 || first >= to) {
    return new LoopMotionError({
      message: `group ${group}: missing animated element ${className}`,
    });
  }
  const second = svg.indexOf(marker, first + 1);
  if (second !== -1 && second < to) {
    return new LoopMotionError({
      message: `group ${group}: multiple animated elements ${className}`,
    });
  }
  const tagStart = svg.lastIndexOf("<", first);
  const tagEnd = svg.indexOf(">", first);
  if (tagStart < from || tagEnd === -1 || tagEnd >= to) {
    return new LoopMotionError({
      message: `group ${group}: malformed animated element ${className}`,
    });
  }
  return { tag: svg.slice(tagStart, tagEnd + 1), tagStart };
}

function groupId(tag: string, index: number): string {
  const match = /data-id="([^"]*)"/.exec(tag);
  return match?.[1] ?? `group ${index}`;
}

function readDelay(tag: string, variable: string): number | undefined {
  const match = new RegExp(`${variable}:(\\d+)ms`).exec(tag);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

function readKeyframes(
  svg: string,
  effect: EffectKey,
): Keyframes | LoopMotionError {
  const name = keyframeNames[effect];
  const match = new RegExp(
    `@keyframes ${name}\\{from\\{([^}]*)\\}to\\{([^}]*)\\}\\}`,
  ).exec(svg);
  if (match?.[1] === undefined || match[2] === undefined) {
    return new LoopMotionError({ message: `missing keyframes ${name}` });
  }
  return { from: match[1], to: match[2] };
}

function tagIndexAfterName(svg: string, tagStart: number): number {
  const name = /^<([a-zA-Z][a-zA-Z0-9-]*)/.exec(svg.slice(tagStart));
  return name?.[1] === undefined ? tagStart : tagStart + 1 + name[1].length;
}
