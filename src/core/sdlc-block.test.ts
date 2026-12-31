import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  parseSdlcBlock,
  renderSdlcBlock,
  replaceSdlcBlock,
  stateEndMarker,
  stateStartMarker,
} from "./sdlc-block";
import { type SdlcRecord, SdlcRecordSchema } from "./sdlc-state";

const timestamp = "2026-12-30T12:00:00Z";

const makeRecord = (
  overrides: Partial<{
    blockedReason: string;
    cleanup: string;
    lastTransitionReason: string;
    title: string;
    waiverReason: string;
  }> = {},
): Effect.Effect<SdlcRecord> =>
  Schema.decodeUnknownEffect(SdlcRecordSchema)({
    approvals: {},
    ...(overrides.blockedReason !== undefined
      ? { blocked: { at: timestamp, reason: overrides.blockedReason } }
      : {}),
    createdAt: timestamp,
    gates: {},
    ...(overrides.lastTransitionReason !== undefined
      ? { lastTransitionReason: overrides.lastTransitionReason }
      : {}),
    heads: {},
    schemaVersion: 1,
    stage: "plan",
    ticket: 71,
    ...(overrides.title !== undefined ? { title: overrides.title } : {}),
    updatedAt: timestamp,
    waivers:
      overrides.waiverReason !== undefined
        ? [
            {
              approvedAt: timestamp,
              approvedBy: "Chris",
              gate: "plan",
              reason: overrides.waiverReason,
            },
          ]
        : [],
    worktree: {
      branch: "feat/71",
      cleanup: overrides.cleanup ?? "none",
      path: ".worktrees/feat/71",
      status: "active",
      updatedAt: timestamp,
    },
  }).pipe(Effect.orDie);

const renderAndParse = (record: SdlcRecord) =>
  Effect.gen(function* () {
    const rendered = renderSdlcBlock(record);
    const parsed = yield* parseSdlcBlock(rendered, record.ticket);
    return { parsed, rendered };
  });

