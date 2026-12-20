import { Console, Effect, FileSystem, Path, type PlatformError } from "effect";
import { fileURLToPath } from "node:url";

import { runCli } from "../../../core/run-cli";

interface Diagnostic {
  code: string;
  file: string;
  line: number;
  message: string;
}

interface Entry {
  body: string;
  date: string;
  id: string;
  line: number;
  link: string | undefined;
  promotedTo: string | undefined;
  section: Section;
  source: string;
  title: string;
}

interface FieldLines {
  date: number;
  link: number;
  promotedTo: number;
  source: number;
  title: number;
}

interface IdeasResult {
  exitCode: number;
  stderr: string;
  stdout: string;
}

interface ParsedCommand {
  body: string | undefined;
  command: string | undefined;
  force: boolean;
  format: string | undefined;
  help: boolean;
  link: string | undefined;
  positionals: string[];
  promotedTo: string | undefined;
  root: string | undefined;
  source: string | undefined;
  status: string | undefined;
  title: string | undefined;
}

interface ParseResult {
  diagnostics: Diagnostic[];
  entries: Entry[];
  fieldLines: Map<number, FieldLines>;
}

type Section = "done" | "inbox" | "next" | "parked";

const fileLabel = "IDEAS.md";

const sectionByHeading: Readonly<Record<string, Section>> = {
  Done: "done",
  Inbox: "inbox",
  Next: "next",
  Parked: "parked",
};

const headingsBySection: Readonly<Record<Section, string>> = {
  done: "Done",
  inbox: "Inbox",
  next: "Next",
  parked: "Parked",
};

const sectionOrder: readonly Section[] = ["inbox", "next", "parked", "done"];

const template = "# Ideas\n\n## Inbox\n\n## Next\n\n## Parked\n\n## Done\n";

const diagnostic = (
  code: string,
  line: number,
  message: string,
): Diagnostic => ({ code, file: fileLabel, line, message });

const at = (items: readonly string[], index: number): string =>
  items[index] ?? "";

interface BodyValidation {
  error: string | undefined;
}

export function isSupportedNodeVersion(version: string): boolean {
  const match = /^v?(\d+)/.exec(version.trim());
  if (match === null) return false;
  const majorText = match[1];
  if (majorText === undefined) return false;
  const major = Number.parseInt(majorText, 10);
  return Number.isFinite(major) && major >= 22;
}

export function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

