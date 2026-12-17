# File backup inventory

[ADR 055](architecture/adr-055-backups-and-recovery.md) defines coverage. The writer and the independent scan identify a committed file by `(organizationId, fileRole, sourceId, revision)`. The ledger assigns one `versionId` to that tuple. A repeated registration must agree on the committed bytes. Only `versionId` travels on the queue.

Use the [operator recovery procedure](backup-recovery.md) to rehearse a restore, establish the latest recoverable point and decide whether to proceed or roll back.

The immutable manifest keeps both identities. The role determines the source relation, including for files that share a bucket or a path.

| File role                                             | Source ID                                                                 | Revision                                                                                                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| signed-sheet, test-sheet, itm-report                  | ID of the signed sheet, test sheet or ITM report signing                  | Published PDF version after the update. Match historical evidence by digest in the owning folder and use the version in the matching filename. |
| signing-agreement                                     | Agreement signature ID                                                    | 1 for the employee, 2 for the employer. Renewals have new signature IDs.                                                                       |
| draft-word, draft-pdf, issued-word, issued-pdf        | Document revision ID, including accident documents                        | Save number within the role, starting at 1. Issuing creates a separate role even when the path stays the same.                                 |
| signed-copy                                           | Document revision ID                                                      | Attachment number, increasing across removal and reattachment.                                                                                 |
| evacuation-plan                                       | Plan ID                                                                   | Saved plan version.                                                                                                                            |
| client-file, accident-evidence                        | Client file ID (including confirmed imports) or accident evidence file ID | 1 per completed file record.                                                                                                                   |
| invoice                                               | Stripe invoice or refund ID from the billing row                          | 1 for the stored PDF.                                                                                                                          |
| signed, typed-copy, attested-original, paper-original | Accident statement ID                                                     | Publication number within the role, starting at 1.                                                                                             |

Mutable writers must persist the publication number with the source in the commit. Reusing the same bytes after an intervening save still advances it. The scan must be able to read it independently of the ledger.
The trusted writer and scanner must establish ownership and successful publication. They check the original path, revision, content type, size and digest against the committed source and its bytes. For a signing agreement, the signature party determines the revision. Reject a path that disagrees with that evidence.

A recovery reader must still accept older manifests when writers change how they name files. It checks the organization prefix and safe path segments. Statement paths also have an allowlist because temporary ID photos share the same folder.

Issuing a document retires each current draft file as `replaced` in the same transaction. The seven-day window starts at issuance. The issued files remain live under their own version IDs, even when the path and bytes are unchanged. A failed issue leaves the draft live.

Join a separate retirement event to the immutable manifest by `(organizationId, versionId)`. Its reason and retirement time apply only to that version. A missing manifest is a gap. Delivery order and the latest object at a path cannot establish which revision is current. Required signature history stays live across later signatures.

## Source registration

Inside the publication transaction, a trusted writer calls `private.register_file_backup` with the organization, role, source ID, revision, path, SHA-256, byte count and content type. UUIDs use canonical text. Invoice and refund IDs keep their original spelling. The role determines the bucket. A second registration for the same identity must match all file metadata. An absent deployment marker returns no ID and creates no work.

The copier can read a Storage object only while the matching bucket **and** path have a live lease. It validates the claim against the manifest contract before reading. Supporting a role in the ledger does not connect its writer. Each writer must still prove that it published those bytes.

## Signed PDF publication

The first PDF of each training sheet, test sheet and ITM signing round can become the input to a signature. The same applies to a training row fill or void and an examiner refill. The API uploads each candidate once to its own path in `documents`. It sends the SHA-256 and length of those bytes to `publish_signed_sheet`, `publish_test_sheet` or `start_itm_report_signing`. Each function registers the file in the transaction that publishes it. A rewrite must match the preceding version and digest. Signatures on these PDFs publish through `finalize_signature`.

The API creates the sheet or round UUID before publication and reuses the full request on transport failure. A replay returns the original backup ID even if a later version is current. An inconclusive response leaves the uploaded file intact. Only a confirmed loser or rejection on the first attempt permits cleanup. The dispatcher can pick up a committed version even if the API never receives its ID.

Only the deployment owner can insert the single `true` row in `private.file_backup_deployment`. Both environments start empty. Keep the table empty in shared non-production and exclude its data from exports and restores. Production deployment must check the marker and worker configuration before connecting a producer. No request parameter, session setting or application role can enable recording.

`finalize_signature` takes `p_size_bytes` alongside the evidence. It checks the candidate path against the updated document and returns one row with `committed` and a nullable `backup_version_id`. The ID is absent on a lost race or when recording is disabled. A retry of the original committed candidate returns the same ID even after the PDF advances. With recording enabled, a missing or conflicting ledger entry fails the replay and preserves the signed file. A replay never registers work. The producer can enqueue `{ versionId }` after a successful response with an ID. Keep that ID internal.

For agreements, the API calls `finalize_agreement_signature` with the evidence and signed PDF byte count. Only the service can call it. The evidence triggers check the signer and session and settle the agreement or renewal in the transaction that registers the version. A replay must match the immutable evidence at that path and supply a valid byte count. When recording is enabled, the count and digest must match the original ledger entry. A missing entry is a gap for reconciliation.

The dispatcher and copier have separate grants. Neither the API nor user roles can call the following functions. Validate nullable results at the boundary because generated function types omit SQL nullability.

- `dispatch_file_backups(p_limit)` returns up to 1,000 due `version_id` rows, skipping active leases. Each selected version is eligible again in five minutes if delivery fails. Dispatch never marks it verified.
- `claim_file_backup(p_version_id)` returns no row for an unknown ID or disabled deployment. Only `claimed` carries a five-minute `claim_token`, `claim_until`, the ledger’s `organization_id` and a manifest for `fileBackupManifestSchema`. Compare the manifest’s owner to that column. The claim serializes commit time in UTC so retries produce identical manifests. A `busy` delivery must leave the existing lease alone. A `verified` duplicate can be acknowledged.
- Call `complete_file_backup(p_version_id, p_claim_token)` only after verifying the object and manifest. A false result means the worker has no current lease. A new claim always gets a new token.

## Retirement and source removal

Record the end of a version's lifetime in `private.file_backup_retirements` in the same transaction as the change. The first reason and timestamp win. A later deletion cannot restart a replacement window. Retirement leaves the manifest, dispatch and verification unchanged.

Deleting an archived client retires every revision of each deleted signed sheet, test sheet and agreement signature. The triggers match the deleted row's organization, file roles and source ID even when Storage no longer lists the PDF. A later signature alone preserves earlier versions.

After deleting the source rows, `delete_archived_client` checks the complete set of Storage keys, including prefix matches and earlier PDFs. The new statement sees publishers that committed while deletion waited. A key stays out of the removal list while **any** version at that bucket and path remains unverified, even between leases. Recording adds one request per held key to `private.deferred_file_removals`. A restored database without the deployment marker still withholds pending sources but records no new events or removals.

### Retirement markers and recovery

The dedicated Worker in `apps/backup/src/retirements.ts` exports a `scheduled` handler.
Each invocation processes up to ten batches of ten markers. It stops after a short
batch and handles one marker at a time. Its configuration has no trigger, queue or
public route.

Supply `FILES`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and an expiring
`RETIREMENT_TOKEN` for `file_backup_retirement_writer`. Supabase grants that role
only the two delivery RPCs. It cannot read primary files, change copy status or
release deferred removals. The API and other backup roles cannot call these RPCs.

