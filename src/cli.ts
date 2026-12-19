import { homedir } from "node:os";
import { Effect } from "effect";
import { buildSkillScripts } from "./core/build";
import {
  defaultTargetNames,
  linkSkills,
  targetNames,
  type TargetName,
} from "./core/link";
import { listSkills, renderListJson, renderListMarkdown } from "./core/list";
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

function parseTarget(value: string): TargetName {
  if ((targetNames as ReadonlyArray<string>).includes(value)) {
    return value as TargetName;
  }
  throw new Error(`Unknown target "${value}". Known targets: ${targetNames.join(", ")}`);
}

function parseLinkArgs(args: ReadonlyArray<string>): {
  targets: Array<TargetName>;
  project: boolean;
  force: boolean;
} {
  let targets: Array<TargetName> = [];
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
      if (value === undefined) throw new Error("--target requires a value");
      index += 1;
      for (const part of value.split(",")) targets.push(parseTarget(part.trim()));
    } else if (arg.startsWith("--target=")) {
      for (const part of arg.slice("--target=".length).split(",")) {
        targets.push(parseTarget(part.trim()));
      }
    } else {
      throw new Error(`Unknown option "${arg}"`);
    }
  }
  if (allTargets) targets = [...targetNames];
  if (targets.length === 0) targets = [...defaultTargetNames];
  return { targets, project, force };
}

const program = Effect.gen(function* () {
  const [command, ...args] = process.argv.slice(2);
  if (command === undefined || command === "--help" || command === "-h" || command === "help") {
    process.stdout.write(help);
    return;
  }

  if (command === "validate") {
    if (args.length > 0) throw new Error("validate takes no arguments");
    const result = yield* validateRepo(process.cwd());
    for (const issue of result.issues) {
      console.error(`${issue.path}: ${issue.message}`);
    }
    console.log(
      `Validated ${result.skills} skill(s), ${result.drafts} draft(s), ${result.deprecated} deprecated.`,
    );
    if (!result.ok) {
      console.error(`${result.issues.length} issue(s) found.`);
      process.exitCode = 1;
    }
    return;
  }

  if (command === "build") {
    if (args.length > 0) throw new Error("build takes no arguments");
    const result = yield* buildSkillScripts(process.cwd());
    for (const issue of result.issues) {
      console.error(`${issue.path}: ${issue.message}`);
    }
    console.log(`Built ${result.built.length} skill script bundle(s).`);
    if (result.issues.length > 0) process.exitCode = 1;
    return;
  }

  if (command === "list") {
    const skills = listSkills(process.cwd());
    if (args.includes("--json")) {
      console.log(renderListJson(skills));
    } else if (args.includes("--markdown")) {
      console.log(renderListMarkdown(skills));
    } else {
      for (const skill of skills) {
        console.log(`${skill.bucket}/${skill.id}\t${skill.invocation}\t${skill.description}`);
      }
    }
    return;
  }

  if (command === "link") {
    const parsed = parseLinkArgs(args);
    const report = yield* linkSkills({
      repoRoot: process.cwd(),
      homeDir: homedir(),
      projectRoot: process.cwd(),
      project: parsed.project,
      targets: parsed.targets,
      force: parsed.force,
    });
    let collisionCount = 0;
    for (const target of report.targets) {
      console.log(
        `${target.target} ${target.dir}: ${target.linked.length} linked, ${target.updated.length} updated, ${target.unchanged.length} unchanged, ${target.removed.length} removed`,
      );
      for (const collision of target.collisions) {
        collisionCount += 1;
        console.error(`collision ${collision.id} at ${collision.path}: ${collision.reason}`);
      }
    }
    for (const error of report.errors) console.error(error);
    console.log(
      `Installed ${report.installedIds.length} skill(s) into ${report.targets.length} target(s).`,
    );
    if (collisionCount > 0 || report.errors.length > 0) process.exitCode = 1;
    return;
  }

  throw new Error(`Unknown command "${command}". Run with --help for usage.`);
});

Effect.runPromise(program).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