export function renderIdeas(entries: readonly Entry[]): string {
  const lines = ["# Ideas"];
  for (const section of sectionOrder) {
    lines.push("", `## ${headingsBySection[section]}`);
    for (const entry of entries.filter((item) => item.section === section)) {
      lines.push(
        "",
        `### ${entry.id}`,
        `- date: ${entry.date}`,
        `- source: ${entry.source}`,
        `- title: ${entry.title}`,
      );
      if (entry.link !== undefined) lines.push(`- link: ${entry.link}`);
      if (entry.promotedTo !== undefined) {
        lines.push(`- promoted_to: ${entry.promotedTo}`);
      }
      if (entry.body !== "") {
        lines.push("", entry.body);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

export function validateBody(rawBody: string): BodyValidation {
  const lines = rawBody.replace(/\r\n?/g, "\n").split("\n");
  let fence: string | undefined;
  for (const line of lines) {
    const marker = fenceMarker(line);
    if (fence === undefined) {
      if (marker !== undefined) {
        fence = marker;
      } else if (headingMatch(line) !== undefined) {
        return {
          error: `body line contains a level 1 to 3 heading: ${line.trim()}`,
        };
      }
    } else if (isClosingFence(line, fence)) {
      fence = undefined;
    }
  }
  if (fence !== undefined) return { error: "body contains an unclosed code fence" };
  return { error: undefined };
}

function fenceMarker(line: string): string | undefined {
  const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
  return match?.[1];
}

function isClosingFence(line: string, fence: string): boolean {
  const character = fence.charAt(0);
  if (character === "") return false;
  const escaped = character === "`" ? "`" : "~";
  const pattern = new RegExp(`^ {0,3}${escaped}{${fence.length},}\\s*$`);
  return pattern.test(line);
}

function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return false;
  const year = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return false;
  }
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const maxDay = daysInMonth[month - 1] ?? 0;
  return day <= maxDay;
}

function normalizeBody(body: string): string {
  return trimBlankLines(body.replace(/\r\n?/g, "\n").split("\n"));
}

function trimBlankLines(lines: readonly string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && at(lines, start).trim() === "") start += 1;
  while (end > start && at(lines, end - 1).trim() === "") end -= 1;
  return lines.slice(start, end).join("\n");
}

const metadataPattern = /^-\s+(date|source|title|link|promoted_to):\s*(.*)$/;
const legacyPattern = /^\s*-\s+\[[ xX]\]\s+/;

interface HeadingMatch {
  level: number;
  text: string;
}

function headingMatch(line: string): HeadingMatch | undefined {
  const trimmed = line.replace(/[ \t]+$/, "");
  const match = /^ {0,3}(#{1,3})(?:[ \t]+(.*))?$/.exec(trimmed);
  if (match === null) return undefined;
  return {
    level: (match[1] ?? "").length,
    text: (match[2] ?? "").trim(),
  };
}
const idPattern = /^IDEA-\d{3,}$/;
const trackerRefPattern = /^#\d+$/;
const qualifiedRefPattern = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#\d+$/;

interface CompactEntry {
  date: string;
  id: string;
  source: string;
  status: Section;
  title: string;
}

interface EntryBuilder {
  bodyLines: string[];
  date: string;
  dateLine: number;
  line: number;
  link: string;
  linkLine: number;
  promotedLine: number;
  promotedTo: string;
  separatorSeen: boolean;
  source: string;
  sourceLine: number;
  title: string;
  titleLine: number;
}

interface InboxLoad {
  diagnostics: Diagnostic[];
  entries: Entry[];
  missing: boolean;
}

interface ReferenceValidation {
  diagnostics: Diagnostic[];
}

export function parseIdeas(raw: string): ParseResult {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const diagnostics: Diagnostic[] = [];
  const entries: Entry[] = [];
  const fieldLines = new Map<number, FieldLines>();
  const seenSections = new Set<Section>();
  const seenIds = new Set<string>();
  const seenTitles = new Map<string, string>();
  let currentSection: Section | undefined;
  let titleSeen = false;
  let index = 0;
  while (index < lines.length) {
    const line = at(lines, index);
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const heading = headingMatch(line);
    if (heading?.level === 1) {
      if (heading.text === "Ideas" && !titleSeen) {
        titleSeen = true;
      } else {
        diagnostics.push(diagnostic("unknown-section", index + 1, `unknown title heading: ${line.trim()}`));
      }
      index += 1;
      continue;
    }
    if (heading?.level === 2) {
      const section = sectionByHeading[heading.text];
      if (section === undefined) {
        diagnostics.push(diagnostic("unknown-section", index + 1, `unknown section heading: ${line.trim()}`));
      } else if (seenSections.has(section)) {
        diagnostics.push(diagnostic("duplicate-section", index + 1, `duplicate section: ${heading.text}`));
      } else {
        seenSections.add(section);
        currentSection = section;
      }
      index += 1;
      continue;
    }
    if (legacyPattern.test(line)) {
      diagnostics.push(
        diagnostic("legacy-entry", index + 1, "legacy checklist entry must be normalized to an IDEA-NNN entry"),
      );
      index += 1;
      continue;
    }
    if (heading?.level === 3) {
      if (currentSection === undefined) {
        diagnostics.push(
          diagnostic("entry-outside-section", index + 1, "entry appears before a valid section heading"),
        );
        index += 1;
        continue;
      }
      if (!idPattern.test(heading.text)) {
        diagnostics.push(
          diagnostic("invalid-entry-heading", index + 1, `invalid entry heading "${line.trim()}"`),
        );
        index += 1;
        continue;
      }
      const id = heading.text;
      if (seenIds.has(id)) {
        diagnostics.push(diagnostic("duplicate-id", index + 1, `duplicate entry ID ${id}`));
      }
      seenIds.add(id);
      const parsed = parseEntryBlock(lines, index, currentSection, id);
      diagnostics.push(...parsed.diagnostics);
      if (parsed.entry !== undefined) {
        const key = normalizeTitle(parsed.entry.title);
        const existing = seenTitles.get(key);
        if (parsed.entry.section !== "done" && key !== "" && existing !== undefined) {
          diagnostics.push(
            diagnostic(
              "duplicate-title",
              parsed.entry.line,
              `duplicate non-Done title matches ${existing}`,
            ),
          );
        } else if (parsed.entry.section !== "done" && key !== "") {
          seenTitles.set(key, parsed.entry.id);
        }
        entries.push(parsed.entry);
        fieldLines.set(parsed.entry.line, parsed.fieldLines);
      }
      index = parsed.next;
      continue;
    }
    diagnostics.push(diagnostic("unexpected-content", index + 1, `unexpected content outside an entry: ${line.trim()}`));
    index += 1;
  }
  for (const section of sectionOrder) {
    if (!seenSections.has(section)) {
      diagnostics.push(
        diagnostic("missing-section", 1, `missing section heading: ## ${headingsBySection[section]}`),
      );
    }
  }
  return { diagnostics, entries, fieldLines };
}

function compactEntry(entry: Entry): CompactEntry {
  return {
    date: entry.date,
    id: entry.id,
    source: entry.source,
    status: entry.section,
    title: entry.title,
  };
}

function escapeBriefField(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\r/g, "\\r");
}

function formatDiagnostics(diagnostics: readonly Diagnostic[], format: string): string {
  const sorted = [...diagnostics].sort(
    (left, right) => left.line - right.line || left.code.localeCompare(right.code),
  );
  if (format === "json") {
    return JSON.stringify({ diagnostics: sorted, ok: sorted.length === 0 }, null, 2);
  }
  if (sorted.length === 0) return `${fileLabel}: ok`;
  return sorted
    .map((item) => `${item.file}:${item.line}: ${item.code}: ${item.message}`)
    .join("\n");
}

function isPathInside(root: string, candidate: string, path: Path.Path): boolean {
  if (candidate.trim() === "" || path.isAbsolute(candidate)) return false;
  const rootResolved = path.resolve(root);
  const resolved = path.resolve(rootResolved, candidate);
  if (resolved === rootResolved) return true;
  return resolved.startsWith(`${rootResolved}${path.sep}`);
}

function isValidTrackerRef(reference: string): boolean {
  if (trackerRefPattern.test(reference)) return true;
  const match = qualifiedRefPattern.exec(reference);
  if (match === null) return false;
  const owner = match[1] ?? "";
  const repo = match[2] ?? "";
  return !/^\.+$/.test(owner) && !/^\.+$/.test(repo);
}

function loadInbox(
  root: string,
  filePath: string,
): Effect.Effect<
  InboxLoad,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const exists = yield* fs.exists(filePath);
    if (!exists) {
      return {
        diagnostics: [diagnostic("missing-file", 0, "IDEAS.md does not exist; run ideas init")],
        entries: [],
        missing: true,
      };
    }
    const raw = yield* fs.readFileString(filePath);
    const parsedDoc = parseIdeas(raw);
    const refs = yield* validateReferences(root, parsedDoc.entries, parsedDoc.fieldLines);
    return {
      diagnostics: [...parsedDoc.diagnostics, ...refs.diagnostics],
      entries: parsedDoc.entries,
      missing: false,
    };
  });
}

