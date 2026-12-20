import { Effect, Schema } from "effect";
import { isMap, isScalar, parseDocument } from "yaml";

import { errorMessage, firstLine, FrontmatterError } from "./errors";

const FrontmatterSchema = Schema.Struct({
  description: Schema.String,
  "disable-model-invocation": Schema.optionalKey(Schema.Boolean),
  name: Schema.String,
});

export interface ParsedSkill {
  body: string;
  data: SkillFrontmatter;
  keys: readonly string[];
}

export interface SkillFrontmatter {
  description: string;
  disableModelInvocation?: boolean;
  name: string;
}

export function parseFrontmatter(
  raw: string,
): Effect.Effect<ParsedSkill, FrontmatterError> {
  return Effect.gen(function* () {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(raw);
    if (!match) {
      return yield* Effect.fail(
        new FrontmatterError({
          message: "missing YAML frontmatter block delimited by ---",
        }),
      );
    }
    const document = parseDocument(match[1] ?? "", {
      strict: true,
      uniqueKeys: true,
    });
    const yamlError = document.errors[0];
    if (yamlError !== undefined) {
      return yield* Effect.fail(
        new FrontmatterError({
          message: `invalid YAML: ${firstLine(yamlError.message)}`,
        }),
      );
    }
    const keys: string[] = [];
    if (isMap(document.contents)) {
      for (const pair of document.contents.items) {
        const key = pair.key;
        keys.push(String(isScalar(key) ? key.value : key));
      }
    }
    const rawData = yield* Effect.try({
      catch: (error) =>
        new FrontmatterError({
          message: `invalid YAML: ${errorMessage(error)}`,
        }),
      try: () => document.toJS(),
    });
    const decoded = yield* Schema.decodeUnknownEffect(FrontmatterSchema)(
      rawData,
    ).pipe(
      Effect.mapError(
        (error) =>
          new FrontmatterError({
            message: `invalid frontmatter: ${firstLine(errorMessage(error))}`,
          }),
      ),
    );
    const name = decoded.name.trim();
    const description = decoded.description.trim();
    if (name === "") {
      return yield* Effect.fail(
        new FrontmatterError({
          message: "frontmatter name must be a non-empty string",
        }),
      );
    }
    if (description === "") {
      return yield* Effect.fail(
        new FrontmatterError({
          message: "frontmatter description must be a non-empty string",
        }),
      );
    }
    const disableModelInvocation = decoded["disable-model-invocation"];
    const data: SkillFrontmatter = {
      description,
      name,
      ...(disableModelInvocation !== undefined ? { disableModelInvocation } : {}),
    };
    return { body: match[2] ?? "", data, keys };
  });
}