describe("sdlc state block", () => {
  it.effect("renders deterministically and round trips markers and escaping", () =>
    Effect.gen(function* () {
      const record = yield* makeRecord({
        blockedReason: "blocked --> <!-- sdlc-state:end -->",
        cleanup: "pending: a --> b",
        lastTransitionReason: "reason <!-- sdlc-state:start --> x",
        title: "title --> <!-- sdlc-state:start -->",
        waiverReason: "waived --> <!--",
      });
      const { parsed, rendered } = yield* renderAndParse(record);
      expect(rendered.startsWith(stateStartMarker)).toBe(true);
      expect(rendered.endsWith(`${stateEndMarker}\n`)).toBe(true);
      expect(rendered).toContain("\n<!--\n");
      expect(rendered).toContain("\n-->\n");
      const inner = rendered.slice(
        rendered.indexOf("\n<!--\n") + 6,
        rendered.lastIndexOf("\n-->\n"),
      );
      expect(inner.includes("<")).toBe(false);
      expect(inner.includes(">")).toBe(false);
      expect(inner).toContain("\\u003c");
      expect(inner).toContain("\\u003e");
      const keys = [...inner.matchAll(/^  "([^"]+)":/gm)].map((match) => match[1]);
      expect(keys).toEqual([...keys].sort((left, right) => (left ?? "").localeCompare(right ?? "")));
      expect(parsed.kind).toBe("ok");
      if (parsed.kind === "ok") {
        expect(renderSdlcBlock(parsed.record)).toBe(rendered);
        expect(parsed.record.title).toBe(record.title);
        expect(parsed.record.blocked?.reason).toBe(record.blocked?.reason);
        expect(parsed.record.waivers[0]?.reason).toBe("waived --> <!--");
        expect(parsed.record.lastTransitionReason).toBe(
          record.lastTransitionReason,
        );
        expect(parsed.record.worktree.cleanup).toBe("pending: a --> b");
      }
    }),
  );

  it.effect("appends, replaces, and preserves bytes outside markers", () =>
    Effect.gen(function* () {
      const record = yield* makeRecord();
      const rendered = renderSdlcBlock(record);
      expect(yield* replaceSdlcBlock("", record, "create")).toBe(rendered);
      expect(yield* replaceSdlcBlock("Body", record, "create")).toBe(
        `Body\n\n${rendered}`,
      );
      const before = `Intro  \r\n\r\n${rendered.trimEnd()}\r\nAfter  \n`;
      const updated = yield* makeRecord({ title: "Updated" });
      const replaced = yield* replaceSdlcBlock(before, updated, "update");
      expect(replaced.startsWith("Intro  \r\n\r\n")).toBe(true);
      expect(replaced.endsWith("\r\nAfter  \n")).toBe(true);
      const reparsed = yield* parseSdlcBlock(replaced, 71);
      expect(reparsed.kind).toBe("ok");
      if (reparsed.kind === "ok") {
        expect(reparsed.record.title).toBe("Updated");
      }
      const existingError = yield* Effect.exit(
        replaceSdlcBlock(rendered, record, "create"),
      );
      expect(String(existingError)).toContain("sdlc state block already exists");
      const missingError = yield* Effect.exit(
        replaceSdlcBlock("No block", record, "update"),
      );
      expect(String(missingError)).toContain("sdlc state block is missing");
      const absent = yield* parseSdlcBlock("Body without markers", 71);
      expect(absent).toEqual({ kind: "absent" });
    }),
  );

  it.effect("reports exact marker and decode errors", () =>
    Effect.gen(function* () {
      const record = yield* makeRecord();
      const rendered = renderSdlcBlock(record);
      const cases: readonly (readonly [string, string])[] = [
        [
          `${rendered}${rendered}`,
          "expected exactly one sdlc state block",
        ],
        [
          `${stateStartMarker}\nbody`,
          "sdlc state block markers are incomplete or out of order",
        ],
        [
          `${stateEndMarker}\nbody\n${stateStartMarker}`,
          "sdlc state block markers are incomplete or out of order",
        ],
        [
          `${stateStartMarker}\nbody\n${stateStartMarker}`,
          "sdlc state block markers are incomplete or out of order",
        ],
        [
          `${stateEndMarker}\nbody\n${stateEndMarker}`,
          "sdlc state block markers are incomplete or out of order",
        ],
        [
          `${stateStartMarker}\n{"schemaVersion":1}\n${stateEndMarker}`,
          "sdlc state block is missing its comment wrapper",
        ],
        [
          `${stateStartMarker}\n<!--\nnot json\n-->\n${stateEndMarker}`,
          "invalid sdlc state block:",
        ],
        [
          `${stateStartMarker}\n<!--\n{"schemaVersion":2}\n-->\n${stateEndMarker}`,
          "invalid sdlc state block:",
        ],
      ];
      for (const [body, expected] of cases) {
        const result = yield* parseSdlcBlock(body, 71);
        expect(result.kind).toBe("error");
        if (result.kind === "error") {
          expect(result.message).toContain(expected);
          expect(result.remediation).toBe(
            "repair or remove the sdlc state block markers in the issue body",
          );
        }
      }
      const mismatch = yield* parseSdlcBlock(rendered, 72);
      expect(mismatch).toEqual({
        kind: "error",
        message: "state record ticket #71 does not match issue #72",
        remediation: "repair or remove the state block for the hosting issue",
      });
      const invalidJson = yield* parseSdlcBlock(
        `${stateStartMarker}\n<!--\n{ invalid\n-->\n${stateEndMarker}`,
        71,
      );
      expect(invalidJson.kind).toBe("error");
    }),
  );

  it.effect("leaves an old Worktree section untouched", () =>
    Effect.gen(function* () {
      const record = yield* makeRecord();
      const body = `## Worktree\n\nBranch: old\n\n${renderSdlcBlock(record)}`;
      const parsed = yield* parseSdlcBlock(body, 71);
      expect(parsed.kind).toBe("ok");
      const updated = yield* replaceSdlcBlock(
        body,
        yield* makeRecord({ title: "New" }),
        "update",
      );
      expect(updated.startsWith("## Worktree\n\nBranch: old\n\n")).toBe(true);
    }),
  );
});