function newBuilder(idLine: number): EntryBuilder {
  return {
    bodyLines: [],
    date: "",
    dateLine: 0,
    line: idLine,
    link: "",
    linkLine: 0,
    promotedLine: 0,
    promotedTo: "",
    separatorSeen: false,
    source: "",
    sourceLine: 0,
    title: "",
    titleLine: 0,
  };
}

function parseCommand(argv: readonly string[]): { command: ParsedCommand | undefined; error: string | undefined } {
  const result: ParsedCommand = {
    body: undefined,
    command: undefined,
    force: false,
    format: undefined,
    help: false,
    link: undefined,
    positionals: [],
    promotedTo: undefined,
    root: undefined,
    source: undefined,
    status: undefined,
    title: undefined,
  };
  let index = 0;
  let endOfOptions = false;
  while (index < argv.length) {
    const arg = at(argv, index);
    if (!endOfOptions && arg === "--") {
      endOfOptions = true;
      index += 1;
      continue;
    }
    if (!endOfOptions && (arg === "--root" || arg.startsWith("--root="))) {
      if (result.root !== undefined) return { command: undefined, error: "duplicate --root option" };
      if (arg === "--root") {
        const value = argv[index + 1];
        if (value === undefined || value.trim() === "") {
          return { command: undefined, error: "--root requires a non-empty path" };
        }
        result.root = value;
        index += 1;
      } else {
        const value = arg.slice("--root=".length);
        if (value.trim() === "") {
          return { command: undefined, error: "--root requires a non-empty path" };
        }
        result.root = value;
      }
    } else if (!endOfOptions && arg === "--force") {
      result.force = true;
    } else if (!endOfOptions && (arg === "--help" || arg === "-h")) {
      result.help = true;
    } else if (!endOfOptions && arg === "--format") {
      const value = argv[index + 1];
      if (value === undefined) return { command: undefined, error: "--format requires a value" };
      result.format = value;
      index += 1;
    } else if (!endOfOptions && arg === "--status") {
      const value = argv[index + 1];
      if (value === undefined) return { command: undefined, error: "--status requires a value" };
      result.status = value;
      index += 1;
    } else if (!endOfOptions && (arg === "--title" || arg === "--source" || arg === "--body" || arg === "--link" || arg === "--promoted-to")) {
      const value = argv[index + 1];
      if (value === undefined) return { command: undefined, error: `${arg} requires a value` };
      if (arg === "--title") result.title = value;
      else if (arg === "--source") result.source = value;
      else if (arg === "--body") result.body = value;
      else if (arg === "--link") result.link = value;
      else result.promotedTo = value;
      index += 1;
    } else if (!endOfOptions && arg.startsWith("-")) {
      return { command: undefined, error: `Unknown option "${arg}"` };
    } else if (result.command === undefined) {
      result.command = arg;
    } else {
      result.positionals.push(arg);
    }
    index += 1;
  }
  return { command: result, error: undefined };
}

