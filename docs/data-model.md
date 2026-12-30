# Data model and tenancy

Status: implemented for organizations, memberships, profiles, invitations, onboarding, impersonations, clients, employees, participants, the facts documents print, generated documents, client files, and imports from documents  
Audience: engineering

The schema lives in checked-in SQL migrations under `supabase/migrations`, applied by the
Supabase CLI locally and from CI to the hosted project. There is no ORM. The Hono API reads
and writes through PostgREST with the caller's own access token, so the row-level security
(RLS) policies in the database are the authorization layer.

## Tenancy

An **organization** is one external SSM provider using the app: the paying customer. Every
Supabase auth user belongs to at most one organization through **organization_members**,
whose primary key is the user id. Roles are `owner` (administers the organization: team,
settings, archiving) and `specialist` (does the SSM work). `public.is_organization_owner()`
is true for an owner; inviting people is the first thing it guards.

Every business table carries an `organization_id`. Policies compare it with
`public.current_organization_id()`, which resolves the caller's **effective** user (see
impersonation) and returns that user's membership. `public.current_membership()` returns the
same information as one row for the API. Both helpers run as `security definer` so they can
read memberships regardless of the caller's own policies. `current_membership()` and the
portal's `current_participations()` also raise `SES01` when the token's session (`session_id`)
is gone from `auth.sessions`, by sign-out or a deleted account, or when the account is banned
or soft-deleted, which `public.session_is_active()` checks: the API checks tokens without
asking Supabase Auth, and answers that with `401`
([ADR 053](architecture/adr-053-local-token-check.md)). An impersonating admin's own session is
the one checked.

Roles and organizations are never stored in Supabase user metadata. The only claim the app
trusts is `app_metadata.role = 'admin'`, which only the Auth Admin API can set, and only on a
session that passed its second factor (`aal2`, [ADR 038](architecture/adr-038-admin-area.md)).

A user without a membership can sign in but sees nothing, and the API answers `403 forbidden`.
Organizations are created by the seed, and by onboarding
([ADR 004](architecture/adr-004-registration-and-onboarding.md)):
`create_organization(name, owner name, terms version, accepts special clauses)` lets a signed-in account with a
confirmed email and no membership create its organization, become its `owner`, name itself,
and record the accepted terms, on the organization (`terms_version`, `terms_accepted_at`,
`terms_accepted_by`) and on the profile, in one transaction. The express acceptance of the
Terms' standard clauses (ADR 029) is required (`22023` without it) and kept as
`special_clauses_accepted_at` on the organization; organizations created before it have null. It refuses an account that
already belongs to an organization (`ORG01`). `my_open_invitations()` lists the open
invitations sent to the caller's confirmed address, without tokens, so onboarding can point
them out first. Memberships come from the seed and from
accepted invitations; no policy lets a signed-in user write `organization_members`. An owner
changes a role with `change_organization_member_role(user, role)` and removes a member with
`remove_organization_member(user)`. Both lock the organization's memberships before checking
the caller, and refuse the caller's own membership (`MEM01`), so an organization always
keeps an owner. Removal deletes the membership only.

## Subscriptions and access

`subscriptions` holds one row per paying or trialing organization
([ADR 029](architecture/adr-029-billing-plans-and-trials.md)): the `plan` (`start`,
`profesional`, `enterprise`), the `status` (`trialing`, `active`, `past_due`, `canceled`), the
`trial_ends_at`, `access_until`, when full access ends, and `tester_allowances`, the tester
switch: a trial sends no SMS, except a tester's, which sends 300 signing codes a month with a hard
stop, and 1,500 import credits a month. An organization without a row has
full access indefinitely: the seeded ones, the end-to-end accounts and every organization
created before billing. Members read their own organization's row; nobody writes it through the
data API.

`create_organization` starts a 14-day `profesional` trial (`trialDays` in the contracts; trials started before 2026-11-14 kept their 30 days). `extend_trial(owner email, until, reason, actor, tester)`, for the secret key only, moves a trial's end later, or starts a trial for an
organization without a row and returns `started` to say so. It refuses an unknown owner
(`TRL01`), a subscription past its trial (`TRL02`), an end in the past (`TRL03`), an end not
later than the current one (`TRL04`), an email that matches more than one owner (`TRL05`), and a
missing reason or actor (`22023`). Every change is written to `subscription_changes` (`source`,
`change`, `reason`, `details` with the actor), which no signed-in user reads; Stripe event rows
with `details.stripe_event` are unique per `(organization_id, change, details.stripe_event, coalesce(details.stripe_invoice, ''))`. Only an `active`
subscription may have no `access_until`, so a cancelled or failing one always has an end.

`access_at(access_until)` answers `full` before that moment, or when there is none, and
`read_only` after it. `current_membership()` and `current_participations()` carry the result as
`access`, so the API checks it on every request without another call. Read-only is enforced
by the API, not by policies.

