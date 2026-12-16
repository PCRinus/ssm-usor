# File backup inventory

[ADR 055](architecture/adr-055-backups-and-recovery.md) defines coverage. The writer and the independent scan identify a committed file by `(organizationId, fileRole, sourceId, revision)`. The ledger assigns one `versionId` to that tuple. A repeated registration must agree on the committed bytes. Only `versionId` travels on the queue.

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

## Signed PDF publication

This step covers publication by `finalize_signature`. PR 7 must also register the initial files and changes made without a signature, including filling or voiding training rows and refilling an examiner on a test sheet. A later signature can name any of those files as its input digest.

Only the deployment owner can insert the single `true` row in `private.file_backup_deployment`. Both environments start empty. Keep the table empty in shared non-production and exclude its data from exports and restores. Production deployment must check the marker and worker configuration before connecting a producer. No request parameter, session setting or application role can enable recording.

`finalize_signature` takes `p_size_bytes` alongside the evidence. It checks the candidate path against the updated document and returns one row with `committed` and a nullable `backup_version_id`. The ID is absent on a lost race or when recording is disabled. A retry of the original committed candidate returns the same ID even after the PDF advances. With recording enabled, a missing or conflicting ledger entry fails the replay and preserves the signed file. A replay never registers work. The producer can enqueue `{ versionId }` after a successful response with an ID. Keep that ID internal.

The following functions start with no grants to application roles. Grant dispatch and copy separately when wiring the worker. Validate nullable results at the boundary because generated function types omit SQL nullability.

- `dispatch_file_backups(p_limit)` returns up to 1,000 due `version_id` rows, skipping active leases. Each selected version is eligible again in five minutes if delivery fails. Dispatch never marks it verified.
- `claim_file_backup(p_version_id)` returns no row for an unknown ID or disabled deployment. Only `claimed` carries a five-minute `claim_token`, `claim_until`, the ledger’s `organization_id` and a manifest for `fileBackupManifestSchema`. Compare the manifest’s owner to that column. The claim serializes commit time in UTC so retries produce identical manifests. A `busy` delivery must leave the existing lease alone. A `verified` duplicate can be acknowledged.
- Call `complete_file_backup(p_version_id, p_claim_token)` only after verifying the object and manifest. A false result means the worker has no current lease. A new claim always gets a new token.

## Signed-sheet drill

With Docker running, Node 24, pnpm and Python 3.13, from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter '@ssm-usor/api^...' build
pnpm --filter @ssm-usor/pdf setup:signer
pnpm --filter @ssm-usor/backup drill
```

Leave ports 57430–57432 free. The drill creates a temporary Supabase project from migrations, reuses the signing review fixtures and runs the bundled Workers against local Queues and R2 in Miniflare. It uses only synthetic credentials, a throwaway CA and an in-process signer. It removes the project and files on exit. If killed, remove only the printed `backup-…` project with `pnpm exec supabase stop --project-id <id> --no-backup`.

The trainee signs with the marker absent. The commit must return no ID and leave the ledger empty. The trainer then signs with recording enabled. Expect a simulated dead letter and a failed completion after both R2 writes. The drill deletes the source, advances the lease to expiry and invokes the five-minute dispatcher. The retry verifies the stored copy and a duplicate acknowledges it. Recovery reads the inventory independently and creates the missing file without overwriting adjacent data. The member read goes through the signed-sheet store with each organization's token. Only the owner in the correct organization gets the PDF. Both signatures must validate against the CA, accounts, certificate serials, names, fields, signing times and digest chain.

## Production gates

No provisioning or activation is part of the migration. Shared non-production gets no bindings or credentials. The production API deployment requires an explicit `BACKUP_PHASE` in the production GitHub environment. It checks the marker read-only, and never changes it.

- `deferred` requires the marker to be absent. Use this before approval. No backup resources are needed.
- `consumer` also requires the marker absent. After approval, provision the private EU Standard bucket `ssm-usor-backup-files` and queues `ssm-usor-backup` and `ssm-usor-backup-dead-letter`. Configure `BACKUP_COPIER_TOKEN` and deploy the consumer alone. Test the deployed consumer and DLQ with synthetic inputs before approving any producer. Record its live Cloudflare version UUID as `TESTED_COPIER_VERSION`.
- `active` requires separate authorization for the deployment owner to install the marker, plus `BACKUP_DISPATCHER_TOKEN`. Both queues must already point at the tested copier, with 100% of traffic on that version. The dispatcher deploys before the API receives its send-only binding. Consumer changes and token rotations require a separately tested replacement and a new approved version. A release that does not select the API does not advance these phases.

Use expiring, project-signed JWTs with distinct roles `file_backup_copier` and `file_backup_dispatcher` and the publishable key. Issue them outside the Workers and rotate before expiry. Neither Worker receives a signing key or a service-role key. The copier can read documents with active claims. Only the copier gets the R2 binding. Treat that binding as privileged and verify bucket protections before rollout. Keep recovery and pruning authority separate. A failed enqueue leaves the ledger due. The dispatcher sends at most 100 IDs per run. Exhausted messages log only the ID and leave the obligation available for dispatch and investigation.

After the changes reach shared non-production, verify ordinary signing there with recording disabled. Hosted backup credentials, resources, delivery and recovery drills, and production activation require separate approval. Verify hosted Storage role support, queue retry timing, credential rotation and access controls before connecting producers. Local results do not establish production coverage. Reconciliation, alerts and independent heartbeat, retention controls, independent key recovery and the full timed restore remain rollout gates under ADR 055.
