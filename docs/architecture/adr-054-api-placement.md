# ADR 054: Run the API Worker near AWS eu-central-1

- Status: accepted
- Date: 2026-12-11
- Builds on [ADR 053](adr-053-local-token-check.md) (local token verification).

## Context

By default a Cloudflare Worker runs at the Cloudflare location nearest the caller—mostly Bucharest for Romanian specialists. Every authenticated request to the API now checks its access token locally ([ADR 053](adr-053-local-token-check.md)), so database calls to Supabase are the main network cost left on the request path.

Both hosted Supabase projects—production (`xvhiwymggufbvjdfywjg`) and non-prod (`vzgwbdxmimbcqftltmmo`)—run in AWS `eu-central-1` (Frankfurt; their database hosts resolve to `2a05:d014::/32`). Every member request makes at least one round trip across Europe for `current_membership()` and most routes make more. On non-prod (`api.non-prod.ssmusor.ro`), 30 sequential requests from a laptop gave the following `Server-Timing` values (median / slowest 5%):

- `GET /search?q=…`: `total` 138 / 153 ms, of which `membership` is 54 / 60 ms.
- `GET /me`: `total` 119 / 179 ms.

## Decision

Set explicit region placement on the API Worker in `apps/api/wrangler.jsonc`:

```jsonc
"placement": { "region": "aws:eu-central-1" }
```

Wrangler normalizes this to `{ "mode": "targeted", "region": "aws:eu-central-1" }` and inherits top-level `placement` into `env.non-prod`, so both production (`ssm-usor-api`) and non-prod (`ssm-usor-api-non-prod`) run in the Cloudflare location with the lowest latency to AWS `eu-central-1`.

Only `apps/api` gets this setting. The other Workers stay as they are:

- `apps/mail`, `apps/sms` and `apps/pdf` have no HTTP routes and make no Supabase calls; `apps/api` invokes them over RPC service bindings, which run colocated with their caller.
- `apps/legislation` calls Supabase, but almost always from its daily cron trigger (`scheduled`, which placement ignores); manual `POST /run` streams for minutes waiting on the legislation relay in Romania.
- `apps/app`, `apps/portal`, `apps/admin`, `apps/marketing` and `apps/help` serve static assets and should stay near the user.

## Consequences

- **One hop to Frankfurt, local database calls.** Cloudflare terminates the client's connection at the nearest location and forwards the request once over its backbone to Frankfurt; every Supabase round trip inside the handler then runs next to AWS `eu-central-1`.
- **Default `fetch` handler only.** Cloudflare placement applies to the Worker's default `fetch` handler (reached through `api.ssmusor.ro` and `api.non-prod.ssmusor.ro`). It does not relocate `scheduled` cron triggers, `queue` consumers, or the named `Admin` entrypoint called by `apps/admin`.
- **Service bindings.** Outbound RPC calls from the API's `fetch` handler (`MAIL`, `SMS`, `PDF`, `SIGNER`, `EXTRACTOR`) stay colocated on the same Cloudflare server as the API; `apps/pdf`'s Durable Object containers (`Gotenberg`, `Signer`, `Extractor`) take hundreds of milliseconds to seconds, so any change in hop is negligible.
- **Other external calls.** Supabase Auth hooks (`eu-central-1`) move closer. Resend, Twilio and Stripe are equal or closer from Frankfurt; Cloudflare Turnstile and AI Gateway are anycast. Oblio (billing webhooks) and ANAF (`GET /companies/lookup`) sit in Romania and add ~20–30 ms, which is immaterial on webhooks and occasional CUI lookups. PostHog support identity (`GET /me/support-identity`) is a local HMAC with no outbound request.
- **No location assumptions broken.** `apps/api` does not read `request.cf`. It reads `cf-ray` (for 5xx logs and CORS) and `cf-connecting-ip` (signing evidence), both of which Cloudflare preserves across placement.

## Alternatives rejected

- **Smart Placement (`"placement": { "mode": "smart" }`).** Analyses live traffic before deciding whether and where to relocate a Worker. Non-prod has almost no traffic, and production starts with low volume, so Smart Placement may never activate or may take time to settle—whereas the databases' region (`aws:eu-central-1`) is known and fixed.
- **Targeted `host` or `hostname` placement.** Requires probing a host per environment (`auth.ssmusor.ro` vs `vzgwbdxmimbcqftltmmo.supabase.co`, or Postgres TCP hosts the Worker does not dial directly) instead of naming the AWS region directly.
- **Leave placement off.** Keeps the first hop at the user's edge, but every single Supabase query continues crossing Europe on every request.

## Verification

After deploying to non-prod:

1. Check the `cf-placement` response header on `https://api.non-prod.ssmusor.ro/health` (expected `remote-FRA` or another location near `eu-central-1`).
2. Repeat the 30 sequential requests to `GET /search?q=…` and `GET /me` on `api.non-prod.ssmusor.ro` and compare the `membership` and `total` `Server-Timing` medians and slowest 5% against the baseline above.