Once a plan is chosen, the row also carries Stripe's side: `stripe_account` (the account the
customer lives in, which a move from the PFA to an SRL may change), `stripe_customer_id`,
`stripe_subscription_id` (unique), `billing_interval` (`month` or `year`), `price_version` (the
catalogue version of its prices, such as `v2`), `employee_step` (the employees the plan's price
covers, one of the plan's steps; required once a plan is chosen, except on Enterprise),
`invoice_email`, where Oblio sends the invoices instead of
the owner, `current_period_end`, `billing_anchor_at` (Stripe's billing cycle anchor, the day the
SMS month starts on), `first_paid_at` (the first invoice with an amount, which ends the hard stop
on signing codes of a plan chosen during the trial). `sms_cap_factor`, the safety cap the
extras' ceiling replaced, is dropped by `20261117200000_usage_extras`. A trial with no plan chosen has no step and
no Stripe subscription; a trial with a plan chosen carries all of Stripe's side, and a trial whose
plan was cancelled keeps its customer. A Stripe customer needs its
account, and a Stripe subscription its customer, interval and price version. Members read every
column but `invoice_email`, `stripe_customer_id` and `stripe_account`, which are the owner's and
reach them through the API. The plans, prices
and Stripe lookup keys themselves live in the plan catalogue in `packages/contracts`, not in the
database.

`sms_sends` logs every SMS the API sends ([ADR 029](architecture/adr-029-billing-plans-and-trials.md),
"Limits and usage"): the organization, the `kind` (`participant_invitation`, `sign_in_code`,
`signing_code`, `signature_request`), whether it is `counted` (signing codes only), whether it is
`overage` (past the allowance, billed), the month it fell in (`period_start`, `period_end`), the
provider's id, `sent_at` (null while the message is on its way) and `reported_at`, when its meter
event went to Stripe. No phone number is kept. `claim_sms_send(organization, kind, month,
allowance, extra_cents)` decides and records a send under a lock per organization, so two codes
asked for at once cannot both take the last one: below the allowance plus the codes granted by
hand it records a send; past it, while `extra_cents` is given (extras may apply) and the owner's
SMS ceiling in `usage_extras` covers one more extra code, a billed one (`overage`); otherwise it
answers `sms_allowance_reached` (no ceiling) or `sms_ceiling_reached` and records nothing. The
ceiling counts the month's extra codes, not all codes, so an allowance raised mid-month never
lets the extras past it.
`sms_period_usage(organization, month)` answers the counts. `sms_code_grants` holds the codes
added by hand to a month (codes, reason, actor), written by `grant_signing_codes`, which also logs
`signing_codes_granted` in `subscription_changes`. `usage_notices` records which usage warning
(`sms_80`, `sms_100`, and the extras' `sms_extra80`, `sms_extra100`, `credits_extra80`,
`credits_extra100`) went to an organization in which month, once each. All four are the secret
key's alone.

`usage_extras` ([ADR 029, amendment of 2026-11-14](architecture/adr-029-billing-plans-and-trials.md#amendment-2026-11-14-extras-with-a-monthly-ceiling))
holds the extras an owner turned on, one row per `(organization, kind)`, `kind` `sms` or
`credits`, with `ceiling_cents`, whole euro from 1 € to 500 € a month by a check; no row is off.
`credit_entries.extra_credits` is an entry's part drawn from blocks, as `gift_credits` is its part
from the welcome credits, so the month's balance never holds a block's credits.
`credit_extra_blocks` holds every block of 100 AI credits bought past the month's and the welcome
credits: the organization, the month, its `number` in the month (unique, so two charges cannot buy
the same block) and `reported_at`, when its meter event went to Stripe; its id is the event's
identifier. Both are the secret key's alone; the API writes the ceilings for the owner in person
and turns them off when the subscription ends.

`credit_entries` is the ledger of import credits ([ADR 030](architecture/adr-030-import-from-documents.md),
"Usage is counted in credits"; `20261102110000_import_credits`): the organization, the `kind`
(`import_start`, an import's known part; `import_pages`, an employee import's pages settled on
the extractor's count; `scanned_page`; `refund`; `grant`; `gift`; and, since
`20261102130100_import_library_parts`, `library_part`, one reading of an import's own
instructions or risk evaluations, and `library_part_refund`, its credits given back; and, since
`20261112100000_safety_sheet_credit_kinds`, `safety_sheet`, one reading of a safety data sheet in
the substance dialog, and `safety_sheet_refund`, its credits given back, both with no import, by
a check, [ADR 030, amendment of 2026-11-11](architecture/adr-030-import-from-documents.md#amendment-2026-11-11-a-reading-outside-an-import)), `credits` (negative for what
an import used, positive for what is given back or added), `gift_credits`, the part of it taken
from or added to the welcome gift, the `import_id`, `import_file_id` and `page` it concerns (set
null when the import is deleted: the credits stay used), a unique `key` per import step,
scanned page, refund or gift, so a step delivered twice is counted once, the `reason` and
`actor` a grant needs, and the `import_part` a `library_part` entry or its refund is for (null
for every other kind, by a check). A charge is never below what the floor allows: a scanned page found past
150 below zero is recorded at nothing. `credit_periods` holds each month that saw a charge or a
grant, by `(organization, period_start)`: its `period_end`, the largest `allowance` it had (a
downgrade at the renewal would otherwise hide it) and the `shortfall` carried in from the month
before, fixed when the month opens, at most 150. The allowance itself is computed by the API from
the plan, which passes the months in. `credit_balance` and `credit_period_counts` also answer
`extra`, 100 credits for each block bought in the month, and `credit_balance` `extra_left`, what
they still hold, apart from the month's balance; `charge_credits(…, p_block_cents)` uses what the
blocks hold once the month's and the welcome credits are used, then buys blocks under the same lock
for what the charge still needs, while the owner's credits ceiling covers them (never for a
balance already below zero), and answers `extra_blocks`, how many it bought.

`credit_balance(organization, month, allowance, month before, its allowance)` answers the month's
`granted`, `used` (charges net of refunds, the gift's part left out), `shortfall`, `balance` and
`gift_left`; `charge_credits(…)` charges under a lock per organization, the month's credits
first, then the gift, then below zero down to 150, and with `p_require` refuses, recording
nothing, unless the balance and the gift cover it all; a key already recorded answers what it
charged, and an import already refunded is charged nothing more; a `library_part` charge names
its `p_import_part`. `give_back_import_credits`
returns an employee import's pages it did not have, to the gift first. `refund_import_credits`
gives back once everything an import was charged; the trigger `imports_refund_credits` runs it
when an import fails from any status but `ready` (left after its reading), or is abandoned while
uploading. `grant_credits` adds credits to a month and logs `credits_granted`;
`grant_welcome_gift(organization, credits)` brings the gift up to the plan's once and logs
`welcome_gift`. The migration granted the gift to the organizations already paying. Both tables
and every function are the secret key's alone.

`stripe_events` records every webhook event by its Stripe id (`type`, `received_at`,
`attempted_at`, `attempts`, `processed_at`, `alerted_at`, `given_up_at`, and the `error` of a
failed attempt), so an event delivered twice is handled once. `claim_stripe_event(id, type,
lease_seconds)` atomically claims a new event (`new`), reclaims a failed or expired-lease event
(`retry`), or reports an already handled (`done`) or active in-flight (`in_progress`) delivery; a
failure clears `attempted_at` so Stripe's retry proceeds at once. `alerted_at` is stamped once
Discord accepts the stuck-event alert from the hourly retry job, keeping the alert from repeating
every hour. `given_up_at` stops hourly retries without marking the event processed, set
automatically on Stripe `404 resource_missing` or by an operator before handling an event
manually. Nobody reads, writes or executes them but the secret key.

`billing_invoices` holds one row per document Oblio issued for a Stripe payment, keyed by the
Stripe invoice (for a storno, by the Stripe refund it reverses, with `storno_of` pointing at the
original): the `stripe_account` that issued it, its `kind` (`invoice` in production, `proforma`
on non-prod), `amount_cents` with VAT in `currency` (negative for a storno), and the Oblio
`oblio_series`, `oblio_number` and `oblio_link`, set together with `issued_at` once Oblio has
issued it. `subtotal_cents` is the amount without VAT the document prints, written with them: the
lines as sent, a line sent with its VAT counting the value Oblio splits from it (ADR 029). A storno
takes its original's, negated; it is null before issue and on invoices issued before it was kept,
until `pnpm invoice-subtotals:backfill` fills them. `pdf_path` is our copy of Oblio's PDF in the private `billing-invoices` bucket
(`<organization id>/<series>-<number>.pdf`), downloaded once after issue; the bucket has no
policies, so the file is reachable only through the API's signed link. Only the owner reads
the organization's rows, as the invoices are the owner's (ADR 029); only the secret key writes.

## Platform admins and impersonation

`public.is_platform_admin()` is true for a JWT whose `app_metadata.role` is `admin` and whose
`aal` is `aal2`, a session that passed its second factor
([ADR 038](architecture/adr-038-admin-area.md)): with the password alone an admin starts, ends
and reads no impersonation, and `effective_user_id()` ignores an active one. Platform
admins have no blanket bypass. To reproduce a customer's problem they **impersonate** a user:
an `impersonations` row (admin, target, reason, `expires_at`, `ended_at`) makes
`public.effective_user_id()` return the target while the row is active, so every policy
automatically scopes to the target's organization and role. Rows are kept after ending as an
audit trail, and a partial unique index allows one active impersonation per admin.

Writes made during an impersonation carry the target's organization but the admin's real user
id in `created_by`. The admin starts and ends one in the admin app, and ends it from the member
app too ([admin app](admin.md), [API](api.md#admin-routes)), always with his own token.

The admin acts as the member to reproduce their problem, never in their name towards others: the
API refuses him signing (a signing session of his own or its code) and every email or SMS to
another person, such as an invitation, a portal invitation, a signing code or a contract sent to
a client ([API](api.md#impersonation-refusals)). He keeps reading, editing, generating and
issuing documents, importing and archiving. A training he saves issues its signature requests
as the member's save would, and tells no signer. A document generated during an impersonation is
the member's: its specialist and preparer are the member's profile, and an import he started
names the member as its trainer, found from the impersonation that was active when it was
created and only while the member belongs to the import's organization; `created_by` and
`issued_by` still record the admin. A signature request names only an
account of the organization or a participant of the client as signer, so never the admin in a
member's organization, unless he is a member of it in his own right.

Every impersonation has a reason, as the data processing agreement promises support access is
logged with one: `impersonations_reason_given` refuses a null reason or one of whitespace only,
for every writer (`20261112130100_impersonation_end_and_reason`). It is not validated, so a row
written before it stays, and Postgres checks it on every later update of a row, so the same
migration first ends every open row without a reason, which could otherwise never be ended. Its target must be a member of an
organization: `impersonations_target_is_member`, a trigger after the row is written, raises
`IMS02` otherwise, so a portal participant without a membership is never impersonated, and a
caller the policies already refuse learns nothing about who is a member.

`start_impersonation(target_user_id, reason)` is the admin's one call for starting or switching:
a security invoker function, so it runs under his token's policies and ADR 033 names him, that
ends his open impersonation (an expired one never ended included, since the partial unique
index counts it) and inserts the new one in one transaction. A refused start leaves the open one
as it was. Ending one alone is an update of `ended_at` on his open row. The trigger stamps the
end, `least(now(), expires_at)`: a row closed after its expiry, by a later start or an end, ended
at its expiry, and the audit log records no `impersonation_ended` for it, since natural expiry
writes no event ([ADR 033](architecture/adr-033-audit-log.md)); one ended before its expiry
ends now and records the event. So `ended_at - started_at` never exceeds two hours.

`current_impersonation()` returns the caller's impersonation in force now, by the database's
clock, the one `effective_user_id()` acts on, or no row: a security invoker function, so the
policies show only an admin's own rows past the second factor. The API reads it for `GET /me`,
the admin app's active impersonation and the check that a page was built for whom the admin
acts as.

Two functions only the secret key may run read across organizations for the admin area:
`admin_list_members(search, limit, offset)` lists every organization member with their email
and last sign-in from `auth.users`, their name, their organization and role, the organization's
subscription plan and status when it has one, and the total of the filtered list, ordered by
organization name, then name or email. `search` matches the email, the name or the
organization's name, ignoring case and diacritics; null or blank lists everyone.
`admin_accounts(user_ids)` names the accounts an admin impersonated: email, name, and the
organization and role while they still have a membership.

The row is the record of the impersonation, so the admin writes it once and then only ends it
([ADR 033](architecture/adr-033-audit-log.md)): `authenticated` inserts only `admin_user_id`,
`target_user_id`, `reason` and `expires_at`, so `started_at` is always `now()`, and updates only
`ended_at`, which a trigger stamps with the moment of ending; an ended row is not changed again
(`IMS01`), and nothing is deleted. `impersonations_expiry_within_two_hours` holds `expires_at` to
at most two hours after `started_at`, the column's default, for every writer.

## Audit log

`audit.events` records who wrote what in the tables that hold personal data or legally binding
records ([ADR 033](architecture/adr-033-audit-log.md)): one event per row inserted, updated or
deleted, with the table, the row's key, its organization, the names of the changed columns
(`changed_columns`; the filled ones on an insert, none on a delete), and for a few columns per
table that say nothing about a person, such as a state, a role or a stage, the `[old, new]`
values in `details`. Never the value of a personal field: the event says `cnp` changed, not what
it was. ADR 033 lists the audited tables and the kept columns, and why the others are left out.

| Column                  | Notes                                                                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action`                | `insert`, `update`, `delete`, or a named event: `impersonation_started`, `impersonation_ended`, `client_deleted`, `import_copy_opened`, `import_copy_file_opened`, `legal_change_resolved`, `legal_act_verified`. |
| `actor_id`              | The account that acted: `auth.uid()` on a user's token; on the secret key, the account the API names in `x-audit-actor`; null for the service or SQL.                                                             |
| `impersonating_user_id` | The member the actor was acting as during an impersonation.                                                                                                                                                       |
| `source`                | `user`, `api` (secret key with an actor), `service` (secret key without one) or `database`.                                                                                                                       |
| `transaction_id`        | Groups the events of one request.                                                                                                                                                                                 |

`audit.record_changes()` runs as three statement-level triggers (`audit_insert`, `audit_update`,
`audit_delete`) per audited table, with transition tables, so a bulk statement writes its events
in one insert. The header is believed only when the request's `role` is `service_role`, which
only the secret key reaches; a user's token sending it is recorded as the user. The schema is not
exposed by PostgREST and no API role has a privilege on it; support reads it with SQL. Events
are never changed or deleted: `AUD01` on any update, delete or truncate, whoever runs it.
`delete_archived_client` records one `client_deleted` event naming the client, and sets
`audit.suppressed` for its own transaction so the rows it deletes record nothing. How long
events are kept is not decided, and nothing deletes them.

**Admin events** ([ADR 038](architecture/adr-038-admin-area.md), `20261105100000_admin_imports`) record what the platform admin
does in the admin area. No API role can write `audit.events`, so the API records them through
`record_admin_event(action, table_name, row_id, organization_id, details default null)`, a security
definer function only the secret key can execute, which returns the event's id. The actor is the
account the API names in `x-audit-actor`, believed only on a service-role request as above, and it
must hold the admin claim (`raw_app_meta_data.role = 'admin'`) and, as the API says in
`x-audit-aal: aal2` (`20261105120000_platform_admin_second_factor`), have passed its second
factor; otherwise `AUD02`, and an action
that is not an admin event is `22023`. The event's `source` is `api` and `impersonating_user_id`
null, even while the admin has an impersonation open: he acts as himself.

| Action                    | When                                                                                                                    | `table_name`, `row_id`                                | `details`             |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------- |
| `import_copy_opened`      | The admin opens an import whose improvement copy is kept ([ADR 037](architecture/adr-037-import-quality-and-alerts.md)) | `import_copies`, the import's own copy, else a part's | `{ import_id }`       |
| `import_copy_file_opened` | The admin is handed a link to one file of a copy                                                                        | `import_copies`, the copy holding the file            | `{ import_id, path }` |

`organization_id` is the import's organization. `admin_list_imports(kind, status, reported,
has_copy, limit, offset)`, for the secret key only, is the admin area's list of every import: the
`imports` rows and, for an import whose row the clean-up deleted, its `import_copies` alone
(`row_deleted`, no kind or status, `ended_at` when its copy's 12 months began, listed at the copy's
`written_at`), newest first, each with its organization's name, the latest report of the import or
its parts, its own copy's times with `copy_completed_at`, the count of its parts' kept copies and
of those not completed (`incomplete_part_copies`), and the filtered list's `total`. `status` is an import status or `row_deleted`; `has_copy` keeps the imports with a copy
not removed.

## Clients

`clients` stores the client companies of an organization, and its leads (ADR 007):

| Column                                           | Notes                                                                                                                                                                |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legal_name`                                     | Required.                                                                                                                                                            |
| `cui`                                            | Required, digits only, unique per organization; checksum validated by the API.                                                                                       |
| `vat_payer`                                      | The `RO` prefix is not stored; it is represented by this flag.                                                                                                       |
| `caen_code`                                      | Four digits, leading zeros preserved (CAEN Rev. 3).                                                                                                                  |
| `trade_register_number`                          | As issued (`J40/1234/2020` or the newer `J2024…` format).                                                                                                            |
| `county_code`, `locality`, `address_line`        | Registered office; the county uses the vehicle registration code.                                                                                                    |
| `legal_representative_name`                      | Name only for now.                                                                                                                                                   |
| `declared_employee_count`                        | Headcount a lead declares before it has an employee list. A client goes by `current_employee_count(clients)`, a computed field over its current employees (ADR 010). |
| `stage`                                          | `lead` or `client`, the default. Only promotion changes it, and only one way.                                                                                        |
| `contact_name`, `contact_email`, `contact_phone` | The person the organization talks to, often not the legal representative.                                                                                            |
| `promoted_at`, `promoted_by`                     | Written by the trigger at promotion, never by hand; null for a lead.                                                                                                 |
| `archived_at`                                    | Soft delete. There is no delete policy.                                                                                                                              |

The list of clients reads the view `client_list`: the columns of `clients` the list shows, and
what each client still needs, every count one grouped read: `current_employee_count`,
`documentation_generated_type_keys` (type keys of the occupational safety set that have a
revision), `documentation_issued_count` (documents of that set with an issued revision, the
sort of `sort=documentation`), `documentation_last_generated_at` (the newest
`document_generations.created_at` of that set), the same three for the fire-safety set
(`fire_safety_generated_type_keys`, `fire_safety_issued_count`, the sort of
`sort=fireSafetyDocumentation`, and `fire_safety_last_generated_at`), and `client_since`
(`coalesce(promoted_at, created_at)`). The contract is `other`, so it counts in neither set.
A dated document counts only for the current calendar year in Romania (ADR 020): a report of
an earlier year neither stands for this year's nor counts as issued.
The view is `security_invoker`, so each table inside answers to the caller's policies, and
only `authenticated` selects from it. These were computed fields of `clients` at first, one
query per client per column, which made the list slow; `current_employee_count(clients)`
remains for the read of a single client and for the documents.

The list of leads reads the view `lead_list`, also `security_invoker`: the leads with the same
columns and `search_text`, and where each one's service contract stands, from one grouped read
of its document, revisions, sends and signed copy. `service_contract_state` is the enum
`service_contract_state` (`none`, `draft`, `issued`, `sent`, `received`, `signed`, declared in
the order the list sorts them); sent and signed count only for the issued revision. Beside it
are `service_contract_state_at` (issued, last sent, copy uploaded, copy confirmed; null for none
and a draft) and `service_contract_return_expires_at` (the latest expiry among the issued
revision's sends, null once a copy came back). A specialist reads no lead, and the contract's
documents are an owner's.

Every member corrects a client's data, and only an owner archives or restores one: the update
policy covers the row, so the trigger `clients_protect_archiving` checks the role for a change
of `archived_at` (`42501` otherwise). A caller without a user, which is the secret key of seeds
and maintenance, is let through. Archiving touches nothing under the client: employees, job
positions and documents keep their own state, which is what makes restoring one column set
back to null. An archived client keeps its CUI, so the same company cannot be added twice.

An archived client is read-only. Triggers on `employees`, `job_positions`,
`client_workplaces`, `client_responsible_persons`, `client_documents`, `document_revisions`
and `client_files` refuse every insert, update and delete under it with the code `CLA01`, and the client's own row
takes only the restore. They are triggers because an update policy that fails matches no row,
which the API would report as "not found" for a row the caller can read; and because issuing
a revision runs as its function's owner, past the policies. `is_draft_document_path` and
`is_writable_client_file_path` ask for an active client too, so the files follow. The secret key passes. Recording a leaver of an
archived client used to be allowed; with restoring one click away it no longer is.

`delete_archived_client(organization, client)` deletes an archived client outright with every row
under it, for testing an import with the same company again, which the archived client's CUI
would refuse (`IMP04`). Only the secret key runs it, since the API decides who may (anyone outside
production, a platform admin in production); a member who could call it through PostgREST would
skip that rule. It refuses a client the organization does not have (`P0002`) and an active one
(`CLA02`), and deletes, children first: the signatures of trainings, test sheets and agreements,
signed sheets and their rows, signature requests, test sheets, results and attempts with their
keys, training records and trainings, invitations and participants (their signing sessions with
them), signing agreements; the documents' sends, signed copies and revisions, the documents and
their generations, regeneration items; risk zones with their links, prevention measures, risk factors and evaluations, the
positions' equipment and instructions; the client's imports with their files and its client files;
responsible persons, employees, the fire-safety rows (buildings, equipment, installations,
maintenance items, substances, `client_fire_safety`), job positions, workplaces, owner notes,
service contracts, and the client. The guards that keep evidence for good
(`training_signatures_written_once`, `agreement_signatures_written_once`,
`work_accident_statement_signatures_written_once`, `test_sheet_signatures_written_once`,
`test_sheets_kept`, `test_attempts_frozen`, `test_results_protect_from_attempt`,
`employee_signing_agreements_retain_recorded`, and those of the work accident cases, their evidence
and their sendings) skip the rows of the client being deleted: the function names it in
`private.deleting_client` for its own transaction, and `private.is_client_being_deleted(client_id)`
in the triggers' `when` answers true for that client alone, and never in a member's or anon's
request. No trigger is disabled with `alter table`, whose lock would hold up every organization's
writes to those tables until the deletion ends. The foreign keys stay on, so a table it forgets
fails the call. It
returns the objects to remove as `(bucket, paths)`, one row per bucket: those its rows name, and every object under the
client's prefixes (`<organization>/<client>/` in `documents` and `client-files`,
`<organization>/signed-sheets/<client>/`, `<organization>/test-sheets/<client>/` and
`<organization>/signing-agreements/<client>/` in `documents`, with `signed-sheets/<client>/`,
`test-sheets/<client>/` and `signing-agreements/<client>/` for the evidence stored before it moved
under the organization, `<organization>/<import>/` in `imports`), since a sheet's earlier versions are kept
and no row names them. The objects themselves are the API's to remove, through Storage.

### Leads

A lead is a row of `clients` with `stage = 'lead'`: a company the organization hopes to serve.
It shares the table so that the service contract drafted for it is already the client's
document on the day of promotion. Only owners see one. The select, insert and update policies
of `clients` ask for `stage = 'client'` or `is_organization_owner()`, so a filter forgotten in
the API shows an owner too much and never shows a specialist a lead. The CUI stays unique
across both stages: a specialist who enters a lead's CUI is refused by the index, and cannot
see the holder.

`clients_protect_stage` lets an owner change `lead` to `client` (`42501` for anyone else),
stamps `promoted_at` and `promoted_by`, keeps both as they were on every other update, and
refuses the way back with `CLL02`. An archived lead is restored before it is promoted, since
an archived row takes only the restore.

Nothing of the safety work starts under a lead, which the team could not see: insert triggers
on `employees`, `job_positions`, `client_workplaces`, `client_responsible_persons` and
`client_documents` refuse with `CLL01`. They do not let the secret key through. The documents
trigger is where the service contract will be let in. A lead has client files, for owners only
(below).

`client_owner_notes` holds one free text per client, up to 5000 characters, with who last
wrote it. It is its own table because a policy hides rows and not columns, and the whole team
reads a client's row once it is promoted: the notes may hold prices and a negotiation, so
they stay the owners' afterwards too. Owners read, insert and update; nobody deletes; the
archived-client trigger applies.

Deferred on purpose: service status and contract period, financial data, several contacts as
their own table, and specialist assignment.

## What the documents print

A client's SSM documentation ([ADR 005](architecture/adr-005-document-generation.md)) names
the provider, the client's representative, its workplaces, the people it designates by
decision, and its training schedule. These facts outlast one generation, so they are stored
once. Descriptive fields are optional in the database: the generation form reports what is missing
and refuses to generate until it is filled in. Honorifics are not stored; documents print
the name and the role.

**The provider.** `organizations.name` stays what the app shows. Documents print
`legal_name`, `cui`, `trade_register_number`, the registered office (`county_code`,
`locality`, `address_line`), and `legal_representative_name` with
`legal_representative_role`. Only an owner updates them, and column grants keep the name
and the accepted terms out of that update. A specialist's qualification, as printed
("Coordonator în materie de securitate și sănătate în muncă, evaluator autorizat"), is
`profiles.professional_title`, which each person writes for themselves;
`organization_member_list()` returns it.

**The client.** `legal_representative_role` ("Administrator") sits next to the name. The
training schedule that the first decision sets is on the client too, because the deadline
calendar will read the same columns:

| Column                                    | Notes                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `periodic_training_minutes`               | Duration of a periodic training: 60, 90 or 120.                          |
| `administrative_training_interval_months` | Technical and administrative staff and workplace managers, 1 to 12.      |
| `administrative_training_not_applicable`  | Not read since ADR 039; a category applies when it has posts.            |
| `worker_training_interval_months`         | Execution personnel, 1 to 6.                                             |
| `worker_training_not_applicable`          | Not read since ADR 039; a category applies when it has posts.            |
| `training_first_month`                    | A month with a training; the others follow by interval, around the year. |
| `training_day_from`, `training_day_to`    | The days of that month, for example 2 to 7; ordered by a check.          |
| `sensitive_groups_state`                  | `undecided`, `none` (declared without such workers) or `evaluated`.      |
| `risk_zones_state`                        | `undecided`, `none` (declared without risk zones) or `listed`.           |

**Workplaces.** `client_workplaces` holds the registered office and the points of work: a
name, `is_registered_office` (one per client, by a partial unique index), and an address.
Documents belong to the client, not to a workplace; they list the workplaces. A registered
office may be only an address, with no activity (`office_has_activity`, under the fire-safety
data below).

**Responsible persons.** `client_responsible_persons` holds the people the employer
designates by decision, with `roles` as an array of `workplace_manager` (gives the workplace
and periodic training), `first_aid`, `risk_evaluation_team`, and `imminent_danger`. One
person often holds every role, and the administrator is not always an employee, so the row
carries its own `full_name` and `job_title` and only optionally an `employee_id`, which a
composite foreign key ties to the same client. An employee appears once per client.

Both tables follow `employees`: a denormalized `organization_id` with a composite foreign
key to the client, the same three policies, new rows only for an active client, and
`archived_at` as the soft delete. The new address columns use the `county_code` domain;
`clients.county_code` keeps its own check with the same values.

### What a service contract prints about the provider

`organizations` also holds, all optional (ADR 007): `phone`; `iban`, without spaces and in
upper case, with a check of its shape (the API validates the check digits) and `bank_name`;
`authorization_certificate_number`, `_date` and `_issuer`, the _certificat de abilitare_;
`vat_payer`; `fire_safety_technician_name` and `_certificate`, as text, because that person
may not be a member. The name is also what the fire-safety set prints for the provider
(ADR 016). The owners' update policy covers them, and they are added to the list of
columns a member may write, which still leaves out `name` and the accepted terms.

`fire_safety_authorization` (2 to 200 characters, optional) is the inspectorate's
authorization of the provider to act as fire-safety technician under contract, Legea 307/2006
art. 12^2, as the provider writes it: "nr. 12 din 15.09.2026, ISU Cluj". One text, not a number,
a date and an issuer, while the form of the document the authorization methodology will issue is
unknown. Decision 5 of the fire-safety set prints it when set, and no readiness asks for it
([ADR 019](architecture/adr-019-fire-safety-stage-three.md)). It joins the columns a member may
write, under the same owners' update policy.

`risk_evaluator_name`, `risk_evaluator_title` (2 to 160 characters each) and
`risk_evaluator_certificate` (1 to 80), all optional, are the organization's risk evaluator
([ADR 015](architecture/adr-015-risk-assessment.md), amendment of 2026-10-22), text like the
technician because the person may not be a member. Decision 1.2 and the risk assessment name
them as the coordinator of the evaluation when the name and the title are set, the member who
generates otherwise; the API keeps the name and the title together. Added by
`20261022090000_organization_risk_evaluator`, under the same owners' update policy.

## Fire-safety data

Decided by [ADR 018](architecture/adr-018-fire-safety-means.md) and created by the migrations
`20261010100000_fire_safety_roles` and `20261010100100_fire_safety_data`; the smoking place is
[ADR 019](architecture/adr-019-fire-safety-stage-three.md)'s, created by
`20261010130000_fire_safety_smoking_place` with the organization's `fire_safety_authorization`.
`20261011090000_fire_safety_waste_kinds_length` lengthens a kind of waste and
`20261011090100_fire_safety_waste_collectors` adds who collects the waste, both amending ADR 018;
`20261011090200_fire_safety_third_parties` adds whether other firms work on the premises, amending
ADR 019. `20261012090000_workplace_kind` and `20261012100000_fire_substances` add the workplace
kind and the substances list of ADR 018's amendment of 2026-10-11,
`20261012110000_fire_maintenance_items` the free rows of its schedules, and
`20261012120000_fire_buildings` the building of a fixed-space workplace of
[ADR 020](architecture/adr-020-fire-safety-from-ten-employees.md).
The documents of the fire-safety set's second and third stages print these facts; the
occupational safety set reads none of them.

**The client's fire-safety facts.** `client_fire_safety` holds one row per client, keyed by
`client_id`, with the denormalized `organization_id` and a composite foreign key on
`(client_id, organization_id)` to `clients`. The row is created on the first save. Every column
but the keys and `waste_kinds` is nullable, so a card filled in halfway saves:

| Column                                    | Notes                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `periodic_training_hours`                 | 2 to 8: OMAI 712/2005 art. 21 asks two hours at least.                                                  |
| `administrative_training_interval_months` | 1 to 6, the range of art. 26.                                                                           |
| `worker_training_interval_months`         | 1 to 6.                                                                                                 |
| `training_first_month`                    | 1 to 12.                                                                                                |
| `training_day_from`, `training_day_to`    | 1 to 31, ordered by a check, the same shape as the occupational safety columns on `clients`.            |
| `smoking_policy`                          | `fire_smoking_policy`: `forbidden_everywhere` or `designated_places`; no default. Decision 4 prints it. |
| `smoking_place`                           | Where smoking is allowed, 2 to 240 characters; set only with `designated_places`, by a check.           |
| `waste_kinds`                             | A `text[]` of at most 12 entries of 2 to 240 characters each; `'{}'` by default.                        |
| `waste_contractor`                        | The firm that collects the waste, 2 to 160 characters.                                                  |
| `waste_collectors`                        | Who collects the waste at the client, 2 to 160 characters; null for the workers on duty.                |
| `has_third_parties`                       | Other firms work on the client's premises; `false` by default. Decision 9 then controls them.           |
| `substances_state`                        | `fire_substances_state`: `undecided`, the default, `none` or `listed`. See the substances list below.   |

The smoking place is optional even with `designated_places`: without it decision 4 says the
places are those marked "LOC PENTRU FUMAT". The API clears it whenever the card is saved with the
other policy or none, so switching to `forbidden_everywhere` drops the place rather than failing
the check, and switching back starts from an empty place.

This is the fire-safety training schedule, and it is not linked to the occupational safety one
on `clients`. While no row exists, which the API reports, the app opens the form on a starting
state: 2 hours, 6 months for both categories, the legal maximum (ADR 039), and `clients.training_first_month`,
`training_day_from` and `training_day_to` when they are set. Nothing else is copied:
`periodic_training_minutes` belongs to another law, and the occupational safety administrative
interval allows up to 12 months where OMAI 712/2005 allows 6. No fire-safety document reads the
columns of `clients`.

**Workplaces.** `client_workplaces` gains eight nullable columns, and from the amendment of
2026-10-11 a `kind`, `workplace_kind`: `fixed_space`, the default, or `mobile_site`, a
temporary or mobile site with no floor area and no annex 6 norm. A mobile site keeps an area
or a norm saved before it became one, and the fire-safety set neither asks for them nor prints
them; no check forbids them, so turning it back into a fixed space restores them. `activity` ("Gelaterie",
"Birouri", 2 to 160 characters) is printed by decision 8, the list of means and the posted
sheet. `floor_area_m2` (1 to 1,000,000) is the list's "Aria utilă". `extinguisher_norm` is
the row of OMAI 163/2007 annex 6 that applies, the list's "Norma de dotare", as
`fire_extinguisher_norm`: `administrative_300`, `commercial_200`, `residential_level`,
`mixed_300` or `other_150`, or `none` for a space the annex has no row for, such as a
workshop, which the list prints as "—". `assembly_point` (2 to 240) is printed by the posted sheet and
decision 8. `combustible_materials`, `ignition_sources` and `fire_risk_equipment` (2 to 600
each) are points I.1, I.2 and I.3 of the posted sheet, and `specific_measures` (2 to 600) is
its point I.5, printed empty when null. Point I.4, the general measures, is template text, the
same at every workplace, and is not stored. A unique index on `(id, client_id)` lets the
tables below, and a responsible person, point at a workplace of the same client.
The fire risk level is not stored: no document prints it.

**A registered office with no activity.** `office_has_activity` (ADR 041, migration
`20261111120000_registered_office_activity`), true by default, is the answer to "La sediul
social se desfășoară activitate": false for a registered office that is only an address, a
home or a hosted one. A check (`client_workplaces_activity_only_at_office`) keeps it true on a
point of work, which is archived instead. A client whose only active workplace is its registered
office cannot answer "no": a constraint trigger, deferred to the commit so that a transaction
writing several workplaces is judged on what it leaves, refuses an office answered "no" with no
other active workplace beside it, whichever write left it so (the answer, or archiving the last
point of work), with the code `WPL01`. The fire-safety set leaves such an office out wherever it
lists workplaces and readiness asks it for nothing; what it stores (the seven columns above, its
units, installations, free rows and building) is kept, neither listed by the API nor printed,
as a mobile site keeps an area, so answering "yes" again restores it. That no current employee
is assigned to it, and that no unit is added to it, is the API's to refuse; the database does
not.

From the area and the norm the app shows the orientative minimum of extinguishers,
`ceil(floor_area_m2 / divisor)` with 300, 200, 300 or 150 as the divisor and at least one; a
`residential_level` workplace has no divisor and the hint reads "cel puțin unul pe nivel". A
workplace with the norm `none` and a mobile site get no minimum, and the hint reads "fără normă
din anexa 6". It is never stored, never printed and never a reason to refuse generation.

**Responsible persons.** `responsible_person_role` gains `fire_safety_coordinator` and
`fire_intervention_leader`, seven roles in all, and the check on `roles` follows the list: from
one role up to its length, as the contracts' maximum already does. A person gains an
optional `workplace_id`, tied by a composite foreign key on `(workplace_id, client_id)` to
`client_workplaces (id, client_id)`, so it names a workplace of the same client or none. None
means every workplace: the posted sheet of a workplace prints the persons whose `workplace_id`
is that workplace or null. The head of the workplace is the existing `workplace_manager`.

**Equipment.** `fire_equipment` holds one row per unit, with `id`, `organization_id` and
`client_id` and the composite foreign key to `clients`, and a required `workplace_id` with the
composite foreign key to `client_workplaces`. Rows are deleted, not archived.

| Column                               | Notes                                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `kind`                               | `fire_equipment_kind`: `extinguisher`, `sand_box`, `fire_post`, `fire_blanket` or `other`.                                  |
| `agent`                              | `fire_extinguishing_agent`: `powder`, `co2`, `foam`, `water` or `clean_agent`. Set exactly for an extinguisher, by a check. |
| `capacity`                           | 1 to 250, in kilograms or litres. Set exactly for an extinguisher, by a check.                                              |
| `wheeled`                            | A wheeled extinguisher (_stingător carosabil_); false by default, and only for extinguishers.                               |
| `label`                              | Optional, 1 to 80 characters: the unit's inventory number or serial.                                                        |
| `location`                           | Optional, 2 to 160: where it hangs, "lângă casa de marcat".                                                                 |
| `manufactured_year`                  | Optional, 1990 to 2100.                                                                                                     |
| `last_service_on`, `next_service_on` | Optional dates of the maintainer's service (OMAI 163/2007 art. 133), not of the monthly check.                              |
| `maintainer`                         | Optional, 2 to 160: the authorized servicing firm.                                                                          |

An extinguisher prints as its agent's letters and its capacity: `P` for powder ("P6"), `G` for
CO₂ ("G3"), `SM` for foam ("SM6"), `AP` for water ("AP9"), `GI` for a clean agent ("GI2"). The
documents group units by agent, capacity and `wheeled` and print counts.

**Installations.** `fire_installations` holds one row per installation, with the same keys as
the equipment and deleted the same way. `kind` is a `fire_installation_kind`:
`detection_alarm`, `interior_hydrants`, `exterior_hydrants`, `sprinklers`, `smoke_exhaust`,
`emergency_lighting`, `lightning_protection`, `gas_detection` or `other`. `description` (2 to
240, "4 hidranți interiori, parter și etaj") is required for `other` and optional otherwise;
`maintainer` (2 to 160) and `last_check_on` and `next_check_on` are optional. A client may have
none. The list of means prints its exterior-hydrant accessories table only when a workplace has
an `exterior_hydrants` row.

The three tables, `client_fire_safety`, `fire_equipment` and `fire_installations`, are guarded
as `client_workplaces` is: members of the organization read and write them under the same
policies, `set_updated_at` keeps `updated_at`, the lead trigger refuses a row under a lead
(`CLL01`), and the archived-client trigger freezes them (`CLA01`). Equipment and installations
also have a delete policy, since they are deleted rather than archived. Members update only the
columns that are not keys, as on `job_position_equipment`: the freeze reads the client of the
row before the change, so a row never moves to another client, while a unit may move to
another workplace of the same one. The API also refuses to tie a unit or a person to an
archived workplace, which the foreign key alone would take, and leaves units of an archived
workplace out of its lists.

**Dangerous substances.** `fire_substances` holds one row per substance a client uses, with
`id`, `organization_id` and `client_id` and the composite foreign key to `clients`, and no
workplace. Rows are deleted, not archived.

| Column                         | Notes                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `name`                         | Required, 2 to 160 characters.                                                            |
| `classification`               | 2 to 600: the CLP hazard classes and H statements, "Flam. Gas 1, H220". Null until known. |
| `quantity`                     | 1 to 160, free text: "2 butelii de 11 kg". Null until counted.                            |
| `physical_chemical_properties` | Optional, 2 to 1000; from section 9 of the safety data sheet.                             |
| `identification_codes`         | Optional, 2 to 600; sections 1 and 3.                                                     |
| `health_environment_risks`     | Optional, 2 to 1000; sections 2, 11 and 12.                                               |
| `protection_means`             | Optional, 2 to 1000; section 8.                                                           |
| `intervention_measures`        | Optional, 2 to 1000: intervention and first aid; sections 4, 5 and 6.                     |
| `extinguishing_agents`         | Optional, 2 to 600: agents for extinguishing, neutralizing or decontaminating; section 5. |
| `storage_place`                | Optional, 2 to 600; section 7.                                                            |
| `handling`                     | Optional, 2 to 1000; section 7.                                                           |
| `sort_order`                   | The order of the list; the API appends a new entry after the last.                        |

An entry without its classification or its quantity is **incomplete** (ADR 041): an import
writes a substance by the name a document gives, and both are read off the product and counted
on site. `20261111100000_fire_substances_incomplete` made the two columns nullable.

The client's `client_fire_safety.substances_state` says whether it uses any: `undecided` until a
member says, `none`, a declaration that it uses none, or `listed`. Two triggers keep the two in
step: a substance is inserted only under a client whose state is `listed` (`SUB02`), and the state
leaves `listed` only while the client has no substance (`SUB01`). Saving the state creates the
`client_fire_safety` row when there is none; the API still reports the card as unsaved while the
row holds nothing of the card, so the card opens on its starting values. Both are guarded as the
other fire-safety tables are, and the list is asked of every client, under ten employees too.

**Maintenance items.** `fire_maintenance_items` holds the free rows of a workplace's
maintenance and check schedules (ADR 018, amended 2026-10-11): what the inventory does not hold,
such as the yearly check of the gas installation or the chimney. It has `id`, `organization_id`,
`client_id` and `workplace_id` with the composite foreign keys of `fire_installations`, so a row
never sits on another client's workplace, and may move to another workplace of the same client.

| Column           | Notes                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `subject`        | What is checked, required, 2 to 160 characters.                                          |
| `interval_label` | How often, as printed: "anual", "la 6 luni"; required, 2 to 60. No interval is computed. |
| `checked_by`     | Who checks it, required, 2 to 160.                                                       |
| `sort_order`     | The order on the workplace; the API appends a new row after the workplace's last.        |

Rows are deleted, not archived, and guarded as the other fire-safety tables are. They are
optional: no readiness code asks for them, and the schedules 5.4 print them below the rows they
derive from the equipment and the installations.

**Buildings.** `fire_buildings` holds the building of a fixed-space workplace (ADR 020), one row
at most per workplace (`unique (workplace_id)`), for the site sheet 7.1. It has `id`,
`organization_id`, `client_id` and `workplace_id` with the composite foreign keys of
`fire_installations`; neither key is granted for update, so a building never moves. Every fact
is nullable:

| Column                     | Notes                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `year_built`               | `smallint`, 1800 to 2100 in the database; the API refuses a year after the current one. |
| `built_area_m2`            | `numeric(10, 2)`, above 0.                                                              |
| `levels`                   | The height regime as written, "P" or "P+1E"; 1 to 40.                                   |
| `classification`           | `fire_building_classification`: `civil`, `production`, `storage` or `mixed`.            |
| `structure`                | The load-bearing structure, 2 to 120.                                                   |
| `heating_fuel`             | 2 to 80.                                                                                |
| `gas_use`                  | What natural gas or LPG is used for, or that none is; 2 to 120.                         |
| `electrical_maintainer`    | The firm that maintains the electrical installation, 2 to 160.                          |
| `electrical_last_check_on` | Its last check.                                                                         |
| `water_reserve_m3`         | `numeric(10, 2)`, 0 or more; 0 says there is no reserve of its own.                     |
| `notes`                    | Anything else the sheet should carry under the building, 2 to 1000.                     |

The detection and alarm, the safety lighting, the hydrants and the lightning protection are not
stored here: the sheet reads them from `fire_installations` by kind. A row is kept, and not
printed, when its workplace becomes a mobile site; the API refuses to save one for a mobile site.
Rows are deleted, not archived, and guarded as the other fire-safety tables are. No readiness code
asks for any of it: an empty building is a sheet with more gaps.

**Readiness.** The fire-safety set adds these codes to `missingDocumentData` and
`fireSafetyMissingDocumentData`: `fire.trainingSchedule` (the hours, both intervals, the first
month and both days set), `fire.waste` (at least one kind), `fire.workplaces` (the seven
columns above other than `specific_measures` set on every active workplace but a registered
office with no activity), `fire.equipment` (an extinguisher in each of them), `responsible.fire_safety_coordinator` and
`responsible.fire_intervention_leader` (an active person in each role). It also asks the existing `responsible.workplace_manager` and
`positions.any`. Any of them refuses the whole set's generation. ADR 019 adds `fire.smokingPolicy` (a policy
chosen) and `provider.fireSafetyTechnicianCertificate`; neither the smoking place nor the
authorization is ever asked for. The amendment of 2026-10-11 adds `fire.substances`: the
substances state `none`, or `listed` with at least one substance and none incomplete (ADR 041).

**What the templates read.** Fire-safety templates read these facts from one merge object,
`fire`, and nothing else about the client beyond `client`, `provider`, `fireSafetyTechnician`,
`issueDate` and `branding`. Its `staff` holds the names of the current job positions by staff
category and nothing else of them. A revision's data snapshot projects only the paths its
template actually read (plus retained downstream paths), compared by recursive containment, so
editing a fact marks only the drafts that print or retain it as "Date modificate" and leaves the
rest of the set and the occupational safety drafts alone. A fire-safety decision is numbered from the set's first decision number, plus its
fixed ordinal in the binder (1 to 9) minus one. The generation asks for that number only while
the client has no decision of the set; afterwards the stored decisions say it. The two decisions required only from ten employees take the last ordinals, 8 the
seasons and 9 the own control (ADR 020). A fire-safety decision stores its printed number in
`decision_number`, and the other documents cite a decision by its title; only the annual report, which lists the
decisions the client has, prints their stored numbers.

**Documents from ten employees.** Decisions 8 and 9, the installation register
(`fire_installation_register`) and the site sheet (`fire_site_sheet`) are part of a client's fire-safety set from 10 current employees,
the same `current_employee_count(clients)` that decides decision 1.5 (ADR 010, ADR 020), or once
the client has a revision of them, whatever the count is then. The installation register also is
below ten while the client has a `fire_installations` row of a kind the register keeps
(detection and alarm, hydrants, sprinklers, smoke exhaust, gas detection) on an unarchived
workplace with activity; `built_in_document_types` names its rule
`from_ten_employees_or_installations`, and `client_list` counts it that way. The schedules
(`fire_maintenance_schedules`) are for every client (ADR 020, note of 2026-12-03), as are the
training chart (`fire_training_schedule`), the drills (`fire_drills`), the own control report
(`fire_control_report`) and the outside staff record (`fire_outside_staff_training`), rule
`always` (ADR 020, note of 2026-12-06), and so is the evaluation report
(`fire_annual_report`), one per half-year (ADR 020, amendment of 2026-12-06), which
`client_list` counts once made for the half-year that ended last or a later one. Nothing is
stored for it: the facts read which of the four have a revision, and the merge data carries `seasonsDecision`,
`controlDecision` and `installationRegister` beside `fire`, so a draft of a cover is marked
"Date modificate" when the client crosses ten, not when any other fact changes.

## Employees

`employees` stores the people employed by a client, one row per employment. A person working
for two clients is two rows; there is no shared person entity. The row carries `client_id`
and a denormalized `organization_id`, and a composite foreign key on `(client_id,
organization_id)` guarantees the client belongs to the same organization, so the policies
stay a one-line comparison like on `clients`.

| Column                                      | Notes                                                                                                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `last_name`, `first_name`                   | Required, separate columns: forms print "Numele și prenumele" and lists sort by last name.                                                                        |
| `cnp`                                       | Optional, thirteen digits; checksum and date validated by the API. Unique per client.                                                                             |
| `employee_number`                           | The client's own identifier (marca); import and dedupe key. Unique per client.                                                                                    |
| `email`, `phone`                            | Optional, for invitations and remote signing. The phone is E.164 (see Participants).                                                                              |
| `job_title`                                 | Required free text (funcția). A COR code column will join it once the list exists.                                                                                |
| `contract_number`                           | Optional: the number of the individual employment contract, trimmed, up to 50 characters. The signing agreement prints it beside `hired_at`, the contract's date. |
| `hired_at`                                  | Required; drives the introductory training deadline. Tenure is computed, never stored.                                                                            |
| `status`, `terminated_at`                   | `active` or `terminated`; the date is required exactly when terminated.                                                                                           |
| `birth_date`, `birth_place`, `home_address` | Optional fields of the individual training sheet. The birth date must agree with the CNP.                                                                         |
| `residence_address`                         | Optional, up to 240 characters: where the person lives when it is not the domicile. No sheet prints it; annex 11 has only the domicile.                           |
| `blood_group`, `rh_factor`                  | Optional, constrained to `0(I)`, `A(II)`, `B(III)`, `AB(IV)` and `+`, `-`.                                                                                        |
| `notes`                                     | Free text, up to 2000 characters.                                                                                                                                 |
| `workplace_id`                              | Optional: the workplace the person works at, by a composite foreign key on `(workplace_id, client_id)` to `client_workplaces (id, client_id)`. ADR 021.           |
| `qualification`, `education`                | Optional free text the individual training sheets print (calificarea, studiile), up to 160 characters each.                                                       |
| `authorizations`                            | Optional free text (autorizații: "ISCIR" and the like), up to 500 characters.                                                                                     |
| `commute_route`, `commute_minutes`          | Optional: the commute (traseul de deplasare) as free text up to 1000 characters, and its one-way duration, 0 (does not commute) to 600 minutes.                   |
| `commute_means`, `commute_means_other`      | The means of transport: codes among `on_foot`, `bicycle`, `personal_car`, `employer_transport`, `public_transport`, and one typed apart, up to 120 characters.    |
| `archived_at`                               | Soft delete for rows entered by mistake; a leaver is a status change, not an archive.                                                                             |

Both unique indexes are partial on `archived_at is null`, so archiving a mistaken row releases
its CNP and employee number. The insert policy additionally requires the client to be active
(`archived_at is null`). The update policy does not; the freeze below is what keeps an archived
client's employees as they are, leavers included.

The CNP is optional per the product scope, protected by row-level security like every other
column, and returned only by the detail route. It is not encrypted at the column level; an
audit log of full-CNP reads is planned together with the employee dossier.

There is no suspended status. A paused contract (parental or medical leave, unpaid leave,
technical unemployment) is an absence with a start and a return date, and the return after
more than 30 working days triggers supplementary training; it will be a dated event next to
the training records, from which "currently absent" is derived.

Not on the employee row, on purpose: training completion, signatures, and medical fitness.
Those are evidence records with dates and actors (the training records below), because a
flag would be wrong the day after the periodic training expires. The employee responses carry
each domain's training state, next training due and last periodic training as `training`,
computed by the `employee_training_status` view below and never stored. The post a person fills is
a job position, below. Departments are a future entity; no free-text stand-in was added. Contract type, working
hours, and salary are HR data the product avoids.

The workplace and the commute are optional on the row and on the form: the occupational safety
sheet is what requires the commute route, and both sheets the workplace at a client with
several ([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)). Adding an
employee without a workplace gives them the client's only active one when it has exactly one;
the API does that, not a trigger, and refuses a workplace that is archived or belongs to another
client, which the foreign key alone would take. The foreign key restricts deleting a workplace an
employee points at; archiving one leaves the employees on it.

The employee lists are searched by text (ADR 021). Matching is a substring per term: the API
lowercases the query, strips its diacritics, splits it on anything that is not a letter or a
digit, and asks, for every term, `ILIKE '%term%'` on the computed field
`employee_search_name(employees)` (`lower(unaccent_immutable(last_name || ' ' || first_name))`),
on `employee_number`, and for the organization-wide list on
`client_search_name(clients)`, the client's legal name the same way. Every term must
match one of them, so `stefan tar` finds "Țăranu Ștefan" and `naval popescu` the Popescu of the
naval yard. A substring was chosen over a prefix of a word because people type the part they
remember, the middle of a double name or the digits of an employee number, and a list of a few
thousand rows per organization does not need ranking. Splitting on punctuation is also what
keeps a typed comma or parenthesis out of PostgREST's filter syntax.

`unaccent` and `pg_trgm` live in the `extensions` schema. `unaccent()` is only stable, since it
looks its dictionary up by name, so `public.unaccent_immutable(text)` wraps it with the
dictionary named with its schema, and the index can use the wrapper. `employees_search_name_idx`
is a GIN trigram index on the same expression, because a btree cannot serve a match in the
middle of a string; `employees_employee_number_search_idx` is one on the employee number.
`employee_search_name` must stay inlinable to use the index: a plain SQL function without
`set search_path`. The organization-wide list reaches the client's name through one empty embed of
the client per term, filtered on `client_search_name` and tested with `not.is.null` inside the
term's OR, since PostgREST can test an embed in an OR only for whether it found a row.
`client_search_name` is inlinable too, so the client is joined by its key rather than read by a
function call per employee; it has no index, as an organization's clients are a few hundred at most.
`employee_client_search_name(employees)`, the same name read per employee, is no longer used by
the API.

The CAEN Rev. 3 class list (651 four-digit codes with Romanian names) also lives in
`packages/contracts` and feeds the form's combobox and the seed. The county list is a Zod enum in `packages/contracts`. It flows into the OpenAPI document and
the generated client, so the form and the API validate against one list, and the database
check constraint mirrors it.

## Job positions

`job_positions` holds the posts a client employs people in, as occupational safety sees them
([ADR 006](architecture/adr-006-job-positions.md)). A position belongs to the client, not to
a workplace, and exists whether or not anyone is in it. It carries the same `client_id`,
`organization_id` and composite foreign key as `employees`.

| Column                     | Notes                                                                                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                     | Unique per client among positions that are not archived, compared in lower case without the spaces around it.                                                    |
| `staff_category`           | `technical_administrative` or `execution`: the two kinds of staff the training decision gives an interval each. Defaults to `execution`, the shorter interval.   |
| `training_interval_months` | Optional: set only when the post is trained at another interval than its category's, which the client holds. At most 6 for `execution`, 12 otherwise.            |
| `work_zone`                | Optional free text, "Birou", "Atelier, teren": the kind of place the work happens in. Not a workplace, which is an address.                                      |
| `activities`               | Optional: what the person in it actually does. Tells apart two positions close in name.                                                                          |
| `archived_at`              | Set instead of deleting once an employee points at the position. A trigger refuses it (`JOB01`) while current employees are in it; people who left do not count. |

`employees.job_position_id` is required: one position per employee. ADR 006 spoke of a link
table; a required column keeps the rule in the database and the insert in one statement, and
allowing several positions later is one migration either way. `employees.job_title` stays
and means the title in the employment contract, a fact of its own that usually reads the
same. A trigger gives an employee inserted without a position the one named like their
contract title, creating it when the client lacks it; the migration did the same for the
employees that existed, merging titles that differed only in case or spacing. The trigger
runs as the person inserting, so the policies decide, as everywhere.

Members read, create, update and delete the positions of their organization; updates are
granted on the descriptive columns and `archived_at` only. Deleting succeeds only for a
position no employee points at: the foreign key keeps the rest.

## Training records

A **training held** is one row of `trainings`, and each employee who attended it one row of
`training_records`, the **training record** the individual training sheets print
([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)). Both carry
`client_id` and a denormalized `organization_id` with the composite foreign key to the client,
the four policies of the organization's members (insert only for an active client), the
archived-client freeze and the lead trigger, as the other tables under a client do. The records
are kept whatever becomes of the employee: a leaver's sheets stay printable.

| `trainings` column                    | Notes                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain`                              | `training_domain`: `ssm` or `su`.                                                                                                                                                                  |
| `phase`                               | `training_phase`: `introductory_general`, `workplace`, `periodic` or `supplementary`.                                                                                                              |
| `held_on`                             | The day it was held. The API refuses a day after today in Romania.                                                                                                                                 |
| `duration_minutes`, `material`        | 1 to 600 minutes; the material taught as text, 1 to 4000 characters. Kept as saved, whatever the themes they were proposed from become.                                                            |
| `trainer_name`, `trainer_job_title`   | 1 to 160 characters each.                                                                                                                                                                          |
| `verifier_name`, `verifier_job_title` | Both or neither: the fire-safety sheet has no verifier's signature.                                                                                                                                |
| `supplementary_reason`                | `supplementary_training_reason`, of the domain's cases: H.G. 1425/2006 art. 98 for `ssm`, OMAI 712/2005 art. 17¹ and changed instructions for `su`; set exactly when the phase is `supplementary`. |
| `source`                              | `training_source`: `app`, or `paper` for a training typed from a sheet filled by hand, whose signatures are on the paper.                                                                          |
| `themes_revision_id`                  | The training themes revision the material was proposed from, if any; set null when that revision is deleted.                                                                                       |
| `notes`                               | Optional, up to 2000 characters.                                                                                                                                                                   |

A training held in the app names its duration, material, trainer and trainer's function
(`trainings_app_source_complete`). A training from paper holds what its sheet writes, so any of
the four may be null: the periodic table of the paper form has no column for the trainer's name
(ADR 042, migration `20261112160000`). The app shows a missing value in words, and the
individual training sheet prints its cell blank.

| `training_records` column                                  | Notes                                                                                                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `training_id`, `phase`                                     | The training and its phase, together with `client_id` a foreign key to `trainings (id, client_id, phase)`, deleted and updated with it. |
| `employee_id`                                              | An employee of the same client in any status, by the composite key `(employee_id, client_id)`; once per training.                       |
| `occupation`                                               | The name of the employee's job position when the record was made: a person who changes post keeps the rows of the old one.              |
| `admitted_on`, `admitted_by_name`, `admitted_by_job_title` | "Admis la lucru": all three or none, and only on a workplace training, which the check reads from the record's own `phase`.             |

The phase is kept on the record so that a check constraint, not a trigger, holds the admission
to the workplace training; the foreign key carries a change of the training's phase to its
records. Members update a training's facts and a record's admission only: a training never
moves to another client, and a record never to another training or person.

`save_training(...)` records a training and its attendees in one transaction (the duration,
material, trainer and trainer's function are defaulted arguments, null when left out), or with
`p_training_id` replaces both: the records of attendees left out are deleted, those who stay
keep their record and its occupation, the new ones get a record, and the one admission given
is set on every attendee. It runs as the caller and returns null for a client or a training
the caller cannot see. Deleting a training deletes its records; until signatures exist a
record is editable and deletable like any fact entered by hand. A signed record is frozen, see
[Signatures](#signatures); `save_training` clears an admission only when the phase stops being
`workplace`, so that saving a signed training unchanged changes nothing.

### Next training due and training state

`employee_training_status` is a view, security invoker, with one row per employee and, for
each domain, `<domain>_last_periodic_on`, `<domain>_workplace_trained_on`,
`<domain>_has_hiring_training`, `<domain>_due_on` and `<domain>_state`, then, last,
`<domain>_interval_months` and `<domain>_interval_source` (`position`, `client` or null; never
`position` for `su`). Nothing of it is stored.

- The interval runs from the day of the last periodic record, else of the latest workplace
  record, else the hire date. A supplementary record never moves it.
- The interval is, for `ssm`, the position's `training_interval_months`, else the client's
  interval for the position's staff category; for `su`, the `client_fire_safety` interval for
  the category, which a position cannot override. An undecided interval, or a category the
  client does not train, leaves `due_on` null, and so does the lack of a hiring record: an
  `untrained` employee has no due date.
- The state (`training_state`) is `untrained` without an introductory general or a workplace
  record in the domain; otherwise `overdue` once `due_on` has passed, `due` when it falls
  within the next thirty days, else `current`, as it is without a due date. A terminated
  employee has a null state. Days are Romanian days, as the documents date them.

`employee_training_due(...)` computes one domain for one employee; it sets no `search_path`
and qualifies every name instead, so that the planner inlines it. The employee lists read the
view through `training_status(employees)`, a PostgREST computed relationship (to-one, `rows
1`), embedded as `training_status(...)` and as `training_status!inner(...)` with an `or`
filter when a client's list is filtered by a training state; the organization's list filters
through `organization_employees_in_state`, under Dashboard. A row costs a few index reads:
`training_records (employee_id)` and the primary keys; `trainings (client_id, domain, phase,
held_on)` serves a client's list of trainings.

### The trainings list

The client's tab _Instruiri ținute_ reads the view `training_list`: the columns of `trainings`
and what the list counts, searches and filters on, each a join grouped by the training and its
client so that the list's client predicate reaches it: `attendee_count`, `search_names` (each
attendee's last and first name, lowercase and without diacritics, joined by `" | "`, so that a
search asks for every term within one name; never the CNP), `pending_trainee_count` and
`pending_signer_count`, `signed`, `has_signatures` and `printed` (the lock rules the API applied
per record before), and `signature_state`. A training transcribed from paper is `paper`, its
sheet the signed original. In one held in the app a slot is signed only by a live signature,
electronic or marked on paper; any other, requested, voided or never addressed, is to sign:
`pending_trainee_count` counts the attendees without one, `pending_signer_count` the trainer,
verifier and admitter slots without one on any record, each once, since every record has its
own. `signature_state` is then `pending` while any slot is to sign, else `electronic` when any
signature is, else `paper`. The view is `security_invoker` and only `authenticated` selects
from it.

## Knowledge tests

The **knowledge tests** of [ADR 024](architecture/adr-024-knowledge-tests.md) are three: the
hiring test of each domain and the fire-safety annual test (`knowledge_test`: `hiring` or
`annual`; `annual` goes with `su` only, a check on every table below). Their questions live in
a **question bank**, a sitting of ten of them is a **test attempt** a participant takes in the
portal, and a pass is a **test result**, from an attempt or from the printed test.

### The question bank

`test_questions` holds the bank of every organization at once. A **built-in question** has no
`organization_id`: the app's, seeded by migration with fixed ids, read by every member and
written by none, so that a later migration corrects one in place. An **own question** belongs
to its organization, written, edited and deleted by any member.

| Column                 | Notes                                                                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain`, `test`       | `training_domain` and `knowledge_test`; never updated, so a question never moves to another test.                                                                       |
| `position`             | The order the printed test lists the questions in, from 1; an own question with a built-in's position comes after it. Built-ins are unique per position.                |
| `text`                 | Trimmed, 5 to 1000 characters.                                                                                                                                          |
| `options`              | Two to four `{ "text", "correct" }`, the text trimmed, 1 to 500 characters, at least one correct (`test_options_are_valid`, a check).                                   |
| `explanation`          | Optional, up to 1000 characters: what the study card shows, and a failed attempt after a wrong answer.                                                                  |
| `citation`             | Optional, up to 300 characters: the act and article the question rests on. Free text, linked to the portal when it names a watched act ([API](api.md#knowledge-tests)). |
| `replaces_question_id` | On an own question only: the built-in of the same test it departs from, provenance only (`TST02` otherwise); set null if that built-in goes.                            |

`test_question_hides` holds `(organization_id, question_id)` for each built-in an organization
hides; deleting the row restores it. Members read, insert and delete their organization's; an
own question is not hidden (`TST02`) but deleted.

A question is **active** for an organization when it is a built-in the organization has not
hidden, or one of its own; `active_test_questions(organization, domain, test)` lists them in the
printed order, as the caller, so a participant gets nothing. A test keeps at least ten: hiding a
built-in or deleting an own question that would leave fewer raises `TST01`
(`test_below_minimum`), under an advisory lock per organization and test so that two at once
cannot both pass. The seeded sets hold ten, twelve and ten, so the occupational safety hiring
test needs an own question before anything is hidden.

The options carry the key, so `test_questions` is the members' alone: both select policies ask
for a membership. The seeded content is reviewed in [test-questions-seed.md](test-questions-seed.md).

### Test attempts

A **test attempt** (`test_attempts`) is one sitting by a participant: `client_id` with the
denormalized `organization_id`, `employee_id` and `participant_id` by composite keys to the
client, the domain and test, `started_at` and `finished_at`, `language` (`ro` only), `total`,
`score` and `passed` (the last two set at the finish, with `finished_at`),
`material_revision_id` (the issued revision of the material the portal showed, if any),
`client_address` and `user_agent`. One attempt is in progress per participant and test.

`questions` is the sitting as shown, in the shown order:
`[{ "question_id", "text", "options": [{ "text" }], "chosen": [i, ...] }]`, `chosen` holding
indices into the shown options, empty while unanswered. The row never carries the key: the
correct options in the shown order and the explanations are in `test_attempt_keys`, which has
no policy and no grant, and the finish adds to each question only `correct` and `explanation`.
The key stays after the finish, since a bank of ten shows the same questions at every retake. A
finished attempt and its key are frozen: an update or a delete raises `TST03`
(`attempt_finished`), whoever makes it, and neither table is truncated.
Archived clients and leads take no attempt.

Nobody writes the table directly. The portal's routes run as the participant and call these
functions, security definer, which act only for the caller's own active participation as an
employee (`P0002`, `participant_not_found` or `attempt_not_found`, otherwise):

| Function                                                                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `start_test_attempt(participant, domain, test, material_revision, address, agent)` | Refuses a test that does not await the employee (`TST05`, `test_not_awaiting`): the hiring test awaits while the state is `pending`, the annual test while it is `annual_due`. Returns the attempt in progress if there is one; otherwise draws ten active questions of the client's organization at random, shuffles each one's options and inserts the attempt. A material revision must be an issued one of the client's (`P0002`, `material_not_found`). |
| `answer_test_attempt(attempt, question_index, chosen)`                             | Stores the options chosen for one question, sorted and distinct; `TST04` for a question or an option out of range (`question_out_of_range`, `option_out_of_range`), `TST03` once finished.                                                                                                                                                                                                                                                                   |
| `finish_test_attempt(attempt, address, agent)`                                     | Scores and finishes: a question counts only when the options chosen are exactly the correct ones, and `passed` is a score of at least 70% of `total`, seven of ten. A pass inserts the test result while the test still awaits the employee, so an attempt left open across a paper pass gives no second one.                                                                                                                                                |
| `test_study_card(participant, domain, test)`                                       | The explanations of the test's active questions, for the study card.                                                                                                                                                                                                                                                                                                                                                                                         |

Members read their organization's attempts, each finished question marked right or wrong but
never which option is correct; the portal shows an employee their own through the API.

### Test results

A **test result** (`test_results`) is a pass, under a client as the training records are, with
`employee_id` in any status.

| Column                                | Notes                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `domain`, `test`, `taken_on`          | The test and the Romanian day it was passed.                                                                                                                       |
| `material`                            | What the sheet prints as the material examined, as "Test de verificare a cunoștințelor la angajare (TASSM)"; 1 to 300 characters.                                  |
| `grade`                               | `admis` only: a failed test is not recorded.                                                                                                                       |
| `examiner_name`, `examiner_job_title` | Both or neither. Null on a paper result whose sheet names no examiner, and on a portal pass the organization had nobody to propose for, until a member names them. |
| `source`                              | `test_result_source`: `portal`, exactly when `attempt_id` is set, or `paper`.                                                                                      |
| `attempt_id`                          | The passing attempt, unique, by a composite key to the attempt's employee, domain and test.                                                                        |

`finish_test_attempt` inserts the portal result, the day being the finish's, with the examiner
proposed: for fire safety the organization's `fire_safety_technician_name` as "Cadru tehnic
PSI", else the trainer and job title of the employee's latest introductory general training in
the domain that names both, which for occupational safety is the specialist. A member records a paper result
(only `source = 'paper'`, for an active client) and updates `taken_on`, `material` and the
examiner; a portal result changes only in its examiner and is not deleted (`TST06`,
`result_from_attempt`). Members read their organization's results; the portal shows an employee
their own and the client administrator the client's, through the API. Once the examiner has signed the result's test sheet,
electronically or on paper, its examiner no longer changes (`TST07`, `examiner_signed`); before
that, a change of examiner voids the pending examiner request with `signer_changed`
([test sheets](#test-sheets)).

### Test state

`employee_test_status` is a view, security invoker, beside `employee_training_status`: one row
per employee with, for each domain, `<domain>_hiring_trained_on`, `<domain>_last_passed_on`,
`<domain>_state` and `<domain>_awaiting_test`, and `su_due_on`. Nothing of it is stored.

- The hiring training the test closes is the latest `introductory_general` record for `ssm` and
  the latest `workplace` record for `su`, whose one test closes both hiring trainings. On a day
  with records from the app and from paper, the one from the app counts.
- Any result in the domain is a pass, an annual one included; `su_due_on` is twelve months
  after the last.
- The state (`test_state`) is `none` with neither a pass nor a hiring record; with the record and
  no pass, `pending` when the record's training was held in the app (`trainings.source = 'app'`)
  and `unverified` when it came from paper, whose test the sheet closed but the app could not
  verify ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md));
  `annual_due` for `su` once `su_due_on` is today or past, else `passed`. A terminated
  employee has a null state. `<domain>_awaiting_test` is `hiring` while `pending` and `annual`
  while `annual_due`; `unverified` awaits nothing, so no test in the portal and no count on the
  dashboard.

`employee_test_due(...)` computes one domain for one employee and is inlined, as
`employee_training_due` is; the employee lists embed the view through `test_status(employees)`,
a PostgREST computed relationship (to-one), as they embed `training_status`.

Errors, raised with these SQLSTATEs:

- `TST01` the test would keep fewer than ten active questions
- `TST02` only a built-in of the same test is hidden or replaced
- `TST03` a finished attempt is frozen
- `TST04` the answer does not fit the attempt
- `TST05` the test does not await the employee
- `TST06` a portal result changes only in its examiner and is not deleted

`portal_material(participant, domain)`, security definer, answers the caller's own client's
newest issued revision, with its PDF path, of the general training material (`ssm`) or the
fire-safety own instructions (`su`): what the portal shows with a test, read by the API with the
secret key, since a participant reads no document row.

## Protective equipment

`job_position_equipment` holds what the holders of a job position receive against the risks
of the post ([ADR 011](architecture/adr-011-protective-equipment.md)): one row per item, on
the position, never on the employee. It carries the same `client_id`, `organization_id` and
composite foreign keys as the position, and goes with a position deleted as a mistake.

| Column            | Notes                                                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `risk`            | What the item protects against, free text: "Înțepături, tăieturi (mâini, brațe)".                                                        |
| `item`            | The item, free text: "Mănuși de protecție mecanică".                                                                                     |
| `quantity`        | Granted at once, 1 to 999, default 1.                                                                                                    |
| `duration_months` | The normed duration of use. Required for the two inventory modes, null for a consumable: a check constraint ties the two.                |
| `allocation`      | `personal_inventory`, `section_inventory` (kept at the workplace and shared) or `consumable`, the modes Ordinul 225/1995 names plus one. |

`job_positions.needs_protective_equipment` is the position's decision: null until decided,
which blocks generating the documentation; false when the post needs none; true while it
has entries. Triggers keep it in step: the first entry sets it to true, deleting the last one
sets it back to null, and an update by hand is refused when it contradicts the entries
(`EQP01` for false with entries, `EQP02` for true without).

Members read, create, update and delete the entries of their organization under active
clients; updates are granted on the five descriptive columns only, so an entry never moves to
another position.

## Risk-factor sheets

`job_position_risk_sheets` holds a post's answers for its risk-factor sheet, document 14
([ADR 048](architecture/adr-048-risk-factor-sheets.md)): one row per position, from the first
answer or dismissed suggestion on, that goes with a position deleted as a mistake. `answers` is a JSON object by
question, whose shape `riskSheetAnswersSchema` owns; null or missing is unanswered. The API
saves the whole object only over the `updated_at` it read, which changes with `answers` alone.
`dismissed_suggestions` holds the ids of the suggestions set aside (16 hex digits each), written by
`dismiss_risk_sheet_suggestion` and `restore_risk_sheet_suggestion`. Members may update these
two columns only, and never write `created_at` or `updated_at`, not even on the first save.

What the sheets say about the place is on `client_workplaces`, all nullable:
`sanitary_facilities` (an empty list says there are none) and `other_sanitary_facilities`;
`sufficient_lighting` and `lighting_kind` (`natural`, `artificial` or `mixed`); and
`room_length_m`, `room_width_m` and `room_height_m`, or `room_size_varies` where the work is
done in several rooms.

## Instruction modules

`instruction_modules` is the organization's instruction library
([ADR 012](architecture/adr-012-own-instructions.md), [ADR 034](architecture/adr-034-own-instructions-as-app-text.md)):
one row per own instruction, with a `title`, unique within the organization among the modules in
use ignoring case, a `module_group` (the category), a `domain` and `archived_at`. The **domain**
(`instruction_domain`, ADR 012's amendment of 2026-10-11) says whose own instructions annex the
module: `ssm`, the default, for the occupational safety set's 3.1, or `su` for the fire-safety
set's 2.1. There is one library and one title space for both. The category belongs to the
domain, which a check constraint holds: `work_activity`, `work_equipment` and
`protective_equipment` for `ssm`; `premises_activity`, `installation_equipment` and
`hazardous_work` for `su`. Changing the domain therefore changes the category in the same
update.

The text is the module's, held as data: `instruction_module_versions` holds one row per save
that changed it, numbered from 1 per module, with the `body` (`jsonb`), its `text_hash` and its
`article_count`. The body is `{"blocks": [...]}`, each block either `{"kind": "heading", "text"}`
or `{"kind": "article", "paragraphs": [...]}`, one line each, with 1 to 400 articles and at most
200,000 characters; `is_instruction_body` checks that shape, as `instructionBodySchema` in
`packages/contracts` does before it. `text_hash` is the SHA-256 of the body folded as the
import folds text, which the API computes; a version whose hash is the module's current one is
refused (`INS08`), so a save that changes no word marks no document behind. `article_count` is
generated by the database from the body (`instruction_article_count`, the article blocks): the
"Art. 1–N" the training themes cite. Nothing changes in place: versions are never updated or
deleted, so a document snapshot can name the version it annexed. There are no module files and
no bucket: the document engine prints a version's body when a document needs it.

`instruction_module_list` is a security-invoker view of the modules that have a version, each with
its current version's id, number, hash, article count and date, `applied_count`, the current
(non-archived) positions applying it, archived clients' included, which archiving waits for,
`position_count` and `client_count`, those of active clients and the clients, and `search_text`,
the title lowercase and without diacritics: the library list searches, filters, counts, pages
and sorts on it in the database.

`job_position_instructions` says which modules a job position applies, one row per pair,
with the same composite foreign keys as the equipment entries and a third one tying the
module to the same organization, and the `domain` the module was applied in (`ssm` when not
given). A position decides about each domain apart: `job_positions.needs_instructions` is the
occupational safety decision and `needs_fire_instructions` the fire-safety one, each kept in
step by triggers with the rows of its own domain: null until the post applies a module of the
domain, which blocks generating that set's own instructions (and the whole fire-safety set);
true while it applies one. There is no "needs none", as every post applies at least one module
of each domain (ADR 012, amendment of 2026-11-13): a check refuses false, and an update by hand
to any value the rows do not imply is refused (`INS02`). A row whose
domain is not its module's is refused (`INS06`), and so is changing the domain of a module a
current position applies (`INS07`); an archived position's rows keep the domain they were
applied in, since an archived position is never restored. Applying an archived module is
refused (`INS03`), archiving a module a current position applies is refused (`INS04`), and an
archived module takes no new version (`INS05`).

Members read, create and update their organization's modules, add versions, and apply and
remove modules for positions of active clients; updates are granted on the title, the category,
the domain and `archived_at` only.

## Risk evaluations

`risk_evaluations` holds the client's evaluated work systems
([ADR 015](architecture/adr-015-risk-assessment.md)), from which the risk assessment and the
prevention plan are generated. `kind` is `job_position`, with a `job_position_id` (at most one
evaluation per position, and it goes with a position deleted as a mistake), `sensitive_groups`
(at most one per client), or `other`, with a `name` unique within the client ignoring case
and the spaces around it; a check constraint ties `job_position_id` and `name` to the kind. The
evaluation records `means_of_production` and `work_environment` as free text and `exposure`,
"8 h / schimb" by default. An evaluation that is not of a position also records `work_task`
and `exposed_persons` ("Min. 3 persoane") as free text; a position's evaluation reads them
from the position's activities and current employees, and a check constraint keeps them null
there. It carries the same `client_id`, `organization_id` and composite foreign keys as the
equipment entries, and an insert under a lead is refused (`CLL01`).

`clients.sensitive_groups_state` says what the client answered about the sensitive groups:
`undecided` until a member says, `none`, a declaration that the client has no workers from
them, or `evaluated`. Two triggers keep it true: inserting or deleting the sensitive groups'
evaluation sets `evaluated` or `undecided` (as the function's owner, so the seed and the flows
count too), and an update by hand is refused unless it agrees with the evaluation's existence
(`SGR01`), so `none` never sits beside an evaluation and nobody writes `evaluated`.

`risk_factors` hangs off the evaluation, with the same `client_id` and `organization_id`, and
goes with it:

| Column                     | Notes                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `component`                | `executant`, `work_task`, `means_of_production` or `work_environment`.                    |
| `factor_group`             | Free text under the component: "Factori de risc mecanic", "Acțiuni greșite".              |
| `description`              | The concrete form the factor takes.                                                       |
| `gravity_class`            | 1 to 7, chosen by the evaluator.                                                          |
| `probability_class`        | 1 to 6, chosen by the evaluator.                                                          |
| `actions`                  | For the prevention plan, free text, null until typed.                                     |
| `deadline`                 | For the plan, free text: "Permanent", "Trimestrial".                                      |
| `responsible_person`       | For the plan, free text.                                                                  |
| `observations`             | For the plan, free text.                                                                  |
| `sort_order`               | The factor's place in the evaluation, from 0; new factors and copies go after the others. |
| `source_profile_factor_id` | The profile factor this one was copied from or saved as, null once that is deleted.       |

The risk level and the global level are not stored: code reads them from the classes with the
method's grid (`risk-levels` in `packages/contracts`), so they never disagree with them.
`prevention_measures` holds a factor's measures, each a `kind` (`technical`, `organizational`,
`hygienic_sanitary`, `other`: the columns of annex 7 to H.G. 1425/2006), a `description` and a
`sort_order`. Measures are never updated in place.

Three functions run as the caller, so the policies and the archived-client triggers decide,
and each is one transaction. `save_risk_factor` adds a factor after the others, or replaces
one and all its measures, and returns its id, or null when the evaluation or the factor
within it is not the caller's. `reorder_risk_factors` renumbers the factors and returns false
unless it is given every factor of the evaluation once. `copy_risk_factors` appends copies of
another evaluation's factors with their measures, only within one client (`RSK01`
otherwise), and returns how many it copied.

Members read, create, update and delete the evaluations and factors of their organization
under active clients, and create and delete measures. Updates are granted on the evaluation's
`name` and five texts, and on the factor's descriptive columns and `sort_order`, so neither
moves to another position, evaluation or client. No update is granted on
`source_profile_factor_id`: only the profile functions below set it, and `copy_risk_factors`
carries it along.

### Risk zones

`risk_zones` holds the client's zones of high and specific risk
([ADR 045](architecture/adr-045-risk-zones-record.md)), printed in document 9.2: a `name` (2 to
160 characters, unique within the client ignoring case and the spaces around it), an optional
`workplace_id`, one of the same client's workplaces by a composite foreign key, an optional
`location` in it (1 to 300) and optional `measures` of its own (1 to 2000). The API lists them in
the order they were added. Workplaces are only archived, so a zone keeps one archived after it
named it. `risk_zone_factors` links a zone to risk factors of the same client, each pair once,
by composite foreign keys that cascade from both sides: deleting a zone deletes its links, and
deleting a factor, its evaluation or the position the evaluation is for deletes the factor's
links and is never refused for a zone. A zone may so be left with neither factors nor measures;
the document's readiness is where that shows. The zone's level and measures are never copied:
they are read from the linked factors.

`save_risk_zone` runs as the caller and writes a zone and its whole set of links in one
transaction: without `p_zone_id` it adds one, with it it replaces the zone's fields and links. It
returns the zone's id, or null when the client or the zone within it is not the caller's, and
refuses a zone with neither a linked factor nor measures (`RZN02`), a workplace that is not a
current one of the client unless the zone already named it (`RZN03`), and a factor that is not
the client's (`RZN04`). `risk_zone_names(p_except_client_id)` runs as the caller and returns the
organization's distinct zone names under clients that are not archived, ignoring case and spaces,
each with the measures of its most recently updated zone, in Romanian alphabetical order
(`ro-x-icu`), at most 200, for the zone dialog.

`clients.risk_zones_state` follows the sensitive groups' pattern: `undecided` until a member
says, `none`, a declaration that the client has no such zones, or `listed`. Two triggers keep it
true: inserting a zone sets `listed`, and deleting the last one sets `undecided` (after the
statement, so a delete of several zones sees what is left, and as the function's owner); an
update by hand is refused unless it agrees with the zones' existence (`RZN01`).

Members read, create, update and delete the zones of their organization under active clients,
and create and delete links; an insert under a lead is refused (`CLL01`) and every write under an
archived client (`CLA01`). Updates are granted on the zone's `name`, `workplace_id`, `location`
and `measures` only, and none on the links. Like the evaluations, zones are not in the audit log.

### Evaluation profiles

`evaluation_profiles` is the organization's risk library: a `name`, unique within the
organization ignoring case and the spaces around it, active and archived entries alike, and
`archived_at`, set while the entry is out of "Aplică din bibliotecă", and the evaluation's
work-system texts `means_of_production`, `work_environment` and `exposure`, optional, with the
length checks of `risk_evaluations`; unlike an evaluation's, `exposure` has no default. The
library starts empty. `evaluation_profile_factors` and `evaluation_profile_measures` hold a profile's factors
and their measures with the same columns, checks and enums as `risk_factors` and
`prevention_measures`, tied to the profile and its organization by composite foreign keys
and deleted with it. They are tables of their own rather than evaluations without a client:
every key, trigger and policy on the evaluation tables is the client's (the archived-client
and lead triggers, the client's foreign keys, the policies that ask for an active client).
Only the factors copied from a profile refer to it, as provenance. A profile is **in use**
while any client's factor points at one of its factors, archived posts and clients included
([ADR 036](architecture/adr-036-risk-library-and-import.md)). A trigger refuses deleting one in
use (`RSK04`), for every caller; deleting one of its factors stays allowed and clears its
copies' pointers. Archiving is allowed in use, since clients hold copies.
`global_risk_level`, null without factors, and `unacceptable_factor_count` are the entry's
global level and its factors above the acceptable level, written by the API from the method's
code whenever the entry's factors change, so the list sorts and filters by them; the database
never computes them, and the migration that added them filled them once from a copy of the
grid that a test holds equal to the code's.

`evaluation_profile_list` is a security-invoker view of the profiles, their texts and stored
levels included, with `sheet_count`, the sheets of active clients holding a factor copied from
the entry (a post's sheet or one outside the posts, archived posts' left out), `client_count`,
those clients, `in_use`, any pointer at all, archived posts and clients included,
`factor_count`, and `search_text`, the name lowercase and without diacritics; the API's list and
profile reads go through it, one grouped read for the whole library, so the list searches,
filters, counts, pages and sorts in the database.

Each function is one transaction. `save_evaluation_profile_factor` and
`apply_evaluation_profile` run as the caller. `save_evaluation_profile_factor` is
`save_risk_factor` for a profile. `apply_evaluation_profile` appends copies of a profile's
factors and measures after an evaluation's own, each pointing at the factor it was copied from
by `source_profile_factor_id`, and returns how many. It fills only the evaluation's empty
texts and never overwrites one, the exposure counting as empty while it is still "8 h /
schimb", so two profiles applied in turn fill from the first. A profile of another organization is
refused (`RSK02`), an archived profile (`RSK03`), and an archived client by its trigger
(`CLA01`).
`save_risk_evaluation_as_profile` runs as its owner, because it writes
`source_profile_factor_id`, and so checks the caller's organization itself. It creates a
profile by name with the evaluation's texts, the exposure left empty while it is still "8 h /
schimb", and copies of its factors and measures in their order, points each
of the evaluation's factors that had no origin at its copy, and returns the profile's id, or
null when the evaluation is not the caller's; a taken name fails on the unique index (`23505`).
It works for an archived client's evaluation, whose factors it leaves unlinked. The pointer is
provenance only ([ADR 015](architecture/adr-015-risk-assessment.md), amended 2026-10-05):
later changes on either side stay there. Deleting a profile factor clears it through the
foreign key, which the archived-client trigger on `risk_factors` lets through.

Members read, create, update and delete their organization's profiles and profile factors,
and create and delete profile measures. Updates are granted on the profile's `name`,
`archived_at` and texts and on the factor's descriptive columns and `sort_order`.

## Generated documents

A document is generated from a versioned Word template and from then on its `.docx` file is
the source of truth ([ADR 005](architecture/adr-005-document-generation.md)). The tables say
which file is which; the files live in Supabase Storage.

**Templates.** `document_templates` holds one row per document type (`type_key`, for example
`decision_training`), with `organization_id` null for the built-in set. A provider's own
templates will carry their organization. `document_template_versions` holds the files: a
version number, the Storage path, the SHA-256 of the file, and why the version exists
([ADR 017](architecture/adr-017-legislation-monitoring.md)). Its `kind` is `legal` when a
quoted or referred legal text changed, `correction` when the template's own content was
fixed, and `layout` when no words changed, or only words that leave the issued documents as valid as before; legal and correction versions prompt
regeneration, layout versions do not. Its `note` says what changed, in Romanian, for
members, at most 500 characters; it is null for the versions registered before ADR 017,
which all count as corrections. The master copies of the built-in set live in the
repository, with the kind and note of each file's latest change in its manifest;
`register_built_in_template_version(type, title, path, hash, kind, note, resolves)`,
reachable only with the secret key, registers one and is idempotent: the same hash is the
version it already is, with the kind and note it was first registered with, and a new hash
becomes the next version. `resolves` is the manifest's `change.resolves`, one
`{ act, consolidatedOn }` or a list, and may be left out; only a legal version takes it, and it
resolves the changes it names whether the version is new or already registered.
Members read templates and have no write policy.

**Documents.** Each client has two documentation sets, the occupational safety set and the
fire-safety set (ADR 016). `client_documents` holds a document type once per client and
`period`, with its title, its set in `document_group`, and, for decisions, the
`decision_number`, which stays the same across revisions. `period` is the half-year a
**dated** type reports on ([ADR 020](architecture/adr-020-fire-safety-from-ten-employees.md),
amended 2026-12-06), a `smallint` written as the year times ten plus the half, 20261 for
January to June 2026 and 20262 for July to December, checked by
`client_documents_period_range`, and null for every other type; the check
`client_documents_period_only_dated` sets it exactly for the dated types, today
`fire_annual_report`, mirroring `datedDocumentTypeKeys` in the contracts. The unique
constraint `client_documents_type_key` is on `(client_id, type_key, period)` with nulls not
distinct, so an undated type appears once per client and a dated one once per half-year,
each a document with revisions of its own. A number rather than text because the API and the
app count with it and it sorts in time; the yearly periods before 2026-12-06 became the second
half of their year, the half whose report from ten employees serves as the annual one. `document_generations` records
what was asked when generating: the set in `document_group` (`documentation_set`, the
default, or `fire_safety_set`, never `other`), the `issue_date` and the
`first_decision_number`, which the occupational safety set always has and the fire-safety set
has from its second stage on (ADR 018): a generation of its first stage, made before it had
decisions, left it null. A document generated again
records the first number of the run before it. Users never see it; it keeps the inputs that are not facts about the
client.

**Revisions.** `document_revisions` holds a document's content over time:

| Column                                  | Notes                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `revision`                              | 1, 2, 3… per document.                                                                      |
| `status`                                | `draft`, `issued`, or `superseded`. One draft and one issued revision per document at most. |
| `template_version_id`, `generation_id`  | What it was generated from; both null for a file that was uploaded instead.                 |
| `docx_path`                             | `<organization>/<client>/<document>/<revision>.docx`; a check ties it to the organization.  |
| `data_snapshot`                         | The data merged into the file, so the app can tell that it has changed since.               |
| `edited_at`, `edited_by`                | Last save from the editor or upload; null while the file is as generated.                   |
| `docx_sha256`, `issued_by`, `issued_at` | Set by issuing. The hash is of the file as issued.                                          |
| `superseded_at`                         | Set when the next revision is issued.                                                       |

Members write drafts only: the policies require `status = 'draft'` before and after, and
column grants limit an update to what regenerating and saving change. Issuing goes through
`issue_document_revision(id, sha256)`, which locks the document, supersedes the issued
revision if there is one, and marks this one issued with its hash (`DOC01` no such revision,
`DOC02` not a draft). During an impersonation `issued_by` records the platform admin, as
`created_by` does. A trigger then refuses any change to a revision that is not a draft, except
being superseded, to everyone including the secret key (`DOC03`): an issued revision is
evidence. A correction is a new draft revision of the same document.

**Files.** Two private buckets, limited to Word and PDF files of 20 MiB. `document-templates`
is read by members under `built-in/` and under their own organization, and written only with
the secret key. In `documents`, a member reads everything under their organization's folder
and can upload, replace, or delete a file only where a draft revision of their organization
says it lives (`is_draft_document_path`). That function and `is_readable_document_path` decide
only among the revisions `private.document_revisions_near_path` finds for the path through the
unique indexes, so a new kind of path in either rule must be found there too. Issuing a revision therefore locks its file as
well as its row, and tenancy and impersonation apply to files exactly as they do to rows,
because the policies use `current_organization_id()`. Every file of `documents` is under its
organization, the signing evidence too (`<organization>/signed-sheets/…`, `…/test-sheets/…`,
`…/signing-agreements/…`); since a member chooses a draft's path and the policies open the files
it names, no revision's path may have one of those folders second
(`document_revisions_path_not_evidence`). Supabase's database backups cover these rows but not
the files (issue #77).

### Documents behind and regeneration jobs

`documents_behind` is a view, security invoker, so every table in it answers to the caller's
policies: one row per document of an active client (not archived, stage `client`) whose newest
revision, by number, was generated from a template version older than a `legal` or
`correction` version of the same template ([ADR 017](architecture/adr-017-legislation-monitoring.md)),
or, for `own_instructions`, `training_themes`, `fire_own_instructions` and
`fire_training_themes`, built from instruction module versions the library has since replaced
or citing another set of modules than the client's current positions apply in the document's
domain ([ADR 014](architecture/adr-014-training-themes.md), amendment of 2026-10-22). The
cited versions are read from the revision's `data_snapshot`: `annexes[].versionId` for the own
instructions, `themes.ownInstructionsRevision.versionIds` and
`fireThemes.ownInstructionsRevision.versionIds` for the themes. It carries the document, the
client's name, the version the revision came from (`revision_version`), the template's newest
version with its kind and note, `edited_draft`, set when that revision is a draft saved by
hand since it was generated, `behind_template`, and `instruction_changes`, a JSON array of
`{code, title, newestVersionAt}` with `module_version`, `module_added` or `module_removed`
per module, empty for a document behind its template alone. An uploaded revision has no
template version and is never in it; neither is the service contract (group `other`), which is
regenerated from its own page, nor a dated document of an earlier period than the client's
newest of that type (ADR 020): an earlier year's report is what was written for that year.
`documents_behind_counts(organization, client)` counts its rows by document set, under the same
policies, for the organization or, with the optional client, for that client alone.

`regeneration_jobs` holds one document type regenerated for every client behind it: the
organization, `type_key`, `requested_by` (the member the documents name as their specialist),
`requested_at`, `total_count`, `done_count`, `skipped_count`, `failed_count`, and
`finished_at`, which checks keep set exactly when the three counts add up to the total. A
partial unique index allows one unfinished job per organization and type.
`regeneration_job_items` holds one row per client of a job (`job_id`, `client_id`), with a
`status` of `queued`, `done`, `skipped` or `failed`, a `detail` in Romanian for members, and,
for a client failed because data its document prints is missing, `missing`: the codes of that
data, which the Legislație page turns into rows leading to where each is filled in.

Members read their organization's jobs, and the items of the jobs they can read; nobody writes
them but the secret key, through two functions granted only to it.
`start_regeneration_job(organization, type, requested_by, clients)` opens a job with the
clients of that organization among those given, each once; one still running raises
`23505`, and one unfinished after an hour is closed first, its queued clients failed, since a
message the queue gave up on would otherwise hold the type.
`record_regeneration_item(job, client, status, detail, missing)` records what became of a client only
while it is `queued`, so a message delivered twice counts once, and finishes the job with the
last one.

`client_document_jobs` holds one per-client bulk update or bulk issue run across a
documentation set (`occupational_safety` or `fire_safety`), optionally scoped to a `section_id`:
the organization, `client_id`, `document_set`, `action` (`update` or `issue`), `requested_by`
(the member on whose behalf the documents are generated or issued), `created_by` (the real actor
when a platform admin impersonates), `requested_at`, `lease_holder`, `lease_until`, the counts
(`total_count`, `done_count`, `skipped_count`, `failed_count`), and `finished_at` (checked equal
to `done + skipped + failed = total`). A partial unique index allows one unfinished job per
client and set. `client_document_job_items` holds one ordered row per document (`job_id`,
`document_id`, `position`), snapshotting `type_key`, `title`, and for `issue` jobs the pinned
draft identity (`expected_revision_id`, `expected_edited_at`, `expected_generation_id`), plus
`attempt_count`, `status` (`queued`, `done`, `skipped`, `failed`), `reason`, `detail`, and
`missing`.

Members read their organization's jobs and items; only the secret key writes them, through
`start_client_document_job`, `claim_client_document_job`, `release_client_document_job`,
`bump_client_document_job_item_attempt`, `record_client_document_job_item`,
`expire_stale_client_document_jobs`, and `issue_client_document_revision`. The last is a
service-role counterpart to `issue_document_revision` that takes the organization and issuer
explicitly and atomically checks the pinned `(expected_edited_at, expected_generation_id)` before
issuing, raising `DOC03` if the draft changed in place while the job ran.

### The service contract's group, and documents for owners only

`client_documents.document_group` is `documentation_set`, the default, which is the
occupational safety set, `fire_safety_set` (ADR 016), or `other` (ADR 007), which holds the
service contract. The value predates client files, which are the "other
documents" of the app (ADR 013) and live in a table of their own. `owners_only` marks a
document that only an owner reaches, and a check constraint keeps a `service_contract` from
being anything else, whoever writes the row.

A member may update one column of `client_documents`, `decision_number`, and only while the document
has no revision (`document_has_revision`): generating again renumbers a decision whose drafts were
deleted.

`can_access_document(id)` is the one answer for every way to a document: the select and
insert policies of `client_documents` carry the same condition, the write policies of
`document_revisions` call it and its read policy asks the same of `client_documents` in a
subquery (a function call per row read was slow; the subquery runs under the caller's policy
on `client_documents`, which is the same rule), `is_readable_document_path` makes the read policy of the
`documents` bucket ask it (reading used to be by the organization's folder alone, which a
specialist who learned the path of a contract would have passed), `is_draft_document_path`
asks it before a file is written, and `issue_document_revision`, which runs past the
policies, answers `DOC01` for a document the caller cannot reach. None of these, nor the
freeze under an archived client, looks at the group, so the fire-safety set is read, written
and frozen as the occupational safety set is. The lead trigger on `client_documents` refuses
both sets and nothing `other`, so a lead has its contract.

### Service contracts

`service_contracts` holds what the app reads about a contract: `contract_number` and
`contract_date` (the provider's own register, a number used once per organization and year),
`start_date`, `duration_months` and `renews_automatically`. Every contract covers both
services, so none is recorded (ADR 007, amendment of 2026-11-11). Owners only, to read as well. It is its own table
because a policy hides rows and not columns and the team reads a client's row, and its key is
its own because an amendment later is a second row; for now a client has one. Prices are not
stored: they live in the file, where they are binding. The archived-client trigger applies.

### Sends of a service contract

`service_contract_sends` keeps each time an owner emailed an issued contract: `revision_id`,
`sent_to`, the owner's `note`, the provider's message id, `sent_by`, `sent_at`. Rows are
written once and never changed by members (no update or delete grant). Owners insert, and only
for an issued revision of a document they can reach; they read the sends of the documents
their policy on `client_documents` lets them read.
"Sent" is about the revision in force: a revision issued after the last send has none. The
table has one foreign key to `document_revisions`, not also a composite one, because PostgREST
embeds through it and two would make the relationship ambiguous.

Each send also carries its return link (ADR 007, amended): `token_hash`, the SHA-256 of the
token in the email, unique; `return_expires_at`, sixty days on; and `return_uploads`, how many
files came through it, bounded to twenty. The secret key alone writes the last two, from the
public routes. An owner can read the hash of their own sends, which lets them mint nothing
they could not already do: the link only uploads a copy to a contract they attach copies to.

### Signed copies

`document_signed_copies` keeps what came back signed for an issued revision (ADR 007): one
row per revision (`revision_id` is the key), with `storage_path` and `sha256`. It is a table
and not columns of `document_revisions` because an issued revision never changes, which a
trigger and the column grants both hold, and a signed copy arrives after issuing and can be
replaced. `check_signed_copy` refuses a draft (`DOC04`), a revision of another document, and
any path but the revision's own, `<organization>/<client>/<document>/<revision>.signed.pdf`,
beside the Word file and the PDF. `source` says who put it there, `owner` in the app or
`client` through the return link, and `confirmed_at` with `confirmed_by` when an owner accepted
it; a check keeps an owner's own copy confirmed from the start, so only a client's copy waits,
as the **received copy** that does not yet make the contract signed. Whoever reaches the
document reads, attaches, replaces, confirms and removes (reads through the caller's policy on
`client_documents`, writes through `can_access_document`), so a
contract's copy is its owners'. The
archived-client trigger applies. Files follow the row as a draft's files do: the row first,
then `is_signed_copy_path` lets the object in; `is_readable_document_path` reads the third
file beside a revision. A superseded revision keeps the copy it had.

## Client files

`client_files` holds the files a provider keeps about a client or a lead that the app did not
write and does not read ([ADR 013](architecture/adr-013-client-files.md)): one row per upload,
with the same `client_id`, `organization_id` and composite foreign key as `employees`. They
are not documents: no type, no revisions, and a file is replaced by uploading another and
deleting the first.

| Column                 | Notes                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `name`                 | 1 to 200 characters; the API starts it as the uploaded file's name without its extension.   |
| `note`                 | Optional free text, up to 2000 characters.                                                  |
| `owners_only`          | Hides the row and its file from specialists. False by default.                              |
| `original_file_name`   | The name it was uploaded under, up to 255 characters; the download carries it.              |
| `mime_type`            | PDF, JPEG, PNG, `.docx`, `.doc`, `.xlsx` or `.xls`, by a check constraint.                  |
| `size_bytes`, `sha256` | 1 byte to 25 MiB, and the SHA-256 of the content in hex.                                    |
| `storage_path`         | Generated as `<organization>/<client>/<id>.<extension>` from the type; unique.              |
| `uploaded_by`          | The signed-in user, the platform admin during an impersonation; null once the account goes. |
| `employee_id`          | Optional: the employee of the same client the file is about (ADR 021); set at upload only.  |

Members read their organization's files, except that a file for owners only is an owner's
alone. A member inserts a row as its uploader, for an active client of their organization, or
for a lead when they are an owner, and only an owner inserts one for owners only. The uploader
and any owner update and delete the files they can see; column grants limit an update to
`name`, `note` and `owners_only`.

A file can belong to one of the client's employees ([ADR 021](architecture/adr-021-training-records-and-individual-sheets.md)),
such as the photograph of a paper training sheet: `employee_id` with `client_id` references
`employees (id, client_id)`, so the employee is always the file's client's, and `on delete
restrict` since employees are never deleted. The column grants leave it out of an update, so
a file stays with the employee it was uploaded for. `client_files_employee_id_idx` on
`(employee_id, created_at desc)` serves an employee's list. The policies do not change: who
sees a file does not depend on whose it is.

The archived-client trigger applies (`CLA01`). `protect_client_file_visibility` runs before
every insert and update: a lead's file is for owners only (`CFL01`) until the lead is
promoted, and only an owner changes `owners_only` (`42501`), since the update policy also lets
the uploader in. It is a trigger rather than a policy so that the API can name the reason. The
secret key passes the second check, not the first.

The files live in the private `client-files` bucket, which accepts the same seven types up to
25 MiB, the size an employee import takes a sheet at (ADR 032). No character of a user's file
name reaches a path. The row comes first: the read policy asks `is_readable_client_file_path`,
true for a path a row the caller can see names;
the upload and delete policies ask `is_writable_client_file_path`, which also wants the caller
to be the uploader or an owner and the client to be active. There is no update policy, so an
object is never replaced. Supabase's database backups do not include these files, and unlike a
generated document they exist nowhere else.

A client file can come from an import from documents ([ADR 030](architecture/adr-030-import-from-documents.md)):
`import_id` names the import whose folder it belongs to, and `import_path` the folders it sat in
inside the upload, with `/` between them, null at the top of the folder and for a file uploaded
on its own. `client_files_import_idx` on `(import_id, import_path)` lists a folder. `import_id`
holds to the same organization by the composite key to `imports (id, organization_id)`, and the
import is kept as long as one of its files is (`on delete restrict`). An employee's file from
an employee import ([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md))
also names, in `import_file_id`, the import's file it is a copy of, since one photograph can be
a file of several employees (`client_files_import_file_idx`; set null if that row goes, and only
with an `import_id`), and in `import_page` the page of a PDF whose image it is (1 to 10,000, only
with an `import_file_id`). Only confirming an import fills these columns: the column grants
leave them out of a member's insert.

## Imports from documents

An **import** ([ADR 030](architecture/adr-030-import-from-documents.md)) holds a client's
uploaded files and the proposal a model read from them until a member confirms or abandons it.
Created by `20261028100000_imports` and `20261028100100_import_functions`; `read_characters`,
`usage_by_step` and the step of `record_import_usage` by `20261029100000_import_bookkeeping`;
the reading version, the reading flags, the report and the improvement copies by
`20261104200000_import_copies`, and the copies' completion and `expensive_alerted_at` by
`20261104210000_import_copies_completed` ([ADR 037](architecture/adr-037-import-quality-and-alerts.md));
the admin area's list of them, `admin_list_imports`, by `20261105100000_admin_imports`, and its
copies' completion by `20261105140000_admin_list_imports_copy_completed` ([Audit log](#audit-log));
the substances `apply_client_import` writes by `20261111140000_import_substances`.

`imports` has one row per import, with `organization_id`:

| Column                                                             | Notes                                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `kind`                                                             | `import_kind`: `client` (the documentation pack) or `employees` (training sheets, always into an existing client).                                                       |
| `client_id`, `into_existing_client`                                | The client, by the composite key to `clients (id, organization_id)`: set from the start for an existing client, on confirming for a new one; the flag says which it was. |
| `status`                                                           | `import_status`: `uploading`, `preparing`, `sorting`, `reading`, `checking`, `ready`, then `confirmed`, `abandoned` or `failed`.                                         |
| `failure_reason`                                                   | In Romanian, for members; required with `failed`.                                                                                                                        |
| `company_name`, `company_cui`                                      | The company the documents are about, once the reading found it.                                                                                                          |
| `source_import_id`                                                 | The import whose uploaded files this one took over, when the documents named several companies; the API copies their objects.                                            |
| `proposal`, `changes`                                              | JSON objects: what the model proposed with its sources and the checks' results, and what the member changed, kept or unticked. Null before review and once dropped.      |
| `version`                                                          | Counts the saves of `changes`; a save and the confirmation name the version they were made on.                                                                           |
| `quality`                                                          | Value-free counts per section of how many proposed values were changed, unticked or kept, stored at confirming.                                                          |
| `input_tokens`, `cached_input_tokens`, `output_tokens`, `cost_usd` | Every model request of the import, the cost in US dollars as `numeric(12, 6)`.                                                                                           |
| `usage_by_step`                                                    | The same four counts by step, `sorting` (the pack, a scan's first page), `scanning` (scanned pages) or `reading`, each an object keyed by the four column names.         |
| `read_characters`                                                  | The characters sent to the reading model, which the 600,000 cap counts: set on sorting, past the cap too, and again when a set-aside file is sent back. Null before.     |
| `created_by`, `created_at`, `started_at`, `ready_at`, `failed_at`  | Who started it, as the real user during an impersonation, and when each step was reached. Checks tie each stamp to its status.                                           |
| `confirmed_at`, `confirmed_by`, `abandoned_at`                     | The end. A confirmed import has its client.                                                                                                                              |
| `files_copied_at`, `proposal_dropped_at`, `objects_removed_at`     | The API copied the folder into `client-files`; the proposal was dropped; the API removed the import's objects, which needs the other two.                                |
| `reading_version`                                                  | JSON object: the model of each step and a short hash of the prompts and schemas that read the import.                                                                    |
| `reading_flags`                                                    | JSON object of value-free counts that describe the reading: files by kind, what was found, the checks' flags. Never what was read.                                       |
| `reported_at`, `reported_by`                                       | When a member reported a problem with the import, through the API, and who; `reported_by` needs `reported_at`, and is set null when that account is deleted.             |
| `expensive_alerted_at`                                             | When support was told the import with its parts cost more than $1; set from null once.                                                                                   |

`updated_at` moves on every change but a report (`reported_at`, `reported_by`) and
`expensive_alerted_at`, by a `when` on its trigger, as on `import_library_parts` but a report: the
14 days of a ready import and the 6 hours before a reading part counts as stalled run from it.

The closed imports, the confirmed and abandoned ones, are ordered by the computed field
`closed_at(imports)`: `confirmed_at` or `abandoned_at`, which for a failed import abandoned is its
`failed_at`. `imports_closed_idx` indexes the same expression after the organization and kind. It
is not a stored generated column, which would stop `imports_set_updated_at`, whose `when` reads
`to_jsonb(new)`, from being created again.

`import_files` has one row per uploaded file, with `import_id` and `organization_id` by the
composite key to `imports (id, organization_id)`, deleted with the import:

| Column                                                             | Notes                                                                                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `upload_path`, `original_file_name`                                | Where the file sat in the upload, its folders and its name, and the name alone, up to 1024 and 255 characters.                                                                 |
| `mime_type`, `size_bytes`, `sha256`                                | PDF, `.doc`, `.docx`, JPEG, PNG or HEIC (`image/heic` or `image/heif`); 1 byte to 25 MiB, the trigger holding each kind to its own cap.                                        |
| `storage_path`                                                     | Generated as `<organization>/<import>/<id>.<extension>` from the type; unique.                                                                                                 |
| `state`                                                            | `import_file_state`: `uploading` until its object is stored, `uploaded`, `prepared`, then `read`, `set_aside`, `for_employees`, `other_company` or `failed`.                   |
| `document_kind`, `reason`, `company_name`, `company_cui`           | What the sorting took the file for (a key `packages/import` names), why it was set aside or failed (in Romanian), and the company it names.                                    |
| `document_domain`                                                  | `instruction_domain` of own instructions and training themes, `ssm` or `su`, from the sorting: the library part they are read for (ADR 034). Null for other kinds, by a check. |
| `page_count`, `is_scan`                                            | From the extractor.                                                                                                                                                            |
| `declared_pages`                                                   | A PDF's pages as the browser counted them for an employee import, which its start is charged for; null for a photograph or when not counted.                                   |
| `text_path`                                                        | The text taken out of it, beside it as `<id>.txt` or `<id>.json`, by a check.                                                                                                  |
| `derived_path`, `derived_size_bytes`, `derived_sha256`             | The `.docx` of a `.doc` (`<id>.docx`) or the upright JPEG of a photograph (`<id>.jpg`, a JPEG's `<id>.jpeg`), beside it by a check; the three together.                        |
| `input_tokens`, `cached_input_tokens`, `output_tokens`, `cost_usd` | The requests that read this file on its own, a scan or a photograph; the import's totals include them.                                                                         |
| `client_file_id`                                                   | The client file it became in the import folder; set null if that file is deleted.                                                                                              |
| `source_file_id`                                                   | An employee import's copy of a sheet photograph a confirmed client import found (`for_employees`): that client import's file; set null if that row goes.                       |

`import_page_images` (`20261101170000_employee_sheet_pages`) holds, per `(import_file_id,
page)`, the `size_bytes` (up to 25 MiB) and `sha256` of the JPEG of a PDF's page an employee
import read, which the pipeline keeps beside the PDF at `<id>.page-<n>.jpg` before reading the
page: what becomes the file of the page's employee. Its rows go with their file; only the secret
key reads and writes them, and `apply_employee_import` reads them as its owner.

`limit_import_files` locks the import and refuses a file once the import is past `uploading`
(`IMP01`), or one past the caps of the import's kind (`IMP05`): a client import holds 150 files
and 100 MiB, each at most 20 MiB; an employee import 500 files and 1 GiB, each at most 25 MiB
([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)). It checks the size again when `size_bytes` grows, since the browser declares it and
the API writes the stored object's real size over it. `protect_import`
refuses an import into an archived client (`CLA01`) or a lead (`CLL01`), for the secret key too,
since the API writes imports with it, and keeps a confirmed or abandoned import at its step
(`IMP06`).

**Who reads and writes.** Members of the organization read its imports and their files; an
import into a client is read only by those who read the client, since the policy asks for the
client under the caller's own policies. Nobody signed in inserts, updates or deletes either
table, the reading version, the flags and the report included; a member reports a problem
through the API. The API creates imports and their files' rows with the secret key, after checking the
member, and its queue consumer records the steps, the files' states, the proposal and the
usage the same way, the usage through `record_import_usage(import, file, step, input, cached,
output, cost)`, which adds to the import's totals and to its step in `usage_by_step` and, given a
file, to that file; a step other than `sorting`, `reading` or `scanning` is refused (`22023`). A member's decisions are four
functions that run as their owner and find the import as the select policy does, answering
`P0002` for one the caller cannot see: `save_import_changes(import, expected version, changes)`
stores the review and returns the next version, `abandon_import(import)` ends any import not
yet confirmed or abandoned, keeping a failed import's `failed_at` as its `abandoned_at`,
`split_import` takes another company's files into a new import, and `apply_client_import`
confirms. Both of the first refuse an import that is not ready (`IMP01`) and a stale version
(`IMP02`); abandoning refuses an ended import (`IMP01`).

**Splitting.** `split_import(import, file ids)` locks the import, so two splits of the same
files at once take turns, and in one transaction creates an `uploading` import for a new client
with `source_import_id` and `created_by` the caller, holding copies of the files' rows. It
returns `{"import_id", "files": [{"source_path", "target_path"}]}`: the objects the API then
copies within the bucket before it starts the new import. It refuses an import that is not
reading, checking, ready, confirmed or failed (`IMP01`), a file that is not one of the import's
`other_company` files (`IMP07`), and a file whose path is already in an import split from this
one and not abandoned (`IMP08`).

**The bucket.** `imports` is private, takes PDF, `.doc`, `.docx`, JPEG, PNG, HEIC, plain text
and JSON, up to 25 MiB, an employee import's largest file; the trigger keeps a client import's
files to 20 MiB. As for client files, the row comes first: members upload only to the
`storage_path` of a row of theirs that is still `uploading`, in an import still `uploading`,
whose client, if any, is active (`is_uploadable_import_path`); they read any path a row of theirs
names, the original, its text or its converted file (`is_readable_import_path`, which finds the
row by the file id in the path). Both run as the caller, so the policies of the rows decide. Text, converted files and every removal are the
API's.

**Confirming.** `apply_client_import(import, expected version, payload)` writes everything in one
transaction and returns `{"client_id", "files": [{"client_file_id", "source_path",
"target_path"}]}`. It refuses another kind of import (`22023`), one not ready (`IMP01`), a stale
version (`IMP02`), an existing client that is archived (`CLA01`) or whose CUI is not the
documents' `company_cui` or the payload's `cui` (`IMP03`), and a new client whose CUI the
organization already has (`IMP04`). Every row passes its constraints and triggers, so an
employee without a position gets the one named like their job title, a position's equipment
decision follows its entries, a substance under any state but `listed` is refused (`SUB02`) and
`none` while the client lists substances (`SUB01`), and a registered office with no activity is
refused without another active workplace (`WPL01`, judged once the workplaces are written rather
than at the commit) or while a current employee is assigned to it (`WPL02`).

The payload is shaped like the tables, not like the proposal; the API maps one onto the other.
Each object refuses a field it does not name (`22023`), and a column field takes the column's
values, JSON null or absent leaving the default:

```text
{
  "client": { "legal_name", "cui", "vat_payer", "caen_code", "trade_register_number",
    "county_code", "locality", "address_line", "legal_representative_name",
    "legal_representative_role", "contact_name", "contact_email", "contact_phone",
    "periodic_training_minutes", "administrative_training_interval_months",
    "administrative_training_not_applicable", "worker_training_interval_months",
    "worker_training_not_applicable", "training_first_month", "training_day_from",
    "training_day_to", "replace" },
  "workplaces": [{ "key", "id", "replace", "name", "is_registered_office", "kind",
    "county_code", "locality", "address_line", "activity", "floor_area_m2",
    "extinguisher_norm", "assembly_point", "combustible_materials", "ignition_sources",
    "fire_risk_equipment", "specific_measures", "office_has_activity" }],
  "job_positions": [{ "key", "id", "replace", "name", "staff_category", "work_zone",
    "activities", "training_interval_months", "needs_protective_equipment" }],
  "equipment": [{ "job_position_key | job_position_id", "risk", "item", "quantity",
    "duration_months", "allocation" }],
  "employees": [{ "key", "job_position_key | job_position_id", "workplace_key | workplace_id",
    "last_name", "first_name", "job_title", "hired_at", "cnp", "employee_number", "email",
    "phone", "contract_number" }],
  "responsible_persons": [{ "employee_key | employee_id", "workplace_key | workplace_id",
    "full_name", "job_title", "roles" }],
  "fire_safety": { "periodic_training_hours", "administrative_training_interval_months",
    "worker_training_interval_months", "training_first_month", "training_day_from",
    "training_day_to", "smoking_policy", "smoking_place", "waste_kinds", "waste_contractor",
    "waste_collectors", "has_third_parties", "substances_state", "replace" },
  "fire_equipment": [{ "workplace_key | workplace_id", "kind", "agent", "capacity", "wheeled",
    "label", "location", "manufactured_year", "last_service_on", "next_service_on",
    "maintainer" }],
  "fire_installations": [{ "workplace_key | workplace_id", "kind", "description",
    "maintainer", "last_check_on", "next_check_on" }],
  "fire_substances": [{ "name" }],
  "quality": { "<section>": { "changed": 0, "unticked": 0, "kept": 0 } }
}
```

- Only `client` is required. A new client's import creates the client from it.
- An existing client's import fills the client's empty columns and keeps the others, except
  those listed in `replace`, the columns where the member took the documents' value. A
  training interval and its "not applicable" are one choice: an interval fills only a client
  that has not declared the category not applicable, and replacing it clears the declaration;
  "not applicable" fills a category that has no interval. Since ADR 039 the payload sends no
  "not applicable", gives each category with kept posts an interval (the law's longest where
  the documents and the member give none), and lists the interval in `replace` where the
  client had declared the category not applicable.
  `cui`, when given, must be the client's.
- A workplace or a job position with `id` is an existing row of the client, filled the same
  way; a job position without `id` named like an active one of the client is that one, as the
  unique index on the name says. A job position's `needs_protective_equipment` is `false` or
  absent (`22023` otherwise): it fills an undecided position, and the position's entries are
  what decide that it needs some. The client's `client_fire_safety` row is filled the same way
  when it exists. An empty array counts as empty. Every other item is a new row.
- `key` is any string unique within its list. An item names a row of another list by its `key`
  in the payload, or by the `id` of an existing row of the client, which the composite foreign
  keys hold to the same client.
- The one employee the client import creates is the workers' representative (ADR 010): an
  `employees` item, with the hire date the member gave, and a `responsible_persons` item naming
  it. The API's rule that gives a new employee the client's only workplace does not run here;
  the payload names the workplace.
- A room, where fire-safety means stand, is a unit's `location`. Buildings and maintenance rows
  are not imported.
- An existing client's `substances_state` of `undecided` counts as empty, so the documents' answer
  fills it ([ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md)). A
  `fire_substances` item is a substance by its name only, its classification and quantity left
  for a member; it is added after `fire_safety`, at the end of the client's order, unless the
  client has one of that name, compared trimmed and in lower case.
- A workplace's `office_has_activity` false is taken only by the registered office (the table's
  check); an existing workplace keeps its own answer unless `replace` names it (migration
  `20261111160000_import_office_activity`, [ADR 041](architecture/adr-041-su-import-questions-and-suggestions.md)).
- `quality` is stored on the import as given. Its `suggestedValues` section counts the suggested
  values (ADR 041): kept unchanged as `kept`, `changed`, and left empty as `unticked`.

Then the import folder: a client file for every file of the import except those still
`uploading` and another company's, named after the file without its extension, in the folders
of its `upload_path`, uploaded by the member who created the import. A HEIC photograph becomes
its JPEG, `IMG_0042.jpg`, with the converted file's size and hash; one never converted is left
out, since `client-files` does not take HEIC. A set-aside file is still in the folder; the app
marks it "necitit" from its import file's `state`. Each import file gets its `client_file_id`,
and the import is confirmed with its client, `confirmed_by` and `quality`.

The API then copies each `source_path` in `imports` to its `target_path` in `client-files`,
treating an object already there as copied, and sets `files_copied_at` with the secret key.
`import_folder_copies(import)` lists the same copies again, under the caller's policies, for a
copy that was interrupted. For an employee import it lists each file it made, from the
photograph's converted JPEG, the page's image (`<id>.page-<n>.jpg`) or the PDF as it is.

**Confirming an employee import.** `apply_employee_import(import, expected version, payload)`
([ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)) writes everything
in one transaction and returns `{"client_id", "employees": {"<key>": id}, "training_record_ids",
"test_result_ids", "files": [{"client_file_id", "source_path", "target_path"}]}`: the records
and results whose rows the API brings up to date on stored signed sheets, and the objects it
copies as for a client import. It refuses an import the caller cannot see (`P0002`), another
kind (`22023`), one not ready (`IMP01`), a stale version (`IMP02`) and an archived client
(`CLA01`). The payload is what `toEmployeePayload` in `packages/import` builds, every object
refusing a field it does not name (`22023`):

```text
{
  "employees": [{ "key", "id", "replace", "job_position_id", "workplace_id", "last_name",
    "first_name", "cnp", "employee_number", "birth_date", "birth_place", "home_address",
    "residence_address", "education", "qualification", "blood_group", "rh_factor", "job_title",
    "hired_at", "commute_route", "commute_means", "commute_means_other", "commute_minutes",
    "status", "terminated_at" }],
  "trainings": [{ "key", "domain", "phase", "held_on", "duration_minutes", "material",
    "trainer_name", "trainer_job_title", "verifier_name", "verifier_job_title",
    "supplementary_reason", "records": [{ "employee_key", "admitted_on", "admitted_by_name",
    "admitted_by_job_title" }] }],
  "test_results": [{ "employee_key", "domain", "test", "taken_on", "material",
    "examiner_name", "examiner_job_title" }],
  "files": [{ "employee_key", "import_file_id", "page" }],
  "quality": { "<section>": { "changed": 0, "unticked": 0, "kept": 0 } }
}
```

- An employee without `id` is created on the active position of the client it names; one
  without a position is refused (`22023`), so `default_employee_job_position` never makes a
  position from a job title. One with `id` is an active employee of the client (`22023`
  otherwise), filled as an existing client is: empty columns filled, those in `replace` taken.
  A workplace is an active one of the client, and never a registered office where no activity
  takes place unless the employee already works there (ADR 041; `22023`, migration
  `20261111180000`).
- The other lists name an employee by the `key` of one of `employees` (`22023` otherwise).
- A training is held from paper (`source` `paper`), with one record per attendee, at most one
  each (`22023`), carrying the name of the attendee's position as the occupation, as the app's
  own save does; the admission goes on a workplace record. Its duration, material, trainer and
  trainer's function are left out where the sheet does not write them (ADR 042, migration
  `20261112160000`); a duration given is a whole number of minutes from 1 to 600, and its day is
  not after today in Romania: both are refused as checks of `trainings`,
  `trainings_duration_range` and `trainings_held_on_past` (`23514`).
- A test result is a paper one, grade `admis`, with its examiner, both or neither, left out where
  the sheet names none; a day after today is refused as
  `test_results_taken_on_past`, and a second hiring result of a domain for the same employee as
  `test_results_hiring_once` (`23514`).
- A file is one of the import's files, past `uploading`: a client file of the employee in the
  import's folder, at its top, uploaded by the member who created the import; a photograph as its
  converted JPEG. A PDF goes page by page: `page` names one whose image `import_page_images`
  holds (`22023` without it, for a page with no image, or for `page` on a photograph), and the
  employee's file is that JPEG, `<name> — pagina <n>.jpg`, so a PDF holding several people's
  sheets gives each only their own pages. The PDF itself becomes, once, a client file of the
  client (no employee) in the import's folder, in the folders of its `upload_path`, unless it is
  a copy of a sheet found in the client's documentation pack (`source_file_id`), which is among
  the client's files already. A file or page listed for several employees is a file of each, and
  listed twice for the same employee, one. Its import file's `client_file_id` stays null.
- The import is confirmed with `confirmed_by` and `quality`.

**Retention.** Functions for the secret key, which a daily job of the API calls. Removing
objects is in two calls, so that a failed removal leaves the rows to list them again the next
day: a list, `(import_id, paths)` per import with every object path of its files, which changes
nothing, then, with the ids whose objects the API removed, the change.

- `fail_stalled_imports(stalled reason, left reason)` fails, from today, an import `preparing`,
  `sorting`, `reading` or `checking` when neither it nor any of its files changed for 6 hours,
  with the first reason, and one `uploading` or `ready` with no change for 14 days, with the
  second, and returns their ids.
- `list_abandoned_imports()` then `delete_abandoned_imports(ids)`: the imports abandoned, or
  failed, more than 14 days ago, deleted with their files' rows. An import a client file names is
  left out, so it cannot stop the others on its foreign key.
- `drop_import_proposals()` nulls `proposal` and `changes` 30 days after confirming, sets
  `proposal_dropped_at`, and returns how many.
- `list_import_objects_to_remove()` then `mark_import_objects_removed(ids)`: every object of an
  import whose proposal is dropped and whose folder is copied, the originals, the texts and the
  converted files; marking clears the files' `text_path` and `derived_path` and sets
  `objects_removed_at`. The originals of a folder not yet copied stay, since they are its only
  copy. The import keeps its dates, its people, its counts and its cost, and its files' rows
  stay.

The change functions take only ids the list would still give, and return those they changed.

**Library proposals.** `import_library_parts` (`20261102130100_import_library_parts`,
[ADR 034](architecture/adr-034-own-instructions-as-app-text.md), "Where it sits in the import")
holds what a client import proposes for the organization's own libraries, one row per
`(import_id, part)`, deleted with the import. `part` is `import_library_part`:
`instructions_ssm` or `instructions_su`, or, since `20261102180000_risk_evaluations_library_part`,
`risk_evaluations` ([ADR 036](architecture/adr-036-risk-library-and-import.md)), the pack's risk
assessment and prevention plan read for the risk library and the client's evaluation sheets.
`import_library_part_domain(part)` answers the instruction domain an instructions part reads, and
null for `risk_evaluations`, which has none.

| Column                                                             | Notes                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `status`                                                           | `import_library_part_status`: `reading` (_se citește_), `to_review` (_de verificat_), `nothing_new` (_nimic nou_), `failed` (_nu s-a putut citi_), `confirmed` (_confirmat_), which is final (`ILP07`).      |
| `attempt`                                                          | 1, then one more for each "Citește din nou"; the credits' key and the queue message name it.                                                                                                                 |
| `failure_reason`, `failed_at`                                      | In Romanian, for members; together with `failed`.                                                                                                                                                            |
| `proposal`, `changes`, `version`                                   | What the reading proposed (`InstructionsProposal`, or `RisksProposal` for `risk_evaluations`, of `packages/import`), the member's changes, and the count of their saves. Dropped with the import's proposal. |
| `input_tokens`, `cached_input_tokens`, `output_tokens`, `cost_usd` | The part's model requests; the import's totals include them, under the step `instructions` of `usage_by_step`, or `risks` for `risk_evaluations`.                                                            |
| `read_at`, `confirmed_at`, `confirmed_by`, `proposal_dropped_at`   | When it was read and confirmed, and by whom; when its proposal was dropped.                                                                                                                                  |
| `quality`                                                          | Value-free counts per section of how many proposed values were changed, unticked or kept, as on `imports`.                                                                                                   |
| `reading_version`, `reading_flags`, `reported_at`, `reported_by`   | As on `imports`, for the part.                                                                                                                                                                               |

A part is not confirmed after 14 days from its client's confirmation: it has expired. Members read
the parts of the imports they read; only the secret key writes them, the usage through
`record_library_part_usage(import, part, input, cached, output, cost)`. A member's decisions,
which find the import as `lock_visible_import` does (`P0002`):

- `save_import_library_part_changes(import, part, expected version, changes)` stores the review of
  a part `to_review` or `nothing_new`, before the client is confirmed too, and returns the next
  version; `ILP01` for a part not ready, `ILP02` for a stale version.
- `retry_import_library_part(import, part)` sends a failed part of a ready or confirmed import
  back to `reading` under its next attempt, which it returns (`ILP06` otherwise).
- `apply_instruction_import(import, part, expected version, payload)` confirms an instructions
  part in one transaction (`22023` for `risk_evaluations`). It refuses a part before its client is confirmed (`ILP03`), past its 14 days
  (`ILP04`), not ready (`ILP01`) or stale (`ILP02`). The payload, built by the API from the
  proposal and the changes, each object refusing a field it does not name (`22023`):

```text
{
  "create": [{ "title", "category", "body", "text_hash", "job_position_ids": [uuid] }],
  "use": [{ "module_id", "job_position_ids": [uuid] }]
}
```

`create` adds a module of the part's domain with its first version, the `text_hash` computed by
the API as for every version; a title an active module has is refused with `ILP05`, naming it.
`use` takes an active module of the domain as it is (`22023` otherwise). Each applies to the
client's active posts it names (`22023` for another), skipping a post that applies it already,
so the posts' decisions follow their links as usual. Everything carries the member as
`created_by`, and the function returns `{"created": [ids], "used": [ids], "links": n}`.

`apply_risk_import(import, part, expected version, payload)` (`20261102180100_apply_risk_import`)
confirms the `risk_evaluations` part the same way, with the same checks and codes (`22023` for
another part), as its owner and within the import's organization. The payload, built by
`riskImportPayload` of `packages/import`:

```text
{
  "entries": [{ "key", "name", "means_of_production", "work_environment", "exposure",
                "factors": [factor] }],
  "evaluations": [{ "sheet", "kind", "job_position_id", "name", "mode",
                    "means_of_production", "work_environment", "exposure",
                    "factors": [factor + "source"] }]
}
factor: { "key", "component", "group", "description", "gravity_class", "probability_class",
          "measures": [{ "kind", "description" }], "actions", "deadline",
          "responsible_person", "observations" }
source: null | { "entry", "factor" } | { "profile_factor_id" }
```

Each of `entries` becomes a library entry with its texts and factors, their measures and plan
fields as defaults; a name any entry has, archived ones included, is refused with `ILP05`, naming
it. Each of `evaluations` is written to the client's evaluation of its active post
(`job_position_id`), its sensitive groups, or the `other` one of its `name`, ignoring case,
created when missing, which moves the client's sensitive groups state to evaluated as usual. Only
the evaluation's empty texts are filled, the exposure while it is still "8 h / schimb". `mode`
`append` adds the factors after its own, `replace` deletes its own first; a post left as it is
is not in the payload (`22023` for any other mode). Each factor points, by
`source_profile_factor_id`, at the factor of an entry the payload creates, named by their keys,
or at a factor of an active entry (`22023` for an archived one or another organization's). The
classes and lengths are the tables' checks (`23514`), and an archived client is refused by its
trigger. Everything carries the member as `created_by`, and the function returns
`{"created": [entry ids], "evaluations": [evaluation ids], "factors": n}`.

**A part's credits.** The API charges a part's reading when it sends the request,
`charge_credits` with `library_part`, 25 credits for SSM, 10 for SU and 15 for the risk
evaluations, the key
`library_part_charge_key(import, part, attempt)`, and never refuses it. When a part goes from
`reading` to `failed`, the trigger `import_library_parts_refund_credits` gives back that
attempt's charge (`refund_library_part_credits`): a part fails before its request is sent or on
our side. `fail_stalled_library_parts(reason, risks reason)` fails a part of a ready or confirmed
import still `reading` 6 hours after its last change, with the reason of its library; those of an abandoned or failed import stay as they are
and go with it. `drop_import_proposals()` drops the parts' proposals with their import's.

**Improvement copies.** What ADR 037 keeps of every import and library part for 12 months, to
improve the reading, lives in the private `import-copies` bucket: the import's under
`<organization>/<import>/`, a part's under `<organization>/<import>/parts/<part>/`. The bucket
takes what `imports` takes, up to 25 MiB a file, and has no policy on `storage.objects`, so only
the secret key reaches it; the app never reads it. `import_copies` records each copy, one row per
`(import_id, part)`, `part` null for the import's own: `organization_id`, `written_at`, when the
API last began writing it, `completed_at`, when it finished (null while being written or after it
stopped halfway), `expires_at` and `removed_at`; `completed_at` and `removed_at` cannot come
before `written_at`. It names the import without
a foreign key, since an abandoned or failed import's row goes after 14 days and its copy stays;
the organization restricts its deletion, so deleting an organization empties its
`import-copies/<organization>/` folder and these rows first. Only the secret key reads or writes
the table. Functions for the secret key:

- `record_import_copy(import, part default null)` records that the API begins the copy and returns
  `expires_at`, 12 months after the end: the import's confirmation, abandonment or failure; the
  part's confirmation or failure, else its import's abandonment or failure, else 14 days after its
  import's confirmation, when the part expired. Recording again moves `written_at` and
  `expires_at` and clears `removed_at` and `completed_at`, so a failed part read again and confirmed counts from its
  confirmation. It answers `P0002` for no such import or part, and `IMP09` for one not ended.
- `complete_import_copy(import, part default null)` sets `completed_at` once the copy's
  `record.json` is written and returns it; `P0002` for a copy not recorded or removed.
- `list_expired_import_copies()` then `mark_import_copies_removed(ids)`, as the retention above:
  the copies past `expires_at` and not removed, each with `copy_id`, `organization_id`,
  `import_id`, `part` and `folder` (without the final slash), which the daily clean-up empties,
  an import's without its `parts/` folders, which expire on their own, before it marks them.

Within a copy's folder the API writes `files/`, every object of the import's folder in `imports`
copied by Storage, and `record.json`, the import's row, files, proposal, changes and counts; a
part's folder holds its own `record.json` and, under `files/`, the objects named after the part.
The API sets `reading_version` when an import leaves `preparing` and when a part's reading ends,
`reading_flags` when a reading ends or the pipeline fails it, and a part's `quality` after its
confirmation, which `apply_instruction_import` and `apply_risk_import` do not take; the shapes are
in the [API](api.md#improvement-copies-and-alerts).

**Sheet photographs a client import found.** A confirmed client import keeps the training sheets
it sorted as `for_employees` as plain files of the client's import folder. An employee import
takes them as copies, made by the API from `client-files` into its own folder with the secret
key, each a row like an uploaded file's with `source_file_id` naming the client import's file
(`20261101140000_import_found_sheets`, [ADR 032](architecture/adr-032-employees-imported-from-training-sheets.md)).
A copy rather than a reference keeps the bucket's policies, the caps and the clean-up those of an
upload, and the client's files whatever becomes of the import. A found photograph is offered
while no employee import that is not abandoned or failed holds a copy of it, or of a photograph
with its SHA-256, and never when it is for owners only. The API marks the copies `uploaded` with
`mark_found_sheets_uploaded(import, files)` (`20261101180000_mark_found_sheets_uploaded`), which
locks the import's row and refuses (`IMP01`) once the import is no longer `uploading`, or a copy
was dropped or moved on by the start.

## Analytics choices

`analytics_choices` holds what each account chose about usage analytics and session replay
([ADR 056](architecture/adr-056-analytics-and-session-replay.md)): `account_id` (deleted with the
account), `application` (`app` or `portal`), `purpose` (`analytics` or `replay`), `granted`,
`notice_version` and `chosen_at`. Every grant, refusal and withdrawal is a row and none is ever
changed; the highest `id` per account, application and purpose is in force. No row means the person
never chose. The table has no organization, so nobody's membership or standing matters to it.

A person reads their own rows only, by `auth.uid()` and not `effective_user_id()`, so an
impersonating admin sees only their own. `my_analytics_choices(application)` returns the rows in force.
`set_analytics_choice(application, purpose, granted, notice_version)` is the only way to write:
it checks the session (`SES01`), adds a row unless the same answer under the same notice is in
force, and returns the rows in force. The secret key has no privilege on the table or the
functions, so neither the admin area nor the portal's secret-key reads can show a choice. The
table is its own history and is left out of the audit log.

## Profiles

`profiles` names a user: `full_name`, plus `terms_version` and `terms_accepted_at` for people
who created their account through an invitation. The email stays in `auth.users` and is not
copied. A user reads the profiles of their own organization, creates their own, and changes
only their own `full_name`; column grants keep the terms columns for acceptance to write.
`releases_acknowledged_through` names the last release the person acknowledged
([Releases](#releases)); they write it on their own row too.

`public.organization_member_list()` returns the members of the caller's organization with
their email, name, role, and join date. It runs as `security definer` because `auth.users`
is not readable by signed-in users.

## Releases

`releases` holds the update of each release that has one
([ADR 026](architecture/adr-026-updates-and-release-review.md)): the `tag` (`2026.10.23`, or
`2026.10.23.2` for a later release that day), `published_at`, the `headline`, the `lead`, and
the three sections, `features` as a JSON array of `{ title, text, where, icon }`,
`improvements` and `fixes` as text arrays. `body` keeps the release body the row was parsed
from, up to its horizontal rule. The table is the same for everyone and is not organization
data.

Only the release workflow writes it, with the secret key, by an upsert on the tag; the
published GitHub release is the source, and a correction is an edit there and a run of Deploy
production with the tag. Every signed-in user reads every row; there is no write policy. The
seed inserts four invented releases where fake data is allowed: the two newest published after
the seeded admin's profile was created, and the admin marked as read up to the third, so that
exactly those two are unread.

A release is **unread** for a person when it was published after their profile was created and
after the release in their `profiles.releases_acknowledged_through`, compared by `published_at`,
never by tag, since `2026.10.23.10` sorts before `2026.10.23.2` as text. An account without a
profile has nothing unread. The view `release_list` (`security_invoker`) is every release with
`unread` computed for `auth.uid()`, the real caller also during an impersonation.
`acknowledge_releases(through)` records a release on the caller's profile unless one published
later is recorded already, and returns the tag the profile keeps; it raises `REL01` for an
unknown tag and `REL02` for an account without a profile. Deleting a release clears the
pointers to it.

## Setup guide

The setup guide's fifteen steps ([ADR 031](architecture/adr-031-setup-guide.md)) are ticked
from rows the app already stores; only the skips and two moments on the profile are kept for
it.

`setup_progress()` (`security invoker`) returns one row for the caller's organization, none
for an account without one, read with the caller's policies, so a specialist's checks never
see an owners-only document:

- The organization steps, the same for every member: `company_done` when `legal_name_filled`,
  `cui_filled`, `address_filled` (county, locality and line), `representative_name_filled` and
  `representative_role_filled` all hold; `authorizations_done` when `certificate_filled` (the
  certificate's number, date and issuer) and `fire_safety_technician_filled` (the technician's
  name and certificate) do. The field groups name the focus keys of the organization's pages.
- `professional_title_done`, from the caller's own profile.
- One `<step>_done` per member step, true when **the caller**, `auth.uid()`, wrote the row in
  this organization, by a form or a confirmed import alike: `client_done` (a client, never a
  lead, by `created_by`); `workplaces_positions_done` (a workplace and a job position, of any
  clients); `employees_done`; `responsible_persons_done`; `risk_evaluation_done`;
  `fire_safety_data_done` (the client's fire-safety row, whose `created_by` is whoever first
  saved it, while it holds a fact of the card: the substances declaration alone also creates
  the row); `generate_sets_done` (a generation of each group); `issue_document_done` (a
  revision of the two sets, by `issued_by`; the service contract does not count);
  `portal_invitation_done` (an invitation of kind `employee`, by `invited_by`);
  `training_done` (a training of source `app`); and `signature_done` (a request in state
  `signed` with a signer account, by `issued_by`; a slot marked on paper has none).
- The facts the locks need, about the organization's active clients (stage `client`, not
  archived) whoever did the work: `has_client`; `has_client_with_workplace_and_position` and
  `has_client_with_position`, current ones; `has_client_with_basic_data`, a client absent
  from `clients_missing_basic_data`; `has_draft_revision`, a draft of the two sets;
  `has_client_with_employee`, a current, active employee; and `has_training_record`.
- `furthest_client_id`, the active client with the most of steps 6 to 15 done by anyone, the
  newest first on a tie, by the same tests as the steps; null when the organization has no
  active client.
- `owner_count`, from the memberships, and `owner_names`, the full names in order of the owners
  who have a profile, so the names alone can undercount.

Each check is an `exists` over an index on `organization_id`, `client_id` or the author
column (`created_by`, `issued_by`, `invited_by`).

`setup_step_skips` holds the member steps a person marked _Știu deja_: one row per
`(user_id, step)` with `skipped_at`. `step` is one of the eleven member steps' ids; the
organization steps, `account` and `professional-title` cannot be skipped. A signed-in user
reads, inserts and deletes only their own rows, and an insert sets only `user_id` and `step`.
Rows go with the account.

`profiles.setup_guide_closed_at` is set when the person closes the guide to the header pill and
cleared when they bring it back; `setup_guide_finished_at` is set once the guide has shown
_Gata_ and cleared by Arată ghidul. The person writes both on their own row.

## Organization invitations

`organization_invitations` holds an owner's invitation for one email address
([ADR 003](architecture/adr-003-organization-invitations.md)). Its status is derived:
accepted, revoked, expired once `expires_at` has passed (7 days), otherwise open. A partial
unique index allows one open invitation per address in an organization, so inviting an
address again renews the row.

Owners read their organization's invitations under row-level security, without the
`token_hash` column, and write through functions that check the role themselves:

| Function                                      | Caller    | What it does                                                                                                               |
| --------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------- |
| `create_organization_invitation(email, role)` | owner     | Creates or renews an invitation. Refuses a member of the same organization (`INV01`) and a 21st open invitation (`INV02`). |
| `revoke_organization_invitation(id)`          | owner     | Revokes an open invitation; false when there was nothing to revoke.                                                        |
| `accept_organization_invitation(hash, …)`     | signed in | For an account without a membership: accepts as the real signed-in user.                                                   |
| `organization_invitation_by_token(hash)`      | API key   | What the accept page shows, including whether the address has an account.                                                  |
| `accept_invitation_as(hash, user, …)`         | API key   | For an account the API has just created.                                                                                   |

Accepting locks the invitation, requires it to be open (`INV03` with the status otherwise)
and sent to the account's confirmed email (`INV04`), then adds the membership and the
profile and marks it accepted, all in one transaction. The primary key on
`organization_members` refuses an account that already belongs to an organization (`INV05`).

Nobody signed in can write a token hash. A browser holds the same credentials as the API's
per-user client, so an owner able to write a hash could mint a link and create a confirmed
account for someone else's address. The API sets the hash with its secret key after the
owner's call succeeds. During an impersonation `invited_by` records the platform admin.

## Participants

A **participant** is a person of a client who signs in to the portal
([ADR 022](architecture/adr-022-participants-and-the-portal.md)): an `employee` or the
`client_administrator` (`participant_kind`). A participant is not a member: the account has no
row in `organization_members`, so `current_organization_id()` is null and every members' policy
yields nothing. Their token reads none of a client's tables either (below) and writes only their
test attempts, through the functions of [Knowledge tests](#knowledge-tests). One account may hold
a membership and participations at once; the app's routes act on the membership, the portal's
on the participations.

`client_participants` holds one row per person and client, with `client_id`, a denormalized
`organization_id` and the composite foreign key to the client, as other tables under a client.

| Column                              | Notes                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `kind`                              | `employee` or `client_administrator`. A workplace manager is an employee; the responsible persons say they manage.             |
| `employee_id`                       | Required for an employee, optional for an administrator who is also an employee; composite key to `employees (id, client_id)`. |
| `full_name`                         | Set exactly when there is no employee: an employee's name is read from their row.                                              |
| `user_id`                           | The auth account, deleted with it.                                                                                             |
| `revoked_at`                        | A revoked participant reads nothing; the row stays.                                                                            |
| `notice_version`, `notice_shown_at` | The privacy notice shown after the first sign-in, set together.                                                                |
| `language`                          | `ro` or `en`, the portal's language the participant chose; null until they choose, when the portal follows the browser.        |

Uniqueness holds among active rows: one participation per account and client, and one
participant per employee. A revoked row stays, so the same person can be invited again. The
same account can be a participant at several clients.

`participant_invitations` holds a member's invitation of one person at one **address**:
`channel` is `email` (trimmed and lowercased) or `sms` (E.164), checked against the address.
The person is `kind`, `employee_id` and `full_name` under the same rules as on the participant.
There is no token: receiving a sign-in code at the address is the proof. Status is derived:
accepted (`accepted_at`, with `participant_id`), revoked, expired once `expires_at` has passed
(30 days), otherwise open. A partial unique index allows one open invitation per address at a
client, so inviting the same person there again renews the row (`expires_at` and `created_at`
move); `last_sent_at` limits sending to once per 10 minutes. New rows of either table need an
active client that is not a lead (`CLA01`, `CLL01`); revoking stays possible after archiving.

Members read both tables of their organization under row-level security and write through
functions that check the caller themselves. Every member may invite, not only owners.

| Function                                          | Caller      | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_participant_invitation(client, kind, …)`  | member      | Takes the client, kind, employee, name, channel and address; creates or renews an invitation and returns the row. For an employee the address must be their own email or phone. Refuses an employee with an active participant (`PRT01`) or an open invitation at another address (`PRT02`), an address open for another person or held by an active participant (`PRT03`), an incoherent request (`PRT04`), and a renewal within 10 minutes (`PRT05`). |
| `resend_participant_invitation(id)`               | member      | Renews an open or expired invitation for 30 days and returns the row; `PRT06` for an accepted or revoked one, `PRT05` within 10 minutes.                                                                                                                                                                                                                                                                                                                |
| `revoke_participant_invitation(id)`               | member      | Revokes an open invitation; false when there was nothing to revoke.                                                                                                                                                                                                                                                                                                                                                                                     |
| `revoke_client_participant(id)`                   | member      | Revokes an active participant; false when there was nothing to revoke.                                                                                                                                                                                                                                                                                                                                                                                  |
| `accept_participant_invitations()`                | participant | Accepts each open invitation sent to the account's confirmed email or confirmed phone, creating the participant, and returns how many. Skips archived clients and a person already a participant there.                                                                                                                                                                                                                                                 |
| `current_participations()`                        | participant | The account's active participations, with the organization and client names, the kind, the employee, the name, the notice version and the language.                                                                                                                                                                                                                                                                                                     |
| `resolve_participations()`                        | participant | On every portal request: `accept_participant_invitations()`, then the rows of `current_participations()`, in one transaction, so a session that has ended accepts nothing.                                                                                                                                                                                                                                                                              |
| `auth_user_id_by_address(channel, address)`       | secret key  | The account an invitation's address already has, an email matched without case and a phone as Auth stores it, without its `+`; null when there is none. The API flags that account as a participant's; the Auth Admin API finds no user by phone.                                                                                                                                                                                                       |
| `record_participant_notice(participant, version)` | participant | Records the notice on the caller's own active participation; false otherwise.                                                                                                                                                                                                                                                                                                                                                                           |
| `set_participant_language(participant, language)` | participant | Sets the language on the caller's own active participation; false otherwise. A language outside the check raises `23514`.                                                                                                                                                                                                                                                                                                                               |

A client, employee or invitation that is not the caller's raises `P0002` with
`client_not_found`, `employee_not_found` or `invitation_not_found`; a caller without a
membership `42501`.

**What a participant's token reads.** Only their own `client_participants` rows, and, as any
signer, the signature requests addressed to them and the signatures they gave
([who reads what](#who-reads-what)). A policy chooses rows, not columns, and members share the
`authenticated` role, so a participant policy on a client's tables would let the token select
every column straight from PostgREST: the CNP, the blood group, the specialist's notes, the
provider's bank account. The portal's routes read with the API's secret key instead, once
`requireParticipant` has resolved the caller's participations through `resolve_participations()`,
each read filtered by that participation's client (and employee) and naming the columns the screen
shows (`20261101194000_participants_read_through_the_api.sql`, ADR 022's amendment of
2026-11-01). A new table gets no participant policy; a new portal screen is a new API read.

### The phone in E.164

`employees.phone` is stored in E.164, checked by `employees_phone_e164`. The contract's
`phoneSchema` normalizes it with `normalizePhone`, built on `libphonenumber-js` (`min`
metadata), with Romania as the default country: spaces, dots, dashes and parentheses are
allowed, `0721 000 000`, `721 000 000` and `0040 721 000 000` become `+40721000000`, a number
written with `+` or `00` keeps its own country, and the number must be valid for that country
(its length and, for the larger countries, its digits), landlines included. Other text around
the number is refused. `countryOf` names the country of a stored number. The migration normalized existing rows the same way and set
the rest to null. `clients.contact_phone` and `organizations.phone` stay free text.

## Signatures

The app makes an **advanced electronic signature** on training records
([ADR 023](architecture/adr-023-advanced-electronic-signature.md)) and on test sheets
([ADR 024](architecture/adr-024-knowledge-tests.md), [below](#test-sheets)). A record has four
`signer_slot`s: `trainee`, `trainer`, `verifier` (only when the training has a verifier) and
`admitter` (only when the record has an admission); a test sheet two, `trainee` and `examiner`,
the value the enum gained for it (`20261021100000_examiner_slot.sql`, apart since a new enum
value cannot be used in the transaction that adds it). Each slot is signed once live, electronically
by a member or a participant, or marked as signed on paper by a member: one live signature per
slot, by a partial unique index, and one request that is not void per slot.

Two tables hold secrets and have row-level security with no policy at all: only the API's secret
key reads and writes them.

| Table                | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signing_identities` | The history of each auth account's identities (`account_id`, deleted with it): the `subject_name`, the account's own name when the certificate was made, the `certificate_pem` from the app's own authority with its unique `certificate_serial`, `not_before` and `not_after`, the ECDSA private key as `private_key_encrypted` under the API Worker's key-encryption key, `key_version` naming which, and `superseded_at`. One live identity per account (`superseded_at` null, by a partial unique index). Insert-only: a trigger refuses any update but setting `superseded_at` once, and any delete while the account exists (`SIG06`, `identity_kept`), so the certificate an old signature names stays readable. |
| `signing_sessions`   | One act of signing (`account_id`): the `place` it was asked for in (`app` or `portal`) and, in the portal, the `participant_id`; the `channel` (`email` or `sms`) and `address` the code went to, checked as on an invitation, the `code_hash`, `code_sent_at`, `expires_at` (ten minutes by default), `attempts`, `verified_at`, `client_ip` and `user_agent`. Not Supabase's one-time passcode, whose verification issues a session and keeps its own record. A session is used once, enforced by the database: once `verified_at` is set, a trigger refuses any change to the row (`SIG09`, `session_used`).                                                                                                         |

`create_signing_session(...)` (service role only) inserts a session unless the account had a code
sent in the last `p_interval_seconds`, under an advisory lock on the account, and answers
`retry_after_seconds` (0 when inserted) with the `code_sent_at` and `expires_at` it recorded.

The others carry `client_id` and a denormalized `organization_id` with the composite foreign key
to the client, as other tables under a client do. A request, a signature and a sheet row reach
their record through `(training_record_id, client_id)`, and a sheet row its sheet through
`(signed_sheet_id, client_id)`, so none crosses clients.

`signature_requests` is one slot of one record, or of one test sheet, addressed to one signer.

| Column                       | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `training_record_id`, `slot` | The record, deleted with it, and the slot. One request per slot that is not `void`, by a partial unique index.                                                                                                                                                                                                                                                                                                                                                      |
| `test_sheet_id`              | Or the test sheet, by `(test_sheet_id, client_id)`, restricting its deletion: exactly one of the two is set (`signature_requests_one_document`), a sheet's slot is `trainee` or `examiner` and a record's never `examiner` (`signature_requests_slot_of_document`), one request per sheet and slot that is not `void`. The trigger below checks a sheet's slot (`SIG03`, `slot_not_on_sheet`) and its signer as for a record.                                       |
| `signer_account_id`          | The account addressed; null for a paper slot. The trainee must be the employee's own active participant; any other slot a member of the organization or an active participant of the client (`SIG05`, `signer_not_of_client`), checked on insert and on any update of the signer, slot, record or client. No pending trainee request goes to an employee whose agreement is `withdrawn` (`SIG05`, `agreement_withdrawn`). The slot must be on the record (`SIG03`). |
| `issued_by`, `issued_at`     | Who issued it, the real user during an impersonation.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `notified_at`                | When the signer was told.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `state`                      | `pending`, `signed` or `void`. Only the evidence row makes it `signed`, by a trigger.                                                                                                                                                                                                                                                                                                                                                                               |
| `voided_at`, `void_reason`   | Set exactly when `void`. `record_changed` when the record or its training's source changed under a pending request, `signed_on_paper` when a paper mark replaced it, `signer_changed` or `paper` when a save named another signer or none, `signer_left` when the signer lost their standing, `archived` when the client was archived, `withdrawn` when the employee's agreement was withdrawn, otherwise the member's reason.                                      |
| `voided_by`                  | The account that voided it, from `auth.uid()`; null for a void made with the secret key or by a trigger fired by it.                                                                                                                                                                                                                                                                                                                                                |
| `signing_session_id`         | The session that signed it.                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`training_signatures` is the evidence, one row per slot signed, written once.

| Column                                                                           | Notes                                                                                                                      |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `training_record_id`, `slot`, `request_id`                                       | The request it answers, which must be of the same record and slot; one signature per request, one live signature per slot. |
| `method`                                                                         | `electronic` or `paper`.                                                                                                   |
| `signer_account_id`                                                              | The signer, the account the request addressed (`SIG05`); null on paper.                                                    |
| `signer_name`, `signer_job_title`                                                | As printed.                                                                                                                |
| `channel`, `address`, `code_sent_at`, `code_verified_at`, `signing_session_id`   | Where the code went and when it was sent and verified; the two moments are copied from the session by the trigger.         |
| `signed_at`                                                                      | The API's clock; no trusted timestamp yet (#486).                                                                          |
| `digest_before`, `digest_after`, `certificate_serial`, `client_ip`, `user_agent` | The sheet's digest before and after, the certificate, and the client.                                                      |
| `marked_by`                                                                      | The member who marked a paper slot.                                                                                        |
| `voided_at`, `void_reason`, `voided_by`                                          | Set together, once; `voided_by` from `auth.uid()`.                                                                         |

For electronic signatures on training sheets, test sheets and ITM reports, the API calls
`finalize_signature` (service role only). It advances the file reference by one version if
both the previous version and digest match. The evidence insert runs in that transaction,
so refusal rolls back the file reference too. The same request, signer, session and digest
pair can acknowledge a committed write again without inserting another signature.
When the deployment enables [backup recording](backup-inventory.md#signed-pdf-publication),
`private.file_backup_versions` keeps each signed revision and its digest even after a later
signature moves the current file reference. Its lifetime is independent of the source row.

**The evidence and its request are one write.** A trigger locks the request (`for update`) while
the evidence goes in and refuses it unless the request is `pending` (`SIG08`,
`request_not_pending`) and addressed to the signer (`SIG05`, `signer_not_addressed`). For an
electronic row it also requires the session to be the signer's, verified, to list the request
among its items, and to have sent its code to the row's channel and address (`SIG09`,
`session_mismatch`), and the signer to still have standing (`SIG05`, `signer_not_of_client`).
After the insert, a trigger sets the request `signed` with the session; after a void of the
signature, it sets the request `void` with the same reason and actor. A paper mark goes in the same
way, as a pending request without a signer that its evidence then signs.

An electronic row has the signer, the channel, the address, both code moments, the session, both
digests and the certificate serial; a paper row has `marked_by` and none of those. The accounts a
signature names are kept: their foreign keys restrict deletion. A trigger refuses any update except
setting `voided_at`, `void_reason` and `voided_by` on a live row, and any delete or truncate
(`SIG06`). The database row is the record of a void; the PDF's _anulat_ note follows it and is a
field no signature locks, by design, since a void comes after the signatures. The written-once
rules are triggers: a superuser in replica mode (`session_replication_role = replica`), as the
local check scripts clean up with, is not bound by them.

`employee_signing_agreements` is the _act adițional_ of one employee (`employee_id`, the primary
key, deleted with the employee): `state` is `generated`, `signed_electronically`,
`signed_on_paper`, `withdrawn` (the employee returned to signing by hand: no trainee request goes to
them while it stands, and setting it voids their pending ones with `withdrawn`) or `in_contract` (a
new hire whose employment contract carries the clause, which counts as agreed, with no PDF). It
has `generated_at`, `signed_at` (set when `signed_electronically` or `signed_on_paper`, kept by a
`withdrawn` that follows a signature, else null; a paper one is noon in Romania on the day the
member gives),
`marked_by` (only for `signed_on_paper`, `withdrawn` and `in_contract`, and forced to the signed-in
member by a trigger whenever a member sets the state; kept as it was on any other member update)
and `client_file_id`, the scan as a client file of the same client, set null when the file is
deleted. Members read and write it with the four usual policies, without `TRUNCATE`; only the secret
key sets or undoes `signed_electronically` (`SIG07`). An agreement in any state but `generated` is
not deleted, except with its employee (`SIG10`, `agreement_recorded`). The electronic signing adds
`storage_path`, the signed PDF's current version in the documents bucket, `employee_signed_at` and
`employer_signed_at`, which members may neither insert nor update: the employer signs after the
employee, a signed agreement has its file, `signed_electronically` holds exactly when the employer
has signed, and the states other than `generated`, `signed_electronically` and `withdrawn` carry no
electronic signature (all by checks). Once either party has signed electronically, a member's update or delete
of the row is refused (`SIG07`), so that a paper mark never contradicts a signed file; the one
change allowed is `withdrawn` (`20261018150000_agreement_withdrawal.sql`), which keeps
`signed_at`, the file and both signing times as the evidence of what was signed.
`withdrawal_requested_on` and `withdrawal_file_id` record the employee's written request behind a
`withdrawn` (`20261122120000_agreement_withdrawal_request.sql`): its day and its scan, a client
file of the same client set null when the file is deleted. `withdrawn_at` is when a member recorded
the withdrawal, set by the same trigger as `marked_by` when the state becomes `withdrawn` and kept
after; members never write it. All three are null in any other state (checks), and null on
agreements withdrawn before they existed; members insert and update the request, also on the
withdrawal of an agreement signed electronically. While an agreement stays withdrawn, its
`generated_at`, `signed_at`, `client_file_id` and request do not change (`SIG10`,
`agreement_withdrawal_recorded`), except a scan's link when its file is deleted and the request of
an agreement withdrawn without one, which is recorded once. The withdrawal takes effect when it is
recorded, whatever the request's day (ADR 023).

`agreement_signatures` is the evidence of one party's signature on an agreement, written once:
`employee_id` (restricting the agreement's and the employee's deletion), `party` (`employee` or
`employer`, one row each by a unique key), the signer's account and printed name, the code's
`channel`, `address`, `code_sent_at` and `code_verified_at`, `signed_at`, both digests of the file,
the certificate serial, `client_ip`, `user_agent`, the `signing_session_id` and `storage_path`, the
file this signature produced, all required but the client's. The path starts with the
organization (`agreement_signatures_path_in_organization`, not valid: older rows name files under
`signing-agreements/`, as do the agreements they settled). Before the insert a trigger locks the
agreement and requires it `generated` and awaiting this party, the employee's evidence existing
before the employer's (`SIG10`, `agreement_not_awaiting`); the signer to be the employee's own
active participant for `employee` and an active client administrator of the client for `employer`
(`SIG10`, `agreement_signer_not_party`); and the session as for a training signature (`SIG09`).
After the insert a trigger moves the agreement on: `storage_path` and `employee_signed_at`, or
`storage_path`, `employer_signed_at`, `signed_at` and `signed_electronically`. Any update, delete
or truncate raises `SIG06`. Members read their organization's and signers their own; nobody but
the secret key writes.

**The evidence columns participants cannot read.** On `training_signatures` and
`agreement_signatures`, `authenticated` has `SELECT` on the columns that say who signed what and
when (the ids, the slot or party, the method, the signer's account and printed name and function,
`signed_at`, `marked_by`, the void columns and `created_at`), not on `address`, `channel`,
`code_sent_at`, `code_verified_at`, the digests, `certificate_serial`, `client_ip`, `user_agent`,
`signing_session_id` or `storage_path`: members, participants and administrators alike get `42501`
for those, which the API reads with the secret key only.

`signing_session_items` says what one signing session signs, in `position` order: a
`request_id`, or an `agreement_employee_id` with the `agreement_party` and the `agreement_digest`,
what the agreement was when the code was asked for, never both kinds, each once per session. The
agreement column names the employee, not an `employee_signing_agreements` row: the employee's
first session precedes their row, which their signature writes (ADR 023). It has row-level
security and no policy: the API writes it with the session and reads it back when the code is
typed.

`signed_sheets` is an individual training sheet stored as a PDF form for signing: one per
`employee_id`, `domain` and `sequence`, the continuation sheets counting up, with its
`storage_path` (starting with the organization, `signed_sheets_path_in_organization`, not valid
for the older sheets stored under `signed-sheets/`), the `digest` (SHA-256, hex) and
`version` of the current bytes, the `row_capacity` of periodic rows and the `rows_used`, the highest `p` row taken (a voided row's key is never
reused), `certified_at` from its first signature, and `form_version`, the template form it was drawn from: 2 from [ADR 042](architecture/adr-042-paper-history-as-written.md), with the field for the line on transcribed rows and two lines of note per table row, 1 for every sheet stored before and for one drawn from a template without that field, whose rows filled later keep the old note _semnat pe hârtie_ and fill no line; the API reads it from what it drew, never from its own code. `signed_sheet_rows` says which
`training_record_id` fills which `row_key` of a sheet: `h1` and `h2` for the hiring trainings, `adm`
for the admission, `p1` and onward for the periodic rows, and `s1` and onward for the occupational
safety sheet's supplementary table; one row per key and sheet, and one live row per record,
`voided_at` marking a row _anulat_ and `void_noted_at` when the PDF's note said so. Each row has
the `client_id` of its sheet and record, and a trigger requires its record to be of the sheet's
employee and domain (`23514`, `row_not_of_sheet`). `printed_as_text` marks a record from paper the
sheet printed as text when it was drawn up, which has no fields to fill; `filled_digest` is the
SHA-256 of the values last filled into the other rows' fields. The workplace training's record
takes `h2` and fills the admission block with it, so the API never writes `adm`. Only the secret key
writes either.

A row holds a training record or a **test result** (ADR 024), exactly one of `training_record_id`
and `test_result_id` (`signed_sheet_rows_record_or_result`), the result by a composite key with
the row's `client_id`, one live row per result. A result of the occupational safety sheet takes
a `t` row, `t1` to `t5`, annex 11's block "Rezultatele testărilor", which only results take; a
result of the fire-safety sheet, whose form has no such block, takes the next `p` row of the
periodic table and so counts in `rows_used`. The trigger requires a result to be of the sheet's
employee and domain and in the table of its domain (`23514`, `row_not_of_sheet`). A result's row
is never printed as text and no slot signs it, so it is filled again whenever the result changes;
the freeze below concerns records only. A result with a row is not deleted (`23503`). What the rows' fields are, and how the API fills them, is in
[the document engine's Sheets section](document-engine.md#the-signed-sheet).

### Test sheets

`test_sheets` is the **test sheet** of one passing attempt (ADR 024), stored as a PDF form for the
trainee's and the examiner's signatures: `test_result_id` (unique, by `(test_result_id,
client_id)`), the `employee_id` of the result by `(employee_id, client_id)`, the `storage_path`
(starting with the organization, `test_sheets_path_in_organization`, not valid for the older
sheets stored under `test-sheets/`), `digest` (SHA-256, hex) and `version` of the current file, `generated_at`, and `certified_at` from
its first signature. A trigger requires the result to be a portal one of the same employee
(`23514`, `test_sheet_not_of_attempt`): a paper result has no test sheet, its test being signed on
the printed test. A table of its own rather than columns on `test_results`: the sheet is a file
every signature moves to a new version, written by the secret key only while members update a
result's examiner, and most results have none. It keeps no state either: its two slots' states
come from the requests and the evidence. The attempt behind it is frozen, so the sheet is never
drawn up again or deleted: a trigger allows an update only to the next `version`, keeping the
result, the employee, the client, `generated_at` and a set `certified_at`, and refuses any delete
or truncate (`TST08`, `test_sheet_kept`). The examiner's name and function are fields of the PDF
that the API fills again after a change of examiner, until the examiner's signature locks them.

`test_sheet_signatures` is a test sheet's evidence, one row per slot signed, as
`training_signatures` without a void: `test_sheet_id`, `slot` (`trainee` or `examiner`, one row
each by a unique key), `request_id` (unique, by `(request_id, test_sheet_id, slot)` to its
request), `method` (`electronic` or `paper`), the signer's account and printed name and function,
the code's channel, address and moments, `signed_at`, both digests, the certificate serial, the
client's address and agent, the session and `marked_by`, with the same evidence-of-method check. A
trigger before the insert checks the request and the session as for a training signature
(`SIG05`, `SIG08`, `SIG09`) and the signer's standing on the sheet; one after it sets the request
`signed` with the session. Any update, delete or truncate raises `SIG06`. A sheet's signatures are
never voided: the trainee signed what they sat, and the examiner's signature fixes the result's
examiner.

| Function                                       | Caller | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mark_test_sheet_paper_signature(sheet, slot)` | member | Voids a pending request of the slot with `signed_on_paper`, inserts a request without a signer and the paper evidence, which signs it, naming whom the sheet prints in the slot: the employee as the trainee, the result's examiner as the examiner (`SIG04`, `examiner_required`, when the result names none). Refuses a signed slot (`SIG02`), a slot the sheet lacks (`SIG03`), an archived client (`CLA01`) and a sheet of another organization (`P0002`, `test_sheet_not_found`). |

The trainee of a sheet is the employee's own active participant; the examiner a member of the
organization or an active participant of the client (`test_sheet_signer_has_standing`), checked
on a request's insert and on its evidence, and lost as a record's is (`signer_left`). A withdrawn
agreement voids the employee's pending trainee requests on their sheets too and refuses new ones
(`agreement_withdrawn`). A change of a result's `examiner_name` or `examiner_job_title` voids the
pending examiner request of its sheet with `signer_changed`; once the examiner has signed, on paper
or electronically, the change is refused (`TST07`, `examiner_signed`).

### The freeze and the void

A record with a live electronic signature (`method = 'electronic'`, `voided_at` null), or a record
from paper printed on a sheet whose `certified_at` is set, is **frozen**: an update of its
training's `domain`, `phase`, `held_on`, `duration_minutes`, `material`, `trainer_name`,
`trainer_job_title`, `verifier_name`, `verifier_job_title`, `supplementary_reason` or `source`, or
of its own `occupation`, `admitted_on`, `admitted_by_name`, `admitted_by_job_title`,
`employee_id`, `training_id` or `client_id`, raises `SIG01` (`record_signed`), whoever makes it,
`save_training` included. A paper signature does not freeze. A training or record with any
signature row, paper or void included, or with a row on a stored sheet, is not deleted (`SIG01`,
`record_has_signatures`), since the evidence and the printed row are kept. The same columns
changing set the record's `pending` requests to `void` with `record_changed`, a source switched to
paper among them, for the API to issue again; signed requests stay.

**Standing lost.** When a participant is revoked or removed, or a member leaves the organization,
their pending requests that they may no longer sign are voided with `signer_left`; a request the
account still has standing for, as a member and a participant at once, stays. Archiving a client
voids its pending requests with `archived`, in a trigger that runs before the client's own
archiving checks.

| Function                                              | Caller | What it does                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `void_training_signatures(record, reason)`            | member | Voids every live signature of the record, paper ones included, with the trimmed reason and the caller as `voided_by`, and every request that is not void, so that the slots can be requested again; when an electronic signature was among them, voids the record's live sheet row too. Returns the signatures voided. The record is then editable. |
| `mark_paper_signature(record, slot, name, job_title)` | member | Voids a pending request of the slot with `signed_on_paper`, inserts a request without a signer and the paper evidence, which signs it, and returns the signature. Refuses a slot with a live signature (`SIG02`) or one the record lacks (`SIG03`).                                                                                                 |
| `issue_signature_requests(requests)`                  | member | A save's requests in one transaction: each element `{ training_record_id, slot, signer_account_id, replaces, reason }` voids the pending request `replaces` with `reason` and inserts the new one, so that a request is voided only together with its replacement. Answers the inserted requests, one row per signer and slot with their ids.       |

All three take `p_`-prefixed arguments and refuse a caller without a membership (`42501`) and a
record of another organization (`P0002`, `record_not_found`); the first two also an archived
client (`CLA01`) and a blank reason or name (`SIG04`, `reason_required` or
`signer_name_required`).

### The signatures list

The app's _Semnături_ place reads the view `signature_list`: each signer's pending requests as
`trainer`, `verifier`, `admitter` or `examiner`, one row per training (`kind` `training`, `id`
the training's) or per test sheet (`test_sheet`, `id` the sheet's), with every slot the signer
holds on it folded in. The trainee's slot is signed in the portal, so it is never listed; the
admitter's is listed only when a member was chosen for it. A row carries the client and its `client_name`, `domain`, `phase` or `test`,
`day` (held or taken on), `subject` (the phase, or `test`), `slots`, `issued_at` (the oldest
request), `signature_count` (the requests), `worker_count`, `search_names` (as the trainings
list's) and `workers`, a JSON array of `{ employeeId, lastName, firstName, agreement, requests }`
with each worker's signing agreement or null and their requests `{ id, slot }`. Every level of
the view groups by `signer_account_id` and `organization_id`, so the API's predicates on both
reach `signature_requests_pending_signer_idx`; a row's `id` is unique for one signer only. The
view is `security_invoker`, so a request whose client, record, training or employee the caller
cannot read is left out, and only `authenticated` selects from it.

### Who reads what

Members read the requests, signatures, agreements, sheets, sheet rows, test sheets and test sheet
signatures of their organization; a test sheet's requests are the API's to issue, with the secret
key, since the member's column grant does not include `test_sheet_id`.
They insert requests naming only `organization_id`, `client_id`, `training_record_id`, `slot` and
`signer_account_id` (the column grant), `pending` and issued by themselves, for an active client,
write the agreements, and change the rest only through the functions above.

| Table                   | Any signer reads, member or participant |
| ----------------------- | --------------------------------------- |
| `signature_requests`    | the requests addressed to them          |
| `training_signatures`   | their own signatures                    |
| `test_sheet_signatures` | their own signatures                    |
| `agreement_signatures`  | their own signatures                    |

"Them" is the real signed-in user; the evidence tables only in the columns above. Participants
read nothing else here: the portal shows an employee their records, sheets, agreement and the
signatures on them, and the client administrator the client's, through the API
([participants](#participants)). Errors, raised with these SQLSTATEs:

- `SIG01` the record is signed: `record_signed` for a change to what it prints,
  `record_has_signatures` for a delete
- `SIG02` the slot already has a live signature
- `SIG03` the slot is not on the record or the test sheet: `slot_not_on_record`,
  `slot_not_on_sheet`
- `SIG04` the request does not hold together: `reason_required`, `signer_name_required`,
  `examiner_required`
- `SIG05` the signer cannot sign this slot: `signer_not_of_client`, `signer_not_addressed`,
  `agreement_withdrawn`
- `SIG06` a signature or an identity is written once: `signature_written_once`, `identity_kept`
- `SIG07` only the signing flow sets or undoes an electronic agreement
- `SIG08` the request is not pending: `request_not_pending`
- `SIG09` the session does not cover the signature, or was used: `session_mismatch`,
  `session_used`
- `SIG10` the agreement does not take it: `agreement_not_awaiting`,
  `agreement_signer_not_party`, `agreement_recorded`
- `TST07` the examiner has signed the test sheet: `examiner_signed`
- `TST08` a test sheet is not deleted and moves only to its next version: `test_sheet_kept`

## Waitlist subscribers

`waitlist_subscribers` holds the people who asked on the marketing site to be told when
accounts open. It belongs to no organization. Row-level security is on with no policies and
both `anon` and `authenticated` are revoked, so only the API's secret key reaches it.

| Column                    | Notes                                                                            |
| ------------------------- | -------------------------------------------------------------------------------- |
| `email`                   | Trimmed and lowercased by the API, enforced by a check; unique.                  |
| `confirmation_token_hash` | SHA-256 of the token in the latest confirmation email; the token is not kept.    |
| `consent_version`         | Version of the consent text shown next to the form.                              |
| `confirmation_sent_at`    | When the latest confirmation email was handed to the provider; throttles more.   |
| `confirmed_at`            | Set when the emailed link is followed. Only confirmed rows get the launch email. |

## Legislation

The legal acts the built-in templates cite are watched on the Portal Legislativ
([ADR 017](architecture/adr-017-legislation-monitoring.md)). The four tables belong to no
organization: every member reads every row, nobody signed in writes, and the daily check
writes with the secret key, run by the cron of the legislation Worker
([deployment](deployment.md#legislation-worker)) or by `pnpm legislation:check`.

`legal_acts` holds one row per act in `packages/document-engine/templates/legal-acts.json`,
keyed by its id there (`lege-319-2006`). `pnpm legislation:check` writes `name` and
`portal_id` from the file, then what it read on the portal:

| Column                     | Notes                                                                                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `portal_id`                | The act's page, `legislatie.just.ro/Public/DetaliiDocument/<id>`. Null skips the act.                                                                                                           |
| `portal_status`            | `in_force` or `repealed`, from the portal's list of actions the act underwent.                                                                                                                  |
| `verified_consolidated_on` | The consolidated form the templates were verified against. Recorded by migration; the job and the platform admin advance it.                                                                    |
| `last_consolidated_on`     | The newest consolidated form seen.                                                                                                                                                              |
| `last_amending_act`        | The acts adopted between the last two consolidations, as the portal names them (`LEGE 208 21/07/2021`).                                                                                         |
| `last_checked_at`          | The last time the page was read.                                                                                                                                                                |
| `checked_by_hand_on`       | Set by hand when someone read the act because the job could not.                                                                                                                                |
| `article_anchors`          | Where each article and annex stands on the portal, for the citations' links ([ADR 024](architecture/adr-024-knowledge-tests.md)): `[{ annex, article, path, anchor }]`, below. Null until read. |
| `anchors_consolidated_on`  | The form `article_anchors` were read from; null for an act never consolidated.                                                                                                                  |
| `anchors_read_at`          | When they were read; set exactly when `article_anchors` is.                                                                                                                                     |

`verified_consolidated_on` starts as each act's newest form on the portal on 2026-11-13, a
republication included, written by the migration `legal_change_outcomes` so that a new or wiped
environment compares against the same forms. O.U.G. 195/2002 starts at 2026-08-25 instead, so
that its change of 2026-11-06 stays open. An act never consolidated has none. The job's upsert
of the act list writes only `name` and `portal_id`, so it never clears the date; the job moves
it forward when it resolves a change as no impact, and registration moves it to the form a
new template version quotes.

`article_anchors` lists one entry per article and per annex of the act's current form:
`article` as the check labels it (`"23"`, `"80^1"`, null for an annex), `annex` the annex that
holds it (`"2"`, or `"Anexa"` for an untitled one, null in the act's own text), `path` the
portal page that holds it (`/Public/DetaliiDocument/73772`; for norms the act approves, the
norms' own document, `/Public/DetaliiDocument/252029`; for an act too large for its page, the
text view `/Public/DetaliiDocumentAfis/<id>`) and `anchor` the element's id there
(`id_artA294`). The portal renumbers those ids from one consolidated form to the next, so the
daily check reads them again whenever the newest form differs from `anchors_consolidated_on`,
and for an act never read; it reads them after every act is checked and assessed, while the run has time left, and a text it cannot
read keeps the anchors it has, as a warning. A new or wiped environment fills them on its first
runs, or by hand with `pnpm legislation:check:local`.

`legal_changes` holds a **legal change**: a consolidated form newer than both the last one
seen and `verified_consolidated_on`, which is how the first run reports drift instead of
taking today's form as the baseline. Without either date the first form seen is the baseline,
except for an act read before as never consolidated, whose first consolidation is a change.
A form is recorded once per act (unique `act_id`, `consolidated_on`), so the daily run can
see it again without repeating it. `resolution` is `open` until it is `no_impact` or
`template_version`, and `resolved_at` is set exactly when it is not open; `resolved_by_note`
says why, in Romanian, since members read it on the Legislație page.
A template version answers a change when its manifest entry names it, by act and
consolidation date, since a change's id differs between environments: registering a legal
version with `resolves`, new or already registered, sets each change it names to `template_version`, with the
version's note as `resolved_by_note`, records as resolved a change this environment never
saw, and moves the act's `verified_consolidated_on` forward to that form, never back. A change
already resolved keeps its resolution. `template_version_legal_changes` lists every
(version, change) pair, since a version answers several changes when they reach one template
before a release, and one change is answered by a version of each template that quotes it.
`document_template_versions.resolves_legal_change_id` names the first change a version
answers; a trigger adds whatever sets it, the admin area's link included, to the table.

The job assesses a change by comparing the verified form with the new one, for the units the
citation index cites, both read from the portal:

| Column          | Notes                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `outcome`       | `no_impact`, `quote_differs` or `needs_review`; null until assessed. `assessed_at` is set exactly when it is not null.                                                                                                         |
| `compared_with` | The verified form it was compared with, earlier than `consolidated_on`; null for the act as published, which an act with no verified form is compared with.                                                                    |
| `amending_acts` | The acts the portal's notes in the new text name, `[{ name, kind, number, date, portalId, gazette }]`; more exact than `amending_act`.                                                                                         |
| `amended_units` | The units those notes say were amended since the verified form, `[{ unit, subject, operation, date, amendingAct }]`.                                                                                                           |
| `review`        | Why a person should read it, in English for the platform admin: a referred unit amended, a cited unit repealed, missing or not compared, a note against a text that reads the same, a republication. Members cannot select it. |

A change with no impact is resolved in the same run, with a note naming the amended units, and
its act's `verified_consolidated_on` moves to its form; a run that records the outcome but
cannot move the form logs a warning, and the change stays resolved. The other two stay open. A
run that cannot read a form leaves `outcome` null and the act's later changes for the next run,
which assesses every open change whose outcome is null, oldest first; the act still counts as
checked and the run does not fail for it. A change whose assessment still fails three days after
`seen_at` is recorded as `needs_review`, the failure in `review`, so it never blocks the act's
newer changes. A run assesses for ten minutes at most and leaves the rest for the next one, and
an open change no newer than `verified_consolidated_on` is never assessed, only named in the
run's log. The outcome is written after the passages, so a run that stops in between leaves the
change unassessed.

`legal_change_passages` holds one row per cited unit a change touched, per citation:
`manifest`, `template_file` and `paragraph` (as the citation index counts it), `citation_form`
(`quote` or `reference`), the template's `locator`, the `article` of a reference,
`unit_label`, `status` (`changed`, `added`, `repealed`, `missing`, or `uncompared` for a unit in
both forms with no words to read in one of them or too long to compare), the law's `old_text` and
`new_text` of the unit, each present as the status requires, and `hunks`, the words that
changed with a few around them, and `type_key`, the document type of the template the
citation is in, which says which template versions can answer the change (null only for a
passage stored before the column and in no file the index of 2026-11-13 lists). A citation records a unit once per change, and the rows go
with their change. Members read them, nobody signed in writes them, and the job writes them
with the secret key.

**The admin's writes** ([ADR 017](architecture/adr-017-legislation-monitoring.md), amended
2026-11-12; `20261114210000_admin_legislation`) are three security definer functions, the only
writes to the legislation data besides the job's. They run with the admin's own token, so only
`authenticated` may execute them, and each first asks `is_platform_admin()`: the admin claim and
an `aal2` token, else `42501`. Each records its own named event in `audit.events`, in the same
transaction, with the admin as `actor_id`, `source` `user` and no organization or
impersonation; the generic audit triggers do not cover the legislation tables, whose daily writes
are the job's.

| Function                                                  | What it does                                                                                                                                                                                                                                                                                                                                                                | Event                                                                                                                                 |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_resolve_legal_change_no_impact(change_id, note)`   | Resolves an open change as `no_impact` with the trimmed note (2 to 500 characters, else `22023`), which members read, and moves the act's `verified_consolidated_on` up to the change's form, as the job does                                                                                                                                                               | `legal_change_resolved`, `legal_changes`, the change; `{ resolution, act_id, consolidated_on, verified_consolidated_on: [old, new] }` |
| `admin_link_legal_change(change_id, template_version_id)` | Resolves an open change as `template_version`: the version's `resolves_legal_change_id` names it, `resolved_by_note` takes the version's note, and the verified form moves up as above. The version is built-in, registered after the change was seen, not `layout`, has a note, answers no other change, and is of a type one of the change's passages names; else `LGA02` | `legal_change_resolved`, with `template_version_id`, `type_key` and `version` too                                                     |
| `admin_record_verified_form(act_id, consolidated_on)`     | Sets the act's `verified_consolidated_on` to a form no later than `last_consolidated_on` (`LGA03` otherwise, and for an act with no form seen), and refuses one while a change of the act at or before it is open (`LGA04`), which the job would never assess again. A form before the current verified one is allowed: it corrects a wrong one                             | `legal_act_verified`, `legal_acts`, no row id; `{ act_id, verified_consolidated_on: [old, new] }`                                     |

A change that does not exist, or an act not watched, is `P0002`; a change already resolved is
`LGA01`. Nothing reopens a resolved change. Both resolving functions refuse a change the job has
yet to assess, open with no outcome and after the act's verified form (`LGA05`), and a change
while an older one of the act is open (`LGA06`): resolving moves the verified form past the older
one, which the job would then never assess.

`legal_check_runs` logs every run of the check, because a cron that fails tells nobody. A run
inserts its row as `running` when it starts and updates it when it ends, even when the check
throws, so the Legislație page can warn when the latest run failed or is too old:

| Column          | Notes                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`        | `running`, `succeeded` or `failed`. `finished_at` is set exactly when it is not `running`; a row left `running` was cut off.                   |
| `acts_checked`  | Acts whose page was read.                                                                                                                      |
| `changes_found` | Legal changes this run recorded; a change seen again on a later day is not counted again.                                                      |
| `acts_skipped`  | Acts without a portal id.                                                                                                                      |
| `errors`        | Null when nothing failed; otherwise `[{ "act", "message" }]`, one per act whose page could not be read, `act` null when the run itself failed. |

A run that read some pages and not others is `failed`; the acts it did read are saved all the
same. A change the run could not assess fails neither the act nor the run.

## Dashboard

The dashboard's numbers ([ADR 027](architecture/adr-027-dashboard.md)) are read from two views
and a function, all security invoker, so a count over a table the caller may not read, the
service contracts and their copies for a specialist, is zero. The training and test states come
from `organization_employee_states`, below, which checks the caller instead. The employees they count are
those the employees list shows: not archived, `active`, of an active client (stage `client`,
not archived).

`dashboard_summary` has one row per organization the caller can read: `ssm_overdue`,
`ssm_due`, `ssm_untrained`, `ssm_current` and the same four for `su`, from
`organization_employee_states`; `employees`; `next_due_on`, the nearest due date of an employee
current or due in either domain, and `next_due_count`, how many employees it concerns;
`tests_pending`, employees with a hiring test waiting in either domain; `drafts_to_issue`,
documents of the two sets whose newest revision is a draft, of the newest period for a dated
type; `documents_behind`, the rows of that view; `clients_missing_data`, the rows of
`clients_missing_basic_data`; `employee_signatures_pending` and
`employee_signatures_oldest_issued_at`, pending trainee slots; `active_clients`;
`contracts_received_to_confirm`, copies received through the return link and not confirmed on
an issued service contract; and `contracts_ending_within_60_days`, contracts that do not renew
by themselves and end, start plus duration less a day, between today and 60 days on, in
Bucharest.

`clients_missing_basic_data` lists the active clients failing a rule of the readiness check
that reads their own rows, with `missing`, the codes of `missingDocumentData` in its order:
the legal representative's name and role, the six responsible roles of the two sets, at least
one current job position, and the answers of every current position about equipment,
instruction modules and fire-safety modules.

`organization_employee_states(organization)`, security definer, returns for every current
employee of the organization's active clients `employee_id`, `<domain>_training_state`,
`<domain>_training_due_on` and `<domain>_test_state`, the values of `employee_training_status`
and `employee_test_status`, computed for the whole organization in one pass over
`training_records`, `trainings` and `test_results` by the organization's indexes. For any
organization but the caller's it returns nothing. It repeats the rules of
`employee_training_due` and `employee_test_due`; `organization_statuses.test.sql` compares it
with the views row by row, so a rule changes in both. `organization_employees_in_state(
organization, training_state, test_state, domain)` returns the `employees` rows in those
states, either state optional, with the meaning of the list's filters: in one domain, or
without one `current` and `passed` in both and any other state in either. `GET /employees`
with a state filter reads its page through it, and the page's statuses afterwards.

`dashboard_employees_at_month_ends(organization)` returns twelve rows, `month` (its first day)
and `employees`, oldest first: the employees of the organization's active clients, archived
ones left out, hired by the month's last day and not left by it, the current month counted up
to today.

## Business numbers

`admin_business_numbers(include_tests default false, now default now())`
(`20261222170000_admin_business_numbers`), for the secret key only, returns the totals of the admin
area's Numbers page as one `jsonb`, computed at each call and stored nowhere. It is a security
definer function because it reads `audit.events`, which no API role can. `now` lets the tests pin
the time. What each number counts, and which organizations are tests, is in
[ADR 056](architecture/adr-056-analytics-and-session-replay.md#amendment-2026-12-22-the-business-numbers-and-how-each-is-counted).

## Working with the schema

```bash
supabase migration new <name>      # new SQL file under supabase/migrations
supabase db reset                  # rebuild the local database from all migrations
pnpm supabase:test                 # pgTAP tests in supabase/tests
pnpm generate:db                   # regenerate apps/api/src/database.types.ts
pnpm seed:local                    # admin user, organization, fake clients and employees
```

Migrations are forward-only. A bad migration is fixed with a corrective migration, never by
rolling back. CI applies every migration to a fresh database, runs the pgTAP tests, and fails
if the committed database types are stale. On `main`, the **Deploy database migrations** job
pushes pending migrations to the hosted project before the API deploys; see the
[application deployment guide](app-deployment.md) for its secrets.

## Environments

There is a single hosted Supabase project today, used by the deployed app and for development.
It becomes the development project when the first customer data or external pilot user arrives:
create a new production project, point a new GitHub environment at it, let CI replay the
migrations, run the seed without fake data, and move the custom domains. Nothing in the schema
or code changes for that switch.