function parseEntryBlock(
  lines: readonly string[],
  start: number,
  section: Section,
  id: string,
): { diagnostics: Diagnostic[]; entry: Entry | undefined; fieldLines: FieldLines; next: number; } {
  const diagnostics: Diagnostic[] = [];
  const builder = newBuilder(start + 1);
  let index = start + 1;
  const seenFields = new Set<string>();
  while (index < lines.length) {
    const line = at(lines, index);
    if (line.trim() === "") {
      builder.separatorSeen = true;
      index += 1;
      break;
    }
    if (headingMatch(line) !== undefined) break;
    const match = metadataPattern.exec(line);
    if (match !== null) {
      const key = match[1] ?? "";
      const value = (match[2] ?? "").trim();
      if (seenFields.has(key)) {
        diagnostics.push(
          diagnostic("duplicate-field", index + 1, `duplicate field "${key}"`),
        );
      }
      seenFields.add(key);
      if (key === "date") {
        builder.date = value;
        builder.dateLine = index + 1;
      } else if (key === "source") {
        builder.source = value;
        builder.sourceLine = index + 1;
      } else if (key === "title") {
        builder.title = value;
        builder.titleLine = index + 1;
      } else if (key === "link") {
        if (value === "") {
          diagnostics.push(diagnostic("empty-field", index + 1, "link must not be empty"));
        }
        builder.link = value;
        builder.linkLine = index + 1;
      } else if (key === "promoted_to") {
        if (value === "") {
          diagnostics.push(
            diagnostic("empty-field", index + 1, "promoted_to must not be empty"),
          );
        }
        builder.promotedTo = value;
        builder.promotedLine = index + 1;
      }
    } else if (line.trimStart().startsWith("-")) {
      diagnostics.push(
        diagnostic("invalid-metadata", index + 1, `invalid metadata line: ${line.trim()}`),
      );
    } else {
      diagnostics.push(
        diagnostic(
          "body-before-separator",
          index + 1,
          "body content must follow a blank separator line after metadata",
        ),
      );
    }
    index += 1;
  }
  if (builder.separatorSeen) {
    let fence: string | undefined;
    let fenceLine = 0;
    while (index < lines.length) {
      const line = at(lines, index);
      if (fence === undefined && headingMatch(line) !== undefined) break;
      const marker = fenceMarker(line);
      if (fence === undefined && marker !== undefined) {
        fence = marker;
        fenceLine = index + 1;
      } else if (fence !== undefined && isClosingFence(line, fence)) {
        fence = undefined;
      }
      builder.bodyLines.push(line);
      index += 1;
    }
    if (fence !== undefined) {
      diagnostics.push(
        diagnostic("unclosed-fence", fenceLine, "code fence is not closed before the entry ends"),
      );
    }
  }
  if (builder.date === "") {
    diagnostics.push(diagnostic("missing-field", builder.line, "missing required field: date"));
  } else if (!isValidIsoDate(builder.date)) {
    diagnostics.push(diagnostic("invalid-date", builder.dateLine, `invalid ISO date "${builder.date}"`));
  }
  if (builder.source === "") {
    diagnostics.push(diagnostic("missing-field", builder.line, "missing required field: source"));
  }
  if (builder.title === "") {
    diagnostics.push(diagnostic("missing-field", builder.line, "missing required field: title"));
  }
  if (
    builder.date === "" ||
    builder.source === "" ||
    builder.title === ""
  ) {
    return {
      diagnostics,
      entry: undefined,
      fieldLines: {
        date: builder.dateLine,
        link: builder.linkLine,
        promotedTo: builder.promotedLine,
        source: builder.sourceLine,
        title: builder.titleLine,
      },
      next: index,
    };
  }
  return {
    diagnostics,
    entry: {
      body: trimBlankLines(builder.bodyLines),
      date: builder.date,
      id,
      line: builder.line,
      link: builder.link === "" ? undefined : builder.link,
      promotedTo: builder.promotedTo === "" ? undefined : builder.promotedTo,
      section,
      source: builder.source,
      title: builder.title,
    },
    fieldLines: {
      date: builder.dateLine,
      link: builder.linkLine,
      promotedTo: builder.promotedLine,
      source: builder.sourceLine,
      title: builder.titleLine,
    },
    next: index,
  };
}

