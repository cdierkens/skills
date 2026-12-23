import { Effect, Schema } from "effect";

export class WorkflowStripError extends Schema.TaggedError<WorkflowStripError>()(
  "WorkflowStripError",
  { message: Schema.String },
) {}

export const WORKFLOW_STAGES = [
  "Discover",
  "Plan",
  "Spec",
  "Implement",
  "Review",
  "Validate",
  "Release",
  "Follow-up",
] as const;

const CYCLE_MS = 4500;
const FADE_OUT_MS = 300;
const HOLD_END = ((CYCLE_MS - FADE_OUT_MS) / CYCLE_MS) * 100;
const FONT_STACK = "&quot;Iowan Old Style&quot;, &quot;Palatino Linotype&quot;, Palatino, Georgia, serif";
const PILL_WIDTH = 106;
const PILL_HEIGHT = 40;
const PILL_TOP = 24;
const PILL_STEP = 121;
const FIRST_X = 23.5;

const TIMING = {
  arrowMs: 200,
  labelDelayMs: 1800,
  labelMs: 260,
  loopDelayMs: 1620,
  loopMs: 300,
  noteDelayMs: 1900,
  noteMs: 300,
  popMs: 260,
  staggerMs: 220,
} as const;

type EffectName = "draw" | "fade" | "pop";

interface Motion {
  readonly delay: number;
  readonly duration: number;
  readonly effect: EffectName;
}

const className = (motion: Motion): string =>
  `ws-${motion.effect}-${motion.delay}`;

const formatNumber = (value: number): string =>
  String(Number(value.toFixed(4)));

const formatPercent = (value: number): string =>
  value.toFixed(4).replace(/\.?0+$/, "");

const escapeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export function buildWorkflowStrip(
  stages: readonly string[],
): Effect.Effect<string, WorkflowStripError> {
  return Effect.suspend(() =>
    Effect.map(validateStages(stages), (trimmed) => buildSvg(trimmed)),
  );
}

function buildSvg(stages: readonly string[]): string {
  const motions = new Map<string, Motion>();
  const register = (motion: Motion): string => {
    const name = className(motion);
    motions.set(name, motion);
    return name;
  };
  const stageClasses = stages.map((_, index) =>
    register({
      delay: index * TIMING.staggerMs,
      duration: TIMING.popMs,
      effect: "pop",
    }),
  );
  const arrowClasses = stages.slice(0, -1).map((_, index) =>
    register({
      delay: (index + 1) * TIMING.staggerMs,
      duration: TIMING.arrowMs,
      effect: "draw",
    }),
  );
  const loopClass = register({
    delay: TIMING.loopDelayMs,
    duration: TIMING.loopMs,
    effect: "draw",
  });
  const labelClass = register({
    delay: TIMING.labelDelayMs,
    duration: TIMING.labelMs,
    effect: "fade",
  });
  const noteClass = register({
    delay: TIMING.noteDelayMs,
    duration: TIMING.noteMs,
    effect: "fade",
  });

  const parts: string[] = [];
  parts.push(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 168" width="1000" height="168" id="workflow-strip" role="img" aria-labelledby="workflow-strip-title" aria-describedby="workflow-strip-desc">',
    '<title id="workflow-strip-title">SDLC workflow strip</title>',
    '<desc id="workflow-strip-desc">Eight stages from Discover to Follow-up with a review revision loop capped at 3 rounds and escalation to the human when blocked or low confidence.</desc>',
  );
  for (const [index, label] of stages.entries()) {
    parts.push(pill(index, label, stageClasses[index] ?? ""));
  }
  for (const [index, arrowClass] of arrowClasses.entries()) {
    parts.push(straightArrow(index, arrowClass));
  }
  parts.push(
    `<path class="${loopClass}" d="M560.5 64V80Q560.5 86 554.5 86H445.5Q439.5 86 439.5 80V70" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-dasharray="1" stroke-dashoffset="0"/>`,
    `<path class="${loopClass}" d="M435.5 75L439.5 70L443.5 75" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1" stroke-dashoffset="0"/>`,
    `<text class="${labelClass}" x="500" y="106" text-anchor="middle" font-size="13" font-family="${FONT_STACK}" fill="#5b625d">revise, max 3</text>`,
    `<g class="${noteClass}"><rect x="23.5" y="122" width="953" height="32" rx="16" fill="#ffffff" stroke="#5b625d" stroke-dasharray="4 4"/><text x="500" y="143" text-anchor="middle" font-size="13.5" font-family="${FONT_STACK}" fill="#1f2421">Blocked or low confidence at any stage: escalate to the human</text></g>`,
  );
  const css = [...motions.values()]
    .map((motion) => `${keyframeCss(motion)}${ruleCss(motion)}`)
    .join("");
  parts.push(
    `<style>@media (prefers-reduced-motion: no-preference){${css}}</style>`,
    "</svg>",
  );
  return parts.join("");
}

