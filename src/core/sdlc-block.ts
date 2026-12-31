import { Effect, Schema } from "effect";

import { errorMessage, firstLine, SdlcBlockError } from "./errors";
import { type SdlcRecord, SdlcRecordSchema } from "./sdlc-state";

export const stateStartMarker = "<!-- sdlc-state:start -->";
export const stateEndMarker = "<!-- sdlc-state:end -->";

const markerRemediation =
  "repair or remove the sdlc state block markers in the issue body";

export type SdlcBlockParseResult =
  | { kind: "absent" }
  | { kind: "error"; message: string; remediation: string }
  | { kind: "ok"; rawBlock: string; record: SdlcRecord };

type ParsedBlockWithSpan =
  | {
      endIndex: number;
      kind: "ok";
      rawBlock: string;
      record: SdlcRecord;
      startIndex: number;
    }
  | { kind: "absent" }
  | { kind: "error"; message: string; remediation: string };

const findAllIndices = (haystack: string, needle: string): number[] => {
  const indices: number[] = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index === -1) break;
    indices.push(index);
    from = index + needle.length;
  }
  return indices;
};

type MarkerSpanResult =
  | { endIndex: number; kind: "ok"; startIndex: number }
  | { kind: "absent" }
  | { kind: "error"; message: string; remediation: string };

const locateMarkers = (issueBody: string): MarkerSpanResult => {
  const starts = findAllIndices(issueBody, stateStartMarker);
  const ends = findAllIndices(issueBody, stateEndMarker);
  if (starts.length === 0 && ends.length === 0) return { kind: "absent" };
  if (starts.length === ends.length && starts.length >= 2) {
    return {
      kind: "error",
      message: "expected exactly one sdlc state block",
      remediation: markerRemediation,
    };
  }
  const startIndex = starts[0];
  const endIndex = ends[0];
  if (
    starts.length !== 1 ||
    ends.length !== 1 ||
    startIndex === undefined ||
    endIndex === undefined ||
    endIndex < startIndex
  ) {
    return {
      kind: "error",
      message: "sdlc state block markers are incomplete or out of order",
      remediation: markerRemediation,
    };
  }
  return { endIndex, kind: "ok", startIndex };
};

const decodeRecord = (
  content: string,
): Effect.Effect<SdlcRecord | { message: string }, never> =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(SdlcRecordSchema))(
    content,
  ).pipe(
    Effect.map((record) => record),
    Effect.catch((error) =>
      Effect.succeed({
        message: `invalid sdlc state block: ${firstLine(errorMessage(error))}`,
      }),
    ),
  );

const parseBlockWithSpan = (
  issueBody: string,
  expectedTicket: number,
): Effect.Effect<ParsedBlockWithSpan> =>
  Effect.gen(function* () {
    const span = locateMarkers(issueBody);
    if (span.kind === "absent") return { kind: "absent" as const };
    if (span.kind === "error") {
      return {
        kind: "error" as const,
        message: span.message,
        remediation: span.remediation,
      };
    }
    const rawBlock = issueBody.slice(
      span.startIndex,
      span.endIndex + stateEndMarker.length,
    );
    const inner = issueBody
      .slice(span.startIndex + stateStartMarker.length, span.endIndex)
      .trim();
    if (
      !inner.startsWith("<!--") ||
      !inner.endsWith("-->") ||
      inner.length < 8
    ) {
      return {
        kind: "error" as const,
        message: "sdlc state block is missing its comment wrapper",
        remediation: markerRemediation,
      };
    }
    const content = inner.slice(4, -3);
    const decoded = yield* decodeRecord(content);
    if ("message" in decoded) {
      return {
        kind: "error" as const,
        message: decoded.message,
        remediation: markerRemediation,
      };
    }
    if (decoded.ticket !== expectedTicket) {
      return {
        kind: "error" as const,
        message: `state record ticket #${decoded.ticket} does not match issue #${expectedTicket}`,
        remediation:
          "repair or remove the state block for the hosting issue",
      };
    }
    return {
      endIndex: span.endIndex,
      kind: "ok" as const,
      rawBlock,
      record: decoded,
      startIndex: span.startIndex,
    };
  });

export const parseSdlcBlock = (
  issueBody: string,
  expectedTicket: number,
): Effect.Effect<SdlcBlockParseResult> =>
  parseBlockWithSpan(issueBody, expectedTicket).pipe(
    Effect.map((parsed) => {
      if (parsed.kind !== "ok") return parsed;
      return {
        kind: "ok" as const,
        rawBlock: parsed.rawBlock,
        record: parsed.record,
      };
    }),
  );

const sortValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (item !== undefined) sorted[key] = sortValue(item);
    }
    return sorted;
  }
  return value;
};

export const renderSdlcBlock = (record: SdlcRecord): string => {
  const json = JSON.stringify(sortValue(record), null, 2)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e");
  return [
    stateStartMarker,
    "<!--",
    json,
    "-->",
    stateEndMarker,
    "",
  ].join("\n");
};

export const replaceSdlcBlock = (
  issueBody: string,
  record: SdlcRecord,
  mode: "create" | "update",
): Effect.Effect<string, SdlcBlockError> =>
  Effect.gen(function* () {
    const parsed = yield* parseBlockWithSpan(issueBody, record.ticket);
    if (mode === "create") {
      if (parsed.kind === "ok") {
        return yield* Effect.fail(
          new SdlcBlockError({
            message: "sdlc state block already exists",
            remediation: "use an update or remove the existing block manually",
          }),
        );
      }
      if (parsed.kind === "error") {
        return yield* Effect.fail(
          new SdlcBlockError({
            message: parsed.message,
            remediation: parsed.remediation,
          }),
        );
      }
      const block = renderSdlcBlock(record);
      return issueBody === "" ? block : `${issueBody}\n\n${block}`;
    }
    if (parsed.kind === "absent") {
      return yield* Effect.fail(
        new SdlcBlockError({
          message: "sdlc state block is missing",
          remediation: "create a record or repair the block manually",
        }),
      );
    }
    if (parsed.kind === "error") {
      return yield* Effect.fail(
        new SdlcBlockError({
          message: parsed.message,
          remediation: parsed.remediation,
        }),
      );
    }
    const block = renderSdlcBlock(record).replace(/\n$/, "");
    return (
      issueBody.slice(0, parsed.startIndex) +
      block +
      issueBody.slice(parsed.endIndex + stateEndMarker.length)
    );
  });
