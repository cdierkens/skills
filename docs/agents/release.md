# Release Contract

This contract is the current source of truth for release commands. Where older plans, ADRs, or validation records show deploy or destroy commands without `--yes`, the noninteractive commands below apply.

- **Release action:** deploy the docs site and merge approved changes to `main`.
- **Environments:** Cloudflare production for `site/` at `https://skills.dierkens.dev`; `main` for repository tooling and skills.
- **Commands:**
  - Repository checks: `pnpm check`
  - Deploy (noninteractive release action): `pnpm exec alchemy deploy --stage prod --yes`
  - Destroy after explicit approval only (noninteractive): `pnpm exec alchemy destroy --stage prod --yes`
  - Interactive shells may omit `--yes`; review `pnpm exec alchemy plan --stage prod` first.
- **Feature flags and rollout:** none.
- **Rollback path:** revert the bad commit on `main`, run `pnpm check`, redeploy the reverted revision with `pnpm exec alchemy deploy --stage prod --yes` after release approval and credentials, then `curl` all six live pages to confirm HTTP 200 and restored content. Destroy the prod stage with `pnpm exec alchemy destroy --stage prod --yes` only as a last resort after explicit approval and review of the plan. See `docs/reports/manual-validation-live-deploy.md`.
- **Observability and health signals:** live docs URL response, Cloudflare deployment result, CI `check` status.
- **Post-release checks and success signals:** `pnpm check` green on merged commit; deployed URL serves the updated site; `curl` all six pages returns HTTP 200 with the ticket's expected content changes and every other page intact; the diagram assets the ticket changes return HTTP 200 with `image/svg+xml` and the expected SVG content; no unrelated site changed. If rollback is used, `curl` all six pages and the diagram assets the ticket changes after redeploy and record the restored content.
- **Follow-up window:** immediate post-deploy check plus one business-day health check; include rollback readback when rollback is used.
