# Operator recovery

Run a full isolated exercise before opening registration, every six months and after major
changes. [ADR 055](architecture/adr-055-backups-and-recovery.md) assumes one operator with
limited availability. Hosted drills, provisioning, activation and live changes need separate
approval. There is no customer restore action in the admin app.

## Rehearse locally

Use disposable projects, synthetic data and separate credentials. Never restore into shared
non-production or give it backup access. Follow the setup and cleanup in each drill.

- Run the [signed-sheet drill](backup-inventory.md#signed-sheet-drill). Expect recovery after
  interrupted delivery, two valid signatures, an unchanged adjacent file and denial to the
  second organization. Removing the trainer's object must block the newer cutoff even with a
  verified ledger entry. Only the earlier snapshot still passes until the object returns.
- Run the [encrypted export drill](database-backup.md#reproduce-the-drill), including
  `pnpm --filter @ssm-usor/database-backup test:restore`. Check isolated restore after source
  removal, role restrictions, exclusions and rejection of a wrong key and a truncated archive.
  Compare the [timed result](database-backup.md#reading-the-rehearsal-result) with the
  fixture's known point of 2026-12-16 01:12:00.123456 UTC. Verify all four PDFs. Require three
  matches to restored rows, one lost row for the later PDF, the newer change intact and
  the deleted file absent. Every evidence fault must leave the destination unchanged.
  Expect a conflicting retirement retry to fail on a copy of the old inventory.
  Require a second encrypted restore with only the recovered upload and a new PDF,
  fresh version IDs and the original generation unchanged. Record the first restore
  duration separately from response time and resumption.
- Set `drill_root` to the absolute directory containing the disposable project's
  `supabase/` folder. Include this release's `supabase/tests/` and `supabase/migrations/`
  there. Confirm the running project ID and ports belong to this drill and that the
  migrations are applied. Run the full pgTAP suite with
  `pnpm exec supabase test db --workdir "${drill_root:?}"`, including the
  [tenant](../supabase/tests/tenancy_rls.test.sql) and
  [client file](../supabase/tests/client_files.test.sql) policies.

These fixtures do not prove hosted recovery. Before the full isolated exercise, prepare and test the independent read-only inventory reader. Record known commits
on either side of the export. Include a signed sheet and a completed upload, then edit one
record and delete another. Save the expected revisions and hashes independently. Rehearse
loss of the primary project and restore into isolation alongside the newer work.
Include a later signature whose manifest survives without the corresponding row.
Confirm the earlier sheet stays unavailable for signing.

## Find the latest provable recovery point

1. Record the incident time and scope. For a customer request, obtain
   [owner authorization](#recover-one-customers-work) first. Preserve surviving data,
   later writes and independent deletion evidence. Suspend cleanup and pruning. On the isolated,
   encrypted target disable mail, SMS, billing, hooks, scheduled work and backup recording.
2. With independent read-only recovery access, try the newest trusted pre-incident snapshot
   first. Use the archive bucket and date to identify its [file generation](#resume-backups-after-a-full-restore).
   Stop on a missing or ambiguous match.
   Follow [Restore beside the source](database-backup.md#restore-beside-the-source)
   to check provenance and checksum, retrieve the dated age identity outside Cloudflare and
   load the matching roles, schema and data. Check [what survives](database-backup.md#what-survives).
   The offline container alone cannot test Auth or Storage. Rebuild those services and their
   policies separately in isolation. Verify independent access to the
   [signing keys and historical CA certificates](app-deployment.md#rotating-the-signing-keys).
3. Derive required versions from restored committed rows, audit history and signature evidence
   using the [inventory](backup-inventory.md). Exclude ID photos, transient imports, improvement
   copies, deployment templates and uncommitted uploads even if paths survive. Stop on unknown
   buckets or file kinds. Keep recording disabled. The live snapshot RPCs require the
   marker. Instead, use an authorized read-only session on the isolated restore in UTC.
   Match organization, role, source and revision to `private.file_backup_versions`.
   Use `private.file_backup_obligation(v, null) -> 'manifest'` for the matched ledger
   row `v`, preserving the exact UTC spelling and precision of `committedAt`. Compare
   version ID, bucket, path, type, length and SHA-256 with the independent evidence.

   On the isolated operator host, use independent R2 credentials limited to reading
   and listing the backup objects. Verify these permissions before recovery. A Worker
   bucket binding can modify objects even when the adapter exposes only reads.
   For every listing, follow continuations to confirmed completion. Stop on missing,
   repeated or malformed pages. For a full recovery, list every key under `files/`
   recursively. Compare every organization prefix with the restored organizations
   and independent records.
   Investigate tenants created after the export. For a customer request, stay within
   the authorized organization. For each in-scope organization,
   supply [`listFileBackups`](../apps/backup/src/recovery.ts) with a reader that iterates
   every page under its manifest prefix.
   Investigate every unreadable entry or unmatched manifest. A copy made after the
   export cannot supply a missing database row. Count the loss separately and leave
   the file unpublished. Use `recoverFileBackup` to verify each required stream through
   EOF. Stage privately and create a new file only on successful close.

4. Check [retirement markers](backup-inventory.md#retirement-markers-and-recovery) and
   independent deletion and account closure records through the present. Include every
   later generation. Match across generations by organization, role, source and revision,
   checking the owning record and digest. Version UUIDs and the registration time in `committedAt` change. A missing
   marker cannot prove an account or file is live. Check current memberships and
   restrictions before granting access. Block release on conflicting or incomplete
   evidence.

   - For `deleted`, honor the deletion even if it happened after the export. Never
     restore access to a closed account.
   - For `replaced`, preserve the newer work and investigate any subsequent deletion.
     A newer revision or signature also supersedes the older state **without a marker**.
     A replacement marker can lag, and signing keeps earlier PDFs for evidence.
     Check related roles and versions together. For agreements, group both parties by
     organization, client, employee and agreement or renewal, since their signature
     IDs differ. If a surviving manifest cannot be tied to one agreement or renewal,
     withhold all of that employee's agreements until the ambiguity is resolved.
   - If the latest signed PDF survives but its database row does not, report the lost
     row and withhold the entire affected record from use. Keep the older version only
     as evidence of the earlier point. Do not invite another signature, allow further
     edits or promote an old revision until the newer state is reconciled. Apply the
     same hold to any later publication missing from the restored records.

5. For electronic [training sheets, test sheets and ITM reports](backup-inventory.md#resolving-sheet-history),
   verify each adjacent input and output digest against `training_signatures`,
   `test_sheet_signatures` or `itm_report_signatures`. Check agreement PDFs against
   `agreement_signatures` for the correct party and revision. For [accident statements](backup-inventory.md#electronic-statement-signatures),
   check each signed document against `work_accident_statement_signatures`, including
   the separate attested original digest when present. For every electronic signature,
   call [`validate(pdf, trustRootsPem)`](pdf.md#signer) with historical trust roots.
   Check integrity, trust, permitted changes, field, account, name, certificate serial
   and signing time against the evidence. In the [training drill](../apps/backup/scripts/drill.mjs),
   the first signature certifies the document and the last covers the entire file.
   Use the original signed revisions. Paper rows do not establish electronic signatures.
6. Invalidate outstanding Auth flows and require fresh sign-in and MFA where applicable.
   As an authorized member, open the original sheet and download the upload through the app.
   Hash both again. Confirm another organization's member cannot see either record or obtain
   a link. Check owner-only restrictions as a specialist. Test each account independently.

Report the latest point **proved for the entire stated scope** by restored transactions and
matching files. Compare restored rows with independently recorded commits. If these only
bound the snapshot time, report the interval and use its earlier bound for loss estimates.
An export schedule, upload time or file reconciliation cutoff alone proves no joint point.
If a version is missing, record the gap and try an earlier complete snapshot. A thirty-day
export can outlive a retired draft. Report selective recovery separately. If the time cannot
be established, record it as unknown.

## Resume backups after a full restore

A version marked live in a restored ledger can already have an immutable retirement
marker. Repeating the deletion with a new timestamp conflicts with that marker. Even a
verified copy receipt belongs to the old bucket. Start a new generation only for a
replacement project. A selective recovery uses the current project's normal writers.

1. **Freeze the old project.** Pause writers, queues, schedules, exports and deployments.
   Drain in-flight transactions and jobs. Preserve pending sources, queues, dead letters,
   monitor state, the original encrypted archive, roles and schema.
   If the old project is reachable and trusted, identify outstanding removals before
   making its file bucket read-only. With explicit incident approval, run only the
   pending copies and retirement markers needed for those requests. Verify both before
   allowing [guarded primary removal](backup-inventory.md#deferred-primary-removal).
   Save the completion evidence independently and stop those workers. Keep ordinary
   writes and pruning paused. If the drain is unsafe or incomplete, preserve the
   sources and stop. Make both old buckets read-only, retaining their expiry dates.
   Never send old jobs to a new project.
2. **Reconcile the isolated replacement.** Check its project ID and schema release.
   Require no other writers and an empty `private.file_backup_deployment`. Complete
   the [joint recovery checks](#find-the-latest-provable-recovery-point) through the
   freeze. Apply deletions and restrictions to rows and files together. Keep disputed
   records and later work separately protected, outside live access and scans.
   Check the approved live set, signed history, hashes, holds and exclusions.
3. **Pair the new buckets.** Verify new empty private EU Standard buckets for files
   and archives, their locks, fresh queues and scoped credentials. Once per generation,
   record its ID, predecessor, project, bucket pair, UTC window, release and dated key
   fingerprint outside the project. This mapping identifies the file bucket. Keep the
   [independent archive authenticity check](database-backup.md#restore-beside-the-source)
   separate. Test automated capture of trusted checksums before activation.
4. **Settle old removals before clearing the ledger.** Preserve an independent record
   of pending and retired versions. Keep every `private.deferred_file_removals` key
   reservation, including later reservations. Stop on a live reference or key collision.
   Never replay an old delete against replacement Storage.
   - For a proven old removal, clear the stale claim and use the completion time for
     the exact project, key and object version captured during the freeze. Never
     reopen a sealed bucket to finish a removal.
   - If the old project is permanently lost, verify its loss independently. Require
     the original deletion evidence, a complete replacement listing without that key,
     no live references and an approved incident record. On the replacement only,
     record the time the exclusion was verified as `removed_at` and clear `claim_token`.
     Record the original outcome as unknown in the incident log. The replacement's
     timestamp cannot prove an original deletion. Absence alone is
     insufficient. Stop if evidence is missing or any request remains unresolved.
5. **Reset only the replacement's operational state.** In one owner transaction
   exclude writers, recheck the project, empty marker, foreign keys, triggers and
   approved IDs and counts. Roll back on any difference. In `private`, clear
   `file_backup_snapshot_items` before `file_backup_snapshots`, then
   `file_backup_retirements` and `reconciled_file_objects` before `file_backup_versions`.
   Confirm all five tables are empty. Preserve audit and signature history, reservations,
   `public.document_signed_copy_counts`, `private.deleted_evacuation_plans` and other
   publication counters. Never reset the entire schema or use an unchecked cascade.
6. **Prove resumption.** Verify the [deployment boundary](backup-inventory.md#deployment-boundary),
   including the new `FILES` and `ARCHIVES` buckets, database host, CA and readers.
   Reject any old write target. Test the consumer and dead-letter path before
   connecting the producer.
   - With activation approved and normal writes paused, install the recording marker,
     [drain writers](backup-inventory.md#reconciliation-snapshot) and allow only the
     [synthetic upload](backup-inventory.md#checking-a-copy-on-a-quiet-day).
   - Verify the upload and run [full reconciliation](backup-inventory.md#running-reconciliation)
     with a new snapshot ID. Require fresh version IDs, correct Storage pins, complete
     signature chains and zero gaps. Establish a fresh verified monitoring baseline.
   - Export and restore again in isolation using only the new generation. Repeat access,
     deletion, hold and digest checks, including the new document. Verify the old
     inventory is unchanged. Check independent monitoring and obtain traffic approval.

On failure keep traffic, side effects and pruning off. Preserve both generations.
After activation keep recording on and fix forward. Never point a rewound ledger
at an old bucket. Switch back only after proving the old project current, reconciling
later writes and deletions and approving the switch.

## Recover one customer's work

The tool to preview and apply a customer restore is still pending. Before allowing
customer restores, rehearse a concurrent edit on synthetic data. Approve a preview,
change the target record and confirm the tool refuses the stale preview without
writing. This test applies only to customer restores. Initial backup activation
requires the full isolated exercise above.

1. Verify the current organization owner's authorization. Record the reason, organization,
   affected records, versions and requested point privately. Never rewind the shared project.
2. Preview only that scope against current state. Show proposed additions, conflicts,
   exclusions, deletions to honor and newer work to preserve. Obtain owner confirmation
   of that exact preview.
3. Immediately before applying the approved preview, require the administrator to
   complete a new challenge with their enrolled authenticator. The existing
   [admin session checks](admin.md#the-three-locks) alone cannot prove freshness.
   Require trusted verification of the new challenge for the applying administrator.
   Record the administrator ID, verification time, result and exact preview ID in the
   independent audit. Never store a code or token. Stop if that proof is unavailable.
   The recovery write must recheck authority, revisions, destinations and deletions
   atomically. Reject stale previews without writing and repeat the preview and approvals.
   Do not proceed without tooling that enforces these checks.
4. Recover alongside current work. Compare newer rows and file hashes before and after.
   Confirm the deleted record stays absent and repeat the access checks.
   On failure, withhold access and isolate only the additions after checking for intervening
   writes. Add the operator, reason, owner approval, scope, changes and outcome to the
   independent audit, including refusals. Keep it outside the database being recovered.

## Decide whether to proceed

- **Before first activation** require the [deployment checks](backup-inventory.md#deployment-boundary),
  independent key recovery and a successful full isolated exercise. Record the first
  [generation and bucket pair](#resume-backups-after-a-full-restore) outside the project.
  Test that the independent checksum record authenticates a trial archive before
  decryption. Verify production configuration, test the consumer and dead-letter
  handling, then connect the producer. On failure disconnect any new producer,
  leave recording off and revert only to a release compatible
  with the applied schema. Verify shared non-production still signs without backup work.
- **At activation** follow the [writer pause and drain](backup-inventory.md#reconciliation-snapshot)
  to install the recording marker and capture the first snapshot.
  Require [full reconciliation](backup-inventory.md#running-reconciliation) with `verified`,
  a cutoff, counts and zero gaps before declaring protection. A partial pass, missing version
  or unexplained loss blocks rollout and pruning even with an empty queue. Keep recording
  enabled while resolving gaps. Disabling it can lose retirement and deletion evidence.
- **If an enabled environment loses its consumer**, halt rollout, pause affected writes and
  deletions, suspend cleanup and pruning, and keep the marker in place. Preserve queued work,
  the ledger and pending sources.
  Restore the last tested consumer compatible with the schema and recording state. If none
  qualifies, keep writes paused until a corrected consumer passes. Permit only the
  [synthetic tenant's upload](backup-inventory.md#checking-a-copy-on-a-quiet-day)
  through the normal API for the probe. If that exception cannot be isolated, stop.
  Verify the copy, let the dispatcher retry due work, investigate dead letters and
  check retirement delivery. Require fresh complete reconciliation and [independent checks](backup-inventory.md#independent-backup-reports)
  before resuming. Never roll back to writers that bypass recording.
- **Before reopening service** require the approved scope, verified joint point, accepted loss,
  deletion checks, tenant tests and preserved newer work. Keep the original intact until
  verification. If any check fails, keep the target isolated and resolve the gap before retrying.
  Restoring data grants no authority to switch traffic or replay side effects.

## Private drill record

Keep the record outside the checkout and recovery target. Use UTC, opaque IDs and counts.
Exclude secrets, personal data, raw diagnostics, paths and signed links.

- Record scope, release, operator, approvals, archive and snapshot IDs, evidence for the joint
  point, version counts, gaps, test results, decision and follow-up.
- Record incident, notice, work start and verified service restoration separately. Report
  notice delay, wait from notice to start, time from start to restore and total outage.
  Label simulated service checks. Leave untested stages unmeasured.
- Report the loss window from the proved joint point to the incident and count missing
  commits and files separately from preserved changes. Use measured outage and loss to set
  RTO and RPO before paid launch. Review PITR before real signatures.
- Remove disposable resources, volumes and working copies. Record cleanup and unresolved risks.
