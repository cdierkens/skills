import { Console, Effect } from "effect";
import { homedir } from "node:os";

import { buildSkillScripts } from "./core/build";
import { CliError } from "./core/errors";
import {
  defaultTargetNames,
  linkSkills,
  type TargetName,
  targetNames,
} from "./core/link";
import { listSkills, renderListJson, renderListMarkdown } from "./core/list";
import { runCli } from "./core/run-cli";
import { validateRepo } from "./core/validate";

const help = `Usage: skills <command> [options]

Commands:
  validate                 Check skills, frontmatter, links, eval scenarios, and script mappings
  build                    Bundle skill script sources into committed .mjs bundles
  list [--json|--markdown] List shipped skills
  link [options]           Symlink shipped skills into harness skill directories

Link options:
  --target <name>          Add a target (repeatable or comma-separated):
                           ${targetNames.join(", ")}
  --all-targets            Link every known target
  --project                Link into project-local directories in the current directory
  --force                  Replace a symlink that points outside this repo

Default targets: ${defaultTargetNames.join(", ")}
`;

function parseLinkArgs(args: readonly string[]): Effect.Effect<
  {
    force: boolean;
    project: boolean;
    targets: TargetName[];
  },
  CliError
> {
  return Effect.gen(function* () {
    let targets: TargetName[] = [];
    let project = false;
    let force = false;
    let allTargets = false;
    for (let index = 0; index < args.length; index += 1) {
      const arg = args[index] ?? "";
      if (arg === "--project") {
        project = true;
      } else if (arg === "--force") {
        force = true;
      } else if (arg === "--all-targets") {
        allTargets = true;
      } else if (arg === "--target") {
        const value = args[index + 1];
        if (value === undefined) {
          return yield* Effect.fail(
            new CliError({ message: "--target requires a value" }),
          );
        }
        index += 1;
        for (const part of value.split(",")) {
          targets.push(yield* parseTarget(part.trim()));
        }
      } else if (arg.startsWith("--target=")) {
        for (const part of arg.slice("--target=".length).split(",")) {
          targets.push(yield* parseTarget(part.trim()));
        }
      } else {
        return yield* Effect.fail(
          new CliError({ message: `Unknown option "${arg}"` }),
        );
      }
    }
    if (allTargets) targets = [...targetNames];
    if (targets.length === 0) targets = [...defaultTargetNames];
    return { force, project, targets };
  });
}

function parseTarget(value: string): Effect.Effect<TargetName, CliError> {
  const match = targetNames.find((name) => name === value);
  if (match !== undefined) return Effect.succeed(match);
  return Effect.fail(
    new CliError({
      message: `Unknown target "${value}". Known targets: ${targetNames.join(", ")}`,
    }),
  );
}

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

  if (command === "link") {
    const parsed = yield* parseLinkArgs(args);
    const report = yield* linkSkills({
      homeDir: homedir(),
      project: parsed.project,
      projectRoot: process.cwd(),
      repoRoot: process.cwd(),
      targets: parsed.targets,
      ...(parsed.force ? { force: true } : {}),
    });
    let collisionCount = 0;
    for (const target of report.targets) {
      yield* Console.log(
        `${target.target} ${target.dir}: ${target.linked.length} linked, ${target.updated.length} updated, ${target.unchanged.length} unchanged, ${target.removed.length} removed`,
      );
      for (const collision of target.collisions) {
        collisionCount += 1;
        yield* Console.error(
          `collision ${collision.id} at ${collision.path}: ${collision.reason}`,
        );
      }
    }
    for (const error of report.errors) {
      yield* Console.error(error);
    }
    yield* Console.log(
      `Installed ${report.installedIds.length} skill(s) into ${report.targets.length} target(s).`,
    );
    return collisionCount > 0 || report.errors.length > 0 ? 1 : 0;
  }

  return yield* Effect.fail(
    new CliError({
      message: `Unknown command "${command}". Run with --help for usage.`,
    }),
  );
});

runCli(program);
