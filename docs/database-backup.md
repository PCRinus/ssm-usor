# Nightly database recovery

[ADR 055](architecture/adr-055-backups-and-recovery.md) sets the recovery and retention rules.
This local drill joins an encrypted database restore to file recovery. Nothing in the deployment workflows starts it.
Do not provision or connect a live source as part of this test.

## Reproduce the drill

Use a local Docker engine, Bash, age, age-keygen, Node 24 and pnpm with the workspace
dependencies installed. From the repository root run

```sh
pnpm --filter @ssm-usor/database-backup typecheck
pnpm --filter @ssm-usor/database-backup test
pnpm --filter @ssm-usor/database-backup test:restore
```

The drill builds the contracts and export image and starts synthetic PostgreSQL 17 on
an internal Docker network. It uses a fresh TLS certificate and age identity. Only the
public recipient reaches the exporter. The drill removes the source before restoring
into a second PostgreSQL container with no network. It checks rejection of a wrong
identity and a truncated archive, row access for two organizations, constraints, sequence
state, Auth records and exclusions. It removes the containers, anonymous database
volumes, network and temporary files on exit.

### Reading the rehearsal result

The fixture publishes three synthetic PDFs for one organization, takes the database
export, then publishes a fourth at 01:13 UTC. It saves all four manifests and files
outside PostgreSQL. The other organization sees none of the uploads. The test uses
the backup workspace's `tsx` dependency to run the real recovery library.

Expect a consistent point of **2026-12-16 01:12:00.123456 UTC**, the last publication included in
this fixed export. Before writing to an in-memory destination, the drill reads every
manifest and verifies all four PDFs through EOF. It restores one lost upload, keeps
newer work at the second path and honors the 01:30 UTC deletion marker for the third.
The fourth PDF survives in the independent listing, but its database row is missing. Count one lost
record and leave that file unpublished. A missing, unreadable or conflicting manifest,
missing object, same-size substitution, missing expected deletion marker or marker
for a different version must prevent all writes. An unexpected retirement also blocks
recovery. Retrying the deletion at 01:40 against a disposable copy of the old inventory
must fail because the first marker is immutable.

