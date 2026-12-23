import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  buildWorkflowStrip,
  WORKFLOW_STAGES,
} from "../../site/scripts/workflow-strip";

describe("buildWorkflowStrip", () => {
  it.effect("renders the eight-stage strip with loop and escalation", () =>
    Effect.gen(function* () {
      const svg = yield* buildWorkflowStrip(WORKFLOW_STAGES);
      expect(svg).toContain('id="workflow-strip"');
      expect(svg).toContain(
        '<title id="workflow-strip-title">SDLC workflow strip</title>',
      );
      expect(svg).toContain('aria-labelledby="workflow-strip-title"');
      expect(svg).toContain('viewBox="0 0 1000 168"');
      expect(svg).toContain('width="1000"');
      expect(svg).toContain('height="168"');
      expect(svg).toContain('rx="10"');
      expect(svg).toContain('stroke-width="1.5"');
      expect(svg).toContain('stroke-dasharray="1"');
      expect(svg).not.toContain("<marker");
      expect(svg).not.toContain("marker-end");
      expect(svg).not.toContain("<script");
      for (const label of [
        ">1 Discover<",
        ">2 Plan<",
        ">3 Spec<",
        ">4 Implement<",
        ">5 Review<",
        ">6 Validate<",
        ">7 Release<",
        ">8 Follow-up<",
      ]) {
        expect(svg).toContain(label);
      }
      expect(svg).toContain("revise, max 3");
      expect(svg).toContain(
        "Blocked or low confidence at any stage: escalate to the human",
      );
      expect(svg).toContain(
        "@keyframes ws-pop-0{0%{opacity:0;transform:scale(.9)}5.9322%,93.6441%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}",
      );
      expect(svg).toContain(
        "@keyframes ws-pop-1680{0%,35.5932%{opacity:0;transform:scale(.9)}41.5254%,93.6441%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.9)}}",
      );
      expect(svg).toContain(
        "@keyframes ws-draw-1780{0%,37.7119%{stroke-dashoffset:1}44.7034%,93.6441%{stroke-dashoffset:0}100%{stroke-dashoffset:1}}",
      );
      expect(svg).toContain(
        ".ws-pop-0{animation-name:ws-pop-0;animation-duration:4720ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both;transform-box:fill-box;transform-origin:center}",
      );
      expect(svg).toContain(
        ".ws-draw-240{animation-name:ws-draw-240;animation-duration:4720ms;animation-delay:0s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1);animation-fill-mode:both}",
      );
      const styleStart = svg.lastIndexOf("<style>");
      const before = svg.slice(0, styleStart);
      expect(before).not.toMatch(/@keyframes/i);
      expect(before).not.toMatch(/animation/i);
      expect(before).not.toMatch(/style=/i);
      const style = svg.slice(styleStart);
      expect(
        style.startsWith(
          "<style>@media (prefers-reduced-motion: no-preference){",
        ),
      ).toBe(true);
      const open = style.indexOf("{");
      let depth = 0;
      let close = -1;
      for (let index = open; index < style.length; index += 1) {
        if (style[index] === "{") depth += 1;
        else if (style[index] === "}") {
          depth -= 1;
          if (depth === 0) {
            close = index;
            break;
          }
        }
      }
      expect(close).toBeGreaterThan(open);
      const inside = style.slice(open, close + 1);
      expect(inside).toContain("@keyframes ws-pop-0{");
      expect(inside).toContain(".ws-fade-2090{");
      const after = style.slice(close + 1);
      expect(after).not.toMatch(/@keyframes/i);
      expect(after).not.toMatch(/animation/i);
      expect(after).not.toMatch(/\.ws-[a-z]+-\d+\s*\{/i);
      const count = (text: string, pattern: RegExp): number =>
        [...text.matchAll(pattern)].length;
      expect(count(style, /@keyframes\s/gi)).toBe(
        count(inside, /@keyframes\s/gi),
      );
      expect(count(style, /animation(?:-name)?\s*:/gi)).toBe(
        count(inside, /animation(?:-name)?\s*:/gi),
      );
      expect(count(style, /\.ws-[a-z]+-\d+\s*\{/gi)).toBe(
        count(inside, /\.ws-[a-z]+-\d+\s*\{/gi),
      );
      const bodyClasses = [
        ...new Set(
          [...before.matchAll(/class="(ws-[a-z]+-\d+)"/g)].map(
            (match) => match[1] ?? "",
          ),
        ),
      ].sort();
      const ruleClasses = [
        ...new Set(
          [...inside.matchAll(/\.(ws-[a-z]+-\d+)\s*\{/gi)].map(
            (match) => match[1] ?? "",
          ),
        ),
      ].sort();
      const keyframeNames = [
        ...new Set(
          [...inside.matchAll(/@keyframes\s+(ws-[a-z]+-\d+)\s*\{/gi)].map(
            (match) => match[1] ?? "",
          ),
        ),
      ].sort();
      expect(ruleClasses).toEqual(bodyClasses);
      expect(keyframeNames).toEqual(bodyClasses);
    }),
  );

  it.effect("trims padded stage names", () =>
    Effect.gen(function* () {
      const svg = yield* buildWorkflowStrip([
        "Discover",
        "  Plan  ",
        "Spec",
        "Implement",
        "Review",
        "Validate",
        "Release",
        "Follow-up",
      ]);
      expect(svg).toContain(">2 Plan<");
      expect(svg).not.toContain("  Plan  ");
    }),
  );

  it.effect("fails on the wrong number of stages", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        buildWorkflowStrip(WORKFLOW_STAGES.slice(0, 7)),
      );
      expect(error._tag).toBe("WorkflowStripError");
      expect(error.message).toBe("workflow strip needs exactly 8 stages, got 7");
    }),
  );

  it.effect("fails on an empty stage and names its 1-based index", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        buildWorkflowStrip([
          "Discover",
          "  ",
          "Spec",
          "Implement",
          "Review",
          "Validate",
          "Release",
          "Follow-up",
        ]),
      );
      expect(error._tag).toBe("WorkflowStripError");
      expect(error.message).toBe("stage 2 is empty");
    }),
  );
});
