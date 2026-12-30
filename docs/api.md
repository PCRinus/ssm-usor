# API foundation

`@ssm-usor/api` runs Hono on a Cloudflare Worker. The SPA signs in directly with Supabase;
the API accepts `Authorization: Bearer <access_token>` and independently verifies it.

## Local configuration

For Auth and Postgres running in Docker, follow [local Supabase development](local-development.md).
The settings below connect the local Worker to hosted Supabase.

Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and fill in:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174
```

Use the same Supabase project URL and publishable key as `apps/app/.env.local`, without the
`VITE_` prefixes. Get the URL from Supabase's **Connect** dialog and the publishable key from
**Settings → API Keys**. The existing project is `https://xvhiwymggufbvjdfywjg.supabase.co`.
The local `.dev.vars` was populated during initial setup; it is ignored by Git. New checkouts
need to copy the example. Wrangler reads `.dev.vars` from the API workspace; restart it after
changing these values. Do not put the API configuration in the repository root `.env`.

```bash
pnpm --filter @ssm-usor/contracts --filter @ssm-usor/discord --filter @ssm-usor/document-engine --filter @ssm-usor/import --filter @ssm-usor/legislation-check build
pnpm dev:api
```

The API is available at `http://localhost:8787`. `pnpm dev` runs the workspaces together.
These checks work without a user account:

```bash
curl -i http://localhost:8787/health
curl -i http://localhost:8787/me
```

They return `200` and `401`, respectively. A successful `/me` request needs a user's Supabase
access token in the Authorization header; the publishable API key is not a user access token.

## Routes and authentication

