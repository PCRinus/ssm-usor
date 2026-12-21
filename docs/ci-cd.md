# CI and selective deployment

`.github/workflows/pull-request.yml` is what a pull request has to pass, and deploys nothing.
`.github/workflows/deploy-environment.yml` deploys one environment, `non-prod` or `production`
([ADR 025](architecture/adr-025-non-production-environment.md)): change selection, validation,
the build and every deployment job, with the GitHub environment, the wrangler environment and
the concurrency groups taken from its `environment` input. Two workflows call it.
`.github/workflows/deploy-non-prod.yml` (**Deploy non-prod**) deploys non-prod on every push to
`main` and when started by hand. `.github/workflows/deploy-production.yml` (**Deploy
production**) deploys production when started by hand from `main` (see [Releases](#releases)). The checks the pull request
and the deployment both run live once, in the composite action `.github/actions/validate`, so
they cannot drift apart.

**Wall time and setup decide the shape.** The repository is public, so GitHub-hosted runners
cost nothing; what a job costs is time. Every job pays its own checkout and install, about half
a minute, before it does anything, so work that is short beside that setup shares a job, while
work long enough to hold up the run gets a job of its own beside the others. Hence: few jobs,
the slow starts inside a job overlapped instead of queued, the tests beside validation instead
of after it, nothing run that has nothing to do, and no run that a newer run makes pointless. A
composite action shares steps inside one job. The reusable workflow adds no job of its own: its
jobs are the calling run's; only production adds one, the job that chooses the release.
A separate manual **Seed database** workflow seeds an environment's project on demand; see the
[application deployment guide](app-deployment.md#seed-the-hosted-project).
The daily legislation check is not a workflow: it is the cron trigger of the
`ssm-usor-legislation` Worker (`apps/legislation`), deployed like the mail Worker; non-prod's
copy runs half an hour after production's. A scheduled Action ran it at first and was dropped, because GitHub's scheduler delays
and skips runs where Cloudflare's fires on time.
The fix that follows a change is a workflow, `.github/workflows/legislation-fix.yml`
(**Legislation fix**), scheduled at 04:30 UTC and started by hand from `main`: it opens a pull
request or an issue for each of production's open legal changes, and its pull requests run this
CI like any other because the legislation GitHub App opens them. A late or skipped schedule only
delays a fix that waits for a review anyway. See the
[deployment guide](deployment.md#the-fix-workflow).
**Blog draft** (`.github/workflows/blog-draft.yml`) drafts a blog post every Monday and by hand,
and opens its pull request with the same App, so that this CI runs on it too. See the
[deployment guide](deployment.md#blog-drafts).
**Blog date** (`.github/workflows/blog-date.yml`) runs shortly after midnight Bucharest time and by
hand, setting `published` to today when it differs from today on newly added posts in open `blog`
pull requests opened by the same App, so a merged post goes live with its merge date. See the
[deployment guide](deployment.md#blog-drafts).
**Blog news** (`.github/workflows/blog-news.yml`) posts the week's news for the blog to Discord
every Friday and by hand; it opens nothing. See the
[deployment guide](deployment.md#blog-news-scan).

**ITM directory check** (`.github/workflows/itm-directory-check.yml`) runs Mondays at 05:30 UTC
and on demand. It checks that the 42 county inspectorates' websites and online event forms still
respond, and that the employer-login gates still behave as recorded. Findings go into the open
„Directorul ITM: date de verificat” issue with the `itm-directory` label. The non-prod legislation
Discord channel gets a message when the issue opens or the findings change. A clean run closes
the issue. Update the directory values by hand in `packages/contracts/src/itm-directory.ts`.

## Change selection

`scripts/select-affected.mjs` decides what each run has to validate, test, build, and deploy.
On pull requests it diffs `HEAD^1..HEAD` on GitHub's merge commit. A deployment compares its
commit with the last commit deployed to the same environment, so everything since the last
complete deployment there is in the comparison: non-prod with the commit of the last run of
`deploy-non-prod.yml` on `main` that succeeded (or, without one, the push before), production
with the release the last successful run of `deploy-production.yml` deployed (or, without one,
everything). A run started by hand skips the comparison and selects everything (see below). The
workflow itself is not path-filtered, so **Validate repository** remains available as a required
PR check, including on documentation-only changes.

The selector reads the workspace dependency graph from `apps/*/package.json` and
`packages/*/package.json`, and keeps the rules simple and conservative:

- **Small-app contract isolation:** `packages/contracts/src/**` deploys `api`, `app`, `portal`,
  `admin`, and `legislation`, while `pdf`, `mail`, `sms`, and `marketing` only deploy when their
  own contract files change. Unit tests never narrow this edge — every package that depends on
  `@ssm-usor/contracts` runs its tests.
- **`packages/document-engine/**` and `packages/ui/**`:** narrow deploy edges keep
  `document-engine` worker logic from redeploying the SPA/admin unless their entrypoints change,
  and keep `packages/ui` from leaking through `packages/evacuation-plan` into `api` or
  `marketing`.
- **Tests, E2E suites, and docs:** unit-test and PR flow-only edits run the relevant test suites
  without triggering deployments (hosted E2E specs still select their app so hosted verification
  runs); documentation-only changes run lint and formatting and skip tests and builds.
- **Database and templates:** `supabase/migrations/**` selects database migrations, local DB
  checks, and API tests without forcing `supabase config push` (and selects template registration
  only when the migration touches template registry/storage objects or cannot be diffed);
  `supabase/config.toml` selects hosted config push; `supabase/tests/**` selects local DB checks
  only; `packages/document-engine/templates/**` and `apps/api/scripts/**/register-templates.ts`
  select template registration separately from unrelated API changes.
- **Lockfile and shared root config:** `pnpm-lock.yaml`, root config files, and deployment
  workflow/action files select all targets conservatively; `.turbo` cache fallback keys still
  reuse cached builds and tests for untouched packages.
- **`.github/filters.yml`:** kept for `apps/marketing/scripts/blog-publish.ts`, which uses its
  `marketing` path list to decide whether a merged blog post can go out without a full release.

| Changed files                                                                                                                                            | Build/deployment targets                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `apps/marketing/**`                                                                                                                                      | Marketing                                                                  |
| `apps/help/**`                                                                                                                                           | Help site                                                                  |
| `apps/app/**`, `packages/help-topics/**`                                                                                                                 | SPA                                                                        |
| `apps/portal/**`                                                                                                                                         | Portal                                                                     |
| `apps/admin/**`                                                                                                                                          | Admin app ([guide](admin.md))                                              |
| `packages/api-http/**`, `packages/spa-runtime/**`, `packages/ui/**`                                                                                      | SPA, portal and admin app                                                  |
| `packages/observability/**`                                                                                                                              | SPA and portal                                                             |
| `apps/api/**` (runtime files and hosted E2E; excluding unit tests and `scripts/**`)                                                                      | API (and local DB checks)                                                  |
| `apps/api/scripts/**/register-templates.ts`, `packages/document-engine/templates/**`                                                                     | Template registration                                                      |
| `apps/mail/**`, `packages/contracts/src/{mail,romanian}.ts`                                                                                              | Mail Worker                                                                |
| `apps/sms/**`, `packages/contracts/src/{sms,romanian}.ts`                                                                                                | SMS Worker ([guide](sms.md))                                               |
| `apps/pdf/**`, `packages/contracts/src/{index,pdf,signer*,extractor*}.ts`                                                                                | PDF Worker and its container images ([guide](pdf.md))                      |
| `apps/database-backup/**`                                                                                                                                | [Restore drill](database-backup.md) only                                   |
| `apps/legislation/**`, `packages/legislation/**`, `packages/document-engine/**` (runtime)                                                                | Legislation Worker (and API for `document-engine`)                         |
| `packages/document-engine/src/token-diff.ts`, `src/signing.ts`, `tools/import/signing.ro.json`                                                           | SPA (and admin app for `token-diff.ts`)                                    |
| `packages/design-tokens/**`                                                                                                                              | SPA, portal, admin app, marketing and help site                            |
| `packages/contracts/src/**`                                                                                                                              | API, SPA, portal, admin, legislation (plus small workers above)            |
| `apps/api/openapi.json`, `orval.config.ts`                                                                                                               | API (for `openapi.json`), SPA and portal                                   |
| `supabase/migrations/**`                                                                                                                                 | Database migrations, local DB checks, API tests (and templates if matched) |
| `supabase/config.toml`                                                                                                                                   | Hosted Supabase auth/project config push                                   |
| `supabase/tests/**`                                                                                                                                      | Local DB checks only (no hosted deploy)                                    |
| Root `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.nvmrc`, `tsconfig.base.json`, `turbo.json`, `patches/**`, shared deploy workflow/actions | All of them                                                                |
| Root documentation, lint/format configuration, unit-test-only or other files with no runtime impact                                                      | No deployment; relevant checks/tests still run                             |

Add shared build inputs to both `scripts/lib/select-affected.mjs` and Turbo's cache inputs when
introducing them (`turbo.json` excludes snapshots, `fixtures/`, and `README.md` from `typecheck`,
and packages whose `build` genuinely ignores tests and fixtures—the compiled `tsconfig.build.json`
libraries and the Astro sites—exclude them in their own `turbo.json`, while SPAs and `tsc --noEmit`
packages keep their full inputs). Generated API files must still be committed and pass
`pnpm check:generated`.

## Validation, builds, and artifacts

Generated-code checks, lint, and type checks run once per revision in **Validate repository**
(`.github/actions/validate`). Inside that job:

- **ESLint and Prettier** run in parallel with `--cache --cache-strategy content` persisted in
  `.cache/lint`, so unchanged files are skipped across runs.
- **`pnpm check:generated`** runs independent generators in parallel (deferring `portal-i18n`
  until `routes` finishes when both are selected) and supports `--only=...` so PR and deploy
  runs only run generators whose inputs changed (`help-topics` always runs on code changes to
  verify tracked article sources).
- **`pnpm typecheck`** runs through Turborepo with `.turbo` caching so unchanged packages replay
  from cache.
- When `database_checks` is selected (migrations, `supabase/config.toml`, `supabase/tests/**`,
  or `apps/api` runtime), validation also starts a local Supabase database in Docker in the
  background at the top of the job, applies every migration from scratch, runs the pgTAP policy
  tests, and fails if `apps/api/src/database.types.ts` no longer matches the schema.
- On PRs, selected applications are also built and packaged with Wrangler's dry run, without
  access to any environment or publishing, once for each environment in `wrangler.jsonc`
  (production at the top level, then `non-prod`), so a mistake in either fails before the merge.
  Apps that emit build assets (`app`, `portal`, `admin`, `marketing`, `help`) run `turbo run build`
  first, while Worker-only apps (`api`, `mail`, `sms`, `pdf`, `legislation`) skip the duplicate
  build because `pnpm typecheck` already ran their `tsc --noEmit` (plus `tsc --noEmit -p extractor`
  in `pdf`) along with every `^build` dependency; all selected apps then run
  `turbo run deploy:dry-run --only`.

Unit and integration tests run beside validation, split by blast radius so heavy suites run
in parallel and unaffected packages are skipped:

- **Test affected packages**: affected packages other than `apps/app` and `apps/api` (including
  `packages/document-engine`), run via Turborepo with `.turbo` caching.
- **Test SPA (1/2, 2/2)**: `apps/app` Vitest suite sharded 2-way (`--shard=1/2`, `--shard=2/2`).
- **Test API (1/2, 2/2)**: `apps/api` Vitest suite sharded 2-way (`--shard=1/2`, `--shard=2/2`).

A pull request that touches no code only has its formatting and lint checked, and skips the
tests. In a deployment, validation and the tests run only when something is selected to deploy
and `skip-checks` is not set. **Deploy production** and **Blog deploy** pass `skip-checks: true`
because both only ever deploy commits that **Deploy non-prod** has already validated and tested
on `main` (and **Deploy production**'s `Choose the release` uses a blobless clone,
`filter: blob:none`, to avoid downloading full blob history).

`pnpm check:generated` also regenerates the help topics (`packages/help-topics/src/topics.ts`)
from the articles' front matter, and the help site's build fails when a topic's anchor is not
on its page or when a topic id or source shows in the built pages or the search index ([ADR
028](architecture/adr-028-help-site.md)). On pull requests, **Validate repository** also
compares the changed files with every help article's `sources` and warns, in the job summary
and on the article, about each article whose source changed while it did not. That step never
fails the job.

The marketing site's build fails when an indexed page has no meta description, more than one, or
one outside 25 to 160 characters, the lengths Bing Webmaster Tools accepts.

It also fails when a page changed and its date in the sitemap did not. Search engines trust a
`lastmod` only while it is accurate, so `apps/marketing/src/lib/pageDates.json` keeps, for the home
page, the features, the prices and the free tools, the day the page last changed and a fingerprint
of its title, description, main text and links. After a change to one of them, also one that comes
from another package, such as a price, run `pnpm --filter @ssm-usor/marketing update:page-dates`
and commit the file: only the changed pages get today's date. For a conflict in that file, take
`main`'s copy with `git restore --source=origin/main -- apps/marketing/src/lib/pageDates.json`, run
it again and `git add` the file; `git checkout` would stage `main`'s copy, and the merge could go
on with it. The header, the footer, the styling, the structured data and the waitlist form do not
count. Posts take their own `updated` or `published` date, the blog's lists the date of their
newest post, and the legal pages the date they show, set in `src/components/site/legal.ts`.

In a deployment, one build job runs alongside validation and builds every selected
application with a single Turbo invocation, which keeps the builds off the critical path. Every
deployment job needs validation, the tests and the build, so nothing built is deployed unless
the other two also succeed; a build for a commit that fails them is wasted work, not a risk. A
deployment job whose `if:` starts with `!cancelled()` checks each of them by name, since it
would otherwise run after a failure. It builds with the environment's public
configuration, because the SPA, the portal and the marketing site carry it in their bundles: a
release builds again and never reuses non-prod's artifacts. The addresses come from the
environment's `API_URL`, `APP_URL`, `PORTAL_URL`, `MARKETING_URL` and `HELP_URL` variables, and
the build fails when one is not an `https://` address, since the marketing site would otherwise
fall back to production's and the SPA would lose its help links. The `VITE_*` and `PUBLIC_*`
values and the commit SHA and release tag embedded in the frontend footers are part of their Turbo build hashes,
so one environment's cached build never serves the other. Turbo builds workspace dependencies before the selected application; the
dry-run task depends on that build.

Each build uploads a `release-<application>-<environment>-<commit>` artifact, retained for seven
days. The artifact includes the Wrangler bundle and, for the frontends, the static `dist`
assets. Artifact-only deployment jobs (every app except `deploy-api`, which retains full
workspace setup for queue checks and Playwright API verification) download their matching
artifact and use `.github/actions/setup-wrangler` (cached standalone `wrangler` pinned to
`pnpm-lock.yaml`, symlinked to `$GITHUB_WORKSPACE/node_modules` without installing the workspace
monorepo) instead of `.github/actions/setup`. API, mail, PDF, legislation, marketing, help and
the admin app upload the already-bundled Worker with `--no-bundle`; SPA uploads the built static
assets. No deployment job runs lint, tests, application builds, or code generation again before
publishing. Template registration (`apps/api/scripts/lib/register-templates.ts`) runs with
bounded concurrency (8 in-flight templates) when `templates` is selected.

Every job that runs Wrangler gets `CLOUDFLARE_ENV` for the whole workflow: `non-prod`, or empty
for production, which is the top level of each `wrangler.jsonc`. It reaches every Wrangler
call, the `wrangler secret bulk` that `wrangler-action` runs before deploying included; a
`--env` flag in the action's `command` would not, and non-prod's secrets would land on
production's Worker. Deployed with `non-prod`, each Worker is named with a `-non-prod` suffix.

Database migrations deploy first when selected, from the environment's Supabase credentials. Mail, SMS, marketing and help deploy independently; the API waits for the mail and SMS
Workers when they are selected, because its service bindings need those Workers to exist. The mail deployment uploads
`RESEND_API_KEY` when the environment has it and warns when it does not; the SMS
deployment uploads the `TWILIO_ACCOUNT_SID` and `SMS_FROM` variables and the `TWILIO_AUTH_TOKEN` secret when all three are
there and warns when they are not. SPA-only changes skip API deployment. If API and
SPA both change, API deployment and its HTTP smoke tests must succeed before SPA deployment.
Before uploading, the API job looks up the `ssm-usor-regeneration`, `ssm-usor-import` and
`ssm-usor-import-dead-letter` queues
(with `-non-prod` after them in non-prod) the Worker sends to
and consumes, and creates the missing ones, because `wrangler deploy` refuses a binding to
a queue that does not exist; the deployment token needs **Queues → Edit** for that
([deployment guide](deployment.md#create-the-cloudflare-api-token)). The step can be repeated:
an existing queue is left as it is. The API job also uploads the repository's `AI_GATEWAY_URL`
variable and `AI_GATEWAY_TOKEN` secret to the Worker, as secrets, when they are set, for imports
from documents ([deployment guide](deployment.md#imports-from-documents)),
and the environment's `DISCORD_ALERTS_WEBHOOK` secret when it is set, for the imports' and the
sign-in limits' alerts ([deployment guide](deployment.md#discord-alerts-for-imports-and-sign-in-limits)), and `DISCORD_BILLING_WEBHOOK`
for the alerts on invoicing problems ([deployment guide](deployment.md#discord-alerts-for-invoicing));
without either the deployment warns and those alerts are skipped.
The legislation Worker deploys after the migrations, since its cron writes to a table they
create, with the environment's `VITE_SUPABASE_URL` as its `SUPABASE_URL` and `SUPABASE_SECRET_KEY`
as a secret, beside `LEGISLATION_RELAY_CLIENT_ID` and `LEGISLATION_RELAY_CLIENT_SECRET`, the Access
service token of the relay it reads the portal through
([deployment guide](deployment.md#legislation-worker)). Unlike the API, it fails when any of
them is missing: without the first two the cron could not even record that it ran, and
without the token the relay turns away every act. `LEGISLATION_RUN_SECRET`, the bearer token of the
[run by hand](deployment.md#running-the-check-by-hand), is uploaded when the environment has it;
without it the job only leaves a notice, and `POST /run` answers `404`. So is
`DISCORD_LEGISLATION_WEBHOOK`, for the [notices](deployment.md#discord-notices-for-legislation);
without it the job warns and nothing is posted. The job also sets `ENVIRONMENT`, which the
notices name.

When `supabase/config.toml` changes, a last job applies the file to the
environment's project with `supabase config push`, after the API, because the Send Email hook it declares
must not point at an endpoint that is not deployed yet, and after the SPA, the portal and the admin app, because
the CAPTCHA it turns on refuses a sign-in without the Turnstile token only the new pages send. Only properties the file declares are
written; `[remotes.production]` and `[remotes.non-prod]` hold the values that differ from the
local stack, and the CLI picks the block whose `project_id` is the project's. The push does not
ask for confirmation in CI, so the job prints `supabase config diff` first. It and the
migrations job refuse to run unless `SUPABASE_PROJECT_ID` is the `project_id` of the
`[remotes.<environment>]` block, so a project id set in the wrong GitHub environment cannot
reach the other environment's database. It needs
`SUPABASE_AUTH_HOOK_SECRET` and `SUPABASE_AUTH_SMS_HOOK_SECRET`, which the API deployment uploads
too, and `TURNSTILE_SECRET_KEY`, and so does the migrations job, whose `supabase link` reads the file. After the push it
sets through the Management API the two sign-in settings the file cannot hold: the texted
code's expiry and the cap of 300 auth emails an hour, which `config push` leaves unmanaged.

Selection compares with the last run that succeeded, so what a failed, cancelled or
superseded run carried is selected again by the next one, whatever that one touches. The database and configuration
deployments do nothing when there is nothing to apply, which is why workflow files select
them: the commit that fixes a broken workflow retries them. A job that waits for the API
treats a skipped API deployment as fine only when the API was not selected; selected and
skipped means something before it failed.
**Browser flow tests** run beside validation on pull requests only, split into independent
parallel jobs so each runs only the services it needs:

- **SPA browser flows (1/3, 2/3, 3/3)**: runs when the SPA, API, or database migrations/config
  change (or SPA flow files change), sharded 3-way across runners with local Supabase, the API
  served by Node with an in-memory mailer and SMS sender, a preview build of the SPA, and a
  local PDF converter container.
- **Portal browser flows**: runs when the portal, API, or database migrations/config change (or
  portal flow files change), with local Supabase and the portal preview build (no Gotenberg
  container or template seeding).
- **Convert templates and annexes**: runs only when `convert_templates` is selected (templates,
  document-engine conversion logic, or `apps/pdf`), starting Gotenberg alone without Supabase
  or Chromium.

They are not repeated after the merge: no deployment waits for them, and the pull request has
just run them. Inside each flow job, independent slow starts (Supabase containers, PDF
converter image, Playwright Chromium) overlap in the background.

Browser tests run in their own job, **Verify deployed SPA**, after the SPA deployment has
finished and been reported, and fail the workflow run if they fail. Because the SPA is already
deployed and the next automatic run compares against the last successful deploy, an exact revert
alone will see no app diff and skip redeploying the SPA — trigger **Deploy non-prod** manually,
or for production run **Deploy production** with an earlier release's tag, to redeploy everything.
They run against the environment just
deployed with a real account of its own (`E2E_EMAIL`), so they stay small. The login form needs a
Turnstile token that a browser on a runner is not given, so the account's session comes from a
magic link the Auth Admin API makes with `SUPABASE_SECRET_KEY`, which only that step receives; flows that create users or send email are tested against a
local stack on pull requests instead. The job caches the Chromium download by Playwright
version and installs only its system packages on a cache hit. API smoke-test failures block
an accompanying SPA release. The portal has the same pair of jobs, **Deploy portal** and
**Verify deployed portal** (still advisory), with only signed-out smoke checks and no secrets; it waits for the
API like the SPA and never for the SPA. **Deploy admin app** uploads the admin Worker's bundle
with the built pages as its assets, after the API, because `wrangler deploy` refuses its service
binding to the API's `Admin` entrypoint until a deployment of the API exports it; it has no
browser check, since every request needs Cloudflare Access ([admin app](admin.md)). There is no
check of the old live release before deployment.

## Releases

Actions → **Deploy production** → "Run workflow" on `main`, with the tag left empty, is a
release. The job **Choose the release** takes the newest commit on `main` that a run of
`deploy-non-prod.yml` succeeded for: production only receives what non-prod has run, and
because each non-prod run deploys whatever the runs before it left undeployed, that run's
success means non-prod held everything up to the commit. Commits merged after it are left for
the next release; the run's summary names the commit, its message, and how many newer commits
on `main` non-prod has not deployed yet. The tag is the date in Bucharest, `2026.10.23`, or
`2026.10.23.2` for a second release that day. A commit that already carries a release tag is
refused: there is nothing new to release, and deploying that release again is a run with its
tag.

The same job then assembles the release's **update**, what members read about it
([ADR 026](architecture/adr-026-updates-and-release-review.md)). It collects the pull requests
merged since the newest release in the commit's history, in merge order (a stack merged at once
is one merge commit that GitHub attributes to the bottom pull request, so the other members are
read through the stack), takes the
`## Actualizări` block of each one's description (`AGENTS.md` says what goes in it), and joins
them into one update. Claude Sonnet 5.5 at high effort drafts the headline and lead and combines
items that describe the same change. The input contains only numbered items from those blocks.
A pull request without a block contributes nothing to the member update.

The job calls Anthropic Messages directly with the repository secret `ANTHROPIC_API_KEY`
([deployment guide](deployment.md#anthropic-for-the-update-draft)). If the key is missing,
the call fails or the answer fails validation, the job keeps the original
items, derives a headline of at most 160 characters from the first item and leaves the lead empty.
The summary explains why. An invalid pull request block stops the run and identifies the pull
request and line to fix. Edit the description and run again.

The release body is the update, a horizontal rule, and GitHub's generated list of pull requests
for developers. Without any blocks, the job skips the model call and the list alone makes up
a **silent** release. The run's summary names the pull requests that contributed and those
skipped and shows the whole body. The release is created as a **draft**, visible to
the repository's writers only, with no tag yet, so nothing a member or a rollback could see
exists.

**Approve the update** then waits on the `release-approval` environment. GitHub notifies
Mircea; he reads the draft release, edits its body in GitHub's release editor where the wording
needs it, and approves under **Review deployments** on the run's page. **Publish the update**
reads the body again, checks its dialect, and fails the run before publishing anything if it is
broken, with each error's line; fix the draft's body and re-run the failed jobs, which reads it
again. Otherwise it publishes the
release, which creates the tag. **Record the update in non-prod** then writes the update to
non-prod's `releases` table, production is deployed with what changed since the release it runs,
and **Record the update in production** writes the same row to production's table once that
deployment has succeeded, so the table's migrations are there and members meet the update when
its release runs. Both write with the environment's `SUPABASE_SECRET_KEY`, by an upsert on the
tag; a silent release writes no row. The release is published with the run's own token, so it
starts no other workflow.

A rejection fails the run, and nothing is published or deployed; re-running its failed jobs
asks for the approval again. The draft stays until the next run, which deletes every draft named
like a release before creating its own from the pull requests, so edits made to a rejected draft
are lost with it. A second run
started while the first waits for approval does the same, so approving the first then fails
with its draft gone; approve the newer run instead.

The `release-approval` environment is configured by hand under Settings → Environments, with
Mircea as its required reviewer and self-review allowed, since he also starts the run. Its
protection is the whole gate: without a required reviewer, **Approve the update** runs at once
and the update is published unread. The `production` environment has no reviewers of its own,
so one approval covers the whole run.

A run started from any other branch or tag is refused before anything happens: a run uses the
workflow files of the ref it was started on, and production only runs `main`'s.

**Rolling back.** Run **Deploy production** with an earlier release's tag in `tag`. It creates
nothing and asks for no approval: it checks that the tag's commit is on `main` and that a run of
`deploy-non-prod.yml` succeeded for exactly that commit, then deploys everything of it to
production. Both record jobs rewrite the release's row from its published body; a body that no
longer parses fails its record job but never holds back the rollback. A release that failed
after publishing already has its tag, so a run without one refuses it; rerun its failed jobs,
or run with its tag. Migrations do not roll back: the database keeps the newer schema, so the
older code has to be compatible with it.

**A typo in a published update** is fixed on GitHub: edit the release's body, then run
**Deploy production** with its tag. That deploys the release again, everything of it, and
rewrites its row in both environments. The table is never edited by hand.

**A fix that cannot wait** is a merge to `main` and, once **Deploy non-prod** has run it, a
release. That release ships everything merged so far. If something merged and unreleased must
not reach production, revert it on `main` first.

Production's change selection compares with the release the last successful run of
`deploy-production.yml` deployed. A run's head commit cannot say which that was, since it is
`main` as it stood when the run was started, so the job that deploys carries the tag in its
name (`Production 2026.10.23 / …`) and the next release reads it from the run's jobs. Without
such a run, or when its tag is gone, everything is deployed.

The two workflows were renamed from `deploy.yml` and `release.yml` on 2026-10-23, and GitHub
keeps a workflow's runs under its file name, so neither finds an earlier run of its own. The
first push to deploy non-prod compares with the push before, the first release deploys
everything, and the first release needs a successful run of **Deploy non-prod**, which the
rename's own merge starts.

## Caching

`.github/actions/setup/action.yml` centralizes pnpm/Node setup and frozen-lockfile installation.
The existing pnpm dependency cache is retained. Validation, test, and build jobs also use
`actions/cache` for `.turbo`, with a build scope per environment (manual utility workflows such as
`seed.yml` and `stripe-setup.yml` leave `turbo-cache: false` and build the API's workspace packages
directly rather than risking a cross-scope cache restore). Artifact-only deployment jobs use
`.github/actions/setup-wrangler`, which caches the standalone `wrangler` binary keyed by its
version in `pnpm-lock.yaml` instead of restoring the full monorepo.

Cache keys separate operating system, Node major, lockfile, job scope, run, and retry attempt.
Restore prefixes permit reuse from earlier runs with the same lockfile, and fall back to
lockfile-independent prefixes for `.turbo` so a single dependency bump does not invalidate
unrelated workspace task hashes (`turbo.json` caps cache age at 7 days and size at 1 GB).
Validation also caches `.cache/lint` (ESLint and Prettier content-hashed caches) and both
validation and deploy builds cache `apps/marketing/node_modules/.astro/{assets,fonts}` so Astro
reuses Sharp-encoded marketing images across builds. Turbo decides which restored task results
are valid using its own input hashes: `typecheck` excludes snapshots, `fixtures/`, and `README.md`
(and tracks `scripts/lib/vitest-projects.d.mts`), `test` tracks `scripts/lib/vitest-projects.mjs`,
and compiled libraries plus Astro sites exclude test and fixture files from their own `build`
inputs so test-only edits do not invalidate `^build`. The root TypeScript configuration and Node
version file are global hash inputs. A missing or evicted cache only costs execution time;
deployment artifacts are required and cannot be substituted with arbitrary cached files.

## Concurrency and recovery

Runs of a deployment do not queue behind one another any more. Every concurrency group
carries the environment's name, so non-prod and production never wait for or cancel each
other. Validation and the
build each have a concurrency group that a newer run cancels: a run still validating has
deployed nothing, and the newer run carries its changes. Every deployment job has a group of
its own that is never cancelled, so nothing is interrupted halfway, the same thing is never
deployed twice at once, and GitHub keeps at most one run waiting per job. Three merges in a
row cost about one run instead of three. A pull request's newer push cancels its older run.

The last commit deployed to non-prod is taken to be the head of the last run of
`deploy-non-prod.yml` on `main` that succeeded, read from the Actions API by the job "Select affected applications";
when there is none, or its commit is gone, the push before is used instead. Merging several pull requests in a row
leaves one run alive, and that run now selects what the others would have deployed. A run
that failed stays the concern of whoever merged: the next push retries what it carried, which
is safe because every deployment here can be repeated, and may not be what is wanted when
the failure was the change itself.

**Deploying everything by hand.** Actions → Deploy non-prod → "Run workflow" on `main` runs the whole
sequence for non-prod with every application, the migrations, the configuration and the
templates selected, whatever changed. It is for an environment that was wiped, a rotated
secret, or a deployment that failed halfway and is easier to repeat whole. On any other
branch it deploys nothing. Actions → Deploy production → "Run workflow" with a release's tag
does the same for production, after the same checks as a release.

Otherwise, resolve deployment failures explicitly:

1. Fix the underlying problem and rerun the failed deployment job while its artifact is
   available. Successful jobs need not be rerun.
2. Check that the original commit is still the intended release: GitHub reruns use the
   original SHA, and rerunning an older deployment can overwrite a newer release.
3. If the artifact expired, rerun the whole workflow only when that commit is still intended;
   otherwise push a fix affecting the application so CI builds and deploys the current revision.
4. To roll back, use a known-good Worker version in Cloudflare. Keep API/SPA compatibility
   in mind when rolling back either independently.

GitHub processes queued runs by when they enter the queue, not by Git ancestry. Avoid
replaying old runs after newer releases. A later push does pick up what a failed or cancelled
run carried; check that it succeeded rather than assume it.
