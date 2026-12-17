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
  fixture's known point of 2026-12-16 01:12 UTC. Require three verified PDFs, the newer
  change intact and the deleted file absent. All five fault cases must leave the
  destination unchanged. Record the measured duration separately from response time.
- On a disposable local Supabase with migrations applied, run `pnpm supabase:test` for the
  [tenant](../supabase/tests/tenancy_rls.test.sql) and
  [client file](../supabase/tests/client_files.test.sql) policies.

These fixtures do not prove hosted recovery. For the full exercise, record known commits
on either side of the export. Include a signed sheet and a completed upload, then edit one
record and delete another. Save the expected revisions and hashes independently. Rehearse
both loss of the primary project and a selective restore beside the newer work.

## Find the latest provable recovery point

1. Record the incident time and scope. For a customer request, obtain
   [owner authorization](#recover-one-customers-work) first. Preserve surviving data,
   later writes and independent deletion evidence. Suspend cleanup and pruning. On the isolated,
   encrypted target disable mail, SMS, billing, hooks, scheduled work and backup recording.
2. With independent read-only recovery access, try the newest trusted pre-incident snapshot
   first. Follow [Restore beside the source](database-backup.md#restore-beside-the-source)
   to check provenance and checksum, retrieve the dated age identity outside Cloudflare and
   load the matching roles, schema and data. Check [what survives](database-backup.md#what-survives).
   The offline container alone cannot test Auth or Storage. Rebuild those services and their
   policies separately in isolation. Verify independent access to the
   [signing keys and historical CA certificates](app-deployment.md#rotating-the-signing-keys).
3. Derive required versions from restored committed rows, audit history and signature evidence
   using the [inventory](backup-inventory.md). Exclude ID photos, transient imports, improvement
   copies, deployment templates and uncommitted uploads even if paths survive. Stop on unknown
   buckets or file kinds. Match organization, role, source, revision and version ID to each
   manifest. Check bucket, path, type, length and SHA-256 against the available evidence.
   Use [`recoverFileBackup`](../apps/backup/src/recovery.ts) to verify the entire stream.
   Stage privately and create a new file only on successful close.
4. Check [retirement markers](backup-inventory.md#retirement-markers-and-recovery) and
   independent deletion and account closure records through the present. Apply later deletions
   and keep superseded versions out of live use. A missing marker cannot prove an account or
   file is live. Check current memberships and restrictions before granting access. Block
   release on conflicting or incomplete evidence.
5. For each [training sheet signature](backup-inventory.md#resolving-sheet-history), hash the
   original input and output PDFs and compare with `training_signatures.digest_before` and
   `digest_after`. Use the [signer](pdf.md#signer) with the historical trust roots. Check
   integrity, trust, permitted changes, field, account, name, certificate serial and signing
   time as in the [drill](../apps/backup/scripts/drill.mjs). Never use a merged reading copy.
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

## Recover one customer's work

1. Verify the current organization owner's authorization. Record the reason, organization,
   affected records, versions and requested point privately. Never rewind the shared project.
2. Preview only that scope against current state. Show proposed additions, conflicts,
   exclusions, deletions to honor and newer work to preserve. Obtain owner confirmation
   of that exact preview.
3. Require a fresh [administrator MFA check](admin.md#the-three-locks) immediately before
   applying it. A session at `aal2` alone does not establish a fresh challenge.
   Recheck authority, revisions, destinations and deletions at write time. Reject stale
   previews without writing and repeat the preview and approvals. Test this with a concurrent
   edit. Stop if the write cannot enforce these conditions.
4. Recover alongside current work. Compare newer rows and file hashes before and after.
   Confirm the deleted record stays absent and repeat the access checks.
   On failure, withhold access and isolate only the additions after checking for intervening
   writes. Audit the operator, reason, owner approval, MFA time, scope, changes and outcome,
   including refusals. Keep the audit outside the database being recovered.

## Decide whether to proceed

- **Before first activation** require the [deployment checks](backup-inventory.md#deployment-boundary),
  independent key recovery and a successful full rehearsal. Verify configuration before
  migrations, test the consumer and dead-letter handling, then connect the producer. On failure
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
  qualifies, keep writes paused until a corrected consumer passes. Verify a
  [synthetic copy](backup-inventory.md#checking-a-copy-on-a-quiet-day), let the dispatcher
  retry due work, investigate dead letters and check retirement delivery. Require fresh
  complete reconciliation and [independent checks](backup-inventory.md#independent-backup-reports)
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
