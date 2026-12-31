import { Schema } from "effect";

export class AgentsPointerError extends Schema.TaggedError<AgentsPointerError>()(
  "AgentsPointerError",
  { message: Schema.String },
) {}

export class BuildError extends Schema.TaggedError<BuildError>()("BuildError", {
  message: Schema.String,
}) {}

export class CatalogError extends Schema.TaggedError<CatalogError>()(
  "CatalogError",
  { message: Schema.String },
) {}

export class CliError extends Schema.TaggedError<CliError>()("CliError", {
  message: Schema.String,
}) {}

export class FrontmatterError extends Schema.TaggedError<FrontmatterError>()(
  "FrontmatterError",
  { message: Schema.String },
) {}

export class ScenarioFileError extends Schema.TaggedError<ScenarioFileError>()(
  "ScenarioFileError",
  { message: Schema.String },
) {}

export class SdlcBlockError extends Schema.TaggedError<SdlcBlockError>()(
  "SdlcBlockError",
  {
    message: Schema.String,
    path: Schema.optionalKey(Schema.String),
    remediation: Schema.optionalKey(Schema.String),
  },
) {}

export class SdlcEvidenceError extends Schema.TaggedError<SdlcEvidenceError>()(
  "SdlcEvidenceError",
  {
    message: Schema.String,
    path: Schema.optionalKey(Schema.String),
    remediation: Schema.optionalKey(Schema.String),
  },
) {}

export class SdlcGateError extends Schema.TaggedError<SdlcGateError>()(
  "SdlcGateError",
  {
    message: Schema.String,
    path: Schema.optionalKey(Schema.String),
    remediation: Schema.optionalKey(Schema.String),
  },
) {}

export class SdlcStateError extends Schema.TaggedError<SdlcStateError>()(
  "SdlcStateError",
  {
    message: Schema.String,
    path: Schema.optionalKey(Schema.String),
    remediation: Schema.optionalKey(Schema.String),
  },
) {}

export class StatsError extends Schema.TaggedError<StatsError>()("StatsError", {
  message: Schema.String,
}) {}

export class TrackerConfigError extends Schema.TaggedError<TrackerConfigError>()(
  "TrackerConfigError",
  { message: Schema.String },
) {}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return String(error);
}

export function firstLine(text: string): string {
  return text.split("\n")[0] ?? text;
}
