# Release Contract

- **Release action:** deploy the docs site and merge approved changes to `main`.
- **Environments:** Cloudflare production for `site/` at `https://skills.dierkens.dev`; `main` for repository tooling and skills.
- **Commands:**
  - Repository checks: `pnpm check`
  - Deploy: `pnpm exec alchemy deploy --stage prod`
  - Destroy after explicit approval only: `pnpm exec alchemy destroy --stage prod`
- **Feature flags and rollout:** none.
- **Rollback path:** revert the bad commit and redeploy, or destroy the prod stage after explicit approval. See `docs/reports/manual-validation-live-deploy.md`.
- **Observability and health signals:** live docs URL response, Cloudflare deployment result, CI `check` status.
- **Post-release checks and success signals:** `pnpm check` green on merged commit, deployed URL serves the updated site, and no unrelated site changed.
- **Follow-up window:** immediate post-deploy check plus one business-day health check.
