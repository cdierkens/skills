import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { withLoopingMotion } from "../../site/scripts/loop-diagram-motion";

const fixture = [
  '<svg xmlns="http://www.w3.org/2000/svg">',
  "<style>",
  "@keyframes mm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}",
  "@keyframes mm-fade{from{opacity:0}to{opacity:1}}",
  "@keyframes mm-pop{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:scale(1)}}",
  "@keyframes mm-rise{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}",
  "</style>",
  '<g data-mm="edge" style="--mm-delay:0ms;--mm-marker-delay:70ms">',
  '<path class="mm-draw"/>',
  '<path class="marker mm-marker"/>',
  "</g>",
  '<g data-mm="node" style="--mm-delay:140ms"><g class="mm-body"/></g>',
  '<g data-mm="label" style="--mm-delay:210ms"></g>',
  "</svg>",
].join("");

describe("withLoopingMotion", () => {
  it.effect("rewrites every animated element onto one shared cycle", () =>
    Effect.gen(function* () {
      const looped = yield* withLoopingMotion(fixture);
      expect(looped).toContain('<path data-mm-loop="draw-0" class="mm-draw"/>');
      expect(looped).toContain(
        '<path data-mm-loop="marker-70" class="marker mm-marker"/>',
      );
      expect(looped).toContain('data-mm-loop="pop-140"');
      expect(looped).toContain('data-mm-loop="rise-210"');
      expect(looped).toContain(
        "mm-loop-draw-0{0%{stroke-dashoffset:1}12.6482%,92.0949%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}",
      );
      expect(looped).toContain(
        "mm-loop-marker-70{0%,2.7668%{opacity:0}9.8814%,92.0949%{opacity:1}100%{opacity:0}}",
      );
      expect(looped).toContain(
        "mm-loop-pop-140{0%,5.5336%{opacity:0;transform:scale(.88)}15.8103%,92.0949%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.88)}}",
      );
      expect(looped).toContain(
        "mm-loop-rise-210{0%,8.3004%{opacity:0;transform:translateY(-4px)}16.996%,92.0949%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-4px)}}",
      );
      expect(looped).toContain("animation-duration:2530ms !important");
      expect(looped).toContain("animation-delay:0s !important");
      expect(looped).toContain("animation-iteration-count:infinite !important");
      const appended = looped.slice(looped.lastIndexOf("<style>"));
      expect(appended.startsWith('<style>@media (prefers-reduced-motion: no-preference){')).toBe(true);
      expect(appended).not.toContain("animation-duration:0ms");
    }),
  );
});
