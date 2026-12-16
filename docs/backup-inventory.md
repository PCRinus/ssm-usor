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

Mutable writers must persist the publication number with the source in the commit. Reusing the same bytes after an intervening save still advances it. The scan must be able to read it independently of the ledger. Schema validation checks the shape of the reference. The trusted writer and scanner must establish ownership, successful publication and the exact digest.

Join a separate retirement event to the immutable manifest by `(organizationId, versionId)`. Its reason and retirement time apply only to that version. A missing manifest is a gap. Delivery order and the latest object at a path cannot establish which revision is current. Required signature history stays live across later signatures.
