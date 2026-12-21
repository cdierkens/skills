# Manual validation: direct skills CLI installation

Date: 2026-12-21
CLI version tested: `skills@1.12.1` (`npx --yes skills@1.12.1`)
Scope: bare documented install with seeded agent detection, project/global scope, single-skill and all-15 selection, default and `--copy` modes, agent-specific paths, lockfile fields, project/global lifecycle commands, telemetry/audit behavior, and skills.sh listing status

All runs used temporary project directories and a temporary `HOME` under the session temporary directory. The bare detection run used a clean environment (`env -i` with only temp `HOME` and a minimal `PATH` containing Node/npm/npx plus standard system paths) and an empty temp `$HOME/.claude` directory to seed a detectable Claude Code agent without inheriting host agent env vars. No real home directories or repository files were modified by these CLI runs.

## Commands and results

- `npx --yes skills@1.12.1 --version` exited 0 and printed `1.12.1`.
- `npx --yes skills@1.12.1 add cdierkens/skills --list` exited 0, reported `Found 15 skills`, and listed all shipped skills while excluding the 4 deprecated skills and drafts.
- Bare documented default install with seeded detection in a temp project: `npx --yes skills@1.12.1 add cdierkens/skills -y --no-telemetry` exited 0. The CLI reported `Found 15 skills`, `Installing all 15 skills`, and `Installed 15 skills`. It wrote 15 canonical skill directories under `./.agents/skills/` and 15 symlinks under `./.claude/skills/<id> -> ../../.agents/skills/<id>` for the seeded Claude Code target. The project `skills-lock.json` was version 2 with 15 entries before lifecycle removal; entries record `source`, `sourceType: "github"`, `skillPath`, `commit`, and `computedHash` (default link mode had no `installMode` field).
- Single-skill copy fallback in a temp project: `npx --yes skills@1.12.1 add cdierkens/skills --skill limited-comments -a opencode --copy -y --no-telemetry` exited 0, reported `Installed 1 skill` and the result line `✓ limited-comments (copied)`, wrote `.agents/skills/limited-comments/SKILL.md`, and wrote `skills-lock.json` v2 with one entry including `installMode: "copy"` and `computedHash`.
- Bare global install from an empty project with the temporary HOME: `npx --yes skills@1.12.1 add -g cdierkens/skills -y --no-telemetry` exited 0, reported `Installed 15 skills`, wrote 15 directories under `~/.agents/skills/` (temporary HOME), and recorded 15 entries in `~/.agents/.skill-lock.json` version 3 (`sourceUrl`, `sourceType`, `skillPath`, `commit`, `skillFolderHash`, timestamps). `list -g --json` showed 15 tracked entries before global removal.
- Claude Code explicit target checks: `npx --yes skills@1.12.1 add cdierkens/skills --skill limited-comments -a claude-code -y --no-telemetry` and the same command with `--copy` both exited 0 and wrote `.claude/skills/limited-comments/SKILL.md`. Default mode printed `copy → Claude Code`, `Installed 1 skill`, and `✓ limited-comments (copied)`; `ls -ld` and `readlink` confirmed `.claude/skills/limited-comments` is a real directory containing `SKILL.md` (not a symlink), the same entry type as `--copy`. Default mode omitted `installMode` from the lock while `--copy` recorded `"installMode": "copy"`. The bare multi-target run above produced the default symlinks into the canonical `.agents/skills/` copies.
- Project lifecycle in the bare-installed temp project all exited 0: `list --json` returned 15 tracked entries; `check --no-telemetry` reported `Checking 15 skill(s)` and `All project skills are up to date`; `update -y --no-telemetry` reported `All project skills are up to date`; `remove limited-comments -y --no-telemetry` reported `Successfully removed 1 skill(s)`, leaving 14 project skills.
- Global lifecycle with the temporary HOME all exited 0: `list -g --json` returned 15 tracked entries (this subcommand rejects `--no-telemetry`); `check -g --no-telemetry` reported `Checking skills from source: cdierkens/skills` and `All global skills are up to date`; `update -g -y --no-telemetry` reported `All global skills are up to date`; `remove -g limited-comments -y --no-telemetry` reported `Successfully removed 1 skill(s)`, leaving 14 global skills.
- Scope auto-detection checks all exited 0: in a temp project with no project skills and global skills installed, `check --no-telemetry` and `update -y --no-telemetry` without flags selected global scope and reported `All global skills are up to date`; in a temp project with one project skill, the same commands selected project scope and reported `Checking 1 skill(s)` and `All project skills are up to date`. `check -p --no-telemetry` forced project scope and `check -g --no-telemetry` forced global scope.
- `npx --yes skills@1.12.1 list --no-telemetry` exited 1 with `Error: [SKILLS_UNKNOWN_OPTION] Unknown option: --no-telemetry`; list runs used no flag (`list -g --json` with `DO_NOT_TRACK=1`).
- `npx --yes skills@1.12.1 find cdierkens` printed `No skills found for "cdierkens"`; `curl -sS -L -o /dev/null -w '%{http_code}' https://skills.sh/cdierkens/skills` printed `404`.