The [resumption exercise](backup-recovery.md#resume-backups-after-a-full-restore)
withholds the disputed upload and removes the deleted row from the isolated target.
Only the recovered PDF enters the fresh ledger before a new upload at 01:41 UTC.
The real copier verifies both PDFs under new IDs in a separate file inventory.
The target stays offline. A restricted exporter runs the same SQL over a local socket
and pipes the dump into age. The drill removes that database, restores the second
archive and requires exactly two matching rows, two ledger entries, recording disabled
and both PDFs recoverable from the new generation alone. The drill compares the original
inventory fixture with its sealed copy. This does not test hosted write protections.

The fixture models the [ledger lookup](backup-recovery.md#find-the-latest-provable-recovery-point)
for one file role. The operator joins ready uploads to private versions by tenant,
role, source and revision and checks paths, sizes and digests. The version ID and
exact UTC commit time come from the ledger. Commit time differs from upload readiness
by 123,456 microseconds in this fixture. The authenticated role sees only its own
uploads and has no read grant on the ledger. The in-memory collision tests create-only
recovery. Real client upload paths are immutable. Check later deletions and current
work before releasing any data.

One shell timer measures the successful isolated restore, access checks and file
verification, including process startup. It excludes the separate fault cases, resumption
and teardown. Detection and operator delay are unmeasured. Record them separately in a
staffed exercise. The fixture uses local files for buckets, simulated claims and
a minimal ledger. It assumes complete knowledge of the uploads and later deletion. A maximum row
timestamp cannot establish a live snapshot cutoff. This run measures neither hosted
service recovery nor operational key custody. It uses no hosted Auth, R2 or full app
schema. Run the separate [signed-sheet drill](backup-inventory.md#signed-sheet-drill)
for real PDF signatures, their evidence and member access. Use the
[operator recovery procedure](backup-recovery.md) to record a full exercise and
decide whether the restored data can be used.

## What survives

A repeatable-read transaction exports one [snapshot](https://www.postgresql.org/docs/17/app-pgdump.html#APP-PGDUMP-OPTIONS).
`pg_dump` uses that snapshot for the application data. The same transaction reads three Auth
views with [COPY](https://www.postgresql.org/docs/17/sql-copy.html). The encrypted payload
is a plain SQL data script. The COPY headers name the source columns so reordered columns
and new nullable fields in the target cannot shift values. PostgreSQL regenerates computed
columns during restore.

| Source                                              | Recovery                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public`, `audit`, `private`                        | Tables and sequences, including signature evidence, encrypted signing identities, instructions, audit events and application settings. The export requires `public.signed_sheets` and `audit.events`. Review new schemas and tables before rollout.              |
| `auth.users`, `auth.identities`, `auth.mfa_factors` | All stored columns, including account IDs, password hashes, metadata, possible pending verification fields and MFA secrets. Treat the archive as highly sensitive.                                                                                               |
| `supabase_migrations.schema_migrations`             | Migration history for comparison with the trusted schema. Do not execute SQL from restored rows.                                                                                                                                                                 |
| Other Auth tables                                   | Excluded, including sessions, refresh tokens, challenges and one-time tokens. Invalidate outstanding verification and recovery flows before reconnecting Auth. Require fresh sign-in and verify MFA or arrange secure re-enrolment.                              |
| Other schemas, large objects and Storage            | Excluded. No file bytes, bucket registrations, Storage object rows, Vault data or scheduler jobs. App rows can still contain import content, personal details and ID photo paths. Recover permitted files separately using the [inventory](backup-inventory.md). |
| DDL, roles and external settings                    | Supplied independently. No role credentials, memberships, grants, policies, triggers, extensions, database configuration, JWT keys, OAuth settings, hooks or provider secrets are recreated from the data dump.                                                  |

The export excludes `private.file_backup_deployment`. Keep that table empty in the trusted
restore schema and deny the export login access to it. Restoring a production snapshot must
leave backup recording disabled, even when the file ledger contains pending versions.
The restore fails and removes its target if the marker has any rows.

The export also omits the rows of `private.file_backup_snapshots` and
`private.file_backup_snapshot_items`. A restored project keeps the file ledger, retirement
records and audit evidence. Start a [fresh reconciliation](backup-inventory.md#reconciliation-snapshot)
after reactivation. Saved scan positions belong to the source project.

## Production configuration for a later rollout

Only the named production environment has a cron (01:17 UTC), Container, required secrets and
R2 binding. There is no HTTP entrypoint. Both the Container's [placement constraint](https://developers.cloudflare.com/containers/concepts/placement/)
and the Durable Object namespace specify the EU. The private R2 Standard bucket has EU jurisdiction.
Wrangler warns that the default scheduling policy is deprecated. Check support before provisioning.
Switching to Durable Object scheduling requires a different image and startup configuration. Give the API and shared non-prod no bindings.
Check the deployed resource identities, bucket access and locks before activation. A bucket binding
can modify objects. Use independent read-only recovery credentials and separate pruning authority.

- Use the production project's [direct PostgreSQL endpoint](https://supabase.com/docs/guides/database/connecting-to-postgres)
  from `supabase/config.toml`, port 5432, database `postgres`. Verify network reachability
  (including IPv6), PostgreSQL major version 17 and the project CA before activation.
  Supply the PEM certificate as `EXPORT_ROOT_CA` and the dedicated login's password as
  `EXPORT_PASSWORD`. The client verifies both the issuer and hostname.
- Create a dedicated `database_export` login with CONNECT and BYPASSRLS. As the project
  owner (`postgres`), apply [export-access.sql](../apps/database-backup/export-access.sql)
  once to the production source. [Hosted Supabase restricts grants on auth](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7).
  The owner creates three read-only projections in a separate schema outside the Data API.
  Keep `export_auth` unexposed. Grant no role memberships, write privileges or blanket reads
  such as `pg_read_all_data`. Review inherited PUBLIC grants and executable functions.
- Before enabling the schedule, test as the exporter. It must read the three views and must
  lack access to Auth sessions, refresh tokens, Storage objects, Vault secrets and the recording
  switch. Run the exporter against an isolated source with matching grants. For each new table
  or sequence in scope, include a reviewed SELECT grant in production deployment and verify a
  dump. An inaccessible table fails the export. If Auth columns change, review them and
  recreate the projections before resuming exports.
- The views can prevent the provider from changing or dropping Auth columns. Before an
  affected provider migration, suspend exports and check for dependencies. Remove only
  `export_auth.users`, `export_auth.identities` and `export_auth.mfa_factors`, then the empty
  `export_auth` schema. Stop if anything else depends on them. After the migration, review
  the new columns, reapply the access script and verify a fresh export and isolated restore.
- Update the exporter image digest and the age, PostgreSQL client and Python package pins
  together when Debian publishes fixes. Keep the PostgreSQL 17 image digest in
  `restore.sh` and `test/drill.sh` in sync when applying PostgreSQL updates. Before
  deployment, repeat the drill and restore an archive produced with the prior toolchain.
- Generate an age X25519 identity offline. With a version that defaults to hybrid keys use
  `age-keygen -pq=false -o identity.txt`. Give the Worker only the single `age1…` public
  recipient from `age-keygen -y identity.txt` as `AGE_RECIPIENT`. Verify its fingerprint
  independently and test recovery after rotation. Keep dated private identities outside
  Cloudflare until all corresponding archives expire. Follow the [signing key procedure](app-deployment.md#rotating-the-signing-keys)
  separately for `SIGNING_KEY_ENCRYPTION_KEY`, `SIGNING_CA_KEY`, `SIGNING_CA_CERT` and past certificates.

The native tools pipe plaintext directly into age. Only ciphertext is spooled in the exporter.
All pipeline stages must finish successfully before upload. R2 checks the ciphertext SHA-256 on a
create-only write to `database/v1/<scheduled UTC time>-<UUID>.dump.age`. The scheduled time
identifies a run. Determine the actual recovery cutoff from the restored records. Measure disk use, the ten-minute dump timeout,
the scheduled invocation budget and the single-PUT size limit with representative data.
An aborted run must count as missing. Keep each export for thirty days.
Never prune on a failed inventory or an unexplained loss.

For a failed export, first check TLS and login with `psql -X -c 'select 1'` using the exporter's
connection settings. Then run `psql -XqAt -v ON_ERROR_STOP=1 -f /export.sql >/dev/null` in a
restricted diagnostic session with the same environment. Inspect errors locally. Never send
query output or raw database diagnostics to logs or Discord.

## Observing nightly exports

Call `readExportHealth(bucket, asOf)` in `apps/backup/src/export-health.ts` with independently
scoped read-only R2 access and the monitor's current UTC ISO timestamp. A run becomes due at
01:47 UTC, allowing 30 minutes from 01:17 for startup, the ten-minute dump and upload.
`missingRuns` counts gaps in the last seven due nights, including nights before first rollout.
Count starts in the 01:17 UTC minute. A manual export outside that minute can be
the latest upload but cannot fill a missed night. The latest due night determines
`healthy` or `missing`. Alert on `missing` or `unavailable` and report older gaps in
the daily summary. Send the result to the [monitor](backup-inventory.md#independent-backup-reports)
after 01:47 UTC and after repairs. It rejects checks from before the latest deadline.
An archive lost after a successful check may go undetected until the next check.

`latestScheduledAt` names the newest observed schedule, even during grace. `latestUploadedAt`
is the latest upload for that schedule. Retries count once. Both times are null for an empty
listing. An incomplete list, inconsistent metadata or read error gives `unavailable` with
null counts and upload times. Preserve `checkedAt` even on failure so a delayed
failure cannot replace a newer check. An invalid clock leaves `checkedAt` null.
The reader lists the full `database/v1/` prefix and rejects more than
1,000 objects and empty archives. An upload up to five seconds ahead of the monitor
clock waits for the next check. Larger discrepancies invalidate the observation.
The reader checks the newest attempt for each due night and the latest run against HEAD,
at most eight reads. It requires a 32-byte R2 SHA-256 and matches it against the
listing when present.

This trusts the writer, clock and R2 metadata. It cannot detect silent omissions outside the
seven nights, prove encryption or establish a recovery cutoff. It reads no archive bytes
and schedules or sends nothing. Verify restorability separately.

## Restore beside the source

1. Use an isolated, encrypted recovery host with a local Docker engine. Keep outbound mail,
   SMS, billing, hooks and scheduled work off. Never use a shared project. Verify the object's
   origin and checksum against an independent trusted record before decrypting. Anyone with
   the public key can encrypt a replacement. Treat an untrusted dump as executable input.
2. Prepare a reviewed, password-free `roles.sql` for the expected owners and grantees, using
   NOLOGIN for the drill. Build a matching empty schema from the release's migrations and
   compatible Auth and Storage definitions in isolation. Keep these inputs independently of
   the primary project. For the stock PostgreSQL 17 drill target use this schema export from
   the empty local Supabase project.

   ```sh
   pg_dump -Fc --schema-only --exclude-extension=supabase_vault \
     -N vault -N 'graphql*' -N pgbouncer -N realtime -N export_auth > "$schema"
   ```

   Include every referenced owner and grantee. The isolated local rehearsal used a
   `NOLOGIN SUPERUSER` role for `supabase_admin` solely in the disposable target.
   Verify extensions, grants, RLS and ownership. Rebuild provider services separately.
   Do not grant the hosted roles additional privileges.

3. From the repository root, with the inputs outside the checkout, run

   ```sh
   target=$(bash apps/database-backup/restore.sh "$archive" "$identity" "$roles" "$schema")
   docker exec -it "$target" psql -X -U postgres
   ```

   The script creates a fresh network-disabled container. It finishes decryption before
   applying the trusted schema, data and post-data constraints. Failures report the stage and remove the target and volume.
   Diagnostics from trusted schema and role inputs stay on the operator's terminal.
   If loading the data fails, compare the target's schema version and Auth columns with the
   archived COPY headers. To diagnose a trusted archive, repeat the isolated drill on the
   encrypted recovery host with the data step's stderr directed to a private file (mode 0600).
   Errors can include row data. Delete the file after inspection and keep it out of CI and chat.

   On success the script prints only the container ID. Inspect the migration versions, owner and
   grants, Auth links, RLS as each organization, signatures and matching file digests.
   Confirm newer changes and independent deletion records before any selective recovery.
   Rebuild settings from the reviewed release and independent secrets before reactivation.

4. Record the latest point with both database evidence and available files. A nightly dump
   can lose a day of records. A thirty-day archive can outlive a superseded draft. Remove
   the target and its [anonymous volume](https://docs.docker.com/reference/cli/docker/container/rm/)
   with `docker rm -fv "$target"` and dispose of local copies securely.
