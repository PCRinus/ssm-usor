# App foundation

The `@ssm-usor/app` workspace is a client-only React/Vite SPA with TanStack Router, TanStack Query, and Supabase
email/password authentication. Cloudflare serves the static build with SPA fallback routing.

## Local configuration

PostHog is optional locally. Add `VITE_POSTHOG_PROJECT_TOKEN` from a separate EU development
project to enable analytics, error tracking, session replay, and the Support widget for signed-in
members. Leave it absent to keep all PostHog code dormant. The API also needs
`POSTHOG_SUPPORT_SECRET_KEY` in `apps/api/.dev.vars` to sign the real user ID for Support; the
browser never receives this secret. The report button falls back to email if Support is not
configured or cannot load.

PostHog starts only for an authenticated member whose stored choices allow it
([ADR 056](architecture/adr-056-analytics-and-session-replay.md)). `usePostHogSession` reads them
from `/me` and hands them to the capture session both applications share
(`packages/observability/src/session.ts`). While they load, after a failed read, with both refused
and during impersonation, the SDK is not loaded, or stops where it runs already. A change in
**Setări → Confidențialitate** takes effect without a reload, both ways.

| Analytics | Replay | PostHog receives                                                                                                                                                                                                      |
| --------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| on        | on     | Page views, clicks and submits, named events, unhandled errors, web vitals and the masked recording, all under the account, with the person's properties and the organization as group `organization`                 |
| on        | off    | The same without the recording                                                                                                                                                                                        |
| off       | on     | The recording (`$snapshot`) under the account, with its request names and timings; a `$set` with the person's name and email, sent on each page load and when they change; and the request for the project's settings |
| off       | off    | Nothing                                                                                                                                                                                                               |

With either choice on, the tab's session storage holds PostHog's ids, the account id (and on the
portal the chosen participation), the person's and the organization's properties, the address the
session began at, and the SDK's settings. With
both off it holds nothing.

Events and recordings carry the account: the distinct id is the Supabase user id, set as identified
from the first event, so no anonymous id is merged into the person. The person has `name` and `email`
(PostHog names a person by `email` or `name`, not by `$email`), and with analytics on also `role`
and `organization_id`; events then carry the group `organization` too (its id, with its name as a
group property). The `$set` that creates and names the person leaves in one shape whatever the
choices: the token, the distinct id and those properties, nothing of the page. PostHog lists a
recording under the person whose distinct id it carries, and finds that person by email once the
`$set` has named them. With analytics on, PostHog's servers also keep on the person what they
derive from the events (browser, system, first and latest page as route templates), and withdrawing
analytics leaves on the person what was already set. A `$set` made with analytics, which holds the role and organization, goes
with the analytics grant, so a retry of it never leaves after analytics is withdrawn. PostHog's device and session ids are renewed at
sign-out, when both choices go off and when the account changes, so two accounts on one device are
never joined. `before_send` reduces every other address to its route (`/clienti/:id`, without query
or fragment), removes the page title and keeps the message only of errors the browser raises
itself.
A request that failed and waits for its retry is never sent once its choice was withdrawn or the
person changed, also when the choice is granted again meanwhile: each request carries the grant it
was made under. A request already on its way cannot be recalled. Web vitals are the exception to
turning on live: they start when PostHog's code first loads with analytics on, and their observers
cannot be removed, so after analytics was off, or on a page that loaded with the recording alone,
they wait for the next page load. The client fetches none of PostHog's optional scripts
(`disable_external_dependency_loading`), so a product switched on in the project's settings, console
logs for one, does not start by itself. The replay masks input values and element attributes, and
the text inside `Masked`, `maskPeople` or `replayMask`; inside `Shaped` or `replayShape` it keeps
the shape of the text, with every letter and digit replaced except in address words such as
`Strada`. Other text stays readable except for CNPs, emails and phone numbers. Three things a screen
shows therefore need one of the markers: a person's name, a search term it repeats, and the name of
an uploaded file, which often holds a person's name; only a file in a client's own folder, not in a
worker's, keeps its name readable. A field around which `replayShow` is set plays readable: it is
for the organization's own content, such as the text of an instruction, never for a person's data.
Network recording includes the route, method, status, and timing but excludes headers and bodies.

**Raportează o problemă** opens the Support chat whatever the choices. The chat runs on a PostHog
client of its own (`src/app/observability/support.ts`), loaded on the first report, or at start
while a conversation is open, so its answers reach the sidebar's badge. That client captures
nothing and sends the member's name, email and signed account id with the messages. Its widget
keeps the conversation's ids in `localStorage` until sign-out. It shares no session or device id
with the routine session, so a report carries no link to a recording, though both carry the account
id, under which the member's recordings can be found when they allowed them. A new report
also carries the full address of the page it was written on. Sign-out closes the conversation on
the device.

In each EU PostHog project, enable Error Tracking, Session Replay, and Support, and turn on
"Discard client IP data": PostHog's servers add the IP address to every event, the SDK has no option
against it. The setting does not stop the location PostHog looks up from the address; each event
asks for that itself (`$geoip_disable`). Enable the Support
widget for the app domain and set its greeting, button text, and new-ticket email notification in
the dashboard. Configure replay sampling to 100% for the pilot, and review product retention and
deletion settings before external users join. The floating PostHog launcher is hidden because the
sidebar report button opens the widget. PostHog changes to the widget DOM may require updating
the adapter in `src/app/observability/support.ts`.

Copy `apps/app/.env.example` to `apps/app/.env.local` and set the project's URL and
publishable key:

```dotenv
VITE_API_URL=http://localhost:8787
VITE_HELP_URL=http://localhost:4331
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

Find these values in the Supabase project **Connect** dialog (Project URL), and
**Settings → API Keys → Publishable key**. The existing project URL is
`https://xvhiwymggufbvjdfywjg.supabase.co`. The local `.env.local` was populated during initial
setup and moved with the workspace rename; new checkouts should copy the example.

Use a modern `sb_publishable_` key from Supabase's project settings. Every `VITE_*` value is public
and included in the browser bundle; never supply a secret or service-role key. `.env.local` is
ignored by Git. Restart Vite after changing configuration if it has not restarted automatically.

```bash
pnpm dev:app
```

Open `http://localhost:5173/`. An existing Supabase email/password user can sign in.
The [development admin guide](development-admin.md) documents the seeded account and how to
rerun the seed. Registration exists at `/inregistrare` but nothing links to it yet; the login
page shows a link only when built with `VITE_REGISTRATION_LINK=true`. Missing configuration produces an unavailable
screen instead of a broken form.

For deployment, supply the same public variables when **building** the SPA. Setting Worker
runtime variables alone cannot change an already-built static bundle. Turbo includes the public
variables and Vite production env files in the build cache key. A build without configuration
is allowed for CI and renders the unavailable screen until rebuilt with configuration.

## Build tooling

`vite.config.ts` runs three plugins in order: the TanStack Router plugin (file routes and the
generated route tree, with automatic per-route code splitting), Tailwind, and the React plugin
with the **React Compiler** babel plugin. The compiler memoizes components and hooks
automatically, so manual `useMemo`, `useCallback`, and `memo` are not needed for performance;
the `react-hooks` lint rules enforce the constraints the compiler relies on.

`@/` resolves to `src/` in `vite.config.ts`, `vitest.config.ts` and `tsconfig.json`. An import
that leaves its folder uses it (`@/components/replay`); an import within a folder stays relative
(`./client-form-schema`). There are no `index.ts` barrels: import the file. `vi.mock` takes the
same specifier the code imports.

The **TanStack devtools** (router and query panels) load lazily from the root route only when
Vite runs in development mode. The check is a build-time constant, so production bundles and
tests contain no devtools code. Open them from the floating trigger in the bottom-right corner of
`pnpm dev:app`.

## Source layout

`src/app/` holds the wiring and the shell: `App.tsx`, the router and runtime, the authenticated
shell, the public frame, route states and titles, and `observability/`. `src/features/` has one
folder per concept of the [glossary](../CONTEXT.md): `clients/` (leads, the legal
representative, workplaces and the document-details form included), `employees/` (the employee
picker other features use included), `training/` (the client's training program and responsible
persons; the trainings held are `trainings/`), `auth/` (login, onboarding and invitations), and so
on. `src/components/` is UI no feature owns,
`src/lib/` holds helpers and the `localities/` dataset, `src/api/` the HTTP adapter and the
generated client, and `src/routes/` the file routes. A route file declares the route and composes
a page from `features/`.

## Cloudflare deployment

`apps/app/wrangler.jsonc` defines the `ssm-usor-app` Worker, serves `dist`, and declares
`app.ssmusor.ro` as a custom domain. SPA fallback serves the app entry point for direct visits
to routes such as `/dashboard`. `html_handling: none` leaves URL handling to TanStack Router.

The custom domain takes effect on deployment; committing the config does not publish the app.
Cloudflare provisions its DNS record and certificate when the Worker is deployed to the account
with the active `ssmusor.ro` zone. Any existing conflicting DNS record must be resolved first.

The **CI** workflow automatically deploys affected applications on pushes to `main`. When
both API and SPA change, the API at `api.ssmusor.ro` is deployed and checked before the SPA.
SPA-only changes leave the API deployment untouched. The SPA build and API bindings use the
same public Supabase configuration. See the [application deployment guide](app-deployment.md) for the required
GitHub environment values, release steps, smoke checks, and recovery guidance.

For packaging validation without publishing, run `pnpm --filter @ssm-usor/app build` followed
by `pnpm --filter @ssm-usor/app deploy:dry-run`.

## Form conventions

Use React Hook Form with `@hookform/resolvers/zod` for forms. Zod schemas define validation and
inferred TypeScript values; React Hook Form owns registration, errors, focus, and submission state.
The login schema lives in `src/features/auth/login-schema.ts`, and `use-login-form.ts` keeps submission
behavior out of the page component. Validation errors are displayed next to their fields.
The client form follows the same split: `src/features/clients/client-form-schema.ts` validates string
form values in Romanian and converts them to the API request, and `use-client-form.ts` owns the
ANAF lookup, the create mutation, list invalidation, and the mapping of API errors (409 to the
CUI field, 400 issues to their fields, everything else to a form-level message).

Email is trimmed and validated. Passwords are required but preserved verbatim; login must not
apply new-account password-strength rules to existing credentials. Supabase still validates the
credentials on the server. UI-only schemas stay local; reusable API payload schemas belong in
`packages/contracts`, and Hono must independently validate incoming API requests. The SPA depends
on `@ssm-usor/contracts` for shared value helpers such as the county list and CUI checksum, not
for transport types, which come from the generated client.

## Help links

The app links to the members' help site ([ADR 028](architecture/adr-028-help-site.md)) through
the topics generated into `@ssm-usor/help-topics`, so a link to a topic no article lists fails
the typecheck. `src/lib/help.ts` builds every address from `VITE_HELP_URL`, which
defaults to the help dev server (`http://localhost:4331`) in development; a build without it
shows no help links, and the deployment refuses to build without the environment's `HELP_URL`.
Every link opens in the one tab named `ssm-usor-ajutor`, without `noopener`, so a second click
reuses the help tab, and sends `help_opened` to PostHog with the topic id (`home` for the site's
home); an article the search box finds by its title has no topic id and sends its `article` path
instead. A plain click opens the tab with `window.open` and focuses it, and the help site closes an
older tab of that name when a newer one loads, so a second app tab does not leave a second help
tab.

- `Field`'s `help` puts a "?" link after the label, named "Ajutor: <label>". It sits outside the
  label, so the label's click handling is unchanged, and adds one tab stop before the control.
- `errorHelp` on `Field`, or `help` on `FieldMessage`, ends the message with "De ce?" linking the
  topic of the rule it reports. The message itself still says what is wrong and how to fix it.
- `HelpLink` is the same link elsewhere: a "?" icon with a `label`, or inline text such as
  "Află mai mult" given as its children, beside a section heading, in a `Notice` or a dialog's
  description.
- The sidebar footer's "Ajutor" opens the help site's home.

When an area's articles land, its hints are reread. A hint keeps only what to type: a format, an
example, a unit, a limit. The why, the rule and its consequences go to the topic. The field gets
`help` only when the `help-articles` skill's rule for the "?" says so. A hint that only explains is
removed, and never before its topic exists.

## Routes and providers

Routes are file-based under `src/routes`; the TanStack Router Vite plugin generates
`src/routeTree.gen.ts` from them (also via `pnpm generate:routes`, which CI checks like the
API client). `src/app/router.ts` builds the router from that tree with the injected context.

