import { parseDocument } from "yaml";

export type SkillFrontmatter = {
  name: string;
  description: string;
  disableModelInvocation?: boolean;
};

export type FrontmatterResult =
  | { ok: true; data: SkillFrontmatter; body: string }
  | { ok: false; error: string };

export function parseFrontmatter(raw: string): FrontmatterResult {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  if (!match) {
    return { ok: false, error: "missing YAML frontmatter block delimited by ---" };
  }
  const yamlSource = match[1] ?? "";
  const body = match[2] ?? "";
  let doc;
  try {
    doc = parseDocument(yamlSource, { strict: true, uniqueKeys: true });
  } catch (error) {
    return { ok: false, error: `invalid YAML: ${errorMessage(error)}` };
  }
  if (doc.errors.length > 0) {
    return { ok: false, error: `invalid YAML: ${firstLine(doc.errors[0]?.message ?? "parse error")}` };
  }
  let data: unknown;
  try {
    data = doc.toJS();
  } catch (error) {
    return { ok: false, error: `invalid YAML: ${errorMessage(error)}` };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { ok: false, error: "frontmatter must be a YAML mapping" };
  }
  const record = data as Record<string, unknown>;
  const name = record.name;
  const description = record.description;
  if (typeof name !== "string" || name.trim() === "") {
    return { ok: false, error: "frontmatter name must be a non-empty string" };
  }
  if (typeof description !== "string" || description.trim() === "") {
    return { ok: false, error: "frontmatter description must be a non-empty string" };
  }
  const disable = record["disable-model-invocation"];
  if (disable !== undefined && typeof disable !== "boolean") {
    return { ok: false, error: "disable-model-invocation must be a boolean" };
  }
  const dataOut: SkillFrontmatter = {
    name: name.trim(),
    description: description.trim(),
  };
  if (disable !== undefined) dataOut.disableModelInvocation = disable;
  return { ok: true, data: dataOut, body };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstLine(text: string): string {
  return text.split("\n")[0] ?? text;
}
