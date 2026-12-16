# Nightly database recovery

[ADR 055](architecture/adr-055-backups-and-recovery.md) sets the recovery and retention rules.
This is the database part of the drill. Nothing in the deployment workflows starts it.
Do not provision or connect a live source as part of this test.

## Reproduce the drill

Use a local Docker engine, Bash, age and age-keygen. From the repository root run

```sh
pnpm --filter @ssm-usor/database-backup typecheck
pnpm --filter @ssm-usor/database-backup test
pnpm --filter @ssm-usor/database-backup test:restore
```

The drill builds the export image and starts synthetic PostgreSQL 17 on an internal Docker
network. It uses a fresh TLS certificate and age identity. It removes the source before
restoring into a second PostgreSQL container with no network. It checks row access under a
recreated role, constraints, sequence state, Auth records, exclusions and failure paths.
It removes the containers, network and temporary files on exit. The fixture models two
organizations. It does not run hosted Supabase Auth or the full application schema.

## What survives

A single [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) reads a consistent
snapshot in custom, data-only format. There is no separate Auth query at a later point.

| Source                                              | Recovery                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public`, `audit`, `private`                        | Tables and sequences, including signature evidence, encrypted signing identities, instructions, audit events and application settings. The export requires `public.signed_sheets` and `audit.events`. Review new schemas and tables before rollout.              |
| `auth.users`, `auth.identities`, `auth.mfa_factors` | Complete rows, including account IDs, password hashes, metadata, possible pending verification fields and MFA secrets. Treat the archive as highly sensitive.                                                                                                    |
| `supabase_migrations.schema_migrations`             | Migration history for comparison with the trusted schema. Do not execute SQL from restored rows.                                                                                                                                                                 |
| Other Auth tables                                   | Excluded, including sessions, refresh tokens, challenges and one-time tokens. Invalidate outstanding verification and recovery flows before reconnecting Auth. Require fresh sign-in and verify MFA or arrange secure re-enrolment.                              |
| Other schemas, large objects and Storage            | Excluded. No file bytes, bucket registrations, Storage object rows, Vault data or scheduler jobs. App rows can still contain import content, personal details and ID photo paths. Recover permitted files separately using the [inventory](backup-inventory.md). |
| DDL, roles and external settings                    | Supplied independently. No role credentials, memberships, grants, policies, triggers, extensions, database configuration, JWT keys, OAuth settings, hooks or provider secrets are recreated from the data dump.                                                  |

The export excludes `private.file_backup_deployment`. Keep that table empty in the trusted
restore schema and deny the export login access to it. Restoring a production snapshot must
leave backup recording disabled, even when the file ledger contains pending versions.

## Production configuration for a later rollout

Only the named production environment has a cron (01:17 UTC), Container, required secrets and
R2 binding. There is no HTTP entrypoint. The Worker selects the [EU jurisdiction](https://developers.cloudflare.com/containers/concepts/placement/)
and uses a dedicated private EU R2 Standard bucket. Give the API and shared non-prod no bindings.
Check the deployed resource identities, bucket access and locks before activation. A bucket binding
can modify objects. Use independent read-only recovery credentials and separate pruning authority.

- Use the production project's [direct PostgreSQL endpoint](https://supabase.com/docs/guides/database/connecting-to-postgres)
  from `supabase/config.toml`, port 5432, database `postgres`. Verify network reachability
  (including IPv6), PostgreSQL major version 17 and the project CA before activation.
  Supply the PEM certificate as `EXPORT_ROOT_CA` and the dedicated login's password as
  `EXPORT_PASSWORD`. The client verifies both the issuer and hostname.
- Create `database_export` with CONNECT, schema USAGE, SELECT on the included tables and
  sequences and BYPASSRLS for all organizations. Limit future grants to the selected scope.
  Check inherited privileges, including PUBLIC and executable functions. No ownership,
  write privileges, role management, service key or superuser password is needed.
- Generate an age X25519 identity offline. With a version that defaults to hybrid keys use
  `age-keygen -pq=false -o identity.txt`. Give the Worker only the single `age1…` public
  recipient from `age-keygen -y identity.txt` as `AGE_RECIPIENT`. Verify its fingerprint
  independently and test recovery after rotation. Keep dated private identities outside
  Cloudflare until all corresponding archives expire. Follow the [signing key procedure](app-deployment.md#rotating-the-signing-keys)
  separately for `SIGNING_KEY_ENCRYPTION_KEY`, `SIGNING_CA_KEY`, `SIGNING_CA_CERT` and past certificates.

The native tools pipe plaintext directly into age. Only ciphertext is spooled in the exporter.
Both programs must finish successfully before upload. R2 checks the ciphertext SHA-256 on a
create-only write to `database/v1/<scheduled UTC time>-<UUID>.dump.age`. The scheduled time
identifies a run. Determine the actual recovery cutoff from the restored records. Measure disk use, the ten-minute dump timeout,
the scheduled invocation budget and the single-PUT size limit with representative data.
An aborted run must count as missing. Monitoring and thirty-day retention belong to PR 9.
Never prune on a failed inventory or an unexplained loss.

## Restore beside the source

1. Use an isolated, encrypted recovery host with a local Docker engine. Keep outbound mail,
   SMS, billing, hooks and scheduled work off. Never use a shared project. Verify the object's
   origin and checksum against an independent trusted record before decrypting. Anyone with
   the public key can encrypt a replacement. Treat an untrusted dump as executable input.
2. Prepare a reviewed, password-free `roles.sql` for the expected owners and grantees, using
   NOLOGIN for the drill. Build a matching empty schema from the release's migrations and
   compatible Auth and Storage definitions in isolation. Save it with
   `pg_dump -Fc --schema-only`. Include extensions, functions, grants and RLS policies.
   Keep the schema and role inputs independently of the primary project. Verify the target
   image supports every extension. The stock PostgreSQL drill image does not supply Supabase
   services or provider-specific extensions.
3. From the repository root, with the inputs outside the checkout, run

   ```sh
   target=$(bash apps/database-backup/restore.sh "$archive" "$identity" "$roles" "$schema")
   docker exec -it "$target" psql -X -U postgres
   ```

   The script creates a fresh network-disabled container. It finishes decryption before
   applying the trusted schema, data and post-data constraints. Failure removes the target.
   On success it prints only the container ID. Inspect the migration versions, owner and
   grants, Auth links, RLS as each organization, signatures and matching file digests.
   Confirm newer changes and independent deletion records before any selective recovery.
   Rebuild settings from the reviewed release and independent secrets before reactivation.

4. Record the latest point with both database evidence and available files. A nightly dump
   can lose a day of records. A thirty-day archive can outlive a superseded draft. Remove
   the target with `docker rm -f "$target"` and dispose of local copies securely.
