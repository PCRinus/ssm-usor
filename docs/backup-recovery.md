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
   first. Match the exact archive and checksum to its [file generation](#resume-backups-after-a-full-restore)
   in the independent recovery record. Stop on a missing or ambiguous match.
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

1. **Fence the old generation.** Pause writes, deletions, producers, consumers, schedules,
   exports and deployments. Drain in-flight transactions and jobs, including prepared
   transactions. Preserve queues, dead letters, pending sources and the monitor record.
   Remove write access to the old buckets. Keep archives, manifests, objects, markers
   and their original retention dates intact under independent read-only access.
   Never repair a conflict by changing a marker or sending old jobs to a new project.
2. **Reconcile before changing the ledger.** On the isolated replacement verify its
   project ID, database, schema release, empty `private.file_backup_deployment` and absence of other
   writers. Preserve an encrypted copy of the unmodified restore and an independent
   inventory of the old ledger, including pending and retired versions. Complete the
   [joint recovery checks](#find-the-latest-provable-recovery-point) through the freeze.
   Apply deletions and restrictions to rows and files together. Keep disputed records
   and later work separately protected and unavailable to readers, writers and scans.
   Resolve missing evidence or stop. Compare the approved live set, required signed
   history, hashes, holds and exclusions against the actual replacement before proceeding.
   Do not assume a manifest alone can recreate a record.
3. **Identify the generation.** Allocate a unique ID and new, empty private EU Standard
   buckets for files and database archives. Keep the existing key layout. Verify the
   account, physical buckets, complete empty listings, locks and permissions.
   Use fresh queues and scoped credentials.
   From first activation onward keep a protected register outside the project linking
   each generation to its predecessor, project, bucket identities, UTC boundaries,
   release and each database archive's exact key and SHA-256. Include the dated key
   fingerprint and reconciliation cutoffs. The archive name alone cannot identify
   its file bucket. Keep earlier data and access separate from the new writers.
4. **Prepare the isolated target only.** Review foreign keys and triggers against that
   release. In one owner transaction with writers excluded, recheck the project, empty
   marker and approved counts. Remove only the previous generation's operational state
   in this order, checking affected IDs and counts. Roll back on any difference.

   - In `private`, clear `file_backup_snapshot_items` before `file_backup_snapshots`
     if present. A capture from the former project cannot verify this one.
   - Clear `file_backup_retirements` and `reconciled_file_objects` before
     `file_backup_versions`. This discards old leases, delivery receipts, verification
     times and Storage pins on the replacement. Verify all five tables are empty.
   - Keep `private.deferred_file_removals` key reservations, including completed ones.
     Reconcile requests with independent removal evidence and any later reservations.
     Clear stale `claim_token` values. Carry forward `removed_at` only from a trusted
     completed removal for the same project, key and object version. If the original
     removal never ran, keep the request open and the key reserved. Resolve it against
     the original source under separate approval before retiring its ledger. If that
     is impossible, stop for a documented incident decision. Never replay the delete
     against replacement Storage or infer completion from an absent key.
     Stop on a live key collision or an unresolved request.
   - Preserve source identities, publication counters, `document_signed_copy_counts`,
     `private.deleted_evacuation_plans`, deletion evidence, audit and signature history.
     Check reserved and retired identities against delayed requests before reopening.
     Never reset the entire private schema or use an unchecked cascade.

5. **Prove the new path before reopening.** Obtain separate activation approval.
   Verify the [deployment boundary](backup-inventory.md#deployment-boundary) for the new
   project, including the copy Worker’s `FILES` binding, the exporter's pinned database host, CA,
   `ARCHIVES` destination, recovery readers and monitor. Reject any old write target.
   Test the consumer and dead-letter path before connecting the producer. With ordinary
   writers still paused, have the deployment owner commit the single `true` marker and perform the
   [drain check](backup-inventory.md#reconciliation-snapshot). Run [full reconciliation](backup-inventory.md#running-reconciliation)
   under a fresh snapshot ID. Register live files and complete sheet chains through
   normal reconciliation. Require fresh version IDs, matching Storage pins where applicable,
   verified copies and zero gaps against the approved inventory. Archive old monitoring
   evidence and establish a separately verified baseline for this generation. Expect the
   [export check](database-backup.md#observing-nightly-exports) to report historical gaps in the daily summary
   until the new bucket covers a week. A missed latest night still raises an alarm. Account for each gap without copying old archives.
   Allow only the [synthetic upload](backup-inventory.md#checking-a-copy-on-a-quiet-day),
   verify its copy, reconcile again and take an encrypted export. Restore it in a second
   isolated target using only the new file bucket. Repeat the access, deletion, hold
   and digest checks, including the new document. Confirm the old inventory is unchanged.
   Require independent monitoring and explicit traffic approval. Leave pruning suspended.

On failure keep traffic and side effects off. Preserve both generations and every
intervening commit. Before activation, discard only the failed isolated working copy
after preserving evidence. After activation keep recording on, pause writers and fix
the new path in place or repeat recovery into another clean generation. Never point a
rewound ledger at a previous bucket. Fail back only after independently proving the
original project current, reconciling all later writes and deletions and obtaining
approval for that switch.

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
  independent key recovery and a successful full isolated exercise. Verify configuration
  before migrations, test the consumer and dead-letter handling, then connect the producer. On failure
  disconnect any new producer, leave recording off and revert only to a release compatible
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
