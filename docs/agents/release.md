# Release Contract

This contract is the current source of truth for release commands. Where older plans, ADRs, or validation records show deploy or destroy commands without `--yes`, the noninteractive commands below apply.

- **Release action:** deploy the docs site and merge approved changes to `main`.
- **Environments:** Cloudflare production for `site/` at `https://skills.dierkens.dev`; `main` for repository tooling and skills.
- **Commands:**
  - Repository checks: `pnpm check`
  - Deploy (noninteractive release action): `pnpm exec alchemy deploy --stage prod --yes`
  - Destroy after explicit approval only (noninteractive): `pnpm exec alchemy destroy --stage prod --yes`
  - Record release completion before worktree cleanup: `pnpm dev sdlc record --ticket <n> --stage follow-up --release-report <path> --release-commit <sha>`; this records `heads.cleanup` and the pre-merge verification timestamp. Worktree cleanup after verified release and readback: `pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>`
  - Interactive shells may omit `--yes`; review `pnpm exec alchemy plan --stage prod` first.
- **Feature flags and rollout:** none.
- **Rollback path:** revert the bad commit on `main`, run `pnpm check`, redeploy the reverted revision with `pnpm exec alchemy deploy --stage prod --yes` after release approval and credentials, then `curl` all seven live pages (`/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, `/faq`, `/privacy`) to confirm HTTP 200 and restored content; check changed diagram assets for `image/svg+xml` and expected SVG content, and treat baseline assets such as `/diagrams/workflow-strip.svg` as read-only checks when the ticket does not change diagrams. Destroy the prod stage with `pnpm exec alchemy destroy --stage prod --yes` only as a last resort after explicit approval and review of the plan. See `docs/reports/manual-validation-live-deploy.md`.
- **Observability and health signals:** live docs URL response, Cloudflare deployment result, CI `check` status.
- **Post-release checks and success signals:** `pnpm check` green on merged commit; deployed URL serves the updated site; `curl` all seven live pages (`/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, `/faq`, `/privacy`) returns HTTP 200 with the ticket's expected content changes and every other page intact; any diagram assets the ticket changes return HTTP 200 with `image/svg+xml` and the expected SVG content, while baseline assets such as `/diagrams/workflow-strip.svg` are checked read-only when this ticket does not change diagrams; no unrelated site changed. If rollback is used, `curl` all seven pages and any changed diagram assets after redeploy and record the restored content. Run `pnpm dev worktree --remove <branch> --merged-head <heads.cleanup>` after successful readback and record the cleanup result in the release record; on failure or skip, record `cleanup-pending` evidence without rolling back the release.
- **Follow-up window:** immediate post-deploy check plus one business-day health check; include rollback readback when rollback is used.