function renderBrief(entries: readonly Entry[]): string {
  return entries
    .map((entry) =>
      [
        escapeBriefField(entry.id),
        escapeBriefField(entry.date),
        escapeBriefField(entry.section),
        escapeBriefField(entry.title),
        escapeBriefField(entry.source),
      ].join("\t"),
    )
    .join("\n");
}

function renderEntriesJson(entries: readonly Entry[]): string {
  return JSON.stringify({ entries: entries.map(compactEntry) }, null, 2);
}

function renderEntryJson(entry: Entry): string {
  return JSON.stringify(
    {
      entry: {
        body: entry.body,
        date: entry.date,
        id: entry.id,
        link: entry.link ?? null,
        promoted_to: entry.promotedTo ?? null,
        source: entry.source,
        status: entry.section,
        title: entry.title,
      },
    },
    null,
    2,
  );
}

function renderFullEntry(entry: Entry): string {
  const lines = [
    `IDEA: ${entry.id}`,
    `Status: ${entry.section}`,
    `Date: ${entry.date}`,
    `Source: ${entry.source}`,
    `Title: ${entry.title}`,
  ];
  if (entry.link !== undefined) lines.push(`Link: ${entry.link}`);
  if (entry.promotedTo !== undefined) lines.push(`Promoted to: ${entry.promotedTo}`);
  lines.push("", "Body:", entry.body === "" ? "(empty)" : entry.body);
  return lines.join("\n");
}

function validateReferences(
  root: string,
  entries: readonly Entry[],
  fieldLines: Map<number, FieldLines>,
): Effect.Effect<ReferenceValidation, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const diagnostics: Diagnostic[] = [];
    for (const entry of entries) {
      const lines = fieldLines.get(entry.line);
      if (entry.link !== undefined) {
        const line = lines?.link ?? entry.line;
        if (/^https?:\/\//.test(entry.link)) {
          if (/^https?:\/\/\S+$/.test(entry.link) === false) {
            diagnostics.push(diagnostic("invalid-link", line, `invalid URL link "${entry.link}"`));
          }
        } else if (entry.link.trim() === "" || !isPathInside(root, entry.link, path)) {
          diagnostics.push(diagnostic("invalid-link", line, `invalid link reference "${entry.link}"`));
        } else {
          const exists = yield* fs.exists(path.resolve(root, entry.link));
          if (!exists) {
            diagnostics.push(diagnostic("invalid-link", line, `link path does not exist: ${entry.link}`));
          }
        }
      }
      if (entry.promotedTo !== undefined) {
        const line = lines?.promotedTo ?? entry.line;
        if (/^https?:\/\//.test(entry.promotedTo)) {
          diagnostics.push(
            diagnostic("invalid-promoted-to", line, `promoted_to does not accept URLs: ${entry.promotedTo}`),
          );
        } else if (isValidTrackerRef(entry.promotedTo)) {
          // Tracker references are syntax-checked only, never fetched.
        } else if (
          entry.promotedTo.trim() === "" ||
          !isPathInside(root, entry.promotedTo, path)
        ) {
          diagnostics.push(
            diagnostic("invalid-promoted-to", line, `invalid promoted_to reference "${entry.promotedTo}"`),
          );
        } else {
          const exists = yield* fs.exists(path.resolve(root, entry.promotedTo));
          if (!exists) {
            diagnostics.push(
              diagnostic(
                "invalid-promoted-to",
                line,
                `promoted_to path does not exist: ${entry.promotedTo}`,
              ),
            );
          }
        }
      }
    }
    return { diagnostics };
  });
}

const usage =
  "Usage: node scripts/ideas.mjs <init|add|list|show|search|move|check> [options]\n" +
  "  init [--force] [--root <repo-root>]\n" +
  "  add --title <text> --source <text> [--body <text>] [--link <ref>] [--promoted-to <ref>] [--root <repo-root>]\n" +
  "  list [--status inbox|next|parked|done|all] [--format brief|json] [--root <repo-root>]\n" +
  "  show <id> [--format full|json] [--root <repo-root>]\n" +
  "  search <query> [--format brief|json] [--root <repo-root>]\n" +
  "  move <id> <next|parked|done> [--root <repo-root>]\n" +
  "  check [--format text|json] [--root <repo-root>]";