| File                                                                                  | Route                                                  | Behavior                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes/index.tsx`                                                                    | `/`                                                    | Redirects to `/dashboard`, which checks the session.                                                                                                                                                       |
| `routes/autentificare.tsx`                                                            | `/autentificare`                                       | Email/password form; an existing session redirects to `/dashboard`.                                                                                                                                        |
| `routes/invitatie.tsx`                                                                | `/invitatie`                                           | Public. Where an invitation email lands: create an account, or join with an existing one.                                                                                                                  |
| `routes/parola-uitata.tsx`                                                            | `/parola-uitata`                                       | Public. Asks Supabase for a password reset email.                                                                                                                                                          |
| `routes/resetare-parola.tsx`                                                          | `/resetare-parola`                                     | Public. Where a password reset email lands: choose a new password.                                                                                                                                         |
| `routes/inregistrare.tsx`                                                             | `/inregistrare`                                        | Public and unlinked. Supabase's signup: email and password.                                                                                                                                                |
| `routes/confirmare-email.tsx`                                                         | `/confirmare-email`                                    | Public. Where a signup confirmation email lands; confirms on a button press.                                                                                                                               |
| `routes/configurare.tsx`                                                              | `/configurare`                                         | Signed in, outside the shell. An account without an organization creates one.                                                                                                                              |
| `routes/verificare-cod.tsx`                                                           | `/verificare-cod`                                      | Signed in at `aal1` with an authenticator: the code, then the page in `redirect`. See [Second factor](#second-factor).                                                                                     |
| `routes/_authenticated.tsx`                                                           | pathless                                               | Session guard and the app shell for every protected page.                                                                                                                                                  |
| `routes/_authenticated/dashboard.tsx`                                                 | `/dashboard`                                           | The Dashboard: what to do, the clients' trainings, the portfolio, and the contracts for owners.                                                                                                            |
| `routes/_authenticated/organizatie.tsx`                                               | `/organizatie`                                         | The organization's name, the caller's role as a tag, and the underline tabs over the open tab.                                                                                                             |
| `routes/_authenticated/organizatie/index.tsx`                                         | `/organizatie`                                         | Redirects to the team.                                                                                                                                                                                     |
| `routes/_authenticated/organizatie/echipa.tsx`                                        | `/organizatie/echipa`                                  | One table of the members for everyone; invitations, activity, the invite dialog and the row menus for owners.                                                                                              |
| `routes/_authenticated/organizatie/date-firma.tsx`                                    | `/organizatie/date-firma`                              | "Date firmă": what documents print about the provider as a company. Owners edit.                                                                                                                           |
| `routes/_authenticated/organizatie/abilitari.tsx`                                     | `/organizatie/abilitari`                               | "Abilitări": the certificate of authorization, the fire-safety technician and their authorization. Owners edit.                                                                                            |
| `routes/_authenticated/clienti.tsx`                                                   | pathless                                               | Clients section layout carrying the tab title.                                                                                                                                                             |
| `routes/_authenticated/clienti/index.tsx`                                             | `/clienti`                                             | Protected, paginated and sortable list of the organization's active clients.                                                                                                                               |
| `routes/_authenticated/clienti/nou.tsx`                                               | `/clienti/nou`                                         | Protected form that creates a client, with ANAF prefill by CUI.                                                                                                                                            |
| `routes/_authenticated/clienti/import/$importId.tsx`                                  | `/clienti/import/:importId`                            | Layout of an import from documents (ADR 030) carrying the tab title "Import din documente".                                                                                                                |
| `routes/_authenticated/clienti/import/$importId/index.tsx`                            | `/clienti/import/:importId`                            | The import: its steps and files while it runs, the review hub once the proposal is ready.                                                                                                                  |
| `routes/_authenticated/clienti/import/$importId/fisiere.tsx`                          | `/clienti/import/:importId/fisiere`                    | "Fișierele importului": the files by what the reading made of them, from the review.                                                                                                                       |
| `routes/_authenticated/clienti/import/$importId/$section.tsx`                         | `/clienti/import/:importId/:section`                   | One section of the review; the loader names the browser tab after it.                                                                                                                                      |
| `routes/_authenticated/clienti/import/$importId/instructiuni/$domain.tsx`             | `/clienti/import/:importId/instructiuni/:domain`       | A library task of the import, IPSSM (`ssm`) or IPSU (`su`) (ADR 034); the loader names the browser tab after it.                                                                                           |
| `routes/_authenticated/clienti/import/$importId/evaluari-de-risc.tsx`                 | `/clienti/import/:importId/evaluari-de-risc`           | The import's risk evaluations task (ADR 036): one card per sheet of the pack, confirmed after the client.                                                                                                  |
| `routes/_authenticated/clienti/$clientId.tsx`                                         | `/clienti/:id`                                         | Client layout: loads the client through `GET /clients/{clientId}`, shows its summary card and section tabs, returns the tab title from its loader.                                                         |
| `routes/_authenticated/clienti/$clientId/index.tsx`                                   | `/clienti/:id`                                         | Redirects to the details.                                                                                                                                                                                  |
| `routes/_authenticated/clienti/$clientId/detalii.tsx`                                 | `/clienti/:id/detalii`                                 | "Detalii": a waiting import as a task, then panels for the company and its people, the workplaces and the owners' notes for an owner, and the client's other confirmed imports.                            |
| `routes/_authenticated/clienti/$clientId/angajati.tsx`                                | pathless                                               | Employees section layout carrying the tab title.                                                                                                                                                           |
| `routes/_authenticated/clienti/$clientId/angajati/index.tsx`                          | `/clienti/:id/angajati`                                | The client's employees with a status filter, the state filters (`trainingState`, `testState`) and a text search (`q`) in the search params.                                                                |
| `routes/_authenticated/clienti/$clientId/angajati/nou.tsx`                            | `/clienti/:id/angajati/nou`                            | Form that adds an employee to the client.                                                                                                                                                                  |
| `routes/_authenticated/clienti/$clientId/angajati/import/$importId.tsx`               | `/clienti/:id/angajati/import/:importId`               | Layout of an employee import (ADR 032), full page, carrying the tab title "Lucrători din fișe" and the store its review saves through.                                                                     |
| `routes/_authenticated/clienti/$clientId/angajati/import/$importId/index.tsx`         | `/clienti/:id/angajati/import/:importId`               | The employee import: its steps and photographs while it runs, the people hub once it is ready.                                                                                                             |
| `routes/_authenticated/clienti/$clientId/angajati/import/$importId/$personId.tsx`     | `/clienti/:id/angajati/import/:importId/:personId`     | One person of the import, by the proposal's id; the loader names the browser tab after them.                                                                                                               |
| `routes/_authenticated/clienti/$clientId/posturi/index.tsx`                           | `/clienti/:id/posturi`                                 | The client's job positions (ADR 006): the posts it employs people in, then the risk evaluations that are not of a position (ADR 015).                                                                      |
| `routes/_authenticated/clienti/$clientId/posturi/$jobPositionId.tsx`                  | `/clienti/:id/posturi/:jobPositionId`                  | Layout of one position, a full page: finds it in the client's list of positions and names the browser tab.                                                                                                 |
| `routes/_authenticated/clienti/$clientId/posturi/$jobPositionId/index.tsx`            | `/clienti/:id/posturi/:jobPositionId`                  | One position with its protective equipment (ADR 011), the instruction modules it applies (ADR 012) and its risk evaluation (ADR 015).                                                                      |
| `routes/_authenticated/clienti/$clientId/posturi/$jobPositionId/fisa-de-evaluare.tsx` | `/clienti/:id/posturi/:jobPositionId/fisa-de-evaluare` | The position's risk evaluation, read by the position; offers to start one while there is none.                                                                                                             |
| `routes/_authenticated/clienti/$clientId/posturi/fise-de-evaluare.$evaluationId.tsx`  | `/clienti/:id/posturi/fise-de-evaluare/:evaluationId`  | A risk evaluation that is not of a position, a full page: the sensitive groups, or one with a name. A position's evaluation found here redirects to its address under the position.                        |
| `routes/_authenticated/angajati/index.tsx`                                            | `/angajati`                                            | "Angajați" (ADR 021), the sidebar entry after "Clienți": every client's employees in one list, with the status, client and state filters, the text search and the sort in the search params.               |
| `routes/_authenticated/instructiuni.tsx`                                              | `/instructiuni`                                        | Layout of the instruction library (ADR 012), the sidebar entry "Instrucțiuni proprii" (ADR 034) between the clients and the organization.                                                                  |
| `routes/_authenticated/instructiuni/index.tsx`                                        | `/instructiuni`                                        | Opens the SSM tab, `/instructiuni/ssm`.                                                                                                                                                                    |
| `routes/_authenticated/instructiuni/_library.tsx`                                     | `/instructiuni/*`                                      | Pathless layout of the library: the title and one underline tab per domain over its list.                                                                                                                  |
| `routes/_authenticated/instructiuni/_library/ssm.tsx`                                 | `/instructiuni/ssm`                                    | The occupational safety modules by group, writing, correcting and archiving them.                                                                                                                          |
| `routes/_authenticated/instructiuni/_library/su.tsx`                                  | `/instructiuni/su`                                     | The fire-safety modules, the same list for the `su` domain.                                                                                                                                                |
| `routes/_authenticated/instructiuni/nou.tsx`                                          | `/instructiuni/nou`                                    | A new module's form, from "Scrie o instrucțiune": title, domain, category and an optional module to copy in the search; nothing stored before the first save.                                              |
| `routes/_authenticated/instructiuni/$moduleId.tsx`                                    | `/instructiuni/:moduleId`                              | One module's form; `?version=` a version a document annexed, and an archived module, as the annex prints in the Word viewer, only to read.                                                                 |
| `routes/_authenticated/evaluari-de-risc.tsx`                                          | `/evaluari-de-risc`                                    | Layout of the risk library (ADR 015, ADR 036), the sidebar entry "Evaluări de risc" after "Instrucțiuni proprii".                                                                                          |
| `routes/_authenticated/evaluari-de-risc/index.tsx`                                    | `/evaluari-de-risc`                                    | The library "Evaluări de risc": the evaluation profiles in pages, with counts, global level and "Folosită la"; "Evaluare nouă", tabs Active and Arhivate, renaming, archiving, deleting an unused one.     |
| `routes/_authenticated/evaluari-de-risc/$profileId.tsx`                               | `/evaluari-de-risc/:profileId`                         | One profile: its result, work system and factors, with the evaluation page's cards. Names the browser tab after the profile.                                                                               |
| `routes/_authenticated/teste.tsx`                                                     | `/teste`                                               | Layout of the question bank (ADR 024), the sidebar entry "Teste" after "Evaluări de risc".                                                                                                                 |
| `routes/_authenticated/teste/index.tsx`                                               | `/teste`                                               | Opens the SSM tab, `/teste/ssm`.                                                                                                                                                                           |
| `routes/_authenticated/teste/_bank.tsx`                                               | `/teste/*`                                             | Pathless layout of the bank: the title "Teste", the sitting rules and one underline tab per test over its list.                                                                                            |
| `routes/_authenticated/teste/_bank/ssm.tsx`                                           | `/teste/ssm`                                           | "SSM la angajare": the occupational safety hiring test.                                                                                                                                                    |
| `routes/_authenticated/teste/_bank/su-la-angajare.tsx`                                | `/teste/su-la-angajare`                                | "SU la angajare": the fire-safety hiring test.                                                                                                                                                             |
| `routes/_authenticated/teste/_bank/su-anual.tsx`                                      | `/teste/su-anual`                                      | "SU anual": the fire-safety annual test.                                                                                                                                                                   |
| `routes/_authenticated/legislatie.tsx`                                                | `/legislatie`                                          | Layout of "Legislație" (ADR 017): the title, the last check and four underline tabs.                                                                                                                       |
| `routes/_authenticated/legislatie/index.tsx`                                          | `/legislatie`                                          | Redirects to "Documente SSM de actualizat".                                                                                                                                                                |
| `routes/_authenticated/legislatie/documente.tsx`                                      | `/legislatie/documente`                                | Redirects to "Documente SSM de actualizat", the tab before the split by set.                                                                                                                               |
| `routes/_authenticated/legislatie/documente-ssm.tsx`                                  | `/legislatie/documente-ssm`                            | "Documente SSM de actualizat": the SSM documents behind, one table row per type, with regeneration.                                                                                                        |
| `routes/_authenticated/legislatie/documente-su.tsx`                                   | `/legislatie/documente-su`                             | "Documente SU de actualizat": the same for the SU set.                                                                                                                                                     |
| `routes/_authenticated/legislatie/modificari.tsx`                                     | `/legislatie/modificari`                               | "Modificări": the changes under review, then those applied in documents, 20 a page (`?page=`); an old `#modificare-<id>` link redirects to the change.                                                     |
| `routes/_authenticated/legislatie_.modificari.$changeId.tsx`                          | `/legislatie/modificari/:changeId`                     | One legal change on its own page, outside the Legislație tabs, with the back arrow.                                                                                                                        |
| `routes/_authenticated/legislatie/acte.tsx`                                           | `/legislatie/acte`                                     | "Acte urmărite": the watched acts, searched, filtered, sorted and paged in the browser, all in the search params.                                                                                          |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId_.editare.tsx`           | `/clienti/:id/angajati/:employeeId/editare`            | Corrects an employee in the form that adds one (`employee-form.tsx`). Full page; returns to the employee page. `?focus=commute-route` or `workplace` points at that field.                                 |
| `routes/_authenticated/clienti/$clientId/mijloace-de-aparare.tsx`                     | `/clienti/:id/mijloace-de-aparare`                     | "Mijloace PSI" (ADR 018): the fire-fighting equipment and installations of each active workplace, their other periodic checks, the building of each fixed space, and the dangerous substances.             |
| `routes/_authenticated/clienti/$clientId/instruire.tsx`                               | `/clienti/:id/instruire`                               | "Instruire și responsabili": the two training schedules and the responsible persons the generated documents print.                                                                                         |
| `routes/_authenticated/clienti/$clientId/instruiri-tinute.tsx`                        | `/clienti/:id/instruiri-tinute`                        | "Instruiri ținute" (ADR 021), the tab after "Instruire și responsabili": the client's trainings held, 25 to a page, with the domain, search, filters, sort, page and opened row kept in its search params. |
| `routes/_authenticated/clienti/$clientId/documente-ssm/index.tsx`                     | `/clienti/:id/documente-ssm`                           | "Documentație SSM", the client's generated SSM documentation: generating, downloading, regenerating, issuing.                                                                                              |
| `routes/_authenticated/clienti/$clientId/documente-ssm/$documentId.tsx`               | `/clienti/:id/documente-ssm/:documentId`               | One document in the in-app Word editor; a full page.                                                                                                                                                       |
| `routes/_authenticated/clienti/$clientId/documente-su/index.tsx`                      | `/clienti/:id/documente-su`                            | "Documentație SU", the client's fire-safety set (ADR 016): the same card, sections and actions as "Documentație SSM".                                                                                      |
| `routes/_authenticated/clienti/$clientId/documente-su/$documentId.tsx`                | `/clienti/:id/documente-su/:documentId`                | One fire-safety document in the in-app Word editor; a full page.                                                                                                                                           |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId.tsx`                    | `/clienti/:id/angajati/:employeeId`                    | Employee layout: loads the employee, names the browser tab, and shows the header and the tabs "Date", "Instruire SSM" and "Instruire PSI".                                                                 |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId/index.tsx`              | `/clienti/:id/angajati/:employeeId`                    | "Date": the employee record and files, the only page that can reveal the CNP.                                                                                                                              |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId/instruire/index.tsx`    | `/clienti/:id/angajati/:employeeId/instruire`          | Redirects to "Instruire SSM".                                                                                                                                                                              |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId/instruire/ssm.tsx`      | `/clienti/:id/angajati/:employeeId/instruire/ssm`      | "Instruire SSM" (ADR 021): the occupational safety state and records of the employee.                                                                                                                      |
| `routes/_authenticated/clienti/$clientId/angajati/$employeeId/instruire/su.tsx`       | `/clienti/:id/angajati/:employeeId/instruire/su`       | "Instruire PSI" (ADR 021): the fire-safety state and records of the employee.                                                                                                                              |
| `routes/_authenticated/clienti/$clientId/contract/index.tsx`                          | `/clienti/:id/contract`                                | "Contract", for owners: the client's service contract (ADR 007).                                                                                                                                           |
| `routes/_authenticated/clienti/$clientId/contract/editare.tsx`                        | `/clienti/:id/contract/editare`                        | The client's contract in the editor; a full page.                                                                                                                                                          |
| `routes/_authenticated/clienti/$clientId/alte-documente.tsx`                          | `/clienti/:id/alte-documente`                          | Layout of "Alte documente" carrying the tab title.                                                                                                                                                         |
| `routes/_authenticated/clienti/$clientId/alte-documente/index.tsx`                    | `/clienti/:id/alte-documente`                          | "Alte documente", the client's files (ADR 013): uploading, opening, downloading, renaming, deleting.                                                                                                       |
| `routes/_authenticated/clienti/$clientId/portal.tsx`                                  | `/clienti/:id/portal`                                  | "Portal", the last tab (ADR 022, ADR 023): who of the client signs in to the portal, the administrator and the employees, and the signatures the portal is waiting for.                                    |
| `routes/_authenticated/oferte/$leadId/contract.tsx`                                   | `/oferte/:id/contract`                                 | A lead's contract in the editor.                                                                                                                                                                           |
| `routes/_authenticated/oferte.tsx`                                                    | pathless                                               | Leads section layout carrying the tab title.                                                                                                                                                               |
| `routes/_authenticated/oferte/index.tsx`                                              | `/oferte`                                              | Owners' list of the organization's leads (ADR 007), active or archived.                                                                                                                                    |
| `routes/_authenticated/oferte/nou.tsx`                                                | `/oferte/nou`                                          | The client form, adding a lead.                                                                                                                                                                            |
| `routes/_authenticated/oferte/$leadId.tsx`                                            | pathless                                               | Loads the lead through `GET /clients/{clientId}`; a promoted one redirects to its client page.                                                                                                             |
| `routes/_authenticated/oferte/$leadId/index.tsx`                                      | `/oferte/:id`                                          | The lead: its company, contact, contract, files and the owners' notes, with "Modifică", archive and "Transformă în client" in the header.                                                                  |
| `routes/_authenticated/oferte/$leadId/editare.tsx`                                    | `/oferte/:id/editare`                                  | The client form, filled from the lead.                                                                                                                                                                     |
| `routes/__root.tsx`                                                                   | other paths                                            | Not-found screen with a link back to the start; route error screen.                                                                                                                                        |

A route whose browser tab title depends on data (the client name) returns `crumb` from its
loader instead of `staticData.title`; `app/page-title.tsx` reads either, and prefers the crumb,
so a route can keep a static title for when its loader has no name to give (the document page).

Each route file exports only `Route`: its params, search schema, guard, loader, and the
components it renders. The larger pages live in their features and read the route through
`getRouteApi('/route/id')`; importing `Route` into them would make a cycle. The router
plugin moves `component`, `errorComponent` and `notFoundComponent` into lazy chunks, but only
when the route file does not export them. `pendingComponent` is not split, so it lives in a file
of its own (`client-pending.tsx`): imported from the page's module, it would pull the whole page
into the first download. A route sets
`staticData.title` to name the browser tab. New protected pages go under
`routes/_authenticated`; the guard there awaits initial session restoration, avoiding a
premature redirect on browser refresh. The app also handles loading and session-initialization
errors. Login always navigates to `/dashboard`; arbitrary redirect query parameters are not used.

`src/app/app-runtime.ts` creates one QueryClient, auth store, and router per app instance. The query
client is both a React provider and typed router context, available for generated Orval query options
in route loaders. Pages call the generated hooks, such as `useGetMe`, with request configuration
from the router context. See the [API client guide](api-client.md) for generation and error handling.

## Authentication behavior

- The browser Supabase SDK signs in, persists the session, and refreshes tokens. URL token
  detection is disabled because this pass supports email/password only.
- `src/features/auth/auth-store.ts` builds on the session core in `@ssm-usor/spa-runtime/session`,
  shared with the portal and the admin app. The core subscribes to SDK auth events, including
  changes from other tabs, and avoids overwriting a newer event with an older initialization result.
- Account changes and sign-out clear query and mutation caches. Clearing queries cancels
  in-flight requests when the eventual HTTP adapter consumes their abort signals.
- Token refresh for the same account retains cached query data.
- Auth changes recheck route guards; signed-out users immediately stop seeing protected content.
- Logout uses Supabase's `local` scope to end the current session, leaving other device sessions
  alone. If logout fails, the app reports the failure without pretending the session ended.
- Login credentials are submitted directly through the SDK, not stored as TanStack mutation data.

These browser guards control navigation only. The [Hono API](api.md) independently verifies bearer
tokens for `/me`. Application permissions belong in API handlers as business routes are added;
being signed in does not itself make a user an administrator.
Business data and application roles will be added in later steps.

## Accepting an invitation

`/invitatie?token=…` is the second public route. It posts the token to
`/invitations/lookup`, which changes nothing, and then shows one of:

- a form for the name and a password when the address has no account. Submitting calls
  `/invitations/accept`, signs in with the password just typed, and opens the dashboard; if
  only that sign-in fails, the person lands on the login page with their new account.
- a prompt to sign in when the address has an account. The login page takes the token as
  `?invitation=` and returns here afterwards. It accepts a token only, never a URL, so it
  cannot be used to redirect elsewhere.
- an accept button when the signed-in account has the invited address, with a name field
  only if the account has no profile. It calls `/invitations/join` and opens `/organizatie`.
- a request to sign out when the signed-in account has another address.
- an explanation for an expired, revoked, already accepted, or unknown link.

The password rules are the shared ones described under Passwords below. The terms are shown as a notice with links, and the
version sent is `currentTermsVersion` from the contracts. The browser's default referrer
policy keeps the query string, and so the token, out of requests to other origins.

## Registration and onboarding

[ADR 004](architecture/adr-004-registration-and-onboarding.md). `/inregistrare` calls Supabase's
`signUp` and shows the same "check your email" for any address. Supabase hands the
confirmation to the API's Send Email hook, which links to `/confirmare-email?token_hash=…`. That
page confirms on its button, never on load, which signs the person in and opens `/configurare`.

An account is not yet a customer. The authenticated layout sends any account whose `/me` says
`membership: null` to `/configurare`, whether it just registered, was removed from an
organization, or has not accepted its invitation; the shell's pages all need an organization.
The page sits outside the shell and asks for the person's name, the organization's name, and
a checkbox accepting the terms and the data processing agreement on the organization's behalf.
It posts to `POST /organization` with `currentTermsVersion` and then opens the dashboard.
Open invitations for the account's address, from `GET /me/invitations`, are pointed out first,
without an accept button: the emailed link stays the only thing that accepts. The page also
offers to sign out.

## Passwords

Password reset is Supabase Auth's own recovery flow; the app adds no token handling of its
own. `/parola-uitata` calls `resetPasswordForEmail` and shows the same confirmation for any
address, so it cannot be used to find out who has an account. Supabase hands the email to
the API's Send Email hook (see the [API guide](api.md#supabase-auth-emails)), which links to
`/resetare-parola?token_hash=…`.

That page does nothing when opened. On submit it checks the password rules, then calls
`verifyOtp` with the token, which signs the person in, then `updateUser`, then signs other
devices out and opens the dashboard. Verifying only on submit keeps a mail scanner from
using the token up. The token works once, so a password Supabase rejects as too weak is
retried without verifying again. Supabase also refuses the current password; here that
counts as done, because the person is signed in with the password they asked for and a
distinct error would confirm a guess to whoever holds the link. An expired, used, or missing token leads to
a page that offers a new link.

Setări → Securitate changes the password of a signed-in user. It checks the current password
on an isolated non-persisting auth client before `updateUser`, so an unlocked screen is not
enough to take over the account and an active `aal2` session is never downgraded. There, a new
password equal to the current one is reported on the field.

## Second factor

Any member can enable, replace or disable a TOTP authenticator from Setări → Securitate (using
any password manager or authenticator app via QR code or manual secret key), and platform
admins enrol one in the admin app ([admin app](admin.md#the-member-app-and-the-second-factor)).
An enrolled account's session is `aal1` after a password, Google or a confirmation link, and
both the router (`/verificare-cod`, via `requireSecondFactor`) and the database/API
(`member_mfa_satisfied()`, raising `MFA01` / `403 aal2_required` on member routes while leaving
portal participation unaffected) require `aal2` before member data is read or changed.
`/verificare-cod` calls `mfa.challengeAndVerify` and opens the requested path inside the app. A
session Supabase no longer knows (401, 403, `session_not_found`) is told to sign in again, and a
session that ends on the page goes to `/autentificare`. After a recovery link,
`/resetare-parola` verifies the token, sends the session to the code, and on its return takes
the new password without the token, for the session the link signed in only. The tab keeps that
account's id in `sessionStorage` until the password is set or the session ends, so reloading the
code page does not lose it. In Setări → Securitate, replacing an active authenticator requires
a fresh code from the current one before generating a new secret, and turning it off requires a
fresh code in a confirmation dialog. Activating 2FA automatically generates 10 single-use
recovery codes (`POST /me/two-factor/recovery-codes`), stored hashed in `public.mfa_recovery_codes`
and shown once with copy/download actions; members can view how many remain (`GET /me/two-factor/recovery-codes`)
and regenerate the set at any time, and disabling 2FA clears unused codes (`DELETE /me/two-factor/recovery-codes`).
On `/verificare-cod`, a member who lost their authenticator can switch to **Folosește un cod de recuperare**,
submit a recovery code (`POST /me/two-factor/recover`, rate-limited at 5 failed attempts per 15 minutes),
which consumes the code, removes all TOTP factors and remaining recovery codes, sends a security notice email,
and refreshes the session straight into Setări → Securitate (or back to `/resetare-parola` when recovering
a forgotten password). Members who lost both their authenticator and recovery codes are directed to
`contact@ssmusor.ro` for an audited admin reset ([admin app](admin.md#a-lost-authenticator)). The password form asks for the code too; because checking
the current password does not replace the active `aal2` session, a wrong code is reported inline
on the field without leaving Settings or losing unsaved work underneath.

The rules live in `src/features/auth/password-schema.ts` and mirror `newPasswordSchema` in the
contracts and the policy in `supabase/config.toml`. The accept-invitation page uses the same
ones. `AuthClient` in `src/features/auth/auth-store.ts` lists the Supabase calls the app makes;
`PublicFrame` and `PasswordInput` are shared by the pages outside the shell, login included.
In `src/app/public-frame.tsx`, `PublicFrameAction` is the one full-width primary button of
those pages and `PublicFrameLink` the muted text link for every secondary way out, such as
back to login. Their backdrop, `src/app/auth-backdrop.tsx`, is an isometric lattice at the
logo's angle with slabs in the corners; a short glint runs along a lattice line every eight
seconds, hidden for reduced motion. The portal passes no backdrop and keeps the flat
tint.

## Acting as a member

A platform admin acts as a member from the admin app ([ADR 038](architecture/adr-038-admin-area.md),
[data model](data-model.md#platform-admins-and-impersonation)). He stays signed in to the member
app as himself; `GET /me` then answers with the member's `membership` and an `impersonation`
(whom, until when), while `user` and `profile` stay his own. Everything lives in
`src/features/impersonation/`.

- **The banner** (`impersonation-banner.tsx`) heads the shell's content column on every page,
  editor pages included, above the subscription bar: "Acționezi ca {member} · {organization}
  până la {HH:mm} (încă {n} min)", the time in Bucharest, that signing and sending are off, and
  **Încheie**, which calls `DELETE /me/impersonation`. It cannot be closed. It sits below the
  header, not above it: the sticky header, the sidebar and the section tabs are placed by the
  header's fixed height. Since it scrolls away, the header holds a marker as well, in the same
  warning colours: the banner's icon with the member's name beside it from `sm` up, the icon
  alone on a phone, and the whole sentence with the end time as its accessible name.
- **The page keeps the identity it was built for.** The query cache is keyed by the signed-in
  user, who stays the admin while the member he acts as changes, so `createPageIdentity`
  (`identity.ts`, started by `createAppRuntime`) remembers from the page's first `/me` whom it
  was built for: the member's id, or `self`. That identity never changes for the page load. Every
  request but `GET /me` carries it as `X-Acting-As` (`apiFetch` and `apiUpload` in
  `src/api/http.ts`), and the API refuses one from a page built for another identity with `409`
  and `reason: 'identity_changed'` before it reads or writes anything. The header's name and the
  reason come from `@ssm-usor/contracts`.
- **A change of identity reloads the page.** Every `/me` answer is compared with the page's
  first one; when they differ (another member, a member from none, or none from a member), and
  on any `identity_changed` refusal, after reading `/me` again, the app first replaces everything
  with a blocking "Se reîncarcă…" page with a button to reload, then replaces the page with `/`.
  A page with unsaved changes asks before it unloads; whoever stays is left with the blocking
  page, and the next `/me` that still differs leaves again. **Încheie** does the same on success.
  At `expiresAt` the banner asks for `/me` again, and every 15 seconds after it while the API
  still reports the impersonation. For a platform admin `/me` is read again whenever the window
  gains focus, the tab turns visible or the page comes back from the back-forward cache, so a
  start, a switch or an end in the admin app, even in a window beside this one, is found at once.
  Other members keep the usual refresh.
- **A platform admin without an organization** of his own is never sent to `/configurare`: the
  shell shows him a page with a link to the admin area and sign-out. Its title says acting as a
  member ended when the reload followed an end or an expiry, else that he acts as no member; the
  mark behind it is read from `sessionStorage` once, when the page starts, and removed, so it
  never reaches a later visit. When `/me` reports an impersonation with no membership (the member
  left their organization meanwhile) the page shows the banner with **Încheie** and says that the
  member no longer belongs to an organization. `/me` does not say who is an admin; the session's
  `app_metadata.role === 'admin'` does, and decides only what he sees. The admin area's address
  replaces the host's leading `app.` with `admin.`; elsewhere it is `VITE_ADMIN_URL`, by
  default `http://localhost:5176`.
- **Signing out** while acting as a member ends the impersonation first, without waiting more
  than three seconds and without failing the sign-out when it cannot.
- **Refusals.** The API refuses signing as the member and anything that sends email or SMS to
  other people with `403` and `reason: 'impersonation_refused'`. `apiFetch` and `apiUpload`
  show one error toast for it, whatever page sent the request. The pages that send what is
  refused (inviting a colleague and resending, inviting to the portal and resending, sending the
  service contract, asking for a signing code and signing) say the same sentence where the
  action was instead, and pass `refusalShownByPage` so that the toast stays away.

## Verification

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm deploy:dry-run
```

Playwright deployment tests live in `e2e/` and run separately with `pnpm --filter @ssm-usor/app test:e2e`.
See the [deployment guide](app-deployment.md#playwright-deployment-tests) for server setup and credentials.

Browser flow tests live in `e2e/flows/` and run with `pnpm --filter @ssm-usor/app test:e2e:flows`
after `pnpm supabase:start`. They cover what creates users: inviting, accepting with a new
and with an existing account, changing a role, removing a member, resetting and changing a
password, registering through to a new organization, and generating a client's documentation
from the real templates (`pnpm templates:register:local` first), down to the downloaded file's
name, and correcting a draft in the real editor: type, save, reload, and find the text again.
They also cover a lead from the form to a client, with its contract generated, priced in the
editor, issued and emailed. **Run them with a converter before changing anything that touches
documents, Storage or their policies**: without `GOTENBERG_URL` issuing makes no PDF, so the
path that writes one, and everything after it (the PDF download, sending a contract), is
skipped, and CI, which has a converter, is the first to find out.

```sh
pnpm dev:pdf
GOTENBERG_URL=http://localhost:3300 pnpm --filter @ssm-usor/app test:e2e:flows
pnpm stop:pdf
```

`pnpm dev:pdf` starts the converter from `compose.yaml`, the same image the deployment runs
([PDF Worker](pdf.md)); `pnpm dev` runs it first and only warns when Docker is not up, since the
container stays running on its own and the API calls it only when it converts. The variable
must be in the environment of the command that runs the flows: the API they start reads its
environment, not `apps/api/.dev.vars`.

The signing flow (`e2e/flows/signatures.spec.ts`, a member signing two requests with one code)
also needs the signer and a signing authority: `GOTENBERG_URL`, `SIGNER_URL` and the three
`SIGNING_*` values exported, and is skipped otherwise. With the lines of
[Signing locally](local-development.md#signing-locally) in `apps/api/.dev.vars`, from the
repository root:

```sh
pnpm dev:pdf
set -a; . <(grep -E '^(GOTENBERG_URL|SIGNER_URL|SIGNING_)' apps/api/.dev.vars); set +a
pnpm --filter @ssm-usor/app test:e2e:flows
```

`playwright.flows.config.ts` starts everything else itself, on ports of its own so
`pnpm dev` can keep running: the API served by Node from `apps/api/scripts/e2e-server.ts`,
pointed at the local Supabase stack, and a preview of a production build of the SPA. That API
refuses any Supabase URL that is not local and keeps emails in memory instead of calling the
mail Worker, so a flow test cannot send email or reach the hosted project; the specs read
the emailed link back from `GET /__e2e/emails`. The local stack's Send Email hook points at
that API too, so registering and asking for a password reset are tested from the form to the
link in the email Supabase asked us to send. Fixtures are created with the local secret
key and deleted afterwards.

These tests run the production build, which the Vitest suite does not: Vitest compiles
without the React Compiler. A hook that returned `{ ...form }` from `useForm` worked under
Vitest and froze the login page's errors in production, because the compiler memoized the
copy; return the form itself and read `form.formState` while rendering.

Vitest and Testing Library exercise real route transitions and form interactions against a mocked
Supabase auth boundary. Tests cover restored sessions, invalid credentials, successful login and
logout, remote sign-out, failed logout, account/cache isolation, cancellation, initialization races,
missing configuration, and not-found routes. They do not create remote users. The [development admin guide](development-admin.md) records
the separate live login, API, session-restoration, and logout checks.

## Workspace layout

Authenticated routes share `src/app/app-shell.tsx`. A full-width sticky header
keeps the logo and sidebar toggle visible independently of sidebar collapse. The
account menu sits at the bottom of the sidebar and remains accessible as an avatar
when collapsed. A small footer follows the content. There is no breadcrumb row: a page below a
sidebar destination has an icon-only back arrow (`components/back-link.tsx`) at the left of its
title, which goes up one record, never one tab. A link that opens such a page from a list or
another page passes `state={openedHere}` (`app/opener.ts`), which records the opener's history
index; the tabs of a record (`SectionNavLink`), its in-page search changes and its redirects
pass `keepOpener` on. While the index is there the arrow is labelled "Înapoi" and goes back
through history to the opener, filters and scroll included; opened from a pasted link or a new
tab, it is a plain link to the page above, which a middle or modified click also opens.
A client's tabs show lists; a record opened from one, a worker, a position or an evaluation
sheet, is a full page (`staticData.fullPage`) with its own arrow, opened with `openedHere` like
any other record. A page that ends by returning to the record it was opened from, as an edit
form on save or **Renunță**, is opened with `openedFromRecord(path)` and goes back through
history only when that record opened it; otherwise it pushes the record with `keepOpener`.
Error cards and loading states of a nested page carry the arrow too. Full pages under a client
name it (`ClientFact`, or `CurrentClientHeaderFact` in a record header), since they have no
client header.
The sidebar collapses to icons on desktop and uses a Sheet on mobile; selecting a
mobile navigation link closes the Sheet. An entry of `navigation` may have `children`, its
page's tabs: while the entry's route is open they show under it as sub-entries, the current one
highlighted instead of the parent, and otherwise they are hidden. The icon rail hides them and
keeps the parent highlighted. "Instrucțiuni proprii", "Teste" and "Legislație" have children, from
`instruction-sections.ts`, `test-bank-sections.ts` and `legislation-sections.ts`, the same lists
their tab bars read.

- `/dashboard`: the first page after sign-in ([ADR 027](architecture/adr-027-dashboard.md)), fed by
  one request, `GET /dashboard/summary`, in `src/features/dashboard/`. A greeting by the hour in
  Bucharest with the first word of the profile's name, the number of things to do and of overdue
  trainings, and the day. **Ce ai de făcut**, the page's one lime panel, holds a tile each for the
  caller's own signatures (`/semnaturi`), the drafts to issue (`/clienti` least documented
  first) and the clients missing basic data (red, `/clienti`). **Situația clienților** has a row
  for SSM and one for PSI, each with its overdue count, a strip over the four training states
  and a link per state to `/angajati?trainingState=…&domain=…`; under 640 px of card width the
  strip goes under the count (a container query). **Ce ai de făcut** also counts the documents
  behind, its total with them, linking to `/legislatie/documente-ssm`, or to
  `/legislatie/documente-su` when only SU documents are behind (`GET /documents/behind/summary`).
  For owners it also holds the latest ended semester's report to the ITM until it is marked sent
  ([ADR 051](architecture/adr-051-itm-semi-annual-report.md)): amber, red once its deadline, the
  15th, has passed, counted in the total, linking to `/organizatie/raport-itm` on that semester.
  A bottom row of cards: **Așteptăm de la angajați** (their pending
  signatures with the age of the oldest, the hiring tests waiting), **Portofoliu** (active
  clients, employees with the change since the previous month, twelve monthly bars with the
  month and total in a tooltip) and, for owners only (`contracts` is null for a specialist),
  **Contracte**. Every item is `DashboardItem`: a 40 px badge, the number and its label on one
  baseline, a detail line, a chevron when it links. The zero rules: a tile or row at zero is not
  rendered, a card left with no rows is not rendered, the SSM and PSI rows and the portfolio
  always stay, and with its three tiles at zero the panel shows one dashed tile "Totul e la zi"
  with the next training due, if any. The bottom row is an auto-fit grid, so what remains shares
  the row; the portfolio alone is capped at 560 px. Nothing grows with the number of clients.
  Its colours are the `--dashboard-*` tokens in `src/styles.css`.
- `/clienti`: the organization's active clients from `GET /clients` on the shared data table,
  built to show which still need work. "Companie" has the registered office (locality, county)
  under the name; then "CUI", "Angajați" (current employees), "Documentație SSM" and
  "Documentație PSI", one per documentation set (`DocumentationBadge`: Negenerată and În lucru
  in the warning tone, Emisă calm, beside "18 din 23 emise"; the state labels live in
  `documentation-badge.tsx` alone). No contract column: most clients are imported from another
  system and never get a contract here. Last, "Adăugat": the day the company became a client
  (`clientSince`: its promotion for a former lead, otherwise its creation), muted; not
  `updatedAt`, which only moves when the client row itself is edited. Sortable by company, CUI,
  employees, either documentation set (issued count, least done first ascending) and
  "Adăugat", whose first click sorts newest first (`sortDescFirst` on the column), paged through `?page=` with the
  sort in `?sort=&order=`, with loading, empty, and error states (a missing membership is
  explained; other failures offer a retry). The company name wraps so that the table fits
  1280 px with the sidebar open; on a phone it scrolls sideways. "Activi" and "Arhivați" switch
  the list through `?status=`, with the same columns.
  A row's menu holds "Modifică" and, for an owner, "Arhivează…", or "Reactivează…" on an
  archived row; one dialog confirms both and says how many documents are still drafts. An
  archived row whose `canDelete` is true also offers "Șterge definitiv…", which opens the same
  dialog as the client's page and refreshes the list. An archived client's page opens
  read-only under a banner, with "Reactivează…" for an owner and "Șterge definitiv…" when the
  client says `canDelete`.
- `/clienti/nou`: the creation form, laid out as full-width sections with their purpose on
  the left and fields on the right: Identificare, Înregistrare, Sediu social (with an
  unchecked-by-default **La sediul social se desfășoară activitate** checkbox that creates
  the active registered-office workplace atomically on save), Reprezentant legal (name and
  role, auto-prefilling „Administrator” while the role is untouched), and Persoană de contact.
  Entering a CUI and pressing **Caută la ANAF** calls `GET /companies/lookup` and prefills the
  name, VAT status, CAEN code, trade register number, and registered office; a missing record
  or an ANAF outage leaves manual entry available. The CAEN field is a searchable combobox
  over the full CAEN Rev. 3 class list from `packages/contracts` (code prefix or words from
  the activity name, diacritics optional); a four-digit code outside the list can still be
  used. **Salvează și deschide clientul** posts to `POST /clients`, stores the client in cache,
  invalidates the list, and replaces into `/clienti/:id`; **Salvează și adaugă alt client**
  saves, resets the form and lookup status, and focuses CUI for batch entry.
- Lists share `src/components/data-table/`: a headless TanStack Table (v9) wrapper for
  server-side tables. Columns come from `createDataTableColumns()`, sortable ones use the API
  sort key as their id, and column `meta` carries class names for header, cell, and skeleton.
  The table renders the header with sortable buttons (`aria-sort` on the column header, one
  sort at a time, never removed), the pending skeleton, the error and empty slots, the rows,
  and the `Pager` footer; the page owns the query and maps the table's sort and page
  callbacks onto its search params. While another sort or page loads, the rows of the earlier
  one stay, dimmed, and the table is `aria-busy` (`isPlaceholderData`). `expansion` puts a
  chevron before a row that opens details under it (`canExpand` leaves a row without one), and
  `selection` a named checkbox before every row and one in the header for the page's rows; the
  page owns what is chosen, so a choice survives a page turn, and a row it chose in part reads
  as mixed.
- `/semnaturi` (_Semnături_, ADR 023): the member's own pending signatures from
  `GET /me/signatures`, one row per training or test sheet with every slot they hold on it.
  The search (`?q=`, workers' names only), the Filtre panel (`client`, `domain`, `kind`, each
  repeated), the sort and the page live in the URL. Choosing rows, or workers of an open row,
  replaces the toolbar with a bar that counts signatures and opens the signing dialog with
  requests chosen on any page; over the 30 a code signs, the button stays off and the bar says
  what to untick. The choice is forgotten when the search or a filter changes, and the signed
  requests leave it after a session.
- A list searched by text puts `src/components/search-input.tsx` above its table: the text goes
  into `?q=` 300 ms after typing pauses (or at once on Enter), with replace navigation and back
  to page one; the clear button and Escape empty it. The box follows the URL when the search
  changes from outside (back, or a "Șterge căutarea" action in the empty state), and keeps a
  space typed after a word. An empty list with a search says that nothing matches and offers
  to clear it, instead of the empty state of a list with no rows at all.
- `/clienti/:id/angajati`: the client's employees from `GET /clients/{clientId}/employees`,
  under a client summary card (name, CUI, main activity, registered office, declared headcount) and section tabs. The list shows
  name and internal number, job title, contact, and hire date (plus the leave date for former
  employees); **Angajați actuali** (the default) and **Foști angajați** (`?status=terminated`)
  switch between the two groups through the search params, and so do the page (`?page=`) and
  the sort (`?sort=&order=`, defaults omitted; a sort change goes back to page one);
  the footer shows the bounds and total with previous/next controls. A search box
  ("Caută după nume sau marcă", `?q=`) keeps across the two groups. The
  CNP is never part of the list. The client itself comes from `GET /clients/{clientId}`; a
  404 shows the not-found screen.
  Each row has an actions menu: **Trece la foști lucrători…** opens a dialog asking for the end
  date (today by default, not before the hire date) and calls `PATCH …/status`; on the former
  employees tab **Anulează trecerea la foști…** clears it, for undoing a mistake, since a rehire after a gap
  is a new employee. The list is invalidated so the row moves between the two tabs.
- `/angajati`, "Angajați" in the sidebar for every member: the organization's employees from
  `GET /employees`, every active client's in one table with the name and employee number
  (opening the employee under their client), the client (opening its details), the job
  position and the hire date. Above it, the current/former filter, a client combobox over the
  first hundred active clients (`?clientId=`), and the search box "Caută după nume, marcă sau
  client"; filters, sort and search reset to page one. Without any employee it says how
  employees are added, from a client's page. The training-state columns and filter are those
  of a client's list, described below.
- Date fields use `src/components/date-picker.tsx`: a text input for typed Romanian dates
  (`dd.mm.yyyy`, also with slashes or dashes) next to a button that opens the shadcn calendar
  (react-day-picker, Romanian locale, month and year dropdowns, optional bounds). The form
  only ever receives ISO dates; helpers live in `src/lib/dates.ts`.
- Phone fields use `src/components/phone-input.tsx`: a country picker (Romania first, then the
  countries foreign workers most often come from, then the rest by Romanian name, each with its
  calling code) beside the national number, formatted as it is typed (`libphonenumber-js`). The
  form holds one E.164 string; a stored number opens in its own country. `src/lib/phone.ts` holds
  the field's check, the contracts' libphonenumber-based `normalizePhone`, and its message. The
  employee form and the administrator invitation by SMS use it; a client's contact phone stays a
  free-text input.
- `/clienti/:id/angajati/:employeeId`: the employee from the detail endpoint, opened from the
  name in the list and rendered without the client summary and tabs
  (`src/features/employees/employee-layout.tsx`). A header carries the name, the post, the
  client and the status, with "Modifică" and the status action, above three tabs: **Date**,
  **Instruire SSM** and **Instruire PSI**; the sidebar folds no group open for an employee, the
  tabs live on the page alone. The **Date** tab holds the record: sections mirror
  the form: identity, employment (with the computed tenure and the leave date), contact
  (`mailto:` and `tel:` links), and the training-sheet fields; missing values show a dash. The
  CNP stays masked to its last four digits until **Arată** is pressed and is masked again on
  every visit. The status action opens the same dialog as the list; both invalidate the list
  and the record. The loader warms the query and names the browser tab; a 404 shows a not-found
  screen.
- Training records (ADR 021, `src/features/trainings/`): each training tab of an employee
  shows the domain's state as a badge ("Neinstruit", "La zi", "Scadentă", "Depășită"; none for a
  leaver), the next training due ("După instruirea la angajare" while untrained, "Intervalul de
  instruire nu este stabilit" without an interval, a dash for a leaver), the interval ("La 6
  luni", with its source under it as a link: "din postul …" to the position's page, or "din
  programul de instruire al clientului" / "din datele de instruire PSI ale clientului" to the
  client's training page opening that card; "Nestabilit" with "Stabilește intervalul" to the
  same card when undecided) and the last periodic training, from the employee's `training`
  field, then the records from `GET …/employees/{employeeId}/training-records?domain=` as a
  table: day, phase (with "Transcrisă de pe fișă" under it for a record from paper, or "Instruire
  de grup · N participanți" linking to the client's tab with `?domain=&open=`), duration, trainer
  and the employee's own signature ("De semnat", "Semnată" with a padlock, "Semnată de mână").
  All the records are read at once and filtered and sorted in the browser, the choice kept in
  the search params (`from`, `to`, `mode`, `phase`, `signature`, `sort` by day or duration). A
  row opens to the material clamped to two lines behind "mai mult", the occupation, the
  verifier, the supplementary reason, "Admis la lucru de … la …", the notes and the signature
  slots or, for a record from paper, "Semnat pe hârtie: instruit, instructor", with
  "verificator" and "admite la lucru" where the record has them. An empty
  `training-tab-actions` container at the top right is kept for the sheet's download.
  "Înregistrează o instruire" opens the recording dialog with the employee as the only
  attendee, proposing the next hiring phase until both are recorded; a record's "Modifică" and
  "Șterge", in its row's menu, act on its training held, which with other attendees turns the dialog into the
  attendee checklist and says "Această instruire are N participanți; modificarea îi privește
  pe toți".
- `/clienti/:id/instruiri-tinute`, "Instruiri ținute", a tab of the client's page after "Instruire
  și responsabili": the client's trainings held from `GET /clients/{clientId}/trainings`, 25 a
  page, newest first, by domain ("Toate", "SSM", "SU" links, `?domain=`), a search by attendee
  name (`?q=`) and the Filtre panel (phase, signatures, period as `from` and `to`, way recorded),
  all replacing the history entry. Each row has the day, the phase with the domain and
  "Transcrisă de pe fișă" under it, the duration, the trainer, the number of participants and
  "Semnături", with "Modifică" and "Șterge" (after a confirmation naming the attendees it
  concerns) in its menu. A row opens, by its chevron or a click, to the training read with
  `GET …/trainings/{trainingId}`: the material, the slots signing for the training and each
  participant with their signature, a link to their training tab of the row's domain. `?open=`
  arrives with that row open: without `?page=` the API answers the page that holds it, which
  the address then keeps.
- The recording dialog (`training-dialog.tsx`) creates with `POST …/trainings` or replaces with
  `PUT …/trainings/{trainingId}`: domain, phase, day (today by default, never after), the
  "Transcrisă de pe fișa pe hârtie" box (off: held in the app), the job position (required except for the
  introductory general training), the attendees, then duration, material, trainer, verifier
  (SSM only) and, for the workplace training, "Admis la lucru"; the supplementary reason for a
  supplementary training, and notes. The attendees are the client's current employees of the
  position, every one of them for an introductory general training, as a searchable checklist
  with "Toți" and "Niciunul"; a periodic training ticks the whole post when the post is chosen,
  and editing keeps the training's attendees listed. Once the domain, phase, day and position
  are set, `POST …/trainings/proposal` fills every field the person has not typed in, and a
  later proposal never overwrites one they have; without a material it says the themes are not
  generated yet. The proposal's `themesRevisionId` goes with the material. Editing starts from
  what was saved and asks for no proposal. A `400` lands on its field; saving invalidates the
  trainings, the employees' records and pages, and both employee lists.
- Training state in the lists: the client's employees and the root "Angajați" page have two
  columns, "Instruire SSM" and "Instruire PSI", each with the domain's state as a badge in
  words, green for "La zi", amber for "Scadentă", red for "Depășită", outlined for
  "Neinstruit", and under it the next training due, "până la {date}" or, when overdue,
  "din {date}"; a leaver shows a dash. Chips "Toate / La zi / Scadente / Depășite / Neinstruiți" set
  `?trainingState=` with a replaced history entry and back to page one, and are hidden on the
  former employees.
- `/clienti/:id/angajati/nou`: the creation form, rendered without the client summary and
  tabs (`staticData.fullPage`); the header names the client (`ClientFact`). Sections:
  Identificare (name, optional CNP and internal number), Angajare (job position, contract
  title, workplace, contract number, hire date), Pentru fișa individuală SSM (commute route,
  means of transport, duration), Contact, and Alte date pentru fișă (birth date, birth place,
  addresses, blood group, Rh, qualification, education, authorizations, notes). A valid CNP
  prefills the birth date on blur, and a contradicting birth date is rejected before the
  request, mirroring the API rule. **Salvează și deschide lucrătorul** posts to
  `POST /clients/{clientId}/employees`, refreshes the workforce queries, and replaces into
  `/clienti/:id/angajati/:employeeId`; **Salvează și adaugă alt lucrător** saves, resets the
  form (keeping the single active workplace and resetting the phone country picker), and
  focuses the last name. A duplicate CNP or number is shown on its field and an archived
  client on the form.

- `/clienti/:clientId/posturi`: the "Posturi de lucru" section of a client, second after
  "Angajați", in `src/features/job-positions/` ([ADR 006](architecture/adr-006-job-positions.md)). The
  card has no heading: it opens with its toolbar, the Filtre button, the count ("17 posturi",
  filtered "12 din 17 posturi") and "N posturi de completat" (posts with the equipment, either
  domain's instructions, the risk sheet or the medical sheet still to fill in), a button that
  filters to exactly those, with "Descarcă fișele pentru controlul periodic" and "Adaugă un
  post" at the right end. The table is the shared `DataTable` over
  `GET /clients/{clientId}/job-positions` and `GET …/risk-evaluations`, read whole: no
  paging, and the browser sorts and filters (`job-position-list.ts`), the address keeping
  `sort` (`name`, the default; `employees`; `risk`), `order`, `staffCategory` and `missing`
  (what is left to fill in; a post matches any of the chosen) with `replace`. Columns: Post (the name, and under it the short category, the work zone and an
  own interval), Lucrători (the count linking to "Angajați" with `jobPosition`, and
  "N de instruit" in red from `employeesToTrainCount`, linking with `attention=toTrain` too),
  EIP, Instrucțiuni SSM, Instrucțiuni SU and Fișa de evaluare a riscurilor ("Nivel global
  2,00" with the factors under it, amber over 3.5) and the medical sheet. Each state is a text
  link to its section, amber with a chevron while it waits for something, not a badge. On the
  risk column the first click puts the highest level first, sheets without factors and posts
  not evaluated stay last either way, and the name breaks ties; Lucrători also starts with
  the most. The filter groups are "Categorie de personal" and "De completat". The dialog adds
  or replaces a position; a new one has no category chosen, so that a manager is never saved
  unnoticed under the other training interval, and the
  zone's hint says it is a kind of place, not an address. A `409` with the reason
  `job_position_name_taken` goes on the name field with the way out: name the two apart.
  Editing says that contract titles do not follow a rename. "Șterge" confirms first, and its
  button stays off while the position has current employees; a `409` with
  `job_position_held` covers people who joined in the meantime. A client with no posts gets
  the empty state alone, with its own add button. An archived client is read-only: no amber
  states, no selection, no "de instruit", no "de completat" and no "De completat" filter. The
  name links to the position's page, as does a click on the row.
  Checking rows swaps the toolbar for a selection bar ("N posturi alese", "Deselectează") with
  four actions that go through the single-post routes, one post at a time and four at once
  (`use-bulk-position-actions.ts`): "Nu necesită EIP" (posts with equipment entries are left
  as they are, after a confirmation when the choice mixes both), "Instrucțiuni SSM" and
  "Instrucțiuni SU" (the picked modules are added to what each post applies) and "Aplică
  evaluarea" (a library profile; a post without a sheet gets one first, and one with factors
  is warned about, as the new ones are added after them). A failed post does not undo the
  rest: the toast names those that failed and only they stay chosen; after a run with no
  failure nothing stays chosen. Posts a filter hides are not acted on, and a dialog keeps the
  rows it opened with.
- `/clienti/:clientId/posturi/:jobPositionId`: a position's page, full page like an
  employee's, in `src/features/protective-equipment/` ([ADR 011](architecture/adr-011-protective-equipment.md)).
  There is no request for one position: the page reads the client's list, which the section
  already cached, and is not found when the position is not in it. Its record header names the
  client and the current employee count. It shows the interval,
  the employee count linking to "Angajați", the activities, "Modifică" opening the same
  dialog, and the "Echipament individual de protecție" card over
  `GET …/job-positions/{id}/equipment`. The links to the page's sections carry a dot, amber
  while the section waits for something and green once done, and only the first waiting
  section has the dark button. An undecided post shows why it matters and the
  button "Postul nu necesită echipament" (`PATCH …/protective-equipment` with `false`); a
  post that needs none shows a notice with "Reia decizia" (`null`). Entries are rows of
  risk, item, "2 buc. / 12 luni" (or "/ consum"), and the allocation mode; the row and the
  menu edit, the menu deletes after a confirmation that says when the post falls back to
  undecided. The entry dialog has the risk and the item with `<datalist>` suggestions from
  `GET /equipment-suggestions`, the allocation mode with a hint per value, the quantity, and
  the duration, which a consumable disables. "Copiază de la alt post" lists the client's
  other positions that have entries and calls `POST …/equipment/copy`. Every change also
  refreshes the positions list, whose count and state come from it. Read-only for an
  archived client.
- Employees and their job position: the list's column is "Post de lucru" and sorts by it. The
  new-employee form has a "Post de lucru" picker (`src/features/job-positions/job-position-combobox.tsx`)
  that lists the client's positions. Under the list, whatever is typed, stays the row "Adaugă
  un post nou…": it opens the dialog of the "Posturi de lucru" section with the typed text as
  the name, so a new post gets its category where it is created, and the position it saves
  becomes the choice. The shared `SearchCombobox` takes such a row as its `action` prop. That
  dialog stops its submit event: it is drawn elsewhere on the page, but React events bubble
  through the component tree, and saving a post must not submit the form behind it.
  "Funcția din contract" follows the
  chosen position while it is empty or still reads what the last choice put there, and keeps
  anything the person typed. The employee page shows the two apart, and "Schimbă…" beside the
  position opens a dialog that moves the person and sends the contract title only when it was
  changed. Creating, moving, marking a leaver and reactivating all refresh the positions list,
  whose counts they change.
- The employment contract's number: the form's "Angajare" group has an optional "Nr.
  contractului individual de muncă" after "Funcția din contract", so that the number and the
  hire date sit side by side as the signing agreement prints them; the employee page shows it as
  "Nr. contract" after the contract title, a dash when unknown.
- Employees and what the training sheets print (ADR 021): "Punct de lucru" sits in the
  "Angajare" section as a picker of the client's active workplaces from `GET …/workplaces`
  (`src/features/employees/employee-workplace-combobox.tsx`), preselected on a new employee
  when the client has exactly one; "Pentru fișa individuală SSM" holds "Traseul de deplasare",
  "Mijloace de transport" and "Durata deplasării (minute)"; and "Alte date pentru fișă" holds
  the remaining optional sheet fields (birth date and place, addresses, blood group, Rh,
  qualification, education, authorizations and notes). Editing sends the workplace only when
  it was changed, so a workplace archived since stays on the person and is listed as "Arhivat".
- `TrainingSheetDownload` (`src/features/training-sheets/training-sheet-download.tsx`, ADR 021)
  takes the client, the employee and a domain and renders the button "Descarcă fișa SSM" or
  "Descarcă fișa PSI": it reads both sheets' readiness from
  `GET …/employees/{employeeId}/training-sheets` (`useTrainingSheets`, one cache entry for both
  components). For one stored sheet (ADR 023) the button and "Previzualizează"
  (`training-sheet-{domain}-preview`) are real anchors to `GET /files/download`, one
  `attachment` and one `inline` in a tab of its own, signed through
  `GET …/training-sheet/link` by `useFileLink` (`@ssm-usor/api-http/file-link`) and renewed before they
  expire; the originals of a sheet with continuation sheets are anchors of the same kind in
  their menu, signed when it opens. A sheet drawn up on the spot and the merged reading copy
  have no stored file, so they still come through the page: the download fetches the PDF from
  `GET …/training-sheet?domain=` and saves it under the name the API gives, and the preview
  (`openPreview` in `src/lib/save-file.ts`) opens the tab inside the click, before the fetch, so
  pop-up blockers let it through, writes a "Se pregătește fișa…" line into it, then replaces it
  with a blob URL of the PDF, revoked ten minutes later; a failure closes the tab, and a blocked
  tab is the toast "Browserul a blocat fereastra nouă". While data is missing both buttons are
  disabled; a failed download or preview is a toast, "Convertorul PDF nu este disponibil" when
  there is no converter, and a 409 reloads the readiness. Each training view of the employee page holds the
  pair in its `training-tab-actions` container, beside "Înregistrează o instruire".
- `TrainingSheetReadiness` (`src/features/training-sheets/training-sheet-readiness.tsx`) is the
  row under that header: nothing while the sheet can be drawn up. When exactly one item is
  missing, it names the item inline ("Fișa SSM nu se poate întocmi încă: lipsește traseul de
  deplasare.") with a direct link button ("Completează traseul" or "Alege punctul de lucru")
  straight to the employee's edit form (`?focus=commute-route` or `?focus=workplace`), skipping
  the modal; when more than one item is missing, it shows the count with "Vezi ce lipsește"
  opening the missing-data dialog (`trainingSheetMissingGroups` in `missing-rows.ts`). On an
  archived client (`readOnly`), the warning stays without edit links or buttons. Following a
  direct button or dialog row starts the way back with `to: 'training-sheet'`, the employee and
  the domain; `WayBackBar` on the employee's detail and edit pages then offers "Înapoi la Fișa SSM"
  or "Înapoi la Fișa SU", which opens that training tab (the save toast itself only carries a
  return action on pages where the bar stays hidden: Settings, `/instructiuni/*`, and client
  imports). Saving the employee also reloads the sheets' readiness. On the training tab,
  "Înregistrează o instruire" stays in `training-tab-actions` as the single dark primary button
  even when the worker has zero trainings recorded, while the empty state carries a secondary
  button.
- `/clienti/:clientId/instruire`: the "Instruire și responsabili" section of a client, what its
  generated documentation prints beyond the registration data (ADR 005), with the
  responsible persons below. The first card holds the periodic training schedule: duration, interval for administrative staff and for workers, first month, and the
  days of the month. It previews the resulting months ("Instruiri în: Februarie, August.")
  with `trainingMonths` from the contracts, the same function the documents will use. Workers
  are offered no interval above six months. `PATCH /clients/{clientId}/document-details`
  takes only the card's own fields (ADR 044), so the legal representative's card and this one
  never take back what the other saved, and an emptied input sends null, which clears it. An
  archived client is
  shown read-only. The legal representative is a row of "Detalii"'s "Date firmă și
  persoane" panel, beside the company's registration data and the contact, each with its own
  "Modifică" that opens its form in place; the workplaces panel lists the registered office and
  the points of work from `GET /clients/{clientId}/workplaces`, the registered office first with
  a badge, with each one's activity, a mobile site's kind under its name and "Date SU
  incomplete" in amber. "Adaugă" and
  a row's "Modifică" open one dialog; the API's `409` for a second registered office is
  reported on the checkbox and keeps the dialog open. "Arhivează" asks first, and a `404`
  refreshes the list. An archived client gets the list without add or row actions. The
  registered office keeps an address of its own: when the client's data (what the documents
  print as its seat) has a county, locality or address line that reads differently, the row
  says so and "Folosește această adresă" adopts it, leaving alone what the client lacks.
  The third card lists the people the client designates by decision, with their roles as
  badges, and names the roles nobody holds yet, which is what generating will ask for; before
  anyone is listed they stand as two lists, SSM and SU, each role opening the dialog with it
  ticked. Its
  dialog can pick one of the client's current employees, which fills the name (first names
  first, as documents print it) and the job title; both stay editable, and a person who is
  not an employee is typed in by hand. At least one role is required, and roles are sent in
  the order the decisions list them. An employee has one entry per client, so picking someone
  already listed (or the legal representative, when listed) while adding takes that entry over:
  a note says so, the roles held stay ticked and locked, and saving replaces the entry with the
  new roles added. A `409` for an employee added meanwhile refreshes the list, which does the
  same; on editing it is reported on the employee field, as is a `400` on `employeeId`, for an
  employee of another client. The dialog also offers the two fire-safety roles and "Punct de
  lucru", one active
  workplace or, by default, all of them; a person tied to one is listed with "Numai la …".
  The workplace and person routes replace the whole row, so every save, including "Folosește
  această adresă" and "Folosește această funcție", sends the fire-safety fields as saved.
- "Instruire PSI", the card after the occupational safety schedule (ADR 018), edits
  `GET`/`PATCH /clients/{clientId}/fire-safety` in place, each of its two cards sending only
  its own fields (ADR 044): the duration in hours, the interval of
  each staff category (one to six months), the first month and the days, the smoking rule
  (which may stay "Nestabilit" until the set is generated, which asks for it;
  `?focus=fire-smoking` opens the form on it) and, under "Permis numai în locuri amenajate" only, the
  optional "Locul pentru fumat" (ADR 019; picking another rule hides it and the save sends it
  as null, so the API clears it), the kinds of waste as chips (Enter adds one, a text left in
  the field is added on save), the firm that collects them and the optional "Cine colectează
  deșeurile", empty for the workers on duty, which decision 7 then names, and the checkbox "În
  perimetrul clientului desfășoară activități și alte persoane fizice sau juridice (chiriași,
  prestatori)", which adds their quarterly control to decision 9. The checkbox and its row are shown from ten current employees, the
  headcount from which decision 9 exists (ADR 020), or once it is ticked. A field nothing was
  said about reads "—". While the API says no row exists, the form opens on two hours, three months for both
  categories and the occupational safety schedule's first month and days, with the note
  "Valori de pornire; salvează pentru a le păstra.". Nothing links the two schedules after
  that.
- The workplace dialog of "Detalii" has a group "Apărare împotriva incendiilor": activity,
  floor area, the annex 6 norm, the assembly point and the four texts of the posted sheet,
  with annex 1's examples as placeholders. All are optional to save; a row missing any of the
  seven that generating asks for reads "Date PSI incomplete". `?focus=workplace-fire-data`
  opens the first such workplace at its first empty field, `?focus=add-workplace` the new
  workplace dialog. Under "Este sediul social", the registered office alone is asked "La sediul
  social se desfășoară activitate" (ADR 041), ticked by default; unticked, the dialog hides the
  fire-safety group and saves what it held unchanged, the row reads "Fără activitate la sediu"
  in place of "Date PSI incomplete", and unticking "Este sediul social" sends the answer back as
  yes. The API's `409` with `office_needs_workplace` or `office_has_employees` is worded under
  the checkbox, the second with the number of employees, and `office_needs_workplace` on
  archiving the last point of work above the list. The import's review, which opens the same
  dialog on a proposed workplace, does not ask it. The employee form's workplace picker leaves
  such an office out, and preselects a new employee's workplace when one other is left.
- `/clienti/:clientId/mijloace-de-aparare`: "Mijloace PSI", between "Posturi de lucru" and
  "Instruire și responsabili", in `src/features/fire-safety-means/`. One card per active
  workplace, with its activity and address, holds a table of its equipment (the extinguisher's
  code as the trade writes it, "P6", then its agent and capacity; the inventory number,
  location and year; the last and next service, an overdue one marked; the servicing firm) and
  a table of its installations, each added, edited and deleted through a dialog, a deletion
  after a confirmation that warns when it removes a workplace's last extinguisher. A new
  equipment entry asks "Câte bucăți" (1 to 20), saved as that many separate units without an
  inventory number; if saving stops part of the way, the field keeps the number still missing.
  "Duplică" in a unit's menu opens a new entry with its data, without the inventory number and
  the location. Under the
  equipment, "N stingătoare · minim orientativ M (anexa 6)", or "cel puțin unul pe nivel" for
  dwellings, once the workplace has an area and a norm; it is a hint and never blocks
  anything. A client without a workplace gets a link to add one in "Detalii".
  `?focus=fire-equipment` opens the equipment dialog of the first workplace without an
  extinguisher. Each card ends with "Alte verificări periodice" (ADR 018, amended 2026-10-11):
  the workplace's free rows of the schedules 5.4, what is checked, how often and who checks it,
  each added, edited and deleted through a dialog of three required texts; optional, shown to
  every client since the schedules are (ADR 020, note of 2026-12-03), and the empty state says
  they print in the schedules. A fixed space's card ends
  with "Clădirea" (ADR 020): the facts of its building that are filled in, or an empty state
  saying they are optional and printed in the site sheet 7.1, required from ten employees; its
  dialog groups the facts under "Construcția", "Utilități", "Apa pentru stingere" and
  "Observații", every field optional, the area and the water reserve with the decimal comma, and
  saving every field empty clears the building. A mobile site's card has no such section. A
  registered office where no activity takes place (ADR 041) has no card, and a notice above the
  cards says so and links to "Detalii"; the API's lists leave out what it keeps, and
  `?focus=fire-equipment` skips it. Below the workplaces, also for a client without one, the card "Substanțe
  periculoase" (ADR 018, amended 2026-10-11) asks whether the client uses dangerous substances,
  "Nu se utilizează substanțe periculoase" or "Se utilizează, lista de mai jos", saved on choice;
  with the second, a table of the substances, each added, edited and deleted through a dialog
  whose eight optional texts name the section of the safety data sheet they come from. Only the
  name is required to save: the classification and the quantity carry no mark, as fields the SU
  documents need, which the dialog's description says (ADR 041). An entry without either is
  marked "Incompletă" with what it lacks ("Lipsește cantitatea"), its missing quantity shown as a
  dash, and a line under the table says the SU documents wait for them. The
  first choice is disabled while the list has entries. `?focus=fire-substances` points at the
  choice while undecided, opens the add dialog when the list is chosen but empty, and opens the
  first incomplete entry at its first missing field. The missing-data row of `fire.substances`
  names the incomplete substances from the readiness's `incompleteFireSubstances`, and the row
  of `fire.equipment` the workplaces without an extinguisher from `workplacesWithoutExtinguisher`.
  The dialog opens with a notice "Completează din fișa cu date de securitate" (ADR 018, amendment of 2026-11-11,
  `safety-sheet-reader.tsx`): its cost and what is left (the import's `CreditsLine`; the button
  disabled when the balance does not cover 3 credits) and "Alege fișa (PDF)", which checks the type
  and size, sends the file with `apiUpload` and shows a spinner notice while the API reads it; Save
  waits. The draft fills the empty fields, and those still holding an earlier sheet's text, each
  tagged "Din fișă" until edited; a field the member filled keeps its text, with "Păstrăm textul
  tău. În fișă: …" and "Folosește textul din fișă" under it (`mergeSafetySheetDraft`). A success
  notice counts what was filled and what differs, a warning asks to check the codes when
  `droppedCodes` is above zero, and each refusal is worded by its reason, saying the credits came
  back only when the answer's `creditsRefunded` is true. A second sheet adds its marks to the
  first one's; editing or clearing a field drops its mark and its offer, and both are in the
  field's `aria-describedby`. While a sheet is read the dialog cannot be closed (it counts as
  saving, "Renunță" is disabled and the close button hidden or disabled) and the
  notice says so; it is one notice with one button throughout, so the focus stays on it. Every
  reading invalidates the `me` query, so the balance is fresh for the next one. The quantity and the storage place are never filled. The name field keeps
  the dialog's first focus from 40rem up; on a phone nothing opens the keyboard.
- `/clienti/:clientId/documente-ssm`: the "Documentație SSM" section of a client (ADR 005), in
  `src/features/documents/`. The card is the whole pack (`buildPack` in `pack-status.ts`): every
  document of the set once, in the binder's sections (`documentSections`), under its most
  pressing state: "de actualizat" (its draft's data changed, or it is behind its template or its
  instructions), "ciornă", "emis", or "negenerat" for one that does not exist yet, named from
  `notGeneratedTitles` (held to both manifests by a test). A document the API lists under
  `notApplicable` is no part of the pack, and a section left with nothing is left out. Under the
  heading, a bar and a legend count the states over the pack, with "N de documente în M secțiuni"
  (`pack-labels.ts` holds the wording and the "de" rule). The card
  (`PackLayout`) has two views, chosen by the route's `?section=`. Both SSM and SU read
  readiness in either view for active clients. Above the overview, `DocumentReadinessStrip`
  counts only the rows blocking the base set, grouped by page. "Vezi lista" opens the generation
  dialog. "Începe completarea" starts the way back at the first editable row, making generation
  and bulk actions secondary. Only admin gaps for a specialist leave just "Vezi lista".
  With no blockers or a failed check the strip stays hidden.
  A missing document waiting for its own data still counts as missing in the pack. Its folder
  marks its share of the small bar in amber and names the wait. Inside, "Așteaptă date" and
  the list below the table cover only that folder's waiting documents, with the same links,
  declarations and copy action as in the dialog. Generated documents lose these cues.
  Without a section, the overview shows the
  bar, the legend, "Descarcă documentația" and the generate button over a grid of folders
  (`PackFolders`), one link per section with its number, "N documente · N anexe", a small bar of
  its states and a caption such as "3 din 5 emise · 1 de actualizat". When documents need updating
  or drafts are ready to issue, hairline-separated bulk steps (`PackBulkSteps`) sit under the
  pack bar ("Actualizează documentele (N)" for stale drafts and behind issued documents, leaving
  hand-edited drafts untouched, and "Emite ciornele (N)" for clean drafts; on SU, 7.2 stays for
  last while other SU drafts remain, and copy notes that `DE COMPLETAT` drafts are skipped).
  Confirming starts a server-side job (`useClientDocumentJob`, `POST …/documents/jobs`), replacing
  the steps with a live progress bar (`BulkJobProgress`) and showing a dismissible result notice
  (`BulkResultNotice`, kept from `GET …/documents/jobs/current` for 24 hours). From 640 px a folder is a
  tile in the sage folder colours (`--folder`, `--folder-border`) with a tab cut from the same
  piece, two to four to a row by the card's width; on a phone the same link is a row of a list
  without the counts. With a section named, the folder view (`PackFolder`) shows that section
  alone: "Toate secțiunile" back to the overview, the previous and next arrows with "Secțiunea N
  din M", the section's number and title with section-scoped bulk buttons (`SectionBulkActions`)
  beside it on desktop and stacked below it on phones (replaced by `BulkJobProgress` while a job
  runs), its table, and "Următoarea secțiune". Opening a folder
  adds a history entry; the arrows and "Următoarea secțiune" replace it, so the browser's back
  button from a folder opened on the overview returns to it. Opening a folder moves the focus to its heading
  and going back to the overview to the tile it came from; a folder the address opens takes no
  focus. A section the pack does not hold shows the overview. Until anything is generated the
  overview shows a panel with "Generează documentația" over the folders as what the pack will
  hold (`PackEmpty`), or, for an archived client, its hint alone, with no folders and no folder
  view. A table row lists, in the order of the pack: title, the decision's number, badges for the issued revision and the draft, the
  date the document carries, "Date modificate" on a draft whose printed data has changed
  since, and "Șablon actualizat" on a document that is behind its template (ADR 017), with the
  note of the version that makes it behind in its tooltip: the newest legal version after the
  document's own, else the newest correction (`templateReason` in `behind-labels.ts`). The card reads `GET /documents/behind` once for the
  whole organization and picks its own client's documents from it. "Generează documentația" (or "Generează documentele lipsă" when some exist) shows
  while a built-in type from the contracts' `documentTypeKeys` is missing. Its dialog asks
  `GET …/documents/readiness` every time it opens: while data is missing it shows no form but
  what is missing, grouped by the page it is filled in on with a link to each (the
  organization, the profile, the client's document data, the client's job positions, whose
  entry names every position still undecided about its equipment or its instructions, each
  row to that card of the position's page, the PSI set's rows to the "Instrucțiuni specifice
  PSI" card (`#fire-instructions`) of every position undecided for `su`, and "Evaluarea riscurilor",
  a row per evaluation and per thing it lacks, to the factors of its page, or to the
  positions page's client-level evaluations while the sensitive groups are not started; a
  specialist is told that the owner fills in the organization's details). When ready it asks for the date and the first
  decision number, filled in from the last generation. A row's menu groups its downloads and
  printing under a label for each revision ("Ciorna · rev. N", "Documentul emis · rev. N", each
  the group's accessible name, since both hold a "Descarcă Word"; for a revision with annexes it
  saves `GET …/word`, the common part with the annexes appended, and an annex row's own
  "Descarcă Word" `GET …/annexes/{number}`, ADR 034), and offers "Generează din
  nou", "Emite", and "Șterge ciorna", each behind a confirmation that says what is lost or
  locked. An issued document without a draft also has "Modifică documentul emis", which asks nothing: it starts a draft from the issued file
  (`POST /documents/{documentId}/draft`) and opens it in the editor. Regenerating such a
  document says that the hand edits of the issued file are not carried over, and names that
  action as the way to keep them. When issuing is refused with the reason
  `unfilled_text`, the same dialog asks a second question, "Documentul mai are text de
  completat", and "Emite oricum" sends `acceptUnfilled`. An issued
  revision with `hasPdf` also offers "Deschide PDF" in its group; the issuing dialog
  says that making the PDF can take a few seconds, and a `503` with `pdf_unavailable` says
  that nothing was issued.
  Stored Word files and the PDF are real anchors (`FileMenuItem`, `src/components/file-menu-item.tsx`)
  to `GET /files/download`, which names the file with its diacritics; the link behind each is
  signed through `GET …/revisions/{revisionId}/download` when the menu opens and renewed on a
  stale tap. The Word files are served as attachments and the PDF `inline`, in a tab of its
  own, which is what the in-app browser of a mail client can open. A `404` or `409` reloads the
  list. An archived client only gets the downloads. Word files with own-instruction
  annexes and individual annexes are assembled on request through the Word and annex routes
  and downloaded as blobs, since there is no stored file to link to.
  "Descarcă documentația" in the card's header downloads the whole set as one zip, of the Word
  files or of the issued PDFs (disabled until one exists, with the count of issued documents);
  `apiFetch` returns a zip or PDF as a `File` named from `Content-Disposition`.
  Generating one document again refused with `missing_document_data` names the codes under
  `missing`; the card shows them as the generation form's rows (`DocumentMissingRows`, which
  asks the readiness for the positions and evaluations behind a code, so a refused code gets
  the same rows as in the form and the rest of the readiness list none; regenerating the PSI
  themes 3.1 without a generated IPSU names `documents.fire_own_instructions`, a row under
  "Documentația PSI" to the IPSU's section of the PSI tab). Following a row starts
  the way back with `to: 'document'` and the type key, and `WayBackBar` on destination pages offers
  "Înapoi la document" (falling back to the save toast's return action where the bar stays hidden:
  Settings, `/instructiuni/*`, and client imports), which opens that document's row, pointed at.
  The section on show is the `section` search param, set by the contents' links, so the
  browser's back and forward move between sections. Inside `GenerateDocumentsDialog` (and
  `DocumentMissingRows`), `MissingDataList` offers 1-click inline declarations (`Nu există grupuri
sensibile`, `Nu există zone` when there are neither zones nor pending suggestions, `Nu se
utilizează substanțe`) and a specialist `"Copiază ce lipsește"` button with a selectable text
  fallback on admin-only organization fields. Following a row starts a `way-back` trip tracked by
  `WayBackBar` in `AppShell`, which stays visible on destination pages (excluding Settings and pages
  with their own sticky action bar such as `/instructiuni/*` and client imports), clears the setup
  guide footprint from `toast-offset.ts`, subscribes to `MutationCache` successes to refresh
  readiness after saves, deletes or archives, and shows a live remaining count, one return button
  (`"Înapoi la …"`), `"Următorul pas ›"` chaining, a dismiss button, and a combined bottom offset
  for Sonner toasts; while the bar is visible, `useSavedToast()` invalidates the trip's readiness
  and overview and shows a plain confirmation toast (`wayBackSavedToastId`) dismissed on bar
  navigation. `focus` takes `generate` (open the dialog) or a type key of the set, the
  way the missing-data rows lead to a field (`missing-data/focus.ts`): once the list has loaded, the
  row of that document (its id is `document-{typeKey}`) is scrolled to the middle of the window and
  pointed at with the
  `data-pointed` ring, drawn inside a table row; then `focus` leaves the address with a
  replace. A type with no document any more only opens its section. `documentRowLink` builds
  the address with both params; the fire-safety tab below takes the same.

- `/clienti/:clientId/documente-ssm/:documentId`: one document in the in-app Word editor (ADR 005,
  [the trial](document-editor-trial.md)). The page finds the document in the client's list,
  takes the draft, or the issued revision when there is no draft, fetches its file through
  the signed link, and hands the bytes to `@docx-editor.dev/react`. A draft of an active
  client opens in `edit` mode; an issued revision and anything of an archived client open in
  `view` mode. The editor lives in `src/features/documents/document-editor.tsx`, loaded with `lazy`,
  so its 0.8 MB (gzipped) and its WebAssembly text shaper are fetched only when a document is
  opened; the menu bar, the rulers and the outline pane are off. The editor bundles no fonts
  and cannot read the machine's: without font bytes it measures text with whatever the
  browser has, so a machine without Arial would break lines and pages differently. It is
  given `packagedFonts({ allow: ['Arial'] })` from `@docx-editor.dev/fonts`: Liberation Sans,
  built to Arial's metrics, served from our own origin, 0.8 MB once per browser. The house
  style sets all text in Arial, so no other family is allowed to load. Its notice about
  unavailable fonts names the families a document's styles fall back to; the templates name
  none since their style defaults were cleaned. The editor ships ten interface languages and
  Romanian is not one: `src/features/documents/editor-strings.ro.ts` is our catalogue, in Word's own
  Romanian terms, passed as `i18n`; a key it leaves out shows in English, which is what to
  look for after upgrading the editor. Our own controls sit in its
  title bar: the revision badge, "Modificări nesalvate" or "Salvat", "Descarcă", and
  "Salvează", which is also Ctrl+S. While a draft still reads `DE COMPLETAT`, the bar also has
  "N locuri de completat" (`UnfilledNavigator`, over the editor's `useDocumentSearch`): each
  press selects the next one and brings it into view, so what is typed takes its place, and
  the count follows the text. The mark is not coloured in the file on purpose: what is typed
  over coloured text inherits the colour, here and in Word, and would be issued with it. Unsaved means the document's revision differs from the one
  at load or at the last save, because opening a file reports layout changes of its own.
  Saving sends the bytes to `PUT /documents/{documentId}/draft/file`; a `409` says the draft
  is gone and to download the file, and "Descarcă" always gives what is on screen, edits
  included. Leaving with unsaved changes asks first, in the app and when closing the tab. A
  document the editor cannot lay out throws outside React and never reports ready: an error
  on the page before that, or 30 seconds of silence, shows a message with the download
  instead. The list links every title to this page and marks a draft saved from here as
  "Modificat", which "Generează din nou" then names as what would be lost. An issued document
  opens for reading with "Modifică" in the title bar, which starts the same draft in place:
  the page loads the new revision and becomes editable.

- `/clienti/:clientId/documente-su`: the "Documentație SU" section, right after "Documentație
  SSM", for every client ([ADR 016](architecture/adr-016-fire-safety-documents.md)). It is the
  same `DocumentsCard`, editor page and generation dialog, given the set: `document-sets.ts`
  holds each set's copy and routes, and `setParams` leaves the occupational safety set's
  requests and query keys as they were (`?set=fire_safety` for the other). Its pack is the
  seven sections of the provider's binder under their numbers (`fireSafetyDocumentSections`,
  whose ids are the route's `?section=`), each holding its type keys in the binder's order, and
  "Alte documente PSI" for a type this build does not know. A document the client does not have
  yet is a muted "Negenerat" row, with no link or menu. Every
  document of the binder is built since ADR 019, so the tab plans nothing and the "În
  pregătire" rows it showed until then are gone. Section 7, "Documente pentru inspectorat", holds
  the site sheet 7.1 and the evaluation report 7.2, with no cover. The report is a dated type (ADR
  020, amended 2026-12-06): one per half-year, for every client. Its newest half-year is the row,
  titled "Raport de evaluare, semestrul II 2026" from `datedTitle` (the browser tab names it the
  same way, after its number: "7.2 Raport de evaluare, semestrul II 2026"), and the earlier
  half-years fold under a "Semestrele anterioare (n)" row, closed until clicked, each half-year a
  row of its own with its own menu; an upload from a half-year's row sends it as `?period=`. The
  section's counts take the newest half-year only, and only from the half-year that ended last
  on (`madeForNow`, as the clients list counts it): an older newest report leaves a "Negenerat"
  row with every half-year folded under it. Under 10 current employees decisions 8 and 9 and the
  site sheet, and the installation register unless the client has an installation it keeps,
  which the API names under `notApplicable`
  ([ADR 020](architecture/adr-020-fire-safety-from-ten-employees.md)), are no part of the pack,
  so section 7 holds the report alone. Its dialog states the headcount and what it means for
  those four documents (`fireSafetyHeadcountRule`: generated from ten, not generated under ten,
  kept once they exist; under ten, whether the register is generated, from `notApplicable`), as
  the SSM dialog does for decision 1.5, and asks the date, "Numărul primei decizii SU" (1 to
  9991, the other decisions numbered by their places in the binder; asked in either set only while
  the client has no decision of it), "Semestrul de referință"
  and "Anul", the half-year the report is made for, the current one proposed and sent as
  `period`. Once nothing else is missing the card keeps a "Generează pentru alt semestru"
  button, since another half-year is always one more document;
  every missing code leads to its field as in the SSM dialog, and the toast of a save leads back
  to this tab's form. A `503` says that
  the PSI templates are not available yet. The archive dialog counts the drafts of both sets;
  the clients list's "Documentație PSI" counts this set, apart from "Documentație SSM".

- `/oferte`: "Oferte", an entry of the sidebar that only an owner gets. A lead is a
  client in an earlier stage (ADR 007), so the pages reuse the clients' parts over the same
  routes of the API: the list is `GET /clients?stage=lead` on the shared data table, with
  "Active" and "Arhivate" in the URL, and a row menu with "Modifică", "Transformă în client…"
  and "Arhivează…". Its columns are the company with the CUI under it, the contact with the
  email or phone under it (both truncated), the declared workers, the contract's state with the
  day it got there (amber for "Primit" and for "link expirat", a sent contract whose last return
  link has passed), and the day it was added. It searches by `q` like the clients list and
  filters by the contract's state (`contractState`, repeated) through the shared `ListFilters`,
  except under "Arhivate"; it sorts by name (the default), workers, contract and date added,
  all in the URL. A specialist who types the address is
  told that leads are the owners'; for them `/oferte/:id` is the not-found screen, because the
  API answers `404`. `/oferte/nou` and `/oferte/:id/editare` are `ClientForm` with the lead's
  wording, the contact section right after the identification, and the lead's page as where
  they return. The contact section is also on the client form, last.
- `/oferte/:id`: the company's summary, the contact (`ContactCard`), and the owners' notes
  (`OwnerNotesCard`: a text area saved with `PUT …/owner-notes`, "Modificări nesalvate" until
  then, read-only for an archived company). "Arhivează…" opens the clients' archive dialog,
  which for a lead speaks of leads and does not look for draft documents. "Transformă în
  client…" opens `PromoteLeadDialog`, which says that the whole team will see the company,
  that the notes stay the owners', and that it cannot be undone; then `POST …/promote`, a
  toast, and the client's page. An archived lead shows a banner with "Reactivează…" and
  neither of the other two. The two addresses of one record lead to each other: the client
  layout redirects a lead to `/oferte/:id`, and the lead loader redirects a client to
  `/clienti/:id/detalii`, so a link kept from before the promotion still works.
- The service contract (`src/features/service-contracts`): `ServiceContractCard` is on the lead's page
  and, for a client, in "Contract", a section only an owner gets (a specialist who types
  the address is told what is there and whose it is, and nothing is asked of the API). It is
  two cards. "Detaliile contractului" keeps what the app reads about the contract: the number,
  which starts from the API's suggestion and says so, the two dates, the duration, the
  renewal, and who signs for the client, which is saved on the client because a lead has no
  other form for it. There is no choice of services: every contract covers both (ADR 007). Once saved it shows as a summary with "Modifică",
  so that the form does not stand between the owner and the contract on every visit.
  "Contractul" is the document: a sentence on where it stands, its badges, and its actions.
  Until it is issued, a notice says that prices are written by hand over `DE COMPLETAT` and
  how the editor finds them. While something is missing, a warning groups it by where it is
  filled in, with a link to each place: the organization's two sections, the company's own
  form, the details form. "Generează contractul" waits for saved details and for nothing
  missing, and says which in its title;
  over a draft it asks first, because prices written by hand are lost. The contract then
  shows as a document: "Ciornă · rev. N", "Emis · rev. N", "Modificat", and "Date modificate"
  when `draftOutdated`. It opens in the editor, downloads as Word or PDF, is issued behind a
  confirmation that asks a second time while `DE COMPLETAT` is left (where the prices go),
  and its draft can be deleted. An issued contract has "Trimite prin email…"
  (`SendContractDialog`): the address starts as the contact's, a note is optional, and the
  dialog says that the PDF goes out in the owner's name, with replies and a copy to them. The
  card then shows "Trimis" and "Revizia N a fost trimisă la … pe …", and the button reads
  "Trimite din nou…". Without a PDF the button is disabled and says to send the download
  instead. The leads list has a "Contract" column from `serviceContractState`: Fără contract,
  Ciornă, Emis, Trimis, Semnat. Under an issued contract a line offers "Atașează exemplarul
  semnat" (a PDF, from a hidden file input), and once attached says which revision has it,
  with "Descarcă", "Înlocuiește" and "Elimină" behind a confirmation. `PromoteLeadDialog`
  warns, without stopping, when the contract in force has no signed copy; it is told through
  `signed`, left out while the contract is still loading so the warning never flashes for a
  signed one.
- Imports from documents ([ADR 030](architecture/adr-030-import-from-documents.md)), in
  `src/features/imports/`. "Adaugă cu AI" on `/clienti` opens `/clienti/import/nou`.
  "Importă cu AI" in the client's header opens `/clienti/:clientId/import` with its name and CUI.
  Both pages share the credit estimate and mobile action bar with the training sheets upload.
  The page takes files, a folder (`webkitdirectory`, or a dropped folder read through
  `webkitGetAsEntry`) or a ZIP, which `fflate` opens in the browser: entries past 20 MiB are
  never inflated, paths that climb out are dropped, and `.7z`/`.rar` are refused with
  "Dezarhivează-l și trage folderul aici". Before anything is sent it lists what will be read,
  with a searchable list grouped by folder or ZIP, individual removal, thumbnails for loose
  photographs, and what is set aside (types not read, empty or oversized files, system files
  counted). Past 150 files or 100 MiB it asks for fewer. "Încarcă și citește" hashes each file
  (SHA-256, Web Crypto), creates the import, registers the files in batches of 50, uploads each
  straight to the `imports` bucket with the member's Supabase session (`import-storage.ts`,
  three at a time, one retry), and starts the reading; files that would not go up are offered
  again or left out. The import's page, `/clienti/import/:importId`, polls `GET
/imports/{id}` every 3 s while it runs and shows the four steps, the documents read together
  ("În lucru") and the scans one by one, then the files grouped as failed, documents, scans,
  sheets kept for the employee import (thumbnails through `GET …/source`, from the photograph's
  converted JPEG when there is one; a HEIC only once it exists), set aside (with "Citește-l totuși" once the proposal is ready) and another
  company's, with "Importă-le separat" calling the split. On `/clienti`, "Importuri din
  documente" lists the open imports above the table, each row reading its own import for the
  step, the files and what waits for the member, and a toast says when one becomes ready.
- The review of a ready import (`review-*.tsx`). The hub lists the API's `blockers` as links to
  their rows (`blockerLink` words each), an existing client's kept values under "De verificat",
  and the seven sections with a status each ("Alegere necesară", "N date lipsă", "De verificat",
  "Gata"), then the button that creates or completes the client, inert while anything blocks.
  A section page, `/clienti/import/:importId/:section`, puts its choices first as radio groups,
  then its values: for a new client by group, each group turning into its form in place on
  "Schimbă" (the client card's own fields and checks for the company and contact data); for an
  existing client (variant E2) as "Se adaugă", "Diferă de aplicație" (the app's value kept, with
  "Folosește valoarea din documente") and "Rămân la fel", against `GET /clients/{id}`, its
  document details and its fire-safety data. A workplace or a position opens the app's own dialog
  in its draft mode (`draft` on `WorkplaceDialog` and `JobPositionDialog`, which hands the
  values back instead of saving a row); the other items open `ItemEditDialog`. Items and values
  only another company's passages give are listed unticked. On "Apărarea împotriva incendiilor",
  the means files count differently ("Câte mijloace de stingere sunt") come first, one row per
  kind and workplace with each file's total, rooms and "Vezi în document" (a count of means with
  no workplace says so, or names the workplace written that none read matches, and so does the
  hub's link); until one is picked
  their entries stay out of the list and of what confirming creates, then only the chosen
  file's are listed. An entry the document gives without a number says it is taken as one. The
  smoking place, where it applies, and each kept workplace's assembly point (a card "Punctul de
  adunare" after the workplaces) are decision rows (`FactRow`): the value read with its files and
  "Vezi în document", "Altă valoare" or "Lasă necompletat", the spelling pair under a value kept;
  until one is picked the hub names no place and blocks confirming (ADR 041). Into an existing
  client a workplace's point is asked only where the API blocks on it or the member decided,
  since only the API knows the client's own point. After it, the card "Sugestii din activitate"
  (`review-suggestions.tsx`, ADR 041) holds the registered office the import suggests has no
  activity, a decision row with the suggestion (marked "Sugestie din activitate", "Vezi în
  document" on the passages naming the points of work) or "Cu activitate", and one decision row
  per kept workplace with suggested values: each value in a small box with its mark, its files,
  "Vezi în document" stepping through every passage it was drawn from, "Schimbă" (a text box, a
  list for the norm) and "Lasă necompletat" or "Revino la sugestie", a value changed or emptied
  showing "Modificat de tine" over the suggestion; then "Păstrează valorile de mai sus" (which
  brings the suggestions back when all were emptied) or "Lasă-le necompletate", which empties
  them all. Until the row is decided the hub links to it and confirming waits; the workplace's
  own row leaves those values to the card. An office with no activity (`inactiveOffices`, the
  payload's rule: one the import creates and the member kept so, or the client's own office,
  matched by `existingId`, name or address against `GET /clients/{id}/workplaces`, that already
  has none) says so on its row, is asked nothing else, and its means, installations and counts
  are left out of the list, the hub, the section summary and the confirm dialog, with one line
  on its row when some were placed there; a count at a workplace left out is not asked either.
  Into an existing client a row is shown only where the API blocks on it or the member decided,
  and the office's decision is dropped once the office is the client's own. The confirm dialog
  adds "Fără activitate la sediul social" and the count of suggested values kept. On a phone the
  decision cards keep their own description. After the installations, the card "Substanțe
  periculoase" asks "Utilizează substanțe periculoase?" with three answers, the two the client's
  card offers, each with the files that give it and "Vezi în document", and "Nedecis", which
  blocks nothing; the answer the documents give is picked, two that disagree wait for the
  member, and silence leaves "Nedecis" with a line saying so. Under "listed" or while it waits,
  the substances follow as rows with the include switch, "Schimbă" for the name and the
  card's "Incompletă" with "Lipsesc clasificarea și cantitatea"; under another answer, one line
  says how many the documents name. Into an existing client whose answer is decided, the row
  offers "În aplicație" and "În documente" instead, also while the documents disagree, which then
  waits for nothing, and a substance the client lists already by
  that name says it is not added again (`GET …/fire-substances`). Every decision goes to `PUT
/imports/{id}/changes` at once, one save after another on the version the previous answered;
  each answer's blockers replace the import's before it is read again, so a note the save settles
  goes at once. A `409` `import_changed` stops saving and offers to reload. The values a member wrote carry
  "Modificat de tine". Confirming shows what is created, added, changed and kept, posts
  `/confirm` with the version, and opens the client's "Detalii" with a notice held in memory for
  that one visit (`import-notice.ts`).
- The library tasks of a client import ([ADR 034](architecture/adr-034-own-instructions-as-app-text.md),
  `src/features/imports/library/`). Below the client's sections and their confirm, the hub shows
  the group "Instrucțiuni proprii", one task per part of `GET /imports/{id}/library-parts`
  (IPSSM, IPSU) with its status, polled every 3 s while a part reads. A task,
  `/clienti/import/:importId/instructiuni/:domain`, counts the identical instructions, lists the
  posts the themes left undecided with their quotes and reasons, and lets the reviewer assign
  included instructions directly to each post. Each choice shows the original numbers, including
  empty articles, and opens the source. Rows reusing one library module share one choice per post.
  Existing library rows also offer the post picker while assignments need review.
  Each new or similar instruction has a row with the include tick, title and category, the posts with a picker, its flags,
  "Sursa" (the source viewer at the cut's first words), "Schimbă" (the instruction form's blocks
  in a dialog), and for a similar one "Ce diferă" and the choice between "Folosește ce ai" and
  "Adaugă ca nouă". Every change goes to `PUT …/library-parts/{part}/changes` as the client
  review's do, one save after another on the version the previous answered. Before the client is
  confirmed its button reads "Confirmă întâi clientul"; confirming the client with parts returns
  to the import's page, which for a confirmed import (`confirmed-hub.tsx`) leads with "Ce mai ai
  de făcut" while a part is neither confirmed nor expired (`isOpenPart`): the parts' deadline
  ("Până pe … · mai ai N zile", `next-steps-model.ts`) and a row per open part with its
  description, its status while it reads or failed, and a button to its page, the first one
  primary. "Gata" lists the client's data, with "Deschide clientul", and each confirmed part with
  "Vezi"; an expired part goes under "Au expirat". Once nothing is open, a green panel says
  "Importul e încheiat." with what was taken and "Deschide clientul", above "Ce am preluat". The
  client's "Detalii" opens with a panel per import while a part is open (`WaitingImportPanel`):
  "N părți de verificat până pe …" by the earliest deadline, the import's day, who and files,
  each open part with its status, and "Verifică importul". Its last section, "Importuri din
  documente" (`client-imports-card.tsx`), lists the client's other confirmed client imports,
  newest first, with their day, who ran them, their files and how they ended ("Încheiat" or what
  expired), each row opening the import; both come from one
  `GET /imports?clientId=&status=confirmed` (`useClientImportGroups`), which for a client's
  client imports has no cap. A
  failed part offers "Citește din nou" (`POST …/retry`).
- The import's risk evaluations ([ADR 036](architecture/adr-036-risk-library-and-import.md),
  `risks-task-page.tsx`, `risk-sheet-card.tsx`, `risks-model.ts`). After the instructions the hub
  shows the group "Evaluări de risc" with one task, "Evaluări de risc", for the part
  `risk_evaluations`, with the same states. The task, `/clienti/import/:importId/evaluari-de-risc`,
  says above its cards how many sheets are left to decide and how many factors to look at, and
  gives each sheet of the proposal a card of decision rows (`decision-row.tsx`, shared with the
  instructions): its posts with the picker, or "Doar în bibliotecă" for a heading that names
  none, asked again when a post picked is no longer the client's; for a post or client-level
  sheet that has factors now (`existingFactors`, the reading's counts while the import has no
  client), "Adaugă după cei existenți", "Înlocuiește" or "Lasă cum e";
  the library choice ("Adaugă în bibliotecă" or "Nu adăuga" for a new sheet, "Ce diferă" with
  "Folosește ce ai" or "Adaugă ca nouă" for a similar one, a similar one asked until picked); the
  entry's name; the work-system texts; and the factors, with a warning when the sheet's
  gravity and probability look swapped (`classes_swapped`), folded to those with a flag or a
  missing class, grouped by component, each with its tick, classes, computed level, measures, plan fields
  and flags as chips. "Modifică" opens the client sheet's factor editor on the proposed factor,
  whose save becomes the factor's change, and ticks it; ticking a factor without its classes
  opens the editor. Rows the reading joined to no sheet or factor are listed at the end. Saving
  and confirming are as the instructions'; `409 evaluation_profile_name_taken` marks the names
  and `422 import_incomplete` the factors its issues name.
- The employee import ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)),
  in `src/features/imports/employees/`. The client's Angajați tab offers three ways: "Adaugă
  angajat", "Importă din fișele găsite în documentație (N fotografii)" while `GET
/clients/{id}/found-sheets` lists sheets no employee import has taken, and "Importă din
  fotografii noi" ("Importă din fișele de instruire" when none were found); the empty list shows
  them as cards, the found sheets with their thumbnails (`GET …/files/{fileId}/download`). An
  open import of the client (`GET /imports?kind=employees&clientId=`) shows above the list with
  "N din M verificați", the day it expires and "Continuă"; the latest of the client's
  last ten confirmed employee imports (`GET /imports?kind=employees&clientId=&status=confirmed`)
  with someone it brought left to invite (`uninvited`) shows as a card, with "Invită în portal
  angajații din fișe": on the visit right after the confirm the import just confirmed, with what
  was created, held in memory for that visit (`employees-imported-notice.tsx`), on later visits
  with the day of the import and how many are left. "Ascunde" hides it for that import in this
  browser (`localStorage`, keyed by the import), and the next import with someone left shows
  instead. The upload page at `/clienti/:clientId/angajati/import/nou`
  (`employee-upload-page.tsx`, with `?found=true` to select the available sheets) reuses
  the client import's selection with the employee caps
  (photographs and PDFs only, 500 photographs or PDF pages with a PDF's pages estimated in the
  browser, 25 MiB a file, 1 GiB in all, two counters), offers the found sheets ("Din
  documentația importată pe …", "Adaugă-le"), warns a client without posts, and before hashing
  makes JPEG and PNG photographs at most 2,000 pixels a side (`shrink-photo.ts`:
  `createImageBitmap` upright by EXIF, `OffscreenCanvas` or a canvas, JPEG at 0.85; a HEIC, an
  unreadable or an already small one goes as it is). It creates the import with `kind:
employees`, adds the chosen found sheets (`POST …/found-sheets`), uploads the rest as the
  client import does, and opens the import's page. While it runs, the page shows four steps and
  the photographs read one by one; once ready, the hub (`employee-hub.tsx`): the progress with
  "Continuă cu" the first person to check, the job titles of the sheets (a near title to
  confirm, a missing one chosen once for all its people or added through `JobPositionDialog`;
  exact ones in a quiet line), the workplaces the same way when the client has several, the
  people by state with those still to check split into "Cu ceva de hotărât" and "Încă
  nedeschise", the photographs no person took (assigned in a dialog or left out), and
  "Creează angajații…". The person page (`person-page.tsx`) has the sticky, collapsible photo
  column (`SheetPageView`: the converted JPEG with zoom, or the PDF at its page), the decisions
  first (post, CNP with the corrected one offered, workplace, values the pages disagree on), the
  data by group with "Schimbă", or for an existing employee "Se adaugă", "Diferă de aplicație"
  (the app's value kept) and "Rămân la fel", the trainings per domain with the hiring block, the
  admission, the paper test, the periodic rows to tick and their tags, and "După import"; a
  number beside a value opens its photograph, full screen on a phone (`SourceDialog`). Moving
  to the previous or next person marks one with nothing to decide checked. What a person still
  needs, the groups and the confirm's counts are pure functions (`employee-review-model.ts`),
  mirroring `@ssm-usor/import`'s payload. Every change goes to `PUT
/imports/{id}/employee-changes`, one save after another on the version the previous answered.
  Confirming names the people still to check, who are left out, posts `/confirm` and opens the
  Angajați tab; a refused value names the person and the field.
- "Sursa" opens `SourceDialog`, near full screen, stepping through every passage that quotes the
  value. A Word file (the `.docx` the import made of a `.doc`) opens in the editor in view mode,
  the passage found line by line with `findMatches` and marked with `useHighlights`; a PDF is
  drawn by `pdfjs-dist` with a text layer, the quote marked on its runs; a page read as an image,
  or a photograph, is shown with zoom and no mark. When the passage is not found the page says
  so. Both viewers load lazily. "Descarcă originalul" asks Storage for the file under its name.
- In "Alte documente", the files of an import (`importId`) are one row among the files, sorted
  by the import's first file like a file and closed at first: "Dosar importat pe …", or "Fișe
  importate pe …" for the scanned PDFs of an employee import (`importKind` `employees`), with
  "N fișiere în M foldere" under it, "Dosar" and the total size as its type, and, opened, its
  folders as rows of their own, five files each until "Arată toate cele N"; a file the import
  did not read says "Necitit la import: …" in amber text. The folder's download button
  fetches its files one by one and stores them in a ZIP built in the browser with `fflate`,
  uncompressed; its menu has "Vezi importul", the import's page (`/clienti/import/:id`, or the
  employee import's under the client). The descriptive sentences moved to the help article
  "Alte documente" (`fisiere.*` topics).
- The editor is one view for both kinds of document. `DocumentEditorView` takes a
  `DocumentSource` (the document, the state of its query, how to refetch and invalidate, and
  the way back); `DocumentEditorPage` builds one from the client's list of documents, and
  `ServiceContractEditor` from `GET …/service-contract`, because that list is the
  documentation set only. "Modifică" on an issued contract works as for any document.
  The title bar, the browser tab, the print toast and the document dialogs and toasts name a
  document by its binder number and title, "3.1 Instrucțiuni proprii …", through the contracts'
  `numberedTitle`; a type outside the binder, such as the service contract, keeps its title.
- `/clienti/:clientId/alte-documente`: "Alte documente", the tab before "Portal", for owners
  and specialists alike, in `src/features/client-files/` ([ADR 013](architecture/adr-013-client-files.md)).
  `ClientFilesCard` lists `GET /clients/{clientId}/files` on the shared data table, edge to edge
  in the tab's sheet, unpaged: every file is read at once, so `clientFileRows` in
  `client-file-list.ts` sorts, searches and filters in the browser and the search keeps the
  choice (`q`, `sort`, `order`, `type`, `added`, the default newest first left out). Columns:
  "Nume", the only flexible one, with one muted line under it, clamped to one line and opened
  in place by a click, joining the folder path (found through a search or filter), "Doar
  admini" with a lock and the note with " · "; "Tip", PDF, Imagine, Word or Excel ("Altul" only
  for a type the contract does not list), with the size under it; "Încărcat", the day with the
  uploader under it; then the download button and the menu. "Nume" and "Încărcat" sort. The
  toolbar holds the search by name and note, "Filtre" with "Tip" and "Mod de adăugare"
  ("Încărcate", "Importate"), the count ("4 din 47 de fișiere" while narrowed), the help link
  and "Încarcă fișiere". While searching or filtering the list is flat: every matching file,
  those of an import folder with the folder's path under the name. Nothing found offers
  "Șterge filtrele", which keeps the search, or "Șterge căutarea" when only a search narrows.
  The cells are fixed columns that read what changes from `ClientFileList`, a context, since
  the table renders each cell function as a component. The row or the name opens a PDF or an
  image in a new tab and downloads anything else; the download button always downloads. For
  the uploader and for owners (`canChange`) the row menu has "Modifică numele și nota", an
  owner's "Doar pentru admini" switch, which changes the row at once and confirms with a toast,
  and "Șterge", behind a confirmation that names the file and says it cannot be recovered.
  "Încarcă fișiere", the empty tab's "Alege fișiere" (a dashed drop area with the help link)
  and files dropped on the tab all open the upload dialog, the dropped files already in its
  list; while the card is on screen a file dropped anywhere else is refused rather than opened
  by the browser in place of the app. An archived client gets the list and the downloads only:
  no dialog, no drop. The same card, titled "Alte documente", is on a lead's page, its search
  and filters kept in the lead page's address beside `focus`, where a notice says that the files stay the owners' until
  promotion and there is no switch. The card lists the client's own files only: an employee's
  files stay on the employee page.
- `/clienti/:clientId/portal`: "Portal", the last tab of a client, in
  `src/features/participants/` ([ADR 022](architecture/adr-022-participants-and-the-portal.md),
  [ADR 023](architecture/adr-023-advanced-electronic-signature.md)). `ClientPortalPage` reads
  `GET /clients/{clientId}/participants` for the administrator and the roster through
  `usePortalRoster`. While the client has no administrator, no administrator invitation and no
  worker with access, `PortalGettingStarted` opens the tab, "Pornește portalul pentru acest
  client", with two equal steps: "Invită administratorul" (the dialog proposes the legal
  representative's name and the contact's address) and "Invită lucrătorii". Otherwise
  `ClientAdministratorPanel` shows the one administrator as a summary list like Detalii's
  (Administrator, with a link to their worker page when they are one; Acces, a badge and a
  date; Intră cu, the address, the channel and the portal's language), with "Revocă accesul",
  or "Retrimite" and "Revocă invitația", as grey buttons on the Acces row; "Invită
  administratorul" shows only while there is neither an administrator nor an invitation for
  one. "Lucrătorii și accesul la portal" (`PortalRoster`) is the client's current workers from
  `GET /clients/{clientId}/employees`, each with its `portal` standing: the Lucrători list's
  search, Filtre (Acces la portal, Post de lucru, Punct de lucru) and pager, its state in the
  address (`?q=&portal=&jobPosition=&workplace=&sort=name|portal&order=&page=`), columns
  Lucrător, Acces (sortable, a badge and a date line) and Intră cu, and on each row Invită
  (opening the employee page's invite dialog), Retrimite with its wait shown under the date,
  or a ⋯ menu to revoke. The count line reads "N cu acces, din M lucrători" from a second
  `?portal=active&pageSize=1` read. Ticking rows, across pages, swaps the toolbar for the
  selection bar ("N lucrători aleși", "Deselectează tot", "Invită selectați (N)"); a choice
  belongs to one search and set of filters, and a chosen worker whose row comes back with
  access or an open invitation leaves it. "Invită lucrători" applies Fără invitație and chooses
  every match through `GET /clients/{clientId}/employee-invitees`, or says nobody is left
  without an invitation; "Invită selectați" reads that endpoint again for the current standing
  and opens `BulkInviteDialog` with the chosen invitees. A client with no current workers gets
  "Clientul nu are încă lucrători", linking the Lucrători tab. Last, "Semnături în așteptare"
  (`ClientSignatureRequests`), the client's pending signature requests as a table sortable by
  worker and by request date, hidden while empty during getting started. An archived client
  gets no checkboxes, no invite or resend and no forest action; revoking stays in the ⋯ menus.
  The employee page keeps its own "Acces la portal" card for that one employee.
- "Invită în portal angajații din fișe" (`BulkInviteDialog` in `src/features/participants/`,
  [ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md), canvas board
  EmpInvite) invites the people of a confirmed employee import at once. `useBulkInvite(clientId)`
  gives `openBulkInvite(importId)` and the dialog to render; `useImportInvitees` and
  `uninvitedOf` tell an after-import notice whether anyone is left to invite. The Angajați
  tab's card (`EmployeesImportedCard`) offers it for the latest confirmed employee import, not
  hidden, with someone it brought current, neither a participant nor invited. The dialog reads
  `GET /clients/{clientId}/imports/{importId}/portal-invitees` afresh on each opening, never
  from the cache, and keeps those rows while open: three cards of what the person meets in the portal (the privacy notice, the act
  adițional, the trainings to come), then "Primesc invitația" (an email or phone on their row),
  "Fără email sau telefon pe fișă" (eight shown, "Arată încă N" for the rest) and "Au deja acces
  sau invitație". Each invitable row is one field, its stored email else phone, and what is
  typed decides the channel (`typedInvitationAddress`), shown beside it; an address that is
  neither, or one typed on two rows, is named under the row on blur, at once when it came from
  the employee's row, and that person is not sent and shows "Neinvitat". Former employees are only named in the note that the typed addresses are saved to the
  employees; a line counts the invitations going by SMS. The footer counts what goes and who is
  left ("Nicio invitație de trimis" while nothing would). "Trimite N invitații" posts to
  `POST /clients/{clientId}/employee-participant-invitations` ten rows at a time, each row then
  showing "Trimisă" or its reason; a request refused as a whole marks its own rows not sent and
  the next one still goes.
  Sending refreshes the participants and the client's employees; closing, the list.
- The employee page's "Documente" tab is the same card for that employee's files
  (`EmployeeFilesTab` in `src/features/client-files/`, [ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)),
  without a heading, with the same search, filters and address keys on its own route: it lists
  `GET /clients/{clientId}/files?employeeId=`, every name and note masked in session replays,
  and its upload dialog names the employee and sends every file with `employeeId`; there is no
  way to choose another employee. Renaming, the owners' switch, deleting and an archived
  client's read-only list work as on the tab. The photographs and scanned page images an
  employee import kept of the employee's paper sheets ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md))
  are one folder row per import, open at first, "Fișe importate pe …", whose download makes
  "Fișe importate ….zip".
- The upload dialog (`src/features/client-files/client-file-upload-dialog.tsx`) has a drop zone with
  "Alege fișiere" and the accepted types and the 25 MB limit under it, the list of chosen
  files (name, kind, size, a button to take each out), an owner's "Doar pentru
  administratori" checkbox that applies to every file in the list (a lead's dialog says
  instead that its files are for owners until promotion), and "Renunță" beside "Încarcă
  fișierul" or "Încarcă N fișiere". Each chosen file is first checked in the browser against
  the contracts' extension list, the 25 MiB limit, emptiness and a 255-character name; a
  refused one shows its reason in the list and is not sent. The rest are queued by
  `use-client-file-uploads.ts` and sent three at a time, each its own `POST` through
  `apiUpload` in `src/api/http.ts`, which sends the `File` with `XMLHttpRequest` because
  `fetch` reports no upload progress. Each row then reads "În așteptare", the percentage, "Se
  verifică…" while the API checks and stores the file, and "Încărcat" or the API's reason in
  Romanian. Nothing can be cancelled once sending starts: "Renunță", the close button,
  Escape, a swipe down and a click outside do nothing until every file has an answer, because a request cut
  off late may still have stored its file. When all of them were stored the dialog closes and
  one toast says what was uploaded; after any failure it stays open, says how many failed,
  and offers only "Închide".
- `/clienti/:id/contact`: the "Contact" section of a client, with the same two cards. The
  notes card is rendered for an owner only, and the API refuses anyone else.

- `/organizatie`: the organization's name, the caller's role as a tag with the help on roles,
  and underline tabs as on a client's page, each its own route; `/organizatie` itself redirects to the team, which is
  what the page is opened for day to day.
- `/organizatie/echipa` ("Echipă"): one table on the shared list table, read whole: the
  members from `GET /organization/members` by name, then, for an owner, the open and then the
  expired invitations, newest first, whatever the sort. Nume (email under it), Rol as text,
  Stare ("Membru", an "Invitat" tag, an amber "Invitație expirată" tag) and, for an owner,
  Ultima activitate (`lastActiveAt`, the later of the last sign-in and the last session
  renewal) and the row's actions: a menu to switch the role or remove a member (not on one's
  own row); on an invitation a Retrimite button and a menu to revoke it. Sorts by Nume and Ultima activitate, in the URL. Above it, the
  plan's places from `GET /organization/seats`, which never asks Stripe
  (`features/subscription/member-seats.ts`): members plus open invitations, counted by the
  invite check's own function, the same number the Abonament meter shows; amber at the limit,
  where an owner in person on a paid Start below Profesional's users gets "Treci pe
  Profesional" as the primary button and "Invită un membru" turns outline. A specialist reads
  "6 membri · 1 invitație în așteptare" instead. At the limit the invite dialog says the
  plan is full instead of showing the form; otherwise the API's `reason` on a conflict decides
  the wording: an address that is already a member or was emailed in the last 10 minutes is
  reported on the email field, the 20-invitation limit on the form. Every change refreshes the
  members, the invitations and the places, and only marks the billing overview stale. Hiding the owner's tools is a courtesy; the API
  and the database enforce the rule.
- `/organizatie/date-firma` ("Date firmă"): what generated documents and contracts print about
  the provider as a company (ADR 005, ADR 007), from `GET /organization/company-details`, in
  the sections of the client form: identification, registered office and phone, legal
  representative, bank account. Every member sees it and an owner edits it. "Caută la ANAF"
  prefills it by CUI like the new client form, the VAT checkbox included, which stays
  editable because ANAF's registry lags a fresh registration. `PUT` replaces every field, so
  an emptied input clears what was saved. The IBAN is checked as typed, with or without
  spaces, and shown in groups of four once saved.
- `/organizatie/abilitari` ("Abilitări"): the certificate of authorization and, in a
  section of its own, the one fire-safety technician (issue #170) with the optional "Autorizație
  ISU" under Legea 307/2006 art. 12² (ADR 019), from
  `GET /organization/authorizations`, with the same rules. The contract card's notice of
  missing data links to whichever of the two sections holds what is missing; the PSI
  generation's rows for the technician and the technician's certificate both open
  `?focus=fire-safety-technician`, at the name until it is saved and at the certificate then.
- `/instructiuni`: the organization's instruction library
  ([ADR 012](architecture/adr-012-own-instructions.md)), in `src/features/instructions/`, an entry of
  the sidebar for owners and specialists alike, titled "Instrucțiuni proprii"
  ([ADR 034](architecture/adr-034-own-instructions-as-app-text.md)) with its help link and no
  subtitle. The page has one tab per domain (amendment of 2026-10-11), "IPSSM" at
  `/instructiuni/ssm` and "IPSU" at `/instructiuni/su`, the abbreviations the documents print,
  as underline tabs, as Teste and Legislație have them; `/instructiuni` opens the
  SSM tab. A tab lists `GET /instruction-modules?domain=` on the shared data table, in pages
  sorted by title (the default, kept out of the URL), category, version date (newest first) or
  use (most first), each module with its category as text, "v3, din 12.10.2026" with its
  article count under it, and "Folosită la", the active clients' posts with "la N clienți"
  under them, "—" when none; the tabs "Active" and "Arhivate" over the table switch to the
  archived ones of the domain, without "Folosită la". The sheet's toolbar is the shared one:
  the search by title (`q`), the "Filtre" panel with the tab's categories (`category`) and
  "Nefolosită" (`usage=unused`, not on Arhivate), the applied strip, and the count, "5 din 64
  de instrucțiuni" while narrowed, then "Scrie o instrucțiune", the page's one main action, on
  Active only (a new module is never archived), on a phone a full-width row of its own under the search; page, sort, search,
  filters and tab are kept in the search. While the tab has no active module, the toolbar keeps
  only Active and Arhivate and "Scrie o instrucțiune" moves into the empty message; a search or filter that finds none
  says so with "Șterge filtrele", which keeps the search, or "Șterge căutarea". The row menu's "Modifică detaliile…" corrects a module's title, category and
  domain; "Arhivează…" and "Reactivează…" ask in a dialog first, which for a module positions
  apply says how many and offers no archiving. There is no upload of Word
  files (ADR 034). "Scrie o instrucțiune" asks for a title (one the library has is refused
  before the form opens), the domain, the tab's by default, the category, among the domain's,
  and "Pornește de la": the guided template or an active module of the domain, whose category
  it takes; it opens `/instructiuni/nou` with them in the search. "Modifică detaliile…"
  changes the title, category and domain, its categories those of the chosen domain, and a changed domain moves
  the module to the other tab with a category of that domain; the
  domain of a module a current position applies is shown read-only with how many positions
  apply it, and a `409` with `instruction_module_domain_applied` (a position applied it in the
  meantime) goes on the field with the reason. A title the library already has is reported on
  the field. Archiving a module a position applies is refused with the positions counted; those of
  archived clients are named apart, with reactivating the client as the way to remove it there.
- `/instructiuni/:moduleId` and `/instructiuni/nou`: the module's form (ADR 034, "Written in a
  guided form"), `instruction-form.tsx`, its blocks in order in a card: a heading is a one-line
  field, an article an auto-growing box labelled "Art. N" by its place among the articles that
  hold text (an empty box reads "Articol nou"; headings are not counted), one paragraph a line,
  markers such as "a)" or "–" kept as typed. Each block has "Adaugă după" (an article, or a
  heading with an empty article), up, down and delete (a toast undoes a delete). Enter in a
  heading goes to the article below. Above the card: the title, the version badge ("Nouă,
  nesalvată" before the first save), the domain, category and article count, and "Titlu,
  categorie și domeniu" (the library's dialog, or for a new module the start dialog, which
  replaces the search), "Lipește text", "Previzualizare" and, once saved, "Descarcă"
  (`GET …/download`). Below it, the line on the "Acte normative" the annex prints by itself. A
  sticky bar holds the save state and "Salvează" (also Ctrl or Cmd+S): it checks the body
  against `instructionBodySchema` (at least one article) and sends `PUT …/body`, saying when
  `changed` is false that the text folds to the current version; a new module is created by
  `POST /instruction-modules` with its body and the page moves to its id. What is saved drops
  empty articles and a heading with no article under it, unless the member wrote it above
  another heading. Leaving with unsaved changes asks first.
  - **The guided template.** A new module from the template starts with the category's sections
    (`guidedTemplates` in `@ssm-usor/contracts`), each a heading over an empty article whose
    placeholder is the section's hint; "Arată un exemplu" under a section's heading puts its
    example into the section's empty article, or adds it after the section's last one. A saved
    heading that reads as a section of the category gets its hint and example back. Started
    from a module, the form opens a copy of that module's body (`GET /instruction-modules/{id}`).
  - **"Lipește text"** takes a whole instruction copied from Word or a PDF, runs
    `splitInstruction` with the module's title and shows the articles and headings it made, the
    title line it dropped and its flags in words (the numbering not read, table rows made
    paragraphs, with their articles), then replaces the text or adds it at the end. Pasting
    several paragraphs into one article box that split into two or more articles offers
    "Împarte în articole" below the box.
  - **A client's name.** The form reads the organization's first hundred clients by name
    (`GET /clients`) and marks an article that names one, folded, without its company form
    unless the name is one word: the box turns amber with "Numește clientul X." under it, and a
    notice above says "Textul numește clientul X. Instrucțiunea se aplică și altor clienți."
    It never blocks the save.
  - **"Previzualizare"** posts the title, domain and current body, saved or not, to
    `POST /instruction-modules/preview` and shows the annex in the Word viewer in view mode, in
    a dialog like the import's source dialog, with "Descarcă previzualizarea".
  - `?version=` opens the version a document annexed, and an archived module opens, as the annex
    prints (`GET …/download`), in the editor in view mode, only to read, in a frame of its own
    height; "Înapoi" leads to the tab of the module's domain. The badge names the version, or
    "Arhivată"; `?version=` reads its number from `GET …/versions/{versionId}` and says whether
    the library has a newer one.
- On a job position's page, after the equipment card, two cards that differ only in their
  title, their domain and their wording: "Instrucțiuni specifice SSM" (`#instructions`) and
  "Instrucțiuni specifice SU" (`#fire-instructions`), the second deciding the fire-safety
  modules apart (ADR 012, amendments of 2026-10-11 and 2026-11-13). Each reads
  `GET …/instructions?domain=` and shows "De stabilit" until the post applies a module, then
  the count; there is no "needs none", as every post applies one of each domain;
  "Alege instrucțiunile" opens the library's modules of its domain
  (`GET /instruction-modules/choices?domain=`) as a checklist by category with a "Vezi" link
  per module. Searching by title ignores diacritics and keeps the full selection count.
  "Scrie o instrucțiune" starts a module in the same domain and warns before leaving
  an unsaved selection. Saving the selection sends
  `PUT …/instructions` with the `domain`. A row's cross removes one module the same way.
  "Copiază de la alt post" adds another position's modules of the domain. The SSM card keeps
  the `instructions-*` test ids and the SU card uses `fire-instructions-*`. The positions table has
  an "Instrucțiuni SSM" and an "Instrucțiuni SU" column, each a text link to its card, amber
  while undecided; the row menu has both cards.
- `ResponsiveFormDialog` and `FormDialogContent` (`src/components/form-dialog.tsx`) keep
  the title and actions in view while the fields scroll. The risk factor and risk zone editors,
  protective equipment entry, occupational medicine answers and work choices, profile application,
  factor copying, training, instruction picker and the positions table's bulk instruction and
  evaluation pickers share this layout. So do workplaces, job positions, responsible people,
  employee position and status changes, member invitations, starting and editing instructions,
  copying instructions or equipment, generating documents, test questions and results, starting
  evaluations, naming profiles and downloading medical sheets. Question previews, missing training
  sheet data and the client's periodic download use the same layout without a discard prompt.
  Work accident forms (including FIAM and statement requests), ITM report dialogs, import
  editors for items, posts, worker fields, trainings and annual tests, and both import
  confirmations also use this layout. Voiding a statement, filing one by code, import
  previews, source documents, instruction text, unplaced pages and abandoning an import
  keep their existing dialogs. The layout also covers the fire safety means (equipment, building,
  installation, substance, periodic check), the portal invitations (one employee, the client's
  administrator, many employees), the Radar zone, renaming and uploading client files, sending
  the service contract, marking a paper signature, the signing agreement's three dialogs, the
  duties sheet signed on paper, and the evacuation plan's new-plan wizard and free-tool
  feedback. Short confirmations and the ones that ask for a reason before destroying something
  stay centred.
  Keep the responsive root mounted and put draft state inside it. The root keeps the closing
  drawer's content through the slide and remounts the draft on every opening. Use `error` for
  save failures above the footer and keep field errors by their inputs. From Tailwind's `sm`
  breakpoint (40rem) they use a centred dialog. Below it (`useIsPhone`) they use a bottom drawer.
  Pass `dirty` to `FormDialogContent` for changes since opening and use `FormDialogCancel` for
  “Renunță”. It follows the same path as Escape, the close button, the backdrop and a downward
  swipe. A dirty form asks before discarding changes. A pending save blocks dismissal entirely.
  After saving, call the owner's `onClose` directly, even if the draft still counts as dirty.
  In `DialogFooter` and `DrawerFooter`, put Cancel first and the main action last. On phones
  the buttons share a row at 44 px tall, with a visible border on ghost buttons. When labels
  need more space, the main action wraps above Cancel.
- Risk evaluations ([ADR 015](architecture/adr-015-risk-assessment.md)), in
  `src/features/risk-evaluations/`. The position page's last card, "Fișa de evaluare a riscurilor" (ADR 036), reads
  `GET …/job-positions/{id}/risk-evaluation`: without an evaluation it says that generating
  waits for it and offers "Începe evaluarea" (`POST …/risk-evaluations` with the position),
  which opens the new evaluation; with one it gives the global level and whether it is over
  the acceptable limit, the factor count and the unacceptable count, and "Deschide fișa".
  The positions table has a "Fișa de evaluare a riscurilor" column from `GET …/risk-evaluations`:
  "Neevaluat" and "Fără factori" in amber, otherwise "Nivel global 2,79" with "12 factori"
  under it, amber over the acceptable limit; it links to the
  evaluation page, as does the row menu. Below the table, the card "Fișe de evaluare a riscurilor în afara
  posturilor" lists the sensitive groups, with "Începe evaluarea" while they have none, and
  the evaluations with a name, each as "Nivel global 1,85 · 4 factori"; "Adaugă o fișă" asks for the name, and a `409` with
  `risk_evaluation_name_taken` goes on the field. These evaluations open on a page of their own
  under `/clienti/:clientId/posturi/fise-de-evaluare/:evaluationId`, the address of the
  section where their card is.
- The evaluation page is the same for both, a full page: a record header titled "Fișa de evaluare a riscurilor · " and the
  position or the evaluation's name, the position (for a position's) and the client as links under it,
  and "Șterge fișa…", which asks first and returns to the position or to the positions; "Rezultatul evaluării", with the
  global level to two decimals, "Acceptabil" or "Peste limita acceptabilă" (3,50), the counts,
  and each component's share as a percentage and a bar (`componentShares`); "Sistemul de
  muncă", edited in place, with the means of production, the work environment and the
  exposure, plus the name, the work task and the persons exposed for an evaluation that is
  not of a position (a position's comes from its activities and employee count, shown
  read-only); and "Factori de risc". Factors are grouped by component in the order of the
  provider's sheet (means of production, work environment, executant, work task), the
  contracts' `sheetComponents` that the documents print in too, then by
  group in the order of each group's first factor, keeping the evaluation's own order
  inside a group. There is no reordering: the API's `PUT …/factor-order` is unused, since
  no list in the app reorders and the grouping already fixes what the sheet prints. A factor
  is a row rather than a table line, so a list of forty stays readable at 360 px: the
  description, the classes in words ("Gravitate 4: Invaliditate gradul III · Probabilitate
  5: o dată la 1 lună – 1 an"), the level as a badge, red above 3, the measures with their kind, the
  deadline and the person responsible, and, in amber, what generating will still ask of it
  (a measure for an unacceptable factor; a deadline and a person for one with measures).
  The row or its menu opens the factor dialog; the menu deletes after asking. The dialog has
  the component, the group with `<datalist>` suggestions from `GET /risk-factor-suggestions`,
  the description, the two classes as selects that name each class (gravity from the
  contracts' `gravityConsequence`, probability from its `probabilityFrequency`: "5 –
  Frecvente, o dată la 1 lună – 1 an"),
  with no class chosen for a new factor, and the level they give as soon as both are chosen;
  the measures as a list of kind and text rows; then the actions, the deadline and the
  person responsible and the observations, each with suggestions. A new factor starts in the
  component and group of the last one. "Copiază de la altă fișă" lists the client's
  other evaluations that have factors and calls `POST …/factors/copy`; "Aplică din bibliotecă"
  lists the library's profiles that have factors, with their counts and global level, as a
  radio list, calls `POST …/factors/apply-profile`, and the toast says how many factors were
  added. "Salvează în bibliotecă…" asks for a name (the evaluation's title by default; a
  `409` with `evaluation_profile_name_taken` goes on the field) and calls
  `POST …/save-as-profile`; its toast opens the new profile, and the evaluation is read again,
  since saving links its factors to the profile. While the evaluation has factors and none is
  in the library, the factors card ends in a band inviting the user to save it there
  (`library-nudge.tsx`), which holds the action; "Nu acum" hides it for that evaluation
  (remembered in `localStorage`), and the header's outline "Salvează în bibliotecă…" shows
  whenever the band does not. Once a factor is in a profile (`sourceProfile`), the card's
  description says which profiles hold how many of the factors, with links
  (`factor-origin-view.tsx`); a row names its profile ("În evaluarea … din bibliotecă") only when the rows differ,
  and the factor dialog says the factor is also in the profile and that edits stay here.
  Every change answers with the whole evaluation, which is written into both ways of reading
  it and refreshes the list and every profile's usage. An archived client gets the page with
  "Salvează în bibliotecă…" as its only action and no band, since the library is the
  organization's.
- The factors card (`risk-factors-card.tsx`) and the factor dialog serve both an evaluation
  and a profile. They take the factors and a `FactorStore` (`factor-store.ts`): saving a
  factor (new or replaced), removing one, refreshing after a failure, and wording a failure.
  `useEvaluationFactorStore` writes through the evaluation's endpoints and cache, and
  `useProfileFactorStore` (`src/features/evaluation-profiles/use-profile-cache.ts`) through the
  profile's. The page passes the extra ways of adding factors ("Aplică din bibliotecă", "Copiază de
  la altă fișă") as the card's `tools`, the empty text, and how the removal dialog ends.
  "Rezultatul evaluării" takes anything with factors and a global level.
- `/evaluari-de-risc`: the organization's risk library ([ADR 015](architecture/adr-015-risk-assessment.md)),
  in `src/features/evaluation-profiles/`, "Evaluări de risc" in the sidebar for owners and
  specialists alike; the interface calls a profile an "evaluare" of the library and a client's
  evaluation its "fișă de evaluare a riscurilor" (ADR 036). The list is the shared data table over
  `GET /evaluation-profiles`, its page, sort, order, status, search (`q`) and filters (`level`,
  `usage`) in the URL, under the tabs "Active" and "Arhivate" with the shared toolbar: the
  search by post, "Filtre" with "Nivel global" (over the limit, within it, without factors) and
  "Nefolosită", the applied strip and the count. Each row has "Nivel global", the stored level
  in the normal colour or red text above 3,50 with "N factori, M inacceptabili" under it, M red
  above 0, or a grey "—" with "Niciun factor"; "Folosită la", the active clients' sheets with
  "la N clienți" under them, or "—"; and "Modificat". The name (the default), the level
  (highest first, those without factors last), "Folosită la" and "Modificat" sort. Empty, it
  says that a profile comes from "Salvează în bibliotecă", from "Evaluare nouă", which moves
  into the message, or from an import. "Evaluare nouă" asks for a
  name, creates an empty profile and opens it; the row menu has "Redenumește…" and "Arhivează…"
  on an active profile, "Reactivează…" on an archived one, and "Șterge…" only for a profile no
  client uses (`inUse` false). Archiving and reactivating ask first in
  `profile-archive-dialog.tsx`, which the profile page shares. The name dialog
  (`profile-name-dialog.tsx`) is one component for starting, renaming and saving an
  evaluation as a profile.
- `/evaluari-de-risc/:profileId`: the profile's name with "Redenumește…", "Arhivează…" or
  "Reactivează…", and "Șterge…" only while no client uses it, a line saying that
  changes do not reach the evaluations it was applied to, and for an archived profile a notice
  that it is out of "Aplică din bibliotecă"; then "Rezultatul evaluării", "Sistemul de muncă"
  and "Factori de risc" as on the evaluation page. The work-system card is the evaluation's own
  (`work-system-card.tsx`), saved through a `WorkSystemStore` as the factors card is through a
  `FactorStore`; on a profile it shows the means of production, the work environment and an
  optional exposure, and says that applying fills only the sheet's empty fields. The factors
  card says that the plan's deadlines and people are copied as defaults and changed on each
  client's sheet. An archived profile stays editable. "Aplică din bibliotecă" lists only active profiles, and says so when
  the one chosen was archived meanwhile. "Unde este folosită" lists `GET /evaluation-profiles/{id}/usage` by client:
  each evaluation with a link and how many of its factors are in the profile, archived clients
  marked. Renaming or deleting the profile, or deleting one of its factors, refreshes every
  evaluation read, since their links and names change.
- `/teste`: the question bank ([ADR 024](architecture/adr-024-knowledge-tests.md)), in
  `src/features/knowledge-tests/`, "Teste" in the sidebar for owners and specialists alike. The
  page is titled "Teste" with the help on the page, and under it the sitting rules from the
  bank's answer, "10 întrebări pe test, extrase la întâmplare · prag de promovare 70 %" (shown,
  never set). Below, one underline tab per test over its list in one white block, as Organizație has them:
  "SSM la angajare" at `/teste/ssm`, "SU la angajare" at `/teste/su-la-angajare` and "SU anual"
  at `/teste/su-anual`, the sidebar's children in the same order; `/teste` opens the first. The
  layout and the tabs share one read of `GET /organization/tests/questions`, without a domain.
  The test codes (TASSM, TASU, TPSU) appear nowhere on the page. A tab's toolbar counts the
  test's questions, "12 întrebări active · 2 ascunse", with "minimum 10" while ten or fewer are
  active, and holds "Adaugă o întrebare", which opens the dialog on that test. The questions
  follow in the printed order, the active ones numbered, each a raised card: the text, under it
  "Predefinită" or "Proprie", the actions at the top right ("Previzualizează", then "Ascunde din
  test" for a built-in or "Modifică" and "Șterge" for an own question; under the text on a
  phone), every option on its own row with the portal's square marker, the correct ones filled,
  tinted and ending in "Corect", "N răspunsuri corecte: lucrătorul le bifează pe toate." when
  several are, and one block with the "Explicație" and the "Temei", whose `citationParts` with a
  `url` are links opening the article on legislatie.just.ro in a new tab and the rest text. A
  hidden built-in folds to one grey line, "Ascunsă, nu intră în test · Predefinită", with
  "Repune în test". At the floor, "Ascunde din test" calls nothing and opens a message under the
  button, "Testul are minimum 10 întrebări active. Adaugă întâi una proprie, apoi o poți ascunde
  pe aceasta.", with "Adaugă o întrebare"; the API's `409 test_below_minimum` opens the same
  message, and any other failure shows under the question. An own question is edited in the
  same dialog, which sends its `replacesQuestionId` back unchanged since the API clears it when
  left out, and deleted after a confirmation. "Previzualizează" shows the question as the portal
  will: "1 din 10", the options as rows that toggle, no answer marked, and under it the
  explanation as it follows a wrong answer, or that there is none.
- The employee's "Instruire SSM" and "Instruire PSI" tabs carry a "Testare" card under the
  training state, from `GET …/employees/{employeeId}/tests`: the domain's test state as a badge
  ("Fără test", "De susținut", "Neverificat pe fișă" in grey, "Promovat", "Anual scadent"; a dash
  for a leaver), what comes next ("Testul la angajare îl așteaptă în portal", "Testul la angajare
  nu a putut fi verificat pe fișă: semnătura nu se vede clar sau lipsește.", "Testul anual este
  scadent din …", "Testul anual urmează la …", or after which training the hiring test appears), a warning line while the
  hiring test is not passed, which blocks nothing, the results newest first (day, grade, source
  "Din portal" or "De pe hârtie", material, examiner) and the attempts in the portal (day,
  "7/10", "Promovat" or "Nepromovat", "În curs"). "Înregistrează un rezultat de pe hârtie" shows
  for the hiring test while it awaits or is unverified, and for the fire-safety annual test once
  a pass exists or while the hiring test is unverified (the API takes any paper annual result) and posts `POST …/tests/results` with the day, today by default, and the
  examiner, proposed from `POST …/trainings/proposal` for the introductory general training: the
  caller as specialist for SSM, the organization's fire-safety technician for PSI. A result's
  "Modifică examinatorul" (or "Numește examinatorul" for a portal pass without one) sends
  `PATCH …/tests/results/{resultId}` with the examiner only; it is offered no more once the
  examiner has signed the test sheet, and a `409 examiner_signed` shows in the dialog. Both
  refresh the card, the employee and both lists. Every portal pass has a "Fișa de test" line: the
  "Instruit" and "Examinator" slots with the records' slot-state badges, "Previzualizează", a real
  anchor to the stored sheet (`GET …/tests/results/{resultId}/sheet/link`, shown inline in a tab,
  fetched anew when a slot changes) as the training sheet's preview is,
  and for a slot `unassigned` or `pending` "Marchează semnat pe
  hârtie", which after a confirmation posts `{ slot }` to `…/sheet/paper-signatures` (an
  `examiner_required` refusal asks to name the examiner first) and refreshes the card and the
  request lists. While `sheet.available` is false (the pass could not draw the sheet up) the line
  says so and "Previzualizează" opens `GET …/tests/results/{resultId}/sheet` in a tab opened
  before the request instead: opening it draws it up and requests its signatures, then refreshes the card and the
  request lists, and a `test_sheet_not_available` or `503 pdf_unavailable` asks to try again in
  a few minutes. A test sheet's signature requests show in "Semnături", on the client's pending
  signatures and in the signing dialog beside the trainings, named by the request's `label` and
  linking to the employee's tab of its domain; one code signs both kinds.
- Test state in the lists: after the two training columns, one "Testare" column with the SSM
  and PSI states as badges, each after its domain's name; chips "Toate / La zi / De susținut /
  Anual scadent / Neverificat pe fișă / Fără test" beside the training chips set `?testState=` the same way ("La zi"
  is passed in both domains, any other chip that state in either), and are hidden on the former
  employees.
- `/legislatie`: the "Legislație" page ([ADR 017](architecture/adr-017-legislation-monitoring.md)),
  in `src/features/legislation/`, the sidebar entry after "Teste" for owners and specialists
  alike, which opens to its four tabs while the page is open, under shorter names ("SSM de
  actualizat", "SU de actualizat", "Modificări", "Acte urmărite"). The number of documents
  behind (`GET /documents/behind/summary`, rows of the list, one per client and type, edited
  drafts included) is a lime pill like Actualizări's: on "Legislație" while its group is shut,
  on the two document entries while it is open, and on the two document tabs.
  `legislation-layout.tsx` keeps the title, with the question mark of the help article
  „Legislație”, and the last check above four underline tabs (`SectionNav` and `TabContent`, as
  on Organizație): `/legislatie/documente-ssm`
  ("Documente SSM de actualizat", where `/legislatie` and the old `/legislatie/documente`
  lead), `/legislatie/documente-su`, `/legislatie/modificari` ("Modificări") and
  `/legislatie/acte` ("Acte urmărite"); the document and acts tabs run edge to edge in the sheet. The last
  check (`last-check.tsx`, `GET /legislation/runs/latest` and `GET /legislation/acts`) is one
  line of facts. First the state: "Verificat azi la 06:17" (ieri, or a date) with a muted green
  check while the last run succeeded within two days, "Verificarea rulează din 06:17" with a
  spinner, "Verificarea de azi nu a reușit" in red, "Ultima verificare: 15 noiembrie, acum 3
  zile" in amber when it is older than two days, "Verificarea nu a rulat încă" in amber. Then
  "Acte citite" (n din total while running or after a failure), "Modificări noi" after a
  success (niciuna, or the number linking to Modificări) and "În analiză" with the acts whose
  change is open, linking to Modificări. A failed run ends the line with "Detalii", which opens
  under it, in red, the run's errors grouped by cause (`run-failures.ts`): "Portalul a răspuns
  520" by status, "Portalul nu a răspuns" for a request with no answer, "Pagina actului are o
  formă neașteptată" for a page that could not be read, "Altă eroare", and "Verificarea s-a
  oprit înainte de final" for a run that failed as a whole; each with how many acts and their
  names. The page reads an error's `kind` and `status`, never its `message`, which is English
  for the logs. The two document tabs (`documents-behind.tsx`) read `GET /documents/behind`
  and keep the types of their set: a toolbar with "N documente la M clienți", the help's question
  mark and the dark "Regenerează toate", then the shared data table, one row per type:
  "Document" (binder number and title, as everywhere in Legislație, and under it the version that makes the oldest client behind, the newest legal one else the
  newest correction, with its kind, or "Instrucțiuni
  schimbate"), "Ce s-a schimbat" (that version's note, or what moved in the instructions,
  and "Vezi modificarea <act>" to `/legislatie/modificari/<id>` for each legal
  change a pending legal version answers, the shown one's first, then, small and grey, the other
  versions regenerating brings the client furthest behind, each with its kind, led by "La
  clientul cel mai în urmă" when the clients stand at different versions), "Clienți" (the count, which opens the row on a table of the
  clients: each linked to that document's row on its client's documents tab, the version it
  came from and what regenerating does: "Emis pe …, primește o ciornă nouă, de emis",
  "Ciornă, se înlocuiește", "Ciornă editată de mână, se sare" in amber) and a grey-green
  "Regenerează", left out when every client has a draft edited by hand. Both buttons confirm
  first, the dialog counting issued documents and drafts and naming the edited drafts left
  alone (`regeneration-copy.ts`), then post `POST /documents/behind/regenerate-all` or
  `POST /documents/behind/regenerate`; a `409` or `503` shows the API's own message, unless
  jobs of the set turn out to be running (a `409` because one already runs, or a failure after
  some started), which the page then follows; a set started only in part names, in amber, the
  types that did not start. While jobs run, a progress row ("Se regenerează: 5 din 9
  documente") replaces the button and each row says "În așteptare", "Se regenerează" or
  "Gata". Everything is followed from `GET /documents/behind/summary`, polled every four
  seconds while it lists a running job, whoever started it: its jobs carry their counts, and a
  job that leaves the list refreshes the documents list, the counts and the dashboard. The
  caller's own starts are batches (one type or a whole set) kept by `RegenerationsProvider`
  (`regenerations.tsx`, in the app shell) in session storage under the account and the
  organization it acts in, so a reload keeps them; jobs started elsewhere are never taken up as
  the caller's, which keeps an admin's starts while acting as a member out of that member's
  notices. A job of a batch that leaves the list is read once,
  `GET /documents/regeneration-jobs/{jobId}`; one the caller can no longer read (`4xx`) is
  dropped, one that cannot be read otherwise is counted as unread in the result. When a batch
  ends, on any page but its tab, a notice of its own shows (closed by its own ×, dismissed at
  sign-out or when the account or organization changes): "<Document>, regenerat la N clienți"
  or "N documente SSM regenerate", the drafts to issue, in amber what failed, and "Vezi
  rezultatul". The tab then shows the result: the new drafts by client with "Deschide
  documentele", and each document that failed, in amber, with the same missing-data rows as on
  the documents tab and
  the same way back to its document. An empty tab says "Documentele SSM sunt la zi".
  "Modificări" (`legal-changes.tsx`, not in the edge-to-edge sheet) holds up to two panels of
  timeline rows (`legal-change-row.tsx`): the form's date in a gutter, the act with its
  subject, a sentence and a small grey line, each row one link to the change's page. "În
  analiză", only while `GET /legislation/changes/open` lists one, has the only amber accent
  (its icon tile) and words each change by its outcome with the units touched ("Nu a fost încă
  analizată." until compared), then "Atinge: …" (the documents its passages touched) or
  "Poate atinge: …" (the documents citing the act; past three titles, counts per set).
  "Aplicate în documente" reads `GET /legislation/changes/applied` 20 a page (`?page=`, the
  shared pager only past one page): the version's note, "A actualizat: …" and, while some of
  the organization's documents are still behind the change, an amber "N documente de
  actualizat" to the SSM documents tab (or SU when only SU ones are). Neither panel has
  changes without impact. With nothing in either, an empty state. A change's page
  (`/legislatie/modificari/<id>`, `legal-change-page.tsx`, `GET /legislation/changes/{id}`)
  has the back arrow, the act's name and subject, "Stare" ("Aplicată în documente pe …",
  "În analiză" in amber or "Fără impact asupra documentelor") and "Forma"; a summary panel
  with the sentence, "A actualizat: <document>, versiunea N a șablonului" (the document linked
  to its tab while behind) or what an open change touches, and, while documents are behind,
  the amber count with clients and the dark "Regenerează documentele": it reads
  `GET /documents/behind` for the change's types, confirms with the tab's dialog
  (`regenerate-confirm-dialog.tsx`) and starts one job per type through `startTypes` on the
  provider, one batch per set. A type answered `409 regeneration_running` or `nothing_behind`
  is passed over; one that fails otherwise is named in amber under "Nu au pornit" while the
  others go on. The button is left out when every document behind is a draft edited by
  hand. Below, "Ce s-a schimbat în lege" (amended units by operation), "În documente" (each
  passage's unit and places, then the law "Înainte" and "Acum" side by side, stacked on a
  phone, deletions struck on the left and insertions marked on the right; long texts behind
  "Ce s-a schimbat") and, small and grey, "Despre forma consolidată" (the form's date, the
  amending acts linked to the portal when their page is known, the day the check found it, the
  day the template was updated and the act's portal page). The provider refreshes every
  `/legislation/changes` query when a batch ends. "Acte urmărite" is
  `GET /legislation/acts` in the shared data table: the act linked to its page on the Portal
  Legislativ with its subject under it, "Domeniu" (SSM, SU or both, from the documents that
  cite it), "Stare" ("În analiză" in amber with the open change's outcome, as Modificări words
  it, linking to the change's page; "Abrogat" in red; "Neverificat" or
  "În vigoare" as plain text), the newest consolidated form ("Forma de bază" for an act read
  with none, with the form the documents follow under it while a change is open) and "Citat
  în" (documents, with the quotes or "doar trimiteri" under it). The page searches (`q`, by
  number, name or subject, ignoring dots, spaces and diacritics), filters (`domain`,
  `status`), sorts (acts with an open change first and then by name when `sort` is absent;
  `name`, `consolidated`, `cited`) and pages by 25 itself (`watched-act-list.ts`). No tab
  carries a sentence of its own; the help article explains the page.
- `?setari=profil`: a form for the user's name and optional professional title backed by
  `PATCH /me/profile`, with the email read-only. The title is printed next to the person's
  name in generated documents; emptying it sends `null`. Saving refreshes `/me`, so the
  account menu follows.
- `?setari=securitate`: TOTP two-factor authentication (enable via QR or manual key, replace
  after confirming with the current authenticator, and code-gated disable) and the password
  change form. Hidden from navigation, search and direct access while `/me` is unresolved or an
  admin acts as a member.
- `?setari=confidentialitate`: the member's two choices of
  [ADR 056](architecture/adr-056-analytics-and-session-replay.md), usage analytics and session
  replay, each saved at once, also while the organization is read-only. A switch shows what
  `choiceAllows` answers, so a choice never made and a grant under an older notice both show as
  off. Choices that could not be read show no switches. While an admin acts as a
  member the section, its tab and its search entry are hidden: the choices would be the admin's own.
- `?setari=documente`: the switch for the SSM Ușor line in generated documents, over a sample of a
  page's end. It saves at once. Owners change it; other members read the value, and on Start it
  is on and locked, with a link to the plans ([document branding](document-branding.md)).
- `?setari=ghiduri`: the [setup guide](#setup-guide) with its progress and **Arată ghidul**, which
  closes the window so that the guide is in sight. On editor and import upload pages,
  the button is off and says why.

"Setări" in the account menu opens the settings over the current page
([ADR 057](architecture/adr-057-settings-window.md)): `?setari=<section>` on the `_authenticated`
layout, a window from 768 px up and below that a page with tabs in the page's place.
`features/settings/settings-sections.ts` lists the sections, `settingsLink(section, field?)` makes
every link to them, and `camp=<field>` puts the cursor in a field as `focus` does on a page.

`src/features/account/use-me.ts` is the one `/me` query the shell, the dashboard's greeting, and
these pages share. The account menu shows the user's name and organization once it has loaded, and falls
back to "Contul meu" and the email.

Actions that leave the user on the same page (invitation sent, resent, revoked, profile
saved, an employee marked as a leaver or reactivated) are confirmed with a Sonner toast,
mounted once in `src/app/App.tsx`. So is a save that returns to a list, where the new row may be out
of sight on another page or under another sort: a client or an employee added, by name. Errors and field
validation stay inline with `role="alert"`, next to their cause, so they persist.

Sign-out is available from the sidebar account menu on every authenticated route.
Failed sign-out keeps the session and displays a retry action in the shared layout.

## Setup guide

The setup guide ([ADR 031](architecture/adr-031-setup-guide.md)) lives in
`src/features/setup-guide/`. The API answers ids and codes only (`GET /me/setup`,
[API](api.md#setup-guide)); every word is the SPA's, in `steps.ts`: each step's label, the
neutral label once `organizationHasClients` (_Adaugă un client_, groups _Primul tău client_ and
_Prima ta documentație_), the next step's sentence and actions, the lock reasons by code, the
field labels of `missing`, and the notes of a done step (_Făcut de <owner>_ for a specialist,
_Gata_ among several owners).

- `SetupGuideProvider`, in the shell, holds the query, the guide's size and the actions. It hides
  the guide on `editorPage` and `importUpload` routes, while access is read-only, during an impersonation, without
  a membership and once `finished`, and holds it back while the releases load or the update
  dialog shows. During upload, read-only access or impersonation it does not ask for the guide at all, except in
  Setări → Ghiduri. A response that does not parse as the contract, or lacks one of the fifteen steps or
  repeats one, keeps it hidden.
- Three views: expanded (372 px at the bottom right, the four groups as an accordion with the
  next step's group open), collapsed (340 px, _Următorul: …_) and closed (`closed` from the
  API: a pill at the right end of the header, or on a phone a 40 px ring after the subscription
  badge). The pill and the ring reopen it collapsed with `PUT { closed: false }`. On a phone
  the expanded guide is the `Drawer` and the collapsed one a bar docked at the bottom, with a
  spacer so the page's last controls scroll clear of it; its controls are 44 px. Every change of
  view moves the focus to what replaces the control used: the other chevron, the pill or the
  ring after ×, the up chevron after the pill, the new next step (or the heading) after Știu
  deja.
- While the guide is in view, the shell's Toaster moves out of its corner (`toast-offset.ts`): to
  the guide's left on a desktop, above the docked bar on a phone. The phone's sheet dims the page
  and is left alone.
- The first load in a browser opens it expanded (`ssm-usor:setup-guide-opened:<user>` in
  localStorage), later loads collapsed, and a phone always collapsed. The size then lasts for
  the browser session (`ssm-usor:setup-guide-view:<user>` in sessionStorage). Esc collapses it.
- The next step is a card with its sentence, a link per missing field for `company` and
  `authorizations` (`?focus=` with the keys of `organizationCompanyFocus` and
  `authorizationsFocus`), the actions, and **Știu deja** on the eleven member steps. Every other
  step is a row leading where its first action does; a skipped one has **Anulează**, a locked one
  a padlock and its reason in a tooltip (inline on a phone), and an organization step a
  specialist cannot do neither link nor button. Following a link from the sheet collapses it.
- The member is done once every step with `canDo` is done or skipped, so a specialist is not
  held by an organization step left to an owner. With no next step before that, the collapsed
  line reads _Așteaptă administratorul_ while a step waits on the organization's data.
- When the member is done, the guide shows expanded with _Gata_, also when it was closed to
  the pill; collapsing or closing it sends `PUT { finished: true }` (with `closed: false` if it
  was closed) and it leaves for good. Setări → Ghiduri's **Arată ghidul** sends
  `PUT { closed: false, finished: false }` and shows it collapsed; while read-only or
  impersonating the button is disabled, with the reason under it.
- The query client's `MutationCache` invalidates the guide 300 ms after the last of a burst of
  successful mutations but the guide's own, so a step ticks while it is in view, unless the
  cached guide is finished; the provider also refetches, when stale (10 s), on each route change
  until it is finished, and when Setări → Ghiduri opens. The guide's own writes cancel a refetch in flight
  first, so it cannot undo them.
- PostHog gets `setup_guide_expanded`, `setup_guide_collapsed`, `setup_guide_closed`,
  `setup_guide_reopened` (`from: pill | settings`), `setup_step_clicked` (`step`, `action:
form | open`), `setup_step_skipped`, `setup_step_unskipped`, `setup_step_done` (a step a
  refetch shows done that was not before, in this page's life) and `setup_guide_finished`.

`createAccount` in the flow tests closes the guide on the profile it writes when given a full
name, since the window would cover a corner of the flow's pages; without one it writes no
profile and the guide shows. `e2e/flows/setup-guide.spec.ts` opens it with `openSetupGuide`. The flows that create an account through the app (registration, an accepted
invitation) close it on arrival.

## Actualizări

What members read about each release, its **update**
([ADR 026](architecture/adr-026-updates-and-release-review.md)), lives in
`src/features/updates/`. The app has no dialect: the release workflow parses the
release body into the `releases` table, and the app reads the rows through `GET /releases`,
never the body. Each line keeps the inline Markdown it was written with, as the release on
GitHub shows it, so every place that shows update text goes through `InlineMarkdown`, which
renders bold, italics and code spans as elements and never as HTML. `use-releases.ts` is the one query everything shares: keyed by the signed-in
user, since `unread` is per account, and kept fresh for five minutes. The shell reads it for the
sidebar badge, the footer link and the dialog, the two pages read it, and their route loaders
fill it first with `releasesQueryOptions`. The release page finds its row in the list instead
of calling `GET /releases/{tag}`; a tag that is not in the list is the not-found screen.
`useAcknowledgeReleases` posts the newest tag to `POST /releases/acknowledge`, which covers
everything published so far, marks those rows read in the cache, and refetches; a failure is a
toast, and with nothing unread it sends nothing.

- The dialog (`update-dialog.tsx`) is mounted by the shell only while a release is unread, and
  shows the newest one: the sand panel with the hanging calendar tag (`release-tag.tsx`) and the
  publication day, then the headline, the lead, up to three new features with their icons (or,
  in a release without features, up to three improvements and fixes, each with a check), and on
  desktop "și încă N îmbunătățiri" for the rest. **Am înțeles** acknowledges through the newest
  release. The cross, Escape and a click outside dismiss it for the browser session only: the
  tag goes to `sessionStorage` (`dismissal.ts`), so a reload keeps it closed, the badge stays,
  and only a newer release opens it again; where storage throws, as in some private windows, it
  shows again on the next load. **Vezi detaliile** dismisses it and opens the release's page.
  Under 768 px (`useIsMobile`) it is a bottom sheet with a smaller tag, the feature titles alone
  and no count. It never opens on `/actualizari` or a release page, which show the same thing.
- The sidebar's footer holds "Actualizări" (the `megaphone` icon; `sparkles` marks AI features),
  above "Ajutor" and "Raportează o problemă", with a lime badge ("2 noi") while releases are unread; the icon rail hides the badge. The page footer's
  "Versiune 2026.10.24" links to that release's page when the build's `VITE_RELEASE_TAG` has a
  row in the list, and stays plain text otherwise, as on non-prod and local builds.
- `/actualizari` shows one month of releases, newest first: the tag and weekday beside a card
  with the headline, the lead, counts per section ("2 noi", "3 îmbunătățiri", "1 remediere") and
  a "Necitită" mark. The month is the `luna` search param (`2026-11`, the Bucharest month of
  `publishedAt`); without it, or with a month that has no release, the newest month shows. A
  month menu beside the title and links to the newer and older month under the list switch it,
  each month naming its unread count ("2 necitite"). The release page's back arrow and its link
  to the list open the release's month. The line about the first release closes only the oldest
  month. **Marchează toate ca citite** shows while something is unread, in any month. The help
  icon beside the title opens the help topic `actualizari.lista`. With no release yet it says
  "Nicio actualizare încă."
- `/actualizari/<tag>` (tab title: the tag) has the sand header, with the back arrow to the list, then **Ce e nou** as cards with
  the title, the paragraph and "Unde o găsești: …", **Îmbunătățiri** and **Remedieri** as plain
  lists, links to the sections when there is more than one ("Pe această pagină" beside the text
  on desktop, chips above it on a phone), and links to the previous release and to the list.
  Opening the page of an unread release acknowledges everything published so far, as
  **Am înțeles** does.
- Two chunks stay out of the first download: the dialog, which most page loads never need, and
  `feature-icon.tsx`, loaded inside the dialog, since `lucide-react/dynamic` carries the import
  map of every lucide icon. An icon name the build does not know draws `sparkles`.
- The colours are the `--release-*` tokens in `src/styles.css` (sand, its edge and muted text,
  paper, the tag's red, ring and rule, body text, the edge of the "new" square), exposed to
  Tailwind as `release-*`.

The flow test `e2e/flows/updates.spec.ts` cannot rely on the seeded releases, which every local
account sees. `createReleaseUnreadOnlyFor` backdates its account's profile to 2000 and inserts a
release dated the next day: unread means published after the profile was created, so the
release is unread for that account alone, and the test removes it afterwards. The test checks
that the dialog closes for the session while the badge stays, that **Marchează toate ca citite**
clears the marks and the badge, and that the card opens the release page.

## Reload prompts

An open tab keeps running the build it loaded, so the app tells it when that build is stale
([ADR 040](architecture/adr-040-client-contract-and-reload-prompts.md)). Everything lives in
`src/features/reload-prompts/`, mounted once by `App.tsx` beside the toaster, so it also covers
the full-page states. The mechanics the portal shares (the `/version.json` plugin, the watch and
its postponing, the reload stamp) are in `@ssm-usor/spa-runtime` (`./vite`, `./version-watch`).

- **`/version.json`.** The Vite build writes it with the build's commit
  (`{"commit":"<sha>"}`), the same value as `VITE_COMMIT_SHA`. The Worker serves it as a static
  asset, and the tab fetches it with `cache: 'no-store'`.
- **The toast** (`new-version-toast.ts`). A production build fetches `/version.json` when the
  tab becomes visible and every ten minutes while it stays visible; never in `pnpm dev` or when
  the running commit is `local`. A different commit shows a sonner info toast that does not time
  out, with **Reîncarcă**. Closing it stores the announced commit in `localStorage`, so only a
  newer build brings it back. A failed fetch says nothing.
- **The dialog** (`reload-dialog.tsx`, `reload-dialog-store.ts`). `openReloadDialog(cause)`
  opens it: the shared HTTP client calls it on a `426 client_outdated` (with
  `unsavedChange` when the refused request was not a GET), and the window's
  `vite:preloadError` event, cancelled so Vite does not rethrow and TanStack Router does not
  reload by itself, calls it with `'code_file'`. A route error component can call
  `isCodeFileError(error)` and then `openReloadDialog('code_file')`; a second call while the
  dialog is open only adds the unsaved-change line. It has no close button and ignores Escape and
  outside clicks. It is the Radix dialog at every width, styled as a bottom sheet on a phone: a
  `426` mostly answers a save from inside another Radix dialog, whose focus trap and inert page
  would leave a dialog from another library (the base-ui drawer) unreachable. Its line saying
  the typed text stays shows only when the snapshot kept at least one field.
  **Reîncarcă** stamps the time in `sessionStorage`; a dialog that opens within 60 seconds of
  that stamp shows the amber state and counts the button down to the end of that minute.
- **Kept text** (`kept-text.ts`). Only text areas the person typed into are written to
  `sessionStorage` under the page's path and search when the dialog opens: by `name`, else by
  an `id` that React did not generate, with the value they held before the typing. Long text is
  what hurts to retype; a short field is quick to fill again and may hold a CNP, a phone number
  or an email address, so no input is kept. Read-only and disabled text areas, those in an open
  dialog and anything under `data-no-keep` are left out. The first page shown after the reload
  is the only one that can take the text back: on any other page the snapshot is dropped at
  once, so a later visit within the fifteen minutes gets nothing. On the same page each text
  area gets its text back once it
  exists and holds that earlier value again, through the element's own value setter and an
  `input` event so React Hook Form and controlled fields take it; for ten seconds (and three
  after the last fill) a reset that puts the earlier value back is undone, until the person
  types in the field. The snapshot is dropped then, or after fifteen minutes. A success toast
  says so when at least one field came back. The own-instruction form names only the article
  boxes it opened with (`instruction-block-<n>`), since its block ids are counted per visit;
  articles added since are not kept, and a section that was empty opens again to take its
  kept text back.
- **Events.** `update_toast_shown`, `client_outdated_shown` (`client`, `cause`: `426` or
  `code_file`), `reload_clicked` (`prompt`: `toast` or `dialog`) and `typed_text_restored`
  (`count`).

## Search box

The search box ([ADR 052](architecture/adr-052-global-search.md)) lives in `src/features/search/`
and is mounted by `AppShell`, which owns its open state and sends `search_opened`.

- **Opening it.** `SearchTrigger` in the header: a field-like button with the `⌘K` or `Ctrl K` hint
  on desktop, a magnifier icon button on phones. `useSearchShortcut` toggles the box on Cmd/Ctrl+K
  except on an `editorPage`, where the document editor keeps the shortcut for links.
- **Surfaces.** A 640 px `Dialog` anchored 96 px from the top on desktop, with the key hints in its
  footer; the `Drawer` on phones, with the field and "Închide" at the top. `Command` runs with
  `shouldFilter={false}`, since its own filter would hide the near spellings the server returns, and
  with a controlled selection that returns to the first row whenever the rows change.
- **The term.** It lives only in the box's state; the box never puts it in the address or in
  analytics. The row to a list opens that list's own search, whose term is in the address as on
  every list. Analytics and recordings keep no query of an address
  (`addressTemplate`), and recordings mask links in full except for static assets.
  Each opening mounts a fresh body. From `searchMinLength` characters, `useSearchRecords` asks
  `GET /search` 200 ms after the last keystroke and keeps the previous results while it loads.
  Pages and help are matched in the browser at any length (`match.ts`: folded with `searchTerms`,
  every term against the label or a written keyword, a term of one or two letters only at a word's
  start, at most five).
- **Groups.** Clienți, Oferte (owners only), Lucrători, Pagini, Ajutor, each only when it has rows.
  A records group whose `more` is set ends with a row to its list with `?q=`. `pages-registry.ts`
  builds the pages from the sidebar's `navigation` (`src/app/navigation.ts`), the organization tabs
  (`features/organization/organization-sections.ts`), Actualizări, Setări and its sections; on a
  client's pages it adds that client's sections from `client-sections.ts`, on a worker's pages that
  worker's tabs from `employee-sections.ts`. `help-search.ts` matches the article titles and
  headings that `pnpm generate:help-topics` writes to `@ssm-usor/help-topics/topics`; a help row
  opens in the help tab.
- **Recent items.** An empty box shows "Deschise recent", the last five records or pages opened from
  it, kept in `localStorage` under `ssm-usor:search-recent:<userId>`, and not kept at all while an
  admin acts as a member. A page is stored as a
  reference and found again in the registry, so the owner-only and feature rules of the day apply;
  an offer is shown to owners only. Storage that throws leaves the list in memory for the visit.
- **Events.** `search_opened`, and `search_result_opened` with `kind` (`client`, `offer`,
  `employee`, `page`, `help` or `more`) and nothing else. Worker names and the echoed term carry
  `replayMask`.
