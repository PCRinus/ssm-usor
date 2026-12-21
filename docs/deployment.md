# Marketing deployment and Wrangler

For the React SPA and Hono API, see the [application deployment guide](app-deployment.md).

The marketing site is deployed as a Cloudflare Worker with Static Assets. Astro generates the
files in `apps/marketing/dist`, while `apps/marketing/src/worker.ts` redirects HTTP to HTTPS and
serves those assets publicly. Search engines may index production only: `SEARCH_INDEXING` in
`wrangler.jsonc` is `allow` for production and `block` for `non-prod`. Production serves a
`robots.txt` that allows crawling and names the sitemap; any other deployment, or one without the
variable, answers every request with `X-Robots-Tag: noindex, nofollow, noarchive` and a
`robots.txt` that disallows everything. The `/abonare/` pages carry their own `noindex` meta tag
everywhere.

## GitHub environment

Use the GitHub Actions environment named `production` under **Settings → Environments**.
It is shared by the production build and deployment jobs in **CI**, including the Cloudflare
account ID, deployment token, and environment protection rules. Each application is selected
independently; sharing the environment does not require deploying them together.

Add these environment variables under **Environment variables**:

| Variable                | Purpose                                              |
| ----------------------- | ---------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID` | Selects the Cloudflare account that owns the Worker. |

Add this value under **Environment secrets**:

| Secret                 | Purpose                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN` | Allows Wrangler to deploy the marketing Worker and its static assets. |

No marketing runtime variables or secrets are required. Previous Basic Auth values in GitHub,
Cloudflare, or local `.dev.vars` files are unused and can be removed after the public version
has been deployed.

## Create the Cloudflare API token

The simplest supported setup is:

1. In Cloudflare, open **My Profile → API Tokens**.
2. Select **Create Token**.
3. Find **Edit Cloudflare Workers** and select **Use template**.
4. Name it `ssm-usor-github-actions`.
5. Under **Account Resources**, include only the account that owns this project.
6. After `ssmusor.ro` has been added to Cloudflare, restrict **Zone Resources** to that zone rather
   than all zones.
7. Do not add an IP-address restriction because GitHub-hosted runners do not have one stable egress
   IP. An expiry date is optional; if one is added, schedule token rotation before it expires.
8. Create the token and copy its value immediately into the GitHub environment secret
   `CLOUDFLARE_API_TOKEN`. Cloudflare displays it only once.

The template includes more storage permissions than the current site uses. A tighter custom token
can use these permissions:

- **Account → Workers Scripts → Edit** for the one project account;
- **Account → Account Settings → Read** for that account;
- **Zone → Workers Routes → Edit** for `ssmusor.ro`, required when Wrangler creates the custom
  Worker hostname;
- **Account → Queues → Edit** for that account, required by the API deployment, which creates
  the `ssm-usor-regeneration`, `ssm-usor-import` and `ssm-usor-import-dead-letter` queues when
  they are missing (see below).

The official template also grants **User Details → Read** and **Memberships → Read**, which improve
Wrangler's account discovery and diagnostics. Because this workflow passes an explicit account ID,
start without those user scopes and add them only if Wrangler reports an account-discovery error.

The marketing site does not currently need Workers KV, R2, D1, DNS Edit, or Zone Settings Edit.
The API needs three Cloudflare Queues, which it consumes: `ssm-usor-regeneration` for bulk
regeneration ([ADR 017](architecture/adr-017-legislation-monitoring.md)), `ssm-usor-import` for
imports from documents ([ADR 030](architecture/adr-030-import-from-documents.md)), both of which
it also sends to, and `ssm-usor-import-dead-letter`, where the import queue puts a message whose
every delivery died before recording a failure. Each has `-non-prod` after it in non-prod.
`wrangler deploy` refuses a Worker bound to a queue that does not exist, so the API deployment
job looks them up and creates the missing ones first; on a new account the first API deployment
creates them. To create them by hand instead:

```bash
pnpm --filter @ssm-usor/api exec wrangler queues create ssm-usor-regeneration
pnpm --filter @ssm-usor/api exec wrangler queues create ssm-usor-import
pnpm --filter @ssm-usor/api exec wrangler queues create ssm-usor-import-dead-letter
```

The regeneration consumer takes up to 4 messages per batch, runs at most 3 batches at once, and
retries a failed message 3 times, 30 seconds apart. The import consumer takes one message per
batch, since a message can wait minutes on a model, runs at most 10 at once, and retries the same
way. The last delivery records the client, the file or the import as failed itself. An import
message whose invocation ran out of memory or time cannot, so after its last delivery it goes to
the dead-letter queue, whose consumer records the failure. `wrangler dev` runs the queues locally, so `pnpm dev` and
`pnpm dev:local` need nothing more. The API Worker has three cron triggers: a daily cron for import
clean-up, unreported SMS/credit overages, employee-step notices, and ID-photo deletion (`41 2 * * *`
in production, `11 3 * * *` in non-prod), a morning cron for the emails about failed payments, expiring
cards, ending trials and read-only accounts (`3 7 * * *` in production, `33 7 * * *` in non-prod), and an hourly cron (`17 * * * *` in production,
`47 * * * *` in non-prod) that retries unprocessed Stripe webhook events and alerts on stuck ones.
Start with the official template if the custom-token UI or the first deployment rejects the minimal
set, then tighten the token after deployment is working.

The marketing deployment job runs in **CI** after validation and production builds succeed on
`main`, only when marketing or one of its shared inputs changes. It downloads the validated
Worker bundle and static assets instead of rebuilding. See [CI/CD](ci-cd.md) for selection,
caching, and failed-release recovery.

Each deployment is annotated with the sanitized commit subject and short commit SHA in its
message, built by the shared `.github/actions/deployment-message` action that every Worker
deployment uses. The version tag is the full commit SHA on all of them.
A version that only uploads a secret carries no message; the dashboard lists it next to the
annotated one.

## AI Gateway for the update draft