| Route                                                                  | Access                                | Response                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /openapi.json`                                                    | Public                                | Generated OpenAPI contract                                                                                                                                                                                                               |
| `GET /health`                                                          | Public                                | `{ "status": "ok", "service": "ssm-usor-api" }`                                                                                                                                                                                          |
| `POST /waitlist`                                                       | Public, behind Turnstile              | `202 { "status": "confirmation_pending" }` and a confirmation email                                                                                                                                                                      |
| `GET /waitlist/confirm`                                                | Public, by emailed token              | `303` to the marketing site's confirmed or invalid-link page                                                                                                                                                                             |
| `POST /hooks/supabase/send-email`                                      | Supabase Auth, by signature           | `200 {}` after handing the recovery, signup, password-changed or sign-in code email to the mail Worker                                                                                                                                   |
| `POST /hooks/supabase/send-sms`                                        | Supabase Auth, by signature           | `200 {}` after handing the portal's sign-in code to the SMS Worker                                                                                                                                                                       |
| `POST /auth-limits/refusals`                                           | Public                                | `204`; a Discord alert at most once an hour per limit ([Supabase Auth limit alerts](#supabase-auth-limit-alerts))                                                                                                                        |
| `GET /me`                                                              | Verified, non-anonymous Supabase user | `{ "user", "profile", "membership", "impersonation", "subscription", "smsThisMonth", "creditsThisMonth", "features", "employeesOverStep", "analyticsChoices" }`; null when absent                                                        |
| `DELETE /me/impersonation`                                             | Platform admin past the second factor | `204` after ending the caller's active impersonation, or when none is active                                                                                                                                                             |
| `PATCH /me/profile`                                                    | Verified, non-anonymous Supabase user | The saved profile; creates it when the account has none                                                                                                                                                                                  |
| `PUT /me/analytics-choices/{purpose}`                                  | Verified, non-anonymous Supabase user | The caller's two [analytics choices](#analytics-choices) for the app after `{ granted, noticeVersion }`; `analytics` or `replay`; allowed read-only                                                                                      |
| `GET /me/invitations`                                                  | Verified, non-anonymous Supabase user | `{ "items": [ … ] }`, open invitations sent to the caller's address; no id, no token                                                                                                                                                     |
| `GET /me/setup`                                                        | Verified user with a membership       | The caller's setup guide: the fifteen steps with their state, lock and missing fields, `next`, `clientId`, `ownerName`, `closed`, `finished`                                                                                             |
| `PUT /me/setup`                                                        | Verified user with a membership       | The setup guide after recording `{ closed?, finished? }` on the caller's profile; allowed read-only                                                                                                                                      |
| `PUT /me/setup/skips/{step}`                                           | Verified user with a membership       | The setup guide after skipping a member step (_Știu deja_); idempotent, allowed read-only                                                                                                                                                |
| `DELETE /me/setup/skips/{step}`                                        | Verified user with a membership       | The setup guide after undoing a skip; idempotent, allowed read-only                                                                                                                                                                      |
| `GET /releases`                                                        | Verified, non-anonymous Supabase user | `{ "items": [ … ] }`, every release with its update, newest first, each with `unread` for the caller; not paginated                                                                                                                      |
| `GET /releases/{tag}`                                                  | Verified, non-anonymous Supabase user | One release with its update and `unread`; `404` for an unknown tag                                                                                                                                                                       |
| `POST /releases/acknowledge`                                           | Verified, non-anonymous Supabase user | `{ "acknowledgedThrough" }` after acknowledging every release up to `{ tag }`                                                                                                                                                            |
| `GET /dashboard/summary`                                               | Verified user with a membership       | The dashboard's counts for the organization in one answer; `contracts` and `todo.itmReport` are null unless the caller is an owner                                                                                                       |
| `GET /search`                                                          | Verified user with a membership       | `{ "clients", "offers", "employees" }`, each `{ "items", "more" }`: top five matches for `?q=` (3–100 characters); offers and their workers come back empty for non-owners ([ADR 052](architecture/adr-052-global-search.md))            |
| `POST /organization`                                                   | Verified user without a membership    | `201` with the new membership, after creating the organization                                                                                                                                                                           |
| `GET /organization/members`                                            | Verified user with a membership       | `{ "items": [ … ] }` with names, emails, and roles                                                                                                                                                                                       |
| `PATCH /organization/members/{userId}`                                 | Owner                                 | `204` after changing the member's role                                                                                                                                                                                                   |
| `DELETE /organization/members/{userId}`                                | Owner                                 | `204` after removing the membership; the account stays                                                                                                                                                                                   |
| `GET /billing`                                                         | Verified user with a membership       | The Abonament tab: `{ subscription, usage, catalogue, owner }`; `owner` is null except for the owner in person                                                                                                                           |
| `POST /billing/preview`                                                | Owner in person                       | What `{ plan, step, interval }` costs today and at the renewal, and what keeps it out                                                                                                                                                    |
| `POST /billing/subscription`                                           | Owner in person                       | `201 { clientSecret, intent }` after creating the Stripe subscription                                                                                                                                                                    |
| `PATCH /billing/subscription`                                          | Owner in person                       | `{ clientSecret, intent }` after changing it, at once or at the renewal                                                                                                                                                                  |
| `POST /billing/subscription/cancel`                                    | Owner in person                       | `204` after setting the cancellation, or dropping a plan chosen in the trial before 2026-11-14                                                                                                                                           |
| `POST /billing/subscription/resume`                                    | Owner in person                       | `204` after withdrawing a pending cancellation                                                                                                                                                                                           |
| `POST /billing/portal-session`                                         | Owner in person                       | `201 { url }`, Stripe's page for the card                                                                                                                                                                                                |
| `PUT /billing/invoice-email`                                           | Owner in person                       | `{ email }`, where the invoices go; null for the owner's email                                                                                                                                                                           |
| `GET /billing/invoices/{stripeInvoiceId}/pdf`                          | Owner in person                       | `{ url, fileName, expiresAt }`, a one-minute link to our copy                                                                                                                                                                            |
| `PUT /billing/extras/{kind}`                                           | Owner in person                       | `{ unavailable, sms, credits }` after setting `{ ceilingEuros }` (1–500, or null for off) for `sms` or `credits`                                                                                                                         |
| `POST /billing/stripe-webhook`                                         | Stripe, by signature                  | `200 { received: true }` once the event is handled or was already                                                                                                                                                                        |
| `GET /organization/invitations`                                        | Owner                                 | `{ "items": [ … ] }`, open and expired invitations                                                                                                                                                                                       |
| `POST /organization/invitations`                                       | Owner                                 | `201` with the invitation, after emailing the link                                                                                                                                                                                       |
| `POST /organization/invitations/{invitationId}/resend`                 | Owner                                 | The renewed invitation, after emailing a fresh link                                                                                                                                                                                      |
| `POST /organization/invitations/{invitationId}/revoke`                 | Owner                                 | `204`                                                                                                                                                                                                                                    |
| `POST /invitations/lookup`                                             | Public, by emailed token              | What the accept page shows, including `accountExists`                                                                                                                                                                                    |
| `POST /invitations/accept`                                             | Public, by emailed token              | `201` after creating the account and the membership                                                                                                                                                                                      |
| `POST /invitations/join`                                               | Verified user, by emailed token       | The signed-in account joins the organization                                                                                                                                                                                             |
| `GET /clients`                                                         | Verified user with a membership       | `{ "items": [ … ], "page", "pageSize", "total" }`, active clients, or `?status=archived`; `?page=&pageSize=&sort=&order=`                                                                                                                |
| `POST /clients`                                                        | Verified user with a membership       | `201 { "client": { … } }`                                                                                                                                                                                                                |
| `GET /clients/{clientId}`                                              | Verified user with a membership       | `{ \"client\": { … } }`, archived or not                                                                                                                                                                                                 |
| `GET /clients/{clientId}/overview`                                     | Verified user with a membership       | `{ "overview": { … } }`: Client Home counts and section states, including `missingDataCount`, `waitingDataCount`, and `missingData` by section covering both blocking gaps and unresolved waiting documents (`9.2` and `14`)             |
| `PUT /clients/{clientId}`                                              | Verified user with a membership       | `{ "client": { … } }` after replacing what was entered about it                                                                                                                                                                          |
| `POST /clients/{clientId}/archive`                                     | Owner                                 | `{ "client": { … } }`, archived; nothing under the client changes                                                                                                                                                                        |
| `POST /clients/{clientId}/restore`                                     | Owner                                 | `{ "client": { … } }`, active again                                                                                                                                                                                                      |
| `POST /clients/{clientId}/promote`                                     | Owner                                 | `{ "client": { … } }`, a client from then on; one way                                                                                                                                                                                    |
| `DELETE /clients/{clientId}`                                           | Platform admin; anyone off production | `204` after deleting an archived client outright, with everything under it and its stored files                                                                                                                                          |
| `GET /clients/{clientId}/service-contract`                             | Owner                                 | `{ "contract", "suggestedNumber", "clientRepresentative", "readiness", "document" }`                                                                                                                                                     |
| `PUT /clients/{clientId}/service-contract`                             | Owner                                 | The same, after saving the contract's details                                                                                                                                                                                            |
| `POST /clients/{clientId}/service-contract/generate`                   | Owner                                 | The same, with the contract generated or generated again                                                                                                                                                                                 |
| `POST /clients/{clientId}/service-contract/send`                       | Owner                                 | The same, after emailing the issued PDF to `to`                                                                                                                                                                                          |
| `GET /clients/{clientId}/owner-notes`                                  | Owner                                 | `{ "notes": { "body", "updatedAt" } }`; an empty body when none were written                                                                                                                                                             |
| `PUT /clients/{clientId}/owner-notes`                                  | Owner                                 | The notes after replacing them                                                                                                                                                                                                           |
| `GET /clients/{clientId}/files`                                        | Verified user with a membership       | `{ "items": [ … ] }`, the client's own files, newest first; not paginated; `?employeeId=` for one employee's instead                                                                                                                     |
| `POST /clients/{clientId}/files`                                       | Verified user with a membership       | `201 { "file": { … } }` from the bytes in the body; `?fileName=&name=&note=&ownersOnly=&employeeId=`                                                                                                                                     |
| `PATCH /clients/{clientId}/files/{fileId}`                             | Uploader or owner                     | `{ "file": { … } }` after renaming or annotating it                                                                                                                                                                                      |
| `PUT /clients/{clientId}/files/{fileId}/owners-only`                   | Owner                                 | `{ "file": { … } }` after keeping it for owners or opening it to the team                                                                                                                                                                |
| `DELETE /clients/{clientId}/files/{fileId}`                            | Uploader or owner                     | `204` after deleting the stored file and the row                                                                                                                                                                                         |
| `POST /imports`                                                        | Verified user with a membership       | `201 { "import": { … } }`, an import from documents `uploading`, for a new client or `{ clientId }`; `{ clientId, kind: "employees", addFoundSheets? }` for an employee import                                                           |
| `GET /imports`                                                         | Verified user with a membership       | `{ "items": [ … ] }`, the open imports of `?kind=` (client imports by default), failed ones included, newest first; `?clientId=` for one client's; `?status=confirmed` the last ten confirmed                                            |
| `GET /imports/{importId}`                                              | Verified user with a membership       | `{ "import": { … } }` with its files, progress, other companies, and from `ready` its proposal, changes and blockers                                                                                                                     |
| `POST /imports/{importId}/files`                                       | Verified user with a membership       | `201 { "files": [ … ] }`, the bucket and path each file is uploaded to, after registering `{ files }`                                                                                                                                    |
| `POST /imports/{importId}/start`                                       | Verified user with a membership       | `{ "import": { … } }`, `preparing`, after dropping files never uploaded and queueing the rest                                                                                                                                            |
| `PUT /imports/{importId}/changes`                                      | Verified user with a membership       | `{ "version", "blockers" }` after saving `{ version, changes }`, the blockers as the detail gives them; `409` on a stale version                                                                                                         |
| `GET /imports/{importId}/source`                                       | Verified user with a membership       | Signed links to a source file and its converted file, its text, and where `?quote=` is in it, nearest after `?near=`; `?file=` as the proposal names it                                                                                  |
| `POST /imports/{importId}/confirm`                                     | Verified user with a membership       | `{ "clientId", "fileCount" }` (and `employeeIds` for an employee import) after writing the proposal and the changes in one transaction; `422` lists what blocks                                                                          |
| `POST /imports/{importId}/abandon`                                     | Verified user with a membership       | `204`                                                                                                                                                                                                                                    |
| `POST /imports/{importId}/split`                                       | Verified user with a membership       | `201 { "import": { … } }`, another company's files `{ fileIds }` in a new import, already reading                                                                                                                                        |
| `POST /imports/{importId}/files/{fileId}/read`                         | Verified user with a membership       | `200 { "import": { … } }`, a set-aside file of a ready import read again with the rest                                                                                                                                                   |
| `PUT /imports/{importId}/employee-changes`                             | Verified user with a membership       | `{ "version" }` after saving an employee import's `{ version, changes }`; `409` on a stale version or a client import                                                                                                                    |
| `GET /clients/{clientId}/found-sheets`                                 | Verified user with a membership       | `{ "items": [ … ], "total" }`, the sheet photographs a client import found that no employee import holds                                                                                                                                 |
| `POST /imports/{importId}/found-sheets`                                | Verified user with a membership       | `201 { "import": { … } }` after copying found sheets `{ fileIds? }` into an employee import still uploading                                                                                                                              |
| `GET /imports/{importId}/library-parts`                                | Verified user with a membership       | `{ "parts": [ … ], "posts": [ … ] }`, a client import's proposals for the library, own instructions per domain and risk evaluations, and the posts they apply to                                                                         |
| `PUT /imports/{importId}/library-parts/{part}/changes`                 | Verified user with a membership       | `{ "version" }` after saving `{ version, changes }` of a part `to_review` or `nothing_new`; `409` on a stale version                                                                                                                     |
| `POST /imports/{importId}/library-parts/{part}/confirm`                | Verified user with a membership       | `{ "createdModuleIds", "usedModuleIds", "links" }`, or `{ "createdProfileIds", "evaluationIds", "factors" }` for the risk evaluations, in one transaction; `409` before the client is confirmed                                          |
| `POST /imports/{importId}/library-parts/{part}/retry`                  | Verified user with a membership       | `{ "part": { … } }`, a failed part reading again under its next attempt, charged again                                                                                                                                                   |
| `POST /imports/{importId}/report`                                      | Verified user with a membership       | `204` after recording a member's report of a problem with the import; support is told at most once in 10 minutes                                                                                                                         |
| `POST /imports/{importId}/library-parts/{part}/report`                 | Verified user with a membership       | `204` after recording the report on a library part; support is told at most once in 10 minutes                                                                                                                                           |
| `GET /files/download`                                                  | Public, by signed Storage link        | The file behind `?source=`, named `?name=`; `?disposition=inline` shows a PDF, a JPEG or a PNG                                                                                                                                           |
| `GET /organization/company-details`                                    | Verified user with a membership       | `{ "companyDetails": { … } }`: what documents print about the provider as a company                                                                                                                                                      |
| `PUT /organization/company-details`                                    | Owner                                 | The company details after replacing them                                                                                                                                                                                                 |
| `GET /organization/document-branding`                                  | Verified user with a membership       | `{ "showsBranding", "canHideBranding" }`: whether the next document carries the SSM Ușor line, and whether the plan lets the owner hide it                                                                                               |
| `PUT /organization/document-branding`                                  | Owner                                 | The same after the change; `403` with `branding_not_in_plan` on a plan without the choice                                                                                                                                                |
| `GET /organization/authorizations`                                     | Verified user with a membership       | `{ "authorizations": { … } }`: the certificate of authorization, the fire-safety technician and authorization                                                                                                                            |
| `PUT /organization/authorizations`                                     | Owner                                 | The authorizations after replacing them                                                                                                                                                                                                  |
| `GET /legislation/acts`                                                | Verified user with a membership       | `{ "items": [ … ] }`, the watched acts by name with what the portal showed, each act's subject, domains and citations from the bundled citation index, and its newest open change; not paginated                                         |
| `GET /legislation/changes/open`                                        | Verified user with a membership       | `{ "items": [ … ] }`, open changes newest form first, each with its act, `outcome`, what its passages `touched` and the documents citing the act (`citedBy`); not paginated                                                              |
| `GET /legislation/changes/applied`                                     | Verified user with a membership       | `{ items, page, pageSize, total }`, changes a template version answers, newest form first, `pageSize` 20 (at most 100); each with `updatedDocuments` and the documents still `behind`                                                    |
| `GET /legislation/changes/{changeId}`                                  | Verified user with a membership       | `{ "change": { … } }`, one change with its act's subject, the answering versions and notes, `citedBy` and `behind`; `404` for a change that does not exist                                                                               |
| `GET /legislation/runs/latest`                                         | Verified user with a membership       | `{ "run": { … } }`, the run of the daily check that started last, or `{ "run": null }`                                                                                                                                                   |
| `GET /clients/{clientId}/document-details`                             | Verified user with a membership       | `{ "documentDetails": { … } }`: the representative's name and role, the employee they also are (`legalRepresentativeEmployeeId`, `legalRepresentativeEmployee`) or null, and the training schedule                                       |
| `PATCH /clients/{clientId}/document-details`                           | Verified user with a membership       | The document details after changing the fields sent                                                                                                                                                                                      |
| `GET /clients/{clientId}/workplaces`                                   | Verified user with a membership       | `{ "items": [ … ] }`, registered office first; not paginated                                                                                                                                                                             |
| `POST /clients/{clientId}/workplaces`                                  | Verified user with a membership       | `201 { "workplace": { … } }`                                                                                                                                                                                                             |
| `PUT /clients/{clientId}/workplaces/{workplaceId}`                     | Verified user with a membership       | `{ "workplace": { … } }` after replacing it                                                                                                                                                                                              |
| `DELETE /clients/{clientId}/workplaces/{workplaceId}`                  | Verified user with a membership       | `204` after archiving it                                                                                                                                                                                                                 |
| `GET /clients/{clientId}/responsible-persons`                          | Verified user with a membership       | `{ "items": [ … ] }` by name; not paginated                                                                                                                                                                                              |
| `POST /clients/{clientId}/responsible-persons`                         | Verified user with a membership       | `201 { "responsiblePerson": { … } }`                                                                                                                                                                                                     |
| `PUT /clients/{clientId}/responsible-persons/{responsiblePersonId}`    | Verified user with a membership       | `{ "responsiblePerson": { … } }` after replacing it                                                                                                                                                                                      |
| `DELETE /clients/{clientId}/responsible-persons/{responsiblePersonId}` | Verified user with a membership       | `204` after archiving it                                                                                                                                                                                                                 |
| `GET /clients/{clientId}/fire-safety`                                  | Verified user with a membership       | `{ "fireSafety": { … }, "exists" }`: the fire-safety training schedule, smoking rule and waste                                                                                                                                           |
| `PATCH /clients/{clientId}/fire-safety`                                | Verified user with a membership       | The same after changing the fields sent; the first save creates them                                                                                                                                                                     |
| `GET /clients/{clientId}/fire-equipment`                               | Verified user with a membership       | `{ "items": [ … ] }` on active workplaces, by workplace, kind, agent, capacity and label                                                                                                                                                 |
| `POST /clients/{clientId}/fire-equipment`                              | Verified user with a membership       | `201 { "equipment": { … } }`                                                                                                                                                                                                             |
| `PUT /clients/{clientId}/fire-equipment/{equipmentId}`                 | Verified user with a membership       | `{ "equipment": { … } }` after replacing it                                                                                                                                                                                              |
| `DELETE /clients/{clientId}/fire-equipment/{equipmentId}`              | Verified user with a membership       | `204` after deleting it                                                                                                                                                                                                                  |
| `GET /clients/{clientId}/fire-installations`                           | Verified user with a membership       | `{ "items": [ … ] }` on active workplaces, by workplace and kind                                                                                                                                                                         |
| `POST /clients/{clientId}/fire-installations`                          | Verified user with a membership       | `201 { "installation": { … } }`                                                                                                                                                                                                          |
| `PUT /clients/{clientId}/fire-installations/{installationId}`          | Verified user with a membership       | `{ "installation": { … } }` after replacing it                                                                                                                                                                                           |
| `DELETE /clients/{clientId}/fire-installations/{installationId}`       | Verified user with a membership       | `204` after deleting it                                                                                                                                                                                                                  |
| `GET /clients/{clientId}/fire-substances`                              | Verified user with a membership       | `{ "state", "items": [ … ] }`: whether the client uses dangerous substances, and the list in its order                                                                                                                                   |
| `PUT /clients/{clientId}/fire-substances/state`                        | Verified user with a membership       | `{ "state" }` after setting `undecided`, `none` or `listed`; `none` is `409` while entries exist                                                                                                                                         |
| `POST /clients/{clientId}/fire-substances`                             | Verified user with a membership       | `201 { "substance": { … } }`; `409` unless the state is `listed`                                                                                                                                                                         |
| `PUT /clients/{clientId}/fire-substances/{substanceId}`                | Verified user with a membership       | `{ "substance": { … } }` after replacing it                                                                                                                                                                                              |
| `DELETE /clients/{clientId}/fire-substances/{substanceId}`             | Verified user with a membership       | `204` after deleting it                                                                                                                                                                                                                  |
| `POST /clients/{clientId}/fire-substances/read-safety-sheet`           | Verified user with a membership       | `{ "draft", "droppedCodes", "credits" }`: a product's safety data sheet, the PDF as the body, read into a draft substance for 3 credits; nothing is saved (ADR 018, amendment of 2026-11-11)                                             |
| `GET /clients/{clientId}/fire-maintenance-items`                       | Verified user with a membership       | `{ "items": [ … ] }`: the free rows of the schedules 5.4, by workplace, in their order                                                                                                                                                   |
| `POST /clients/{clientId}/fire-maintenance-items`                      | Verified user with a membership       | `201 { "item": { … } }`, after the workplace's last row                                                                                                                                                                                  |
| `PUT /clients/{clientId}/fire-maintenance-items/{itemId}`              | Verified user with a membership       | `{ "item": { … } }` after replacing it                                                                                                                                                                                                   |
| `DELETE /clients/{clientId}/fire-maintenance-items/{itemId}`           | Verified user with a membership       | `204` after deleting it                                                                                                                                                                                                                  |
| `GET /clients/{clientId}/fire-buildings`                               | Verified user with a membership       | `{ "items": [ … ] }`: the buildings of the active fixed spaces, in workplace order                                                                                                                                                       |
| `PUT /clients/{clientId}/fire-buildings/{workplaceId}`                 | Verified user with a membership       | `{ "building": { … } }`, created the first time; `409` for a mobile site                                                                                                                                                                 |
| `DELETE /clients/{clientId}/fire-buildings/{workplaceId}`              | Verified user with a membership       | `204`, the building cleared, whether or not there was one                                                                                                                                                                                |
| `GET /clients/{clientId}/documents/readiness?set=`                     | Verified user with a membership       | `{ "ready", "missing": [ … ] }`: what generating the set is waiting for                                                                                                                                                                  |
| `GET /clients/{clientId}/documents?set=`                               | Verified user with a membership       | `{ "items": [ … ], "lastGeneration" }` of one set, in its order; not paginated                                                                                                                                                           |
| `POST /clients/{clientId}/documents/generate?set=`                     | Verified user with a membership       | `201 { "created": [ … ], "skipped": [ … ] }`                                                                                                                                                                                             |
| `GET /documents/{documentId}/revisions/{revisionId}/download`          | Verified user with a membership       | `{ "url", "fileName", "expiresInSeconds" }`, a link valid for a minute                                                                                                                                                                   |
| `GET /documents/{documentId}/revisions/{revisionId}/word`              | Verified user with a membership       | The revision's Word file, the own instructions with their annexes appended as sections                                                                                                                                                   |
| `GET /documents/{documentId}/revisions/{revisionId}/annexes/{number}`  | Verified user with a membership       | One annex of the revision as the binder prints it, a `.docx`                                                                                                                                                                             |
| `POST /documents/{documentId}/regenerate`                              | Verified user with a membership       | `{ "document": { … } }` with its new draft                                                                                                                                                                                               |
| `POST /documents/{documentId}/issue`                                   | Verified user with a membership       | `{ "document": { … } }` with its issued revision; the PDF annexes either set's own instructions' modules                                                                                                                                 |
| `POST /documents/{documentId}/draft`                                   | Verified user with a membership       | `{ "document": { … } }` with a draft copied from its issued revision                                                                                                                                                                     |
| `DELETE /documents/{documentId}/draft`                                 | Verified user with a membership       | `204` after deleting the draft and its file                                                                                                                                                                                              |
| `PUT /documents/{documentId}/signed-copy`                              | Verified user with a membership       | `{ "document": { … } }` after attaching or replacing the signed copy of the issued revision                                                                                                                                              |
| `DELETE /documents/{documentId}/signed-copy`                           | Verified user with a membership       | `204` after removing the signed copy and its file                                                                                                                                                                                        |
| `POST /documents/{documentId}/signed-copy/confirm`                     | Verified user with a membership       | `{ "document": { … } }` after accepting the copy received through the return link as the signed copy                                                                                                                                     |
| `POST /contract-returns/lookup`                                        | Public, by emailed token              | What the return page shows: the contract, the parties, and whether the link still takes a copy                                                                                                                                           |
| `POST /contract-returns/download`                                      | Public, by emailed token              | A short-lived link to the PDF that was sent                                                                                                                                                                                              |
| `POST /contract-returns/upload`                                        | Public, by emailed token              | The same as lookup, `received`, after keeping the uploaded PDF as the received copy                                                                                                                                                      |
| `PUT /documents/{documentId}/draft/file`                               | Verified user with a membership       | `{ "document": { … } }` after replacing the draft's Word file                                                                                                                                                                            |
| `GET /companies/lookup`                                                | Member, or confirmed email            | `{ "company": { … } }` from ANAF, by `?cui=`                                                                                                                                                                                             |
| `GET /clients/{clientId}/employees`                                    | Verified user with a membership       | `{ "items": [ … ], "page", "pageSize", "total", "unfilteredTotal" }`, each with its `portal` standing; `?page=&pageSize=&sort=&order=&status=&q=&jobPosition=&workplace=&portal=`                                                        |
| `GET /clients/{clientId}/employee-invitees`                            | Verified user with a membership       | `{ "items": [ … ], "total" }`: the current employees the same `q` and filters match, as invitees, at most 1000                                                                                                                           |
| `GET /employees`                                                       | Verified user with a membership       | The organization's employees across its active clients, each with `client`; `?clientId=&status=&trainingState=&testState=&domain=&q=`                                                                                                    |
| `POST /clients/{clientId}/employees`                                   | Verified user with a membership       | `201 { "employee": { … } }`                                                                                                                                                                                                              |
| `GET /clients/{clientId}/employees/{employeeId}`                       | Verified user with a membership       | `{ "employee": { … } }`, the only response carrying the CNP                                                                                                                                                                              |
| `PUT /clients/{clientId}/employees/{employeeId}`                       | Verified user with a membership       | `{ "employee": { … } }` after replacing what was entered about them                                                                                                                                                                      |
| `PATCH /clients/{clientId}/employees/{employeeId}/status`              | Verified user with a membership       | `{ "employee": { … } }` after marking a leaver (with `terminatedAt`) or reactivating                                                                                                                                                     |
| `PATCH /clients/{clientId}/employees/{employeeId}/job-position`        | Verified user with a membership       | `{ "employee": { … } }` in the new job position                                                                                                                                                                                          |
| `GET /clients/{clientId}/employees/{employeeId}/training-records`      | Verified user with a membership       | `{ "items": [ … ] }`, each record with its `training`, `attendeeCount`, own `signature`, newest first; `?domain=`                                                                                                                        |
| `GET /clients/{clientId}/employees/{employeeId}/training-sheets`       | Verified user with a membership       | `{ "ssm": { ready, missing, stored, sequences, versions }, "su": { … } }`: whether each individual training sheet can be drawn up, or is stored                                                                                          |
| `GET /clients/{clientId}/employees/{employeeId}/training-sheet`        | Verified user with a membership       | `200 application/pdf`, the stored signed sheet, a merged copy, or the sheet built on the spot; `?domain=ssm\|su&sequence=`; `409 missing_sheet_data`, `503 pdf_unavailable`                                                              |
| `GET /clients/{clientId}/trainings`                                    | Verified user with a membership       | `{ items, page, pageSize, total, unfilteredTotal }`, newest first, each with `attendeeCount` and `signatureState`; filters below                                                                                                         |
| `POST /clients/{clientId}/trainings/proposal`                          | Verified user with a membership       | `{ durationMinutes, material, trainer, … }` after `{ domain, phase, heldOn, jobPositionId?, employeeIds? }` (the attendees so far)                                                                                                       |
| `POST /clients/{clientId}/trainings`                                   | Verified user with a membership       | `201 { "training": { …, "records": [ … ] } }`                                                                                                                                                                                            |
| `GET /clients/{clientId}/trainings/{trainingId}`                       | Verified user with a membership       | `{ "training": { …, "records": [ … ] } }`                                                                                                                                                                                                |
| `PUT /clients/{clientId}/trainings/{trainingId}`                       | Verified user with a membership       | `{ "training": { … } }` after replacing its facts and attendees                                                                                                                                                                          |
| `DELETE /clients/{clientId}/trainings/{trainingId}`                    | Verified user with a membership       | `204`, the records deleted with it                                                                                                                                                                                                       |
| `GET /clients/{clientId}/job-positions`                                | Verified user with a membership       | `{ "items": [ … ] }`, by name, each with `employeeCount` and `employeesToTrainCount`                                                                                                                                                     |
| `POST /clients/{clientId}/job-positions`                               | Verified user with a membership       | `201 { "jobPosition": { … } }`                                                                                                                                                                                                           |
| `PUT /clients/{clientId}/job-positions/{jobPositionId}`                | Verified user with a membership       | `{ "jobPosition": { … } }` after the change                                                                                                                                                                                              |
| `DELETE /clients/{clientId}/job-positions/{jobPositionId}`             | Verified user with a membership       | `204`: deleted, or archived when people who left still point at it                                                                                                                                                                       |
| `GET /clients/{clientId}/job-positions/{jobPositionId}/equipment`      | Verified user with a membership       | `{ "items": [ … ], "needsProtectiveEquipment" }`, the position's entries and its decision                                                                                                                                                |
| `POST /clients/{clientId}/job-positions/{jobPositionId}/equipment`     | Verified user with a membership       | `201 { "entry": { … } }`                                                                                                                                                                                                                 |
| `POST …/job-positions/{jobPositionId}/equipment/copy`                  | Verified user with a membership       | `{ "items": [ … ], "needsProtectiveEquipment" }` after copying another position's entries                                                                                                                                                |
| `PUT …/job-positions/{jobPositionId}/equipment/{entryId}`              | Verified user with a membership       | `{ "entry": { … } }` after the change                                                                                                                                                                                                    |
| `DELETE …/job-positions/{jobPositionId}/equipment/{entryId}`           | Verified user with a membership       | `204`                                                                                                                                                                                                                                    |
| `PATCH …/job-positions/{jobPositionId}/protective-equipment`           | Verified user with a membership       | `{ "jobPosition": { … } }` after saying the post needs none (`false`) or taking that back (`null`)                                                                                                                                       |
| `GET …/job-positions/{jobPositionId}/risk-factor-sheet`                | Verified user with a membership       | `{ "riskSheet": { … }, "suggestions": [ … ], "dismissedSuggestions": [ … ], "workplaceIds": [ … ] }`, every answer null for a post without a sheet; `workplaceIds` are the workplaces document 14 describes for the post                 |
| `PATCH …/job-positions/{jobPositionId}/risk-factor-sheet`              | Verified user with a membership       | The same, after changing the answers sent and no others                                                                                                                                                                                  |
| `POST …/risk-factor-sheet/suggestions/{suggestionId}/accept`           | Verified user with a membership       | The same, after saving a suggested value                                                                                                                                                                                                 |
| `POST …/risk-factor-sheet/suggestions/{suggestionId}/dismiss`          | Verified user with a membership       | The same, after setting a suggestion aside                                                                                                                                                                                               |
| `POST …/risk-factor-sheet/suggestions/{suggestionId}/restore`          | Verified user with a membership       | The same, after taking that back                                                                                                                                                                                                         |
| `GET …/employees/{employeeId}/risk-factor-sheet`                       | Verified user with a membership       | `{ ready, reasons, issueDate }`: whether the employee's copy of their post's sheet can be drawn up from the issued document 14                                                                                                           |
| `GET …/employees/{employeeId}/risk-factor-sheet/pdf`                   | Verified user with a membership       | `200 application/pdf`, the copy built on the spot; `?exam=&withRequest=`; `409` with the reason, `503 pdf_unavailable`                                                                                                                   |
| `GET …/employees/{employeeId}/risk-factor-sheet/word`                  | Verified user with a membership       | The same as a `.docx`                                                                                                                                                                                                                    |
| `GET /clients/{clientId}/risk-factor-sheet-copies`                     | Verified user with a membership       | `{ reasons, issueDate, readyCount, leftOut }`: how many current employees have a copy, and who has none and why                                                                                                                          |
| `GET /clients/{clientId}/risk-factor-sheet-copies/pdf`                 | Verified user with a membership       | `200 application/pdf`, every ready copy in one file; `?exam=` (`periodic` when left out) `&withRequest=`                                                                                                                                 |
| `GET /equipment-suggestions`                                           | Verified user with a membership       | `{ "items": [ … ] }`, risks or items typed before; `?field=risk                                                                                                                                                                          | item&query=` |
| `GET /instruction-modules`                                             | Verified user with a membership       | `{ "items", "page", "pageSize", "total", "unfilteredTotal" }`, a page of the library; `?status=archived`, `?domain=`, `q`, `category`, `usage=unused`                                                                                    |
| `GET /instruction-modules/choices`                                     | Verified user with a membership       | `{ "items": [ … ] }`, unpaged, every active module by domain, category and title, for the pickers; `?domain=`                                                                                                                            |
| `POST /instruction-modules`                                            | Verified user with a membership       | `201 { "module": { … }, "body": { … } }`, created with its first version                                                                                                                                                                 |
| `POST /instruction-modules/preview`                                    | Verified user with a membership       | The annex a posted title, domain and body would print, as a `.docx`; nothing stored                                                                                                                                                      |
| `GET /instruction-modules/{moduleId}`                                  | Verified user with a membership       | `{ "module": { … }, "body": { … } }`, with its current body                                                                                                                                                                              |
| `PATCH /instruction-modules/{moduleId}`                                | Verified user with a membership       | `{ "module": { … }, "body": { … } }` after renaming, recategorizing, moving domain, archiving or restoring                                                                                                                               |
| `PUT /instruction-modules/{moduleId}/body`                             | Verified user with a membership       | `{ "module", "body", "changed" }`, the body stored as the next version unless its text is unchanged                                                                                                                                      |
| `GET /instruction-modules/{moduleId}/versions/{versionId}`             | Verified user with a membership       | `{ "version": { … }, "body": { … } }`                                                                                                                                                                                                    |
| `GET /instruction-modules/{moduleId}/download`                         | Verified user with a membership       | The current version, or `?versionId=`, as the annex it prints, a `.docx`                                                                                                                                                                 |
| `GET …/job-positions/{jobPositionId}/instructions`                     | Verified user with a membership       | `{ "domain", "items": [ … ] }`, one domain's modules; `?domain=`                                                                                                                                                                         |
| `PUT …/job-positions/{jobPositionId}/instructions`                     | Verified user with a membership       | The same, after replacing the set of `domain` with `moduleIds`                                                                                                                                                                           |
| `POST …/job-positions/{jobPositionId}/instructions/copy`               | Verified user with a membership       | The same, after adding another position's modules of `domain`                                                                                                                                                                            |
| `GET /clients/{clientId}/risk-evaluations`                             | Verified user with a membership       | `{ "items": [ … ] }`, the client's evaluations without factors, with counts and global levels                                                                                                                                            |
| `POST /clients/{clientId}/risk-evaluations`                            | Verified user with a membership       | `201 { "evaluation": { … } }` for a position, the sensitive groups or another named one                                                                                                                                                  |
| `PUT /clients/{clientId}/sensitive-groups-state`                       | Verified user with a membership       | `{ "state" }` after setting `undecided` or `none`; `none` is `409` while the sensitive groups are evaluated                                                                                                                              |
| `GET …/risk-evaluations/{evaluationId}`                                | Verified user with a membership       | `{ "evaluation": { … } }` with its factors, measures, levels and global level                                                                                                                                                            |
| `PATCH …/risk-evaluations/{evaluationId}`                              | Verified user with a membership       | `{ "evaluation": { … } }` after changing its work system texts or name                                                                                                                                                                   |
| `DELETE …/risk-evaluations/{evaluationId}`                             | Verified user with a membership       | `204`, with its factors                                                                                                                                                                                                                  |
| `POST …/risk-evaluations/{evaluationId}/factors`                       | Verified user with a membership       | `201 { "evaluation": { … } }` after adding a factor with its measures                                                                                                                                                                    |
| `PUT …/risk-evaluations/{evaluationId}/factors/{factorId}`             | Verified user with a membership       | `{ "evaluation": { … } }` after replacing a factor and its measures                                                                                                                                                                      |
| `DELETE …/risk-evaluations/{evaluationId}/factors/{factorId}`          | Verified user with a membership       | `{ "evaluation": { … } }` after removing a factor                                                                                                                                                                                        |
| `PUT …/risk-evaluations/{evaluationId}/factor-order`                   | Verified user with a membership       | `{ "evaluation": { … } }` after reordering the factors by `factorIds`                                                                                                                                                                    |
| `POST …/risk-evaluations/{evaluationId}/factors/copy`                  | Verified user with a membership       | `{ "evaluation": { … } }` after adding another evaluation's factors                                                                                                                                                                      |
| `GET …/job-positions/{jobPositionId}/risk-evaluation`                  | Verified user with a membership       | `{ "evaluation": { … } }`, the position's evaluation, or `null`                                                                                                                                                                          |
| `GET /risk-factor-suggestions`                                         | Verified user with a membership       | `{ "items": [ … ] }`, groups, plan fields or observations typed before; `?field=&query=`                                                                                                                                                 |
| `GET /clients/{clientId}/risk-zones`                                   | Verified user with a membership       | `{ "state", "zones", "suggestions", "ignoredSuggestions", "factors" }`, the zones with their linked factors, the unacceptable factors no zone links grouped as proposed zones, those ignored grouped apart, every factor a zone may link |
| `POST /clients/{clientId}/risk-zones`                                  | Verified user with a membership       | `201`, the same after adding a zone with linked `factorIds` or its own `measures`; the state becomes `listed`                                                                                                                            |
| `PUT /clients/{clientId}/risk-zones/{zoneId}`                          | Verified user with a membership       | The same after replacing a zone and its whole set of linked factors                                                                                                                                                                      |
| `DELETE /clients/{clientId}/risk-zones/{zoneId}`                       | Verified user with a membership       | The same after deleting a zone; the last one leaves the state `undecided`                                                                                                                                                                |
| `PUT /clients/{clientId}/risk-zones-state`                             | Verified user with a membership       | The same after setting `undecided` or `none`; both are `409` while the client has zones                                                                                                                                                  |
| `POST /clients/{clientId}/risk-zone-suggestions/ignore`                | Verified user with a membership       | The same after keeping `factorIds` out of the suggestions, each factor on its own                                                                                                                                                        |
| `POST /clients/{clientId}/risk-zone-suggestions/restore`               | Verified user with a membership       | The same after returning `factorIds` to the suggestions                                                                                                                                                                                  |
| `GET /risk-zone-names`                                                 | Verified user with a membership       | `{ "items": [ { "name", "measures" } ] }`, the zone names used under active clients, each with its latest zone's measures; `?exceptClientId=`                                                                                            |
| `POST …/risk-evaluations/{evaluationId}/save-as-profile`               | Verified user with a membership       | `201 { "profile": { … } }`, a new profile of the library with copies of the evaluation's factors                                                                                                                                         |
| `POST …/risk-evaluations/{evaluationId}/factors/apply-profile`         | Verified user with a membership       | `{ "evaluation": { … }, "addedFactorCount" }` after adding copies of a profile's factors                                                                                                                                                 |
| `GET /evaluation-profiles`                                             | Verified user with a membership       | `{ "items", "page", "pageSize", "total", "unfilteredTotal" }`, a page of the risk library with counts, levels and usage; `status=archived`, `q`, `level`, `usage=unused`                                                                 |
| `GET /evaluation-profiles/choices`                                     | Verified user with a membership       | `{ "items": [ … ] }`, unpaged, every active profile with factors, for "Aplică din bibliotecă"                                                                                                                                            |
| `POST /evaluation-profiles`                                            | Verified user with a membership       | `201 { "profile": { … } }`, an empty profile by `name`                                                                                                                                                                                   |
| `GET /evaluation-profiles/{profileId}`                                 | Verified user with a membership       | `{ "profile": { … } }` with its work-system texts, factors, measures, levels and global level                                                                                                                                            |
| `PATCH /evaluation-profiles/{profileId}`                               | Verified user with a membership       | `{ "profile": { … } }` after renaming, archiving or restoring it, or changing its work-system texts                                                                                                                                      |
| `DELETE /evaluation-profiles/{profileId}`                              | Verified user with a membership       | `204`, with its factors; `409 evaluation_profile_in_use` while clients use it                                                                                                                                                            |
| `POST /evaluation-profiles/{profileId}/factors`                        | Verified user with a membership       | `201 { "profile": { … } }` after adding a factor with its measures                                                                                                                                                                       |
| `PUT /evaluation-profiles/{profileId}/factors/{factorId}`              | Verified user with a membership       | `{ "profile": { … } }` after replacing a factor and its measures                                                                                                                                                                         |
| `DELETE /evaluation-profiles/{profileId}/factors/{factorId}`           | Verified user with a membership       | `{ "profile": { … } }` after removing a factor                                                                                                                                                                                           |
| `GET /clients/{clientId}/employees/{employeeId}/training-sheet/link`   | Verified user with a membership       | `{ "url", "fileName", "expiresInSeconds" }`, a ten-minute link to one stored sheet; `?domain=&sequence=`; `404` while nothing is stored, `409 several_sheets`                                                                            |

`/health` checks the Worker, not Supabase connectivity. `/me` returns the user's ID and email
(nullable), their profile, and their organization with their role. It answers an account
without a membership too, with `membership: null`, and never exposes Supabase metadata.
During an impersonation `membership` is the impersonated user's while `user` and `profile`
stay the platform admin's own, and some acts are refused him
([impersonation refusals](#impersonation-refusals)). `impersonation` is set whenever one is in
force, also when the member has left their organization and `membership` is null, so the
member app can still show and end it.

### Analytics choices

`GET /me` and `GET /portal/me` carry `analyticsChoices`, what the caller chose for that
application about usage analytics and session replay
([ADR 056](architecture/adr-056-analytics-and-session-replay.md)):

```json
{
  "analytics": null,
  "replay": {
    "granted": false,
    "noticeVersion": "2026-12-21",
    "chosenAt": "2026-12-22T09:00:00.000Z"
  }
}
```

A purpose that is null was never answered and is off until it is. `analyticsChoices` itself is null when the read failed: the page
still loads, and the client captures nothing. The choices come with these payloads because PostHog
cannot start before they arrive anyway. They are always the caller's own: during an impersonation
they are the platform admin's, not the member's.

`PUT /me/analytics-choices/{purpose}` and `PUT /portal/analytics-choices/{purpose}` take `granted`
and the version of the notice the person was shown, and answer both choices in the same shape.
Sending the choice in force again records nothing. Neither looks at the organization's access. The
portal's is outside `/portal/participants` because the choice is the account's, whichever client is
open. Capture rules shared by both clients (an earlier notice, a failed read, impersonation) are in
`packages/observability`.

Client routes are scoped to the caller's organization. `src/lib/membership.ts` calls the database
helper `current_membership()` and answers `403 forbidden` when the user has no membership, and
`401 unauthorized` when the token's session has ended.
`POST /clients` validates the body with the Zod schema from `packages/contracts` (CUI checksum,
county list, CAEN format, optional `legalRepresentativeRole` and `registeredOfficeHasActivity`),
stores the CUI as digits, and treats an `RO` prefix as VAT registration. When `stage` is
`'client'` and `registeredOfficeHasActivity` is `true`, it calls the `security invoker` database
function `create_client_with_registered_office` so the client and its active `'Sediu social'`
workplace (`fixed_space`, copying the registered address) are created in one transaction.
`GET /companies/lookup` proxies ANAF's public VAT registry (no CORS, roughly one
request per second) and maps the record onto the client form fields; the form must work without
it. Onboarding looks up the new organization's own CUI, so the route also serves an account with
a confirmed email and no membership, the same accounts `POST /organization` accepts
(`requireConfirmedEmailOrMembership`). It neither throttles nor caches: anyone can sign up and
create an organization, so it was as open before. `PUT /clients/{clientId}` takes the same body
without `legalRepresentativeName`, `legalRepresentativeRole`, `registeredOfficeHasActivity` or
`stage` (the document details own the representative, workplaces own activity, and promotion owns
the stage), and answers `409` for a CUI another client has and for an archived client.
A `409` of these routes carries a `reason`: `cui_taken`, `cui_taken_by_archived` (the holder is
archived, so the caller cannot see it in the list they came from), `cui_taken_by_lead` (the
holder is a lead, which is also the answer when the caller cannot see the holder at all, as a
specialist cannot) or `client_archived`.
Archiving and restoring are an owner's, checked by `requireOwner` and again by a trigger;
repeating either changes nothing and keeps the first date.

`DELETE /clients/{clientId}` deletes an archived client outright, for testing an import with the
same company again, which an archived client's CUI otherwise refuses. Who may call it is the rule
of the import's `usage`: anyone when `ENVIRONMENT` is not `production`, and in production a
platform admin past the second factor only (`adminToolsAllowed` in `lib/auth.ts`); anyone else gets `403`. Every client
response, and each row of `GET /clients`, says it as `canDelete`: true for an archived client
when the rule holds. The handler
reads the client as the caller, so `404` and the policies are as for `GET`, answers `409` with
the reason `client_not_archived` for an active client, and then calls `delete_archived_client`
with the secret key and the caller's organization. Members cannot call that function, so the rule
cannot be skipped through PostgREST. It returns the client's objects, one row
per bucket with all its paths, since the data API answers at most 1,000 rows. The handler removes
them after the rows are gone; a removal that fails is logged with the bucket and the number of
objects, never their paths, and the answer is still `204`. The database records one
`client_deleted` event ([ADR 033](architecture/adr-033-audit-log.md)).

What is known about the provider is two resources, as the organization page shows it.
`/organization/company-details` is the company: its name and registration, `vatPayer`, which
the ANAF lookup fills and which decides the sentence about VAT beside the prices of a
contract, the registered office, `phone`, the legal representative, and `iban` with
`bankName`. `/organization/authorizations` is the certificate of authorization
(`authorizationCertificateNumber`, `…Date`, `…Issuer`), the fire-safety technician with
their certificate, as text (issue #170), `fireSafetyAuthorization`, the inspectorate's
authorization under Legea 307/2006 art. 12^2, one text of up to 200 characters (ADR 019), and
the risk evaluator (`riskEvaluatorName`, `riskEvaluatorTitle`, `riskEvaluatorCertificate`; ADR
015, amendment of 2026-10-22), whom decision 1.2 and the risk assessment name as the coordinator
of the evaluation: the name and the title go together, and a `PUT` with one but not the other is
`400`. Every member reads both and an owner writes them:
none of it is secret, and what is owners-only about a contract is the contract. Everything is
optional and `PUT` replaces all of a resource; generating a document or a contract is what
asks for them. The
IBAN is taken with or without spaces, checked by `isValidIban` (ISO 13616, mod 97) and stored
bare in upper case; `formatIban` prints it in groups of four.

A lead (ADR 007) is a client in an earlier stage and uses the same routes. `GET /clients` lists
one stage at a time, `?stage=client` by default, and `POST /clients` takes `stage`; asking for
leads or creating one is an owner's, `403` otherwise, said by the handler because the policies
would only show a specialist an empty list. For a specialist a lead does not exist: `404` by
id. The client carries `stage`, `contactName`, `contactEmail`, `contactPhone` and `promotedAt`.
`PUT /clients/{clientId}` never changes the stage, and leaves a contact field that is not sent
as it is, so that a form without the contact does not erase it; `null` clears one. Employees,
job positions, workplaces, responsible persons and the documentation set do not start under a
lead: the database refuses with `CLL01`, which `fromDatabaseError` turns into `409` with the
reason `client_is_lead`. `POST /clients/{clientId}/promote` turns an active lead into a client; the database stamps
`promotedAt` and who did it. Promoting a client changes nothing, an archived lead answers
`409` with `client_archived` and is restored first. The owners' notes, `…/owner-notes`, are one free text per client or
lead, up to 5000 characters, never readable by a specialist, before or after promotion.

Each client of `GET /clients` also says what is left to do, from the view `client_list` in one
read (no request and no query per row): `documentation` for the occupational safety set and
`fireSafetyDocumentation` for the fire-safety set, each with `state` (`none` while no document
of the set has a revision, `issued` when every document that applies has an issued revision,
`in_progress` otherwise), `issuedCount`, `totalCount` and `lastGeneratedAt`. The view counts the
total over what the set's tab lists: the built-in documents that apply, plus any other document
the set holds; `modules/clients/built-in-documents.test.ts` holds its lists of built-in documents
to the contracts. In the
occupational safety set, decision 1.5 applies from 10 current employees or once it has a
revision, and training themes waiting for generated own instructions count as not done; in the
fire-safety set, decisions 8 and 9 and the installation register apply the same way (ADR 020),
every other document always. `clientSince` is when the company became a client: its promotion
for a former lead, otherwise its creation. A lead carries null for all three.
`sort=documentation` and `sort=fireSafetyDocumentation` order by the set's issued count, with
the name next; `sort=clientSince` by `clientSince`.

The service contract of a client or a lead (ADR 007) is an owner's. `GET
/clients/{clientId}/service-contract` returns what the app reads about it (`contract`: number,
dates, duration, renewal, and `endDate`, the last day of the first term; every contract covers
both services, so none is chosen;
null until saved), `suggestedNumber` (the last number of this year plus one, 1 in a year
without contracts, null when the organization has none at all and only the owner knows where
its register stands), who signs for the client, `readiness` with what generating is waiting
for (`missingServiceContractData`: the organization's company details and authorizations, the client's
registration, address and representative, the contract's own details, and the fire-safety
technician, whom every contract names), and `document`, the contract as a document once
it is generated. `PUT` saves the details, and the client's representative when sent, which a
lead has no other form for; a number used twice in a year answers `409` with
`contract_number_taken`. Prices are not kept: they are written in the file.

`POST …/service-contract/generate` merges the starter template
([document engine](document-engine.md)) with the context of
`modules/service-contracts/context.ts` and writes the result as the contract's draft, through
the same code that regenerates a document of the set: a draft is overwritten, hand edits
included, and beside an issued contract the next revision starts. The document is created as
`other` and `owners_only` the first time. `409` with `missing_contract_data` names what is
missing, `template_missing` says that no template is registered, and an archived client is
refused before anything is read. The response's `draftOutdated` says that the draft would now
print something else: its snapshot is compared, name by name, with the context of today. From
then on the contract goes through `/documents/{documentId}` like any document: saving from the
editor, issuing (which warns about `DE COMPLETAT`, where the prices go), a draft from the
issued file, deleting a draft, downloading. `GET /clients?stage=lead` reads the view
`lead_list` and adds to each lead `serviceContractState` (`none`, `draft`, `issued`, `sent`,
`received`, `signed`), `serviceContractStateAt` (when the contract was issued, last sent, its
copy received or that copy confirmed; null for none and a draft) and
`serviceContractReturnExpiresAt` (when the last return link stops working; null once a copy came
back); they are null in every other response. Leads filter by `contractState`, any of the six
states, repeated, and refuse the clients' filters; clients refuse `contractState`. Leads sort
by `legalName`, `cui`, `declaredEmployeeCount` (none declared last), `serviceContractState` (in
the order of the states, and within a state the oldest `serviceContractStateAt` first either
way) and `createdAt`, and refuse the
clients' other keys, as clients refuse these three; `q` matches the name, the CUI and the
locality, never the contact.

`POST …/service-contract/send` takes `to` and an optional `note`. Issuing sends nothing: an
owner sends, knowingly. The PDF of the issued revision is read from Storage and handed to the
mail Worker as Base64 (`sendServiceContract`), in the owner's name, with replies and a copy
going to the owner's own address; then the send is recorded. A failed hand-over answers `503`
and records nothing. `409` with `contract_not_issued` when nothing is issued, and with
`contract_pdf_missing` for a revision issued where no converter was configured: the Word file
is not sent in its place, because it invites the recipient to change clauses. The response's
`lastSend` is the last send of the revision in force, so issuing a new revision clears it, and
`serviceContractState` of a lead gains `sent` on the same rule. Every send also mints a
**return link**: a random token, hashed onto the send with a 60-day expiry, and the email
carries `https://app.ssmusor.ro/contract?token=…`. The email leaves from `contracte@`, in the
owner's name, and prints the owner's address as where a reply lands.

The return link's three routes are public and run with the secret key, as the invitation
lookup does; the token travels in request bodies, never in the path. `POST
/contract-returns/lookup` answers the contract number and date, the parties, the owner's
address to write to, and a `status`: `open`, `received` (a copy arrived and can still be
replaced, with `receivedAt`), `confirmed`, `superseded` (a newer revision was issued since the
send), or `expired` (also for an archived client); an unknown token is `404`. `POST
/contract-returns/download` signs a one-minute link to the PDF of the revision that was sent,
and `POST /contract-returns/upload` (`multipart/form-data`, `token` and `file`) keeps one PDF
of up to 15 MB as the **received copy**: the same row and path as a signed copy, with `source`
`client` and no `confirmed_at`, replacing an earlier unconfirmed one; the owner who sent the
contract is emailed (`sendSignedCopyReceived`). Both answer `409` with `return_link_closed`
once the status is not `open` or `received`, and the upload with
`return_link_too_many_uploads` past twenty tries on one send. Every path and row comes from
the send the token names, never from the request.

`PUT /documents/{documentId}/signed-copy` takes the bytes of a PDF, up to 15 MB, that starts
with `%PDF-`: a scan of the signed paper, or the file signed with the signer's own
certificate. The row is written first, with the file's SHA-256, because the policies let a
file in only where a row says it lives; a first copy whose file cannot be stored is taken
back, and a failed replacement keeps the earlier row. `409` with `not_issued` for a document
with nothing issued. The app records that a file was attached, not that it is signed.
Revisions carry `hasSignedCopy`, true only for a confirmed copy, and `receivedCopy` with its
`uploadedAt` while a copy from the return link waits; `POST …/signed-copy/confirm` turns the
one into the other (`409` with `no_received_copy` otherwise). `GET …/download?format=signed`
links to either under a name that ends in "- semnat.pdf", and `DELETE` removes the file and
then the row. These are
routes of any document, reachable by whoever reaches it; the contract's is its owners'. A
lead's `serviceContractState` becomes `signed` when the revision in force has a copy, ahead
of `sent`. `GET /clients/{clientId}/documents` lists one documentation set only, and
`POST /documents/{documentId}/regenerate` answers `409` for a document that is in neither.

Nothing under an archived client changes. The database refuses the write with `CLA01`, which
`fromDatabaseError` turns into `409` with the reason `client_archived` for every route at
once. Issuing, saving and deleting a draft ask first, because they touch files before rows. See the [data model](data-model.md) for the schema and policies.

Employee routes are nested under the client. The handler first looks the client up as the
caller, so a client of another organization is indistinguishable from a missing one and both
answer `404 not_found`. Adding an employee to an archived client answers `409 conflict`, and
so does a CNP or employee number already used by an active employee of that client, with the
reason `employee_cnp_taken` or `employee_number_taken`. The list
omits the CNP and, without `?status=`, returns current employees; archived rows
are never listed. Lists are paginated with page numbers (`page` from 1, `pageSize` up to 100,
25 by default) and sorted by one whitelisted key at a time (employees:
`sort=name|jobTitle|jobPosition|hiredAt`; the organization's employees:
`sort=name|client|jobPosition|hiredAt`; clients:
`sort=legalName|cui|currentEmployeeCount|jobPositionCount|documentation|clientSince`;
`order=asc|desc`), always with the id as a tiebreaker; the shared query and envelope schemas
live in `packages/contracts/src/list.ts`. A page past the end answers an empty page with the
real total. `POST` validates the CNP checksum and calendar date, stores it as digits,
lowercases the email, and rejects a birth date that contradicts the CNP. `PATCH …/status`
takes `{ "status": "terminated", "terminatedAt": "YYYY-MM-DD" }` or `{ "status": "active" }`;
a leave date before the hire date answers `400` with an issue on `terminatedAt`. Reactivating
is for undoing a mistake; a rehire after a gap is a new employee. `PUT …/employees/{employeeId}`
replaces what was entered about a person with the same body and rules as `POST`; a missing
`jobPositionId` keeps their position, a hire date after the leave date answers `400` on
`hiredAt`, and status, leave date and archive are not its to touch.

The facts the individual training sheets print
([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)) ride on the same
bodies, all optional: `workplaceId`, `qualification` and `education` (up to 160 characters),
`authorizations` (up to 500), `commuteRoute` (up to 1000), `commuteMeans` (codes among `on_foot`,
`bicycle`, `personal_car`, `employer_transport` and `public_transport`, stored once each in that
order; left out, none), `commuteMeansOther` (up to 120) and `commuteMinutes` (an integer from 0
to 600, one way; 0 for a worker who does not commute, which the copy of the risk-factor sheet
prints as „nu”). `residenceAddress` (up to 240), where the person lives when it is not the domicile, rides
along too, though no sheet prints it. A `workplaceId` that is archived, belongs to another client or is a registered office
where no activity takes place (ADR 041) answers `400` with an issue on `workplaceId`, as for a
job position. `POST` without one gives the employee the client's only active workplace where
activity takes place when it has exactly one, and none otherwise; `PUT` without the key keeps the
stored workplace, and `workplaceId: null` clears it. The detail returns the five facts and both
the list and the detail carry `workplace: { id, name } | null`, the name read even once the
workplace is archived.

`contractNumber`, the number of the individual employment contract, is optional on the same
bodies (trimmed, up to 50 characters) and on the detail as `string | null`; the list leaves it
out. `PUT` without it clears it, as for the other optional facts. The signing agreement prints it.

Both employee lists take `?q=`, up to 100 characters, and keep the employees that match every
term of it: the text is lowercased, stripped of diacritics and split on anything that is not a
letter or a digit, and each term must appear somewhere in the name (`last_name first_name`) or
the employee number, so `stefan tar` finds "Țăranu Ștefan" and `a-17` finds "A-17". A blank `q`
filters nothing. See the [data model](data-model.md#employees) for how the database matches.
`GET /employees` ([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)) is
the organization's list: the same row as a client's list plus `client: { id, name }`, the same
envelope, current employees by default and `?status=terminated` for the leavers, `?clientId=`
for one client, and `q` matching the client's name as well. Only employees of active clients
are listed, never those of archived ones. Leads are never included, so an owner and a specialist see the same list. It sorts by `name` (the default),
`client`, `jobPosition` or `hiredAt`, and takes `?trainingState=` as a client's list does.

A client's list also carries each employee's `portal` standing (ADR 022), computed by the
`employee_list` view: `active` for the active participant, else `invited` or `expired` for the
newest invitation neither accepted nor revoked, else `revoked` for the latest revoked one, else
`none`. It holds the dates the Portal tab shows (`since`, `expiresAt`, `revokedAt`,
`resendableAt`), the address, its channel and the language chosen, `participantId` while active
and `invitationId` while pending, for the revoke and resend routes, and `administrator` when the
employee is the client administrator. `?portal=` filters by any of the five and `sort=portal`
orders them in that sequence, then by name; both work for an archived client, whose access can
still be revoked. `GET /clients/{clientId}/employee-invitees` answers the same search and
filters without a page, as the invitees of `POST …/employee-participant-invitations`, so that the
Portal tab can choose every matching employee across its pages; it lists at most 1000 and says
how many match in `total`.
`?domain=ssm|su` narrows the state filters to one domain: `?trainingState=overdue&domain=ssm`
keeps those overdue in SSM, `current` with a domain those up to date in it whatever the other
says, and a `testState` likewise; without it the filters read both domains as below
([ADR 027](architecture/adr-027-dashboard.md)).

Job positions ([ADR 006](architecture/adr-006-job-positions.md)) are the posts a client
employs people in. The list is not paginated, since a client has a handful, leaves archived
positions out, and counts the current employees of each in the database. A name the client
already has, in any case, answers `409` with the reason `job_position_name_taken` and an
issue on `name`. `PUT` replaces the descriptive fields; renaming never rewrites the contract
title of the employees in the position. `DELETE` removes a position entered by mistake; one
an employee points at is archived instead, which releases its name, and while current
employees are in it the answer is `409` with the reason `job_position_held`. `POST
…/employees` takes `jobTitle`, the contract title, and an optional `jobPositionId`: one of
the client's positions that is not archived, or `400` with an issue on `jobPositionId`. Left
out, the database assigns the position named like the contract title, creating it when the
client lacks it. Employees carry `jobPosition: { id, name }` in the list and the detail, and
the list sorts by `jobPosition` as well. `PATCH …/employees/{employeeId}/job-position` moves
a person to another position; the contract title changes only when `jobTitle` is sent with
it, since a post can change without a new contract.

`GET …/trainings` pages the client's trainings held from the view `training_list`: `sort`
`heldOn` (the default, newest first), `duration`, `trainer` or `attendees`, an unwritten
duration or trainer last both ways, the id breaking ties. `domain` (repeatable) scopes the list
and its `unfilteredTotal`; `phase`, `signatures` (`pending`, `electronic`, `paper`) and `mode`
(`app`, `paper`) are repeatable keys matching any of their values, `from` and `to` an inclusive
period, and `q` the attendees' names only, since the search sits in the address, every term
within one attendee's name. Each item carries `signatureState`, with `pendingTraineeSignatures`
and `pendingSignerSignatures` (the trainer, verifier and admitter slots, each once): in a
training held in the app a slot is signed only by a live signature, electronic or marked on
paper, and a training transcribed from paper is `paper`. With `open` and no `page`, the answer
is the page that holds that training under the sort and filters asked for, found by counting
the rows before it, or the first when the filters leave it out. `GET …/trainings/{trainingId}` gives
each record's own `signature` and `slotSignatures: { trainer, verifier, admitter }` over every
record, null where the training has no such slot.

Training records ([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md))
hang off the client. A training held is recorded once with its attendees: `POST …/trainings`
takes `domain`, `phase`, `heldOn`, `durationMinutes` (1 to 600), `material`, `trainer` and an
optional `verifier` as `{ name, jobTitle }`, `supplementaryReason` (required for, and only
for, a supplementary training), `source` (`app` by default, `paper` for history typed from a
sheet), an optional `themesRevisionId` and `notes`, `employeeIds` and an optional
`admission: { admittedOn, name, jobTitle }`. The admission, "admis la lucru", is one for every
attendee and allowed on a workplace training only; a body that breaks a rule answers `400`.
A training held in the app names its `durationMinutes`, `material` and `trainer` `{ name,
jobTitle }`; one from paper (`source` `paper`) may send any of them null, or the trainer's
`name` and `jobTitle` null, where its sheet does not write them (ADR 042), and every read then
answers them null: the training, the employee's records, the portal's records. A
day after today in Romania is `400` on `heldOn`; an attendee who is not an employee of the
client, or one archived as a mistake, `400` on `employeeIds` (a leaver is fine: paper history
may belong to one); a revision that is not one of the client's training themes of the domain,
`400` on `themesRevisionId`. Each attendee's record takes the name of their job position as
its `occupation`. `PUT` replaces the facts and the attendees: an attendee who stays keeps their
record and its occupation, one left out loses it. The list is not paginated; each item
carries its attendees ordered by name, `attendees: [{ employeeId, lastName, firstName }]`,
read in the same query as `attendeeCount`. The detail lists the records by name, each with
`employee: { id, lastName, firstName }`, `occupation` and `admission` or null; `GET …/employees/{employeeId}/training-records` lists one person's
records with their training's facts, newest first, each with its training's `signed` and
`hasSignatures` as the list gives them, over every attendee's record and not the person's alone. An archived client or a lead answers `409`
as elsewhere. The body's optional `signers: { trainer?, verifier?, admitter? }` names the
accounts asked to sign the slots electronically, and saving issues their requests; see
[Signatures](#signatures). A training whose record is signed, or is a record from paper printed
on a certified sheet, answers `409` with `record_signed` to an edit that changes what the record
prints; an edit that leaves out an attendee whose record has a signature or a sheet row, and a
delete of such a training, `409` with `record_has_signatures`. The list items and the detail
carry `signed`, true while any record has a live electronic signature, when the app locks the
training's edit and delete, and `hasSignatures`, true once any record has a signature row, voided
and paper ones included, or a row on a stored sheet, when the app locks its delete.

`POST …/trainings/proposal` proposes what the flow pre-fills, every value the specialist may
change and null where nothing can be proposed. With `employeeIds`, the attendees chosen so far,
nobody is proposed as their own trainer or admitter: where the head of the workplace would train
only themself, the client's legal representative is proposed, and where that is the same person
again (the employee linked as the representative), the specialist, or the fire-safety technician
for a fire-safety training. A periodic training takes the content line and
duration of the session of `heldOn`'s month, else the last session before it, from the client's
newest training themes revision of the domain, draft or issued: by the position for
occupational safety, by the position's staff category for fire safety, with
`themesRevisionId` naming the revision; without one, or for a position the themes do not hold,
the material is null and the duration the schedule's. A hiring training proposes 240 minutes
(occupational safety) or 480 (fire safety) and the content line of the 4.1 or 3.1 plan, the
occupational safety workplace plan citing the position's modules from the themes and the
fire-safety one its staff category's modules and the instructions decision. A supplementary training proposes 60 minutes and no
material. The people follow "Who signs what": the specialist is the caller, by their profile's
name and professional title; the workplace manager is the first one the client designated,
else the legal representative; the fire-safety technician is the organization's, as `Cadru
tehnic PSI`. The introductory general training is the specialist's (the technician's in fire
safety); the workplace, periodic and supplementary trainings are the workplace manager's for
execution staff and the specialist's (the technician's) for technical-administrative staff,
as the themes have it, save the fire-safety workplace training of technical-administrative
staff, which is the workplace manager's unless an attendee is a head of the workplace or the
legal representative (ADR 019, amendment of 2026-12-06); the specialist verifies every occupational safety training and nobody
a fire-safety one; the trainer of a workplace training admits to work. A `jobPositionId` of
another client is `400`.

The two individual training sheets
([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)) are built on demand
and never stored, until signing starts: from then on the sheet of that employee and domain is
the stored signed sheet ([ADR 023](architecture/adr-023-advanced-electronic-signature.md),
[PDF](pdf.md#the-signed-sheet)), and both routes answer it instead.
`GET …/employees/{employeeId}/training-sheets` answers for both domains `stored`, `sequences`
(the stored sheet and its continuation sheets by number, empty before signing), `versions`
(opaque file revisions keyed by sequence, empty before signing), and whether the sheet can be drawn up and, when not, the codes of what is missing:
`employee.commute_route` on the occupational safety sheet while the route is empty, and
`employee.workplace` on both while the employee has no workplace at a client with more than one
active workplace. A file revision changes when signing or voiding changes that PDF; the app
and portal include it in the link cache key so refreshed readiness follows remote changes.
Nothing else blocks a sheet, and a leaver's sheets are drawn up too.
`GET …/employees/{employeeId}/training-sheet?domain=ssm|su` builds the merge data from the
employee, the position, the workplace and the domain's training records
([document engine](document-engine.md#sheets)), merges the newest registered version of the
template `training_sheet_ssm` or `training_sheet_su`, converts it with the converter issuing
uses, and answers the PDF as an attachment named in ASCII after the domain and the person,
`Fisa-SSM-Popescu-Ion.pdf`. A stored sheet is `ready`, with nothing `missing`, whatever the
employee lacks now, and the route answers its file as it is, its signatures verifiable; a sheet
with continuation sheets is answered as one PDF merged by Gotenberg with its fields flattened, a
copy to read, in which the signatures no longer verify: the signer stamps every page of it with
"Copie de citire – semnăturile se verifică pe fișele originale" (`stampPages`) and it is named
`…-copie.pdf`. `?sequence=n` answers the original of sheet n as stored, signatures verifiable,
named `…-n.pdf` from the second on; a number the employee has no stored sheet of is `404`. The
portal's two sheet routes take the same `?sequence=`. `GET …/training-sheet/link` (and the
portal's `…/sheets/{domain}/link`) signs a ten-minute link to one stored original, the one of
`?sequence=` or the only one, for the page to put on a real anchor; it answers `404` while
nothing is stored or for a number the employee has no sheet of, and `409` with the reason
`several_sheets` when several are stored and no `sequence` names one. The link is signed with
the secret key after the caller's own read of the row, as the file is read. The row of the stored sheet is read
with the caller's token, so its policies decide who sees it, and its file with the secret key,
since Storage's policies on the documents bucket know only the members' own folders. Missing data answers `409` with the reason `missing_sheet_data`
and the codes under `missing`, before anything is merged; no converter, `503` with the reason
`pdf_unavailable`, as printing does; a template not registered yet, `503` with the reason
`template_missing`. An employee who is not the client's is `404`.

Employees carry `training: { ssm, su }`, each
`{ state, dueOn, lastPeriodicOn, intervalMonths, intervalSource }`, in the list and the detail:
`state` is `untrained`, `current`, `due` or `overdue`, null for a leaver; `dueOn` is null while
the interval is undecided and while the employee is `untrained`; `intervalMonths` is the
interval the due date counts, null while undecided, and `intervalSource` says where it comes
from, `position` when the job position carries its own (SSM only), `client` when the client's
training programme or fire-safety schedule sets it, null with no interval. `GET …/employees?trainingState=` takes
`current`, `due`, `overdue` or `untrained`: `current` keeps the employees up to date in both
domains, the other three those in that state in either, since each of those is someone the
specialist has to see to.

Protective equipment ([ADR 011](architecture/adr-011-protective-equipment.md)) hangs off the
job position: `GET …/equipment` lists its entries in the order they were added, with
`needsProtectiveEquipment`, null until decided, false when the post needs none, true while it
has entries. `POST` adds an entry, which decides "needs equipment" by itself; a consumable
carries no `durationMonths` and inventory must, or the answer is `400` on `durationMonths`.
`DELETE` of the last entry leaves the position undecided again. `POST …/equipment/copy`
appends copies of another position's entries, with `400` on `fromJobPositionId` for the
position itself or one of another client. `PATCH …/protective-equipment` takes
`needsProtectiveEquipment: false` or `null`; `true` answers `400` with the reason
`equipment_decided_by_entries`, and `false` while entries exist answers `409` with the reason
`equipment_entries_exist`. Job positions carry `needsProtectiveEquipment` and
`equipmentCount` in every response. `GET /equipment-suggestions` returns, for `field` `risk`
or `item`, the distinct values the organization typed before that contain `query`, most
recently used first, at most twenty; it filters in the Worker, so a typed `%` or `,` is a
character, not a PostgREST operator.

The risk-factor sheet ([ADR 048](architecture/adr-048-risk-factor-sheets.md)) holds a post's
answers to H.G. 355/2007 annex 3. `PATCH …/risk-factor-sheet` takes any of them: one left out
stays, null makes it unanswered again, and a follow-up whose condition no longer holds is
dropped. Two saves at the same time both keep their answers; `409` means the sheet changed
before every attempt. `unanswered` names the questions still to answer, and job positions
carry their number as `riskSheetUnansweredCount`, beside `riskSheetStarted`, true once any
question is answered.

Each of its `suggestions` is one value for one `question`, read from the post's risk evaluation
and activities and from the client's dangerous substances, with the `evidence` it was read from;
an exposure is always suggested as `not_measured`. `POST …/suggestions/{suggestionId}/accept`
adds the value to what is saved at that moment, so two accepted from the same response are both
kept; its `answers` sent as a `PATCH` would replace a list with the one of that response.
`…/dismiss` moves one to `dismissedSuggestions`, without changing the answers or `updatedAt`, and
`…/restore` takes it back. The id follows the question, the value and the wording, so a source
that is reworded is suggested again. Dismissing an id the sheet no longer offers changes nothing.

An employee's copy of that sheet, the one the occupational-medicine clinic examines by, is read
from the snapshot of the latest issued revision of document 14, never from the post's answers of
today, and is built on every download: nothing is stored. `exam` is one of the exams annex 2
names (`hiring`, `periodic`, `workplace_change` and so on). The exam request (annex 2) follows the
sheet for `hiring` and `workplace_change` whatever `withRequest` says, and for the others with
`withRequest=true`. `GET …/employees/{employeeId}/risk-factor-sheet` gives every reason there is
no copy, and a download answers `409` with the first: of the client, `client_archived`,
`risk_sheets_not_issued`, `risk_sheets_form_changed` (document 14 was issued on an earlier form
of the sheet, so it is generated and issued again), and what the copy prints of the client today
and the client lacks, since art. 8 (5) wants every rubric filled in: `client_address_missing` (the
registered office's county, locality or street), `client_phone_missing` and
`client_representative_missing` (the legal representative's name or role); of the employee,
`employee_terminated`, `risk_sheet_post_not_issued` (their post has no sheet in the issued
document), `employee_workplace_archived` (no sheet describes an archived workplace),
`risk_sheet_workplace_not_issued` (that sheet does not describe the workplace they moved to; an
employee without a workplace counts where document 14 counts them, at the registered office, or at
the other workplaces while nothing is done at the office), `employee_cnp_missing` and
`employee_commute_missing` (nobody has said whether they commute; `commuteMinutes` 0 says they do
not, and the copy prints „nu”). `requestReasons` holds `client_caen_missing` apart: only the exam request
prints the client's CAEN code, so a download refuses it only when it adds the request, and a
periodic copy without one is drawn up. A missing qualification or birth date is no reason: each
prints as a line to fill in by hand. A post with ionizing radiation prints the rubrics of the
special part blank, filled in by hand from the worker's dosimetry record before signing:
`ionizingRadiation` says so, of the employee's copy, and of the batch when any ready copy does.
`GET …/risk-factor-sheet-copies` answers for every current employee, with the ones left out under
`leftOut`; its `/pdf` answers `409 no_risk_sheet_copies` when that is everyone.

The instruction library ([ADR 012](architecture/adr-012-own-instructions.md),
[ADR 034](architecture/adr-034-own-instructions-as-app-text.md)) is the organization's own
instructions, each a body of headings and numbered articles that the document engine prints.
Each module has a `domain`, `ssm` or `su` (ADR 012's amendment of 2026-10-11): which set's own
instructions annex it, 3.1 or 2.1, and a category (`group`) of that domain: `work_activity`,
`work_equipment` or `protective_equipment` for `ssm`, `premises_activity`,
`installation_equipment` or `hazardous_work` for `su`; a category of the other domain answers
`400` with the reason `instruction_module_category_domain`. `GET /instruction-modules` lists a
page of the modules in use, each with its current version (`number`, `textHash`, `articleCount`,
the article blocks of its body, which the training themes cite), `appliedCount`, how many
current positions across the organization's clients apply it, archived clients' included, and
`positionCount` and `clientCount`, the active clients' current positions applying it and those
clients, which the list shows as "Folosită la"; `?status=archived` lists the archived ones
instead, and `?domain=` one domain's only. `q` matches the title, every term somewhere in it,
ignoring case and diacritics; `category` (repeated) keeps the categories named and
`usage=unused` the modules no active client's position applies (`positionCount` 0), however many
archived clients still hold them. The answer adds `unfilteredTotal`, the tab's count without the
search and filters. It sorts by `title` (the default), `group` (the categories' order),
`version` (when the current version was saved) or `appliedCount` (by `positionCount`, then
`clientCount`), the title A to Z and then the id breaking ties. `GET /instruction-modules/choices` lists every active
module unpaged, by domain, category and title, with only `id`, `title`, `group` and `domain`: the
pickers of "Scrie o instrucțiune" and of a position's instructions read it, so a long library is
never cut to a page.

Bodies are `instructionBodySchema` of the contracts: `{ "blocks": [ … ] }`, each block `{ "kind":
"heading", "text" }` or `{ "kind": "article", "paragraphs": [ … ] }`, every string one line, with 1
to 400 articles and at most 200,000 characters, checked again by the database. `POST
/instruction-modules` takes `title`, `group`, `domain` (`ssm` when left out) and `body`, and
creates the module with that body as version 1: nothing is stored before the first save. A
title the library already has, of either domain, answers `409` with the reason
`instruction_module_title_taken`. `PUT …/body` takes a body and stores it as the next version;
versions are never replaced, so documents generated before keep citing the one they annexed.
A body whose `textHash` (the SHA-256 of the body folded as the import folds text: no
diacritics, case, punctuation or extra spaces) is the current version's stores nothing and
answers `changed: false` with the current version, so a save that moved only whitespace marks
no document behind; the database refuses such a version too (`INS08`). `GET …/versions/{versionId}`
reads a version a document annexed. `PATCH` renames, recategorizes, moves to the other domain
(with a category of it), archives (`archived: true`) or restores; archiving a module a current
position applies answers `409` with the reason `instruction_module_applied`, moving one to the
other domain `409` with `instruction_module_domain_applied` (the position applied it as part of
its decision for the other set), and a body for an archived module `409` with
`instruction_module_archived`.

`GET …/download` renders the current version, or `?versionId=`, with the annex template of
the module's domain, as annex 1, named after the module (with "versiunea N" for an earlier
version): the organization as the provider and "Numele clientului" where a client goes. `POST
/instruction-modules/preview` renders a posted `title`, `domain` and `body` the same way,
dated today, for the Word viewer while a module is written; it stores nothing and works in
read-only access. Inside a client's documents, an annex prints as the binder does through
`GET /documents/{documentId}/revisions/{revisionId}/annexes/{number}`.

A job position applies modules of each domain apart, at least one of each (ADR 012, amendment
of 2026-11-13), and every route below takes the `domain` it is about, `ssm` when left out
(`?domain=` on `GET`, in the body otherwise); the other domain's modules are never touched. A position applies modules through `GET`/`PUT
…/instructions`: `PUT` takes `moduleIds` and replaces the domain's set, adding first so a swap
never passes through "undecided"; an empty set leaves the position undecided again, which
blocks the domain's documents, an archived module
answers `409` with `instruction_module_archived`, a module of the other domain `400` with
`instruction_module_other_domain`, naming it, and a module not in the library `400` on
`moduleIds`. `POST …/instructions/copy` adds another position's modules of the domain, with
`400` on `fromJobPositionId` for the position itself or one of another client. Job positions
carry `instructionCount` for the occupational safety modules and `fireInstructionCount` for the
fire-safety ones in every response; a count of zero is a position still undecided.

Risk evaluations ([ADR 015](architecture/adr-015-risk-assessment.md)) belong to the client.
`POST …/risk-evaluations` takes a `kind`: `job_position` with a `jobPositionId` (a current
position of the client, or `400` on `jobPositionId`), `sensitive_groups`, or `other` with a
`name`; and optionally `meansOfProduction`, `workEnvironment` and `exposure`, which defaults
to "8 h / schimb". An evaluation that is not of a position also takes `workTask` and
`exposedPersons` ("Min. 3 persoane"), which a position's evaluation reads from the position;
sent for one, they answer `400` on the field. A second evaluation of a position or of the
sensitive groups answers `409` with `risk_evaluation_exists`, a name the client already uses
`409` with `risk_evaluation_name_taken`. `PATCH` changes the fields sent, `null` clearing an
optional text; a `name` for an evaluation that is not `other`, or a `workTask` or
`exposedPersons` for a position's, answers `400`. `GET …/risk-evaluations` lists
the evaluations of current positions in name order, then the sensitive groups, then the
others by name, each with `factorCount`, `unacceptableFactorCount` and `globalRiskLevel`, and
carries the client's `sensitiveGroupsState`: `undecided`, `none` once the client declared that
it has no workers from the sensitive groups, or `evaluated` while their evaluation exists.
`PUT …/sensitive-groups-state` takes `undecided` or `none`; `none` while the evaluation exists
answers `409` with `sensitive_groups_evaluated`, and `evaluated` is never sent, since the
database sets it when the evaluation is created and clears it when it is deleted.
`GET …/job-positions/{jobPositionId}/risk-evaluation` reads a position's evaluation by the
position, `null` until one is started.

An evaluation is read whole: its factors in their order, each with `component`, `group`,
`description`, `gravityClass` (1–7), `probabilityClass` (1–6), the plan fields `actions`,
`deadline`, `responsiblePerson` and `observations`, its `measures` (`kind`: `technical`,
`organizational`, `hygienic_sanitary` or `other`, and a `description`) in their order, and
`riskLevel` from the method's grid; and the evaluation's `globalRiskLevel`, Σ R² / Σ R to two
decimals, null without factors. Levels are computed, never stored or sent; the SPA computes
the rest (unacceptable factors, shares per component, the consequence of a gravity class)
with the same module, `@ssm-usor/contracts`' `risk-levels`. Every change to the factors
answers with the whole evaluation, since the global level moves with each. `POST …/factors`
adds a factor after the others and `PUT …/factors/{factorId}` replaces one; both carry the
factor's `measures`, which replace its old ones in one transaction. `PUT …/factor-order`
takes `factorIds`, every factor of the evaluation once, or `400` on `factorIds`. `POST
…/factors/copy` adds copies of the factors of `fromEvaluationId`, another evaluation of the
same client, after the factors already there, with `400` on `fromEvaluationId` for the
evaluation itself or one of another client. `GET /risk-factor-suggestions` returns, for
`field` `group`, `actions`, `deadline`, `responsiblePerson` or `observations`, what the
organization typed before, in its evaluations and in its risk library alike, as the equipment
suggestions do. A write under an archived client answers `409` with `client_archived`.

The risk library is the organization's evaluation profiles, each a `name` and factors exactly
like an evaluation's. `GET /evaluation-profiles` lists a page of the active ones without their
factors, each with `factorCount`, `unacceptableFactorCount` and `globalRiskLevel` as the entry
stores them, `sheetCount` and `clientCount` (the active clients' sheets holding one of its
factors, a post's or one outside the posts, archived posts' left out, and those clients) and
`inUse` (whether any client's factor points at it, archived posts and clients included);
`status=archived` lists only the archived ones. `q` matches the name, every term somewhere in
it, ignoring case and diacritics; `level` (repeated) keeps the entries `over` the acceptable
global level of 3.5, `within` it, or with `none` for want of factors, and `usage=unused` those no
active client's sheet uses (`sheetCount` 0). The answer adds `unfilteredTotal`, the tab's count
without the search and filters. It sorts by `name` (the default), `globalRiskLevel` (the entries
without factors last in either order, then the unacceptable count), `usage` (by `sheetCount`,
then `clientCount`) or `updatedAt`, the name A to Z and then the id breaking ties. `GET /evaluation-profiles/choices` lists every active
profile with factors, unpaged, by name, with its totals, for "Aplică din bibliotecă".
`GET /evaluation-profiles/{profileId}` reads one whole, as an evaluation is read, with
`archivedAt`, `inUse` and the work-system texts `meansOfProduction`, `workEnvironment` and
`exposure`, each null until written: a profile has no default exposure.
`POST /evaluation-profiles` starts an empty one by `name` and `PATCH` renames it (`name`),
archives it (`archived: true`) or restores it (`archived: false`), or writes its texts, `null`
clearing one; a name the library already holds, active or archived, ignoring case and the spaces
around it, answers `409` with `evaluation_profile_name_taken` on `name`. Archiving is allowed
in use ([ADR 036](architecture/adr-036-risk-library-and-import.md)). `DELETE` removes a profile
no client uses with its factors; one in use answers `409` with `evaluation_profile_in_use` and
a Romanian message that offers archiving. `POST …/factors`, `PUT
…/factors/{factorId}` and `DELETE …/factors/{factorId}` take the bodies an evaluation's
factor routes take (`RiskFactorRequest`) and answer with the whole profile. Two routes join
an evaluation and the library, and nothing links what they copy: `POST
/clients/{clientId}/risk-evaluations/{evaluationId}/save-as-profile` takes a `name` and
answers `201` with a new profile holding copies of the evaluation's factors and its work-system
texts, but no exposure while it is still "8 h / schimb", also for an archived client's evaluation; `POST
…/risk-evaluations/{evaluationId}/factors/apply-profile` takes a `profileId` and answers with
the evaluation, the profile's factors copied after its own, and `addedFactorCount`. The
profile's texts fill only the evaluation's empty ones, its exposure while it is still "8 h /
schimb", and never overwrite one. A profile
outside the library answers `400` on `profileId`, an archived profile `409` with
`evaluation_profile_archived`, an archived client `409` with `client_archived`.

A client's files ([ADR 013](architecture/adr-013-client-files.md)) are what the organization
keeps about a client or a lead without the app writing or reading them; a lead uses the same
routes. `GET /clients/{clientId}/files` lists the client's own files the caller can see,
those of no employee: a specialist is not told that files for owners only exist. Each
carries `name`, `note`, `ownersOnly`, `employee` (`{ id, lastName, firstName }` for a file that belongs to one of the client's
employees, otherwise null), `originalFileName`, `mimeType`, `sizeBytes`, `sha256`,
`uploadedBy` (`{ id, fullName }`, null once the account is gone), `canChange`, true for its
uploader and for an owner, and for a file of an import folder ([ADR 030](architecture/adr-030-import-from-documents.md))
`importId`, `importKind` (`client`, or `employees` for an employee import's scanned sheets,
[ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)), `importPath` (the
folders it sat in inside the upload, null at the top) and `importRead` with `importReason`, from
the import's file row (`import_files.client_file_id`): whether the import read it and, if not,
why. The five are null for a file uploaded on its own.
`?employeeId=` lists that employee's files instead ([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)); a
value that is not an id answers `400`, and the id of an employee the client does not have gives
an empty list.

`POST` takes one file per request: its bytes as the body (`application/octet-stream`), and
the rest in the query, since the body is the file. `fileName` is the name on the uploader's
computer, whose extension decides the type; `name` defaults to it without the extension;
`note` is optional; `ownersOnly` is `true` or `false`; `employeeId`, optional, gives the file
to one of the client's employees, and one the client does not have, or one archived, answers
`400` with an issue on `employeeId` before anything is stored. It cannot be changed after the
upload. A refused file answers `400` with a
reason: `client_file_empty`; `client_file_too_large` over 25 MiB, by `Content-Length` before
the body is read; `client_file_type_not_allowed` for any extension but `.pdf`, `.jpg`,
`.jpeg`, `.png`, `.docx`, `.doc`, `.xlsx` and `.xls`; and `client_file_content_mismatch` when
the content is not that type. The content check reads the first bytes of a PDF, a JPEG, a PNG
or an old Office file, and looks for `word/document.xml` or `xl/workbook.xml` in a `.docx` or
`.xlsx`, which also passes as an old Office file when it is password-protected. A specialist
asking for `ownersOnly` gets `403`, and a lead's file is for owners only whatever is asked.
The row is written first, then the file at the path the row names; a file that cannot be
stored takes its row back.

`PATCH` takes `name` and `note` (`null` or an empty string clears the note). `PUT
…/owners-only` takes `{ ownersOnly }`, from an owner; for a lead's file it answers `409` with
`client_file_lead_owners_only`, the database's `CFL01`. `PATCH` and `DELETE` by anyone but the
uploader or an owner answer `403`, and a file the caller cannot see, or one under another
client, `404`. `DELETE` removes the stored file and then the row; there is no recycle bin.
Every write under an archived client answers `409` with `client_archived`, asked first by the
upload and the delete, which touch files; the list and the download link still answer.

Every listed file carries `link`: `url`, a signed link valid for ten minutes, made for the
whole list in one Storage request as the caller; `fileName`, the name the file was uploaded
under (cut to 200 characters, keeping the extension); `disposition`, `inline` for a PDF, a
JPEG or a PNG, `attachment` for the rest; and `expiresInSeconds`. The SPA puts each on a real
anchor and fetches the list again before the links expire.

**Real links to files.** Every stored file a person opens from the app or the portal is a plain anchor
to `GET /files/download?source=<signed Storage link>&name=&disposition=`, never a blob the page
fetched with its bearer token: the in-app browser a mail client opens on Android (Gmail's is a
Firefox custom tab) shows a blob URL blank and cannot download at all, but opens a PDF served
`inline` in its viewer, which can save it. `/files/download` streams the object under `name`,
because Storage names a file in a way browsers do not read correctly. It accepts only a signed
read link of the configured Supabase project, so it is not an open proxy. With
`disposition=inline` it shows a PDF, a JPEG or a PNG and downloads any other type, HTML and
SVG among them, which would run script in the API's origin; responses carry
`X-Content-Type-Options: nosniff`. An expired link answers `404`. The link routes that feed
those anchors sign for ten minutes when the page keeps the link ready and renews it (a client
file's `link`, a stored training sheet's `…/training-sheet/link`, a stored signing
agreement's `…/signing-agreement/link`, a stored test sheet's `…/sheet/link`, the portal's
issued test material's `…/materials/{domain}/link`, the public contract return's), and for a minute when
the app signs on opening a menu (a document revision's `…/download`). Only a file that exists in Storage has a link: a sheet drawn up on the spot, the
merged reading copy of several sheets, an agreement nobody has signed yet, a test sheet the pass
could not draw up, Word files with own-instruction annexes, individual annexes and the pack
archive are built when asked for, and still come through the
page as a blob.

Data access goes through `src/lib/db.ts`: a per-request supabase-js client that forwards the
user's bearer token to PostgREST, so row-level security runs as that user. Database types in
`src/database.types.ts` are generated from the schema (`pnpm generate:db`) and checked in CI.
Code imports them through `src/database.ts`, which narrows the text columns the database limits to
a list of values and marks the function arguments that take null; a constraint on such a column
changes together with its entry there.

`src/lib/auth.ts` checks the token in the Worker ([ADR 053](architecture/adr-053-local-token-check.md)):
its ES256 signature against the project's published keys
(`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, kept per isolate, fetched once at a time),
its expiry and `nbf`, issuer (from `<SUPABASE_URL>/auth/v1/.well-known/openid-configuration`,
fetched alongside the keys because a custom domain still signs with the project's canonical
`.supabase.co` issuer), audience (`authenticated`) and role
(`authenticated`); an anonymous sign-in is refused. The caller (`user`, the admin claim and the
second factor) comes from the token's claims, so a warm isolate makes no Auth request. A bad
token gets `401`; keys that cannot be fetched when none are held, `503`. The keys are fetched
again for an unknown key id at most every 30 seconds, so a token signed by a key rotated in
within that window gets `401` until the next fetch, and after ten minutes, so a revoked key
stops being trusted within ten minutes plus however long Supabase's edge caches the key set. A
failed refresh keeps the keys held, is logged, and is retried at most every five seconds.

A signature cannot tell that the token's session has ended, by sign-out or by deleting the
account. `current_membership()` and `current_participations()`, which every member and portal
request calls anyway, raise `SES01` for a token whose session (`session_id`) no longer exists
or whose account is banned or soft-deleted, and the API answers `401` (an impersonating admin's
own session is the one checked). The routes without either lookup do only what the token could
do through PostgREST itself until it expires,
except `GET /companies/lookup` for a caller without a membership, which asks Supabase Auth
(`getUser`) whether the email is confirmed. The `Admin` entrypoint (`requireAuthForAdmin`) asks
Supabase Auth on every request. A new route that uses the secret key without a membership or a
participation must check the session itself. No user session, cookie, or refresh token is
stored in the Worker. Login, persistence, refresh, and logout stay in the browser SDK.

Routes acting for a signed-in user need only the publishable key. The waitlist acts for nobody
signed in, so it uses `createAdminClient(c)` from `src/lib/admin-db.ts`, which holds
`SUPABASE_SECRET_KEY` and bypasses row-level security. Import that client only in a module
with the same need; never reach for it to work around a policy. The invitations module is the
second, for the three things listed below. Inside a request, `createAdminClient(c)` and
`createLastingAdminClient(c)` (for a write that must finish when the caller disconnects, as
the signing evidence) send the signed-in account's id in `x-audit-actor`, which the audit log
names as the actor of the write ([ADR 033](architecture/adr-033-audit-log.md)), and, for a
platform admin past the second factor, `x-audit-aal: aal2`, without which the log names no
impersonation; build a
secret-key client for a user only through them, never with `adminClient(env)`, which names
nobody and is for the queues and the webhook.
Supabase owns its Auth schema; business tables live in SQL migrations
and are protected by row-level security. User-editable `user_metadata` never grants permissions.

New authenticated routes should attach `requireAuth`, `requireMembership` when they touch
organization data, and `requireOwner` after it for what only an owner may do, then read `c.get('user')`, `c.get('membership')`, and `createDataClient(c)`.
Transport schemas live in `packages/contracts`.

## Impersonation refusals

### The page and the API agree on whom the admin acts as

An impersonation applies to every tab and window of the admin at once, so a page built before he
switched member would act on the new one. The member app sends `X-Acting-As` on its requests:
the member's user id while its page was built for an impersonation, `self` while it was built
for the admin himself. `requireAuth` (`refuseChangedIdentity` in `src/lib/impersonation.ts`)
compares it with the impersonation in force, read by the database's clock
(`current_impersonation()`), before any other middleware or the handler, and answers `409
conflict` with `reason: identity_changed` when the header names a member and another or none is
impersonated, or names `self` while one is. A request without the header is not checked:
`GET /me`, which the page is built from, the portal, the admin app, and scripts. Nor is anyone
who cannot impersonate: the check reads nothing unless the session is a platform admin's past
the second factor, by the token's own claims, which `effective_user_id()` reads too; the read is
kept for the rest of the request. The `Admin`
entrypoint does not check it (`requireAuthForAdmin`). The OpenAPI document adds the `409` to
every route with bearer authentication, beside the route's own.

### What an admin acting as a member may not do

An admin impersonating a member reproduces their problem; he does not act in their name towards
others or bind them ([ADR 038](architecture/adr-038-admin-area.md)). These routes answer him
`403 forbidden` with `reason: impersonation_refused` before they write anything, so no invitation
is left without its message:

- `POST /organization/invitations` and `POST /organization/invitations/{invitationId}/resend`;
- `POST /clients/{clientId}/employees/{employeeId}/participant-invitations`,
  `POST /clients/{clientId}/participant-invitations`,
  `POST /clients/{clientId}/employee-participant-invitations` and
  `POST /participant-invitations/{invitationId}/resend`;
- `POST /clients/{clientId}/service-contract/send`;
- `POST /me/signing-sessions` and `POST /me/signing-sessions/{sessionId}/sign`.

These routes decide from the membership, which is what the database decided, whoever the token
still says the caller is: an admin whose role was removed after his token was issued is
refused too, as long as the database acts as the member.

Any other email or SMS a request would send in a member's name is refused at the sender, with
the same answer: `src/lib/impersonation.ts` wraps the `MAIL` and `SMS` bindings of every request,
and a send from a request whose membership is not the caller's own is refused, without a read.
It does not cover a request without a membership: it acts as the signed-in account, as the
portal does for an admin who is also a participant, and is not refused. Queues, scheduled work
and the webhooks get their bindings from the runtime and are not concerned. A training saved
during an impersonation issues its signature requests and tells no signer, as when a message
fails. Billing refuses an impersonating admin on its own (`requireOwnerInPerson`), and
reporting an import answers `import_report_impersonated`.

Everything else stays open to him: reading, editing, generating and issuing documents, imports
(which spend the organization's credits) and archiving. Documents print the member: the training
proposal's specialist and the documents' preparer are read from the member's profile, and an
import proposes no trainer of its own (ADR 042).

## Waitlist

`POST /waitlist` takes `{ email, consentVersion, turnstileToken }` from the marketing site's
form. It checks the Turnstile token, stores the normalized address in `waitlist_subscribers`
as pending, and asks the [mail Worker](mail.md) over the `MAIL` service binding to send a
confirmation link. The subscription is double opt-in: only following the link sets
`confirmed_at`.

The answer is always `202 { "status": "confirmation_pending" }`, whether the address is new,
pending, or already confirmed, so the endpoint does not reveal who subscribed. A confirmed
address is not emailed again, and a pending one at most once every ten minutes. Each email
carries a fresh random token of which only the SHA-256 hash is stored; sending a new one
invalidates the previous link. If the email cannot be sent the answer is `503` and the sent
time is left alone, so an immediate retry works.

`GET /waitlist/confirm?token=…` is opened in a browser. It redirects to
`/abonare/confirmata/` on the marketing site, also when the link is followed a second time,
and to `/abonare/link-invalid/` for an unknown or missing token.

The route needs `SUPABASE_SECRET_KEY`, `TURNSTILE_SECRET_KEY`, and the `MAIL` binding, and
answers `503` while any is missing. `API_ORIGIN` builds the emailed link and
`MARKETING_ORIGIN` is both the redirect target and the only origin CORS allows on `/waitlist`.

## Invitations

[ADR 003](architecture/adr-003-organization-invitations.md) records the design and
[the data model](data-model.md#organization-invitations) the database side.

An owner's `POST /organization/invitations` takes `{ email, role }`. As the owner, it calls
`create_organization_invitation`, which creates or renews the invitation. With the secret
key it then stores the hash of a fresh token, and only after the mail Worker has accepted the
email, the sent time. The link is `APP_ORIGIN/invitatie?token=…` and is never
returned. An address emailed in the last 10 minutes is answered with `409`; a failed send
with `503`, leaving the sent time so a retry works. The response is the same whether or not
the address has an account.

The accept page posts the token to `/invitations/lookup`, which changes nothing. A person
without an account then posts `{ token, fullName, password, termsVersion }` to
`/invitations/accept`: the API creates the user through the Auth Admin API with
`email_confirm: true`, calls `accept_invitation_as`, and deletes the user again if that
fails. A person with an account signs in and posts to `/invitations/join`, which runs
`accept_organization_invitation` as that user and needs no secret key.

The admin client is used for exactly three things: storing the token hash and sent time,
the lookup, and the new-account path. Tokens travel in request bodies, never in an API URL.

Invitation errors carry a `reason` so the SPA can word them: `already_member`,
`too_many_open_invitations`, `sent_recently`, `invitation_accepted`, `invitation_revoked`,
`invitation_expired`, `account_exists`, `already_in_organization`, `email_mismatch`
(`403`), and `full_name_required` (`400`).

The owner routes need `SUPABASE_SECRET_KEY` and the `MAIL` binding and answer `503` before
creating anything while either is missing.

## Onboarding

[ADR 004](architecture/adr-004-registration-and-onboarding.md). Registration itself is
Supabase's signup, which the SPA calls directly; the API's part starts once the person is
signed in without a membership.

`POST /organization` takes `{ organizationName, fullName, termsVersion, acceptsSpecialClauses }` and calls
`create_organization` as the caller. It needs no membership, unlike every other organization
route. `409` with `reason: already_in_organization` for an account that has one, `403` with
`reason: email_not_confirmed` otherwise refused. `termsVersion` must be the current one from
the contracts: the checkbox on the page accepts that version and no other. `acceptsSpecialClauses`
must be `true`: the Terms checkbox names the clauses accepted expressly (ADR 029), which the
database records and requires too.

`GET /me/invitations` lists the open invitations sent to the caller's confirmed address, so
the page can point them out before the person creates an organization of their own. It carries
no id and no token; only the emailed link accepts an invitation.

## Subscriptions and read-only access

[ADR 029](architecture/adr-029-billing-plans-and-trials.md). `GET /me` carries the
organization's `subscription`: `{ plan, planChosen, status, trialEndsAt, accessUntil, access, deletesAt }`,
or null for an organization without one, which has full access. `access` is `full` or
`read_only`; `deletesAt` is 30 days after `accessUntil` once read-only. It also carries
`smsThisMonth` and `creditsThisMonth`, the same shapes as `usage.smsThisMonth` and
`usage.creditsThisMonth` on `GET /billing`, for the bar from 80 % and the plan badge; null without a
subscription, while read-only, or when the counts could not be read, which never fails the request.
`employeesOverStep`, also `usage.employeesOverStep` on `GET /billing`, is
`{ since, lastDay, blocked }` while the active employees of the active clients are past the step
(a trial's own 5,000 until it ends; never on Enterprise, nor while canceled or read-only), and null otherwise. `lastDay` is the
last day, in Romanian time, new employees are added: a calendar month after `since`. From the
next day, while still over, every write that adds to the count answers `403` with
`reason: employees_over_step`: creating an employee, reactivating one, restoring a client with
active employees, and confirming an employee or client import that brings new active people.
The database refuses it (`STP01`, ADR 029, amendment "A month over the step"), so the data API
refuses it too. The owner is emailed when the count passes the step, from the request that
passed it and from the daily scheduled run, and three days before `lastDay` from that run.

While the organization is read-only, every member request that changes something (`POST`,
`PUT`, `PATCH`, `DELETE`) answers `403` with `reason: read_only` from the membership middleware,
before the handler runs. A participant's change through `/portal/participants/{participantId}/…`
answers the same. Exempt, through `allowWhileReadOnly` placed before those middlewares:
printing a document's unsaved edits, a training's proposal, the portal's notice and language, the caller's setup
guide (closing it and skipping its steps), and what only takes access away: removing a member,
revoking a member's invitation, revoking a participant or a participant's invitation. Reads are
never affected. Accepting an invitation and a client's upload through the contract return link
stay open (ADR 029).

## Billing

[ADR 029](architecture/adr-029-billing-plans-and-trials.md), phase 2. The `billing` module calls
Stripe (`stripe` SDK on its fetch client, API version `2026-09-30.endive`, the one the setup
script pins) and Oblio. Without `STRIPE_SECRET_KEY` every route that needs Stripe answers `503`
with `reason: stripe_unset`, the webhook also without `STRIPE_WEBHOOK_SECRET`. The prices, the
VAT rate, the portal configuration and the account id are read from Stripe by lookup key and
by the setup script's metadata, and kept for ten minutes per isolate.

Every billing route stays open while the organization is read-only. Only the owner in person
calls the owner routes: a specialist and an admin impersonating the owner get `403`.
`GET /billing` answers every member; its `extras` part tells each member whether each kind of
extras is on and, to the owner in person only, its ceiling, what it buys and what it has cost this
month; its `owner` part (next payment, card,
email for invoices, a change set for the renewal, the smallest step each plan needs today, the
invoices) only the owner in person. `usage.smsThisMonth` counts the signing codes sent by SMS
in the subscription's month (see SMS below), and `usage.creditsThisMonth` the AI credits (see
Import credits below). The catalogue's plans carry their users and their steps, each with its
monthly and annual price, its SMS codes, its monthly credits and its welcome credits.

A choice is `{ plan: start | profesional, step, interval: month | year }`, where `step` is one of
the plan's steps of employees (Start 250, 500, 750; Profesional 500 to 5,000); any other step is
`400`. It cannot go below the step today's employees need, Start stops at 750 employees and three
members, Profesional at 5,000 and ten, and Enterprise never comes through here. A choice that
breaks one of those answers `409` with the first problem as `reason` (`step_below_need` with
`minimum`, `employees_over_plan` and `members_over_plan` with `maximum`); `POST /billing/preview`
lists them all in `problems` instead, with `minimumStep`. Other `409` reasons:
`subscription_exists`, `no_subscription`, `enterprise_plan`, `company_details_missing` (the
legal name or CUI under Date firmă, which the invoice needs), `unchanged`, `not_canceling`,
`pdf_pending`. A declined card is `422` with `reason: card_declined`.

**Choosing a plan** creates or reuses the Stripe customer (company name and address, the
owner's email, locale `ro`, `organization_id` in its metadata) and a subscription with the
step's price and the two metered prices, SMS (`sms_overage_monthly_v2`) and AI credits
(`credits_extra_monthly_v2`), which bill only what the extras report,
the 21 % tax rate,
`default_incomplete`, the card saved on the subscription, card as the only payment method (Apple
Pay and Google Pay come through it; Link stays off) and flexible billing mode, with no
`trial_end`: the first invoice is charged now, during a trial too, and the answer carries its
PaymentIntent secret (`intent: payment`). An incomplete subscription is not the organization's
until it is paid: until then a trial stays as it was, with nothing granted, also when the card is
declined or 3-D Secure is never completed; a checkout started again cancels the abandoned one.
Once paid, the row takes the subscription and a trial's `trial_ends_at` becomes the
subscription's start, which ends the trial and its days left.

**Changing** follows the ADR: an upgrade or an addition applies at once, prorated, on a monthly
plan as a line on the next invoice (`create_prorations`), on an annual one charged now
(`always_invoice` with `pending_if_incomplete`, so it applies only once paid, and the answer
may carry a payment secret); monthly to annual applies at once the same way. A downgrade, a
removal and annual to monthly wait for the renewal: a subscription schedule made from the
subscription keeps the current items until the plan item's period end, then the new ones with
`proration_behavior: none` for one interval, and releases the subscription. A downgrade takes
the whole choice to the renewal. A plan chosen during a trial before 2026-11-14, still trialing at
Stripe until the trial's end, changes at once with nothing prorated. A new change releases the
schedule first.

**Cancelling** sets `cancel_at: max_period_end` (not `cancel_at_period_end`, which on a
mixed-interval subscription stops at the monthly SMS item's end) and Stripe's cancellation
feedback, and logs the reason in `subscription_changes`. A plan chosen during a trial before
2026-11-14, not yet charged, is cancelled at once and the organization returns to its plain
trial.
**Resuming** clears `cancel_at`. Reactivating a read-only organization is choosing a plan again.

**The webhook** checks the signature with `constructEventAsync` and Web Crypto, refuses an event
of the other mode or of a connected account, and claims the event through `claim_stripe_event`
first: an event already processed answers `200` at once; a concurrent delivery while the first
holds an active lease answers `503` without touching the lease; a failure records `error`, clears
`attempted_at` and answers `500`, so Stripe delivers it again (an expired lease is reclaimed as a
retry too). History writes in `subscription_changes` for Stripe events are idempotent on
`(organization_id, change, details.stripe_event, coalesce(details.stripe_invoice, ''))`. Each subscription event reads the subscription back from
Stripe and writes the row from it: plan, interval and price version from the items' lookup keys,
the step from the plan item's lookup key (a `v1` subscription's from its plan and packs, as the
smallest step that covers them), `current_period_end` from the plan item, and
`access_until` as the ADR sets it (the trial's end plus 14 days while a plan chosen during a trial
before 2026-11-14 waits for its first charge; null while active, the cancellation date once one is set; 14 days from the first
failed renewal while past due; the end of the paid period once canceled). An organization
follows one subscription; another one's late events change nothing. `invoice.payment_failed`
starts the 14 days (not for the first charge, confirmed in the browser, which leaves the trial
as it was);
`invoice.payment_action_required` is logged; `invoice.upcoming` only recorded.
`customer.updated` with a new default card moves the subscription to it and, while past due,
pays the open invoices at once.

`invoice.paid` for a subscription's first invoice (`subscription_create`) first reads the
subscription back and writes the row from it, since its own event may come later; the welcome
credits then follow the step paid for. `invoice.paid` above zero adds a `billing_invoices` row, issues the Oblio document through
`oblio-documents.ts` (`OBLIO_DOCUMENTS=invoice`: series `SSMUSOR` to the email for invoices or
the first owner's; anything else: a `TEST` proforma to the fixed test client, never emailed),
stores its series, number and link, then downloads the PDF into `billing-invoices` at
`<organization_id>/<series>-<number>.pdf`. Each step checks what is done, so a retried event
issues nothing twice. Lines are named from the catalogue (Stripe's descriptions are English);
a prorated credit is a negative quantity. `charge.refunded` for a whole charge issues a storno
of the original invoice, stored as a negative row keyed by the refund id with `storno_of`, or
cancels the proforma outside production; a partial refund is left alone.

`modules/billing/operator-alerts.ts` posts invoicing problems to the Discord channel of
`DISCORD_BILLING_WEBHOOK` ([deployment guide](deployment.md#discord-alerts-for-invoicing)), after
the response (`waitUntil`) and never failing the event: a paid invoice of a known organization left
without its document, `oblio_total_mismatch` and `oblio_total_unchecked`, a failed payment of a
renewal or change (not `subscription_create`), and a subscription Stripe cancelled for failed
payments. An unissued invoice is posted at once when the failure recurs until someone acts (the
lines do not make the total, missing company details, an Oblio 4xx, Oblio's login or settings),
and otherwise only when a redelivery of the event fails too. A message carries ids, amounts and
the kind of failure, never a name or an error's text. Each alert is claimed once by an
`operator_alerted` row in `subscription_changes`, unique on `details.alert_key`, which is removed
when Discord does not take the post.

`modules/billing/payment-notices.ts` emails the customer in Romanian (`MAIL.sendBillingPaymentNotice`)
for the same payment-failure lifecycle, to the organization owner and, when set and case-insensitively
distinct, `subscriptions.invoice_email`: once per failed renewal or change invoice (sharing the
webhook's guards and `invoices.retrieve` call with `operator-alerts`, never failing the webhook
response, and awaited by the hourly retry cron), once when Stripe cancels a subscription with
`cancellation_details.reason === 'payment_failed'`, and once per `(subscription, accessUntilDay)`
from the morning cron (`scheduledPaymentFailedReminders`) while `status = 'past_due'` and
`access_until` is within the next three days. Each email is claimed atomically by a `customer_notified` row in `subscription_changes` unique on
`details.notice_key` and released when nothing was delivered or no recipient exists (a later
Stripe retry re-attempts a retrying `payment_failed` email and the next morning cron re-attempts a
reminder; a failed send for a non-retried failure or cancellation after the webhook answered `200`
stays logged alongside the operator alert and is not automatically replayed).

`modules/billing/access-notices.ts` emails the owner alone (`MAIL.sendAccessNotice`) from the same
morning cron, at 07:03 UTC in production and 07:33 in non-prod: 7 days and 1 day before a trial
without a plan ends, in Romanian calendar days, and once when such a trial or a `canceled`
subscription has left the organization read-only, with the day its data is deleted. `past_due` rows
and access that ended more than 7 days ago are left out. The claim is the same, with the organization
and the day access ends in a trial's key. A `canceled` subscription's key is
`subscription_ended:<subscription id>`, the one the unpaid cancellation email claims too, so only one
of the two is sent.

`modules/billing/card-expiry-notices.ts` emails the owner alone (`MAIL.sendCardExpiring`) from the
same cron, 30 and 7 Romanian calendar days before the last valid day of the card an `active`
subscription will be charged to. It retrieves from Stripe every such subscription whose
cancellation is not set, one call each, since no webhook announces an expiring card and the expiry
is not stored. Revolut Pay is left out. The claim's key is
`card_expiring_30:<subscription id>:<expiry month>`, or `card_expiring_7:…` for the reminder. One
subscription's Stripe error is logged and the rest go on.

An hourly cron (`modules/billing/event-retries.ts`, at `:17` in production and `:47` in non-prod)
picks up up to 25 live rows of `stripe_events` (`processed_at` and `given_up_at` null, at least an
hour after `received_at` and within Stripe's 30-day retention window, ordered by `attempts` then
`received_at` so stuck rows cannot starve newer ones), claims each lease through
`claim_stripe_event`, reads the event back from Stripe with `events.retrieve` (verifying its mode
and that it carries no Connect account), and runs the same `handleEvent` handler as the webhook.
Expired unalerted rows (>30 days) are checked in a separate batch without calling `events.retrieve`.
If a retry fails, Stripe answers `404 resource_missing` (which also stamps `given_up_at` so the
event is not retried again), or an event has expired, and `alerted_at` is still null, the job posts
a value-free 🔴 alert to `DISCORD_BILLING_WEBHOOK` (event id and type, attempt count, received day
and age, safe error code, and Stripe dashboard event link) and stamps `alerted_at` only when
Discord accepts the post. Setting `given_up_at` stops retries when an operator handles an event
manually (such as issuing an invoice by hand in Oblio).

## SMS

[ADR 029](architecture/adr-029-billing-plans-and-trials.md), "Limits and usage". Every SMS the API
sends goes through one sender (`modules/sms-usage`), which logs it in `sms_sends`: participant
invitations, signature-request notices, signing codes and, through the Send SMS hook, portal
sign-in codes. It refuses with a `reason`:

- `sms_trial`: a trial without the tester switch, or one that has ended, and any subscription whose
  first payment has not gone through (a plan chosen during a trial before 2026-11-14 until the
  trial's end);
- `sms_foreign_number`: a number that is not Romanian (`+40`);
- `sms_allowance_reached`: a signing code past the month's allowance while the extras are off, or
  past the owner's SMS ceiling, and on every plan that cannot have extras (a tester's trial, a subscription past due or ended);

Only signing codes count. The month is the subscription's: from Stripe's billing anchor once the
first invoice is paid, monthly on an annual plan too; in a tester's trial, months from the
trial's start. Without a subscription, or
on Enterprise, nothing limits the codes and the month is the calendar's. The allowance is the
step's (one for every five employees; a tester's trial 300) plus the codes granted by hand. Past
it a code goes by SMS only as an extra: on a paid subscription in good standing whose owner turned
SMS extras on, while the month's extra codes at 0.10 € stay within the ceiling (ADR 029, amendment
of 2026-11-14). Each extra code is reported to Stripe as one `sms_overage` meter event (value 1,
the log row's id as identifier, the subscription's customer) right after the send, and again by
the daily cron when that failed.

What each caller does with a refusal: an SMS invitation answers `409` (`422` for
`sms_foreign_number`) before anything is saved, and the bulk invitation reports the reason on the
person's row; a signature-request notice by SMS is skipped and the request stays without
`notified_at`; a signing session answers `409` with the reason and keeps no session (a signer
with an email always gets the code by email, so a texted code has no email to fall back on), and
with `resumesAt`, the end of the month, for `sms_allowance_reached`. The
Send SMS hook texts a sign-in code when any organization the participant belongs to, or that
invited the number, may text, logs it against the most recent invitation's organization among
those, and otherwise answers `403` with a message.

`GET /billing` answers `usage.smsThisMonth`: `used`, `included` (allowance plus `granted`),
`allowance`, `granted`, `overage` (the month's extra codes), `periodStart`, `periodEnd` (null
while no SMS goes) and `state`: `none` (no SMS goes), `ok`, `near` (from 80 %), `extra` (the
allowance reached, codes going on as extras within the ceiling), `stopped` (the allowance
reached, and extras off or at their ceiling). `usage.invitations` counts the open invitations, each holding one of the plan's
users.

After a signing code is counted, or refused at the month's limit, the sender looks for a usage
notice, in the background of the request: the month's state gives `sms_80` (`near`), `sms_100`
(`stopped`), only the highest reached. It is inserted into
`usage_notices` first, and only the request that inserted it emails the organization's first
owner, at the owner's account email (not the email for invoices: the owner is the one who acts
on the subscription). A failed email deletes the row again, so the next code tries once more. A month
with no limit, and the kinds that are not counted, send none.

## Import credits

[ADR 030](architecture/adr-030-import-from-documents.md), "Usage is counted in credits". What an
import's reading uses is counted in credits in the ledger `credit_entries` (`modules/credits`).
The month's allowance is computed from the step, never stored: 2 × the step + 250 a month
(`monthlyCredits`), so moving up a step or to Profesional raises the month at once. An ordinary
trial has 300 for its whole length, from the trial's start to
its end, without a monthly reset; a tester's trial (the tester switch) 1,500 a month on the
months the SMS follow, with no gift. After the first payment the month is the subscription's, as
for SMS. Without a subscription, or on Enterprise, nothing limits the credits; they are still
recorded. The month's balance is the allowance plus the credits added by hand that month, less
the month's charges net of refunds, less the shortfall of the month before when it ended below
zero. The **welcome gift** is a balance of its own that never expires, used once the month's
credits are gone: 10 × the step, at most 10,000 (`welcomeCredits`), granted by the first
paid invoice (`invoice.paid`, the same step that sets `first_paid_at`). It is fixed then:
`grant_welcome_gift` grants once per organization and answers 0 afterwards, so a later step or
plan adds nothing and a retried event grants nothing twice.

- **Starting.** `POST /imports/{importId}/start` (and the import a split starts) charges the
  import's known part before it moves to `preparing`: 25 for a client import plus one per
  photograph; for an employee import one per photograph and one per PDF page the browser counted,
  sent as `pages` with each PDF when the files are registered (a PDF without it counts one).
  When the month's credits and the gift together do not cover it, the answer is `409` with
  `reason: credits_insufficient` and `credits: { needed, left, renewsAt }` (`left` the month's and
  the gift's together, which may be negative; `renewsAt` null in a trial without a plan), and
  nothing is charged or started. When the messages cannot be queued the charge is taken back.
- **Scanned pages.** Each scanned page of a client import's PDF is charged one credit as the
  pipeline reads it, once per page whatever the queue delivers again. It is never refused: the
  balance may go below zero, at most 150, and the next month starts short by as much.
- **An employee import's pages.** When its files are prepared, the extractor's page count settles
  the start: pages the browser did not count are charged if the credits left cover them, else the
  import fails before any page is read (_Fișierele au mai multe pagini…_) and gets its start back;
  pages it counted that are not there are given back. An employee import never goes below zero.
- **Refunds.** An import that fails while running (`preparing` to `checking`), whichever way it
  fails (the pipeline, the queue's dead letters, the daily clean-up), gets back everything it was
  charged, the gift's part to the gift, by a trigger on `imports`. One that fails from `ready`, left
  after its reading, is not refunded, nor is one the member abandons once started.
- **Own instructions** ([ADR 034](architecture/adr-034-own-instructions-as-app-text.md)). Each
  reading of a library part is charged when its request is sent, 25 credits for the SSM
  instructions and 10 for the PSI ones (`importCredits.ownInstructions`), as `library_part` with
  the part, under the key `library:<import>:<part>:<attempt>`, and never refused: an import that
  has started is not stopped for credits. "Citește din nou" reads, and charges, under the next
  attempt. A part that fails gets that reading back (`library_part_refund`, by a trigger on
  `import_library_parts`); one whose files are too long fails before it is sent, and is charged
  nothing. The start's known part does not include it: only sorting finds the own instructions.
- **Risk evaluations** ([ADR 036](architecture/adr-036-risk-library-and-import.md)). Their reading
  is a library part of its own, charged and given back the same way, 15 credits
  (`importCredits.riskEvaluations`). Its scanned pages were charged by the client reading, one
  credit each, and are not charged again.
- **Safety data sheets** ([ADR 030, amendment of 2026-11-11](architecture/adr-030-import-from-documents.md#amendment-2026-11-11-a-reading-outside-an-import)).
  `POST /clients/{clientId}/fire-substances/read-safety-sheet` charges 3 credits
  (`importCredits.safetySheet`) as `safety_sheet`, with no import, under the key
  `sheet:<uuid>`, refused like an import's start (`409`, `credits_insufficient`, `credits`) when
  the balance does not cover it, so a reading never goes below zero. Every refusal or failure
  after the charge gives it back once (`safety_sheet_refund`, `refund_safety_sheet_credits`, by
  the charge's key), with a client that ignores a dropped connection.

`GET /billing` answers `usage.creditsThisMonth` to every member: `used` (the month's credits
used, net of refunds), `included` (allowance plus `granted`; null where nothing limits them),
`allowance`, `granted`, `shortfall`, `left` (may be negative, by 150 at most; null where nothing
limits; blocks bought included), `giftLeft`, `extra` (credits bought this month in blocks),
`extraLeft` (what the month's blocks still hold, plus what the credits ceiling can still buy in whole blocks while extras apply), `period` (`trial`, one allowance that does not renew, or `month`), `periodStart`,
`periodEnd` and `state`: `ok`, `near` (what is left, the gift and `extraLeft` included, under a
fifth of `included`), `out` (nothing left), `negative` (below zero) or `unlimited`. No amounts
in euros.

**Extras** (ADR 029 and ADR 030, amendments of 2026-11-14). `PUT /billing/extras/{kind}` with
`{ ceilingEuros }` turns `sms` or `credits` on with a monthly ceiling in whole euro (1 to 500),
changes it, or with `null` turns it off; a change applies at once and what was used stays on the
next invoice. Turning one on or raising its ceiling answers `409 extras_unavailable` unless the
subscription has paid and is `active` (a trial, past due, ended, Enterprise, or no
subscription); lowering and turning off always work. Turning one on while a change waits for its
payment answers `409 extras_pending_payment`. Turning a kind on first adds its metered item (`sms_overage_monthly_v2` or
`credits_extra_monthly_v2`) to a Stripe subscription without one of that product (no proration,
idempotent by subscription), releasing and setting again a schedule for the renewal around it.
Usage carries `extrasOn` per kind; for anyone but the owner in person, `GET /billing` and
`GET /me` leave out what the ceiling and the spend could be worked out from: `overage` is 0 and
`used` stops at `included` for SMS, and `extra` and `extraLeft` are 0 for credits. An ended subscription
turns both off (`extras_ended`). The answer, like `GET /billing`'s `extras`, is
`{ unavailable, sms, credits }`, each kind `{ enabled, ceilingCents, limit, used, spentCents }`,
the last four null except for the owner in person: `limit` is the codes, or the credits in
whole blocks, the ceiling buys (10 € is 100 codes, or 600 credits for 9 €), `used` the month's
extra codes or credits bought, `spentCents` their price without VAT. A charge that buys blocks
reports each as one `credits_extra_blocks` meter event (value 1, the block's id as identifier)
right after the charge, and again from the daily cron.
After an extra code is counted and after a charge buys blocks, the API emails the owner at 80 %
of what that kind's ceiling buys (`sms_extra80`, `credits_extra80`) and when nothing more fits
(`sms_extra100`, `credits_extra100`), each recorded in `usage_notices` first so it goes once a
month, and taken back when the email fails. The allowance email at 100 % (`sms_100`) says the codes
go on as extras when SMS extras are on; the safety cap's email (`sms_cap`) is gone.

`GET /imports/{importId}` answers `credits`, null before the import started: `used` (net of what
was given back, the own instructions included), `atStart` (the known part, settled for an
employee import), `scannedPages` (a client import's scanned pages charged), `ownInstructions`
(the readings of its own instructions, net of those given back), `riskEvaluations` (the readings
of its risk evaluations, the same way) and `refunded`.

The workflow **Adaugă credite** (`pnpm grant-credits --email --credits --reason --actor`) adds
credits to the current month of the organization whose owner has the email, through
`grant_credits`, which logs `credits_granted` with the reason and the GitHub account in
`subscription_changes`; it refuses an organization with no limit.

## Members

An owner changes a member's role with `PATCH /organization/members/{userId}` and removes a
member with `DELETE /organization/members/{userId}`. Both call database functions as the
owner; memberships have no write policy. Nobody acts on their own membership (`409`,
`reason: own_membership`), which is what keeps an organization from ending up without an
owner. Someone who is not a member of the caller's organization is `404`. Removing deletes
the membership only: the account, the profile, and what the person created stay, the person
sees no organization, and can be invited again.

## Releases

[ADR 026](architecture/adr-026-updates-and-release-review.md). The update of each release,
read from the `releases` table through the view `release_list` with the caller's token
([data model](data-model.md#releases)). The routes need a signed-in account and no
membership, since releases are not organization data; they carry no `portal` tag, so the
portal's client does not have them.

`GET /releases` lists every release in full, newest `publishedAt` first, not paginated:
there are few. `GET /releases/{tag}` returns one, `404` when no release has the tag and `400`
when the path is not a tag. Each release has `unread` for the caller: published after their
profile was created and after the release they last acknowledged.

`POST /releases/acknowledge` takes `{ tag }` and acknowledges everything published up to and
including that release, through `acknowledge_releases`. When the caller has already
acknowledged a release published later, that one is kept; either way the answer is
`{ "acknowledgedThrough" }`, the tag the profile keeps. `404` for an unknown tag. An account
without a profile gets `409` with `reason: profile_missing`: a profile needs a name, which
this request does not carry, and such an account has nothing unread. The API exposes no write
to the table itself; only the release workflow writes it.

## Setup guide

[ADR 031](architecture/adr-031-setup-guide.md). The routes need a membership and read and write
with the caller's token. `GET /me/setup` reads `setup_progress()`, the caller's
`setup_step_skips` and the two moments on their profile
([data model](data-model.md#setup-guide)), and answers:

- `steps`: the fifteen steps in the ADR's order, each `{ id, state, canDo, lock?, missing? }`.
  `state` is the first that holds of `done`, `skipped`, `locked` and `open`; `account` is
  always done. `canDo` is false for `company` and `authorizations` when the caller is not an
  owner. `lock` is present only on a locked step: `needs-client` (`workplaces-positions`,
  `responsible-persons`, `fire-safety-data`), `needs-workplace-and-position` (`employees`),
  `needs-position` (`risk-evaluation`), `needs-organization-data`, then
  `needs-professional-title`, then `needs-basic-data` (`generate-sets`), `needs-draft`
  (`issue-document`), `needs-employee` (`portal-invitation`, `training`) and
  `needs-training-record` (`signature`). `needs-organization-data` asks only what the sets print:
  the legal name, the representative's name and role, and the fire-safety technician; the CUI,
  the address and the certificate serve the service contract. `missing`, on `company` and
  `authorizations` while not done, lists the focus keys of the empty fields in the form's order:
  `cui`, `legal-name`, `address`, `representative-name`, `representative-role`; `certificate`,
  `fire-safety-technician`.
- `next`: the first open step the caller can do, or null.
- `clientId`: the active client furthest along, or null.
- `ownerName`: the owner's name when the organization has exactly one owner, otherwise null.
- `organizationHasClients`: whether the organization has an active client, whoever added it,
  which words the member steps without «primul».
- `closed` and `finished`: whether the profile has `setup_guide_closed_at` and
  `setup_guide_finished_at`.

`PUT /me/setup` takes `{ closed?, finished? }`: `true` sets the moment to now, `false` clears it
and a missing key leaves it; `409` with `reason: profile_missing` for an account without a
profile. `PUT /me/setup/skips/{step}` and `DELETE /me/setup/skips/{step}` skip a member step
and undo the skip, both idempotent; `400` for any step but the eleven member steps. All three
answer the guide as `GET` does. They are the caller's own state, so they stay open while the
organization is read-only, and during an impersonation they act on the signed-in admin's own
account, as the releases do. During an impersonation every route answers the admin's own done
steps, skips, `closed` and `finished`, while `canDo` and `next` follow the impersonated member's
role, and the locks their organization.

## Dashboard

[ADR 027](architecture/adr-027-dashboard.md). `GET /dashboard/summary` answers every count of
the dashboard in one request, computed each time: the organization's row of the view
`dashboard_summary`, the twelve month ends of `dashboard_employees_at_month_ends`, and a count
of the caller's own pending signature slots with the predicates of `GET /me/signatures`
([data model](data-model.md#dashboard)). All three read with the caller's token. `contracts` is
null for a member who is not an owner; the policies would give a specialist zeros anyway. An
organization without a row answers zeros. `todo.itmReport` is the latest ended semester's report
to the ITM ([ADR 051](architecture/adr-051-itm-semi-annual-report.md)) with its deadline and
whether it has passed in the Romanian calendar, read for owners only: null for anyone else, once
the report is marked sent, and for an organization created after that semester ended.

## Search

[ADR 052](architecture/adr-052-global-search.md). `GET /search?q=` backs the app's search box,
taking a trimmed term of 3 to 100 characters (`400` outside that range) and answering
`{ clients, offers, employees }`, each `{ items, more }` with at most five hits. The handler
folds `q` into client terms (`clientSearchTerms`, stripping legal forms and an `RO` before a CUI)
and worker terms (`searchTerms`), returning empty groups without touching the database when both
fold to nothing. Otherwise it calls `public.search_records` with the caller's token (`security
invoker`), so row-level security scopes every branch to the caller's organization and hides
offers—and any workers of an offer—from non-owners. Every term must match (case- and
diacritic-insensitive): clients and offers on legal name, CUI and locality; workers on name and
marcă, excluding archived employees. Letter-only terms of three or more characters also match
near spellings (`pg_trgm` word similarity), while terms with digits match only as substrings.
Hits rank by prefix, word-start, substring, then near-spelling score, with shorter text and name
breaking ties; archived clients and offers, former workers and workers of archived clients are
included and flagged. CNP, e-mail addresses, phone numbers and street addresses are never matched.

## Participants

[ADR 022](architecture/adr-022-participants-and-the-portal.md) records the design and
[the data model](data-model.md#participants) the database side. Every member invites, resends
and revokes; these routes take a membership like the client routes and are not part of the
portal's client.

| Route                                                                     | Response                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `GET /clients/{clientId}/employees/{employeeId}/participant`              | `{ participant, invitation }`: the active participant, else the pending one |
| `POST /clients/{clientId}/employees/{employeeId}/participant-invitations` | `201` with the invitation, after sending its message                        |
| `POST /clients/{clientId}/participant-invitations`                        | `201` with the client administrator's invitation, after sending its message |
| `GET /clients/{clientId}/participants`                                    | `{ participants, invitations }`: active participants, pending invitations   |
| `POST /participant-invitations/{invitationId}/resend`                     | The invitation renewed for 30 days, after sending its message again         |
| `POST /participant-invitations/{invitationId}/revoke`                     | `204`                                                                       |
| `POST /client-participants/{participantId}/revoke`                        | `204`; the person's records stay                                            |
| `GET /clients/{clientId}/imports/{importId}/portal-invitees`              | `{ items }`: the employees a confirmed employee import brought              |
| `POST /clients/{clientId}/employee-participant-invitations`               | `200` with `{ results }`, one per invitation asked for                      |

A participant carries the `channel` and `address` of the accepted invitation, which is what
they sign in with, `noticeVersion`, and `language`, `ro` or `en` once they chose one in the
portal, else null. The client's "Portal" tab lists them from this route.

An employee is invited with `{ channel, address }`, `channel` `email` or `sms`; the address
must be the employee's own email or phone as their row holds it, which the database checks. The
client administrator is invited with `{ channel, address, employeeId?, fullName? }`: an
employee of the client, whose name is read from their row, or a name. The contract lowercases
an email and puts a phone in E.164 with Romania as the default country, so `0721 000 000`
arrives as `+40721000000`. An invitation is `open`, `expired`, `accepted` or `revoked`;
`resendableAt` is 10 minutes after `lastSentAt`, and the database refuses a message before it.

Sending runs as the member first: `create_participant_invitation` (or
`resend_participant_invitation`) saves the invitation and its send time. Then, with the secret
key and only for this, the API prepares the account the person will sign in with:
`auth_user_id_by_address` finds the account the address already has, since the Auth Admin API
finds no user by phone; without one it creates the user through the Auth Admin API with
`email_confirm: false` or `phone_confirm: false`, so the first code confirms the address. Either
way the account carries `app_metadata.participant: true`, merged into the metadata it already
has, so a platform admin's `role` stays; without the flag the Send SMS hook texts it nothing.
An address that already belongs to a member is reused as it is: the account then has a
membership in the app and participations in the portal. Last, the message goes out over the
`MAIL` or `SMS` binding with `PORTAL_ORIGIN` as its link and no token.

When the account or the message fails the answer is `503` with the reason
`participant_account_unavailable` or `participant_message_not_sent`, and the invitation stays
saved with its send time: the member resends it once the 10 minutes are over. A missing secret
key or binding answers `503` before anything is saved.

Errors carry a `reason` from `participantErrorReasons` in the contracts, all `409`:
`employee_has_participant`, `employee_already_invited` (open at another address),
`address_has_participant`, `address_invited_for_another_person`, `address_not_of_employee`,
`employee_required`, `full_name_required`, `invalid_address`, `sent_recently`,
`invitation_accepted`, `invitation_revoked`, plus `client_archived` and `client_is_lead`. A
client, employee or invitation outside the organization is `404`.

### Inviting the people of an employee import at once

[ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md) adds the bulk
invitation. `portal-invitees` lists the employees whose sheets a confirmed employee import filed
among their files (`client_files.import_id`), which are the employees it created or completed:
an import keeps no list of its own, and the files outlive its proposal. Each carries its email
and phone as the row holds them, `current` (false for a former employee) and `portal`,
`participant`, `invited` (an invitation neither accepted, revoked nor expired) or null.

`employee-participant-invitations` takes `{ invitations: [{ employeeId, address }] }`, at most
`bulkInvitationLimit` (25) rows with each employee once; the app sends a longer list in turns.
The address is as typed: with `@` it goes by email, otherwise as a phone by SMS
(`typedInvitationAddress` in the contracts, which the app uses too). Rows run one after the
other. A former employee (`former_employee`), a participant (`employee_has_participant`) and an
employee with an open invitation (`employee_invited`) are `skipped` with nothing saved or sent.
Otherwise `create_employee_invitation_at_address` saves an address the employee's row does not
hold and creates the single invitation's `create_participant_invitation` in one transaction, so
an invitation refused leaves the row as it was; the account and the message follow as for a
single one. A row that cannot be done is `failed` with its `reason`: a participant error reason,
`invalid_address` for text that is neither, `employee_not_found`, `contact_not_saved` (the
employee's row refused the address) or `invitation_failed`; when only the account or the message
failed, `invitation` holds the saved invitation for a resend. A failing row never stops the next,
whatever the failure. An archived client or a lead is
`409` before any row, and a missing binding for a channel asked for `503`.

## Portal

The routes under `/portal` are the portal's and nothing else's. Each carries the OpenAPI tag
`portal`, which is what puts it in the portal's generated client ([API client](api-client.md));
no route outside the prefix has the tag.

| Route                                                                 | Who                  | Response                                                                                                                       |
| --------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /portal/me`                                                      | Participant          | `{ participations: [ … ], analyticsChoices }`, the participations never empty                                                  |
| `PUT /portal/analytics-choices/{purpose}`                             | Participant          | The account's two [analytics choices](#analytics-choices) for the portal after `{ granted, noticeVersion }`; allowed read-only |
| `POST /portal/participants/{participantId}/notice`                    | Participant          | `204` after recording `{ version }` of the privacy notice                                                                      |
| `PUT /portal/participants/{participantId}/language`                   | Participant          | `204` after saving `{ language }`, `ro` or `en`                                                                                |
| `GET …/{participantId}/training-records`                              | Employee             | `{ items, training }`: own records newest first with their `slots`, the states                                                 |
| `GET …/{participantId}/data`                                          | Employee             | _Datele mele_: what the sheets print, and the provider                                                                         |
| `GET …/{participantId}/sheets`                                        | Employee             | `{ ssm, su }`, each `{ ready, missing, stored, sequences, versions }`                                                          |
| `GET …/{participantId}/sheets/{domain}`                               | Employee             | `200 application/pdf`, as stored once signing has started; `409 missing_sheet_data`                                            |
| `GET …/{participantId}/employees`                                     | Client administrator | `{ items }`: current employees with their training states                                                                      |
| `GET …/{participantId}/employees/{employeeId}/training-records`       | Client administrator | As the employee's own                                                                                                          |
| `GET …/{participantId}/employees/{employeeId}/sheets`                 | Client administrator | As the employee's own                                                                                                          |
| `GET …/{participantId}/employees/{employeeId}/sheets/{domain}`        | Client administrator | As the employee's own                                                                                                          |
| `GET …/{participantId}/responsible-persons`                           | Client administrator | `{ items }`: the client's active responsible persons                                                                           |
| `GET …/{participantId}/signature-requests`                            | Participant          | `{ items }`: the pending requests addressed to them                                                                            |
| `GET …/{participantId}/employees/signature-requests`                  | Client administrator | `{ items }`: the client's pending requests                                                                                     |
| `GET …/{participantId}/signing-agreement`                             | Employee             | `200 application/pdf`, their own signing agreement                                                                             |
| `GET …/{participantId}/signing-agreement/state`                       | Employee             | `{ agreement, unavailable }`: null until they sign it or the specialist records one                                            |
| `GET …/{participantId}/employees/signing-agreements`                  | Client administrator | `{ items }`: agreements awaiting the employer, then those signed electronically                                                |
| `GET …/{participantId}/employees/{employeeId}/signing-agreement`      | Client administrator | `200 application/pdf`, as the employee's own                                                                                   |
| `POST …/{participantId}/signing-sessions`                             | Participant          | `201 { sessionId, channel, addressHint, expiresAt, items }`; the code is sent                                                  |
| `POST …/{participantId}/signing-sessions/{sessionId}/sign`            | Participant          | `{ signed, failed, agreements }` after `{ code }`                                                                              |
| `GET …/{participantId}/tests`                                         | Employee             | `{ ssm, su }`, each `{ status, results, attempts, inProgress }`                                                                |
| `GET …/{participantId}/tests/{domain}/{test}/study-card`              | Employee             | `{ explanations, material }`; `material` null while none is issued                                                             |
| `POST …/{participantId}/tests/{domain}/{test}/attempts`               | Employee             | `{ attempt }`, started or resumed; `409 test_not_awaiting`                                                                     |
| `PUT …/{participantId}/test-attempts/{attemptId}/answers/{index}`     | Employee             | `{ attempt }` after `{ chosen }`; `400 option_out_of_range`, `409 attempt_finished`                                            |
| `POST …/{participantId}/test-attempts/{attemptId}/finish`             | Employee             | `{ id, score, total, passed, mistakes, … }`                                                                                    |
| `GET …/{participantId}/materials/{domain}`                            | Participant          | `200 application/pdf`, the issued material; `404 material_not_issued`                                                          |
| `GET …/{participantId}/tests/results/{resultId}/sheet`                | Participant          | `200 application/pdf` inline, the [test sheet](#the-test-sheet); `404 test_sheet_not_available`                                |
| `GET …/{participantId}/sheets/{domain}/link`                          | Employee             | `{ url, fileName, expiresInSeconds }`, a ten-minute link to one stored sheet                                                   |
| `GET …/{participantId}/employees/{employeeId}/sheets/{domain}/link`   | Client administrator | As the employee's own                                                                                                          |
| `GET …/{participantId}/signing-agreement/link`                        | Employee             | `{ url, fileName, expiresInSeconds }`, a ten-minute link to the stored agreement                                               |
| `GET …/{participantId}/employees/{employeeId}/signing-agreement/link` | Client administrator | As the employee's own                                                                                                          |
| `GET …/{participantId}/materials/{domain}/link`                       | Participant          | `{ url, fileName, expiresInSeconds }`, a ten-minute link to the issued material                                                |
| `GET …/{participantId}/tests/results/{resultId}/sheet/link`           | Participant          | `{ url, fileName, expiresInSeconds }`, a ten-minute link to the stored test sheet                                              |

`…` stands for `/portal/participants`. `requireParticipant` (`src/lib/participant.ts`) runs
after `requireAuth` on every one of them: as the caller it calls `resolve_participations()`, which
links the account's confirmed address to its open invitations (`accept_participant_invitations()`,
a no-op when there are none) and returns `current_participations()`, in one transaction. It
answers `403` when the account has none. It never looks at a membership: a member who is
also a participant uses the portal as the participant. A route for one participation takes its
`participantId` from the path and answers `404` for one that is not the caller's. The
employee's routes answer `404` for a client administrator who is not an employee; the
administrator's routes answer `403` to an employee, checked in the API because the portal's reads
take the secret key (below).

A responsible person reads as the decisions name them: `fullName`, `jobTitle`, the `roles` as
keys (the contracts' `responsiblePersonRoleLabels` word them), `employeeId` or null for someone
who is not an employee, and the name of the one `workplace` they answer for, or null for every
workplace. Archived rows are left out, and the list is ordered by name.

A training record reads as its row of the sheet prints it, with `slots`: the slots the record
has, derived by the same rule as `GET /clients/{clientId}/training-records/{recordId}/signatures`
(`recordSlots` in `src/modules/signing/record-slots.ts`), each cut to `slot`, `state`,
`signedAt`, `signerName` and `signerJobTitle`, which the signed sheet prints. The request, the
addressed account, the delivery times and the void reason, which is the member's own words, stay
with the specialist. The request and signature rows come embedded in the records query. The
portal says a
slot that is `signed` or `paper`; a `void` one reads as not signed, and a live request shows
through the signature requests list. A record's `source` is its training's: one from `paper`
has no slots, its signatures being on the paper sheet.

**The participant's token reads no table of a client** ([ADR 022](architecture/adr-022-participants-and-the-portal.md),
amended 2026-11-01): a policy chooses rows, not columns, and the token can query PostgREST
directly. The portal's reads take the secret key through `createPortalReadClient` in
`src/lib/participant.ts`, which only works after `requireParticipant`; every one filters by the
participation's client, and by its employee for an employee's route, names its columns, and is
built field by field into a schema of its own in `packages/contracts/src/participants.ts`: never
the CNP, the specialist's notes, a training's notes, or the organization's bank, contract and
terms details. Nothing of the app's responses is reused as-is. A new portal route does the same.
The participant's own token still calls `resolve_participations()` and the definer functions (the
notice, the language, the tests, the material) and reads the signature requests addressed to it.

**The tests.** A participant never reads `test_questions`, whose options carry the key: the
draw, the answers and the finish are the definer functions `start_test_attempt`,
`answer_test_attempt` and `finish_test_attempt`, the study card `test_study_card`, called as the
participant ([data model](data-model.md#knowledge-tests)). `GET …/tests` reads the employee's
`test_status`, their results and their finished attempts as summaries without the questions,
and the participation's attempt in progress of the test that awaits, which carries no key until
the finish, as
`{ questionId, text, options: [{ text }], chosen }`. Starting passes the newest issued material
revision as the attempt's `material_revision_id`, and `CF-Connecting-IP` and the user agent as
the signing evidence does; finishing passes them again. The answer's question is the path's
index from 0, a string of digits in the OpenAPI document. The outcome of a finish is the score,
the total and `passed`, and for a failed attempt `mistakes`, each question answered wrong with
its `index`, `text` and `explanation`: never the options and never which one was correct, since
a retake is drawn and shuffled again. A pass then puts its result on the stored signed sheet
(above, [Knowledge tests](#knowledge-tests)). The client administrator's `GET …/employees`
answers `tests` beside `training`.

**The material** (`GET …/materials/{domain}`) is the newest issued revision of the client's
general training material (`ssm`) or fire-safety own instructions (`su`), the two type keys of
the contracts' `portalMaterialTypeKeys`, served inline. A participant reads no document row, so
`portal_material(participant, domain)`, security definer, answers the revision for the caller's
own participation, and the API reads its PDF with the secret key. No Storage policy and no
manifest flag were added: the function is the one place that says which documents the portal
shows.

The secret key also reads files for the sheets and the signing agreement: a template from
Storage with `createAdminFileStore`, because Storage's template policy admits members only, and a
stored signed sheet's or agreement's file the same way, each from a row read for the
participation's client and employee.

## Knowledge tests

The knowledge tests of [ADR 024](architecture/adr-024-knowledge-tests.md): the question bank for
members, an employee's tests in the app, the paper result, and what the documents and the sheets
print. The portal's own routes are under [Portal](#portal). The modules are `src/modules/tests/`
(the bank, the employee's tests, the rows shared with the portal) and
`src/modules/portal/test-routes.ts`; the shapes are in `packages/contracts/src/tests.ts`.

| Route                                                                       | Access                          | Response                                                                                                                                              |
| --------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /organization/tests/questions`                                         | Verified user with a membership | `{ sittingSize, minimumActiveQuestions, passMarkPercent, tests: [{ domain, test, code, title, activeCount, questions }] }`; `?domain=&test=`          |
| `POST /organization/tests/questions`                                        | Verified user with a membership | `201 { question }`, an own question                                                                                                                   |
| `PATCH /organization/tests/questions/{questionId}`                          | Verified user with a membership | `{ question }`; `409 question_built_in` for a built-in                                                                                                |
| `DELETE /organization/tests/questions/{questionId}`                         | Verified user with a membership | `204`; `409 question_built_in`, `409 test_below_minimum`                                                                                              |
| `PUT /organization/tests/questions/{questionId}/hidden`                     | Verified user with a membership | `{ question }`, hidden; `409 question_not_built_in`, `409 test_below_minimum`                                                                         |
| `DELETE /organization/tests/questions/{questionId}/hidden`                  | Verified user with a membership | `{ question }`, restored                                                                                                                              |
| `GET /clients/{clientId}/employees/{employeeId}/tests`                      | Verified user with a membership | `{ ssm, su }`, each `{ status, results, attempts }`                                                                                                   |
| `POST /clients/{clientId}/employees/{employeeId}/tests/results`             | Verified user with a membership | `201 { result }`, a pass of the printed test; `409 test_not_awaiting`                                                                                 |
| `PATCH /clients/{clientId}/employees/{employeeId}/tests/results/{resultId}` | Verified user with a membership | `{ result }`; `409 result_from_attempt` for a portal result's day or material, `409 examiner_signed` for the examiner once they signed the test sheet |
| `GET …/tests/results/{resultId}/sheet`                                      | Verified user with a membership | `200 application/pdf` inline, the stored test sheet; `404 test_sheet_not_available` for a paper result                                                |
| `GET …/tests/results/{resultId}/sheet/link`                                 | Verified user with a membership | `{ url, fileName, expiresInSeconds }`, a ten-minute link to the stored test sheet; `404 test_sheet_not_available` while none is stored                |
| `POST …/tests/results/{resultId}/sheet/paper-signatures`                    | Verified user with a membership | `{ resultId, sheet }` after `{ slot: trainee \| examiner }` marked on paper; `400 examiner_required`, `409 slot_signed`                               |

**The bank.** Owners and specialists alike, as the policies have it. The list reads
`test_questions`, which the members' policies narrow to the built-ins and the organization's
own, in the order `active_test_questions` prints them (position, the built-in first, then the
oldest), and the organization's `test_question_hides`; each question carries `builtIn` (no
organization) and `hidden` (a hide row), and each test its `activeCount`. The sitting size, the
minimum of active questions and the pass mark are the contracts' constants (ten, ten, 70%),
answered so the app shows them and never sets them. An own question without a `position` takes
the one after the test's highest. Only an own question is edited or deleted
(`question_built_in`, checked before the write); only a built-in is hidden (`TST02`,
`question_not_built_in`), and hiding one already hidden writes nothing. The database refuses to
leave a test with fewer than ten active questions (`TST01`), which the API answers as `409` with
reason `test_below_minimum` and the message "Un test trebuie să păstreze cel puțin zece
întrebări active." There is no preview route: the app draws the question as the employee will
see it from the bank's own row.

**Citations as links.** Every question the bank routes answer carries `citationParts` beside
its `citation`: the citation split by `parseCitation` (`packages/contracts/src/legal-citations.ts`)
into the acts, articles and annexes it names, in order, so that the parts' `text` joined gives the
citation back, each part a `CitationPart`
`{ text, act, article, annex, url, target }`. A part that names an act of
`legal-acts.json` with a portal page carries the act's id and, for an article or annex, its label
(`"23"`, `"80^1"`, `"2"`); its `url` is the article or annex on `legislatie.just.ro`
(`target` `article` or `annex`) when the act's `article_anchors`, read from the newest form the check has seen, place it exactly once, and the act's page (`target` `act`) otherwise: before the daily check has read the act or after it has seen a newer form whose anchors it has not read yet, for an article
the current form does not have, or for a number both the act and the norms it approves use
(O.M.A.I. 712/2005 art. 1–4). Text that names no watched act, the provider's own instructions
(`IPSU, art. 151`) included, is one plain part with `act`, `url` and `target` null; a question
without a citation has none. The anchors are read with the member's token, once per response for
every act its questions name. A failed read is logged and the articles link to their acts: the question, saved already, and the bank still answer.

**Errors.** `fromDatabaseError` (`src/lib/db.ts`) translates the schema's codes, the raised text
being the `reason` (the contracts' `testErrorReasons`) and the message Romanian: `TST01`, `TST02`,
`TST03` (`attempt_finished`), `TST05` (`test_not_awaiting`) and `TST06` (`result_from_attempt`)
as `409`, `TST04` (`question_out_of_range`, `option_out_of_range`) as `400`. The portal's
handlers answer the definer functions' `P0002` (`participant_not_found`, `attempt_not_found`) as
`404`.

**An employee's tests.** `GET …/tests` answers per domain the `status` from `test_status`
(`state`, `awaitingTest`, `lastPassedOn`, and `dueOn` for fire safety), the `results` newest
first (`takenOn`, `material`, `grade` `admis`, `examiner` `{ name, jobTitle }` or null, `source`
`portal` or `paper`, `attemptId`), and the `attempts` newest first as summaries: `startedAt`,
`finishedAt`, `score`, `total`, `passed`, never the questions. Each result carries `sheet: { available, signed: { trainee, examiner } }`, its
[test sheet](#the-test-sheet): `available` once the stored PDF exists, never for a paper result,
and each slot's state as a record's slots have them (`unassigned`, `pending`, `signed`, `paper`,
`void`), from `test_sheets`, its requests and `test_sheet_signatures` as the caller reads them.
The portal's `GET …/tests` carries the same `sheet` on each result. The client's employee lists and the organization's _Angajați_ answer
`tests: { ssm, su }` beside `training`, from the computed relationship `test_status`, and
`?testState=passed|pending|annual_due|unverified|none` filters as `?trainingState=` does: `passed` keeps
those passed in both domains, any other state those in it in either, through an inner embed.

**A paper result** is a test filled in on the printed copy and passed: the day (not in the
future), the examiner, null or left out where the sheet names none, the grade `admis` and the material, by default the test's name and code
(`testResultMaterial`). It is taken while the test can be owed, read from the hiring training
and the results rather than from the state, which a leaver has none of: a hiring result once
the domain's hiring training is recorded (the introductory general one for occupational safety,
the workplace one for fire safety) and before a hiring pass in that domain, otherwise
`409 test_not_awaiting`; an annual fire-safety one at any time, since a paper sheet may record
annual tests where its hiring one could not be read ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)). A failed paper test is not recorded.
`PATCH` replaces the examiner, and of a paper result the day and the material; a portal result's
day and material are the attempt's (`TST06`).

**On the sheets.** The individual training sheets read the employee's `test_results` of the
domain beside the records. The occupational safety sheet prints them in annex 11's block,
oldest first, as `testResults: [{ date, material, grade: "Admis", examiner: "Name, job title" }]`
with `blankRows.testResults` to five rows. The fire-safety sheet, whose form has no such block,
prints a pass as a row of its periodic table, sorted with the training rows by day: the
material followed by ": admis" ("Verificare anuală pe bază de test (TPSU): admis"), no duration,
the employee's position as the occupation and the examiner where the trainer is named. On a
stored signed sheet a result fills its row as a training record does (below, and
[data model](data-model.md#signatures)): when a result is recorded on paper, when the finish of
a passing attempt records it, and when it changes, `syncResultRows` fills the next free `t` row
of the occupational safety sheet (`tN_date`, `tN_material`, `tN_grade`, `tN_examiner`,
`tN_note`), or the next periodic row of the fire-safety one (`pN_date`, `pN_duration` empty,
`pN_occupation`, `pN_material` with "(examinator: …)" after it, since the row's other column is
a signature nobody gives), on a continuation sheet once the block's five rows or the page are
taken. No slot signs the row: the [test sheet](#the-test-sheet) is what the trainee and the
examiner sign. An employee without a stored sheet is left alone; their first sheet places every result they have,
among the records by day. Best effort: the result stands if the row could not be filled.

**On the documents.** The three tests, `test_hiring`, `fire_test_hiring` and
`fire_test_annual`, print every active question of the organization's bank
([document engine](document-engine.md#knowledge-tests)). The document facts read
`active_test_questions` of the preparer's organization for each test
(`src/modules/documents/knowledge-tests.ts`), numbered from 1, the options lettered `a` to `d`
and the key the correct letters in upper case, as `knowledgeTests` of each set's context, which
no template prints as a name: `documentData` and `fireSafetyDocumentData` give a test its own
`test` (code and title) and `questions` by type key, as a decision gets its number, so no other
document of the set holds the bank in its snapshot. The revision's snapshot keeps `questions` as
printed, and "Date modificate" compares it with the bank as it is: an edited, hidden or new
question marks the draft, and generating it again prints the bank as it stands.

### The test sheet

A pass in the portal renders a **test sheet** (_fișa de test_), signed as ADR 023 signs a record
(`src/modules/test-sheets/test-sheets.ts`; [data model](data-model.md#test-sheets), [document
engine](document-engine.md#the-test-sheet)). After the finish records a pass, `afterPass` in
`src/modules/portal/test-handlers.ts` fills the result's sheet row and calls `afterTestPass`,
best effort and with the secret key: `ensureTestSheet` merges the `test_sheet` template with
`buildTestSheetData` from the attempt as it was sat (its questions and options in the shown order,
the options chosen, the score and total), the employee's name and position, the client, the test's
code and title and the day, converts it with `convertForm`, makes `test_sig_trainee` and
`test_sig_examiner` signature fields with `prepareSheet`, fills `test_examiner_name` and
`test_examiner_job_title` from the result, and stores it at
`{organizationId}/test-sheets/{clientId}/{employeeId}/{resultId}/v1-{nonce}.pdf` in the documents bucket with its
`test_sheets` row; two calls racing keep one sheet. Then `issueTestSheetRequests` asks the
trainee, the employee's own active participant (none while their agreement is `withdrawn`), and
the examiner: the member whose profile name is the result's examiner by `samePerson`, as a slot's
signer is matched, else an active participant of the client of that name, else nobody, the slot
left for a member to mark on paper. A slot with a live request or a signature is left alone. No
message goes out: the request lists show them. A pass whose sheet could not be drawn up has it
drawn up, with its requests, the first time the sheet is read.

The sheet is never drawn up again: the attempt is frozen. A `PATCH` of the result's examiner,
which the database voids the pending examiner request for (`signer_changed`), fills the examiner's
fields again as the sheet's next version and requests the slot from the new examiner, issued by
the member, best effort; once the examiner has signed, electronically or on paper, the database
refuses the change, `409 examiner_signed`. Each write makes the next version from the current
bytes, checked against the digest, as a file of its own (`…/v{version}-{nonce}.pdf`), and moves
the row on only where `version` is still the one read; the loser removes its file and tries once
more, then answers `409 sheet_busy`. A signature (below, the signing session) is
`applyTestSheetSignature`: the first certifies the file with filling and signing as the only
permitted changes; the examiner's fills the examiner's fields from the result first, in the same
version, and locks them; the trainee's locks nothing. The appearance prints the name the slot
prints, `semnat electronic` and the day, the reason "Fișa de test: persoana testată" or
"…: examinator".

`GET …/tests/results/{resultId}/sheet` answers the stored PDF inline, named
`Fisa-de-test-{code}-{Name}-{yyyy-mm-dd}.pdf`, after reading the result as the member; the
portal's `GET …/{participantId}/tests/results/{resultId}/sheet` after reading it as the
participant, the employee's own or, for a client administrator, any of the client's, the file read
with the secret key in both. Their `…/sheet/link` routes read the result the same way and sign
a ten-minute link to the stored version, for a real anchor; a sheet the pass could not draw up
has none (`404 test_sheet_not_available`), since drawing it up, which issues its requests, is
left to the PDF route a click asks for. `…/sheet/paper-signatures` calls `mark_test_sheet_paper_signature`,
which names the employee or the result's examiner in the evidence, and answers the sheet's
summary.

## Signatures

[ADR 023](architecture/adr-023-advanced-electronic-signature.md) records the design and
[the data model](data-model.md#signatures) the database side. The `signing` module holds the
routes below, the signing sessions among them; the signed sheet they sign on is the
`signed-sheets` module's.

| Route                                                                    | Response                                                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `GET /clients/{clientId}/signer-candidates`                              | `{ items }`: members, then active participants, each account once             |
| `GET /clients/{clientId}/training-records/{recordId}/signatures`         | `{ recordId, slots }`, each slot with its state                               |
| `POST /clients/{clientId}/training-records/{recordId}/signatures/paper`  | The slots, after `{ slot, signerName, signerJobTitle? }` marked on paper      |
| `POST /clients/{clientId}/training-records/{recordId}/signatures/void`   | The slots, after `{ reason }` voided every live signature and request         |
| `GET /me/signatures`                                                     | A page of the caller's pending signatures, a row per training or test sheet   |
| `GET /clients/{clientId}/signature-requests`                             | `{ items }`: the client's requests in `?state=` (`pending` by default)        |
| `GET /clients/{clientId}/employees/{employeeId}/signing-agreement`       | `200 application/pdf`, the act adițional drawn up on the spot                 |
| `GET /clients/{clientId}/employees/{employeeId}/signing-agreement/link`  | `{ url, fileName, expiresInSeconds }`, a ten-minute link to the stored file   |
| `GET /clients/{clientId}/employees/{employeeId}/signing-agreement/state` | `{ agreement, unavailable }`: the state, or null, and why it cannot be signed |
| `PUT /clients/{clientId}/employees/{employeeId}/signing-agreement/state` | The agreement after `{ state: generated \| signed_on_paper, clientFileId? }`  |
| `POST /me/signing-sessions`                                              | `201 { sessionId, channel, addressHint, expiresAt, items }`; the code is sent |
| `POST /me/signing-sessions/{sessionId}/sign`                             | `{ signed, failed, agreements }` after `{ code }`                             |

Every member route takes a membership; the four portal routes are in the [Portal](#portal)
table, with the `portal` tag.

**Requests at save.** `POST` and `PUT …/trainings` with `signers` first read the signer
candidates and refuse, before saving: an account that is neither a member of the organization
nor an active participant of the client, `422` with `signer_not_of_client`, and an account whose
own name (a member's profile name, an employee participant's `last first`, an administrator's
name) is not the name the slot prints, compared without order, case, hyphens or diacritics by
`samePerson` of the contracts, `422` with `signer_name_mismatch`, each with the slot in `issues`.
An edit that changes a slot's printed name while keeping its signer is checked the same way. After
the save, best effort, for every record of the training and every slot it has (the verifier only
with a verifier, the admitter only with an admission): the trainee's to the employee's own active
participant, found by the API, unless the employee's agreement is `withdrawn`; the trainer's,
verifier's and admitter's to the accounts named. A slot left out or null is signed on paper, and
a body without `signers`, or a training whose `source` is `paper`, asks nobody. A slot whose live
request is already addressed to the signer wanted, pending or signed, is left alone, so a save
after an edit issues only what the edit voided (the database voids the pending requests of a
record whose printed facts or source change). A pending request addressed to someone else gives
way with `signer_changed`, and one whose slot is now null or left out with `paper`. All of it is
one call to `issue_signature_requests`, as the member, so a request is voided only together with
its replacement, answered one row per signer and slot so that a training of 500 people stays
under the data API's 1,000 rows; a refusal there (the database's `SIG05`, `SIG03`) is logged and the save still
answers `201` or `200`, the next save issuing what is missing. A signed request is never touched by
a save. Then the rows: one read finds the records whose employee has a stored sheet of the domain, and each
of those is a `training_sheet_row` message on the queue `ssm-usor-regeneration`, so the save does not wait
for the PDFs. The consumer (`consumeAfterSave` in `modules/signing/after-save.ts`) gives the record a row if it has none and fills its row again from the
record as it is then, while no live electronic signature holds it (see the signed sheet below); a failure that may pass, such as an unreachable
service, a database error or a busy sheet, is tried again, up to four deliveries, and a signature that comes first fills the row itself.
`GET …/trainings/{trainingId}` answers `signers: { trainer, verifier, admitter }`, the account
each slot's live request (pending or signed) is addressed to on any of the records, the first
issued, null when none is, for the form to start from.

Each signer is then told once per save, with the number of requests issued to them and never
the list: by email whenever the person has one (a member's account email; an employee's email
on their row; otherwise the address of the participant's accepted invitation), else by SMS to
the phone, through `sendSignatureRequest` of the mail or SMS Worker. Each signer is one
`signature_notice` message on the same queue, naming the account and the request ids and never the address:
the consumer reads the contact, and counts the requests still pending and untold, so a message delivered
again after `notified_at` is set tells nobody twice. A delivery cut short before that tells the signer again
rather than never. A member is sent to the
app's address and signs there; a participant, and every trainee, to the portal's. A message
that fails is tried again as above and otherwise leaves its requests standing; `notified_at`, which members may not write, is set
with the secret key on the requests whose signer was told.

**Slots.** A slot is `pending` (with `signer: { accountId, name }`), `signed` electronically or
`paper`, with `signedAt`, `signerName` and `signerJobTitle` as printed, `void` when its request
or signature was voided and nothing replaced it (`voidedAt`, `voidReason`, a code the app labels:
`record_changed`, `signed_on_paper`, `signer_changed`, `paper`, `signer_left`, `archived`,
`withdrawn`, or the member's own words), or `unassigned`. `hasSignatures` is true once the record
has any signature row, voided and paper ones included, which is when the database refuses to
delete the record or its training (`record_has_signatures`). `…/paper` calls
`mark_paper_signature`; `…/void` calls `void_training_signatures`, which also strikes the
record's live sheet row when an electronic signature was voided, and then writes _anulat_ into
that row's note on the PDF (`voidRow`; a record never placed on a sheet is fine, and a failure
here leaves the note for the sheet's next write). Both answer `404` for a record outside the
client in the path, checked before the function runs.

**Errors.** The database's codes become API errors in `fromDatabaseError`, the raise's message
being the `reason`: `SIG01` (`record_signed`, `record_has_signatures`), `SIG02`
(`slot_signed`), `SIG06`, `SIG07` (`agreement_signed_electronically`), `SIG08`
(`request_not_pending`), `SIG09` (`session_mismatch`, `session_used`) and `SIG10`
(`agreement_not_awaiting`, `agreement_signer_not_party`, `agreement_recorded`) are `409`; `SIG03`
and `SIG05` are `422`; `SIG04` (`reason_required`, `signer_name_required`, `examiner_required`) is `400`; any other
foreign-key refusal (`23503`) is a plain `409`. The signing code's own refusals are `409` too, from
the API: `code_rate_limited` (a second code within 60 seconds, with `retryAfterSeconds`),
`code_attempts_exceeded`, `code_expired`, `code_already_used` and `code_invalid` (with
`attemptsLeft`).

**Lists.** A request names a training record's slot or a test sheet's, and the four lists answer
both alike: every item has `kind` (`training_record` or `test_sheet`), `label`, one line naming
what it signs from `signatureRequestLabel` of the contracts ("Instruire introductiv-generală SSM ·
05.01.2026", "Fișa de test · Test la angajare SSM · 21.10.2026"), and `employee` `{ id, lastName,
firstName }`; `record` is set for a record's request and `testSheet` for a sheet's, the other null.
The members' `testSheet` is `{ id, resultId, domain, test, takenOn }`; the portal's adds `code`,
`title`, `score`, `total` and `examiner` (`{ name, jobTitle }` or null), and its `signerName` is the
employee for the trainee and the result's examiner for the examiner. A sheet's `slot` is `trainee`
or `examiner`, the value lists alone carry (`signatureRequestSlotSchema`). An item carries the
request, the client, the record (its training, employee, day, domain and phase) or the test sheet,
and `agreement`, the employee's signing agreement with its state and the two
signing moments, null when none is recorded, which the app and the portal show as "act adițional
nesemnat" unless it is `signed_electronically`, `signed_on_paper` or `in_contract`, and as
"așteaptă angajatorul" once the employee has signed. A request whose client, record, employee or
training a policy hides is left out of a list rather than failing it. The portal's items carry
the record as its row of the sheet prints it and `signerName`, the person the slot prints. Both
portal lists read the client's pending requests with their records and test sheets in one read with
the secret key, the employee's only those addressed to their account: a workplace manager signs
other employees' admissions, and an examiner who is a participant other employees' test sheets. The administrator's list is refused to an employee with `403`.

`GET /me/signatures` is the app's _Semnături_ place: the caller's own pending requests as
trainer, verifier, admitter or examiner in the membership's organization, read from the view
`signature_list` ([data model](data-model.md#the-signatures-list)), one row per training or test
sheet with `slots`, `issuedAt` (the oldest request), `signatures` and `workers`, each worker with
their agreement and their requests, so that the app can choose a whole row for a signing session
without opening it. The trainee's slot is not listed. `sort` is `issuedAt`
(the default, ascending), `day` or `client`, the oldest request breaking ties; `client`, `domain`
and `kind` (a phase or `test`) filter, repeated for several values, and `q` matches every term
within one worker's name, never a CNP. `total` and `unfilteredTotal` count rows, `signatures` and
`unfilteredSignatures` the requests on them; they are read from the rows, a thousand at a time,
since PostgREST caps a response and has no aggregates here.

**The signing agreement** is drawn up like an individual training sheet: merged from the
`signing_agreement` template with `buildSigningAgreementData` (the employee, the client's legal
name, CUI, registered office and representative, the provider's legal name) and converted, never
stored until it is signed. It names the channel the codes go to, email when the employee's row
has one, else the phone; with neither it answers `409` with `employee_has_no_address`. Without
the client's legal representative's name or role it answers `409` with `missing_document_data`
and `client.representativeName` or `client.representativeRole` under `missing`, as the documents
do; `PUT …/state` with `generated` refuses the same way. The portal reads its template with the
secret key, as the sheets do. `PUT …/state` takes `generated`,
`signed_on_paper`, `withdrawn` (the employee went back to signing by hand: the database voids
their pending trainee requests and no new one is issued while it stands) or `in_contract` (a new
hire whose contract carries the clause, which counts as agreed), inserts the row or updates only
the columns members may change, and never sends `marked_by`, which the database sets to the
member signed in; `signed_electronically` is the signing session's. An agreement recorded in any
state but `generated` cannot be deleted. Every agreement state answer carries `awaiting`,
`employee` or `employer` while the agreement waits for that party's electronic signature, else
null. The employee's signature is awaited from their first sign-in, before any member records
the agreement (ADR 023: the act is the first thing the portal offers), so `agreement` null means
the employee may sign it; the answer's `unavailable` says when they cannot yet, with the same
reasons drawing it up would refuse (`missing_document_data` with `missing`, or
`employee_has_no_address`), and is null once the agreement no longer awaits the employee. An
employee who signs before any member recorded the agreement records it as `generated`
themselves, with the secret key, just before the evidence row.

**The authority and the identities.** The app is its own certificate authority. Its secrets
are `SIGNING_CA_KEY` (P-256, PKCS#8 PEM), `SIGNING_CA_CERT` (PEM) and
`SIGNING_KEY_ENCRYPTION_KEY` (32 bytes, base64), made by
`pnpm --filter @ssm-usor/api signing:ca`, which prints the three `.dev.vars` lines; a PEM may
carry its line breaks as `\n`. `loadSigningCa` refuses a certificate that has expired and a key
that is not the certificate's (it signs a random probe and verifies it with the certificate's
public key); without the secrets, or with either refusal, signing answers `503` with
`signing_unavailable`. `src/lib/signing-ca.ts` issues an identity: a P-256 key from WebCrypto,
stored as PKCS#8 under AES-256-GCM with a random IV and the account id as additional data, and a
two-year certificate signed by the authority whose subject is the account's own name (CN, cut to
64 characters: a member's profile name, a participant's name as the participation carries it,
`last first` for an employee), never the name a slot prints, which goes only in the signature's
appearance and reason, and the account id (the `serialNumber` attribute), with key usage
`digitalSignature` and `nonRepudiation` and a random serial. `identityFor` reissues an identity
only when it has expired, expires within 30 days, or was made under an authority or a
key-encryption key since replaced; the store supersedes the old row and inserts the new one, so
the identities are a history and the certificate an old signature names stays. A signature keeps
its certificate's serial in its evidence. `signWithIdentity` signs the signer container's
`toSign` as raw r‖s, after `checkToSign` (`src/lib/signed-attributes.ts`) has read those bytes as
CMS signed attributes and found their `messageDigest` equal to the SHA-256 of the prepared PDF
outside its newest `/ByteRange` hole and their `signingCertificateV2` naming the identity's
certificate; anything else is refused with `503 signer_unavailable` and nothing is signed.
`src/lib/x509.ts` is the only importer of `@peculiar/x509`, whose dependency needs
`reflect-metadata` loaded first. `src/modules/signing/identities.ts` keeps the identities in
`signing_identities` with the secret key.

**The signer's refusals.** A 4xx of the signer container crosses the binding as
`signer_failed:<code>`; `createSigner` passes `already_signed`, `locked_field`, `unknown_fields`
and `cannot_certify` on as `409` with that reason, and any other code as `409 signer_refused`; a
signer that cannot be reached or fails is `503 signer_unavailable`.

**The signing code.** `src/modules/signing/signing-sessions.ts`: six digits, its SHA-256 salted
with the session id kept in `signing_sessions` and the code never, ten minutes, three attempts
counted with a compare-and-set, one code per account a minute decided by the database
(`create_signing_session`, which answers the seconds to wait), sent by `sendSigningCode` of the
mail or SMS Worker. A code that could not be sent removes its session and answers `503` with
`signing_code_not_sent`. A session records the `place` it was asked for in and, in the portal, the
participation; the code is typed in the same place for the same participation, else `404
signing_session_not_found`.

**The signing session.** `src/modules/signing/session-signing.ts`. `POST …/signing-sessions`
takes `{ requestIds, agreementEmployeeIds? }`, at least one item, at most 30 in all, each once.
Every request must be `pending` and addressed to the caller, in the portal under the
participation's client, in the app in the membership's organization and never a trainee's (which
is signed in the portal), read as the caller. In the portal, `agreementEmployeeIds` takes, per
agreement, the participant's own while it awaits the employee (as the employee, even for an
administrator who is that employee), and for a client administrator any of the client's that awaits
the employer; the member's route refuses any with `422 agreement_signed_in_portal`. Anything else
answers `404 signing_item_not_found` with the item in `issues`, before a code is sent. Each
agreement item keeps the digest of what the signer is shown: the employee's of the agreement's
template and merge data, the employer's of the stored file the employee signed. The code goes
where `signerContact` says, the email whenever there is one, else the phone (`409
signer_has_no_address` with neither), and the answer masks it in `addressHint` (`i***@example.ro`,
`+40 7** *** *12`). The items, the agreements first and then the requests in the order given, go
into `signing_session_items` with the secret key before the code leaves, so a code never goes out
for a session without them. `code_rate_limited` (`409`) and `signing_code_not_sent` (`503`) are
the code's, above; without the three signing secrets both routes answer `503
signing_unavailable` before a code is sent or spent.

`POST …/signing-sessions/{sessionId}/sign` with `{ code }` first checks that the authority, the
signer and the converter are there (`503` with `signing_unavailable`, `signer_unavailable` or
`pdf_unavailable`, the code not spent), then verifies the code (`404 signing_session_not_found`
for another account's session or one asked for elsewhere, `409` with the code's reasons), which
spends the session, then signs each item in turn with the secret key, none of it tied to the
request's abort signal, so that a signature the signer has made reaches its evidence; one that
fails is reported and the others go on. For a request: the request is read again and skipped as
`request_not_pending` unless it is still pending and the caller's, and as `client_archived` under
an archived client, before the sheet is touched; the signer's identity is `identityFor(account,
the account's own name)`; `placeRecord` gives the record its row, and `applySignature` signs the
slot on it under the name and function the slot prints, the moment taken inside the sheet's write
so that a write retried after losing a race signs at its own moment. `finalize_signature`
publishes the new PDF and inserts the `training_signatures` row in one transaction, with
the session's channel and address, the moment, both digests, the
certificate's serial, the request's client address (`CF-Connecting-IP`, dropped when it is not an
IP address) and user agent, and the database's checks on it make the request `signed` in the same
write or refuse it (`request_not_pending`, `signer_not_of_client` when the signer has lost their
standing). A test sheet's request goes the same way, in the same session as the records'
(`signTestSheetRequest`): the sheet is read with its employee, its result's examiner and its
client (`client_archived` before it is touched), `applyTestSheetSignature` signs the slot's field
under the name the sheet prints (the employee's `last first`, or the result's examiner), and the
`test_sheet_signatures` row goes in with the same evidence, which the database checks as a
record's. The answer is `{ signed: [{ requestId, agreementState }], failed: [{ requestId, reason
}], agreements: [{ employeeId, party, signed, reason, agreementState }] }`. `agreementState` is
the trainee's agreement after the session: a record is signed whatever it is (ADR 023), and the
screen keeps warning. The failure reasons are `request_not_pending`, `agreement_not_awaiting`,
`agreement_changed`, `missing_document_data`, `client_archived`, `signer_not_of_client`,
`sheet_busy`, `slot_not_on_sheet` (the fire-safety sheet's verifier and admitter),
`missing_sheet_data`, `row_locked`, the signer's `already_signed`, `locked_field`,
`unknown_fields`, `cannot_certify` and `signer_refused`, `signer_unavailable`, `pdf_unavailable`,
`template_missing`, and `signing_failed` for anything else, which is logged.
If the database rejects the evidence, the previous PDF stays current and the field stays
available. The session code remains spent. A new attempt requires a new code.

**Publishing a signature.** For a training sheet, test sheet or ITM report, the API uploads
the candidate under its own path. The service-only `finalize_signature` checks the request,
the live row for a training record, the previous version and digest, and the candidate path.
The API supplies the signed bytes’ length and SHA-256 from the same upload. A lost version race
returns `committed = false` and the writer retries once with the newer PDF. The file reference,
certification, any void notes, evidence, request settlement and, when enabled, the
[backup version](backup-inventory.md#signed-pdf-publication) commit together. A lost response
retries the same call once with the original digests and session, without signing again. The API removes
a candidate after a confirmed rejection. When the outcome is uncertain, it keeps the file
because the database may already reference it. This also applies to the evidence inserts
that publish signing agreements and accident statements.

**The signed sheet's rows.** A sheet is drawn up at the first signature of an employee in a
domain: the records from paper are printed as text in the first rows, as before, and every other
record of the domain then takes the next rows as filled fields, the hiring blocks going to the
newest training of each phase; a record nobody is asked to sign electronically prints _semnat pe
hârtie_ in its note, and a record from paper _transcris; semnat pe hârtie_ with the line on
transcribed rows under the title ([ADR 042](architecture/adr-042-paper-history-as-written.md)),
on a sheet of `form_version` 2. The form is the one the sheet was drawn from, read from the
registered template the draw used (`drawnSheetForm`), so a sheet drawn from a template registered
before keeps _semnat pe hârtie_ for both, for good. A record of an employee with a sheet takes its
row when a training is saved, or at its first signature. A row is filled again, when the values it was last filled with
(`filled_digest`) differ from the record's, only while no live electronic signature made since
the row was taken holds it; the signer refuses to fill a field a signature locks
(`locked_field`), which is taken as the row filled when another write filled it with these values
meanwhile, else refused as `row_locked`. A row is voided and the record takes a new one when all
its electronic signatures were voided (the database does this on a void; `placeRecord` heals a
row it finds so), or when the record's training changed domain or phase. A voided row's note gets
_anulat_ with the sheet's next write, whatever that write is.

**The signing agreement, signed.** The agreement's template has two signature cells, content
controls named `sig_employer` and `sig_employee` that LibreOffice exports as text fields named
by their tooltip, as on the sheets, and beside each a "Data:" field, `date_employer` and
`date_employee`, which `fillFields` writes the day of that party's signature into just before
it is given (a paper copy keeps them blank). The employee signs first: the agreement is drawn up
as on demand, its digest compared with the one the session item kept (`agreement_changed` when
it differs), converted with `convertForm`, the two fields made signature fields by
`prepareSheet`, and `sig_employee` signed with `certify: true` and nothing locked; the file is stored at
`{organizationId}/signing-agreements/{clientId}/{employeeId}/v1-{nonce}.pdf` in the documents bucket and the
`agreement_signatures` row written with it as `storage_path`, which moves the agreement on in the
database. The administrator then signs `sig_employer` on that file, whose digest must match the
employee's evidence and the session item, without certifying, into `v2-{nonce}.pdf`; the evidence
makes the agreement `signed_electronically`. Each party's appearance prints the participation's
name; the certificate names the account. The database's checks on the evidence settle two sessions
racing for one signature and a signer who is not the party: the loser removes its file and
reports `agreement_not_awaiting`. The agreement routes of members, the employee and the
administrator answer the stored file once it exists, else the on-demand render.
`GET …/employees/signing-agreements` lists for the administrator the agreements awaiting the
employer (`awaitingEmployer`) and then those signed electronically, by name, each with the
agreement state.

`pnpm --filter @ssm-usor/api signing:check:local`, with `GOTENBERG_URL` and `SIGNER_URL` set,
runs all of it on the local stack over HTTP: it starts `scripts/e2e-server.ts` on port 8797
with a throwaway authority, whose mailbox holds the codes, makes a member, an employee
participant and a client administrator, records a training with signers, signs it in the three
places with the agreement, validates the stored sheet and agreement with the signer against the
throwaway authority as the trust root, then voids the record, corrects the training and signs it
again on a new row beside the old one marked _anulat_, validates the sheet's six signatures,
prints the evidence and removes everything, the evidence included, as the local database's
superuser.

## What the documents print

The `document-data` module holds the facts a client's SSM documentation prints
([ADR 005](architecture/adr-005-document-generation.md)); the [data model](data-model.md)
describes the columns. Every field is optional while it is being filled in; generating a
document is what will require them.

The organization's `PUT /organization/company-details` replaces the whole set, so a field left
out or null is cleared: one owner's form writes it, and shows every field (ADR 004). A client's
`PATCH /clients/{clientId}/document-details` changes only the fields it is sent, so the legal
representative's card and the training schedule's card each send their own and neither takes
back what the other saved; a field left out stays as saved, null clears it, an empty body is
`400`, and the two days, and a category's interval with its not-applicable choice, are sent
together ([ADR 044](architecture/adr-044-partial-saves-of-client-details.md)). The organization's CUI accepts an
`RO` prefix and spacing and is stored as digits. The training days must be in order, and the
worker interval stops at six months, as the database checks too. Each interval is one of the
app's list for its category (`trainingIntervalChoices`, ADR 039): every month from one to six
for execution staff, and 1, 2, 3, 4, 6 or 12 for technical-administrative staff, whose column
takes any month up to twelve. A value outside the list is `400` with the issue on the field,
even the one already saved: a value saved before the list narrowed stays until the schedule's
card sends another.

Workplaces and responsible persons are created with `POST`, replaced with `PUT`, and archived
with `DELETE`; archived rows leave the lists. An archived client takes no new ones (`409`). A
second registered office is `409`. A responsible person carries a name, a job title, one or
more of `workplace_manager`, `first_aid`, `risk_evaluation_team`, `imminent_danger`,
`workers_representative`, `fire_safety_coordinator` and `fire_intervention_leader`, and
optionally an `employeeId`: an employee of another client is `400` with the issue on
`employeeId`, and an employee who already is a responsible person of the client is `409`. Its
optional `workplaceId` ties it to one workplace, and null means every workplace; anything but
an active workplace of the client is `400` with the issue on `workplaceId`, and so is a
registered office where no activity takes place (ADR 041), unless the person was tied to it
before: that tie is kept, and the fire-safety set reads it as a tie to every workplace. A workplace also
carries the fire-safety facts of [ADR 018](architecture/adr-018-fire-safety-means.md), all
optional: `activity`, `floorAreaM2`, `extinguisherNorm`, `assemblyPoint`,
`combustibleMaterials`, `ignitionSources`, `fireRiskEquipment` and `specificMeasures`; the
`PUT` clears those left out, as it does the address. Its `kind` is `fixed_space`, the default
when left out, or `mobile_site`, and `extinguisherNorm` may be `none` beside the five rows of
annex 6. A mobile site keeps an area and a norm it is sent, which the fire-safety set neither
asks for nor prints.
What the risk-factor sheets say about a workplace (ADR 048) is the exception on `PUT`:
`sanitaryFacilities`, `otherSanitaryFacilities`, `sufficientLighting`, `lightingKind`,
`roomSizeVaries`, `roomLengthM`, `roomWidthM` and `roomHeightM` stay as saved when left out, and
null clears them.
`officeHasActivity` (ADR 041), true when left out, says whether any activity takes place at a
registered office: false on any other workplace is `400` with the issue on `officeHasActivity`.
False is `409` with the reason `office_needs_workplace` while the client has no other active
workplace, and on a `PUT` `409` with `office_has_employees` while current employees are assigned
to the office, with their number in `employeeCount`; archiving the last point of work beside such
an office is `409` with `office_needs_workplace` too. The fire-safety facts it is sent are kept,
as a mobile site keeps an area; the fire-safety set neither asks for nor prints them, and the
fire-safety lists leave out what is stored on it.

The `fire-safety` module holds the rest of the fire-safety set's client data (ADR 018).
`GET …/fire-safety` answers with every field null, `wasteKinds` empty and `exists` false until
the first `PATCH` creates the row; the app then opens the form on its starting values (two hours,
three months for execution staff and six for technical-administrative staff, and the
occupational safety schedule's first month and days), which `fireSafetyStartingValues` names. The `PATCH` changes only the fields it is sent, like a client's document details above (the schedule's
card and the smoking and waste card each send their own; the first save leaves what it is not
sent empty), with OMAI 712/2005's bounds: two to eight hours, one to six months for each category, the days
in order, at most twelve distinct kinds of waste of up to 240 characters each, and
`wasteCollectors` up to 160 characters (ADR 018, amended); `hasThirdParties` is false until set
(ADR 019, amended). `smokingPlace` (up to 240 characters) is sent only with `smokingPolicy`
and kept only when that is `designated_places`; with the other policy or none the `PATCH` stores
it as null rather than refusing it, so a switch to `forbidden_everywhere` saves the card in one
request and clears the place (ADR 019). Equipment and installations are one row per
unit, each on a workplace in `workplaceId`, which must be an active workplace of the client and
not a registered office where no activity takes place (`400` with the issue on `workplaceId`);
`PUT` may move one to another. The lists leave out what such an office keeps. An extinguisher needs
`agent` and `capacity` and is the only kind that may be `wheeled`, and an installation of the
kind `other` needs a `description`, all `400` before the database is asked. `DELETE` removes the
row. The dangerous substances (ADR 018, amended 2026-10-11) belong to no workplace: a name,
required, a CLP classification and a quantity, which the set needs but an entry may wait for
(ADR 041: `null`, and a blank one is `400`), and eight optional texts copied from the safety data
sheet; a `PUT` clears whatever it leaves out. `GET …/fire-substances` answers `state` `undecided`
while the client has not said, or has no fire-safety row. `PUT …/fire-substances/state` saves it,
creating the row when there is none without counting as the card's first save; `none` while the
client has entries is `409` with the reason `substances_listed`, and a new entry under any state
but `listed` is `409` with `substances_not_listed`. Entries keep the order they were added in.
`POST …/fire-substances/read-safety-sheet` ([ADR 018, amendment of 2026-11-11](architecture/adr-018-fire-safety-means.md#amendment-2026-11-11-a-substance-read-from-its-safety-data-sheet))
takes the bytes of one PDF as the body, at most 10 MiB and 40 pages, the safety data sheet of
one product, under the same authorization as saving a substance (`404` for a client the caller
does not see, `409` with `client_archived` or `client_is_lead`). The extractor takes its text, one
structured request goes through the AI Gateway (`safetySheetModel`, two minutes an attempt), and
code turns the answer into `draft`: `name`, `classification`, `physicalChemicalProperties`,
`identificationCodes`, `healthEnvironmentRisks`, `protectionMeans`, `interventionMeasures`,
`extinguishingAgents` and `handling`, each `null` where the sheet does not say, never the
quantity or the storage place, each within its column's length. Every H or EUH statement, CAS, EC
and UN number the reading wrote that the file's text does not hold is left out, and
`droppedCodes` counts them. Nothing is written, the file is not stored, and no improvement copy is
kept. Refusals before the charge: `422` with `safety_sheet_too_large`, by `Content-Length` before
anything else and, without that header, once the body read passes the limit, which stops the
reading; `422` with `safety_sheet_not_pdf`. The reading is charged (Import credits, below), then
refused with `422` and its credits given back: `safety_sheet_too_many_pages`,
`safety_sheet_scanned` (more than half the pages are scans), `safety_sheet_unreadable` (damaged or
protected), `safety_sheet_not_a_sheet` (fewer than 12 of the sections 1 to 16 found, before the
model is asked, or the model says it is no sheet); `503` with `safety_sheet_failed` when the
extractor, the gateway or the model fails, also given back; `503` with
`safety_sheet_unavailable` where the gateway or the extractor is not configured. Every answer
after the charge carries `creditsRefunded`: `true` once the credits were given back, `false` when
giving them back failed; a refusal before the charge carries none. A UN number counts only where
the file writes UN or ONU before it, an H statement must match whole and with a capital H, and
dashes, line breaks inside a number and labels in the model's fields are normalized before the
comparison. Each request's
tokens and cost are logged as a `safety_sheet_reading` line, and the gateway metadata carries
`organizationId`, `clientId` and `reading: safety_sheet`.
The free rows of the maintenance and check schedules (`fire-maintenance-items`, ADR 018, amended
2026-10-11) sit on a workplace like the units, with the same `workplaceId` checks, and carry three
required texts: `subject` (2 to 160), `intervalLabel` (2 to 60, printed as typed) and `checkedBy`
(2 to 160). They are optional: no readiness code asks for them.
The building of a fixed-space workplace (`fire-buildings`, ADR 020) is keyed by the workplace in
the path: `PUT` replaces every fact, a fact left out or null is cleared, and creates the row the
first time; a workplace that is not an active one of the client is `404`, a mobile site or a
registered office with no activity `409` with no reason. Every fact is optional (`yearBuilt` 1800 to the current year, `builtAreaM2` above
0, `levels`, `classification` of `civil`, `production`, `storage`, `mixed`, `structure`,
`heatingFuel`, `gasUse`, `electricalMaintainer`, `electricalLastCheckOn`, `waterReserveM3` 0 or
more, `notes`), and no readiness code asks for any. The list leaves out a building kept from
when its workplace was a fixed space.
Under an archived client or a lead, every write is `409` with the reason `client_archived`
or `client_is_lead`.

`PATCH /me/profile` also takes `professionalTitle`: left out it stays, `null` clears it.
`GET /organization/members` returns it for each member.

## Generated documents

The `documents` module generates a client's documentation from the built-in Word templates
([ADR 005](architecture/adr-005-document-generation.md), [the document engine](document-engine.md)).

A client has two documentation sets ([ADR 016](architecture/adr-016-fire-safety-documents.md)):
the occupational safety set and the fire-safety set. Readiness, the list and generation take
`set=occupational_safety|fire_safety` in the query, the occupational safety one when left out,
and answer for that set alone: one set's missing data never blocks the other, and generating
one never creates documents of the other. A document says its set by its `document_group`
(`documentation_set` or `fire_safety_set`), and a generation records the set it ran for, so
`lastGeneration` is the set's own. The routes of one document (regenerate, issue, draft,
file, print, download, signed copy, upload) work the same in both sets. What follows describes
the occupational safety set unless it says otherwise.

`GET …/documents/readiness` lists what is missing as codes grouped by where it is filled in:
`provider.*`, `specialist.*` (the caller's own profile), `client.representativeName`,
`client.representativeRole`, `client.trainingSchedule`, `responsible.<role>` for every
role nobody holds, `positions.any` for a client without a current position,
`positions.equipment` while a position is undecided about its protective equipment
([ADR 011](architecture/adr-011-protective-equipment.md)), and `positions.instructions` while
one is undecided about the instruction modules it applies
([ADR 012](architecture/adr-012-own-instructions.md)); `undecidedJobPositions` names those,
so the form can send someone to each. The risk evaluations
([ADR 015](architecture/adr-015-risk-assessment.md)) add four: `positions.risk_evaluation`
while a current position has no evaluation or one without a factor,
`risk_evaluations.sensitive_groups` while the client has neither evaluated the sensitive groups
with a factor nor declared that it has no workers from them (`sensitiveGroupsState` `none`),
`risk_evaluations.measures` while an unacceptable factor (level above 3) has no prevention
measure, and `risk_evaluations.plan` while a factor with measures lacks its deadline or its
person responsible. `incompleteRiskEvaluations` names the evaluations behind them, each with
`evaluationId` (null for one not started), `kind`, `jobPositionId`, `name` and `missing`, a
list of `factors`, `measures` and `plan`. Generating the training themes again also needs an own
instructions revision to cite, `documents.own_instructions`
([ADR 014](architecture/adr-014-training-themes.md)); readiness never lists it, as generating
the set makes the own instructions first. Document 9.2, the record of risk zones
([ADR 045](architecture/adr-045-risk-zones-record.md)), waits for gaps of its own that block
nothing else: `risk_zones.decided` while the client's `riskZonesState` is `undecided`, and
`risk_zones.measures` while a zone has neither a current linked factor nor measures of its own.
Document 14, the risk-factor sheets ([ADR 048](architecture/adr-048-risk-factor-sheets.md)), waits
the same way: `risk_factor_sheets.positions` while a current post has an unanswered question, and
`risk_factor_sheets.workplaces` while a workplace its sheets describe has one, or the client has
no workplace. `unansweredRiskSheets` names both, as `positions` and `workplaces` of `id` and
`name`. Readiness lists these gaps not in `missing` but in `waitingDocuments`, each
`{ typeKey, missing }`; generating the set leaves the document out while they stand, and
generating it again is refused with them. The fire-safety set's `waitingDocuments` is
empty. `POST …/documents/generate` takes `issueDate` and `firstDecisionNumber`
(1 when left out, and ignored once the client has a decision of the set, whose numbering a later
decision follows; a document left without a revision is absent from the list and is generated as
if new, a decision with the number asked then; the document list answers that first number as
`firstDecisionNumber`, null without any decision) and is `409` with the reason `missing_document_data` until that list is empty,
`409` for an archived client, and `503` while no template of the set is registered
(`pnpm templates:register`). Readiness also returns `hints`, what generating would do better
with but does not wait for: `provider.riskEvaluator` while the organization has named no risk
evaluator, in which case decision 1.2 and the risk assessment name the caller as the
coordinator of the evaluation (ADR 015, amendment of 2026-10-22), and
`risk_factor_sheets.ionizing_radiation` while a current post's risk-factor sheet answers yes to
ionizing radiation, whose special part document 14 prints blank, to be filled in by hand from the
worker's dosimetry record before signing (ADR 048); the fire-safety set's hints are empty.

The fire-safety set asks only what its documents print: `provider.legalName`,
`provider.fireSafetyTechnician` (the organization's fire-safety technician, by name, the same
code the service contract uses), `provider.fireSafetyTechnicianCertificate`
(the technician's certificate, which decision 5 prints; ADR 019), `client.representativeName`,
`client.representativeRole`, and the client data of its second and third stages (ADR 018,
ADR 019): `fire.trainingSchedule` (the duration, both intervals, the first month and both days
of the "Instruire PSI" card), `fire.smokingPolicy` (a smoking rule chosen; the place never),
`fire.waste` (at least one kind), `responsible.workplace_manager`,
`responsible.fire_safety_coordinator`, `responsible.fire_intervention_leader`,
`positions.any`, `fire.instructions` (a current position undecided about the fire-safety
instruction modules, ADR 012's amendment of 2026-10-11; the occupational safety set's
`positions.instructions` is about the other domain and never blocks this set),
`fire.workplaces` (an active workplace at least, each with its activity,
assembly point and the three texts of the posted sheet, and a fixed space with its area and
its norm, which may be `none`), `fire.equipment` (an
extinguisher in every active workplace), neither of them asking anything of a registered office
where no activity takes place (ADR 041), and `fire.substances` (the substances state `none`, or
`listed` with an entry and none without its classification or quantity; ADR 018, amended, and
ADR 041). Any of them refuses the whole set. Its readiness lists nothing else; its
`undecidedJobPositions` names the positions behind `fire.instructions`, each with
`undecided: ['fire_instructions']`, its `incompleteFireSubstances` the listed substances behind
`fire.substances`, each `{ id, name, missing }` with `classification`, `quantity` or both, its
`workplacesWithoutExtinguisher` the listed workplaces behind `fire.equipment`, each `{ id, name }`,
and its `incompleteRiskEvaluations` and `workersRepresentativeClash` are empty; the occupational
safety set's `incompleteFireSubstances` and `workplacesWithoutExtinguisher` are empty. Generating the fire-safety themes 3.1 again also needs
an IPSU revision whose annexes they cite, `documents.fire_own_instructions`, which readiness
never lists, as generating the set makes the IPSU before the themes (ADR 012, amendment of
2026-10-11). Its first generation requires `firstDecisionNumber`, at most
9991 so that the binder's ninth decision still fits in four digits, and is `400`
(`validation_error`, the issue on `firstDecisionNumber`) without it. Each fire-safety decision
keeps its place in the binder (`fireDecisionOrdinals`, 1 to 9) and is numbered the first number plus that
ordinal minus one; its `decisionNumber` says so, the other
documents cite it by its title, except the annual report, which lists the decisions with their numbers, and a decision generated again
keeps it. The two decisions required only from ten employees come last
(ADR 020): 1 organization, 2 training, 3 open fire, 4 smoking, 5 technician, 6 instructions, 7
waste, 8 seasons, 9 control. Under 10 current employees (`currentEmployeeCount`, the same count
as decision 1.5's) `fire_decision_seasons`, `fire_decision_control`,
`fire_installation_register`, `fire_site_sheet` and `fire_annual_report`
(`fireSafetyTypeKeysFromTenEmployees`) are not generated and the list names them under
`notApplicable`, save the installation register while the client has, on a workplace the set
lists, an installation of `fireInstallationKindsWithRegister` (OMAI 163/2007 art. 142, ADR 020
note of 2026-12-03); `fire_maintenance_schedules` is for every client, as are the training
chart `fire_training_schedule` and the forms `fire_drills`, `fire_control_report` and
`fire_outside_staff_training` (ADR 020 note of 2026-12-06), which add no readiness code. One that exists stays in the list and in the set, and
generating it again works as for any document. No readiness code belongs to them alone, so the
readiness is the same either side of ten. Its templates are merged with a context of their own,
`client`, `provider`, `fireSafetyTechnician` (`name`, `certificate`, `authorization`),
`issueDate`, `branding`, `fire`, and `seasonsDecision`, `controlDecision` and
`installationRegister`, whether the set holds each of those three (from ten employees, or once
it exists): covers 1.0 and 6.0 list only what the set holds, and decision 6 cites decision 9
only then. `annexes` and `noAnnexes` are what the own instructions 2.1 annex: the `su` modules
the current positions apply, each once, by group, title and id, numbered from 1, as the other
set's `annexes` holds its `ssm` ones; only 2.1 prints them, so an edit in the library marks
only its draft. Issuing 2.1 renders, like the occupational safety set's 3.1, each annexed module version as an annex of its
own and merges them into one PDF, the fire-safety annex naming the technician in its box. It is
never merged with the occupational safety set's names, so an edit to positions or equipment never
marks a fire-safety draft; renaming a post, which decision 2 prints in `fire.staff`, does.
The context also holds `fromTenEmployees`, 10 current employees or more by the count alone:
decisions 1 to 6 and the note of 2.1 cite OMAI 163/2007 art. 17 then and art. 20 alin. (2)
below ten, and the schedules 5.4 art. 18 lit. q) then and Legea 307/2006 art. 27 alin. (1)
lit. e) below ten. It also holds `hasDetectionOrSprinklers`, for decision 1 to assign the
report of a failed detection or sprinkler installation to the inspectorate within 24 hours;
`hasFireSafetyInstallations`, for it to assign the analysis of an installation's interruption;
`siteSheetInSet`, for decision 6 to have the site sheet presented only while the set holds it;
`hasWaterReserve`, for decision 8 to have a water reserve of its own checked daily; and
`representativeIsCoordinator`, for decision 9 to name the representative once when they are also
the coordinator.
The training chart 3.2, the drills 6.5 and the own control report 6.6 print
`fireTrainingSchedule`, `fireDrills` and `fireControlReport`, never `fire`, so they wait only for the facts they print and an edit to
the rest of the fire-safety data does not mark their drafts.

**Dated types** ([ADR 020](architecture/adr-020-fire-safety-from-ten-employees.md)). A type in
`datedDocumentTypeKeys`, today only `fire_annual_report`, is held once per client and
**period**, a half-year, instead of once per client; every document carries `period`, the
year times ten plus the half for a dated one (20261 January to June 2026, 20262 July to
December) and null for the rest. The generation's optional `period` (20001 to 21002, last
digit 1 or 2) is the half-year its dated types are made for, the current half in Romania when
left out: a dated type with no document of that half gets one, beside the documents of other
halves, and one of that half is left alone and listed under `skipped`, like any document that exists. The other types
ignore it. A dated document is merged after the rest of the run, from the facts read again,
because it reports on the set: the evaluation report states every document of the set with
its revisions, the decisions issued in the time it covers, and the fire-safety trainings and
test passes recorded in it. It covers its half, except the second half's report from ten
employees, which serves as the annual report and covers the year (ADR 020, amendment of
2026-12-06), so the records of a second half are read from 1 January. Those are read, every
row, only for the period of a dated document generated or compared, never for another
document. Its data is the set's context with `fire.annualReport` for its period; every other
document's `fire` has no `annualReport`, so issuing a document or recording a training marks
only the report's draft as changed, not the whole set's. Generating a dated document again keeps its period. The list
returns a dated type once per period, the newest first; the upload takes `?period=` to name
the half's document, the newest when left out; a download's file name carries the half,
"semestrul II 2026".

Generating creates every document type the client does not have yet as revision 1, in draft:
the row first, then the file at `<organization>/<client>/<document>/1.docx` in the private
`documents` bucket, because the storage policies only accept the file of a draft revision. If
the file cannot be stored the revision is taken back, so a second call finishes the job.
Documents that exist are left alone and returned under `skipped`; generating one document
again is its own action, since it discards what was edited by hand. Decisions are numbered
from the first number in the order training, evaluation team, first aid, imminent danger.
The training themes are made last, after every other document of the run, and cite the own
instructions revision the run just made; when the client's own instructions are an uploaded
file there is nothing to cite, and the themes are left out until the own instructions are
generated.

A revision names the template version it was generated from in `templateVersion`, with its
`version`, `kind` and `note` (ADR 017), or null for an uploaded file; a draft started from an
issued revision keeps that revision's.

Each revision keeps the part of the data its template printed. The list compares it with the
stored facts and sets `dataChanged` on a draft that would now print differently: a new
first-aider marks the first aid decision, not the whole set. While data is missing there is
nothing to compare with: a draft is marked when the gap is in what it prints (a position
without an evaluation marks the risk assessment, the prevention plan and the training
material; a gap in the provider's or the client's details marks every draft), and otherwise
waits until the data is complete. All files go through
`src/lib/files.ts`, as the verified user; downloads are signed links that carry the
document's binder number and title as the file name, "3.1 Instrucțiuni proprii … - rev. 2.docx"
(`documentFileName`; a type outside the binder has its title alone). The draft the editor opens is the common part alone, so
for either set's own instructions `GET …/word` reads the revision's file and appends, with the
engine's `appendAnnexes`, each version its snapshot annexes, rendered as at issuing, as a
section whose pages number from 1 (ADR 034); `GET …/annexes/{number}` gives one of them alone.
An annexed version that no longer exists (the test modules deleted with ADR 034) answers `409`
with the reason `annex_not_in_library` there, at issuing and in the zip: the draft is generated
again.

`POST /documents/{documentId}/regenerate` merges one document again from the stored facts. A
draft is overwritten in place, hand edits included; an issued document gets the next revision
as a draft and stays in force until that one is issued. The date is the one the document
carries unless `issueDate` is given, and a decision keeps its number. `POST …/issue` reads the
draft's file, and the database locks the revision with its SHA-256 and supersedes the one
issued before, which stays downloadable. From then on no policy lets anyone write that file
or change that row; a correction is a new draft. Where a converter is configured ([PDF Worker](pdf.md)), issuing first makes the PDF of those
bytes and stores it beside the Word file, and the database records both hashes; when the PDF
cannot be made nothing is issued, `503` with the reason `pdf_unavailable`. Revisions carry
`hasPdf`, and `GET …/download?format=pdf` links to it (`404` when there is none: a draft, or
a revision issued without a converter). A file that still reads "DE COMPLETAT"
(the contracts' `unfilledMark`, which generation prints where the app has nothing to say yet)
is refused with `409` and the reason `unfilled_text`, until the optional body carries
`acceptUnfilled: true`. The file itself is searched, across the runs Word splits a phrase
into, so a draft corrected in the editor or elsewhere is judged as it stands. `DELETE …/draft` removes the file, then the
row, and is `409` when there is no draft, so an issued revision is never touched. Both roles
can do all three, as the ADR decided.

`GET /clients/{clientId}/documents/archive?set=&format=docx|pdf` answers one set as a zip,
built in the Worker from Storage with `fflate` (stored, not deflated: Word files and PDFs are
compressed already; names carry the UTF-8 flag, so diacritics survive Windows and macOS). Each
document is a file named by its binder number, in the set's order, as a single download is. `docx` takes the issued revision, or the draft
while nothing is issued (named "ciornă"), plus the own instructions with their annexed module versions
appended as sections of their own; `pdf` takes only the PDFs made at issuing, which already
hold the annexes.
`409` with the reason `nothing_to_archive` when no document qualifies. The archive's name is in
`Content-Disposition`, which CORS exposes so the SPA can save it under that name.

`POST /documents/{documentId}/draft` is the correction that keeps what was written by hand:
the next revision starts as a draft whose file is a copy of the issued one, with the same
template version, generation, data snapshot and `edited_at`, so the draft says about itself
what the issued revision did, "Date modificate" included. Regenerating is the other way to a
new draft, from the template and the facts of today. `409` with the reason `draft_exists`
when the document has a draft, and `409` when nothing was issued or the client is archived.

`PUT /documents/{documentId}/draft/file` takes the bytes of a `.docx` as the request body, as
the in-app editor saves them, up to 15 MB. It checks that the bytes
are a zip naming `word/document.xml`, writes them over the draft's file, and sets `edited_at`
and `edited_by`, which the list shows and "Generează din nou" warns about. `409` when the
document has no draft; an issued file cannot be written by anyone.

The whole set, 18 documents, merges and uploads in under a second against the local stack,
inside `workerd` as well as in Node.

### Documents behind, and regenerating them for every client

A document is **behind** when its newest revision was generated from a template version older
than a `legal` or `correction` version of the same template
([ADR 017](architecture/adr-017-legislation-monitoring.md)). A `layout` version alone prompts
nothing, an uploaded file is never behind, and a hand edit changes nothing about it. The own
instructions and the training themes of either set are also behind when the library holds a
newer version of an instruction module their newest revision was built from, when a current
position of the client applies a module it does not cite, or when no current position applies
a module it cites ([ADR 014](architecture/adr-014-training-themes.md), amendment of
2026-10-22): an issued revision is frozen and never "Date modificate", so this is what tells
someone the themes went stale after issuing. Only active clients count (not archived, not
leads), and the service contract never does: its data comes from its own page. Of a dated type
only the client's newest period counts (ADR 020): an earlier half's report is what was written
for that half. The database view `documents_behind` decides it, under the caller's policies.

`GET /documents/behind` lists the organization's documents behind by type, in the pack's
order: the template's `title`, its `set`, its `newestVersion` (`version`, `kind`, `note`),
`pendingVersions`, every version newer than the oldest `version` among its clients, newest
first, each with the same three fields and `legalChanges`, the legal changes it answers (`id`,
`actName`, from `template_version_legal_changes`), the `runningJobId` of a regeneration of that type still under
way, or null, and the `clients` behind, by name, each with its `documentId`, the `version` its
newest revision came from, that revision's `status` (`draft` or `issued`) and `issueDate`, the
date it carries, `editedDraft` when it is a draft edited by hand, `behindTemplate`, and
`instructionChanges`: per module, `module_version` with `newestVersionAt`, the date of the
library's newest version, `module_added` or `module_removed`, with the module's `title`; empty
for a document behind its template alone. A type nobody is behind on is left out. The newest
version can be a `layout` one while an older pending one is `legal` or `correction`, so the app
names a client's reason from the versions newer than its own: the newest `legal`, else the
newest `correction`. The view is read a page at a time, as the regenerations read it too, so the list, the jobs and the counts agree however many documents are behind. The themes
cite the newest own instructions revision, so regenerating 4.1 while 3.1 is itself behind
leaves 4.1 behind: the app says to regenerate the own instructions first.

`POST /documents/behind/regenerate` takes `{ typeKey }`, a built-in type of either set, and
starts a **regeneration job**: one item per client behind, read with the caller's token, and
one message per client on the Cloudflare Queue `ssm-usor-regeneration`, which the API Worker
also consumes. A draft edited by hand is left out of the job, so its counts are what will be
regenerated. It answers `201` with the job, every client `queued`; `409` with the reason
`nothing_behind` when no client is behind or each one behind is a draft edited by hand, and with `regeneration_running` while a job of the
same type is under way (a job unfinished after an hour no longer counts: the next one closes it
and fails the clients it left queued); `503` where no queue is bound or the messages could not
be sent, in which case the job is taken back. `GET /documents/regeneration-jobs/{jobId}`
returns the job with `total`, `done`, `skipped` and `failed`, `finishedAt` once no client is
queued, and the `items`, by client name, each with its `status` and, when skipped or failed, a
`detail` in Romanian.

`POST /documents/behind/regenerate-all` takes `{ set }` and starts one such job per document
type of the set with a client to regenerate, in the pack's order; a type already regenerating
keeps its job, unless that job is over an hour old, which starting closes as above. It answers
`201` with `jobs`, every job of the set under way afterwards (`id`, `typeKey`, `set`,
`requestedBy` and the counts), and `notStarted`, the types that did not start because the
queue failed after some jobs had; those stay behind, to be started again. `503` when no job
could be queued. `409` with `nothing_behind` when only drafts edited by hand are behind in the
set, and with `regeneration_running` when every type that could start already runs.

`GET /documents/behind/summary` is what the navigation, the dashboard and the regeneration
watcher read on every page: `counts` per set of the rows the list holds (one per client and
document type, drafts edited by hand included), counted in the database as the dashboard counts them, and
`running`, the organization's unfinished jobs of the last hour, each with the member who
started it and its counts, so a page follows every job with this one request and reads a job
whole only once it leaves the list.

The consumer (`queue` in `src/index.ts`, `modules/documents/regeneration-queue.ts`) handles one
client per message, with the secret key, since nobody is signed in. It asks again whether the
document is behind: one regenerated since is `skipped` as no longer behind, which also covers a
message delivered twice, and an item that is no longer `queued` is not touched again. A draft
edited by hand before its turn is `skipped`, because regenerating would discard the edits; the
specialist does those one at a time. Everything else goes through the same `regenerateDocument` as
`POST /documents/{documentId}/regenerate`, as the member who started the job: a draft is
overwritten, and an issued document gets a new draft and stays in force until someone issues
it, client by client. Missing data or a refused document fails the item at once; an unreachable
database or Storage is retried, 30 seconds apart, and fails the item on the last delivery.
Without the secret key there is nothing to read with, and the queue retries.

### Per-client bulk update and issue

`POST /clients/{clientId}/documents/jobs` takes `{ set, action, documentIds?, sectionId? }`
(`action` is `update` or `issue`) and starts a background job on `ssm-usor-regeneration` for one
client's documentation set. It selects eligible documents in pack order: `update` skips drafts
edited by hand and pulls an unedited `training_themes` / `fire_training_themes` draft in behind
an updated `own_instructions` / `fire_own_instructions`; `issue` selects clean drafts (not
outdated and not behind) and defers SU `7.2` (`fire_annual_report`) while other SU drafts are in
the same run, since `7.2` prints their status. It answers `201` with the job, `409` with
`nothing_to_update`, `nothing_to_issue`, `document_job_running` or `client_archived`, and `503`
if no queue is bound or enqueueing fails (deleting the job row on send failure).

`GET /clients/{clientId}/documents/jobs/current?set=…` returns `{ job }` with the active job for
that client and set, or the newest finished job from the last 24 hours (so a returning tab,
device or colleague still sees skipped documents and links), or `{ job: null }`.
`GET /clients/{clientId}/documents/jobs/{jobId}` reads one job by id (`404` when absent). Both
read routes synthesize expiry for an unfinished job older than one hour so clients are never
locked behind a stalled run for more than an hour.

The queue consumer handles `{ kind: 'client_bulk', jobId }` under a short lease
(`claim_client_document_job`), processing multiple queued items per invocation within a 20-second
budget and re-enqueueing the job id when more remain. Updates write to a fresh Storage path and
atomically flip `docx_path` only while `edited_at` is null so a draft edited concurrently is
skipped rather than overwritten and a failed upload leaves the previous draft intact. Issues
re-verify the draft is still clean, refuse `DE COMPLETAT`, write any converted PDF to a unique
path, and call `issue_client_document_revision` with the pinned
`(expected_revision_id, expected_edited_at, expected_generation_id)` plus audit attribution for
impersonated sessions. The hourly cron (`scheduledClientDocumentJobWatchdog`) expires jobs older
than an hour and re-enqueues any unfinished job whose lease lapsed.

## Imports from documents

An **import** ([ADR 030](architecture/adr-030-import-from-documents.md)) turns a client's files
into a **proposal** a member reviews and confirms; nothing under a client is written before.
There are two kinds: the client import, from a documentation pack, and the employee import
([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)), from the
photographs of a client's individual training sheets. The module is `modules/imports`: the
routes, `payload.ts` (a client import's proposal and changes as `apply_client_import` takes
them), `employees.ts` (what an employee import reads of the client: its posts, workplaces,
employees with their trainings and passes; never the training themes, since a row keeps empty
what its page does not write, ADR 042), `pipeline.ts` (the queue's
steps), `queue.ts` (the consumer) and `cleanup.ts` (the cron). The tables, the bucket and the
functions are in the [data model](data-model.md#imports-from-documents); the proposals' schemas,
the prompts, the sorting, the checks and the gateway client are `packages/import`: for the
employee import, the sheet page's schema and prompt (`sheetPageAnswer`, `sheetPageMessages`),
the grouping of pages into people and the proposal built from them (`toEmployeeProposal`, whose
pages carry `handovers`, `[{ date, text }]`, the lines by which a new prevention service wrote
where it took the client over, `date` a past day or null; a proposal stored before them reads
them as empty; the review shows a person's handovers from the pages they hold, a dated one by
its day and one without a past day by its text), and
the proposal with the member's changes (`EmployeeImportChanges` in `packages/contracts`) as
`apply_employee_import` takes it (`toEmployeePayload`, whose `sheetFilesOf` decides which import
files become each person's files: a PDF holding several people's pages is a file of each).

Members read imports through their own policies. The API writes the rows with the secret key,
after finding the import under the caller's token; saving, abandoning, splitting and
confirming go through the database's own functions as the caller. Creating, starting and splitting an import
answer `503` with the reason `import_unavailable` unless `AI_GATEWAY_URL`, `AI_GATEWAY_TOKEN`,
the extractor (`EXTRACTOR` with `PDF_CONVERSION=service`, or `EXTRACTOR_URL`) and the
`IMPORT_QUEUE` binding are all there ([deployment](deployment.md#imports-from-documents)).

### Uploading and starting

`POST /imports` creates the import, for a new client or for `clientId`, an active client that is
not a lead (`409` with `client_archived` or `client_is_lead`). With `kind: "employees"` it is an
employee import, which needs `clientId` (`400` otherwise); `addFoundSheets: true` starts it with
the client's found sheet photographs (below), `422` with `import_no_found_sheets` when there are
none, creating nothing. An employee import takes only photographs and PDFs: registering another
type is `400` with `import_photos_only`. `POST /imports/{importId}/files`
registers `{ files: [{ uploadPath, mimeType, sizeBytes, sha256 }] }`: the path inside the upload
with its folders, whose last part is the name. A path climbing out (`..`), with an empty folder or
with a name over 255 characters is a plain `400` `validation_error` whose issue names its
`uploadPath`, an extension that is not the type's `400` (`import_type_mismatch`), a file the system
or Word leaves beside the documents (a Word lock file `~$…`, a `._…` or `.DS_Store`, anything under
`__MACOSX`) `400` (`import_system_file`), a path twice `409` (`import_duplicate_path`),
past the caps of the import's kind `422` (`import_too_large`): a client import holds 150 files
and 100 MiB, each at most 20 MiB, an employee import 500 files and 1 GiB, each at most 25 MiB
(`importLimits`). The answer gives each file's `id`, the
bucket `imports` and the `storagePath`: the browser uploads the bytes there itself, with its own
Supabase session, which the bucket's policy accepts for that path while the file and the import
are `uploading`. The bytes never pass through the Worker. Registering can be repeated in
batches.

`POST /imports/{importId}/start` lists the import's folder in Storage, drops the rows whose
object never arrived or is not the size the browser declared (removing that object, since the
caps counted the declared sizes), charges the import's known part in credits, marks the others `uploaded`, moves the import to `preparing` and sends one
`prepare` message per file. Nothing arrived is `422` (`import_empty`); a started import `409`
(`import_not_uploading`); credits that do not cover the known part `409`
(`credits_insufficient`, see Import credits). When the messages cannot be sent the import goes back to `uploading`,
the charge is taken back, and the answer is `503`.

### Sheet photographs a client import found

A client import sorts training sheets as `for_employees` and its confirmation copies them into
the client's import folder as plain files. `GET /clients/{clientId}/found-sheets` lists those of
the client's confirmed client imports whose folder is copied, PDF, JPEG or PNG (a HEIC is its
JPEG there), that no employee import not abandoned or failed holds a copy of, under the member's
own policies, and never a file for owners only, whose copy every member would read. A photograph
two client imports found, by its SHA-256, is listed once, and not at all while an import holds a
copy of it: `{ items: [{ importId, confirmedAt, sheets: [{ id, clientFileId, uploadPath,
fileName, mimeType, sizeBytes }] }], total }`, newest import first. One an abandoned or failed
import took is offered again. `POST /imports/{importId}/found-sheets` with `{ fileIds }`, or
`{}` for all, adds them to an employee import still `uploading` (`409` with
`import_not_uploading`, or `import_wrong_kind` for a client import; `422` with
`import_no_found_sheets` for one not offered, `import_too_large` past the caps). Either way the
API inserts a row per sheet with the secret key, as an uploaded file's with `source_file_id`,
under the folder `Din documentația importată pe <dd.mm.yyyy>/` followed by the sheet's path in
the documentation, so a person's pages keep their order, with ` (2)`, ` (3)` before the
extension when two copies would land on one path; copies each object from `client-files` into
the import's `storage_path`; and marks the rows `uploaded` with
`mark_found_sheets_uploaded(import, files)`, which holds the import's row and refuses (`IMP01`)
once its reading started. A failed copy removes the objects copied and the rows (and the import
it was creating) and answers `503`; a reading started meanwhile removes them too and answers
`409` with `import_not_uploading`. A copy rather
than a reference keeps the bucket's policies, the caps and the clean-up those of an upload.

### The queue

`ssm-usor-import` (`-non-prod` in non-prod) is sent to and consumed by the API Worker, which
tells it from the regeneration queue by its name. The consumer takes one message per invocation,
at most ten at once. Every step reads the import first and does nothing unless the import is at
that step and the file is in the state the step expects, so a message delivered twice does no
harm. A step that moves the import on and sends the next message takes the move back when the
send fails, so the retried delivery moves on again.

| Message                    | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepare` (file)           | Reads the original; one whose size is not the declared one fails, its real size recorded, and a real size past the caps (`IMP05`) fails the import. A `.docx` is rendered to text (`docxToText`); a `.doc` is converted by the extractor and its `.docx` kept as the derived file; a PDF's pages are taken with `pdfText`, scans marked; a photograph (HEIC, JPEG or PNG) is converted by the extractor to an upright JPEG, at most 2,000 pixels a side, kept as the derived file (`<id>.jpg`, or `<id>.jpeg` for a JPEG, whose own object is `<id>.jpg`); the sorting and reading steps send the model that JPEG, and the original stays as uploaded. The text goes to `<id>.txt`, the pages to `<id>.json` (a photograph is one scanned page). The stored bytes' hash replaces what the browser declared. When no file is left `uploaded`, the import moves to `sorting`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `sort` (import)            | GPT-6 Luna examines text passages in batches. Each passage has an ID, an employer and independent uses. Missing or duplicate IDs get one retry within the 24-request limit. `evidence.json` holds selected client ranges, exclusions, library uses and coverage. The import records the selected character count. It checks the overall 2,880,000-character budget and the 150-page client scan limit, then sends one `scan` per file with scanned pages and one `read`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `scan` (file)              | Each batch of up to five scanned pages uses one GPT-6.1 Terra request per page or photo, saved as `<id>.page-<n>.json`. A cover cannot exclude the pages behind it. The batch that finds every page read gathers the readings in the file's JSON and marks it read. Each step and batch first claims, by creating the object only if absent, `<id>.scan.json` or `<id>.scan-<first page>.json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `read` (import)            | Comes back every 10 seconds while scans are unfinished, giving up after half an hour without progress. Client text is grouped into requests of at most 600,000 characters. For a multi-request reading the worker saves each answer in `client-<hash>.json` and sends another `read` when needed. It resolves citation IDs to original paths per batch. `toProposal` joins the text and scan readings before moving to `checking`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `check` (import)           | `withChecks` validates against the source documents and checks CUIs with ANAF. It saves the registry result as `registeredCompany`, opens library parts according to the evidence inventory, and moves to `ready` while sending the applicable `read-instructions` and `read-risks` messages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| employee import            | No sorting request: `sort` sets aside what is not a photograph or a PDF (with a reason), marks the rest scans, fails the import past 500 pages (`import_too_many_scans` reason) or with none, and sends one `scan` per file and one `read`. Every page of a PDF is read as an image, text or not. Each page is one GPT-6.1 Terra request with medium reasoning, the sheet prompt and `sheetPageAnswer`, at most 16,000 output tokens, recorded as `scanning` on its file; a page the model refuses or answers outside the schema twice, or the gateway turns down for good (a `4xx` other than `429`), is kept as unread rather than failing its file, while a busy gateway is retried. A PDF's page image is kept before the page is read, at `<id>.page-<n>.jpg` with its size and hash in `import_page_images`, as the file the page's employee gets. The gathered readings sit in the file's `.json` as `sheets`, by page number. `read` waits for the scans, then moves to `checking`, failing the import when no file was read. `check` builds the proposal with `toEmployeeProposal` from the pages in the order of their paths with numbers compared as numbers, `Scan 2` before `Scan 10`, since the rows keep no upload position (`page-<n>`, labelled as a source's `file`), the client's posts, workplaces and current employees with their trainings and passes, and today in Romania, and moves to `ready`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `read-instructions` (part) | `{ importId, part, attempt, owner? }`, for an import `ready` or `confirmed` whose part still reads that attempt. It claims `<part>.<attempt>.claim.json` and passes the owner to continuations. Word files keep their printed numbering. Group whole files into requests of at most 800,000 characters, 16,000 output tokens each. A single oversized file fails before charging. The first request charges the part. Keep each answer under the attempt, resolve its source IDs and combine answers before cutting text and resolving citations. Compare against active library modules once and propose the result for review. Unread instructions and possible continuations need review even without new modules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `read-risks` (part)        | `{ importId, attempt }`, for an import `ready` or `confirmed` whose `risk_evaluations` part still reads that attempt, after the claim `risk_evaluations.<attempt>.claim.json`. The `risk_assessment` files the client reading read are read again as it prepared them: a Word file's text with its table rows, a PDF's text pages, and its scanned pages, or a photograph, as images. One GPT-6.1 Terra request (`risksRequest`: the rows numbered, the client proposal's posts by name; at most 800,000 characters, else the part fails before anything is charged; 32,000 output tokens), charged as it is sent and kept at `risk_evaluations.<attempt>.answer.json`; the sheets with no rows (a PDF's) are then written out by further requests (`retypeSheets`), each factor with its measures by kind and its plan fields, from the plan's row for it or else the measures sheet: the first request alone, as the first answer's cache does not serve them, then the others four at a time, each with as many sheets as fit about 35 factors by the counts of the first answer; an answer cut at its limit or outside the schema is asked again in halves, and a sheet an answer left out is asked again alone. Each is kept at `risk_evaluations.<attempt>.retyped-<sheets>.json`, named by the sheets it asks for (`retyped-3-4`). `readRisksAnswer` copies the factors, measures, plan fields and texts, the client's and the organization's people marking a plan field that names a person; `proposeRisks` names a post's new entry by the model's name for its work (`workName`), else the workplace its heading names, else its post, passing over one that holds the client's name or one of its people's, and gives the sheet `workName` and `workplace` for the review (both absent from a proposal stored earlier); it compares each sheet with the organization's active library entries, the names of all of them taken, and counts the factors an existing client's posts have by name. The part becomes `to_review`, or `nothing_new` when confirming would change nothing: no sheet is new or similar, and none with factors has a post or is client-level. |
| `copy` (import)            | After confirming: copies each file of the import folder, or each file an employee import made (an employee's photograph or page image, a scanned PDF of the client), from `imports` to `client-files` (`import_folder_copies`), an object already there counting as copied, then sets `files_copied_at`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ended` (import or part)   | `{ importId, part? }`, sent when a member confirms or abandons an import or confirms a part, its step run by the consumer itself when the pipeline fails an import or a part: checks the rules of an end (below) and posts their alerts, then sends `keep`. Neither ever fails the member's action; a message that cannot be sent is logged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `keep` (import or part)    | `{ importId, part?, offset? }`. Writes the improvement copy (below): `record_import_copy` first, then the objects of the import's folder by name, 200 a message, copied by Storage into `import-copies`, each next 200 by a `keep` of its own with their `offset`; after the last, `record.json`, then `complete_import_copy`. An import abandoned or failed sends a `keep` for each of its parts once its own copy is complete. A failure is retried as any step, then dropped: the clean-up queues the copies not complete.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Every model request carries `{ organizationId, importId }` as the gateway's metadata, and its
tokens and cost go to `record_import_usage` with its step (`sorting` for discovery, `scanning` for a scanned page, `reading` for the documents), on the file for a file's
own request; a request that failed is recorded with what it used. A library part's requests also
carry `part` (`instructions_ssm`, `risk_evaluations`) and go to `record_library_part_usage`, on
the part and on the import under the step `instructions`, or `risks` for the risk evaluations. Each caps its output,
reasoning included (`max_completion_tokens`): 16,000 tokens per discovery request, 64,000
for reading the documents or a scanned page. An answer cut off at the cap fails at once, with
the reason an answer outside the schema gets. The provider the prompts name is the
organization's legal name and CUI, and its members', legal representative's, risk evaluator's and PSI
technician's names; an existing client's name and CUI are passed as well.

Failures follow the regeneration queue: an unreachable database, Storage or gateway (a dropped
connection, `429` or `5xx`) is retried after 30, 60 and 120 seconds, and the last of four
deliveries records the failure. An extractor that answered nothing usable (busy with other files,
unreachable or too slow, after apps/pdf tried once more) is not retried but sent again as a new
message, up to six times from one to fifteen minutes later, before its deliveries count down. A
message whose every delivery died unrecorded goes to `ssm-usor-import-dead-letter`, whose
consumer fails the file or the import. A refusal by the extractor, an unreadable Word file or a model
answer outside the schema twice fails at once. A file's failure marks the file `failed` with a
reason in Romanian and the import goes on without it; the failure of `sort`, `read` or `check`
marks the import `failed` with a reason. The failure of `read-instructions` or `read-risks`, or
its dead letter, marks only its part `failed`, with a reason in Romanian; the client proposal and
the other parts go on. The copy is not failed: the clean-up copies again. Neither is `ended`
or `keep`: the clean-up queues the copies not complete.

### Reviewing and confirming

An employee import's review is in `employees` of `GET /imports/{importId}`, from `ready` on:
`{ proposal, changes, states }`, the `EmployeeImportProposal`, the member's
`EmployeeImportChanges`, and each person's state by id (`to_check` unless checked or set aside);
`proposal`, `changes`, `registeredCompany` and `otherCompanies` are then a client import's and
empty, and `blockers` are `toEmployeePayload`'s for the people marked checked. A row's trainer,
trainer's function, material and duration, and a test's examiner, may stay empty and block
nothing; a test's examiner named by half blocks the other half. A proposal read before ADR 042
lists in a row's `fromThemes` the values it took from the client's themes: the review and the
confirm take them as empty unless the member typed one, and a test's examiner taken from such a
trainer too. A stored change equal to the themed value is the row dialog saving every field, not a
value typed, and counts as empty as well; an examiner half typed over the themed one takes the
other half saved with it. Rows of several people become one training held only when the domain,
phase, day, trainer, trainer's function, verifier, duration and material all match, a value both
rows lack matching; nothing is taken from one row into another's training.
`PUT /imports/{importId}/employee-changes` saves `{ version, changes }` through the same
`save_import_changes`, restarting the 14 days; `PUT /imports/{importId}/changes` is a client
import's. Each refuses the other kind with `409` and `import_wrong_kind`, as sending a set-aside
file back to be read does for an employee import. `GET /imports?kind=employees&clientId=` lists a
client's open employee imports, the Angajați tab's; without `kind` the list holds client imports
only. `?status=confirmed` lists the last ten confirmed instead, latest confirmation first; with
`kind=employees` and `clientId` each carries `uninvited`, the current employees it brought who are
neither participants nor invited (null elsewhere), and the Angajați tab offers to invite the
people of the latest with someone left. Every summary carries `expiresAt`, when an import `uploading` or `ready` fails untouched,
14 days after the last change to it or its files, `people`, an employee import's
`{ total, toCheck, checked, setAside }` once ready, and `libraryParts`, a client import's library
parts with their `status` and `expiresAt` (14 days after the client's confirmation): one neither
confirmed nor expired is a task the client's page links back to.

`POST /imports/{importId}/confirm` on an employee import writes only the people marked checked
(`toEmployeePayload` with the client's records as the member reads them): `422` with
`import_incomplete` lists the blockers, or `people` when nobody is checked. `apply_employee_import`
runs as the member; its refusals are mapped as a client import's (`P0002` `404`; `IMP01`,
`IMP02`, `CLA01` and `22023` `409`), a check it raises names `rows` for trainings, their
records and test results, `pages` for client files and `people` for employees, and a CNP or
employee number another employee of the client took since (`employees_client_cnp_key`,
`employees_client_employee_number_key`) is `422` `import_refused` on that person's field,
`people.<id>.fields.cnp`, found from the error's details, which are never logged or answered.
Then, best effort, the returned `training_record_ids` and `test_result_ids` are brought up to
date on the employees' stored signed sheets (`syncTrainingRows`, `syncResultRows`), and a `copy`
message copies each employee's files. The answer adds `employeeIds`, the employees created or
completed.

`GET /imports/{importId}` returns the summary, the `files` with `state`, `documentKind`,
`documentDomain` (`ssm` or `su` for own instructions and training themes), `reason`, the company and the page count, `progress` (`files`, `prepared`, `scans`,
`scansRead`), `otherCompanies` (by CUI or name, with their `fileIds`), and from `ready` on the
`proposal`, `registeredCompany`, the member's `changes`, the `version` and the `blockers`. The
proposal is null before `ready` and once dropped.

`usage` is a debugging aid, not a member's figure: the models' cost in dollars at list price
(`costUsd`), `inputTokens`, `cachedInputTokens` and `outputTokens` for the whole import, the
same four for each step that called a model in `bySteps` (`sorting`, `reading`, `scanning`,
`instructions`, `risks`), and
`readCharacters`, null until sorted, all as numbers, from the import's bookkeeping columns. It is
served when `ENVIRONMENT` is not `production` (non-prod and `wrangler dev`, where it is unset) and,
in production, only to a platform admin, an account whose `app_metadata.role` is `admin` on a
token whose `aal` is `aal2`, as `is_platform_admin()` asks (`adminToolsAllowed`, which also guards `DELETE
/clients/{clientId}`); otherwise the field is absent ([deployment](deployment.md#imports-from-documents)).

`changes` holds what the member decided, by the proposal's paths. `fields` is keyed
`client.<name>`, `trainingSchedule.<name>` or `fireSafety.<name>`: `option` picks one of the
documents' values, `value` writes another (null leaves the field empty), `included` takes or
leaves a value only another company's passages give, and `replace`, into an existing client,
takes the documents' value over the app's. `fields` also takes `fireEquipmentCounts.<id>`, whose
`option` picks one of a count's options, `assemblyPoints.<workplace id>`, whose `option` 0
keeps a workplace's `assemblyPoint` as read, `suggestedValues.<workplace id>`, whose `option` 0
confirms the workplace's suggested values as they then stand, and `officeActivity.<workplace id>`,
whose `option` 0 keeps the suggestion that no activity takes place at the registered office and
`option` 1 says that some does. `items` is keyed by a list item's id (`workplace-2`):
`included`, `values` by the item's own field names, with `workplace`, `jobPosition` and
`employee` naming an item of the proposal or an existing row of the client, `existingId` for the
row a workplace or a position completes, and `replace`. `PUT /imports/{importId}/changes` saves
them on the version read (`save_import_changes`).

Besides the fields and lists the review shows, the proposal carries what the posted
fire-safety sheet and the list of means say of each workplace (`kind`, `floorAreaM2`,
`extinguisherNorm`, `assemblyPoint`, `combustibleMaterials`, `ignitionSources`,
`fireRiskEquipment`, `specificMeasures`), each with its own sources in the workplace's
`fieldSources`, and a post's `needsProtectiveEquipment` (null when the documents do not say).
A post's `staffCategory` and `activities` also carry their own sources in the post's
`fieldSources`, and each of a responsible person's `roles` its own in `roleSources`, by role
code, the person's `sources` giving the name; a role whose quote is not found is flagged on
`responsiblePersons.<i>.roles.<role>.sources.<n>`. A proposal stored before them reads them as
`{}`, and the review then shows the item's own passages.
A text value is proposed with its spelling corrected: sentence case for one written in capitals
(by code) and Romanian diacritics (by the reading model), for a workplace's `name`, `activity` and
fire-safety texts and its `rooms`, a post's `name`, `workZone` and `activities`, an equipment
entry's `item` and `risk`, a unit's `room`, a substance's `name`, `fireSafety.smokingPlace`,
`wasteKinds` (a kind at a time) and `wasteCollectors`, and `client.legalRepresentativeRole` (sentence case only); names of
people and companies, identifiers and addresses stay as written. Where the document writes the
value otherwise only in its capitals or diacritics, the document's spelling is kept beside it: in
the item's `spelling`, by field (`{ "name": "INGRIJITOR HOTEL" }`; never for a room of the
workplace, which confirming does not write), and in an option's `spelling`. It comes from the
quote, or is the value before its capitals were corrected when the quote does not hold it. The
member keeps it by writing it as their value. A proposal stored before it reads `spelling` as `{}`
on an item and without it on an option.
`fireSafety.wasteKinds` is one text, the kinds separated by semicolons, written as the list
`waste_kinds`; the yes-or-no fields `fireSafety.hasThirdParties` and
`trainingSchedule.administrativeTrainingNotApplicable` / `workerTrainingNotApplicable` are
`"true"` or `"false"`. A proposal stored before they were read reads them empty.
The means are counted once per workplace ([ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md)):
the reading totals the `fireEquipment` entries of each workplace and kind (for an extinguisher,
its agent, capacity and wheels) by file, a page of a scan counting with its document and an
entry without a count as one unit (its `count` stays null). An extinguisher without an agent or a
capacity counts with the extinguishers of its workplace when they are all of one type its known
parts match, and on its own otherwise. Files whose totals agree keep the entries of the one that
names the most distinct rooms (the first on a tie), the others' are left out. Files that disagree are a
`fireEquipmentCounts` item: its workplace reference and kind, and `options`, each a `total`, the
`sources` of every file that gives it and the `equipmentIds` of the one file's entries confirming
writes. A room only some options of a count name is not added to the workplace's `rooms`. A
means or installation entry that names no workplace goes to the only workplace, or to the
client's only own workplace left once a registered office suggested to have no activity is set
aside (that suggestion is weighed on the entries that name a workplace, and the entries stay put
whatever the member answers). Entries still without a workplace are counted among themselves,
those naming no workplace as one place and those naming one the reading does not know one place
per name: their count's `workplace.id` is null, it is asked whatever workplaces are left out, and
each entry of the chosen option still waits for the member's workplace (`unknown_reference`).
Only another company's entries are not counted. A proposal stored before reads
`fireEquipmentCounts` as `[]`, and all its entries are written.
The dangerous substances ([ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md))
are `substances`, one item per name the documents give among what the client uses, keeps or
stores (`substance-1`: its `name`, `sources` and `spelling`), a name of fewer than 2 or more than
160 characters left out before the answer is derived, names that differ only in capitals or
diacritics joined with every passage, a name joined to a fuller one whose items, split at "și"
and commas, include all of its own (the fuller name kept, and a passage naming one item holds
it), and the answer `fireSafety.substancesState`: an option
`listed` whose sources are the substances' when any is named, an option `none` from a statement
that the client uses none, both a choice, and no option where the documents say nothing. A proposal
stored before reads `substances` as `[]` and the answer empty.
A workplace's **suggested values** ([ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md))
sit in its own fields like the values read, and its `suggested` names them, by field, with every
passage each was drawn from: `combustibleMaterials`, `ignitionSources`, `fireRiskEquipment`,
`specificMeasures` and `extinguisherNorm`, which the reading model drafts from the client's
activity (its answer's `workplaceSuggestions`) only where no document states the value, never a
norm for a mobile site nor any value of a workplace only another company gives; and
`officeHasActivity`, false on the registered office, which code suggests where the documents name
a point of work of the client and give the office no room, activity, fire-safety sheet value,
means, installation or person heading it, citing the passages that name the points of work. A
draft naming a workplace the reading does not know goes to the only workplace when there is one,
and the first draft of a field wins. A draft with no passage (an empty file or quote is none),
whose every passage is not in its file, or whose value its column refuses (a norm outside the
list, a text outside 2 to 600 characters) is not proposed; the proposal's
`withdrawnSuggestions` counts them, and `reading_flags.found.withdrawnSuggestions` keeps the
count. A suggested value keeps no `spelling`, and its passages are checked like any other
(`workplaces.<i>.suggested.<field>.sources.<n>`). A proposal stored
before reads `suggested` as `{}` and `officeHasActivity` as true.

Without a change a value is the proposal's: a field with one value of the client's own documents
takes it, two or more of them are a **choice** that blocks, and a value only another company
gives is left out. A list item is taken unless only another company gives it. Into an existing
client, a workplace is matched to one of the client's by its name or its street, a position by
its name, an employee by the CNP or the name (and then not created again), and a responsible
person the client has already is left as it is; the client's filled values are kept unless
replaced. A responsible person is linked to the employee of the same name, the workers'
representative must be. Only the chosen option's entries of a count are written, none while it
waits. The substances answer is written like any single value, `value` null leaving the client
undecided; into an existing client an `undecided` one counts as empty and a decided one is kept
unless replaced, also where the documents disagree. The included substances are written, by name
only, when the answer in force after confirming is `listed`, each but those the client lists
already by that name (counted as `kept`); only then does a name block, flagged or written by the
member outside 2 to 160 characters (`invalid` on `substances.<i>.name`). A workplace's suggested values the import would write
wait together until `suggestedValues.<workplace id>` confirms them; until then none is written.
Each is then written as suggested, as the member changed it in the workplace's `values`, or not
at all when they emptied it (null), which readiness asks for later. A value an existing workplace
has is kept and not asked, and a workplace left out asks nothing, a count of its means included,
whose entries are not written; a suggested norm is dropped
when the member makes the workplace a mobile site. The registered office's suggested
`officeHasActivity` false is asked only for an office the import creates (one linked to the
client's own workplace, by `existingId` or by the match, ignores a stored answer), beside another
workplace it takes or a point of work the client has: kept, the office is written with
`office_has_activity` false; said to have activity, the office is written
as any workplace and its other decisions are asked. An office kept so, and a workplace linked to
the client's own office that already has `office_has_activity` false, take nothing of the SU: no
kind, area, norm, assembly point or texts, and the units, installations and counts placed there
(or on that office's id) are left out, nothing of them asked and no flagged value of them
blocking. A workplace's `assemblyPoint` and `fireSafety.smokingPlace` are never taken unchanged
([ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md)): a value read, which the
import would write, waits until the member keeps it (`assemblyPoints.<workplace id>` with
`option` 0; `option` on the smoking place, or `replace` or `included`), writes another or leaves
it empty (the workplace's `values.assemblyPoint`; `value` on the smoking place, null for empty).
The document's spelling selected without either keeps it waiting, and is what keeping writes. A
point an existing workplace has, or a place the client keeps, is not asked; nor is a place the
smoking rule drops, or the point of a workplace left out. The `blockers` are a choice not made
(`fireEquipmentCounts.<id>` for a count, `assemblyPoints.<workplace id>` and
`fireSafety.smokingPlace` for those two, `suggestedValues.<workplace id>` and
`officeActivity.<workplace id>` for the suggestions), the new client's name or CUI
missing, a value the checks flagged that would be written unchanged (`invalid`), a staff
category given both an interval and "not applicable" (`invalid` on the latter), an employee
without a name, job title or hire date, equipment without a risk, inventory without a duration
(`missing` on `durationMonths`) or a consumable with one (`invalid` on it), as
`job_position_equipment` refuses, a second workplace taken as the registered office (`invalid`
on its `isRegisteredOffice`), as `client_workplaces` takes one per client, `none` taken over an
existing client's list of substances (`invalid` on `fireSafety.substancesState`), as
`client_fire_safety` refuses it while entries exist, a person without a
job title, and a fire-safety unit, an installation or equipment whose workplace or position is unknown
(`unknown_reference`).

`POST /imports/{importId}/confirm` with `{ version }` maps the proposal and the changes onto
the payload, answers `422` with `import_incomplete` and the blockers as `issues` while any is
left, then calls `apply_client_import` as the member: `409` with `import_changed`,
`import_not_ready`, `import_other_company`, `import_client_exists` or `import_outdated` (a
workplace or position the review named is no longer the client's, or its substances, or the
workplaces and employees an office with no activity depends on, changed since),
and `422` with
`import_refused` when a table still refuses a value (a check or not-null violation the blockers
missed, or a registered office beside the one an existing client has): one issue whose `path` is the proposal's list or group for that table (or the table)
and whose `message` is the constraint's name, never the refused values. A new client's VAT
registration is ANAF's. A post's decision that it needs no protective equipment goes into the
payload only while none of its entries is written, and a smoking place only beside designated
places, the policy the member chose or the client keeps, since `client_fire_safety` refuses a
place under another policy or none; a place left out never blocks. The payload's `quality` counts per section, without values, how many
values the member changed, unticked or kept; keeping the assembly point or the smoking place as
proposed is not a change, while keeping the document's spelling counts as one, as for any value.
`quality.suggestedValues` counts each suggested value confirmed, the office's answer included:
`kept` unchanged, `changed`, or left empty as `unticked`; a suggested value the member changes
or empties is not also counted on its workplace. The answer is `{ clientId, fileCount }`, and a `copy`
message copies the folder afterwards. `GET /imports/{importId}/source?file=&quote=&near=` resolves
a source's `file`, an upload path or `<upload path> (pagina N)`, and answers five-minute links to
the original and the converted file, a Word file's text, a PDF's pages, and where the quote is
(`placeQuote`), on a page for a PDF, with the place of each part an ellipsis separates. A quote
found in several places, as an equipment row repeated in each post's table, is placed after the
closest preceding `near`, the post (or room) the app sends for the item, counted only as the whole
of a heading or a cell; without it, or when nothing precedes it, the first place. When no place
starts at a heading naming `near`, as for an entry the model gave for several posts, the quote's
last part is placed alone. A PDF's pages are searched as one text, as the model read them, and the
match is on the page of the last part, with only the parts on that page.

`POST /imports/{importId}/abandon` ends an import not yet confirmed (`abandon_import`).
`POST /imports/{importId}/split` with `{ fileIds }`, all `other_company` (else `422`,
`import_not_other_company`), creates a new import for a new client with `source_import_id` in
one transaction (`split_import`), then copies their objects within `imports` and starts it. Files
split once already into an import not abandoned are `409` (`import_already_split`), and so is an
import still sorting its files or abandoned (`import_ended`). The function locks the import, so
of two splits of the same files at once the second waits for the first and gets the `409`. If a
copy or the start fails, the API removes the objects it copied and deletes the new import, which
frees the files for another split; when the objects cannot be removed, it abandons the new import
instead, so the clean-up finds them by its file rows.
`POST /imports/{importId}/files/{fileId}/read` sends a `set_aside` file of a `ready` import back
to be read: the file becomes `read` (`prepared` with a scan message when it has scanned pages),
the import returns to `reading` with its proposal and changes dropped, its version moved on and
`read_characters` counted again with the file. A `read` message rebuilds the proposal across all batches. Item ids may change with the new reading, so
changes kept would point at the wrong items. `409` with `import_not_ready` or `import_changed`,
`422` with `import_file_not_set_aside`.

### Library proposals

A client import's own instructions are read for the organization's library
([ADR 034](architecture/adr-034-own-instructions-as-app-text.md), "Where it sits in the import"),
one **library part** per domain, `instructions_ssm` (IPSSM) and `instructions_su` (IPSU), each
with its status (`reading`, `to_review`, `nothing_new`, `failed`, `confirmed`). Sorting sets the
own instructions aside from the client reading ("Instrucțiuni proprii: le citim pentru biblioteca
ta de instrucțiuni proprii") and records each own-instructions or themes file's domain.

`GET /imports/{importId}/library-parts` answers `parts`, each with its `proposal` (the
`InstructionsProposal` of `packages/import`: the instructions cut from the pack with their
status `identical`, `similar` or `new`, their library `match`, the `choice` proposed for a
similar one, their posts by the proposal's position keys and their flags; the instructions found
but not cut, `unread`; and the posts the themes name, `positions`, resolved or undecided), the
member's `changes`, the `version`, `counts`, `failureReason`, `attempt`, `expiresAt`, `credits`
and, as a debugging aid, `usage`. `positionPosts` gives the client's post each position is, by
the proposal's position key; `posts` lists the posts an instruction can apply to: the client
proposal's by their id (`position-1`), with `jobPositionId` once the client is confirmed (found
by the name the confirmed review gave the post, since `apply_client_import` answers no ids for
it), and the client's other active posts by their own id.

`PUT /imports/{importId}/library-parts/{part}/changes` saves `{ version, changes }` through
`save_import_library_part_changes`, before the client is confirmed too. `changes.instructions` is
keyed by the proposed instruction's `key`: `included` (false leaves it out), `title`, `category`
(of the part's domain), `choice` (`use_existing` or `add_new`, for a similar one), `posts` (post
ids as `posts` names them, in place of those the themes give) and `body` (the edited text, held
to the body's schema). A key the proposal does not have or a category of the other domain is
`400`.

`POST /imports/{importId}/library-parts/{part}/confirm` with `{ version }` builds the payload of
`apply_instruction_import` from the proposal and the changes: an identical instruction, and a
similar one the member keeps, takes the library's module as it is (`use`); a new one, or a
similar one added as new, is created with its title, category and body, whose `text_hash` the
API computes (`create`). Each goes on its posts' job positions; a post the client import left
out is skipped. It runs as the member, so the modules, their first versions and the posts' links
carry them as `created_by`. Before the client import is confirmed it is `409` with
`import_client_unconfirmed`; the client's own confirm never waits for its parts. Also `409`:
`import_part_expired` (14 days after the client), `import_part_not_ready`, `import_changed`,
`instruction_title_taken` (a new module's title is an active module's, with `issues` on
`instructions.<key>.title`; checked before and by the function, `ILP05`) and `import_outdated`
(a post or module is gone). `422` `import_incomplete` names a category of the other domain.

The **risk evaluations' part**, `risk_evaluations`
([ADR 036](architecture/adr-036-risk-library-and-import.md)), is opened when the sorting found a
risk assessment, which stays in the client reading too. In `GET`, `part` tells the two kinds
apart: the risk part has no `domain`, its `proposal` is the `RisksProposal` of `packages/import`
(each sheet with its kind, posts by name, texts, factors with their classes, measures, plan
fields and flags, library `status`, `match` and proposed `choice`, `copyOf` for a sheet that
copies another, and the rows left unplaced or unmatched), its `counts` are of sheets (`unread`,
those with no factor read), and `postReferences` gives, by a post's name as the sheets write it,
the client post it is, as the changes name posts. `existingFactors` gives the factors the
client's sheets have now, by job position and, for a client-level sheet, by the sheet's key:
confirming leaves a sheet that has some as it is unless the member chose, so the review asks
from these rather than from the counts at the reading; null while the import has no client.
`PUT …/risk_evaluations/changes` takes
`changes.sheets`, keyed by the sheet's `key` (`RiskImportChanges`): `libraryName`, `library`
(`add`, `use_existing`, `add_new`, `skip`), `posts`, `postChoices` by post and `existingChoice`
for a client-level sheet (`append`, `replace`, `keep`), the three texts, and `factors` by the
factor's key (`included`, the component, group, description, classes, measures and plan
fields). An unknown sheet or factor, `use_existing` for a sheet the library matched none of, or
another part's changes is `400`. `POST …/risk_evaluations/confirm` builds the payload of
`apply_risk_import` with `riskImportPayload`: the posts from their names, each post's and
client-level sheet's current factor count deciding the default (`keep` for one with factors),
and the client's and the organization's people, so a plan field naming a person goes to the
client only. It answers `createdProfileIds`, `evaluationIds` and `factors`. Besides the
instructions' answers, `409` `evaluation_profile_name_taken` names, with `issues` on
`sheets.<key>.libraryName`, a new entry whose name any entry has, archived ones included, and
`422` `import_incomplete` a ticked factor without its component or classes (`issues` on
`sheets.<key>.factors.<key>`); `import_outdated` a post that is gone.

`POST /imports/{importId}/library-parts/{part}/retry` sends a `failed` part of an import ready or
confirmed back to `reading` under its next attempt (`retry_import_library_part`) and sends its
`read-instructions` or `read-risks` message; `409` with `import_part_not_failed` otherwise. When the message
cannot be sent the part fails again and the answer is `503`.

### The clean-up

The API Worker's `scheduled` handler runs daily (`41 2 * * *` in production, `11 3 * * *` in
non-prod). It copies again the folders of imports confirmed more than an hour ago whose copy did
not finish, then fails, with a reason for members, the imports idle six hours in a step of the
queue or 14 days uploading or ready (`fail_stalled_imports`), and the library parts of ready or
confirmed imports still reading six hours after their last change (`fail_stalled_library_parts`, with a reason for each library). Objects go before the rows that
name them: for each import `list_abandoned_imports()` lists (abandoned or failed 14 days ago) it
removes the paths and the rest of the import's folder (a scan's page readings and claims), then
`delete_abandoned_imports` deletes only the imports whose objects went. Likewise
`drop_import_proposals()` (confirmed 30 days ago, with their library parts' proposals), `list_import_objects_to_remove()` (proposal
dropped, folder copied) and `mark_import_objects_removed`. An import whose removal failed is
listed again the next day. The imports and parts it fails are checked against the clean-up's
rules, queues the improvement copies that are missing, and removes no import's objects while a
copy of it is incomplete (below). After it, one message sums up the previous UTC day.

### Improvement copies and alerts

[ADR 037](architecture/adr-037-import-quality-and-alerts.md) keeps a copy of every import and
library part for 12 months, to improve the reading, and tells support on Discord when one goes
wrong. The module's `copies.ts`, `import-alerts.ts`, `reading-flags.ts`, `reading-version.ts`,
`records.ts` (the reads they need, with the secret key) and `report-handlers.ts`, and
`lib/alerts.ts` (the alert's text, posted through the shared `@ssm-usor/discord` webhook sender).

**When a copy is written.** An import's copy when it ends: confirmed (`ended` after
`apply_client_import` or `apply_employee_import`), abandoned (after `abandon_import`), or failed by
the pipeline (`sort`, `read` or `check` failing, the caps at `prepare`, or a dead letter). A
part's when it is confirmed or fails; the parts of an abandoned or failed import are written with
it. A copy is complete once `complete_import_copy` marks it, after its `record.json`. The
clean-up sends a `keep`, up to 200 a run and the rest the next day, for every ended import or part
whose objects are still there and whose copy is not complete (no row, or `completed_at` null): an
import it failed as stalled or left, a part that expired 14 days after its client unconfirmed, and
any `keep` that was lost or stopped halfway. Before it removes the objects of an import abandoned
or failed 14 days ago, or confirmed 30 days ago, it writes that import's incomplete copies itself,
up to 1,000 objects a run in all; an import whose copy still fails or does not fit keeps its
objects and its row until the next day, and the clean-up's line counts it. A Worker invocation
makes at most 10,000 subrequests on Workers Paid, one for each object copied.

**The copy.** In the private bucket `import-copies`, under `<organization>/<import>/`:
`files/<name>` for every object of the import's folder in `imports` (the originals, the converted
copies, the extracted text, a scan's page readings and page images, the claims), and
`record.json`: the kind, status, failure reason and times, each file with its place, upload
path, original name, storage, text and converted paths, type, size, hash, pages and declared
pages, state, sorted kind and domain, reason, company and its objects, `context` (what the reading
was given beside the files: `createdBy`, the provider's name, CUI and people as the store gives
them when the copy is written, the existing client's name and CUI for an import into one, and
ANAF's answer kept in the proposal as `registeredCompany`), the proposal and the member's changes, `quality`, `readingVersion`, `readingFlags`, the tokens and
cost with `usage_by_step`, and the names of its parts. A part's copy is
`parts/<part>/record.json` (its status, attempt, failure reason, times, `context`, proposal,
changes, quality, version, flags and usage) and `parts/<part>/files/` with the objects named after it (its claims,
its answer, the written-out sheets). `record_import_copy` is called first, so a copy that fails
halfway is still removed after its 12 months, and it clears `completed_at`, so that copy is
written again.

**Reading version and flags.** When an import leaves `preparing`, and when a part's reading ends
or fails, its `reading_version` is set: `{ models: { <step>: <model> }, prompts: <12 hex> }`, the
SHA-256 of the system prompts and answer schemas the reader uses, built with stand-in data so that
only their text counts. When the reading ends (`ready`) or the pipeline fails it,
`reading_flags` holds counts, places and codes, never what was read: `files` (`total`, `byKind`,
`unreadable` as `{ file, kind }` places from 1 in the listed order, `setAside`, `forEmployees`,
`otherCompany`), `found` (posts and the other lists, people, pages, rows, instructions, sheets,
factors), `emptyRequired` (of `client.legalName`, `client.cui`, `jobPositions`), `checks` (the
existing checks' flags by code: `quote_not_found`, `person.invalid_cnp`, `row.unsigned`,
`instruction.end_not_found`, `factor.level_mismatch`, `factor.class_missing`, …), `nothingFound`
(places of files of a kind that gave nothing of it) and, for a client import, `proposedValues`.
Confirming a part stores its `quality` too, counted as for the client: each instruction, sheet
and factor changed, unticked or kept.

**Alerts.** `DISCORD_ALERTS_WEBHOOK` is the channel's webhook; without it (as locally) nothing is
read or posted. A message names the rule, the environment (`ENVIRONMENT`, `local` without it),
the import's kind and id, the part, the organization's id, the counts or codes that tripped the
rule and the import's cost with its parts; never a name, a value, a file name or a failure
reason's text, only its code (`import.modelFailed`). A file is its place and kind, "file 3 of 9,
risk_assessment". Every import alert ends with `<ADMIN_ORIGIN/imports/<id>>`, the import in the
admin area ([admin app](admin.md#the-imports-page)), in angle brackets so that Discord does not try
to preview a page behind Access; the day summary has none. `ADMIN_ORIGIN` is
`https://admin.ssmusor.ro` in production and `https://admin.non-prod.ssmusor.ro` in non-prod
(`wrangler.jsonc`), unset locally, where alerts carry no link. A failed post is logged and dropped.

| Rule                                     | Checked                                          | Trips when                                                                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🔴 Failed on our side                    | the pipeline fails an import or a part (`ended`) | its reason is `unavailable`, `notConfigured`, `modelRefused`, `modelFailed`, `failed` or `scansUnfinished`                                                                                     |
| 🔴 Stuck                                 | the clean-up                                     | it failed the import or part as stalled                                                                                                                                                        |
| 🟡 Sorted, but nothing found             | a reading ends                                   | `nothingFound` names a file: a training sheet no page of which became a person, an own-instructions file of the domain nothing was cut from, a risk assessment read with no sheet with factors |
| 🟡 Client reading with no required field | a client reading ends                            | no company name, no CUI and no post                                                                                                                                                            |
| 🟡 Files we could not open               | a reading ends                                   | a file is `failed`                                                                                                                                                                             |
| 🔴 Reported by the member                | the report routes                                | always, at most once in 10 minutes per import or part                                                                                                                                          |
| 🟡 Confirmed, but mostly changed         | `ended` after a confirmation                     | (changed + unticked) over what was proposed is more than 0.5; for a client import what was proposed is `proposedValues`, since its `kept` counts only what an existing client kept             |
| 🟡 Abandoned after a reading             | `ended`, the clean-up                            | abandoned by the member after `ready`, failed as left after `ready`, or a part left `to_review` until it expired                                                                               |
| 🟡 Expensive import                      | a reading ends                                   | the import with its parts passes $1; once, by `expensive_alerted_at` set from null                                                                                                             |
| 🔴 Busy organization                     | an import starts or a split starts one           | more than 10 imports started in the last hour, or more than $5 on imports started since midnight UTC; once an hour per organization, per Worker isolate                                        |
| 🔴 AI reading failed                     | an AI reading outside the imports fails          | the gateway or provider refused (401/403/429/5xx), was unreachable, timed out, returned no usable answer, failed to render a scan, or threw an unexpected error (`aiReadingReporter`)          |
| 🟡 AI reading fell back                  | an AI reading's fallback model answers           | the fallback answered after the primary failed (ID read); at most once per UTC day per `(kind, fallback_reason)` via `ai_reading_runs`                                                         |
| 🔴 AI reading credit refund failed       | a credit refund fails after a reading fails      | refunding the charged credit threw or returned a database error (`aiReadingReporter`)                                                                                                          |
| 🟡 Auth sends near a cap                 | the Send Email and Send SMS hooks                | 80 % of an hourly cap in a clock hour ([Supabase Auth limit alerts](#supabase-auth-limit-alerts))                                                                                              |
| 🔴 Auth hook did not send                | the Send Email and Send SMS hooks                | a signed call answered 5xx, 400 or 422; once an hour per hook                                                                                                                                  |
| 🔴 Auth refused at a limit               | `POST /auth-limits/refusals`                     | the app or the portal reports Supabase's 429 at a limit; once an hour per limit                                                                                                                |

The thresholds are the constants of `import-alerts.ts`. AI readings outside the document imports
(work-accident statement ID read, safety data sheet reading, and future AI readings) report through
`aiReadingReporter` (`src/lib/ai-reading-alerts.ts`) and record value-free rows in
`public.ai_reading_runs` (ids, generated keys, codes, HTTP status, model names, fallback status and
USD cost only). **The day summary** (📋), posted after the clean-up, counts the previous UTC day's
imports started, confirmed, abandoned and failed, the share of proposed values changed or unticked
in the imports and parts confirmed, the cost of the imports started, the alerts (the rules above
re-checked on the day's events, the expensive ones by `expensive_alerted_at`, the busy
organizations left out), an `Other AI readings` line from `ai_reading_runs` (ran, failed, fell
back, cost, shown even on a quiet day), and the clean-up's own line. It reads the day's imports and
parts page by page, without their proposals.

**Reporting.** `POST /imports/{importId}/report` and
`POST /imports/{importId}/library-parts/{part}/report` (`reportImport`,
`reportImportLibraryPart`) take no body. The import, and the part, must be one the member reads
(`404` otherwise). The API sets `reported_at` and `reported_by` (the signed-in account, the
platform admin during an impersonation) with the secret key, a report again replacing both, and
posts the alert only when the row had no report in the last 10 minutes, decided by the update
itself. A report leaves `updated_at` as it was, and is taken from a read-only organization too.
It answers `204`; the alert goes after the answer.

## Admin routes

The `Admin` entrypoint serves `createAdminApp()` (`src/admin-app.ts`) under `/admin`, reached only
through the admin Worker's service binding ([admin app](admin.md)); the public `fetch` does not
mount it. Every route passes `requireAuth` and `requireAdmin`: the admin claim and an `aal2` token,
else `401` or `403`. They are plain Hono routes, outside the OpenAPI document, answering the shapes
of `@ssm-usor/contracts`' `admin-imports.ts`, `admin-impersonation.ts`, `admin-legislation.ts`
and `admin-numbers.ts`.
They read with the secret key (`createAdminClient`, which names the admin in `x-audit-actor`)
across every organization, and start and end an impersonation and change the legislation data
with the admin's own token; the modules are `modules/admin-imports/`,
`modules/admin-impersonation/`, `modules/admin-legislation/` and `modules/admin-numbers/`.

| Route                                  | Answer                                                                                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/imports`                   | `{ items, page, pageSize, total }`, newest first; `page`, `pageSize` (25, at most 100), `kind`, `status` (an import status or `row_deleted`), `reported=true`, `hasCopy=true`; `400` for an unknown filter |
| `GET /admin/imports/{id}`              | `{ id, organization, import, parts, copies, record, partRecords, files }`; `404` when neither the row nor a copy exists, or for an id that is not a UUID                                                   |
| `GET /admin/imports/{id}/files?path=…` | `{ url, expiresAt }`, a signed link to one file of the copy that lasts 60 seconds; `400` for a path that is not a plain path within the copy, `404` for a file or copy not kept                            |

**The list** calls `admin_list_imports` ([data model](data-model.md#audit-log)). Each item has the
import's `id`, `organization` (`id`, `name`), `rowDeleted`, `kind`, `status`, `createdAt`,
`endedAt`, `readingVersion` (the first 8 characters of `reading_version.prompts`), `flags`
(`unreadableFiles`, `nothingFound`, `emptyRequired` and `checks`, the sum of the checks' flags,
counted from `reading_flags`), `changedShare` (changed and unticked over what was proposed, as the
"mostly changed" alert counts it, null before a confirmation), `costUsd`, `reportedAt` (the latest
of the import's and its parts'), `copy` (`writtenAt`, `expiresAt`, `removedAt` and `completedAt`
of the import's own copy, or null), `partCopies`, the parts' copies kept, and
`incompletePartCopies`, those of them without `completedAt`. An import whose row the clean-up deleted
comes from its copies alone: `rowDeleted`, no kind, status, flags or cost, `endedAt` when its
copy's 12 months began.

**One import.** `import` is the row (null once deleted) without its proposal and changes: kind,
status, failure reason, client, times, report, cost and tokens, `readingVersion`, `readingFlags`
and `quality` as stored, with `flags` and `changedShare` as in the list. `parts` are its library
parts the same way, `copies` its `import_copies` rows, each with `completedAt`, null while the
copy is written or after its writing stopped halfway. When a copy is kept, the route first
records `import_copy_opened` through `record_admin_event` (the copy's id, the import's
organization, `{ import_id }`), then lists the copy's folder in `import-copies` and reads
`record.json` and each kept part's `parts/<part>/record.json`: `record` and `partRecords`, the
proposal and the member's changes among them, and `files`, every object with its `path` within the
folder and `sizeBytes`. Without a copy kept, nothing is recorded and Storage is not read.

**A file.** `path` is within the import's copy folder, as `files` gives it (`files/…`,
`record.json`, `parts/<part>/files/…`). It is refused (`400`) unless every segment is a plain name,
not empty, `.` or `..`, with no backslash or control character, and so again once
percent-decoded, since Storage decodes the path it is given. The copy is the import's own, or the
part's for a path under `parts/<part>/`, and must be kept; the file must be listed in its folder
(`404` otherwise). The route then records `import_copy_file_opened` (the copy's id,
`{ import_id, path }`) and signs the object for 60 seconds.

**Test runs.** `pnpm --filter @ssm-usor/api import:test-run` reads chosen copies again with
today's reading and compares each with what the member confirmed, after an estimate and only with
`--yes`. It reads production data, so only Mircea runs it, from his machine:
[import-test-runs.md](import-test-runs.md).

### Legislation

| Route                                                   | Answer                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/legislation/changes`                        | `{ items }`, newest seen first, not paginated; `status` (`open` or `resolved`), `outcome` (an outcome or `unassessed`); `400` for an unknown filter                                                                                                                                 |
| `GET /admin/legislation/changes/{id}`                   | The change with `amendedUnits`, `review`, `passages`, `resolvingVersions`, `candidateVersions`, `awaitingAssessment` and `olderOpenChanges`; `404` for a change that does not exist or an id that is not a UUID                                                                     |
| `POST /admin/legislation/changes/{id}/no-impact`        | The change read again, after `admin_resolve_legal_change_no_impact` with `{ note }`; `400` for a note not of 2 to 500 characters, `404`, `409 legal_change_not_open`, `422 change_not_assessed`, `422 older_change_open`                                                            |
| `POST /admin/legislation/changes/{id}/template-version` | The change read again, after `admin_link_legal_change` with `{ templateVersionId }`; `400`, `404`, `409 legal_change_not_open`, `422 template_version_cannot_answer`, `422 change_not_assessed`, `422 older_change_open`                                                            |
| `GET /admin/legislation/acts`                           | `{ items }`, the watched acts by name, each as the members' list has it plus `openChanges`                                                                                                                                                                                          |
| `PUT /admin/legislation/acts/{id}/verified-form`        | The act after `admin_record_verified_form` with `{ consolidatedOn }`; `400` for a date that is not one, `404`, `422 form_not_seen` for a date after the last form seen or an act with none, `422 open_changes_at_or_before` while a change of the act at or before the date is open |
| `GET /admin/legislation/runs`                           | `{ items, page, pageSize, total }`, the runs of the daily check, newest first; `page`, `pageSize` (25, at most 100)                                                                                                                                                                 |

**A change** in the list has its `act` (`id`, `name`, `portalId`), `seenAt`, `consolidatedOn`,
`comparedWith`, `outcome`, `assessedAt`, `amendingAct` (the portal's guess from the list of
actions), `amendingActs` (`name`, `adoptedOn`, `portalId`), `resolution`, `resolvedAt`,
`resolvedByNote` and `passageCount`. The detail adds `amendedUnits` (`unit`, `subject`,
`operation`, `date`, `amendingAct`), `review` (English, for the admin only), `passages` as the
members' list has them plus `manifest`, `typeKey`, `paragraph` and `article`, in template order,
`resolvingVersions`, the versions whose `resolves_legal_change_id` names it, and, while it is open,
`candidateVersions`: the built-in versions of the types its passages name, registered after it was
seen, not `layout`, with a note and answering no other change, newest first. A version is `{ id,
typeKey, title, version, kind, note, createdAt }`. `awaitingAssessment` is true while the change
is open, not assessed and after the act's verified form, and `olderOpenChanges` lists the act's
open changes of an earlier form, `{ id, consolidatedOn }`, oldest first: the database refuses to
resolve the change while either holds (`422 change_not_assessed`, `422 older_change_open`). The writes go with the admin's own token; the database
refuses anyone else (`403`) and records each in the audit log
([data model](data-model.md#legislation)).

### Business numbers

`GET /admin/numbers` answers what `admin_business_numbers` returns
([data model](data-model.md#business-numbers)): `tests` (how many test organizations there are),
`organizations` by state, `payingByPlan`, `newByWeek` (12 weeks, oldest first, each with its Monday,
`created`, `observed` and `started`), `trials` (`ended`, `converted`, `paidLater`), `repeatUse` (per
feature `usedBefore`, `usedAgain`, `usedRecently`) and `signing` by outcome. Test organizations
count only with `includeTests=true`; `400` for a value that is not a boolean.
[ADR 056](architecture/adr-056-analytics-and-session-replay.md#amendment-2026-12-22-the-business-numbers-and-how-each-is-counted)
defines each count.

### Impersonation

| Route                         | Answer                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/members`          | `{ items, page, pageSize, total }`, by organization then name; `search` (at most 100 characters), `page`, `pageSize` (25, at most 100); `400` otherwise                                              |
| `GET /admin/impersonation`    | `{ impersonation }`, the admin's impersonation that applies now (not ended, not expired), or null                                                                                                    |
| `POST /admin/impersonation`   | `201` with the impersonation started from `{ targetUserId, reason }`, after ending the open one; `400`, `409 impersonation_start_in_progress`, or `422` with `target_not_member` or `target_is_self` |
| `DELETE /admin/impersonation` | `204` after ending the open one, or when none is open                                                                                                                                                |
| `GET /admin/impersonations`   | `{ items, page, pageSize, total }`, the admin's impersonations, newest first; `page`, `pageSize` (25, at most 100)                                                                                   |

**The members** come from `admin_list_members` with the secret key
([data model](data-model.md#platform-admins-and-impersonation)). Each item has `userId`, `email`,
`fullName` (null until named), `organization` (`id`, `name`), `role`, `subscription`
(`plan`, `status`, or null without one) and `lastSignInAt`. `search` matches the email, the name or
the organization's name, ignoring case and diacritics.

**An impersonation** is `{ id, target, reason, startedAt, expiresAt, endedAt }`, its `target`
`{ userId, email, fullName, organization, role }` from `admin_accounts` with the secret key;
`organization` and `role` are null once the member has left. The rows themselves are read with
the admin's own token, which the policies limit to his own.

**Starting** takes a `reason` of 1 to 500 characters once trimmed and a `targetUserId`; a body
that is not that is `400` with `issues`, before the database. The route calls
`start_impersonation` with the admin's own token, which ends his open impersonation and starts
the new one in one transaction, so switching member is one request and a refused one changes
nothing. A target that does not exist or belongs to no organization (`IMS02`) is `422` with
`reason: target_not_member`; the admin himself is `422` with `target_is_self`. A second start
racing the first, such as a double click, meets the first's open row
(`impersonations_active_admin_key`) and is `409` with `impersonation_start_in_progress`. The
audit log records `impersonation_ended` (unless the one ended had expired) and
`impersonation_started` with the admin as actor, from the trigger on the row; the route records
nothing of its own. The impersonation lasts two
hours. When the member's account cannot be read after the start, the answer is still `201`, its
`target` with only `userId`, since the impersonation is in force.

**Ending** updates the admin's open row with his own token, here or through the public API's
`DELETE /me/impersonation` from the member app's banner. The database stamps the end: now, or
the expiry for a row closed after it, which records no event, so an expired row reads as
expired (`endedAt` equal to `expiresAt`).

**`me.impersonation`** on the public API's `GET /me` is null unless an impersonation applies:
then `{ targetMemberId, targetOrganizationId, expiresAt, targetName }`, `targetOrganizationId`
null once the member has left their organization, `targetName` the member's name, else their
email, else null when neither could be read.

## Supabase Auth emails

Supabase Auth does not send email itself: its Send Email hook posts every email it would send
to `POST /hooks/supabase/send-email` ([ADR 002](architecture/adr-002-transactional-email.md)).
The route is left out of the OpenAPI document, since Supabase is its only caller.

The request is signed as [Standard Webhooks](https://www.standardwebhooks.com) specify. The
handler checks the `webhook-id`, `webhook-timestamp`, and `webhook-signature` headers against
`SUPABASE_AUTH_HOOK_SECRET` over the raw body, refuses anything older than five minutes, and
accepts several secrets joined with `|` while one is rotated out. Errors use the shape
Supabase expects, `{ "error": { "http_code", "message" } }`.

Two types that carry a link are handled. `recovery` links to `APP_ORIGIN/resetare-parola?token_hash=…` and
`signup` to `APP_ORIGIN/confirmare-email?token_hash=…`, ignoring any redirect Supabase was asked
for. The SPA verifies the token when the page's form or button is submitted, so a mail scanner
opening the link cannot use it up. One notification is handled too:
`password_changed_notification`, which Supabase sends after any password change once
`[auth.email.notification.password_changed]` is enabled in `supabase/config.toml`. It carries
no token, and its one link is the public `APP_ORIGIN/parola-uitata`, for an owner who did
not make the change. Supabase does not fail the password change when this notice cannot be
sent. Every other email type is
answered with `422` and logged, so an email nobody implemented fails loudly instead of never
arriving. A failed send answers `500`, which Supabase reports to the caller. The route
answers `503` while the secret or the `MAIL` binding is missing, and must finish within the
hook's five seconds.

The portal's one-time code by email ([ADR 022](architecture/adr-022-participants-and-the-portal.md))
comes through the same hook. `signInWithOtp` makes Supabase send a `magiclink` email whose
`token` is the code; the route hands the code, and no link, to `sendSignInCode`. While an address
is unconfirmed Supabase sends its `signup` confirmation instead, with the code as its `token`, and
a participant's account is created unconfirmed; a `signup` for an account whose `app_metadata`
has `participant: true` is therefore a sign-in code too, and every other `signup` stays the
registration's confirmation link. The code works for `otp_expiry`, the setting that also governs
the recovery link: an hour. Supabase sends at most 300 of these emails an hour for the whole
project (`[auth.rate_limit] email_sent` in `supabase/config.toml`, which `config push` does not
manage, so the deploy workflow sets it through the Management API; the default of 2 applied to
the hook too and silently dropped the third code of an hour on 2026-10-19). A
request past the cap is answered as if sent, and every new request invalidates the previous
code, sent or not. Code requests and code checks, by email and by SMS alike, are also limited per
IP address: 150 of each in 5 minutes (`sign_in_sign_ups` and `token_verifications`, pushed with
the file), since a room of employees signing in to the portal on one network shares an address.
Supabase fixes each bucket's burst at 30, so the higher rate refills it faster rather than letting
more through at once, and code checks are not behind the CAPTCHA.

### Supabase Auth SMS

Supabase Auth texts no one itself either: its Send SMS hook posts each code to
`POST /hooks/supabase/send-sms`, verified the same way with `SUPABASE_AUTH_SMS_HOOK_SECRET`, a
secret of its own, and the route hands the code to the SMS Worker's `sendSignInCode` over the
`SMS` binding ([SMS Worker](sms.md)). Supabase holds no Twilio credentials. The payload's
`sms.phone` (else `user.phone`) is E.164 without the `+`, which the route adds.

Supabase cannot have phone sign-in on and signup by phone off: `[auth.sms] enable_signup` is the
switch for phone sign-in as a whole, and `/otp` creates an account for any unknown number. The
route therefore texts only an account whose `app_metadata` has `participant: true`, which only
the API, with the secret key, can write when it creates or reuses an account for an invitation;
any other answers `403`, so a stranger's number costs nothing. It answers `503` while the secret
or the `SMS` binding is missing and `500` when the Worker fails.

Declared in `supabase/config.toml` and pushed by CI: phone sign-in on, phone confirmation on, one
code per number per minute, the hook, and a cap of 200 SMS an hour for the project. Two
settings the file cannot hold are set by the configuration job through the Management API after
the push: the code's expiry, 10 minutes (`sms_otp_exp`, which `SMS_OTP_EXPIRY_MINUTES` in the
auth-hooks module repeats to the reader), and the cap of 300 auth emails an hour
(`rate_limit_email_sent`, which `config push` declares unmanaged). Locally the
code works 100 minutes, which the CLI fixes. Nothing has to be clicked in the dashboard. After
the first deployment, check that **Authentication → Sign In / Providers → Phone** is on with the
Send SMS hook as its provider and phone confirmations on; if the push is refused for want of an
SMS provider, switch the phone provider on there once with the hook selected and re-run the job.

The hook itself, the password rules, and closed signup are declared in `supabase/config.toml`
and applied to the hosted project by CI; see [CI/CD](ci-cd.md).

### Supabase Auth limit alerts

A request Supabase refuses at a limit never reaches the hooks, and the portal shows it as a code
on its way (the app as a wait-and-retry message), so the API learns of it from two sides and posts to the alerts channel
(`DISCORD_ALERTS_WEBHOOK`, see [Improvement copies and alerts](#improvement-copies-and-alerts)),
at most once an hour per kind, counted in `auth_limit_hours` (#517):

- **Near a cap (🟡).** Each signed call of either hook is counted, whatever it answers, since
  Supabase takes it from the hourly cap before calling. At 240 emails or 160 SMS in a clock hour,
  80 % of the caps (`AUTH_EMAILS_PER_HOUR` and `AUTH_SMS_PER_HOUR` in the auth-limits module,
  which must match `[auth.rate_limit]`), it posts a warning.
- **A hook not sending (🔴).** A hook answering 5xx, or 400 or 422 to a signed call (a payload it no
  longer understands), posts on the first of the hour; a 403 is a refusal the hook means.

Each message says what to do: where to raise a cap (and that the deploy puts the old one back
unless `config.toml`, the deploy workflow and the module's constants change with it), which
per-IP bucket a page filled, or which logs to read.

- **A refusal (🔴).** `POST /auth-limits/refusals`, public and exempt from the client contract, takes
  `{ limit, surface }` from the app's and the portal's sign-in, registration, reset, second-factor
  and code pages: `email` or `sms` when Supabase answers `over_email_send_rate_limit` or
  `over_sms_send_rate_limit` with its cap's message ("rate limit exceeded"; the same codes with "you
  can only request this after" are one account's minute between codes, not reported), `requests`
  on `over_request_rate_limit`, which Supabase counts per IP address. It answers `204` and posts on the first report of the hour for
  that limit, naming the page. Both fields are closed lists, so an anonymous caller can put no text
  in the channel, and a forged report costs at most one false alert an hour per limit.

## Source layout

```text
src/
  index.ts             the Worker: the app's fetch, the consumers of the regeneration and import queues, and the cron
  app.ts               cross-cutting: headers, CORS, module mounting, OpenAPI document, errors
  router.ts            createRouter(): an OpenAPIHono with the shared validation error hook
  lib/                 auth, db, admin-db, tokens, turnstile, env, errors, membership, participant, shared OpenAPI pieces
  modules/<domain>/    routes.ts (OpenAPI route definitions), handlers.ts, index.ts (router), tests
```

Each domain module exports one router built with `createRouter()` and registers its own
routes and handlers; `app.ts` mounts it with `app.route('/', …)`, which also merges its OpenAPI
definitions. Add a new domain by adding a folder under `modules` and one mount line. The [OpenAPI/Orval pipeline](api-client.md)
generates the SPA’s TanStack Query client used by the dashboard to call `/me`.

## Errors and CORS

All responses use `Cache-Control: no-store`. Errors share `{ "error": "…", "message": "…" }`,
with an optional `reason` where one status covers cases the client words differently:

| Status | Error                 | Meaning                                                                                                                                                                                              |
| ------ | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `validation_error`    | Invalid body or query; `issues` lists field paths and messages.                                                                                                                                      |
| `401`  | `unauthorized`        | Missing, invalid, expired, or rejected bearer token; anonymous users are rejected too.                                                                                                               |
| `403`  | `forbidden`           | No organization membership, not an owner where one is required, a read-only organization (`reason: read_only`), or the database policy rejected the write.                                           |
| `404`  | `not_found`           | No matching route, no company registered with the CUI, or no such client, employee, workplace, or responsible person.                                                                                |
| `409`  | `conflict`            | Duplicate CUI, CNP, or employee number, an employee added to an archived client, an invitation conflict, or a page built for someone other than whom the admin acts as (`reason: identity_changed`). |
| `422`  | `unprocessable`       | A well-formed request the data refuses, such as a signer who cannot sign the slot.                                                                                                                   |
| `503`  | `service_unavailable` | Missing/invalid Supabase configuration, timeout, rate limit, or authentication service failure.                                                                                                      |
| `500`  | `internal_error`      | Unexpected API failure.                                                                                                                                                                              |
| `426`  | `client_outdated`     | The `X-Client-Contract` header names another fingerprint than this build's for that client, or an unknown client.                                                                                    |

### The client contract

The app and the portal send `X-Client-Contract: app:<fingerprint>` or `portal:<fingerprint>` on
every request ([ADR 040](architecture/adr-040-client-contract-and-reload-prompts.md)). A
middleware in `app.ts`, after CORS and before authentication and every handler, compares it with
`clientContractFingerprints` of `@ssm-usor/contracts`, which `pnpm generate:api` writes from
the generated clients, and answers `426` `client_outdated` when it differs or names another
client, so a refused write changed nothing. For now a request without the header passes; the
release after refuses it (`missingContractPasses` in `src/lib/client-contract.ts`). An OPTIONS
preflight is never checked, nor the routes no client of ours calls, listed in
`contractExemptPaths` beside the check: `/health`, `/billing/stripe-webhook`, the
`/hooks/supabase/…` hooks, `/waitlist` and `/waitlist/confirm`, `/files/download` (opened by the
browser as a link), `/auth-limits/refusals` (a plain fetch from the sign-in pages, which an
outdated page must still be able to send), `/openapi.json` and `/docs`. A new route is checked unless it is added there.
The `Admin` entrypoint (ADR 038) is not checked.

Upstream error details are not returned to callers; database failures are logged by context
and code only, and a broken unique, foreign key, check or not-null constraint also by its name,
which quotes no values. Authentication failures include `WWW-Authenticate: Bearer`.

Every response carries `Server-Timing`: `total` for the whole request, and `auth` and
`membership` for the token and membership checks that run before a handler, or
`participations` for the portal's. What is left of
`total` is the handler, which is mostly its database reads. The browser's network tab shows the
values under a request's timing.

`CORS_ORIGINS` is a comma-separated list of exact browser origins for every route except
`/waitlist`, which allows only `MARKETING_ORIGIN`. Production allows the app and the portal,
`https://app.ssmusor.ro` and `https://portal.ssmusor.ro`; `.dev.vars` allows the local Vite
origins of both, ports 5173 and 5174, instead. `PORTAL_ORIGIN` is the portal's address that
participant invitations link to, `https://portal.ssmusor.ro` in `wrangler.jsonc` and
`http://localhost:5174` locally. OPTIONS preflight
does not require authentication and allows GET, POST, PATCH, and DELETE requests with Authorization, Content-Type, X-Client-Contract and X-Acting-As headers.
Cookie credentials are not enabled. CORS controls browser access to responses; bearer
authentication still applies independently, including to non-browser clients.

## Deployment and verification

`apps/api/wrangler.jsonc` declares the `ssm-usor-api` Worker at `api.ssmusor.ro`, its
production origins, and the service bindings to `ssm-usor-mail` and `ssm-usor-sms`, which therefore deploy first. The **CI** workflow supplies the public Supabase bindings and deploys
and checks the API when its inputs change on `main`. If the SPA also changed, its deployment
waits for the API checks; otherwise the SPA is left untouched. `.dev.vars` is local only.
See the [application deployment guide](app-deployment.md) for GitHub configuration and release steps.

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm --filter @ssm-usor/api deploy:dry-run
```

API tests exercise Hono and the real Supabase SDK with mocked HTTP responses: token forwarding,
identity isolation, response filtering, invalid credentials, anonymous users, configuration
errors, upstream failures, CORS, JSON errors, client listing and creation, membership checks,
PostgREST error mapping, and the ANAF lookup. They do not create Supabase users or rows;
policies are covered by the pgTAP tests in `supabase/tests`. The [development admin guide](development-admin.md) covers
the seed command and completed live login-to-API verification.
