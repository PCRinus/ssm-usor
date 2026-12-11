# ADR 054: The API runs next to its database

- Status: accepted
- Date: 2026-12-11
- Builds on [ADR 053](adr-053-local-token-check.md) (the API checks access tokens itself).

## Context

A Worker runs at the Cloudflare location nearest the caller unless told otherwise. For specialists in Romania that is Bucharest (`OTP` in the `cf-ray` header). Both Supabase projects, production (`xvhiwymggufbvjdfywjg`) and non-prod (`vzgwbdxmimbcqftltmmo`), run in AWS `eu-central-1`, Frankfurt: their database hosts resolve into `2a05:d014::/32`. So every call the API makes to the database crosses from Bucharest to Frankfurt and back, about 25 to 30 ms each.

Since ADR 053 the token check makes no network call, which leaves the database calls as the API's network cost. A member request makes at least one, `current_membership()`, and most make two or three in a row. On non-prod the membership lookup alone measures about 57 ms inside the API.

## Decision

The API Worker is placed in the Cloudflare location closest to AWS `eu-central-1`, in `apps/api/wrangler.jsonc`:

```jsonc
"placement": { "region": "aws:eu-central-1" }
```

Wrangler sends it as `{ "mode": "targeted", "region": "aws:eu-central-1" }`, and `env.non-prod` inherits it, so both `ssm-usor-api` and `ssm-usor-api-non-prod` get it. The account has been on Workers Paid since 2026-09-18 ([ADR 025](adr-025-non-production-environment.md)).

Only the API gets it. Mail, SMS and the PDF Worker make no database calls and are reached from the API by service binding. The legislation Worker reads the database from its daily cron, which placement does not move. The app, portal, admin, marketing and help sites serve files and stay near the reader.

## Consequences

- **One trip to Frankfurt per request, local database calls after it.** Cloudflare takes the request at the location nearest the user and forwards it once to Frankfurt. A request with two or three database calls should gain; one with a single call roughly breaks even.
- **Requests without a database call get slower** by that one trip: `/health`, CORS preflights (cached for 600 s), and requests refused before the membership lookup.
- **Only HTTP requests move.** Placement applies to the `fetch` handler. Cron triggers, queue consumers (imports, regeneration) and the `Admin` entrypoint, reached by service binding from the admin site, run where they ran before and gain nothing.
- **Other services.** Resend, Twilio and Stripe are as close or closer from Frankfurt; Turnstile and the AI Gateway are Cloudflare's own. ANAF (company lookup) and Oblio (invoices) are in Romania, about 25 ms farther away, and now see requests from German Cloudflare addresses.
- **The caller's address and ray id are expected to stay the same.** The API stores `cf-connecting-ip` as signing evidence and logs `cf-ray` with each 5xx. Cloudflare's documentation does not say how placement treats either header, so both are checked on non-prod before production gets this setting (below).
- **Cloudflare may move the Worker** for network maintenance, so Frankfurt is where it usually runs, not a guarantee.

## Alternatives rejected

- **Smart Placement** (`"mode": "smart"`) learns from live traffic where to run. Non-prod has too little traffic for it to act, and the database's region is known.
- **Placement by host** names a server to probe per environment instead of the region both databases share.
- **Leaving it as it was** keeps the first hop short and every database call long.

## Measuring it

The API's own `Server-Timing` cannot see the new trip to Frankfurt, so it cannot judge this change alone: its `total` drops even if the user waits longer. The judge is the time to first byte at the client.

1. Just before the merge, from one machine and network in Romania, run three rounds of 100 sequential requests each to `/health`, `/me`, `/search?q=…` and `/clients?page=1` on `api.non-prod.ssmusor.ro`, as the end-to-end account. Record the client's time to first byte and the `Server-Timing` breakdown.
2. After the non-prod deploy, check that the Worker moved: the `membership` time in `Server-Timing` falls from about 57 ms to a few milliseconds.
3. Before another merge redeploys non-prod, run the same rounds again.
4. `/health` shows the cost of the trip, about 25 ms slower. The change stays if `/search` and `/clients` gain clearly more than that at the median.
5. On non-prod, sign one document and check that the stored address is the signer's public address. Compare the `cf-ray` the Worker logs (`wrangler tail`) with the one the client receives. Look one company up, to see that ANAF still answers.

**Undoing it.** Removing `placement` from the config may not clear it, because Wrangler then sends nothing. After removing it, check that `membership` rises back to about 57 ms; if it does not, turn placement off in the dashboard (the Worker's Settings, Placement).