- `claim_file_backup_retirements()` leases up to ten due events, oldest due first.
  Parallel runs skip locked rows. Each event gets a fresh token and moves to the back
  of the waiting work with a five-minute delay. A missed run, interrupted batch or
  lost claim response leaves the events available for a later run. Without the
  deployment marker the claim returns no rows and completion returns false.
- The Worker passes each event to `writeRetirement(store, event)` in
  `apps/backup/src/retention.ts` even if the copy is still pending. The event carries
  only the organization and version UUIDs, first reason and original UTC timestamp.
  Keep the database spelling, including microseconds, identical to
  `snapshot_file_obligations` across retries.
- Only a matching read-back of `files/{organizationId}/retirements/{versionId}.json`
  permits `complete_file_backup_retirement(p_version_id, p_claim_token)`. A current
  lease records `marker_verified_at`. An interrupted completion either committed or
  leaves the event due after expiry. An identical marker is safe to replay.
- A failed claim logs `retirement_claim_failed` and the HTTP status when available.
  Check the writer credentials and service health before retrying.
- A conflict leaves the existing marker untouched. Investigate `retirement_mismatch`
  and `retirement_failed` by version ID. The handler continues with other events
  before reporting individual failures. Successful acknowledgements stand.
  Marker delivery alone cannot prove coverage or authorize pruning.

During isolated recovery, call `readRetirement(reader, { organizationId, versionId })` from
`apps/backup/src/storage.ts` before making a restored record live. Apply retirements even when
they postdate the export. A null result means no marker was found. Check independent coverage
before inferring that the file is live. Investigate missing copies and conflicting evidence.

### Previewing retention