export function mainProgram(
  argv: readonly string[],
  nodeVersion: string,
): Effect.Effect<number, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  return Effect.gen(function* () {
    if (!isSupportedNodeVersion(nodeVersion)) {
      yield* Console.error(`Unsupported Node.js version ${nodeVersion}; Node.js 22 or newer is required.`);
      return 1;
    }
    const result = yield* runIdeas(argv);
    if (result.stdout !== "") yield* Console.log(result.stdout);
    if (result.stderr !== "") yield* Console.error(result.stderr);
    return result.exitCode;
  });
}

export function runIdeas(
  argv: readonly string[],
): Effect.Effect<IdeasResult, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const parsed = parseCommand(argv);
    if (parsed.error !== undefined || parsed.command === undefined) {
      return {
        exitCode: 1,
        stderr: parsed.error ?? "Missing command.\n" + usage,
        stdout: "",
      };
    }
    const command = parsed.command;
    if (command.help) {
      return { exitCode: 0, stderr: "", stdout: usage };
    }
    if (command.command === undefined) {
      return { exitCode: 1, stderr: usage, stdout: "" };
    }
    if (
      command.command !== "init" &&
      command.command !== "add" &&
      command.command !== "list" &&
      command.command !== "show" &&
      command.command !== "search" &&
      command.command !== "move" &&
      command.command !== "check"
    ) {
      return { exitCode: 1, stderr: `Unknown command "${command.command}"\n${usage}`, stdout: "" };
    }
    const root = path.resolve(command.root ?? process.cwd());
    const rootExists = yield* fs.exists(root);
    if (!rootExists) {
      return { exitCode: 1, stderr: `Root path does not exist: ${root}`, stdout: "" };
    }
    const rootInfo = yield* fs.stat(root);
    if (rootInfo.type !== "Directory") {
      return { exitCode: 1, stderr: `Root path is not a directory: ${root}`, stdout: "" };
    }
    const filePath = path.join(root, fileLabel);

    if (command.command === "init") {
      if (
        command.positionals.length > 0 ||
        command.status !== undefined ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined ||
        command.format !== undefined
      ) {
        return { exitCode: 1, stderr: `init does not accept add or check options`, stdout: "" };
      }
      const exists = yield* fs.exists(filePath);
      if (exists && !command.force) {
        return {
          exitCode: 1,
          stderr: "IDEAS.md already exists; use --force to replace it.",
          stdout: "",
        };
      }
      yield* writeAtomic(filePath, template);
      return {
        exitCode: 0,
        stderr: "",
        stdout: exists ? "Replaced IDEAS.md" : "Initialized IDEAS.md",
      };
    }

    if (command.command === "add") {
      if (
        command.positionals.length > 0 ||
        command.status !== undefined ||
        command.force ||
        command.format !== undefined
      ) {
        return { exitCode: 1, stderr: "add accepts --title, --source, --body, --link, --promoted-to", stdout: "" };
      }
      if (command.title === undefined) return { exitCode: 1, stderr: "--title is required", stdout: "" };
      if (command.source === undefined) return { exitCode: 1, stderr: "--source is required", stdout: "" };
      const titleCheck = validateSingleLine(command.title, "title");
      if (titleCheck.error !== undefined) return { exitCode: 1, stderr: titleCheck.error, stdout: "" };
      const sourceCheck = validateSingleLine(command.source, "source");
      if (sourceCheck.error !== undefined) return { exitCode: 1, stderr: sourceCheck.error, stdout: "" };
      const body = command.body === undefined ? "" : normalizeBody(command.body);
      if (command.body !== undefined) {
        const bodyCheck = validateBody(command.body);
        if (bodyCheck.error !== undefined) return { exitCode: 1, stderr: bodyCheck.error, stdout: "" };
      }
      const exists = yield* fs.exists(filePath);
      if (!exists) {
        return {
          exitCode: 1,
          stderr: "IDEAS.md does not exist; run ideas init first.",
          stdout: "",
        };
      }
      const raw = yield* fs.readFileString(filePath);
      const parsedDoc = parseIdeas(raw);
      const refs = yield* validateReferences(root, parsedDoc.entries, parsedDoc.fieldLines);
      const allDiagnostics = [...parsedDoc.diagnostics, ...refs.diagnostics];
      if (allDiagnostics.length > 0) {
        return {
          exitCode: 1,
          stderr: formatDiagnostics(allDiagnostics, "text"),
          stdout: "",
        };
      }
      const normalized = normalizeTitle(command.title);
      const duplicate = parsedDoc.entries.find(
        (entry) => entry.section !== "done" && normalizeTitle(entry.title) === normalized,
      );
      if (duplicate !== undefined) {
        return {
          exitCode: 1,
          stderr: `Duplicate title matches ${duplicate.id}; no entry written.`,
          stdout: "",
        };
      }
      const numericIds = parsedDoc.entries
        .map((entry) => Number.parseInt(entry.id.slice("IDEA-".length), 10))
        .filter((value) => Number.isFinite(value));
      const nextNumber = numericIds.length === 0 ? 1 : Math.max(...numericIds) + 1;
      const id = `IDEA-${String(nextNumber).padStart(3, "0")}`;
      const today = new Date().toISOString().slice(0, 10);
      const newEntry: Entry = {
        body,
        date: today,
        id,
        line: 0,
        link: command.link === undefined ? undefined : command.link.trim(),
        promotedTo: command.promotedTo === undefined ? undefined : command.promotedTo.trim(),
        section: "inbox",
        source: command.source.trim(),
        title: command.title.trim(),
      };
      const candidateEntries = [...parsedDoc.entries, newEntry];
      const candidateRefs = yield* validateReferences(
        root,
        [newEntry],
        new Map([[0, { date: 0, link: 0, promotedTo: 0, source: 0, title: 0 }]]),
      );
      if (candidateRefs.diagnostics.length > 0) {
        return { exitCode: 1, stderr: formatDiagnostics(candidateRefs.diagnostics, "text"), stdout: "" };
      }
      const rendered = renderIdeas(candidateEntries);
      yield* writeAtomic(filePath, rendered);
      return { exitCode: 0, stderr: "", stdout: id };
    }

    if (command.command === "list") {
      if (
        command.positionals.length > 0 ||
        command.force ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined
      ) {
        return { exitCode: 1, stderr: "list accepts --status and --format", stdout: "" };
      }
      const status = command.status ?? "all";
      if (!["all", "done", "inbox", "next", "parked"].includes(status)) {
        return { exitCode: 1, stderr: "--status must be inbox, next, parked, done, or all", stdout: "" };
      }
      const format = command.format ?? "brief";
      if (format !== "brief" && format !== "json") {
        return { exitCode: 1, stderr: "--format must be brief or json", stdout: "" };
      }
      const loaded = yield* loadInbox(root, filePath);
      if (loaded.missing) return { exitCode: 1, stderr: "IDEAS.md does not exist; run ideas init first.", stdout: "" };
      if (loaded.diagnostics.length > 0) {
        return { exitCode: 1, stderr: formatDiagnostics(loaded.diagnostics, "text"), stdout: "" };
      }
      const filtered = loaded.entries.filter(
        (entry) => status === "all" || entry.section === status,
      );
      return {
        exitCode: 0,
        stderr: "",
        stdout: format === "json" ? renderEntriesJson(filtered) : renderBrief(filtered),
      };
    }

    if (command.command === "show") {
      if (
        command.positionals.length !== 1 ||
        command.status !== undefined ||
        command.force ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined
      ) {
        return { exitCode: 1, stderr: "show accepts <id> and --format", stdout: "" };
      }
      const format = command.format ?? "full";
      if (format !== "full" && format !== "json") {
        return { exitCode: 1, stderr: "--format must be full or json", stdout: "" };
      }
      const id = command.positionals[0] ?? "";
      const loaded = yield* loadInbox(root, filePath);
      if (loaded.missing) return { exitCode: 1, stderr: "IDEAS.md does not exist; run ideas init first.", stdout: "" };
      if (loaded.diagnostics.length > 0) {
        return { exitCode: 1, stderr: formatDiagnostics(loaded.diagnostics, "text"), stdout: "" };
      }
      const entry = loaded.entries.find((item) => item.id === id);
      if (entry === undefined) {
        return { exitCode: 1, stderr: `Entry not found: ${id}`, stdout: "" };
      }
      return {
        exitCode: 0,
        stderr: "",
        stdout: format === "json" ? renderEntryJson(entry) : renderFullEntry(entry),
      };
    }

    if (command.command === "search") {
      if (
        command.positionals.length !== 1 ||
        command.status !== undefined ||
        command.force ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined
      ) {
        return { exitCode: 1, stderr: "search accepts <query> and --format", stdout: "" };
      }
      const format = command.format ?? "brief";
      if (format !== "brief" && format !== "json") {
        return { exitCode: 1, stderr: "--format must be brief or json", stdout: "" };
      }
      const query = (command.positionals[0] ?? "").trim();
      if (query === "") {
        return { exitCode: 1, stderr: "search query must not be empty", stdout: "" };
      }
      const lowered = query.toLowerCase();
      const loaded = yield* loadInbox(root, filePath);
      if (loaded.missing) return { exitCode: 1, stderr: "IDEAS.md does not exist; run ideas init first.", stdout: "" };
      if (loaded.diagnostics.length > 0) {
        return { exitCode: 1, stderr: formatDiagnostics(loaded.diagnostics, "text"), stdout: "" };
      }
      const matches = loaded.entries.filter(
        (entry) =>
          entry.title.toLowerCase().includes(lowered) ||
          entry.source.toLowerCase().includes(lowered) ||
          entry.body.toLowerCase().includes(lowered),
      );
      return {
        exitCode: 0,
        stderr: "",
        stdout: format === "json" ? renderEntriesJson(matches) : renderBrief(matches),
      };
    }

    if (command.command === "move") {
      if (
        command.positionals.length !== 2 ||
        command.status !== undefined ||
        command.force ||
        command.format !== undefined ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined
      ) {
        return { exitCode: 1, stderr: "move accepts <id> <next|parked|done>", stdout: "" };
      }
      const id = command.positionals[0] ?? "";
      const target = command.positionals[1] ?? "";
      if (target !== "next" && target !== "parked" && target !== "done") {
        return { exitCode: 1, stderr: "move target must be next, parked, or done", stdout: "" };
      }
      const loaded = yield* loadInbox(root, filePath);
      if (loaded.missing) return { exitCode: 1, stderr: "IDEAS.md does not exist; run ideas init first.", stdout: "" };
      if (loaded.diagnostics.length > 0) {
        return { exitCode: 1, stderr: formatDiagnostics(loaded.diagnostics, "text"), stdout: "" };
      }
      const entry = loaded.entries.find((item) => item.id === id);
      if (entry === undefined) {
        return { exitCode: 1, stderr: `Entry not found: ${id}`, stdout: "" };
      }
      if (target !== "done") {
        const normalized = normalizeTitle(entry.title);
        const collision = loaded.entries.find(
          (item) =>
            item.line !== entry.line &&
            item.section !== "done" &&
            normalizeTitle(item.title) === normalized,
        );
        if (collision !== undefined) {
          return {
            exitCode: 1,
            stderr: `Move would duplicate non-Done title matching ${collision.id}; no change written.`,
            stdout: "",
          };
        }
      }
      const targetSection: Section =
        target === "next" ? "next" : target === "parked" ? "parked" : "done";
      const updated = loaded.entries.map((item) =>
        item.line === entry.line ? { ...item, section: targetSection } : item,
      );
      yield* writeAtomic(filePath, renderIdeas(updated));
      return { exitCode: 0, stderr: "", stdout: `Moved ${entry.id} to ${targetSection}` };
    }

    if (command.command === "check") {
      if (
        command.positionals.length > 0 ||
        command.status !== undefined ||
        command.force ||
        command.title !== undefined ||
        command.source !== undefined ||
        command.body !== undefined ||
        command.link !== undefined ||
        command.promotedTo !== undefined
      ) {
        return { exitCode: 1, stderr: "check accepts --format text|json", stdout: "" };
      }
      const format = command.format ?? "text";
      if (format !== "text" && format !== "json") {
        return { exitCode: 1, stderr: "--format must be text or json", stdout: "" };
      }
      const exists = yield* fs.exists(filePath);
      if (!exists) {
        const missing = [diagnostic("missing-file", 0, "IDEAS.md does not exist; run ideas init")];
        return {
          exitCode: 1,
          stderr: format === "json" ? "" : formatDiagnostics(missing, "text"),
          stdout: format === "json" ? formatDiagnostics(missing, "json") : "",
        };
      }
      const raw = yield* fs.readFileString(filePath);
      const parsedDoc = parseIdeas(raw);
      const refs = yield* validateReferences(root, parsedDoc.entries, parsedDoc.fieldLines);
      const allDiagnostics = [...parsedDoc.diagnostics, ...refs.diagnostics];
      const formatted = formatDiagnostics(allDiagnostics, format);
      return {
        exitCode: allDiagnostics.length === 0 ? 0 : 1,
        stderr: format === "text" && allDiagnostics.length > 0 ? formatted : "",
        stdout: format === "json" ? formatted : allDiagnostics.length === 0 ? formatted : "",
      };
    }

    return { exitCode: 1, stderr: usage, stdout: "" };
  });
}

function validateSingleLine(value: string, field: string): { error: string | undefined } {
  if (value.includes("\n") || value.includes("\r")) {
    return { error: `${field} must be a single line` };
  }
  if (value.trim() === "") {
    return { error: `${field} must not be empty` };
  }
  return { error: undefined };
}

function writeAtomic(
  filePath: string,
  content: string,
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem> {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const temp = `${filePath}.tmp`;
    yield* fs.writeFileString(temp, content);
    yield* fs.rename(temp, filePath);
  });
}

const isMain =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  runCli(mainProgram(process.argv.slice(2), process.versions.node));
}
