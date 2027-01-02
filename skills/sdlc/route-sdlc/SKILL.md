---
name: route-sdlc
description: Read-only SDLC status routing. Use when the user asks where a ticket stands, which stage skill to run next, whether a stage is blocked or overdue, or how to route a ticket through the SDLC. Never edits files, state, labels, or tracker data.
disable-model-invocation: true
---

# Route a ticket through the SDLC

Read the ticket-hosted stage record and tell the user the current stage, missing gates, blocked state, due follow-ups, warnings, and the next stage skill. This is a read-only, user-invoked router. Keep chat output only: no files, no state block edits, no labels, no tracker edits, and no report contract.

## Runtime check

Before invoking the bundled script, confirm Node.js 22 or newer is available. If `node` is missing or older, report the missing runtime and ask the user to install Node.js 22; do not claim script output.

Run the bundled script from this skill directory against the repository root:

```bash
node scripts/sdlc.mjs status --ticket <n> --root <repo-root> --json
```

The script accepts the same status subcommand as `pnpm dev sdlc status --ticket <n> --json`. Read only the status JSON fields returned by `SdlcStatusJsonSchema`.

## Next-skill table

Use the status JSON `stage`, `gates`, `blocked`, `followUp`, and `nextSkill`/`nextReason` fields. The routes are fixed:

| Status | Next route |
| --- | --- |
| No stage record, open ticket carries a configured stage label | `nextSkill: null`, reason `legacy-missing-record`; report the legacy warning and stop for the human to create or adopt a record |
| No stage record, no configured stage label | `nextSkill: null`, reason `backlog` |
| Record blocked | `nextSkill: null`, reason `blocked`; report the blocked reason and stop for the human |
| First incomplete or invalid gate through the current stage | The gate's owning stage skill (`gateOwnerSkill`): `plan` to `write-plan`, `spec` to `write-spec`, `implement` to `implement-ticket`, `review` to `review-change`, `validate` to `verify-change`, `release-readiness` or `release-completion` to `release-change`, `follow-up` to `production-follow-up` |
| Plan gate complete | `write-spec` (`gate-complete:plan`) |
| Spec gate complete | `implement-ticket` (`gate-complete:spec`) |
| Implement gate complete | `review-change` (`gate-complete:implement`) |
| Review gate complete | `verify-change` (`gate-complete:review`) |
| Validate gate complete | `release-change` (`gate-complete:validate`) |
| Stage `release` | `release-change` (`release-action`) until release completion moves the record to `follow-up` |
| Stage `follow-up` incomplete | `production-follow-up` (`gate:follow-up`) |
| Completed follow-up | `nextSkill: null`, reason `completed` |

The `nextSkill` and `nextReason` fields already apply this table. Confirm the route against the gate lines, waiver lines, and blocked state before reporting it.

## Fresh-session handoff

When reporting a route, include a compact next-session block: ticket, next skill, stage, artifact and report paths available from status, one-line state, and first action. Tell the user to run the next skill in a fresh session after a handoff or gate. Do not paste artifact bodies or transcripts.

## Stops and read-only behavior

Stop for the human on blocked, overdue, malformed, missing-record, or ambiguous cases. An overdue follow-up (`followUp.state` is `overdue`) is a human stop even when the next skill is otherwise clear. A malformed or unreadable state block, tracker error, or missing ticket is a stop with the exact CLI error and remediation.

Stale gate details and waivers do not stop routing by themselves. Report stale or failed gate details and route to the gate's owning stage skill through the next-skill table. A waived gate counts as satisfied for routing; still report its approver, time, and reason. Do not treat a waiver as release approval or completion.

Never edit files, the issue body, labels, tracker state, branches, or worktrees. Do not invoke `record` or create stage reports. Do not include a `## Handoff` heading or a report contract; this skill returns chat-only routing output.