function keyframeCss(motion: Motion): string {
  const name = className(motion);
  const off = startStop(motion);
  const on = revealStop(motion);
  if (motion.effect === "pop") {
    return `@keyframes ${name}{${off}{opacity:0;transform:scale(.9)}${on}{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}`;
  }
  if (motion.effect === "draw") {
    return `@keyframes ${name}{${off}{stroke-dashoffset:1}${on}{stroke-dashoffset:0}100%{stroke-dashoffset:1}}`;
  }
  return `@keyframes ${name}{${off}{opacity:0}${on}{opacity:1}100%{opacity:0}}`;
}

function pill(index: number, label: string, pillClass: string): string {
  const x = FIRST_X + index * PILL_STEP;
  const cx = x + PILL_WIDTH / 2;
  return `<g class="${pillClass}"><rect x="${formatNumber(x)}" y="${PILL_TOP}" width="${PILL_WIDTH}" height="${PILL_HEIGHT}" rx="10" fill="#edf3ea" stroke="#1f5c45" stroke-width="1.5"/><text x="${formatNumber(cx)}" y="49" text-anchor="middle" font-size="15" font-family="${FONT_STACK}" fill="#1f2421">${index + 1} ${escapeXml(label)}</text></g>`;
}

function revealStop(motion: Motion): string {
  const end = ((motion.delay + motion.duration) / CYCLE_MS) * 100;
  return `${formatPercent(end)}%,${formatPercent(HOLD_END)}%`;
}

function ruleCss(motion: Motion): string {
  const name = className(motion);
  const origin =
    motion.effect === "pop" ? ";transform-box:fill-box;transform-origin:center" : "";
  return `.${name}{animation-name:${name};animation-duration:${CYCLE_MS}ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both${origin}}`;
}

function startStop(motion: Motion): string {
  const start = (motion.delay / CYCLE_MS) * 100;
  return start > 0 ? `0%,${formatPercent(start)}%` : "0%";
}

function straightArrow(index: number, arrowClass: string): string {
  const x = FIRST_X + index * PILL_STEP;
  const x1 = x + PILL_WIDTH + 2;
  const x2 = x + PILL_STEP - 2;
  const headStart = formatNumber(x2 - 5);
  const common = `class="${arrowClass}" pathLength="1" fill="none" stroke="#5b625d" stroke-width="1.5" stroke-dasharray="1" stroke-dashoffset="0"`;
  return `<path ${common} d="M${formatNumber(x1)} 44H${formatNumber(x2)}"/><path ${common} d="M${headStart} 40L${formatNumber(x2)} 44L${headStart} 48" stroke-linecap="round" stroke-linejoin="round"/>`;
}

function validateStages(
  stages: readonly string[],
): Effect.Effect<readonly string[], WorkflowStripError> {
  if (stages.length !== 8) {
    return Effect.fail(
      new WorkflowStripError({
        message: `workflow strip needs exactly 8 stages, got ${stages.length}`,
      }),
    );
  }
  const trimmed: string[] = [];
  for (const [index, stage] of stages.entries()) {
    const value = stage.trim();
    if (value.length === 0) {
      return Effect.fail(
        new WorkflowStripError({
          message: `stage ${index + 1} is empty`,
        }),
      );
    }
    trimmed.push(value);
  }
  return Effect.succeed(trimmed);
}
