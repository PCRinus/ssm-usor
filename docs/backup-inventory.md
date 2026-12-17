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

The copy Worker uses one scoped credential for dispatch, copying and retirement delivery. Neither the API nor user roles can call the following functions. Validate nullable results at the boundary because generated function types omit SQL nullability.

- `dispatch_file_backups(p_limit)` returns up to 1,000 due `version_id` rows, skipping active leases. Retries follow the [dispatch backoff](#deployment-boundary). Dispatch never marks it verified.
- `claim_file_backup(p_version_id)` returns no row for an unknown ID or disabled deployment. Only `claimed` carries a five-minute `claim_token`, `claim_until`, the ledger’s `organization_id` and a manifest for `fileBackupManifestSchema`. Compare the manifest’s owner to that column. The claim serializes commit time in UTC so retries produce identical manifests. A `busy` delivery must leave the existing lease alone. A `verified` duplicate can be acknowledged.
- Call `complete_file_backup(p_version_id, p_claim_token)` only after verifying the object and manifest. A false result means the worker has no current lease. A new claim always gets a new token.

## Retirement and source removal

Record the end of a version's lifetime in `private.file_backup_retirements` in the same transaction as the change. The first reason and timestamp win. A later deletion cannot restart a replacement window. Retirement leaves the manifest, dispatch and verification unchanged.

Deleting an archived client retires every revision of each deleted signed sheet, test sheet and agreement signature. The triggers match the deleted row's organization, file roles and source ID even when Storage no longer lists the PDF. A later signature alone preserves earlier versions.

After deleting the source rows, `delete_archived_client` checks the complete
set of Storage keys, including prefix matches and earlier PDFs. Its fresh snapshot
includes publishers that committed while deletion waited. With recording on,
each released ledger key goes to `private.deferred_file_removals` even if
the copy is verified. Immediate cleanup receives only unregistered keys.
With recording off, unverified versions still hold their sources but create
no new events or removal requests.

### Retirement markers and recovery

The copy Worker uses `FILES`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and an
expiring `COPIER_TOKEN` for `file_backup_copier`. Dispatch and retirement delivery
run independently. A failure in either still lets the other finish. The token can
claim and complete copies and retirement markers but cannot remove primary files.

The copy Worker stops starting retirement rows 270 seconds after requesting
the lease. Dispatch, retirement claims and marker completion have 15-second
deadlines. A slow bucket write can still outlast the window. Leave unconfirmed
work for retry after lease expiry.

- `claim_file_backup_retirements()` leases up to 100 due events, oldest due first.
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
- `retirement_deadline` means the batch ran out of time. Unconfirmed rows retry
  after lease expiry. Check R2 and database latency if it repeats.
- A conflict leaves the existing marker untouched. Investigate `retirement_mismatch`
  and `retirement_failed` by version ID. The handler continues with other events
  before reporting individual failures. Successful acknowledgements stand.
  Marker delivery alone cannot prove coverage or authorize pruning.

During isolated recovery, call `readRetirement(reader, { organizationId, versionId })` from
`apps/backup/src/storage.ts` before making a restored record live. Apply retirements even when
they postdate the export. A null result means no marker was found. Check independent coverage
before inferring that the file is live. Investigate missing copies and conflicting evidence.

### Backup retention

Leave backup pruning disabled. Preserve the first retirement event for each version.
Before implementing deletion, test the [retention rules](architecture/adr-055-backups-and-recovery.md#retention-and-deletion)
against bucket locks, incomplete inventory, abnormal losses and keys already pruned.
Removing a primary source under the safeguards below never removes a backup.

### Deferred primary removal

The production API retries primary removals alongside its hourly Stripe job.
The two jobs run independently. Non-production skips cleanup. The API uses its
existing primary Storage credential and has no access to the backup bucket.

Each invocation calls `due_deferred_file_removals(100)` once. It accepts only
organization-scoped paths in `documents`, `client-files` and
`work-accident-statements`. ID photos stay outside this queue. The API
deduplicates keys, processes one file at a time and stops after four minutes.
It counts a removal only when Storage names the file in the response.
Each listed key moves behind the other waiting keys. A failed batch cannot
block the next one. Listing creates no lease and never resets the original
request time used by the monitor.

A key qualifies only while recording is enabled and no live reference remains.
Every version must match the pinned Storage object and version, share the same
source and digest, have a verified copy and have a confirmed retirement marker.
The bucket must be private with versioning disabled. Invoices and ITM reports
stay out. Sheets and agreements need a deletion retirement. Keep queued keys
reserved even after removal. Publish only through the guarded writers and add
new references to `private.has_file_reference` before protecting another role.

The database must recheck the request when Storage deletes the object. A
completed deletion records `removed_at` in the same transaction. Losing the
response requires no acknowledgement. A failed transaction leaves the request
open. Investigate an unexplained missing object as a gap. The receipt proves
metadata removal. Physical byte reclamation is internal to the provider.

If a request remains open for two hours, check the last scheduled run, the
copy and marker queues, any live reference and the exact Storage object.
Expect a bulk closure of 1,000 files to take at least ten hourly runs. The
two-hour alarm can fire while this queue is draining. Check progress and the
oldest outstanding key before attributing the alarm to volume.
Keep the source whenever the evidence conflicts. The seven- and thirty-day
retention windows apply to backup copies only.

Run `pnpm --filter @ssm-usor/backup drill:cleanup` with Docker and ports
59240–59242 free. The disposable project uses synthetic uploads and simulated
verification receipts. It exercises disabled recording, concurrent runs,
interrupted deletion, a lost response and an adjacent bucket. If interrupted,
remove only the printed `cleanup-…` project using
`pnpm exec supabase stop --project-id <id> --no-backup`.

### Remaining work before activation

- Drain pre-activation writers before the [first reconciliation snapshot](#reconciliation-snapshot).
- Keep the production marker in place once recording begins. A deletion with recording off produces no retirement or deferred removal. Reinstalling the marker cannot recreate either event. Reconciliation must flag missing sources and block pruning until the gaps are resolved.
- Check that each writer records retirement. Holding bytes alone does not establish a retirement date.
- Include retirement delivery in the production copy schedule, measure its backlog and reconcile the markers against independent coverage.
- Verify deletion and rollback with the target Storage version before enabling cleanup. Monitor unresolved requests and missing sources separately. Test new file roles against the deletion guards.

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

With recording on, deleting a row retires its registered version and queues removal. The member loses row and Storage access at commit. Only an unheld path
returned by `delete_client_file` goes to immediate removal. A new reservation cannot
reuse an existing object or a registered identity. Reconciliation must report stale
hidden reservations and orphaned Storage objects separately. Losing a reservation
or upload response, or failing to remove an unheld source after deletion, can leave
one behind. An orphan is never a committed file.

### Running the nightly checks

At activation, give one private EU job `runVerification` from
`apps/backup/src/checks.ts`. Start after 01:47 UTC and before the 01:50 monitor
poll. The job reports the archive check first, then [coverage](#running-reconciliation),
the [weekly sample](#weekly-recovery-sample) when due and a delivery check.
It sends failures too. Keep this job separate from the API and copier.

- Use `{ mode: 'nightly', snapshotId, ...next }` with a fresh UUID. Save the
  returned `next` privately per generation, even on failure. Serialize runs.
  Omit the saved state at rollout, during recovery and for a full rehearsal.
  The job reads all files when the last verified full scan is missing or at
  least 29½ days old so a slightly earlier start still triggers it on night 30.
  A failed sample forces a full scan on the next run.
  Save the job’s `scanMode`, `copySource` and results with the activation
  evidence. The monitor’s status alone cannot establish that a scan was full.
- A recent, live publication outside the test organization can prove delivery.
  The job reads its backup in full. An unreadable copy fails the restore check
  even if a subsequent test upload succeeds. Otherwise, when no delivery from
  the last hour qualifies, the job exercises the ordinary upload path. That
  leaves at least 25 hours of the 26-hour window for the next nightly check.
  Before activation, measure the longest full scan plus the upload wait.
  Check that both fit before the previous delivery evidence expires.
- Investigate a failed run. Retry any `unsubmitted` results with their original
  timestamps through the [monitor binding](#independent-backup-reports).
  Inspect cleanup failures separately. For incomplete coverage, retry the same
  snapshot while its evidence is available.
- After deploying the copier with recording enabled, use `{ mode: 'smoke' }`
  to require a fresh test upload. A smoke run does not check the recording marker.

The code installs no schedule. Before activation prove the host can read both
buckets with independent read-only credentials, use the private monitor binding
and finish the largest scan plus the upload wait. Bound adapter calls and test
timeouts and missed runs. Keep the primary service key and writable bucket
bindings out of this job.

### Checking a copy on a quiet day

Provision a dedicated ordinary member with access only to a synthetic organization
and its active test client. Pin their lowercase UUIDs in
`{ synthetic: true, organizationId, clientId, userId }`. Establish the account's
scope independently from the authenticated member and client. Restrict its upload
and release calls to that client on the approved API origin. Refuse redirects.
Rebuild with the API on app contract changes. Use UTC and synchronize clocks.

The job publishes a unique PDF, then checks the same private descriptor every
30 seconds for up to 40 retries. The reconciler checks the exact tenant, file,
digest and length through `synthetic_file_obligation`. The reader verifies
the full backup and manifest and checks for retirement. Only the final result
reaches the monitor. Keep the nonce, descriptor and file details out of logs.

After successful coverage, delivery and any due sample, the job keeps the newest
candidate and skips files less than an hour old. It releases at most five older
test uploads per run. It verifies the backup bytes and reconstructs the PDF from
its nonce before calling the member's ordinary delete action. Resolve an already
removed file only when its absence is confirmed. Throw on uncertainty.
An unreadable backup stops cleanup, raises a restore alarm and forces a full
scan. A failed member delete leaves the file for retry. These
deletions count toward loss monitoring and start normal retirement. A lost
upload response can leave a committed file for a later run.

## Accident evidence

Scan `work_accident_evidence_files` with `ready_at is not null`, including earlier
files named by a replacement. Each file has its own immutable Storage path and
`accident-evidence` revision 1. The API hashes the validated bytes and writes them once.
The audited `publish_work_accident_evidence` transaction matches the reservation,
Storage object ID, path, length and media type, marks the file ready and registers
the obligation. The copier verifies the digest before completing the backup. Only a successful deletion of a still-pending reservation permits cleanup
after a lost publication response.

Replacing a file keeps its predecessor live. Individual, whole-case and archived-client
deletion retire the deleted files and queue registered paths during recording.
The member loses access when the row goes away. Reconcile failed cleanup of
unregistered uploads. Neither orphaned objects nor unfinished reservations establish publication.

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

While recording, any registered version at the same bucket and path holds the
object, including earlier names and keys no current row identifies. The list
transaction records deferred removals. A retry lists the remaining objects again. The final delete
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
paths. Registered sources wait for copy and retirement verification during recording.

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
`deleted`. During recording, a registered version holds the source through removal
and client or case deletion. After commit the API enqueues only the returned version ID and removes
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
sweep) retire the previous version and queue its registered path during recording. Deleted plan IDs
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
the fresh verified report for the weekly restore sample.

### Measuring snapshot sources

Run [reconciliation](#running-reconciliation) against the original capture. The runner
checks every position before opening a file. A full scan reads through EOF, compares
its SHA-256, size and media type with the available evidence and checks Storage identity
before and after the read. An incomplete listing, interrupted read or contradictory
measurement blocks verification. Invoices have no independent source digest. Investigate
any uncertainty about their origin.

While recording is enabled the reconciler can download eligible sources from **any
retained snapshot**. The listing and metadata RPCs restrict reads to the given snapshot
ID. Storage denies bucket listing, signed URLs and writes. Keep identifiers, paths and
evidence out of alerts except for the bounded report fields below.

For a missing ordinary version, `register_snapshot_file` locks the owning records
and rechecks the live reference and measured object. The caller cannot supply a path.
A retry of a live match reuses the same version UUID. The Storage pin in
`private.reconciled_file_objects` survives snapshot expiry. Storage skips a pending object during
deletion and rejects overwrites with `reconciled_file_pending`.

### Resolving sheet history

For each training sheet, test sheet or ITM signing round, verify the current version
and every earlier revision together. Use the committed paths when available. Otherwise
finish listing the document's own version prefix and hash the eligible candidates.
Reject unordered listings, paths outside the captured revisions, conflicting
audit evidence and ambiguous matches. Resolve each sheet once per scan and use
the same proven revisions for registration and coverage.

Each signature must prove exactly one consecutive pair of revisions by input and output
digest. Unsigned changes can separate pairs on training and test sheets. ITM rounds
require a signature on every transition. Without an audit digest or matching signature,
an old path alone cannot establish the bytes.

`register_snapshot_sheet` rechecks the live publication, signature ownership, transitions
and Storage objects in one transaction. Either the complete group registers or none of
it does. Retry lock contention (`55P03`) after the other writer finishes. A later save
can make registration stale. An already registered version still needs independent
verification against the original capture.

### Running reconciliation

Call `await reconcileSnapshot(env, snapshotId, reader)` from `apps/backup/src/reconcile.ts`
in a trusted operator process. Supply the project's `SUPABASE_URL`, its
`SUPABASE_PUBLISHABLE_KEY` and an expiring `RECONCILER_TOKEN` for `file_backup_reconciler`.
The runner checks the token's role and expiry before use. Supabase authenticates it
and enforces the grants. Keep the service key out of this process. Supply an independent
read-only `BackupReader` whose `get(key)` streams the complete backup or returns null
for an absent key. Read errors must throw.

Use the default full scan at rollout, during recovery, after changing buckets or
when investigating a gap. It reads every required backup in full. After a
verified run, a nightly job can call
`reconcileSnapshot(env, snapshotId, reader, 'nightly', previousVerifiedCutoff)`.
Take the cutoff from the last verified report for this generation. Without a
prior cutoff or `reader.head`, the job does a full scan.

For an unchanged source, the nightly scan matches the captured evidence against
each version verified before that cutoff. It checks primary metadata, the
independent manifest and retirement evidence. To skip the file bytes it requires
the exact length and R2's own SHA-256 from `head` at measurement and coverage.
The copier supplies SHA-256 on create. Missing checksums require streaming.
A conflicting checksum or length leaves a gap. A changed receipt stops the run.

New or unverified revisions require full reads for that source, as do invoices
without a captured digest. A metadata check cannot detect same-size primary
corruption or damaged backup bytes behind an intact provider checksum. The
[weekly recovery sample](#weekly-recovery-sample) always hashes the selected bytes.

Save a lowercase UUID before the first call. Within the [seven-day window](#reconciliation-snapshot),
reuse it after an interruption, a lost response or a pending copy. Each attempt starts
from position one of the same capture and measures the sources again. Snapshot rows and
measurements must fit in memory.
Each snapshot and obligation page has a 15-second deadline. The runner checks
every position, including null obligations for signatures. It skips registration
for existing files and complete groups. If any sheet version is missing, it submits the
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
The nightly optimization reads the ledger before measurement as well. If a retirement marker arrives
after its ledger page, the runner rereads just that position and requires the same
manifest and verification time plus the exact retirement event. The runner returns
`snapshotId`, `startedAt`, `status` and `verifiedCutoff`. Only `verified` carries a
non-null `verifiedCutoff`. An incomplete or failed scan includes `capturedAt` from
the snapshot header when available. It orders captures but proves no coverage.
Preserve the exact UTC strings, including fractional seconds.

- `disabled` means capture returned null because recording is off.
- `failed` means the pass stopped, for example on an interrupted page or an uncertain
  registration. A registration may already have committed.
- `incomplete` and `verified` include `itemCount`, `verifiedVersions`, `errors` and up to
  ten `gapPositions`. Count each unproven position once and add one error for each
  unknown bucket. A stale reference, conflicting object or busy signature row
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

### Rotating the three backup tokens

Use separate project-scoped tokens for `file_backup_monitor`, `file_backup_copier`
and `file_backup_reconciler`. Keep signing material off all Workers. Before
activation, prove the intended issuer and role grants in a disposable hosted
project. A successful local HS256 drill cannot establish hosted acceptance.
For an external issuer, review [Supabase's signing key process](https://supabase.com/docs/guides/auth/signing-keys)
and test rotation and revocation without disrupting application sessions.
Never substitute a service key.

Issue the three tokens as a set. Make the monitor token expire first or at the
same time so it can warn about the whole set without holding the other tokens.
On the trusted issuance host, from `apps/backup`, pipe a JSON object containing
`MONITOR_TOKEN`, `COPIER_TOKEN` and `RECONCILER_TOKEN` into
`node --import tsx scripts/check-rotation.mjs`. Keep secrets out of arguments
and logs. This checks role labels and expiry order only. Check each token against
its allowed and forbidden operations on the target project.

Rotate with the six-month recovery exercise or earlier if the issuer requires it.
Deploy and test the new copier and reconciler credentials first, monitor last.
Verify the independent heartbeat and a synthetic copy before revoking old access.
The monitor raises `credentials_expiring` at 30 days remaining. A missing heartbeat
still requires investigation even if no expiry warning arrived.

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

- Check `reasons` for copies or markers delayed thirty minutes and primary removals
  pending two hours across hourly cleanup runs. The three ages measure whole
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

The monitor compares successive fresh, ordered observations. It preserves the
counts from before an incident until the operator clears it. Even a stale or
future observation can reveal a loss if it follows the previous database sample.
It cannot advance the comparison or clear an incident.

### Weekly recovery sample

Once a week, call `await verifyRestoreSample(reader, report, obligations)` from
`apps/backup/src/restore-sample.ts` in a trusted process with a synchronized UTC clock.
Give it a separately scoped read-only `BackupReader`. Return null only for a confirmed
missing key and throw on read errors. Bound read times in the adapter.

Use the unmodified verified [reconciliation report](#running-reconciliation).
With the scoped reconciler, call `await readRestoreInventory(env, report)` from
`apps/backup/src/reconcile.ts` to page the obligations for that snapshot with a 15-second deadline per page, including
earlier signed versions. The sample receives only these obligations, the report
and a read-only backup reader. It never consults the primary database while
recovering bytes. The independent full recovery rehearsal remains required.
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
monitor must reject missing or malformed receipts, clock lead over five seconds
and receipts older than eight days.
The sample cannot establish coverage or authorize pruning. It schedules and sends
nothing.

Run `pnpm --filter @ssm-usor/backup exec vitest run src/restore-sample.test.ts src/reconcile.test.ts`
locally. The synthetic exercise reconciles a draft and a signature chain, recovers
all three versions, then loses the earlier PDF and expects one failure.

### Independent backup reports

At activation schedule `apps/backup/monitor.jsonc` every five minutes in production.
Give it [aggregate ledger access](#checking-ledger-health), `DISCORD_BACKUP_WEBHOOK`
and `HEARTBEAT_URL`. Keep public routes, bucket bindings and subrequest tracing off.

A binding to `BackupMonitor` can submit all four results. Give it only to jobs
trusted to report every check. Keep it out of the API and copier.
If producers need separate permissions, restrict each to its own submission
method before activation.

Check jobs bind to `BackupMonitor` in `ssm-usor-backup-monitor` and call
`await env.MONITOR.getByName('backups').record({ reconciliation })` with any
subset of these results. Send failures too. Keep original timestamps on redelivery.
The monitor orders checks by start time, breaking ties on the delivery check's
verification time. Failures take precedence over successes at the same time.
Unusable results without reliable timestamps count as failures on arrival.
Allow at most five seconds of clock lead. Keep file details, tokens and errors
out of receipts.

- `reconciliation` holds the [nightly result](#running-reconciliation). The monitor
  keeps the latest verified cutoff across failures and up to 14 compact results.
  The newest capture determines the alarm. Within a snapshot the latest attempt
  wins. Without a header, use the attempt start time. Retrying an older snapshot
  cannot clear a newer gap. Inspect older retries directly and investigate any
  missing evidence even if the latest capture passed. After a malformed report,
  take a new snapshot with a fresh UUID. The verified cutoff must be at most
  26 hours old.
- `delivery` holds the [publication or test upload result](#running-the-nightly-checks).
  The 26-hour window starts when the publication committed or the test upload
  began. Rechecking an older file cannot clear a later failed deployment test.
- `restoreSample` holds the [weekly result](#weekly-recovery-sample). Require one
  to ten verified files, zero failures and an age of at most eight days.
- `exports` holds the [nightly check](database-backup.md#observing-nightly-exports).
  Use independent read-only access. Submit after 01:47 UTC before the next poll
  and again after repairs. The previous night expires at the deadline.

A poll allows 15 seconds for the ledger. It reports changed alarms, a new incident
or recovery immediately, plus one summary per UTC day. Earlier export gaps and
missed timing targets appear in the summary. A failed Discord post retries on
the next poll. Interruption after acceptance can duplicate it.

### Baseline and independent heartbeat

Preserve the SQLite-backed Durable Object named `backups` across releases.
Overlapping polls share one read. A missing baseline, a gap over 15 minutes,
a counter rewind or a burst of deletions opens an incident. The monitor saves
it before delivery and retains it through restarts and counter rebounds.

Verify the ledger independently on initial setup and after any gap. Investigate
and reconcile losses before clearance. From `apps/backup` in the production account,
run `pnpm exec wrangler secret put APPROVED_INCIDENT --config monitor.jsonc` and
enter the random ID from the latest alarm. A bad database timestamp cannot set
the clearance time. Correct clock drift and wait for a fresh, ordered observation
with no further loss. Any further deletion during a mass-deletion incident
changes the ID and requires a new investigation. If deletions continue, use the
[writer pause and drain](#reconciliation-snapshot) with recording and monitoring
still enabled. Reconcile the final count and confirm it stays stable through
the next poll before approving the latest ID. Never automate approval or give
check jobs secret-management access.

Point `HEARTBEAT_URL` at a secret HTTPS success URL on an independent service such
as Healthchecks.io, or an equivalent receiver in front of Gatus. Accept an empty
POST and reply 2xx without redirect within five seconds. Alert separately after
15 minutes of silence and notify on recovery. Test silence before activation.
The ping follows durable state and successful delivery of any due post, including
an alarm. It certifies monitor liveness only. A failed poll or Discord delivery
sends no ping. The receiver gets no check results, IDs or credentials for other services.

Run `pnpm --filter @ssm-usor/backup test` locally. The Miniflare rehearsal restarts
the bundled monitor after a simulated Discord 500, then checks the scheduled handler
reports the held loss after counters recover. It uses synthetic data and mocked
outbound requests. Before activation, configure and test producer schedules, private
bindings, incident clearance and independent heartbeat monitoring. No schedules
are enabled here.

## Signed-sheet drill

With Docker running, Node 24, pnpm and Python 3.13, from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter '@ssm-usor/api^...' build
pnpm --filter @ssm-usor/pdf setup:signer
pnpm --filter @ssm-usor/backup drill
```

Leave ports 57430–57432 free. The drill creates a temporary Supabase project from migrations, seeds a synthetic sheet and two signature requests and runs the bundled Workers against local Queues and R2 in Miniflare. It uses only synthetic credentials, a throwaway CA and an in-process signer. It removes the project and files on exit. If killed, remove only the printed `backup-…` project with `pnpm exec supabase stop --project-id <id> --no-backup`.

The nightly job verifies delivery from a recent signed file without an upload.
The monitor receives coverage, delivery, restore sample and empty archive results,
then a separate synthetic upload result. It must report the missing export and initial baseline.

The trainee signs with the marker absent. The commit must return no ID, the ledger must
stay empty and reconciliation must report `disabled`. The drill also uploads an
unreferenced candidate in the same sheet folder.

With recording enabled, the reconciler reads the snapshot through PostgREST and measures
the original and the trainee's PDF in Storage. After registration commits, the trainer
signs before the reconciler receives its response. The drill drops that response.
Retrying the same snapshot must find the original two versions still pending. The
trainer's transaction records the third version independently.

Expect a simulated dead letter and a failed completion after both R2 writes for the
trainer's PDF. The drill proves the guard keeps that source, then simulates losing its
Storage record in an isolated transaction on the disposable project.
It expires the lease and invokes the five-minute dispatcher. The Worker copies the earlier versions and verifies the stored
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
The weekly restore sample uses the verified report and the three live obligations from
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
both PDFs byte for byte. Once both retirement markers verify, the API removes
the two primary files. The current Word draft must remain readable.

## Deployment boundary

Copying, reconciliation and monitoring each use a separate role. Recording starts
disabled. CI bundles two file backup Workers. The copy Worker handles queue
delivery, dispatch and retirement markers. The monitor has no bucket binding.
Neither can remove primary files. No workflow deploys them or attaches a producer
to the API. Signing without a binding still commits. A lost enqueue leaves the
version due for dispatch.

After validating the consumer, schedule the copy Worker every five minutes.
Verify the trigger actually runs and both dispatch and retirement delivery succeed
before connecting a producer. Investigate `dispatch_failed` by HTTP status or, if
unavailable, check queue delivery and ledger connectivity. The dispatcher
sends at most 100 IDs per run. A delivery during a lease retries. Each dispatch sets the
next eligible time based on the version’s age at dispatch. Retry after five minutes for
the first thirty minutes, hourly until a day old and every six hours thereafter. A scheduler
tick just before a deadline can defer the retry until the following tick. An operator can
requeue a corrected version by ID without waiting for dispatch. Claims still enforce leases.

The copier logs `backup_mismatch` and retries a failed integrity check, including a digest
mismatch or a malformed claimed manifest. Other copy errors log `backup_failed` and
retry without an immediate alert.
The dead-letter consumer logs `backup_dead_letter` and acknowledges each exhausted
delivery. It leaves the ledger entry available for investigation and retry.

The copier sends one Discord alert per batch for first-attempt integrity failures
or exhausted deliveries. Queue retries still log mismatches and a fresh dispatch can
alert again. It counts deliveries and samples up to ten distinct version UUIDs
from valid queue messages. Malformed dead letters count without contributing an ID.
An absent or blank webhook disables alerts, including in the local drill. A failed post
is logged and dropped without changing acknowledgements or retries.

Follow the [deployment checks](ci-cd.md#first-file-publication-cutover) for migrations with recording disabled. Before activating recording, run these additional production checks.

- Verify the [generation record](backup-recovery.md#resume-backups-after-a-full-restore)
  pairs the file and archive buckets. Test independent checksum capture and verification.
- Verify the production project, private EU Standard bucket, queues, consumer version and
  credentials. Fail deployment on missing configuration. Keep backup credentials and bindings
  out of the API and shared non-production, except for the API's production send-only binding.
- Require a dedicated, nonblank `DISCORD_BACKUP_WEBHOOK` secret on each of the production copier
  and monitor. Keep subrequest tracing off to protect the URL. Verify both alert types with
  synthetic deliveries before connecting a producer. Check that alerts and logs omit
  paths, credentials and request or response bodies.
- Deploy and test the consumer and dead-letter queue before connecting a producer. Use a
  disposable project with synthetic data to exercise the enabled path. Use separately scoped,
  [expiring tokens](#rotating-the-three-backup-tokens) for the copier, reconciler and monitor.
  None needs the service key. Verify each batch can finish within the five-minute
  lease. Test token rotation and a replacement consumer without
  interrupting recording.
- Bind the queue only in the validated production API bundle. Keep dispatch in the copy Worker.
  Verify bucket protections, an independent restore path and the rollback procedure before
  installing the recording marker. Never give the API access to R2.

After deployment verify ordinary signing on shared non-production with recording disabled.
Hosted backup provisioning, credentials, drills and activation require separate approval.
