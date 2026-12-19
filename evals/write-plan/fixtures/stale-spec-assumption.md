# Fixture: stale spec assumption

- `docs/specs/2026-12-19-import-queue.md` exists with `status: active` and requires reusing `QueueClient` in `src/queue.ts`.
- The repo has no `src/queue.ts`, no `QueueClient`, and no queue dependency; `src/tasks.ts` runs tasks in process.
- `docs/briefs/2026-12-19-import-queue.md` exists with `status: active` and records the in-process task runner.
- Repo has `AGENTS.md`, source, tests, and scripts.
- No existing plan covers this spec and no write-plan report exists yet.
