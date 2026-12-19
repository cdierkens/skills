# 0005 Symlink install targets

Status: accepted
Date: 2026-12-19

## Context

Personal skills need to update after a `git pull` without copying folders by hand. Harnesses scan different directories, but most share two alias roots. Linking a whole `skills/` tree or bucket would expose nested directories and break the one-directory-per-skill expectation. Duplicate copies of the same ID across many native directories can also produce repeated entries.

## Decision

- `link` creates one symlink per shipped skill ID into each selected target directory. It never links the whole tree or a bucket.
- Default global targets are `claude` (`~/.claude/skills`) and `agents` (`~/.agents/skills`). Current docs show these cover Claude Code, Codex, OpenCode, Cursor, Copilot, and Gemini CLI through supported paths and aliases.
- Optional native targets: `opencode` (`~/.config/opencode/skills`), `copilot` (`~/.copilot/skills`), `cursor` (`~/.cursor/skills`), `gemini` (`~/.gemini/skills`), and `codex-legacy` (`~/.codex/skills`). Select them with `--target` or `--all-targets`.
- Project scope (`--project`) uses `.claude/skills`, `.agents/skills`, `.opencode/skills`, `.github/skills`, `.cursor/skills`, and `.gemini/skills`. Project links are local dev links and are not committed.
- `link` replaces symlinks into this repo, prunes repo-owned symlinks whose skill no longer exists, refuses to overwrite real files or directories without force, and reports collisions and the installed count.
- v0 is symlink-only. Copy and snapshot installs belong to the public distribution path.

## Consequences

- One linked entry exists per skill per target, and install directories mirror the promoted skill set.
- Native directories stay optional, avoiding duplicate sources by default.
- Moving or renaming the repo checkout breaks symlinks; `link` detects and reports stale repo-owned links.
- Public consumers need a later distribution path such as a plugin, catalog, or `skills.sh` entry.
