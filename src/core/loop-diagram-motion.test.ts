import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { withLoopingMotion } from "../../site/scripts/loop-diagram-motion";

const keyframes = [
  "@keyframes mm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}",
  "@keyframes mm-fade{from{opacity:0}to{opacity:1}}",
  "@keyframes mm-pop{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:scale(1)}}",
  "@keyframes mm-rise{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}",
].join("");

const wrap = (body: string, style = keyframes) =>
  `<svg xmlns="http://www.w3.org/2000/svg"><style>${style}</style>${body}</svg>`;

const edge = (id = "edge0", extra = "") =>
  `<g data-mm="edge" data-id="${id}" style="--mm-delay:0ms;--mm-marker-delay:70ms"><path class="mm-draw"/>${extra}<path class="marker mm-marker"/></g>`;

const node = (effect = "pop") =>
  `<g data-mm="node" data-id="node0" data-mm-effect="${effect}" style="--mm-delay:140ms"><g class="mm-body"/></g>`;

const label = (child = "") =>
  `<g data-mm="label" data-id="label0" style="--mm-delay:210ms">${child}</g>`;

const fixture = wrap(`${edge()}${node()}${label()}`);

const failureCases = [
  {
    message: "missing keyframes mm-rise",
    name: "fails when a keyframe is missing",
    svg: wrap(label(), keyframes.replace(/@keyframes mm-rise\{[^}]*\}[^}]*\}/, "")),
  },
  {
    message: "group edge0: missing animated element marker mm-marker",
    name: "fails when an edge lacks its marker",
    svg: wrap(
      `<g data-mm="edge" data-id="edge0" style="--mm-delay:0ms;--mm-marker-delay:70ms"><path class="mm-draw"/></g>`,
    ),
  },
  {
    message: "group node0: missing animated element mm-body",
    name: "fails when a node lacks its body",
    svg: wrap(
      `<g data-mm="node" data-id="node0" data-mm-effect="pop" style="--mm-delay:140ms"></g>`,
    ),
  },
  {
    message: "group node0: unsupported node effect fade",
    name: "fails on an unsupported node effect",
    svg: wrap(node("fade")),
  },
  {
    message: "group node0: unsupported node effect missing",
    name: "fails on a node without an effect attribute",
    svg: wrap(
      `<g data-mm="node" data-id="node0" style="--mm-delay:140ms"><g class="mm-body"/></g>`,
    ),
  },
  {
    message: "group message0: unsupported data-mm message",
    name: "fails on an unknown data-mm group",
    svg: wrap('<g data-mm="message" data-id="message0"></g>'),
  },
  {
    message: "group label0: unmapped animated class mm-message-text",
    name: "fails on an animated label child",
    svg: wrap(label('<text class="mm-message-text"/>')),
  },
  {
    message: "group edge0: multiple animated elements mm-draw",
    name: "fails on multiple animated children",
    svg: wrap(
      `<g data-mm="edge" data-id="edge0" style="--mm-delay:0ms;--mm-marker-delay:70ms"><path class="mm-draw"/><path class="mm-draw"/><path class="marker mm-marker"/></g>`,
    ),
  },
  {
    message: "group edge0: edge has no draw delay",
    name: "fails when an edge has no draw delay",
    svg: wrap(
      `<g data-mm="edge" data-id="edge0" style="--mm-marker-delay:70ms"><path class="mm-draw"/><path class="marker mm-marker"/></g>`,
    ),
  },
  {
    message: "no animated elements",
    name: "fails when there are no animated elements",
    svg: wrap(""),
  },
] as const;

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
      expect(
        appended.startsWith(
          '<style>@media (prefers-reduced-motion: no-preference){',
        ),
      ).toBe(true);
      for (const match of appended.matchAll(
        /\[data-mm-loop="[^"]+"\]\{animation-name:(mm-loop-[^ ]+)/g,
      )) {
        expect(appended).toContain(`@keyframes ${match[1]}{`);
      }
      for (const match of appended.matchAll(/@keyframes (mm-loop-[^{]+)\{/g)) {
        expect(appended).toContain(`animation-name:${match[1]} `);
      }
      const ruleNames = [
        ...appended.matchAll(
          /\[data-mm-loop="[^"]+"\]\{animation-name:(mm-loop-[^ ]+)/g,
        ),
      ].map((match) => match[1]);
      const keyframeNames = [
        ...appended.matchAll(/@keyframes (mm-loop-[^{]+)\{/g),
      ].map((match) => match[1]);
      expect(ruleNames.length).toBe(4);
      expect(keyframeNames.length).toBe(4);
    }),
  );

  for (const testCase of failureCases) {
    it.effect(testCase.name, () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(withLoopingMotion(testCase.svg));
        expect(error._tag).toBe("LoopMotionError");
        expect(error.message).toContain(testCase.message);
      }),
    );
  }
});
