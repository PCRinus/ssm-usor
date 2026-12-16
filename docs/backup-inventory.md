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
