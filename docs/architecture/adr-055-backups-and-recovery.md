# ADR 055: Backups and recovery

- Status: accepted
- Date: 2026-12-16
- Amends [ADR 025](adr-025-non-production-environment.md) for production-only backups.
- Tracks [#726](https://github.com/PCRinus/ssm-usor/issues/726). Database point-in-time recovery is a separate decision in [#1520](https://github.com/PCRinus/ssm-usor/issues/1520).

## Why

Restoring PostgreSQL restores the references to Storage objects. A signed sheet also needs the exact bytes that its signature evidence names. [ADR 005](adr-005-document-generation.md) and [ADR 013](adr-013-client-files.md) require a separate copy before a pilot. A nightly copy alone could miss every signature made during a working day.

## Decision

Keep Supabase as the primary store. Use Cloudflare Queues to tell a dedicated Worker which committed file versions to copy to a private R2 Standard bucket restricted to the EU. Keep the existing Cloudflare account and restrict backup resources and credentials to production. This keeps the file backup independent of the primary storage provider. A compromise of the Cloudflare account or the deployment token shared by both environments could still affect the application and its backups together. A token that can replace the backup Worker can use its bindings. Keep the file inventories (manifests) portable so the backup destination can move to a separate account later.

The first milestone is a signed training sheet recovered in an isolated project, with the original PDF digest, the signature evidence and the correct access permissions. This decision covers recovery from failure. The separate question of electronic archiving remains in [#487](https://github.com/PCRinus/ssm-usor/issues/487).

## Operating with one administrator

Use one scheduled monitor and an independent heartbeat check. Send one daily summary, prompt incident alerts and a recovery notice. Group repeated failures and keep unresolved loss visible until an operator clears it. Automate the quiet-day copy and weekly restore checks before activation. Keep automatic pruning off until the separate retention and account closure safeguards are in place.

Keep detailed reconciliation snapshots for seven days. Protect a scan in progress and exclude these temporary rows from exports. A later scan observes a different point in time. Keep the last verified cutoff and compact run results independently. The seven-day window does not shorten retention of files, signatures, retirement markers or encrypted exports.

After a full restore, preserve the old backup generation for read-only recovery. Reconcile later changes and deletions before restarting recording in a fresh generation. Prove that a new publication can be backed up and recovered again before returning to service.

Plan the release of incompatible database and API changes together. Pause affected writes and drain prior workers before removing an interface in use. A failed cutover must keep incompatible writers stopped until a compatible release is ready.

## Production only

This is an exception to the environment parity in [ADR 025](adr-025-non-production-environment.md). The shared non-production environment uses disposable test data. Recreate it from migrations and synthetic fixtures if needed. It has no recovery target. Never restore production records into it.

Apply the same schema migrations in both environments. Recording starts disabled in both. Until activation, ordinary releases can ship the schema and API without backup configuration. Releasing this code does not provision resources or start recording.

A non-production save or signature must succeed without backup configuration and leave no pending work or staged backup files. Skip backup queues, Workers, R2 buckets, export containers, scheduled checks, alerts, retention jobs and recovery access in non-production. Give it no production backup bindings or secrets. Only production can activate recording, with separate approval in step 10. From activation onward, fail deployments before applying migrations if required backup configuration is missing. Check that rollback targets support the deployed schema and recording state before rolling back.

Keep PITR off in non-production. [Supabase Pro includes automatic daily database backups](https://supabase.com/docs/guides/platform/backups) independently of this design. Leave those provider-managed backups alone.

Exercise the enabled path in automated tests and on demand in a disposable, isolated environment with synthetic data and separate credentials. Tear down the drill resources afterwards. Test the disabled path on the shared non-production deployment.

## Which files to protect

| Supabase bucket            | Include on commit                                                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `documents`                | Each signed sheet version, test sheet, agreement and ITM report, issued Word and PDF files, signed attachments, accident documents, saved evacuation plans and saved drafts |
| `client-files`             | Completed uploads, files copied by a confirmed import and work accident evidence                                                                                            |
| `billing-invoices`         | The stored invoice PDF                                                                                                                                                      |
| `work-accident-statements` | Signed statements, attested originals, typed copies and paper originals                                                                                                     |

Exclude the dedicated ID photo in [ADR 050](adr-050-work-accidents.md), transient imports, the improvement copies governed by [ADR 037](adr-037-import-quality-and-alerts.md) and templates registered at deployment. Instruction bodies live in PostgreSQL. Reconciliation must flag an unclassified bucket or file kind for review. It must never start copying a whole new bucket automatically.

## From a committed version to a verified copy

Give each committed version a UUID. The same transaction that publishes the version records the obligation to back it up. For signatures, start with the transaction introduced in [#1529](https://github.com/PCRinus/ssm-usor/pull/1529). A rejected candidate creates no work. Replaying a successful commit creates no duplicate. Preserve every version in the signature chain, including earlier versions no longer named by the current sheet.

Enqueue only the version ID after commit. One copy Worker handles queue delivery, dispatch and retirement markers with one scoped credential. The API owns primary removal. Keep the copier, verifier and monitor on separate scoped credentials. Rotate the set during recovery exercises and warn thirty days before the first expiry. Every five minutes the copy Worker dispatches due versions, including commits whose queue publication failed. Back off dispatch for overdue versions, first to hourly and after a day to every six hours. Keep manual retry by ID available. The Worker claims work with an expiring lease. It resolves the source from trusted records, checks the organization, reads the exact bytes and verifies the digest. Give the API no direct access to backups. Isolate the credentials for copying, restoration and pruning.

Store the object and its manifest under separate keys derived from the organization and version IDs. Each manifest records the organization and version IDs, original bucket and path, byte count, content type, SHA-256 and commit time. Keep enough history outside the primary database to find the required version even if the primary database is lost. Verify both writes before marking a version protected. Duplicate delivery can acknowledge an existing verified copy. A mismatch stops the attempt. Alert immediately on first-attempt mismatches and on exhausted deliveries. Log intermediate failures for investigation. Delivery order never determines which version is current.

Draft saves, regenerated files and replacement attachments can overwrite a path. A plan save can remove the previous PDF immediately. Keep the exact committed source available until verification, using a distinct immutable object per write or an immutable staging copy. Trigger on successful generation or save. Opening or closing an unchanged draft creates no work. A test must save A and B before the consumer runs, then deliver B first and prove that both versions can be recovered. An object listing alone cannot distinguish a committed file from a failed upload.

## Proving coverage at rollout and every night

Enable transactional recording on every protected write path first. Check the full inventory at rollout and every night. Take a consistent snapshot of the committed records in the inventory above and record its cutoff. Writes that commit after the snapshot enter the ledger through their own transactions.

Build the expected set independently of the ledger. Follow committed database references and the digests in signature evidence, including earlier signed versions. Where only a digest survives, look for a match within that document’s own storage folder. A bucket listing alone never authorizes a copy. An unreferenced upload, a rejected signature candidate or an excluded file stays out.

For each missing ledger entry, secure an immutable source and register the version through the normal backup path. Use the same unique key as the writer, scoped to the organization, source record, file role and committed revision. Concurrent registration and repeat scans must reuse the same version ID. Recheck mutable sources before registration. If the bytes changed or disappeared, report a gap and leave it unresolved until the exact version is accounted for.

At rollout, after a restore and every 30 days, stream and hash all required backup objects. During nightly checks, allow a metadata check only for an unchanged version already verified through a previous cutoff. Match the independent evidence, the full manifest, the byte length and the provider's SHA-256. A missing checksum requires a full read. A contradictory checksum blocks verification. Never substitute an ETag or an uploader-supplied label for a provider checksum. The weekly sample always reads complete files through the recovery path.

Declare production protected only after a complete pass verifies the object and manifest for every required version through the cutoff. An empty queue is insufficient. Report the last verified cutoff, counts and unresolved gaps. A partial scan or failed verification blocks rollout and suspends pruning.

## Detecting failures

Aim to verify 99% of signed and issued files within five minutes of commit and 99% of other protected files within fifteen minutes. Alert when a pending copy reaches thirty minutes. Measure these initial targets in isolated drills and verify them in production. A delay alarm measures the age of outstanding work. It cannot guarantee a recovery point.

Alert on a coverage gap, overdue copy, digest mismatch, exhausted retries, missing run or unexpected mass deletion. Send counts and opaque IDs to Discord. An independent monitor must detect a missing heartbeat even during a quiet day. Prove recent delivery with a verified publication from the last hour. Without one, or after a copier deployment, send a synthetic upload through the ordinary publication and delivery path. Send exhausted jobs to a dead-letter queue and keep their ledger entries available for investigation and retry. A daily summary should report the oldest pending copy and the last successful export. Verify a sample of restored files every week.

## Retention and deletion

Use the API's hourly production job to retry removal of released primary files. Persist the request in the same transaction that releases a protected path. Recheck the exact object and the status of every version at deletion. Keep a shared file while any reference still needs it. Require verified copies and retirement markers before deferred removal. Record completion with the Storage deletion. Investigate unexplained absence as a gap. Primary cleanup has no access to the backup bucket.

Keep live records and their required signature history. Keep superseded drafts for seven days and other retired versions for thirty days after replacement or deletion. Never expire a live file because it was uploaded thirty days ago. Track retirement separately from immutable manifests. Use separate cleanup authority, suspend pruning on incomplete inventories or abnormal losses, and test the policy against bucket locks. Align account closure in [#638](https://github.com/PCRinus/ssm-usor/issues/638), database dumps, privacy notice and processing agreement before enabling pruning.

The thirty-day read-only period after full access ends comes first. For a closed account, the backup deletion window starts when the source is actually deleted. Record deletions outside the database being restored so an older export cannot silently resurrect a closed account.

## Database recovery

Run a nightly encrypted PostgreSQL export in a scheduled EU Cloudflare Container and store it in R2. Keep each export for thirty days. A database export older than the available file history may support selective recovery only. Give the export job only the public encryption key. Keep the decryption key outside Cloudflare and follow the [signing key recovery instructions](../app-deployment.md#rotating-the-signing-keys). Document the recoverable schemas, roles, authentication, settings and exclusions. Measure the latest point recoverable with **both** matching database records and files. A nightly export can lose a day of records even if every PDF was copied immediately. Review [#1520](https://github.com/PCRinus/ssm-usor/issues/1520) before real signatures. Point-in-time recovery covers PostgreSQL. Independent exports also protect against losing access to the primary project.

## Safe restoration

Restore to an isolated project first with notifications, billing and scheduled work disabled. Verify the signed PDF against the evidence, tenant isolation, and access to a representative upload. Preserve deletions that must still apply. For a customer request, require owner authorization, a scoped preview and a fresh administrator MFA check, record the reason, reject stale previews and recover alongside current work. A single customer's incident must never roll back the shared project.

Run a full recovery exercise before opening registration, every six months and after major changes. Record the latest consistent recovery point, time to notice, time to start work and time to restore service separately. The first release assumes a single operator with limited availability and makes no round-the-clock response guarantee.

## Implementation and review order

Each row is a separately testable pull request. Items with the same prerequisites can proceed in parallel. Serialize migrations and shared deployment edits. In step 10, verify the production configuration, deploy and test the consumer, connect the producer, then enable recording. Reconcile and verify coverage before declaring production protected. Use the measured recovery time and data loss to set recovery time and recovery point objectives before paid launch.

| PR                                             | Depends on   | What the reviewer should reproduce or decide                                                                                                                                        |
| ---------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. This ADR                                    | #1529 merged | Record the approved inventory, retention windows, recovery authority and first milestone.                                                                                           |
| 2. Internal contracts                          | 1            | Reject a queue message containing a path, a foreign organization prefix, a temporary ID photo or a malformed digest.                                                                |
| 3. Database ledger and signing transactions    | 2            | Roll back rejected signatures, record a committed version once, reclaim an expired claim and preserve work across a failed enqueue.                                                 |
| 4. File copier and recovery reader             | 2            | Using test adapters, deliver versions out of order, interrupt a write, detect corruption and recover the exact PDF independently of the primary database.                           |
| 5. Encrypted database export and restore       | 2            | Restore a synthetic export to an empty isolated project and verify which data and roles survive.                                                                                    |
| 6. Queue, dispatcher and environment isolation | 3, 4         | Prove non-prod signing creates no backup work. In an isolated drill, interrupt delivery, verify catch-up and recover a signed sheet with its matching digest.                       |
| 7. Other permanent files                       | 6            | Verify confirmed imports, uploads, invoices, issued records and accident files. Confirm the ID photo stays out.                                                                     |
| 8. Replacement and deletion races              | 6            | Exercise rapid draft saves, replaced attachments, evacuation plans and deletion before delivery.                                                                                    |
| 9. Reconciliation, monitoring and retention    | 5, 7, 8      | Start with committed files and an empty ledger. Interrupt and repeat the scan during a live save. Verify one entry per version, no orphan copies and preserved retirement evidence. |
| 10. Recovery drill and production rollout      | 9            | Prove a missing version blocks rollout. Verify complete coverage, independent key access and a timed restore that preserves newer work.                                             |

Add the read-only admin view and customer recovery requests separately. The first release needs a tested operator recovery procedure. No restore button should have permission to replace production wholesale.