In a trusted Node process with `--import tsx`, call
`await previewRetention(reader, report, abnormalLoss, asOf)` from
`apps/backup/scripts/retention.mjs`. Pass the unmodified verified result of
[running reconciliation](#running-reconciliation), an independent loss signal and the
actual preview time in UTC. Keep the original timestamp strings, including microseconds.

Use a trusted `psql` on `PATH`. Supply `PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSFILE`,
`PGSSLROOTCERT` and optionally `PGPORT` outside the repository. Provision a separate
login that can assume only `file_backup_inventory_reader`. This role cannot log in
or be assumed through the API. It has no access to the shared private schema.
The adapter runs `psql -XqAt -w -v ON_ERROR_STOP=1` with `PGSSLMODE=verify-full`,
`PGGSSENCMODE=disable` and a 15-second connection timeout. It sets the role locally
inside a read-only transaction. Verify those permissions and TLS on the target
endpoint before activation.

The adapter queries `backup_inventory.file_backup_retention_inventory` once for the
verified snapshot UUID. It checks the header, contiguous positions, ordered versions
and independent totals across all organizations, including earlier retirements.
Only a complete stream and confirmed success within five minutes reach
`dryRunRetention`, which validates the obligations and checks the bucket.

No rows means unavailable. A disabled or missing capture, unknown bucket, gap, missing
copy verification or unconfirmed retirement marker blocks the stream. A verified empty
inventory requires a header with independent zero counts and two successful empty
bucket listings. Only an explicit false from an independent loss check permits a
preview. Investigate `retention_suspended` using its stage (input, connection,
process, stream or verification). Keep raw diagnostics, records and candidates out
of logs.

Use `r2Inventory(bucket)` from `apps/backup/src/r2.ts` with independently scoped
read-only access. The adapter exposes only `get(key)` and `listPage('files/', cursor)`.
It cannot restrict the underlying credential. Start with null. Return
up to 1,000 full keys in `keys` and the opaque continuation in `next`, with null only at
confirmed completion. A final page can be empty, but a page with a continuation
must contain keys. List recursively without filtering by organization, key kind or
age. Throw on listing or read errors. The preview checks the entire key set before and
after verifying every manifest, object and marker. Live IDs must exactly match the
verified snapshot. A retirement at or after the cutoff, a new unmatched version or any
unexplained key suspends the pass. Investigate and reconcile a fresh snapshot after
concurrent work settles.

`suspended` carries no candidates. `verified` can have an empty `candidates` array.
Only replaced drafts qualify after seven full days. Other retirements require thirty.
The preview holds the inventory in memory and never removes anything. Two listings
cannot guarantee a consistent snapshot during writes or detect matching omissions in
untrusted inputs. Activation still requires separately provisioned read access and
independent loss monitoring. Any future pruning requires fresh checks under separate
authority and the safeguards in ADR 055.

### Deferred primary removal

Use the internal Worker in `apps/backup/src/cleanup.ts` with `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY` and an expiring `REMOVAL_TOKEN` for `file_removal_worker`.
It has no route, schedule, queue, service key or R2 binding. Only primary objects
already withheld for copying qualify.
The seven- and thirty-day windows apply to backup copies, which this Worker cannot touch.

- At ledger insertion, pin the current Storage UUID and version if the length and
  media type match. An unpinned version cannot authorize removal. A deferral reserves
  the exact bucket and path permanently. Publication, reconciliation, uploads and
  deferral serialize on that key in READ COMMITTED transactions. Recording off still
  preserves reservations. An ordinary Storage batch skips a deferred key even if a
  previous listing released it. If a Storage mutation holds the object during
  registration, the pin can refuse the transaction with `55P03` to avoid waiting
  while holding the same key. A batch that locks several keys in the opposite order
  to a concurrent deferral can still receive `40P01`. Retry after rollback from a fresh
  read of the source.
- `claim_deferred_file_removals()` takes no arguments and returns up to ten rows.
  Each contains `organization_id`, `bucket`, `path`, `object_id`, `object_version`
  and a fresh five-minute `claim_token`. Parallel calls skip locked requests.
  The Worker handles one lease at a time, stopping at a short batch or ten batches
  per invocation. Failures log only the event, HTTP status when available and the
  validated object UUID for a failed removal. With the deployment marker absent
  there are no claims or removals.
- The private bucket must have versioning disabled and exactly one current object at
  the key. Every ledger entry there must agree on the organization, source, digest,
  Storage identity, size and type. Each needs a verified copy, retirement and verified
  retirement marker. A live reference, including a reservation or signature evidence,
  blocks cleanup. Historical sheet and agreement PDFs wait for client deletion.
  Invoices, ITM reports, temporary photos and keys without obligations stay out.
- Issue one Storage DELETE for the claimed path with `versionId` set to the pinned
  version. Send the UUID in `x-removal-object` and the lease in `x-removal-claim`.
  Keep request headers, paths and subrequest traces out of logs. Storage needs SELECT
  for DELETE RETURNING. Both policies permit only the single-object delete operation.
  No download, signing, listing, upload, overwrite or batch removal is authorized.
- Storage rolls back its permission check and performs the actual deletion under
  elevated authority. A database trigger locks the request, checks the deployment,
  lease and eligibility again and records `removed_at` with the deletion. The request
  remains as a reservation. Losing a response after commit requires no acknowledgement.
  Before commit, a failed call leaves work available after expiry. A missing object
  never counts as success. Investigate it as a gap, especially before verification.
  The receipt proves Storage metadata removal. Physical byte reclamation is internal
  to the provider and can follow the commit.

Run `pnpm --filter @ssm-usor/backup drill:cleanup` with Docker and ports 59240–59242
free. The disposable project uses synthetic uploads and simulated verification receipts.
It tests a contended object pin, scoped JWTs, concurrent claims, a lost marker after the permission check,
expiry, response loss, key reuse and a mixed batch with a pending copy. If interrupted, remove only the printed
`cleanup-…` project using `pnpm exec supabase stop --project-id <id> --no-backup`.

### Remaining work before activation

- Drain pre-activation writers before the [first reconciliation snapshot](#reconciliation-snapshot).
- Keep the production marker in place once recording begins. A deletion with recording off produces no retirement or deferred removal. Reinstalling the marker cannot recreate either event. Reconciliation must flag missing sources and block pruning until the gaps are resolved.
- Check that each writer records retirement. Holding bytes alone does not establish a retirement date.
- Schedule and monitor the retirement writer in production, measure its backlog and reconcile the markers against independent coverage.
- Verify the Storage operation, version targeting, header forwarding and trigger behavior on the deployment target before enabling cleanup. Monitor unresolved requests and missing sources separately. Keep every new reference writer in the reservation and live-reference checks.

## Ordinary client and employee uploads

The API chooses a fresh UUID and reserves a hidden `client_files` row as the member. It
writes once using the service key. `publish_client_file` locks the reservation and checks
the API's SHA-256, type, length and path against it, plus the returned object ID, path,
type and length against Storage. The transaction sets `ready_at` and registers
`client-file` revision 1. Replay returns the original ID. A lost response permits removal
only if a conditional delete of the pending row succeeds. The dispatcher can recover a
committed version after a missed enqueue.

Scan `client_files` with `ready_at is not null` for both ordinary uploads and confirmed imports.
Accident evidence has its own rows and policies.

Deleting a row retires its registered version and defers removal if verification is
outstanding. The member loses row and Storage access at commit. Only an unheld path
returned by `delete_client_file` goes to immediate removal. A new reservation cannot
reuse an existing object or a registered identity. Reconciliation must report stale
hidden reservations and orphaned Storage objects separately. Losing a reservation
or upload response, or failing to remove an unheld source after deletion, can leave
one behind. An orphan is never a committed file.

### Checking a copy on a quiet day

Use `await publishSyntheticCopy(target, uploader)` from
`apps/backup/src/synthetic-copy.ts`
only after an operator provisions a synthetic organization, an active synthetic
client and a dedicated ordinary member with access only to that organization.
Pin their lowercase UUIDs in `{ synthetic: true, organizationId, clientId, userId }`.
Keep shared non-production and real tenants out of the check. Synchronize the
operator clock to UTC. Rebuild the probe with the API release or rollback whenever
the app contract changes. Check for HTTP 426 if an upload fails before authentication.

The trusted uploader must establish its own `scope` from the authenticated account
and its provisioned client. The probe checks that scope against the pinned target
before calling `upload(path, init)`. The adapter must restrict the destination to
that client on the approved API origin, add the member's bearer token and refuse
redirects. Never supply an admin, impersonation or service credential. The ordinary
file upload publishes a unique PDF through the ledger and queue. A lost response
can still leave a committed file.

If publication returns `failed`, save that receipt immediately. For `published`,
save the exact JSON descriptor in private operator storage, scoped to this
environment and protected against modification. It holds the start time, pinned
scope, nonce, file ID, byte count and SHA-256. Never log the descriptor, send it to
Discord or expose it to the monitor. Keep request tracing off. A lost descriptor
requires a new upload.

Allow time for delivery. A later process can call
`await verifySyntheticCopy(target, descriptor, env, reader)` with the independently
pinned target and parsed JSON. Use the same scoped `env` as
[reconciliation](#running-reconciliation). The verifier rebuilds the PDF from the nonce
and checks its length and digest. The read-only `synthetic_file_obligation` RPC times out after 15 seconds and
requires the recording marker, organization, client, file ID, SHA-256 and length.
Only the reconciler can look up the verified, unretired client PDF at that exact
path. Pending, missing or conflicting evidence fails the check.

Give the verifier a separate read-only R2 adapter with only `get(key)`. Stream the
full object, return null for absence and throw on read failure. Bound all adapters'
running time. Verification reads the matching manifest, recovers the bytes through
EOF and checks that the retirement marker is absent. It never lists the bucket.
Database UTC timestamps can differ from the operator clock by up to one minute.
The 26-hour lifetime still runs from the original operator start time.

Give the independent monitor only the latest `{ status, startedAt, checkedAt }`
receipt, including failures. Keep paths, bodies and errors out of logs. This code
schedules no work and deletes nothing.
After verification or investigation, remove test files through the synthetic
client's ordinary file flow. Until then they stay live. Deletion starts the normal
thirty-day retirement window and counts toward loss monitoring. A successful
check never authorizes pruning.

## Accident evidence

Scan `work_accident_evidence_files` with `ready_at is not null`, including earlier
files named by a replacement. Each file has its own immutable Storage path and
`accident-evidence` revision 1. The API hashes the validated bytes and writes them once.
The audited `publish_work_accident_evidence` transaction matches the reservation,
Storage object ID, path, length and media type, marks the file ready and registers
the obligation. The copier verifies the digest before completing the backup. Only a successful deletion of a still-pending reservation permits cleanup
after a lost publication response.

Replacing a file keeps its predecessor live. Individual, whole-case and archived-client
deletion retire the deleted files and keep any unverified bytes for the copier. The member
loses access when the row goes away. A failed immediate removal can leave an orphan for
reconciliation. Neither orphaned objects nor unfinished reservations establish publication.

### Electronic statement signatures

Scan `work_accident_statement_signatures` by statement ID, including voided statements.
Each document has a single immutable evidence row. A correction starts a new statement,
so each digital role has revision 1.

- The declarant publishes `signed`, including for an art. 134 declaration. Read
  `storage_path` and `digest_after` from the `statement` evidence.
- The filer publishes `typed-copy` from those fields on the `typed_copy` evidence.
  For an electronic original, the same row also publishes `attested-original` from
  `attested_original_path` and `attested_original_digest`.
  Filing changes the statement's current PDF but keeps the declarant's PDF live.
- Filing a paper statement publishes only the typed copy. The paper upload has its
  own writer. Never register the temporary `id-photo`.

Measure each file while verifying its digest during reconciliation.
The API hashes and measures the signer's PDF bytes and uploads each to a fresh path
without overwriting. The service-only `finalize_statement_signature` checks the returned
object IDs, paths, PDF type and lengths against Storage. It locks the case and statement,
checks the session and the statement fields used for rendering, and commits the audited
evidence, state change and registrations together. A prepared deletion blocks publication.

After commit, enqueue each returned ID separately. Retry the identical request after an
uncertain response and keep both uploads even if that retry fails. A replay requires
matching evidence and, with recording enabled, matching ledger entries. Only a definitive
first rejection permits discarding the attempted files. Unreferenced uploads left by an
interrupted request need reconciliation.

### Paper originals

Scan `work_accident_statements` with a non-null `paper_original_path`, including filed and
voided statements and medical declarations. Use the statement ID and `paper-original`
revision 1. Check the bytes against `paper_sha256`, measure their length and read the
media type from Storage. A correction requires a new statement.

The API validates the file, hashes those bytes and uploads them without overwrite to
`paper-original-<32 lowercase hex digits>` in the statement folder. Each attempt has a
fresh name. Storage locks the case against deletion during insertion. Only the published
original is visible to members. The service-only `publish_statement_paper_original`
checks the audited actor, effective membership, writable client, open case and statement
under lock. It matches the Storage ID, path, length and media type, then saves the receipt
time, path and digest and registers the version in the same transaction.

Retry an uncertain publication with the same arguments. A replay returns the same
version ID even after filing. Enqueue only that ID after commit. Only a definitive first
rejection permits removing the attempted object. Interrupted uploads and inconclusive
retries can leave private candidates for reconciliation. They never block a fresh upload.

### Deleting an accident case

An owner first calls `prepare_work_accident_delete`. This locks the case against new
writes and refuses a case with recorded communication or statement signatures.
`work_accident_objects_to_remove` locks the prepared case and lists the objects under
its statement folder and each of its document folders. It returns two arrays in one row
so the REST row limit cannot cut off a large case. The API removes only those keys,
including any ID photo, before removing evidence and deleting the case as the owner.

Any unverified version at the same bucket and path holds the object, including earlier
names and keys no current row identifies. With recording enabled, the list transaction
records deferred removals. A retry lists the remaining objects again. The final delete
refuses ordinary leftovers but accepts deferred keys even if verification finished in the
meantime. Without the deployment marker, unverified objects stay in place without
scheduling cleanup. Direct statement deletion still requires an empty folder.

Deleting a statement retires all four statement roles by statement ID. Deleting a document
revision retires its draft, issued and signed-copy roles by revision ID. These triggers
run on actual row deletion, including an archived-client sweep, even for missing objects.
A key under the folder with no matching source row can be held without retiring its
version. Document revisions publish under the case lock and reject a prepared deletion.

## Document revisions

Scan `document_revisions` by organization and revision UUID. The document's displayed
revision number belongs to its filename. The backup identity uses `draft_save` for the
draft role, starting at 1 and advancing even while recording is disabled. A revision
has one source format throughout its life. Word drafts name `docx_path`, numbered
accident dossiers name `pdf_path`. Check the draft bytes against `draft_sha256`.
Measure the length and verify the media type against Storage for every file.

For both issued and superseded rows, each issued role has publication number 1.
Match Word files against `docx_sha256` and PDFs against `pdf_sha256`. A dossier
reuses its draft PDF. A Word revision can issue without a converter. Missing metadata or
bytes need investigation. A filename alone cannot establish publication.

The API hashes and measures the exact bytes it uploads to fresh paths. Publication
checks the Storage ID, path, length and media type. Generation, regeneration,
hand edits and copies of an issued revision use `publish_document_draft`. Queued
regeneration must still be due and the draft untouched. Issuance rechecks the
original bytes against the locked draft and publishes any converted PDF alongside it.
A replacement or issue retires the preceding draft in that same transaction.
Issuance leaves the reused file live. Discard and replacement release only unheld
paths. Pending sources wait for verification, including through case or client deletion.

The API enqueues only returned version IDs. If a response is lost, the dispatcher
can recover the work. For a missing or changed document (`DOC01` or `DOC02` with HTTP
400), the API discards only the new upload. This also applies to a converted PDF or a
signed attachment. Inconclusive writes and failed cleanup can leave private objects
for reconciliation.

## Signed copies

Scan `document_signed_copies` for received and confirmed copies, including those on
superseded revisions. Join `document_signed_copy_counts` on `revision_id`. The revision
UUID and `attachments` give the source ID and publication number for `signed-copy`.
Read the PDF at `storage_path`, measure its length and verify it against `sha256`.
A counter alone after removal represents no live attachment.

Each attempt uploads to its own private key in the document folder. The service-only
`publish_document_signed_copy` checks the Storage ID, path, length and media type.
It locks the issued revision and checks the expected attachment count, path and
confirmation state. Return links also require the same live send and counted attempt.
The transaction advances the count even with recording disabled. Confirmation changes
no bytes and creates no new work.

Replacement and removal retire the exact preceding attachment as `replaced` or
`deleted`. A pending version holds the source through removal and client or case
deletion. After commit the API enqueues only the returned version ID and removes
only a released path. A lost response leaves the obligation due for dispatch.
Private candidates from failed or interrupted attempts need reconciliation.

## Evacuation plans

Scan `client_evacuation_plans` by organization, plan ID and `version`. Read the PDF at
`pdf_path`, measure it and check its digest against `pdf_sha256`. Each accepted save
advances the version, even for identical bytes or with recording disabled. Opening
a plan, downloading it or editing a browser-only drawing creates no work.

The API validates the scene and PDF and uploads those exact bytes once under a fresh
UUID. Only the service can call `publish_evacuation_plan`. It checks the audited
actor and effective membership, locks the active client and fixed workplace and
matches the expected plan version and path. It checks the Storage ID, path, length
and PDF type and commits the scene, PDF reference, digest and obligation together.

Members can read only the current PDF, including on an archived client or workplace.
Replacement, explicit deletion and workplace deletion (including an archived-client
sweep) retire the previous version and hold any unverified bytes. Deleted plan IDs
stay reserved so a delayed create cannot publish revision one again.

Only a confirmed conflict (`EVP01` with HTTP 400) permits discarding the attempted
upload. An uncertain response leaves the file in place, even if a later save already
replaced it. The dispatcher can recover a missed enqueue. Reconciliation must
distinguish private orphan uploads from committed versions.

## Confirmed import copies

Confirmation reserves one hidden destination per client file. The Worker checks SHA-256
and length on the source and on the immutable destination, even after a duplicate.
A retry after an uncertain copy checks the destination again. Only the service can
publish it. Each successful publication registers revision 1 under the destination UUID,
including when one photograph supplies several employees. Temporary sources and
improvement copies are excluded.

The invitation list uses the employee links established at confirmation. It does not expose
pending files. Each delivery tries up to 100 pending destinations in file ID order.
Storage failures, database transport errors, query or pool timeouts, lock refusals,
deadlocks and connection exhaustion retry the page even if another file failed permanently.
After retries run out, or if all file failures are permanent, the Worker continues
past the last attempted ID. Daily cleanup starts again at the first unpublished file.
A lost enqueue leaves the obligation due for dispatch. The folder completion time
permits later cleanup of the temporary sources and cannot establish individual publication.

## Billing PDFs

A paid invoice, test proforma or full refund gets its own immutable candidate in `billing-invoices`. The webhook and scheduled retry both use `publish_billing_invoice_pdf`. The invoice row lock selects one candidate. A concurrent loser removes only its own upload. A lost response preserves the upload and leaves any committed obligation due for dispatch. The original invoice and its reversal have different source IDs. Reconciliation must inspect the stored `pdf_path` on each issued row.

## Reconciliation snapshot

Use an expiring JWT for `file_backup_reconciler` with the publishable key. Only the
authenticator assumes this dedicated role. Keep its credentials separate from the API,
dispatcher and copier. It has no direct access to private tables and cannot claim,
verify, retire or remove a version. Its [quiet-day lookup](#checking-a-copy-on-a-quiet-day)
works independently of the snapshot.

POST JSON to the public RPCs below in separate READ COMMITTED requests. Without the
deployment marker all seven snapshot RPCs return null, even for an existing snapshot. Treat null
as unavailable. Choose a UUID before calling `capture_file_backup_snapshot(p_id uuid)`.
It calls the private capture function and returns `id`, `cutoff`, `item_count` and
`unknown_buckets`.

The header in `private.file_backup_snapshots` and all items commit together. The
`visibility` field records the PostgreSQL snapshot used for every source and the bucket
list. The UTC instant `cutoff` is the start of the calling statement, a conservative time
for reporting. A commit between that instant and snapshot acquisition may be included.
A writer that already checked for the marker before activation can commit after capture
without recording its version. Drain those transactions before the first capture.
During ordinary scans, writers that commit after snapshot acquisition record their own
versions. Never filter on a writer's timestamp to reconstruct visibility. The scan reads
no ledger or object rows.

At first activation, pause publication and deletion, including background jobs. Commit
the marker separately. Confirm that older writer transactions, including prepared
transactions, have finished. As a final check, run this in a fresh owner session.
An uncommitted transaction that already checked the marker still holds a read lock.

```sql
begin;
lock table private.file_backup_deployment in access exclusive mode nowait;
commit;
```

A lock failure, an unknown transaction state or an older open writer blocks rollout.
Resolve the outstanding transactions and repeat the check. Once it succeeds, capture a
new snapshot before resuming writers. Discard any cutoff taken during the transition.

Retry the same ID after interruption, even after losing the commit response. A retry
returns the original capture while it exists. Start a new ID to observe later commits.
Read `item_count` and `unknown_buckets` from the header and call `file_backup_snapshot_page(p_id, p_after, p_limit)`
with `p_after` initially zero and a positive limit up to 1,000. Persist the last processed
`position` with the results. Positions are contiguous from one within a snapshot only.
Require every position through `item_count` and investigate a missing header, early end or
unknown bucket. The bucket list excludes known temporary, improvement and template buckets.

Rows count evidence, so several rows can describe one version.

- `file` holds a published reference, including the current PDF of each signing round.
  An issued invoice awaiting its PDF is a gap. Stored invoices need a measured hash.
  Null lengths need measurement and paper originals need their media type checked.
- `history` reserves each earlier revision through the current version minus one.
  Audit events for training and test sheets record the committed path and digest,
  including unsigned fills, voids and examiner changes. Even identical PDFs keep
  their digest on each new path. A revision missing either value needs a matching
  signature to prove the bytes.
- `signature` preserves one electronic signature ID and its consecutive input
  (`digest_before`) and output (`sha256`) without guessing a revision. A training
  signature belongs to the row with the same record and void timestamp. A live
  signature matches a live row. A missing or ambiguous sheet leaves a gap.
  Scope matches to organization, role, source ID and the exact `version_prefix`.
  Append the decimal revision and `-<8 lowercase hex digits>.pdf`. ITM revision one
  uses `1.pdf` and the prefix already includes the signing round ID.

Any `gap`, missing match, ambiguity or contradiction blocks coverage. A prefix, counter
or listing alone never proves publication. Capturing a snapshot never authorizes pruning.

Each enabled capture, including a retry, removes up to two unlocked snapshots idle for
more than seven days, oldest cutoff first. The header and all positions expire together.
Capturing the same ID or reading an item or obligation page renews the seven days without
changing the cutoff. With recording disabled, nothing expires or renews. Cleanup leaves
the ledger, retirements, audit evidence and files intact.

After seven days without a capture or page read, start a fresh reconciliation with a new
UUID. Reusing an expired UUID would create a new cutoff. Discard saved positions and use
the fresh verified report for the weekly restore sample and retention preview.

### Measuring snapshot sources

Call `measureSnapshot(header, source)` in `apps/backup/src/measure-snapshot.ts` with the
original header. Use PostgreSQL JSON values, including an ISO cutoff with its UTC offset
and original precision, safe integer counts, positions and sizes, and explicit nulls.
The scanner checks the whole position sequence before opening any object. An invalid
header or interrupted page rejects the pass without results. Retry the same snapshot.

Implement `SnapshotSource` with trusted reads independent of the backup ledger.

- `page(id, after, limit)` reads the ordered JSON array from `file_backup_snapshot_page`.
  Continue from the last position, including after a short page.
- `list(prefix, cursor)` calls `snapshot_sheet_paths(p_id, p_prefix, p_after)` with the
  exact version prefix in `documents`. Start with null. Each page contains up to 1,000
  full `paths` in name order. Pass `next` unchanged as the next cursor until it is null.
  An invalid scope returns null for the whole response and stops the scan.
- `metadata(bucket, path)` calls `snapshot_object_metadata(p_id, p_bucket, p_path)`
  before and after each stream. It returns `bucket`, `path`, Storage UUID (`object_id`),
  `size_bytes` and `content_type`. Missing, archived, deleted and out-of-scope objects
  return null.
- `open(object)` uses an authenticated Storage GET. While recording is enabled the role
  can download eligible sources from **any retained snapshot**. Only the listing and
  metadata RPCs narrow the read to the supplied snapshot ID. Storage denies bucket
  listing, signed URLs and writes. Reject a different object or a partial response.
  Read one body at a time through EOF and keep the evidence and measurements in memory.

Pass the returned `SnapshotResult[]` directly to `verifySnapshotCoverage` with the
same header. For registration, use each ordinary file's position and measurement and
call `resolveSheetHistory(group.rows, group.candidates)` for each sheet. When all paths
are known, read those objects directly. Otherwise finish listing the scoped candidates
before opening any PDF. Ignore other uploads at a known revision. Reject duplicate
candidate paths. A failed read, incomplete listing or unresolved sheet leaves every affected
position as a gap. Keep paths and evidence out of alerts. Registration still has to
recheck the live records and object identity.

### Registering a live file

Use the sheet history procedure below for `signed-sheet`, `test-sheet` and `itm-report`,
including revision one. For any other `file` item with no gap, read the exact object at the
snapshot bucket and path, identify its Storage UUID and measure its length, media type
and lowercase SHA-256. Use immutable uploads. The snapshot contains no Storage object ID
and an invoice has no source digest. SQL cannot detect a substitution that predates
measurement when there is no independent digest. Treat uncertain provenance as a gap.

Call
`register_snapshot_file(p_snapshot_id uuid, p_position bigint, p_object_id uuid, p_size_bytes bigint, p_content_type text, p_sha256 text)`
in a separate READ COMMITTED transaction per item, after measurement. Without the
deployment marker it returns null. Otherwise it locks the owning rows in publication
order, checks the live reference and Storage metadata, then calls
`private.register_file_backup`. Repeating a live match returns the same version UUID.
The dispatcher can pick it up after commit. The reconciler cannot supply a path or
choose a different identity.

The measured object ID stays bound to the version in `private.reconciled_file_objects`
independently of snapshot cleanup. A delayed deletion or overwrite of a pending object
fails with `reconciled_file_pending`. The usual retirement and deferred removal rules
still apply. An issued file can share its exact final draft object after retirement.

Keep the position unresolved on any failure.

- `file_backup_snapshot_item_missing` means the position was absent.
  `file_backup_snapshot_unresolved` also rejects all sheet and signing round items.
- `file_backup_snapshot_measurement_mismatch` rejects invalid measurements or disagreement
  with the snapshot. `file_backup_snapshot_object_mismatch` rejects a missing, different
  or inconsistent Storage object.
- `file_backup_snapshot_stale` means the committed reference no longer matches or a case
  is being deleted. This check applies even if the ledger already contains the version.
- `file_backup_snapshot_path_conflict` rejects a retired identity, a pending removal or
  incompatible use of a key. `file_backup_version_mismatch` comes from normal registration
  when the version already has different metadata.

For an older snapshot, independently match the original identity and metadata to its
ledger entry and verify the corresponding backup bytes and manifest. Never substitute
the current file or advance the cutoff on the strength of a returned ID. Resolving
history and signature evidence, hashing Storage bytes and verifying R2 coverage belong
to the scanner and verifier.

### Resolving sheet history

Give `resolveSheetHistory` in `apps/backup/src/sheet-history.ts` every snapshot row for one
organization, role and sheet or signing round, across all pages. Supply the complete set of
scoped candidates. Call `measureSheetCandidate(metadata, body)` with the Storage `object_id`,
`bucket`, `path`, `content_type`, `size_bytes` and optional `sha256`. It hashes the stream
through EOF, checks the exact length and compares any supplied digest. A failed read or
incomplete listing must stop the pass.

The resolver checks the current path and digest and enforces every recorded audit
path and digest. Each signature must identify exactly one consecutive pair by both
digests in the same version prefix. An unsigned change can separate pairs on a training
or test sheet. An ITM round requires a signature for every transition.

An audited path alone cannot detect corruption. Without a matching signature or an
audited digest, the resolver reports `missing_digest` for that position and blocks
coverage of the group. Unrelated uploads provide no evidence.

Success returns measured `versions` by snapshot position and `signatures` linking each
signature position and ID to its input and output positions. Failure returns a `gap` and
the affected position when known, with no partial registration results.

### Registering a complete sheet

Pass the entire successful result unchanged to
`register_snapshot_sheet(p_resolution jsonb)` in one READ COMMITTED transaction
per sheet or ITM signing round. Include `ok`, `snapshot_id`, `organization_id`, `file_role`,
`source_id`, `versions` and `signatures`. The two arrays can be in any order. The scanner
is responsible for listing every scoped candidate and hashing each through EOF. SQL
cannot detect an omitted alternative upload with identical bytes.

Expect a JSON array with one `item_position` and `version_id` pair per measured version,
including the current file. Match by snapshot position. Signature positions have no
separate backup ID.
Registration locks the current publication and checks the group's snapshot positions,
audit paths, live signature ownership and digest transitions. It checks and pins every
Storage object through the same registration path as other files. Any failure rolls
back the whole group. Leave it unresolved and retry after lock contention, including
SQLSTATE `55P03` when a signing transaction holds a training row.

A retry of a live group reuses the same IDs. A later save or deletion makes the group
stale even if all versions were already registered. Verify those versions independently
against the original snapshot before counting them toward coverage.

### Verifying one snapshot

Call `verifySnapshotCoverage(reader, header, results, obligations)` in
`apps/backup/src/coverage.ts` with the original header and every position across all pages.
Use safe integers for counts and positions. Build `results` independently of the ledger.

- For an ordinary `file`, keep the snapshot fields and attach `measured` with the Storage
  object ID, bucket, path, digest, length and media type.
- For each sheet or ITM round, pass one `sheet` group with all `rows` and measured
  `candidates`. The verifier runs the history resolver and counts each signature position.
- Supply a `gap` with its snapshot ID and position for any unresolved input. Never skip
  a failed measurement or pass a partial listing to the resolver.

Page `snapshot_file_obligations(p_id, p_after, p_limit)` like the snapshot items.
Check every `position` in the returned array before passing the non-null `obligation`
values to the verifier. Signatures have no separate obligation. A missing file or
history obligation blocks coverage. Registration may follow capture.

Each obligation includes the expected `manifest`, `verifiedAt` and first `retirement`
event (null while live). Preserve the exact UTC timestamp text, including microseconds.
The manifest must match `claim_file_backup` byte for byte. Converting through a
JavaScript Date can lose precision or change the offset spelling.

The reader checks each independent manifest, streams the exact bytes and checks the
retirement marker. A concurrent deletion can stamp a retirement before the cutoff
and commit after capture. Investigate the discrepancy, withhold that cutoff and start
a fresh snapshot after the transaction settles.

Record `verifiedCutoff` only when non-null. Alerts can use the counts and snapshot UUID
with up to ten `gapPositions`. The result covers only the supplied snapshot. It cannot
establish completeness of the wider inventory, cover later writes or authorize pruning.

### Running reconciliation

Call `await reconcileSnapshot(env, snapshotId, reader)` from `apps/backup/src/reconcile.ts`
in a trusted operator process. Supply the project's `SUPABASE_URL`, its
`SUPABASE_PUBLISHABLE_KEY` and an expiring `RECONCILER_TOKEN` for `file_backup_reconciler`.
The runner checks the token's role and expiry before use. Supabase authenticates it
and enforces the grants. Keep the service key out of this process. Supply an independent
read-only `BackupReader` whose `get(key)` streams the complete backup or returns null
for an absent key. Read errors must throw.

Save a lowercase UUID before the first call. Within the [seven-day window](#reconciliation-snapshot),
reuse it after an interruption, a lost response or a pending copy. Each attempt starts
from position one of the same capture and measures the sources again. Snapshot rows and
measurements must fit in memory.
Each obligation page has a 15-second deadline. The runner checks every position,
including nulls for signatures. It skips
existing files and complete groups. If any sheet version is missing, it submits the
whole proven group together. The normal dispatcher delivers pending copies.

The copier verifies the claimed digest and length even when Storage serves a cached
response. The scanner can also check cached bytes against a committed digest or a
signature. Invoices have no independent source digest. For those measurements the
scanner requests a fresh URL and rejects reported cache hits. An Age header is accepted
only for an explicit Cloudflare miss with age zero. Check hosted Storage cache behavior
before activation. A nonce alone cannot prove freshness.

If Storage confirms an ordinary file disappeared during a replacement or deletion,
the runner keeps the captured reference with a null measurement. It cannot register
that file. Coverage requires the captured SHA-256, a verified obligation matching the
original reference, and a matching retirement marker dated at or after the cutoff.
The runner reads the independent manifest and hashes the backup bytes again.
Invoices and sheet history still need their primary sources. A conflicting measurement
or interrupted read remains a gap.

If any version lacks an obligation, the runner reads the ledger again after the
registration pass and checks that every previously seen or returned ID still matches.
A fully registered snapshot needs one ledger pass. If a retirement marker arrives
after its ledger page, the runner rereads just that position and requires the same
manifest and verification time plus the exact retirement event. The runner returns
`snapshotId`, `status` and `verifiedCutoff`. Only `verified` carries a non-null cutoff.
Keep that UTC string exactly as returned, including fractional seconds.

- `disabled` means capture returned null because recording is off.
- `failed` means the pass stopped, for example on an interrupted page or an uncertain
  registration. A registration may already have committed.
- `incomplete` and `verified` include `itemCount`, `verifiedVersions`, `errors` and up to
  ten `gapPositions`. A stale reference, conflicting object or busy signature row
  leaves the runner free to register other files. The final read checks every version
  again. Missing obligations stay unresolved. Retry the same ID after lock contention.
  If a save or deletion made the capture stale, investigate the missing version and
  take a new snapshot. A newer revision cannot stand in for the captured one.

Use a fresh UUID to include later commits. The runner makes one pass. It never polls,
activates recording, persists a cutoff or removes data.

## File backup health

Use a separate expiring JWT for `file_backup_monitor` to call `file_backup_health()`.
The role can read aggregates only. Without the deployment marker the RPC returns
SQL null. Otherwise one statement snapshot reports UTC `observedAt` and cumulative
counts of all versions and deletions. Replacements never count as deletions.

Pending work includes leased items. Age starts at commit for unverified copies
(including retired versions), retirement for unverified markers and request time
for unresolved removals. Each oldest timestamp is null when its count is zero.
`overdueCopies` counts pending copies at least thirty minutes old.

`priority` uses five minutes for all sheet, ITM report, agreement, issued Word and PDF,
signed copy, statement and invoice versions, including unsigned versions in those
roles. `other` uses fifteen minutes. Each `due` count includes deadlines in
`(observedAt - 24 hours, observedAt]`, even for pending copies. `onTime` counts
those verified by their deadline. Coverage and loss detection need independent evidence.

### Checking ledger health

Call `await readBackupHealth(env)` from `apps/backup/src/health.ts` with `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY` and an expiring `MONITOR_TOKEN` for `file_backup_monitor`.
Treat a null observation or failed request as unavailable and keep retention
suspended. Keep credentials and response bodies out of logs.

For a five-minute poll, call `assessBackupHealth(observation, baseline, asOf)` with the
independent monitor's current UTC time. Use the complete earlier observation saved
outside the primary infrastructure. Allow up to five seconds of clock skew between
the monitor and the database. A write just after the observation timestamp has age
zero. Reject observations older than five minutes. Preserve microseconds.

- Check `reasons` for delays of thirty minutes or more. The three ages measure whole
  milliseconds at `observedAt` since commit, retirement or deferred removal request.
  Null means no pending work in that queue when the observation is valid and fresh.
- `priorityGoalMet` and `otherGoalMet` each require 99% verified by the deadline.
  A cohort with no deadlines returns null. A quiet day still needs independent
  heartbeat, consumer, coverage and export checks.
- `abnormalLoss` is true if either cumulative count fell, or if new deletions reached
  100, or reached both ten and 10% of the previous version count. Replacements
  do not count as deletions. An earlier baseline over fifteen minutes old can still
  reveal a rewind or a deletion burst, but it cannot clear this check. Other missing
  or unusable evidence gives null. Only an explicit false clears the loss check.

An operator must verify and establish the first baseline. Advance it only when
the loss check returns false, independently of delay and export alarms. After a
loss incident, keep the previous evidence until an operator
investigates and clears the incident. Never automatically replace a stale baseline.
These functions do not schedule checks, persist evidence or send alerts.

### Weekly recovery sample

Once a week, call `await verifyRestoreSample(reader, report, obligations)` from
`apps/backup/src/restore-sample.ts` in a trusted process with a synchronized UTC clock.
Give it a separately scoped read-only `BackupReader`. Return null only for a confirmed
missing key and throw on read errors. Bound read times in the adapter.

Use the unmodified verified [reconciliation report](#running-reconciliation).
With the scoped reconciler, call `await readRestoreInventory(env, report)` from
`apps/backup/src/reconcile.ts` to page the obligations for that snapshot with a 15-second deadline per page, including
earlier signed versions. Transfer them privately to the recovery process. Keep that
process independent of the primary database. The caller must establish provenance.
A cutoff older than 26 hours, a future cutoff, an unverified entry, duplicate versions
or an empty set fails the check.

A version retired after capture remains eligible. A sampled retirement already in the
ledger requires an exact marker. If the marker arrived after the inventory read, the
sample still verifies the original bytes and requires a valid marker dated between
the cutoff and the time of the read, allowing five seconds of database clock skew.
The receipt keeps the start time. Earlier retirements conflict with the snapshot.

The inventory must fit in memory. The check sorts by version UUID and reads up to
ten distinct versions. It advances ten places each Monday at 00:00 UTC and wraps
at the end.
Retries in the same week select the same versions for unchanged input. Changes to
the set can shift the selection. Total bytes depend on the selected file sizes.
Recovery streams one file at a time through EOF into a discard sink, checks the
manifest, length and SHA-256, then checks retirement evidence.

Keep only `status`, the start time `checkedAt`, the number attempted (`checked`) and
the number that failed (`failures`). Invalid input yields `failed` with both counts
zero. Only a nonempty sample with no failures yields `verified`. The independent
monitor must reject missing or malformed receipts, future timestamps and receipts
older than eight days.
The sample cannot establish coverage or authorize pruning. It schedules and sends
nothing.

Run `pnpm --filter @ssm-usor/backup exec vitest run src/restore-sample.test.ts src/reconcile.test.ts`
locally. The synthetic exercise reconciles a draft and a signature chain, recovers
all three versions, then loses the earlier PDF and expects one failure.

### Independent backup reports

The [local operator runner](#local-monitor-state) calls `monitorBackups` from
`apps/backup/src/monitor.ts` outside the backup Workers. Use isolated rehearsal
credentials for drills. Keep shared non-production disconnected.

Supply the scoped [ledger reader](#checking-ledger-health) settings as `ledger`, the
read-only [database archive](database-backup.md#observing-nightly-exports) listing and
HEAD adapter as `archives`, a dedicated Discord `webhook` and an independent UTC clock
`now()`. Keep network traces off. The ledger request times out after 15 seconds.
Bound other reads and the whole run at the caller.
Supply asynchronous readers for independently held evidence, scoped to this
environment. Preserve the original UTC timestamp strings and return the latest
attempt even on failure.

- The runner supplies the prior ledger observation, held incidents and the UTC
  completion time of the previous poll from private state. A gap
  over fifteen minutes raises an alarm. Watch for silence independently outside the
  Workers and the monitor itself. A stopped process cannot send its own alarm.
  A heartbeat only establishes liveness.
- `readReconciliation()` returns the unmodified latest `reconcileSnapshot` result.
  `readVerifiedCutoff()` returns the last verified cutoff, retained across failed passes.
  Require a complete verified pass with that exact cutoff in the last 26 hours.
  Signature positions can make the item count larger than the version count.
- `readSyntheticCopy()` returns `{ status, startedAt, checkedAt }`. Require a verified
  copy started within 26 hours and checked between its start and the monitor time.
  `readRestoreSample()` returns `{ status, checkedAt, checked, failures }`. Require
  a verified, nonempty sample with zero failures within eight days.
- The runner keeps the previous successful `receipt` separately from loss codes.
  Each message includes the summary. A healthy run sends once per
  UTC day. Unchanged alarms repeat after one hour. Changed codes and recovery
  send immediately. A missing, malformed or future receipt cannot suppress a send.

Inspect `issues` and `delivery` separately. Store only non-null replacements. The
`receipt` holds the run time as `sentAt` and its issue codes after a successful post.
A failed send leaves the receipt unchanged. Investigate delivery failures independently.
Save `nextBaseline` only when present. A valid loss comparison can advance it during
unrelated delivery, export and delay alarms. Invalid or stale observations and unresolved
loss never advance it. Keep the heartbeat separate from both. Reports expose counts,
times and the snapshot UUID, with no gap positions. No result authorizes pruning.

### Local monitor state

Use Node with `--import tsx` and `apps/backup/scripts/monitor.mjs`. Give one operator
account a dedicated directory (0700) on a trusted local filesystem outside the checkout.
Keep a separate directory per environment. Protect and rotate the monitor token, archive
credentials and webhook separately from state. Keep state across credential rotations.

Independently verify the counts and scope of a fresh `readBackupHealth` observation.
Call `await bootstrapBackupMonitor(directory, observation)` once within five minutes.
It creates `monitor.json` (0600) exclusively. The first poll reports a missing heartbeat.

Every five minutes call `await runBackupMonitor(directory, source)` once. Supply the
ledger, archives, webhook, synchronized UTC clock and the readers for reconciliation,
cutoff, synthetic copy and restore evidence. The runner supplies the saved state.
Supervise each invocation in its own process with a hard timeout shorter than the
poll interval. Alert independently on rejection, timeout or failed delivery. A completed
poll records its finish time even on an alarm or failed post. Only a successful post
replaces the receipt. A counter rewind or mass deletion freezes the baseline and stays
in subsequent reports even if the post failed and the counters recovered. The runner
compares ledger counters and persists new loss codes before checking the local clock
again or reading other evidence. That write leaves the previous baseline, receipt and
heartbeat intact. The runner checks the clock again after collecting evidence so it
can accept receipts completed during the poll. If the clock moves back before delivery,
the poll fails without posting and can retry. A rollback during delivery leaves the
lock in place for inspection.

From `apps/backup`, have a separate supervisor run
`node --import tsx scripts/monitor.mjs /absolute/private/directory` even on quiet days.
This read-only check needs no network or credentials. It prints `live` and exits zero
for a completion at most fifteen minutes old. Alert through an independent channel on
`missing`, nonzero exit or silence. The check rejects missing, invalid or future evidence.
Supervise the host separately since a local check cannot detect its own outage.

A poll holds `monitor.json.lock` through delivery and renames it over the state file
after flushing the update. Never break a live lock. After interruption, stop polling,
confirm the process has exited and preserve all files privately. If a
`monitor.json.pending` checkpoint remains, treat it as an unresolved loss. Investigate
and reconcile before a fresh bootstrap. Otherwise check the saved loss codes, Discord
and the ledger before moving a stranded lock aside. Resume from the saved state.
A post may have succeeded without a recorded receipt.
Investigate stale or lost state and reconcile any loss before clearing an incident.
To clear it explicitly, archive the directory and bootstrap a fresh one with newly
verified counts. Never automate this reset. No schedule or service is installed.

## Signed-sheet drill

With Docker running, Node 24, pnpm and Python 3.13, from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter '@ssm-usor/api^...' build
pnpm --filter @ssm-usor/pdf setup:signer
pnpm --filter @ssm-usor/backup drill
```

Leave ports 57430–57432 free. The drill creates a temporary Supabase project from migrations, seeds a synthetic sheet and two signature requests and runs the bundled Workers against local Queues and R2 in Miniflare. It uses only synthetic credentials, a throwaway CA and an in-process signer. It removes the project and files on exit. If killed, remove only the printed `backup-…` project with `pnpm exec supabase stop --project-id <id> --no-backup`.

The trainee signs with the marker absent. The commit must return no ID, the ledger must
stay empty and reconciliation must report `disabled`. The drill also uploads an
unreferenced candidate in the same sheet folder.

With recording enabled, the reconciler reads the snapshot through PostgREST and measures
the original and the trainee's PDF in Storage. After registration commits, the trainer
signs before the reconciler receives its response. The drill drops that response.
Retrying the same snapshot must find the original two versions still pending. The
trainer's transaction records the third version independently.

Expect a simulated dead letter and a failed completion after both R2 writes for the
trainer's PDF. The drill deletes that source, expires the lease and invokes the
five-minute dispatcher. The Worker copies the earlier versions and verifies the stored
third copy. A duplicate delivery acknowledges it.

Recovery reads the inventory independently and creates the missing file without
overwriting adjacent data. The member read goes through the signed-sheet store with each
organization's token. Only the owner in the correct organization gets the PDF. Both
signatures must validate against the CA, accounts, certificate serials, names, fields,
signing times and digest chain.

Reconciliation must now verify two versions at the original cutoff and three in a
fresh snapshot. The ledger keeps the same three IDs and R2 holds only their objects
and manifests. Removing the trainer's R2 object must block the later cutoff even though
the ledger still marks it verified. The earlier snapshot must still verify both of its
versions. Restoring the missing object must let the later snapshot verify again.
The read-only retention preview must return no candidates before and after the loss
and suspend while the object is absent, even with the earlier successful report.
The weekly restore sample uses that same report and the three live obligations from
the snapshot. It must check all three versions each time, record one failure while the
trainer's PDF is missing and verify again after restoration.

With no other copies pending, a dedicated specialist signs in to the disposable project.
The quiet-day probe posts a unique PDF to the in-process API through the ordinary
client-file upload route. The publication transaction must leave a ready file and a
pending obligation. The drill serializes the private descriptor and reloads it on each
check. The scoped reconciler lookup and read-only R2 check must fail before dispatch
and verify after the dispatcher and copier run. The drill compares the R2 bytes with
the request body, flips one bit without changing the length and requires a failed
receipt. Restoring the original bytes must make the same check pass again. The drill
invokes the checks directly and sends no notifications. It does not test hosted
delivery or scheduling.

The drill saves two different Word files to the same draft before delivering either version. It delivers the second save first and recovers both files byte for byte from R2.

The same drill publishes a synthetic invoice through the billing transaction and registers separate client and statement objects directly in the ledger. It recovers each through the queue and verifies distinct bytes at an identical path in `billing-invoices` and `client-files`. This checks transport and access control independently of the writers.

The drill also publishes a returned contract, races two owner replacements against that
same copy, then removes the winner before delivery. Only the two committed versions
reach the queue. It checks that the owner loses access to each retired path and recovers
both PDFs byte for byte after delivering the newest first.

The plan drill loses the first publication response after a replacement commits.
It deletes the plan before delivery and rejects a delayed create with the same ID.
It delivers the second save first, dispatches the missed first save and recovers
both PDFs byte for byte.

## Deployment boundary

The migrations grant separate roles to the dispatcher, copier, retirement writer, reconciler, monitor and primary cleanup Worker. Recording starts disabled.
CI bundles all four Workers in dry runs. No workflow deploys them or attaches a producer to the API.
Signing without a binding still commits. A lost enqueue leaves the version due for dispatch.

The dispatcher sends at most 100 IDs per run. A delivery during a lease retries.
A failed dispatch becomes eligible after five minutes. A scheduler tick just before the
deadline can defer the retry until the following tick.

The copier logs `backup_mismatch` and retries a failed integrity check, including a digest
mismatch or a malformed claimed manifest. Other copy errors log `backup_failed` and
retry without an immediate alert.
The dead-letter consumer logs `backup_dead_letter` and acknowledges each exhausted
delivery. It leaves the ledger entry available for investigation and retry.

After processing a batch, the copier sends one Discord alert for integrity failures or
exhausted deliveries. It counts deliveries and samples up to ten distinct version UUIDs
from valid queue messages. Malformed dead letters count without contributing an ID.
An absent or blank webhook disables alerts, including in the local drill. A failed post
is logged and dropped without changing acknowledgements or retries. Persistent failures
can alert again on subsequent deliveries and on the dead-letter queue.

PR 10 must run the following checks before it applies production migrations or activates recording.

- Verify the production project, private EU Standard bucket, queues, consumer version and
  credentials. Fail deployment on missing configuration. Keep backup credentials and bindings
  out of the API and shared non-production, except for the API's production send-only binding.
- Require a dedicated, nonblank `DISCORD_BACKUP_WEBHOOK` secret on the production copier
  only. Keep subrequest tracing off to protect the URL. Verify both alert types with
  synthetic deliveries before connecting a producer. Check that alerts and logs omit
  paths, credentials and request or response bodies.
- Deploy and test the consumer and dead-letter queue before connecting a producer. Use a
  disposable project with synthetic data to exercise the enabled path. Use separately scoped,
  expiring JWTs for `file_backup_copier`, `file_backup_dispatcher`, `file_backup_retirement_writer`,
  `file_backup_reconciler`, `file_backup_monitor` and `file_removal_worker`.
  None needs the service key. Test token rotation and a replacement consumer without
  interrupting recording.
- Bind the queue only in the validated production API bundle. Keep the dispatcher separate.
  Verify bucket protections, an independent restore path and the rollback procedure before
  installing the recording marker. Never give the API access to R2.

After deployment verify ordinary signing on shared non-production with recording disabled.
Hosted backup provisioning, credentials, drills and activation require separate approval.