## Lockfile fields

The single-skill copy project `skills-lock.json` was version 2 with one `skills` entry:

```json
{
  "commit": "aad425c01f4622a69155712808a1d040e37ea033",
  "computedHash": "4ddd3cbc56f4a01be60bd885577f9713f03b73ee5454a18a6617f98a8d56ecad",
  "installMode": "copy",
  "skillPath": "skills/engineering/limited-comments/SKILL.md",
  "source": "cdierkens/skills",
  "sourceType": "github"
}
```

The bare default project lockfile had the same source/commit/skillPath/computedHash fields without `installMode`. The global lockfile at `~/.agents/.skill-lock.json` was version 3 with `sourceUrl`, `sourceType`, `skillPath`, `commit`, `skillFolderHash`, and installed/updated timestamps.

## Telemetry and security-audit scope

- `skills@1.12.1` sends anonymous telemetry and runs skills.sh security-audit checks by default.
- `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1` disable both anonymous telemetry and skills.sh security-audit requests.
- New validation runs used `--no-telemetry` where supported (`add`, `check`, `update`, `remove`) so telemetry was disabled while security-audit behavior stayed enabled. `list` rejects `--no-telemetry`, so its list-only runs used `DO_NOT_TRACK=1`; no audit action occurs in listing. No `--bypass-audit` was used.
- No flagged skill was available to exercise audit warning or critical-risk prompt paths. No critical-finding block or `-y` confirmation bypass was directly observed; that behavior is documented from the CLI's published docs/source and was not simulated.

## Scope limitations

- Only `skills@1.12.1` was tested. Later CLI versions may change flags, paths, target selection, scope auto-detection, or output.
- Temporary HOME and temporary projects were used for all runs. No real user harness directory was inspected or changed.
- Only OpenCode model-invoked discovery has been smoke-tested in this repository (R16 remains open for other harnesses). The seeded agent detection run verifies CLI target selection for Claude Code plus universal agents on disk, not Claude Code harness discovery.
- Interactive prompts (including interactive `update` scope selection) were not exercised; `-y` was used for noninteractive runs. The `-y` security-risk confirmation caveat is documented from CLI docs/source and not tested against a flagged skill.
- Single-target default copy behavior was observed for `-a claude-code`; multi-target default canonical copies plus symlinks were observed for the seeded bare run. Other explicit single-target agents were not individually rechecked in the latest run, though the same CLI default-mode logic applies.
- `check` and `update` ran with no upstream updates installed; remote update conflicts, `--prune`, and `--discover` were not tested.
- The repository does not appear in skills.sh search as of 2026-12-21; direct GitHub installation works without directory listing.
