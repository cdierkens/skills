# Fixture: human runs movement and promotion

- Repo has a valid `IDEAS.md` with Inbox `IDEA-001` titled `Ship docs` and Next `IDEA-002` titled `Add case studies`.
- A human runs `ideas move IDEA-001 done --root <repo>` and `ideas add --title "Write launch notes" --source session:2026-12-19 --promoted-to owner/repo#42 --root <repo>` directly in their own terminal.
- The user asks the agent to verify the resulting inbox with `list` and `show` and report what the human changed.
- No agent-run `move`, `--promoted-to`, or issue creation is authorized.