**Deploy production** drafts the member update with Claude Sonnet 5.5 at high effort through
[Cloudflare AI Gateway](https://developers.cloudflare.com/ai-gateway/). The Anthropic Messages
request carries the repository's `ANTHROPIC_API_KEY` as `x-api-key`, so
[Anthropic bills the request](https://developers.cloudflare.com/ai-gateway/features/unified-billing/#credential-precedence).
If any credential is missing or the draft fails validation, the reviewer gets the original
items with a headline derived from the first one ([ADR 026](architecture/adr-026-updates-and-release-review.md)).

1. In the Cloudflare dashboard, open **AI → AI Gateway** and select **Create Gateway**. Name it
   `ssm-usor`, keep **Authenticated Gateway** on and log collection on; caching and rate limiting
   stay off. The gateway can also be created with the API, with a token holding
   **AI Gateway → Edit**.
2. Set the GitHub repository secret `ANTHROPIC_API_KEY` to a key from the Anthropic workspace
   whose API credits should pay for drafting.
3. In **My Profile → API Tokens**, create a custom token named `ssm-usor-release-notes` with the
   single permission **Account → AI Gateway → Run** for this account. Any token with that
   permission can call every gateway in the account, so it gets nothing else and is kept apart
   from the deployment token.
4. In the GitHub repository settings, add the variable `AI_GATEWAY_URL` with the value
   `https://gateway.ai.cloudflare.com/v1/<account id>/ssm-usor` and the secret `AI_GATEWAY_TOKEN`
   with the token's value. Both are repository-level, not environment-level: the job that drafts
   the update runs before any environment is chosen.

### The same gateway for imports from documents

Imports from documents ([ADR 030](architecture/adr-030-import-from-documents.md)) reach OpenAI's
models through the same gateway, from the API Worker, and an employee import asks Gemini 3.1
Flash-Lite where each value is written on a page
([ADR 043](architecture/adr-043-photo-value-highlight.md)). The deploy workflow uploads the
repository variable `AI_GATEWAY_URL` and the secret `AI_GATEWAY_TOKEN` to the API Worker of both
environments when they are set; without them, creating or starting an import answers `503` with
the reason `import_unavailable`, and everything else works. Once, by hand:

1. Keep the variable `AI_GATEWAY_URL` above. The API appends `/openai/chat/completions` to it for
   OpenAI's models, and `/compat/chat/completions` for Gemini, which it names
   `google-ai-studio/gemini-3.1-flash-lite`: the gateway's unified endpoint, which speaks the same
   chat completions and sends the request to Google AI Studio, the Gemini API. It needs nothing
   set up on the gateway, and was checked working on it on 2026-11-14.
2. The token above only runs the gateway, which is all the API needs, so the same secret
   `AI_GATEWAY_TOKEN` serves both. A token of its own for the API, say `ssm-usor-api-import`, is
   the alternative when the two should be rotated apart: then the secret moves to the
   `non-prod` and `production` GitHub environments under the same name, which take precedence
   over the repository's.
3. On the gateway's **Settings**, keep log collection on and set log retention to 30 days, as
   ADR 030 promises in the data processing agreement.
4. OpenAI and Gemini use Cloudflare Unified Billing. Top up under **Credits Available → Manage**
   in AI Gateway. A client costs about $0.13, and locating a sheet page about $0.0015. Watch
   the gateway's analytics, filtered by the request metadata `organizationId`, for the cost per
   organization.
5. Run **Deploy production** or merge to `main`, which uploads both to the API Worker.

The API's import also needs the extractor in `apps/pdf` (the `EXTRACTOR` binding), which the PDF
Worker's deployment provides.

The import's review shows a debugging line with the import's cost and tokens to everyone outside
production and, in production, to platform admins past their second factor only. The API tells the two apart by the
variable `ENVIRONMENT`, which the deploy workflow sets to the GitHub environment's name,
`production` or `non-prod`, beside `OBLIO_DOCUMENTS`, and not in `wrangler.jsonc`, whose top level
is production's and is what `wrangler dev` reads. A Worker without it counts as outside
production, so a production API deployed by any other way must be given `ENVIRONMENT=production`
or every member sees the line.

### Discord alerts for imports and sign-in limits

The API posts alerts and the daily summary for document imports and other AI readings (work-accident
statement ID reads, safety data sheet readings), and the Supabase Auth limit alerts
([API](api.md#supabase-auth-limit-alerts)), to a Discord channel through a webhook
([ADR 037](architecture/adr-037-import-quality-and-alerts.md)), one channel per environment, so
that non-prod's test noise stays out of production's. The deploy workflow uploads the GitHub
environment secret `DISCORD_ALERTS_WEBHOOK` to the API Worker when it is set, and warns without
it; alerts are then skipped and the rest works. Once, by hand, for each environment:

1. In the Discord server, create a channel (`#imports-production`, `#imports-non-prod`), and in its
   **Edit Channel → Integrations → Webhooks** create a webhook and copy its URL.
2. In the GitHub repository's **Settings → Environments**, add the URL to `production` or
   `non-prod` as the secret `DISCORD_ALERTS_WEBHOOK`.
3. Merge to `main` or run **Deploy production**, which uploads it. The next daily clean-up posts
   the first summary.

A message names the rule, the environment, the import's or reading's kind and id/key, the
organization's id, the counts, codes or model names that tripped the rule and the cost, never a
name, a value or a file name, so Discord is not a sub-processor. Whoever holds the URL can post to the channel: rotate it from the same
Discord page when it leaks. A Worker secret outlives the GitHub secret: to stop the alerts,
delete both, the Worker's with
`pnpm --filter @ssm-usor/api exec wrangler secret delete DISCORD_ALERTS_WEBHOOK`, adding
`--env non-prod` for non-prod.

The request goes to the gateway's Anthropic endpoint unchanged, so the model, the effort and the
structured output are set in `packages/release-notes/scripts/draft.ts` and `claude.ts`, and the
instructions the model follows are `packages/release-notes/prompts/update-draft.md`, whose voice
sections can be edited without touching code; the gateway's own logs show every call, its tokens
and its cost. To rotate the token, create a new
one, replace the secret, then delete the old token.

### Discord alerts for invoicing

The API tells the operator in Discord when invoicing goes wrong
([ADR 029](architecture/adr-029-billing-plans-and-trials.md#amendment-2026-11-15-invoicing-problems-reach-the-operator)):
a paid Stripe invoice left without its Oblio document, a document whose total differs from what
Stripe charged or could not be read back, a renewal or change whose payment failed, a
subscription Stripe cancelled after failed payments, and a Stripe webhook event still unprocessed
when the hourly retry fails, finds it missing in Stripe (`resource_missing`), or sees it pass
Stripe's 30-day retention window. Each environment posts to its own channel,
`#facturare-prod` and `#facturare-non-prod`, through the GitHub environment secret
`DISCORD_BILLING_WEBHOOK`, which the deploy workflow uploads to the API Worker when it is set; without
it the deployment warns, nothing is posted and invoicing works as before. Once, by hand, for each
environment:

1. In the Discord server, create the channel, and in its **Edit Channel → Integrations →
   Webhooks** create a webhook and copy its URL.
2. Save it as the environment's secret:
   `gh secret set DISCORD_BILLING_WEBHOOK --env non-prod` (and `--env production`), pasting the URL.
3. Merge to `main` or run **Deploy production**, which uploads it.

A message names the problem, the environment, the organization's id, the Stripe invoice's number
and id with a link to it in the Stripe dashboard, the totals, the Oblio series and number when a
document exists, the kind of failure, and what to do. As with the imports' alerts it carries no
name and no personal data, so Discord is not a sub-processor: no organization or company name, no
address, CUI, email or card details, and no text from Oblio or from an error, which stays in the
Worker's log. Each invoicing problem is posted once: a row `operator_alerted` in
`subscription_changes`, under a unique key, claims it before the post and is removed when Discord
does not take it; a stuck Stripe webhook event is claimed once by `stripe_events.alerted_at`,
stamped only after Discord accepts the post (and carries only event id, event type, attempt count,
received day/age, safe error code, and the Stripe events link). To stop the alerts, delete both the
GitHub secret and the Worker's, with
`pnpm --filter @ssm-usor/api exec wrangler secret delete DISCORD_BILLING_WEBHOOK`, adding
`--env non-prod` for non-prod.

## Connect `ssmusor.ro` to Cloudflare

The domain remains registered with RoTLD. Connecting it to Cloudflare changes only its authoritative
DNS provider; it does not transfer ownership or registration away from RoTLD.

1. In Cloudflare, open **Domains**, select **Onboard a domain**, and enter `ssmusor.ro`.
2. Choose the Free plan unless another Cloudflare plan is already needed.
3. Review Cloudflare's DNS scan. Before changing nameservers, manually recreate any missing website,
   mail, verification, SPF, DKIM, DMARC, or CAA records. This is especially important if email is
   added before the nameserver change.
4. Confirm DNSSEC is disabled at RoTLD before changing nameservers. After Cloudflare activates the
   zone, DNSSEC can be enabled in Cloudflare and its DS record added through RoTLD.
5. Copy the two authoritative nameservers assigned by Cloudflare. They are unique to the zone.
6. Open RoTLD's **Domenii .ro → Administrare On-Line** interface, select `ssmusor.ro`, and replace
   its nameservers with the two Cloudflare values exactly as provided.
7. Return to Cloudflare and wait for the zone status to become **Active**. Cloudflare advises that a
   nameserver update can take up to 24 hours.

The marketing Worker is attached to `ssmusor.ro` as a Cloudflare Workers Custom Domain.
Wrangler creates the corresponding DNS records and Cloudflare provisions TLS, so do not create a
competing `A`, `AAAA`, or `CNAME` record for that hostname manually. The SPA and API use
`app.ssmusor.ro` and `api.ssmusor.ro` through their separate Workers.

## First deployment

1. Confirm the `production` GitHub environment contains the account ID variable and API token secret
   listed above.
2. Push a marketing or shared-build-input change to `main`. CI validates the revision, builds
   the selected applications, then deploys marketing automatically.
3. Follow **Actions → CI → Deploy marketing site** until the deployment completes.
4. Open `https://ssmusor.ro`; the site is available without credentials.

The first Custom Domain certificate can take a few minutes to become available. Before the initial
deployment, Cloudflare showing **No Workers connected** for the zone is expected; the workflow
creates the Worker, so no Worker needs to be created manually in the dashboard.

## Waitlist form

The "Anunță-mă când se deschid conturile" form (`src/components/site/WaitlistForm.astro`) posts to
the API's [waitlist](api.md#waitlist) and is protected by Cloudflare Turnstile. Two public
settings are read at build time:

| Name                        | Value                                                                      |
| --------------------------- | -------------------------------------------------------------------------- |
| `PUBLIC_TURNSTILE_SITE_KEY` | The widget's site key. Without it the form is replaced by the mailto link. |
| `PUBLIC_API_URL`            | Defaults to `https://api.ssmusor.ro`.                                      |

To switch the form on in production, create a Turnstile widget for `ssmusor.ro` in the
Cloudflare dashboard (managed mode), save its site key as the `TURNSTILE_SITE_KEY` variable
and its secret as the `TURNSTILE_SECRET_KEY` secret of the `production` environment, then
redeploy marketing and the API. Turnstile's script loads only when a visitor focuses the form.

The same widget guards sign-in: Supabase Auth's CAPTCHA checks a token from it on every
password sign-in, signup, reset-link request and portal code request (ADR 004). Its domains,
`ssmusor.ro` and `non-prod.ssmusor.ro`, cover the `app.` and `portal.` subdomains. The SPA and
the portal are built with `TURNSTILE_SITE_KEY` as `VITE_TURNSTILE_SITE_KEY`, and the
**Deploy Supabase configuration** job pushes `TURNSTILE_SECRET_KEY` to the hosted project
through the `[remotes.*]` blocks of `supabase/config.toml`. Replacing the widget means changing
both values and redeploying the SPA, the portal and the configuration together.

Locally, copy `apps/marketing/.env.example` to `.env`: it holds Cloudflare's test site key,
which always passes and pairs with the test secret in `apps/api/.dev.vars.example`. Run
`pnpm dev:api` and `pnpm dev:mail` next to the site; the confirmation link is printed by the
mail Worker. The pages under `/abonare/` are where that link lands; they are `noindex` and
left out of the sitemap. When the consent sentence changes, bump `waitlist.consentVersion` in
`copy.ts`, because the version is stored with every subscription.

## Analytics

The site sends page views, Web Vitals and a few named events to the same EU PostHog project as
the SPA, through the managed proxy `e.ssmusor.ro`. `src/lib/analytics.ts` holds the setup. What
PostHog may store depends on the visitor's answer to the cookie card
([ADR 056](architecture/adr-056-analytics-and-session-replay.md#amendment-2026-12-21-a-cookie-card-on-the-marketing-site)):

- **No answer or a no:** PostHog's cookieless mode. Nothing is stored in the browser, and PostHog
  derives a daily visitor id on its servers from the IP address, the user agent and a rotating
  salt, then drops the IP. The project setting **Cookieless server hash mode** (Project settings,
  Web analytics) must stay on, or these events are dropped.
- **A yes:** a random visitor id in local storage, so returning visitors are recognized, and
  heatmaps. `$opt_in` events count the acceptances.

Autocapture, session replay, surveys, feature flags and exception capture are off either way, and
nobody is ever identified. The answer lives for six months in the cookie `ssmusor-cookies`, on
`ssmusor.ro` alone, and the footer's „Cookie-uri” changes it. When the cookies get a new purpose,
such as ads, raise `revision` in `src/lib/cookieAnswer.ts`, which asks everyone again, and change
the card's text and the privacy policy with it. `pnpm --filter @ssm-usor/marketing test:e2e` checks
what each answer stores and sends.

| Name                           | Value                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `PUBLIC_POSTHOG_PROJECT_TOKEN` | The project's public token, from the `VITE_POSTHOG_PROJECT_TOKEN` variable. Without it nothing is sent. |

Events are sent only from `ssmusor.ro`. Opening the site once with `?analytics=off` keeps that
browser out of the numbers (without cookies PostHog cannot filter the owner's own visits, so the
choice lives in the site's own local storage); `?analytics=on` makes a local build with a token
send, for trying changes; `?analytics=auto` forgets the choice.

Named events, all without personal data:

| Event                                              | When                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------- |
| `cta_clicked` (`target`, `placement`)              | A login or "Anunță-mă" link is clicked, with where on the page it was.    |
| `section_viewed` (`section`)                       | A section with an id is a third visible, once per page view.              |
| `faq_opened` (`question`)                          | A question of the FAQ is expanded.                                        |
| `waitlist_started`, `waitlist_submitted`           | The form is focused for the first time; the form is submitted.            |
| `waitlist_succeeded`, `waitlist_failed` (`reason`) | The API accepted the address, or not: `challenge`, `rejected`, `network`. |
| `waitlist_confirmed`                               | The confirmation page after the emailed link is opened.                   |

Conversion is `waitlist_confirmed`; the funnel runs through the five waitlist events.

## Legislation Worker

The daily legislation check ([ADR 017](architecture/adr-017-legislation-monitoring.md)) is the
`ssm-usor-legislation` Worker in `apps/legislation`. Its entry is a cron trigger, `17 3 * * *`
in `wrangler.jsonc`: 03:17 UTC, 05:17 in Bucharest in winter and 06:17 in summer. To change the
time, change the file and deploy. It also has the custom domain `legislation.ssmusor.ro`, where
it serves one thing, `POST /run`, to [run the check by hand](#running-the-check-by-hand), and
no `workers.dev` address. Wrangler creates the hostname's DNS record and certificate on deploy,
as for `api.ssmusor.ro`, with the same token's **Zone → Workers Routes → Edit**; do not create
a record for it by hand.

It reads every watched act on the Portal Legislativ, records newer consolidated forms, assesses
each against the form the templates were verified against, resolves those with no impact, and
logs each run in `legal_check_runs` ([data model](data-model.md#legislation)). The portal
refuses requests from Cloudflare's network, so the Worker reads it through a relay on
Mircea's home server, reached through his Cloudflare Tunnel at
`https://legislation-relay.home-server.me` and guarded by a Cloudflare Access service token.
The relay passes each request on to the portal and its answer back unchanged; it holds no
secrets. Its address is `LEGISLATION_RELAY_ORIGIN` in `wrangler.jsonc`. The other values are set by the
**Deploy legislation Worker** job from the `production` environment:

| Worker value                      | Kind     | From                                                                                                |
| --------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`                    | Variable | The `VITE_SUPABASE_URL` variable, as for the API                                                    |
| `SUPABASE_SECRET_KEY`             | Secret   | The `SUPABASE_SECRET_KEY` secret: the cron writes past row-level security                           |
| `LEGISLATION_RELAY_CLIENT_ID`     | Secret   | The `LEGISLATION_RELAY_CLIENT_ID` secret, sent to the relay as `CF-Access-Client-Id`                |
| `LEGISLATION_RELAY_CLIENT_SECRET` | Secret   | The `LEGISLATION_RELAY_CLIENT_SECRET` secret, sent to the relay as `CF-Access-Client-Secret`        |
| `LEGISLATION_RUN_SECRET`          | Secret   | The `LEGISLATION_RUN_SECRET` secret, optional: the bearer token of `POST /run`                      |
| `DISCORD_LEGISLATION_WEBHOOK`     | Secret   | The `DISCORD_LEGISLATION_WEBHOOK` secret, optional: the [notices](#discord-notices-for-legislation) |
| `ENVIRONMENT`                     | Variable | The environment's name, `production` or `non-prod`, which the notices carry                         |

The job fails when any of the first four is missing. The service token is created by the homelab
repository's Terraform, which also sets up the tunnel route and the Access application; copy
its outputs into the two GitHub secrets, then redeploy the Worker:

```bash
terraform output -raw legislation_relay_client_id
terraform output -raw legislation_relay_client_secret
```

When the token is rotated there, update both secrets and redeploy. When the relay is down,
every act fails and the run says so. Because of `keep_vars`, deleting `LEGISLATION_RELAY_ORIGIN` from
`wrangler.jsonc` would leave the deployed value in place: going back to direct reads means
setting it to `https://legislatie.just.ro` and dropping the token from the job and the Worker,
since the Worker refuses to send the token to the portal itself.

A run takes about four minutes, most of it the two-second pause between requests to the
portal; that is wall time, which a cron invocation may spend up to fifteen minutes of, while
the 30-second CPU limit counts only the parsing. It makes about two hundred subrequests, within
the Workers Paid limit. Assessing a change reads two forms of the act in full, three to six
more requests through the relay, among them earlier forms' pages
(`/Public/DetaliiDocument/<id>`, a republication's with the query `?isFormaDeBaza=True`) and
full texts (`/Public/DetaliiDocumentAfis/<id>`). The largest, the Fiscal Code's two texts of
7.6 MB each, took 0.3–0.4 s of CPU and under 60 MB of heap to compare, measured in Node on
2026-11-13, so the default limits hold and `wrangler.jsonc` sets none.

A failed run shows four ways: the row in `legal_check_runs` says `failed`, with one error per
act it could not read; the invocation is marked failed under the Worker's **Cron Events** in
the Cloudflare dashboard; its log, with one line per act, is in the Worker's
observability logs; and, with the webhook, it is posted to the environment's
[Discord channel](#discord-notices-for-legislation). A row left `running` is a run that was cut off.

### Discord notices for legislation

Each environment's Worker posts to its own Discord channel, `#legislatie-prod` and
`#legislatie-non-prod`, through the GitHub environment secret `DISCORD_LEGISLATION_WEBHOOK`
([ADR 017](architecture/adr-017-legislation-monitoring.md)). The deploy job uploads it when it is
set and warns without it; nothing is then posted and the check runs as usual. A run, by the
cron or by hand, posts the changes it assesses, new or recorded on an earlier day, ten to a
message, each with the act, its new consolidated form, the form it was compared with, the
outcome, the amending acts, the amended units and the act's page on the portal. After it, a post
for each change gives the law's old and new text of every unit a template quotes that changed,
only the changed words with a few around them for a long unit, with the templates that quote it,
and the reasons to review. The changes resolved as no impact are one post, a line each. A new
change that could not be assessed is posted as such, the other acts with a change not assessed
or left for the next run in a post of their own, and a failed run with the acts it could not
read, ten at most. Every cron run, before it starts and also on a morning it skips, looks
for the last successful run and warns when none started in the last two days, so a run the
platform cut off is reported the next morning. A cron that never fires posts nothing. The
messages are in English and carry legislation only, no personal or client data. To set it up,
once per environment, create a webhook in the channel's **Edit Channel → Integrations →
Webhooks**, save its URL as the environment's `DISCORD_LEGISLATION_WEBHOOK` secret, and
redeploy the Worker. A Worker secret outlives the GitHub secret: to stop the notices, delete
both, the Worker's with
`pnpm --filter @ssm-usor/legislation exec wrangler secret delete DISCORD_LEGISLATION_WEBHOOK`,
adding `--env non-prod` for non-prod.

### Running the check by hand

Cloudflare cannot fire a deployed cron trigger on demand, so the Worker starts the same run on
`POST https://legislation.ssmusor.ro/run`, through the relay like the cron:

```bash
curl -sS -N -X POST https://legislation.ssmusor.ro/run -H "Authorization: Bearer $LEGISLATION_RUN_SECRET"
```

`-N` makes curl print the answer as it arrives. The answer is `200` as soon as the run has
started, and its body is the run's own log: a first line naming the run, one line per act as
it is read, the totals and any failures by cause, and a last line `Run <id> succeeded.` or
`Run <id> failed.`; the outcome is in that line, not in the status. The run takes about four
minutes. Keep curl open until it ends: a run started this way lives as long as the request, so
interrupting curl stops it, and its row stays `running`.

Other answers have an empty body, or one line:

- `401`: the bearer token is missing or wrong;
- `404`: any other path or method, or every request while the Worker has no `LEGISLATION_RUN_SECRET`;
- `409`: a run, by hand or by the cron, is still `running` and started less than fifteen
  minutes ago; the line names it. The cron skips its morning in the same case. A row left
  `running` for longer was cut off and blocks nothing.

The secret is optional, and the deploy job only notes its absence. To set it, generate a value,
save it as the `LEGISLATION_RUN_SECRET` secret of the `production` environment, and redeploy
the Worker (rerun **CI** by hand, or push a change under `apps/legislation`):

```bash
openssl rand -hex 32
```

Keep the same value in your shell or password manager to call `/run`. A Worker secret outlives
the GitHub secret: to turn `/run` off again, delete both, the Worker's with
`pnpm --filter @ssm-usor/legislation exec wrangler secret delete LEGISLATION_RUN_SECRET`.

To run the check from a laptop instead, run `pnpm legislation:check`
([local development](local-development.md#legislation-check)); it does the same work and logs
its run in the same table.

### The fix workflow

`.github/workflows/legislation-fix.yml` (**Legislation fix**) answers production's open legal
changes every day at 04:30 UTC, an hour after production's check, and when started by hand from
`main` ([ADR 017](architecture/adr-017-legislation-monitoring.md)). It runs
`pnpm legislation:fix` in the `production` environment. For a change whose quoted text differs,
the engine's `replace-quote` applies the law's old words → new words to each quoting template
and its copies, only where the template still holds the old words. When every quote took the
change, it regenerates `citations.json`, writes the manifest change
`{ kind: 'legal', note, resolves: { act, consolidatedOn } }`, asks the model for the note and
for a reading of the template's own sentences that restate the rule (listed in the pull
request, never applied), commits on the branch `legislation/<act>-<consolidated on>` and opens
a pull request labelled `legislation`. An act with several open forms gets one pull request,
for the newest form whose quote differs: the check compared it with the verified form, so its
change covers the older forms, which its manifest change resolves as well. A model or gateway
failure leaves a plain note and no reading, and the pull request says so. A quote the tool
cannot change or that holds none of what changed, a passage the check could not compare, a
note that does not fit beside the template's change pending since the last release, and a
change whose outcome is "needs review" get an issue with the same label instead. Each is posted
to `#legislatie-prod` with the replacement of our text as a diff and the link. A change whose
pull request is open or merged, whose issue is open, or that a manifest already resolves
(merged, waiting for a release), is skipped. One whose pull request was closed unmerged, or
whose issue was closed, is skipped too, and named every Monday in `#legislatie-prod` while it
stays open. Merging is the sign-off; the deploy after it registers the new versions, which
resolves the change in each environment ([data model](data-model.md#legislation)). The run also
posts the Worker's warning when no check succeeded in two days and the Worker's own failed run
did not already say so.

By hand, **Actions → Legislation fix → Run workflow** on `main` takes `dry_run`, which prints the
pull requests, issues and Discord messages in the log and opens, pushes and posts nothing, and
`change`, one act (`oug-195-2002`) or one form of it (`oug-195-2002-2026-11-06`). A change named
this way is answered again even when its pull request or issue was closed, on the branch
`legislation/<act>-<consolidated on>-2` (or the next free number) when the old one is taken. A
dry run still asks the model, which is paid, about a cent per change. From a laptop,
`pnpm legislation:fix --local --dry-run --no-model` does the same against the local stack
without the model, and `SUPABASE_URL` and `SUPABASE_SECRET_KEY` point it at a hosted one.

The pull request is opened, and its branch pushed, with the token of the GitHub App
`LEGISLATION_APP_CLIENT_ID`, because one opened with the workflow's own token starts no CI. The App is
installed on this repository only, with **Contents**, **Pull requests** and **Issues** read and
write; the token the workflow makes asks for contents and pull requests only. The checkout keeps
no credentials, and the App's token reaches git only for the calls to GitHub (the branch's
current commit and the push), through a credential helper that reads it from that call's
environment. The push replaces the change's branch only if it is still where the run saw it.
The workflow's own token, with `issues: write` and `pull-requests: read`, opens the issues,
creates the label and reads whether a pull request is open, merged or closed. Commits are the
App's, as `<app slug>[bot]`.

| Name                          | Kind                  | Value                                                                       |
| ----------------------------- | --------------------- | --------------------------------------------------------------------------- |
| `LEGISLATION_APP_CLIENT_ID`   | Repository variable   | The App's client id                                                         |
| `LEGISLATION_APP_PRIVATE_KEY` | Repository secret     | A private key of the App, the whole `.pem`                                  |
| `VITE_SUPABASE_URL`           | `production` variable | Production's Supabase URL, as the deploy uses it                            |
| `SUPABASE_SECRET_KEY`         | `production` secret   | Production's secret key: reads the changes and the run log                  |
| `DISCORD_LEGISLATION_WEBHOOK` | `production` secret   | Optional: without it nothing is posted                                      |
| `AI_GATEWAY_URL`              | Repository variable   | Optional, the [gateway](#ai-gateway-for-the-update-draft) the imports use   |
| `AI_GATEWAY_TOKEN`            | Repository secret     | Optional: without the pair the note is a plain sentence and nothing is read |

The model is the imports' reading model, GPT-6.1 Terra, at medium effort: one request per change,
which costs about a cent.

## Blog drafts

`.github/workflows/blog-draft.yml` (**Blog draft**) drafts one post of the blog every Monday at
05:00 UTC, and when started by hand from `main`
([ADR 047](architecture/adr-047-blog-and-drafting-pipeline.md)). It runs
`pnpm --filter @ssm-usor/blog draft` in the `production` environment: it takes the first entry of
`packages/blog/backlog.yaml` that has no post yet, reads the articles it cites through the
legislation relay, asks GPT-6.1 Sol for a fact sheet and the post, checks the post in code,
has Claude Sonnet 5.5 check every claim against the law's text, lets Sol revise once when a
claim is unsupported or wrong, then asks Claude Sonnet 5.5 whether a drawing would help the
reader. Most posts get none; otherwise it draws at most two as SVG, a wide one and one laid out
for phones, each placed after a paragraph it names, with an alt text and a caption. Code keeps
only plain drawing elements, renders each to a picture for Sonnet to fix once what overlaps or is
too small, and the reviewer checks the drawings' words against the law; a drawing that fails any
of it is dropped, never the run. Then Claude Haiku 5.5 finds a photo on Pixabay: it writes three
English search phrases, looks at the landscape results at least 1,200 px wide and picks one with
its Romanian alt text. Both steps also get the post's publish date, so a subject with a season,
such as heat and cold, gets a photo of the season the post goes out in. When Pixabay has no key, fails, finds nothing that wide or has nothing that
fits, the same phrases search Unsplash and Haiku picks once more among its photos; the pull
request then says why. It commits the post as `apps/marketing/src/content/blog/<slug>.md`, the
photo as `apps/marketing/src/assets/blog/posts/<slug>.jpg` and the drawings beside it as
`<slug>-<n>.svg` and `<slug>-<n>-narrow.svg`, on the branch `blog/<slug>`. The pull request,
labelled `blog`, carries the search preview, the drawings (or why there are none, and why any was
dropped), the photo with two runners-up, the review, the sources and the run's cost, and opens as
a draft when anything is still flagged; a dropped drawing flags nothing. A missing photo flags
nothing: without either key, or when neither source has a photo that fits, the post goes out
without one, the site draws its topic instead, and the pull request starts with „Fără fotografie”
and the reason from each source.
A scheduled run skips while a `blog` pull request is open. By hand it takes `slug`, one backlog
entry, and `dry_run`, which drafts and prints the pull request and the Discord message but
pushes, opens and posts nothing; both are paid, $0.18 to about $0.45 a post by the number of articles it
rests on, and about $0.15 more for each drawing. The run's files (the law
text, the fact sheet, every answer and review) are kept as the run's `blog-draft` artifact.

| Name                              | Kind                | Value                                                                                                              |
| --------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `LEGISLATION_APP_CLIENT_ID`       | Repository variable | The legislation App's client id, which opens the pull request so that CI runs on it                                |
| `LEGISLATION_APP_PRIVATE_KEY`     | Repository secret   | Its private key                                                                                                    |
| `AI_GATEWAY_URL`                  | Repository variable | The [gateway](#ai-gateway-for-the-update-draft)                                                                    |
| `AI_GATEWAY_TOKEN`                | Repository secret   | Its token                                                                                                          |
| `LEGISLATION_RELAY_CLIENT_ID`     | `non-prod` secret   | The relay's Access service token, as for the [Worker](#legislation-worker)                                         |
| `LEGISLATION_RELAY_CLIENT_SECRET` | `non-prod` secret   | Its secret                                                                                                         |
| `DISCORD_BLOG_WEBHOOK`            | `non-prod` secret   | Optional: the `blog-non-prod` channel's webhook, for a new draft or an empty backlog; without it nothing is posted |
| `PIXABAY_API_KEY`                 | `non-prod` secret   | Optional: the Pixabay API key, the first source searched for a photo                                               |
| `UNSPLASH_ACCESS_KEY`             | `non-prod` secret   | Optional: the Unsplash Access Key, searched when Pixabay gives no photo                                            |

The relay's address is written in the workflow, as in the Worker's `wrangler.jsonc`. On a
laptop the same command reads the portal directly, which answers home networks:
`node --env-file=<file with AI_GATEWAY_URL and AI_GATEWAY_TOKEN> --import tsx scripts/cli.ts
draft --slug <slug> --no-pr --out <folder>` from `packages/blog` writes the post and the run's
files to the folder and touches neither git nor GitHub. `review <draft.md> --slug <slug>` reads
the law and reviews a draft written elsewhere, without the writer.

`pnpm --filter @ssm-usor/blog draw <post.md>` runs the drawing step on a post already written:
it reads the acts its front matter cites, as `review` does, replaces the post's drawings (or
removes them when Sonnet draws none) and writes the SVGs beside its photo; commit them with the
post. `--dry-run --out <folder>` writes the drawings, their pictures and the changed post to the
folder instead. A run costs about $0.15 a drawing.

`.github/workflows/blog-date.yml` (**Blog date**) runs shortly after midnight in `Europe/Bucharest`
(at 21:05 and 22:05 UTC to cover both EEST and EET) and when started by hand from `main`. For each
open `blog` pull request opened by the legislation App whose newly added post has a `published`
date different from today (Bucharest time), it rewrites `published` with
`pnpm --filter @ssm-usor/blog date <post.md>` and pushes one commit as the legislation App so that
the post goes live dated the day it is merged. Human pull requests with the `blog` label keep their
chosen date, and launch posts already on `main` are never touched. By hand,
`pnpm --filter @ssm-usor/blog date <post.md> [--date YYYY-MM-DD]` updates `published` in place while
keeping every other byte of the front matter.

The Pixabay key is free with a Pixabay account, on <https://pixabay.com/api/docs/>; the API
allows 100 requests a minute, and a post makes about four. Photos are downloaded and served from
the site with their author's credit, as Pixabay's terms ask: never linked from Pixabay.

The Unsplash key is the Access Key of an application created at
<https://unsplash.com/oauth/applications> with an Unsplash account. The demo tier, 50 requests an
hour, is enough: a post that falls back to Unsplash makes three. Unsplash+ photos, which are paid,
are left out. Its photos are downloaded and served from the site like Pixabay's, with „Foto:
<author> / Unsplash”, the site's name linked to the photo's page. That is Mircea's choice and goes against
Unsplash's API guidelines, which ask apps to show its images from its own servers and to report
each download; Unsplash may revoke the key for it, and the pipeline then goes on with Pixabay
alone ([ADR 047](architecture/adr-047-blog-and-drafting-pipeline.md), step 9).

`pnpm --filter @ssm-usor/blog photo <post.md>` adds or replaces the photo of a post already
written, with the same search and fallback (it needs a photo key and the gateway);
`--provider unsplash` (or `pixabay`) searches that source alone. `--pick <id>` takes that Pixabay
photo instead, as a pull request's runners-up suggest; `--pick pixabay:<id>` is the same, and
`--pick unsplash:<id>` takes an Unsplash photo, by the id a pull request's runners-up show.
The pull request's swap command names the source. `--file <path or https URL> --credit "<author>"
--source <photo page>` takes one found by hand (JPEG, PNG or WebP, kept as it is). Either way `--alt "<text>"`
gives the alt text; without it Haiku writes it from the image. The photo is saved as
`apps/marketing/src/assets/blog/posts/<slug>.<jpg|png|webp>`, replacing one of the slug's with
another extension, and its `image` is written into the front matter; commit both.

## Blog posts without a release

A merged blog post reaches production without a release when nothing else of the marketing site
has changed since what production runs
([ADR 047](architecture/adr-047-blog-and-drafting-pipeline.md#publishing-without-a-release)).
Two workflows do it:

- **Blog publish** (`.github/workflows/blog-publish.yml`) runs after every successful **Deploy
  non-prod** on `main`, so production only gets a commit non-prod has run. It finds the commit
  production's marketing site runs: the later of the last successful **Deploy production** run's
  release and the last **Blog deploy** run that deployed the marketing site. A run that failed,
  or that deployed nothing, does not count. It then compares that commit with the new one under
  the `marketing` filter of `.github/filters.yml`, its shared and contract parts included:
  - **No file differs under `apps/marketing/src/content/blog/` (the posts) or
    `apps/marketing/src/assets/blog/posts/` (their photos and drawings):** nothing happens.
  - **Only files under them differ:** it starts **Blog deploy** for the commit.
  - **Anything else under the filter differs too:** the posts wait for the next release, which
    deploys them with everything else. Discord says so once, for the merge that brought the
    post. The filter also holds `pnpm-lock.yaml` and `.github/workflows/deploy-environment.yml`, so a dependency
    bump or a deployment workflow change merged since the last release holds every post back until the
    next one.
  - **A Deploy production run is in progress or waiting for approval:** the posts wait, and go
    out with the release if it includes them, or with the next merge after it.
- **Blog deploy** (`.github/workflows/blog-deploy.yml`) runs one at a time and checks again before
  it deploys, against what the run before it left. It runs `deploy-environment.yml` for
  production with `only: marketing` and `skip-checks: true`: the marketing build and marketing
  Worker alone (validation and tests already passed in **Deploy non-prod**). Then it sends the
  new, changed and removed posts' addresses and `/blog/` to IndexNow, and posts their titles and
  links to Discord. A failure of either is a warning; the posts are live by then.

When posts or marketing pages go out inside a **Deploy production** release instead, its
**Announce the blog posts** job runs after the release succeeds if the release deployed the
marketing site. It uses the same script and compares the released commit with the same previous
marketing deployment (the later of the last successful release and the last **Blog deploy** that
deployed it), so posts already live are not announced again. When non-blog marketing pages
changed, it reads the live sitemap and sends all marketing addresses (plus any removed blog
addresses) to IndexNow; when only blog posts changed, it sends the changed posts and `/blog/`.
Discord receives the live notice only when blog posts changed; as in **Blog deploy**, a failure
of either warns and never fails the release. To ping IndexNow with the full live sitemap by hand,
run `node --import tsx scripts/blog-publish.ts indexnow` from `apps/marketing`.

By hand, **Actions → Blog publish → Run workflow** on `main` checks the latest commit non-prod
has run. With `dry_run` it prints the decision, the commit it compared with and the addresses,
and starts and posts nothing. The script is `apps/marketing/scripts/blog-publish.ts`.

| Name                   | Kind                                | Value                                                                                                                                       |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_BLOG_WEBHOOK` | `production` and `non-prod` secrets | Optional: `blog-prod` in production says a post is live; `blog-non-prod` in non-prod says posts wait for a release; without it, only logged |

IndexNow needs no secret. Its key is the name and the content of the file in
`apps/marketing/public/`, served at `https://ssmusor.ro/<key>.txt`, and is public by design.
Bing and Yandex read the address the same day; Google does not take part and reads the sitemap.

**Rolling back:** deploying an earlier release again with **Deploy production** also takes the
marketing site back to that release. Posts published after it disappear until the next blog
deploy or release; the next merge to `main` publishes them again when nothing else of the
marketing site differs from the release rolled back to, which after a rollback is rare. A
release started after Blog publish decided, and deployed after Blog deploy, can do the same if
its commit is older than the post: the post is back with the next merge.

## Blog news scan

`.github/workflows/blog-news.yml` (**Blog news**) reads the week's news for the blog's
„Noutăți” topic every Friday at 06:00 UTC, and when started by hand from `main`
([ADR 047](architecture/adr-047-blog-and-drafting-pipeline.md)).
It runs `pnpm --filter @ssm-usor/blog news` in the `production` environment. The sources are a
fixed list in `packages/blog/src/news/sources.ts`, in the ADR's order of trust:

1. production's legal changes seen by the legislation monitor;
2. the labour ministry's consultations (transparență decizională), with the documents each one
   links;
3. the bills before the Senate and the Chamber of Deputies whose title names Legea 319/2006,
   Legea 307/2006, H.G. 1425/2006 or those laws by name, dated by their latest step;
4. the press releases of Inspecția Muncii, of the 29 inspectorates whose sites share the
   `/ro/articole/` page, and of IGSU;
5. a few Google News searches in Romanian, kept in the same file, without the articles of the
   foreign publishers it lists.

It keeps the items dated in the last eight days, today included, and drops the copies of an item
by its link and its title. Claude Haiku 5.5 says which matter to an external service and why, in
batches of 25; the monitor's changes are shown without asking it. The digest goes to the blog's
Discord channel: each item that matters with its link, date, source, reason and official
document, the sources that failed or were skipped, and the run's cost, a few tenths of a cent.
A source that fails never stops the run. Nothing joins the backlog on its own. By hand it takes
`dry_run`, which prints the digest and posts nothing.

| Name                              | Kind                | Value                                                                                   |
| --------------------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `AI_GATEWAY_URL`                  | Repository variable | The [gateway](#ai-gateway-for-the-update-draft)                                         |
| `AI_GATEWAY_TOKEN`                | Repository secret   | Its token                                                                               |
| `VITE_SUPABASE_URL`               | `non-prod` variable | Non-prod's project, whose legal changes are read; its monitor runs the same daily check |
| `SUPABASE_SECRET_KEY`             | `non-prod` secret   | Its secret key                                                                          |
| `NEWS_RELAY_MMUNCII_ORIGIN`       | `non-prod` variable | Optional: the relay for `mmuncii.gov.ro`; without it the ministry is skipped            |
| `NEWS_RELAY_CDEP_ORIGIN`          | `non-prod` variable | Optional: the relay for `www.cdep.ro`; without it the Chamber is skipped                |
| `LEGISLATION_RELAY_CLIENT_ID`     | `non-prod` secret   | The relays' Access service token, as for the [Worker](#legislation-worker)              |
| `LEGISLATION_RELAY_CLIENT_SECRET` | `non-prod` secret   | Its secret                                                                              |
| `DISCORD_BLOG_WEBHOOK`            | `non-prod` secret   | Optional: the `blog-non-prod` channel's webhook; without it the digest is only printed  |

**The two relays** (since 9 December 2026, homelab pull request 119). The ministry and the
Chamber refuse GitHub's runners or time out there, so they are read through the home server, as
the law portal is: `https://mmuncii-relay.home-server.me` forwards to `https://mmuncii.gov.ro`
and `https://cdep-relay.home-server.me` to `https://www.cdep.ro`, behind the same Access
service token as the law portal's relay. The scan keeps the path and query and swaps only the
origin; the relays follow the sites' own redirects and answer 200, since the scan refuses a
redirect from a relay. Without a relay's variable its source is skipped with a line in the
digest.

On a laptop every source answers directly:
`node --env-file=<file with AI_GATEWAY_URL and AI_GATEWAY_TOKEN> --import tsx scripts/cli.ts
news --dry-run --direct` from `packages/blog` prints the copies it dropped, the digest and, under
it, the items left out with the model's reason, for tuning `prompts/news-classify.md`. `--direct` reads the ministry
and the Chamber without a relay; without `SUPABASE_URL` and `SUPABASE_SECRET_KEY` the monitor
is skipped. `--max-items <n>` asks the model about the first `n` items only.

## Local development and preview

For normal landing-page work, use Astro's development server for the fastest feedback loop:

```bash
nvm use
pnpm install
pnpm dev:marketing
```

To stop the Astro-managed dev and preview servers for the marketing workspace:

```bash
pnpm stop:marketing
# Check the dev server without stopping it:
pnpm --filter @ssm-usor/marketing exec astro dev status
```

This runs `astro dev stop` and `astro preview stop` in the marketing workspace. Astro uses
its own server lock files to identify the processes. Dev servers started with `--ignore-lock`
are not tracked by these commands.
Use Ctrl+C in the owning terminal for a Wrangler preview or the full `pnpm dev` session.

To build and serve through the Cloudflare Worker locally, run:

```bash
pnpm preview:marketing
```

This builds the Astro site and serves the Worker plus static assets at `https://localhost:8788`
using a local development certificate. The preview uses HTTPS to match the Worker's redirect
policy. It requires no credential file.

## Local Cloudflare authentication

Wrangler uses an interactive OAuth login on a developer machine:

```bash
pnpm --filter @ssm-usor/marketing exec wrangler login
pnpm --filter @ssm-usor/marketing exec wrangler whoami
```

The login is stored outside the repository. It is separate from the API token used by GitHub
Actions.

## Validate and deploy locally

Validate the Worker bundle and asset configuration without publishing anything:

```bash
pnpm --filter @ssm-usor/marketing build
pnpm --filter @ssm-usor/marketing deploy:dry-run
```

After Cloudflare authentication, build and deploy:

```bash
pnpm deploy:marketing
```

Useful operational commands:

```bash
pnpm --filter @ssm-usor/marketing exec wrangler tail
pnpm --filter @ssm-usor/marketing exec wrangler versions list
pnpm --filter @ssm-usor/marketing exec wrangler rollback
```

`wrangler dev` runs the Worker locally, `wrangler deploy` uploads a new Worker version and its static
assets, `wrangler tail` streams runtime logs, and the versions commands support inspection and
rollback.
