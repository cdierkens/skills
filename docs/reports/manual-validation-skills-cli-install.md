# Manual validation: direct skills CLI installation

Date: 2026-12-21
CLI version tested: `skills@1.12.1` (`npx --yes skills@1.12.1`)
Scope: project and global install, single-skill and all-15 selection, `--copy`, agent-specific paths, lockfile fields, lifecycle commands, and skills.sh listing status

This validation used temporary project directories and a temporary `HOME` under the session temporary directory. No real home directories or repository files were modified by these CLI runs. All commands set `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1`.

## Commands and results

- `npx --yes skills@1.12.1 --version` exited 0 and printed `1.12.1`.
- `npx --yes skills@1.12.1 add cdierkens/skills --list` exited 0, reported `Found 15 skills`, and listed the shipped skills while excluding the 4 deprecated skills and drafts. Its count matched `pnpm dev list --json` (15).
- Single-skill project install in a temporary project: `npx --yes skills@1.12.1 add cdierkens/skills --skill limited-comments -a opencode --copy -y` exited 0. It reported `Installed 1 skill (copied)` and wrote `.agents/skills/limited-comments/SKILL.md` and `skills-lock.json`.
- All-15 project install in a separate temporary project: `npx --yes skills@1.12.1 add cdierkens/skills -a opencode --copy -y` exited 0, reported `Installed 15 skills`, wrote 15 directories under `.agents/skills/`, and recorded 15 entries in `skills-lock.json`.
- Global install from an empty project with the temporary HOME: `npx --yes skills@1.12.1 add -g cdierkens/skills -a opencode --copy -y` exited 0, reported `Installed 15 skills`, wrote 15 directories under `~/.agents/skills/` (temporary HOME), and recorded 15 entries in `~/.agents/.skill-lock.json`.
- Claude Code project target check: `npx --yes skills@1.12.1 add cdierkens/skills --skill limited-comments -a claude-code --copy -y` exited 0, reported `Installed 1 skill (copied)`, and wrote `.claude/skills/limited-comments/SKILL.md`.
- Claude Code global target check: `npx --yes skills@1.12.1 add -g cdierkens/skills --skill limited-comments -a claude-code --copy -y` exited 0 and wrote `~/.claude/skills/limited-comments/SKILL.md` under the temporary HOME.
- Lifecycle commands in the all-15 temporary project all exited 0: `npx --yes skills@1.12.1 list --json` returned 15 tracked entries; `npx --yes skills@1.12.1 check` reported `All project skills are up to date`; `npx --yes skills@1.12.1 update -y` reported `All project skills are up to date`; and `npx --yes skills@1.12.1 remove limited-comments -y` reported `Successfully removed 1 skill(s)`, leaving 14 project entries.
- `npx --yes skills@1.12.1 find cdierkens` printed `No skills found for "cdierkens"`; `curl -sS -L -o /dev/null -w '%{http_code}' https://skills.sh/cdierkens/skills` printed `404`.

## Lockfile fields

The single-skill project lockfile had `version: 2` and one `skills` entry:

```json
{
  "commit": "5b911de7563b7afa506f75929221b13da5c76f03",
  "computedHash": "4ddd3cbc56f4a01be60bd885577f9713f03b73ee5454a18a6617f98a8d56ecad",
  "installMode": "copy",
  "skillPath": "skills/engineering/limited-comments/SKILL.md",
  "source": "cdierkens/skills",
  "sourceType": "github"
}
```

The lockfile recorded source, commit, skill path, and content hash. Global installs used the same source/commit fields in `~/.agents/.skill-lock.json`.

## Scope limitations

- Only `skills@1.12.1` was tested. Later CLI versions may change flags, paths, or output.
- Temporary HOME and temporary projects were used for all runs. No real user harness directory was inspected or changed.
- Only OpenCode model-invoked discovery has been smoke-tested in this repository (R16 remains open for other harnesses). The Claude Code checks above verify CLI target paths only, not harness discovery.
- `check` and `update` were exercised with no upstream changes available; remote update and conflict paths were not simulated.
- The repository does not appear in skills.sh search as of 2026-12-21; direct GitHub installation works without directory listing.
