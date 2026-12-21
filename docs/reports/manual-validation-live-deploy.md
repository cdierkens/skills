# Manual validation: live docs site deployment

Date: 2026-12-20 (local; 2026-12-21 UTC)
Skill or command used: `pnpm exec alchemy profile edit --add Cloudflare` (user-configured OAuth profile), `pnpm exec alchemy plan --stage prod`, `pnpm exec alchemy deploy --stage prod --yes`, `curl`
Stack: `ChrisSkillsDocs` (`alchemy.run.ts`, `site/src/deploy-config.ts`)
Stage: `prod`
Domain: `skills.dierkens.dev`

This records the first live deployment of the docs site to Cloudflare, explicitly approved by the user on 2026-12-20. It changes no source, tests, generated files, or committed skills. The separate `dierkens.dev` repository and site were not touched.

## Preconditions

- Local `main` at `1c33109bc4d55501839f803d022c230cd7c0209f`, matching `origin/main`.
- The default Alchemy profile was connected to Cloudflare with OAuth. Credentials stayed in the Alchemy profile outside the repository.
- `pnpm exec alchemy plan --stage prod` reported `Plan: 1 to create` for `[Website]`. On this new account the plan bootstrapped Cloudflare State Store `alchemy-state-store` before computing the plan.

## Deploy

```text
pnpm exec alchemy deploy --stage prod --yes
```

The deploy exited 0. Log summary:

```text
Plan: 1 to create
[Website] create
[Website] Cloudflare Worker create: uploading assets and script
[Website] Uploaded 7 of 7 assets...
Done: 1 succeeded (9.2s)
{ url: 'https://skills.dierkens.dev' }
```

A first `pnpm exec alchemy deploy --stage prod` without `--yes` made no changes and reported that the non-interactive terminal cannot prompt for approval.

## Verification

- `curl` returned HTTP/2 200 for `https://skills.dierkens.dev/`, `/getting-started`, `/skills`, `/workflow`, `/reference`, and `/faq`, with `server: cloudflare` and the expected `<title>` on each page.
- `https://skills.dierkens.dev/faq/` returned HTTP 307 to `/faq`.
- `/assets/index-BJe2VCbK.css` returned HTTP 200 with `content-type: text/css`.
- The landing HTML included the canonical link `https://skills.dierkens.dev/` and navigation to all six pages.

## Scope and rollback

- This deploy served the state of `main` at `1c33109`; it did not include the local `feat/grilling-decisions-overview` branch.
- The deployed Reference page still contained the pre-deploy status text. A follow-up docs change records this deployment and redeploys the refreshed site.
- Rollback after a deploy is to redeploy a reverted revision or, with explicit approval and a reviewed plan, remove the prod stage resources with `pnpm exec alchemy destroy --stage prod --yes` (or omit `--yes` in an interactive shell, per `docs/agents/release.md`).
- No test, CI job, or package script invokes deploy or changes DNS.
