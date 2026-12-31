import { Console, Effect } from "effect";
import { homedir } from "node:os";

import { buildSkillScripts } from "./core/build";
import { parseCatalogArgs, runCatalog } from "./core/catalog";
import { CliError } from "./core/errors";
import { defaultTargetNames, targetNames } from "./core/link";
import { runLinkCommand } from "./core/link-command";
import { listSkills, renderListJson, renderListMarkdown } from "./core/list";
import { runCli } from "./core/run-cli";
import { runSdlcCommand } from "./core/sdlc-command";
import { nodeCommandRunner } from "./core/tracker/command-runner";
import { validateRepo } from "./core/validate";
import { runWorktreeCommand } from "./core/worktree-command";

const help = `Usage: skills <command> [options]

Commands:
  validate                 Check skills, frontmatter, links, eval scenarios, and script mappings
  build                    Bundle skill script sources into committed .mjs bundles
  list [--json|--markdown] List shipped skills
  catalog --write|--check    Update or check generated README and docs catalog data
  link [--check] [options]   Symlink shipped skills or check installed links
  worktree --check [--target <name>]...
                             Read-only audit of checkout branch, worktree root, and links
  worktree --create <branch>    Create and prepare a ticket worktree
  worktree --apply              Repair safe worktree drift
  worktree --remove <branch> --merged-head <sha>
                              Remove a verified merged ticket worktree
  sdlc status --ticket <n> [--json] | status --all [--json]
  sdlc check --ticket <n> [--head <sha>] [--json] | check --pr <n> [--json]
  sdlc record --ticket <n> [options]
                              Read or record the ticket-hosted SDLC stage record

Link options:
  --check                  Report installed link freshness without changing anything (local only)
  --target <name>          Add a target (repeatable or comma-separated):
                           ${targetNames.join(", ")}
  --all-targets            Link every known target
  --project                Link into project-local directories in the current directory
  --force                  Replace a symlink that points outside this repo

Default targets: ${defaultTargetNames.join(", ")}
`;

const program = Effect.gen(function* () {
  const [command, ...args] = process.argv.slice(2);
  if (
    command === undefined ||
    command === "--help" ||
    command === "-h" ||
    command === "help"
  ) {
    yield* Console.log(help);
    return 0;
  }

  if (command === "validate") {
    if (args.length > 0) {
      return yield* Effect.fail(
        new CliError({ message: "validate takes no arguments" }),
      );
    }
    const result = yield* validateRepo(process.cwd());
    for (const issue of result.issues) {
      yield* Console.error(`${issue.path}: ${issue.message}`);
    }
    yield* Console.log(
      `Validated ${result.skills} skill(s), ${result.drafts} draft(s), ${result.deprecated} deprecated.`,
    );
    if (!result.ok) {
      yield* Console.error(`${result.issues.length} issue(s) found.`);
      return 1;
    }
    return 0;
  }

  if (command === "build") {
    if (args.length > 0) {
      return yield* Effect.fail(
        new CliError({ message: "build takes no arguments" }),
      );
    }
    const result = yield* buildSkillScripts(process.cwd());
    for (const issue of result.issues) {
      yield* Console.error(`${issue.path}: ${issue.message}`);
    }
    yield* Console.log(
      `Built ${result.built.length} skill script bundle(s).`,
    );
    return result.issues.length > 0 ? 1 : 0;
  }

  if (command === "list") {
    const skills = yield* listSkills(process.cwd());
    if (args.includes("--json")) {
      yield* Console.log(renderListJson(skills));
    } else if (args.includes("--markdown")) {
      yield* Console.log(renderListMarkdown(skills));
    } else {
      for (const skill of skills) {
        yield* Console.log(
          `${skill.bucket}/${skill.id}\t${skill.invocation}\t${skill.description}`,
        );
      }
    }
    return 0;
  }

  if (command === "catalog") {
    const mode = yield* parseCatalogArgs(args);
    const result = yield* runCatalog(process.cwd(), mode);
    if (mode === "write") {
      yield* Console.log(
        `Updated README.md and site/src/generated/skills.json with ${result.skillsCount} skill(s).`,
      );
      return 0;
    }
    for (const message of result.drift) {
      yield* Console.error(message);
    }
    if (result.drift.length > 0) return 1;
    yield* Console.log(`Catalog is up to date (${result.skillsCount} skill(s)).`);
    return 0;
  }

  if (command === "link") {
    const result = yield* runLinkCommand({
      args,
      homeDir: homedir(),
      projectRoot: process.cwd(),
      repoRoot: process.cwd(),
    });
    for (const event of result.events) {
      if (event.stream === "stdout") {
        yield* Console.log(event.line);
      } else {
        yield* Console.error(event.line);
      }
    }
    return result.exitCode;
  }

  if (command === "worktree") {
    const result = yield* runWorktreeCommand({
      args,
      cwd: process.cwd(),
      homeDir: homedir(),
      run: nodeCommandRunner,
    });
    for (const event of result.events) {
      if (event.stream === "stdout") {
        yield* Console.log(event.line);
      } else {
        yield* Console.error(event.line);
      }
    }
    return result.exitCode;
  }

  if (command === "sdlc") {
    const result = yield* runSdlcCommand({
      args,
      cwd: process.cwd(),
      entry: "cli",
      run: nodeCommandRunner,
    });
    for (const event of result.events) {
      if (event.stream === "stdout") {
        yield* Console.log(event.line);
      } else {
        yield* Console.error(event.line);
      }
    }
    return result.exitCode;
  }

  return yield* Effect.fail(
    new CliError({
      message: `Unknown command "${command}". Run with --help for usage.`,
    }),
  );
});

runCli(program);
