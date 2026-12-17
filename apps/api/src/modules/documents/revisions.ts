import {
  confirmSignedCopyConflictReason,
  dutiesAcknowledgementErrorReasons,
  isDocumentEditable,
  type IssueDocumentRequest,
  unfilledMark,
} from '@ssm-usor/contracts';
import { documentText } from '@ssm-usor/document-engine';

import { type DataClient, fromDatabaseError } from '../../lib/db';
import { maxDocxBytes, requireDocx } from '../../lib/docx';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { requireOffersFor } from '../../lib/offers';
import { isPdf, type PdfConverter } from '../../lib/pdf';
import { requireWritableClient } from '../clients/lookup';
import { renderSnapshotAnnexes } from './annexes';
import { presentChanged } from './present';
import {
  publicationError,
  publishDraft,
  removeReleasedFile,
  type RevisionFiles,
  uploadRevisionFile,
} from './publication';
import {
  type Actor,
  type DocumentRow,
  draftOf,
  issuedOf,
  nextRevision,
  readDocument,
  wordPathOf,
} from './rows';

// Asked before any file is touched: the database refuses the row too, but only after the
// file has been written or the PDF made.
async function requireActiveClient(db: DataClient, clientId: string) {
  await requireOffersFor(db, await requireWritableClient(db, clientId));
}

type CaseRevision = { document: DocumentRow; revision: { id: string } };

function requireCaseRevisionAddress(
  document: { work_accident_case_id?: string | null },
  revisionId?: string
) {
  if (document.work_accident_case_id && !revisionId) {
    throw new ApiError('not_found', 'Work accident documents are changed through their case.');
  }
}

/**
 * Whether the file still reads the mark a person was meant to replace. Asked of the file
 * itself, when it matters, because a draft can be edited in the app (or come from an earlier
 * upload). A file that cannot be read as a `.docx` has nothing to find.
 */
function hasUnfilledText(bytes: Uint8Array) {
  try {
    return documentText(bytes).includes(unfilledMark);
  } catch {
    return false;
  }
}

/**
 * Issues the draft: the database supersedes the issued revision, if any, and locks this one
 * with the hash of its file, which from then on no policy lets anyone write. A file that still
 * has text to fill in is issued only when the person says so: an issued document is final.
 */
export async function issueDocument(
  db: DataClient,
  files: RevisionFiles,
  actor: Actor,
  documentId: string,
  input: IssueDocumentRequest = {},
  pdf: PdfConverter | null = null,
  expected?: CaseRevision
) {
  const document = expected?.document ?? (await readDocument(db, documentId));
  const expectedRevisionId = expected?.revision.id;
  requireCaseRevisionAddress(document, expectedRevisionId);
  const draft = draftOf(document);
  if (!draft || (expectedRevisionId && draft.id !== expectedRevisionId)) {
    throw new ApiError('conflict', 'This document has no matching draft to issue.');
  }
  await requireActiveClient(db, document.client_id);
  const path = draft.docx_path ?? draft.pdf_path;
  if (!path) throw new ApiError('not_found', 'This revision has no source file.');
  const bytes = await files.readDocument(path);
  if (draft.docx_path && !input.acceptUnfilled && hasUnfilledText(bytes)) {
    throw ApiError.conflict(
      'unfilled_text',
      `The draft still reads "${unfilledMark}". Fill it in, or issue it as it is with acceptUnfilled.`
    );
  }
  const { db: admin, storage, enqueue } = files.publisher();
  let pdfFile;
  if (pdf && draft.docx_path) {
    const annexes = await renderSnapshotAnnexes(db, document.type_key, draft.data_snapshot);
    const converted = await pdf.convertDocuments([bytes, ...annexes]);
    pdfFile = await uploadRevisionFile(
      storage,
      actor,
      { documentId, clientId: document.client_id, revision: draft.revision },
      converted,
      'pdf'
    );
  }
  const { data, error } = await admin
    .rpc('issue_document_revision', {
      p_member_id: actor.userId,
      p_revision_id: draft.id,
      p_expected_path: path,
      p_sha256: await sha256(bytes),
      p_size_bytes: bytes.byteLength,
      p_pdf: pdfFile,
    })
    .single();
  if (error) throw publicationError(error);
  if (data.word_backup_version_id) await enqueue(data.word_backup_version_id);
  if (data.pdf_backup_version_id) await enqueue(data.pdf_backup_version_id);
  return presentChanged(db, actor, documentId);
}

// Document 13 is read back by the acknowledgement sheets from what its data built (ADR 046): a
// hand edit would reach neither them nor a regeneration.
function requireEditable(typeKey: string) {
  if (!isDocumentEditable(typeKey)) {
    throw ApiError.conflict(
      dutiesAcknowledgementErrorReasons.documentNotEditable,
      'This document is built from the data alone: regenerate it instead.'
    );
  }
}

/**
 * Stores what the editor saved as the draft's file. From then on the draft is "edited":
 * generating it again would discard this.
 */
export async function saveDraftFile(
  db: DataClient,
  files: RevisionFiles,
  actor: Actor,
  documentId: string,
  bytes: Uint8Array,
  expected?: CaseRevision
) {
  requireDocx(bytes);
  const document = expected?.document ?? (await readDocument(db, documentId));
  const expectedRevisionId = expected?.revision.id;
  requireCaseRevisionAddress(document, expectedRevisionId);
  requireEditable(document.type_key);
  const draft = draftOf(document);
  if (!draft || (expectedRevisionId && draft.id !== expectedRevisionId)) {
    throw new ApiError('conflict', 'This document has no matching draft to save to.');
  }
  await requireActiveClient(db, document.client_id);
  await publishDraft(
    files,
    actor,
    { documentId, clientId: document.client_id, revision: draft.revision, draft },
    { edited_at: new Date().toISOString(), edited_by: actor.createdBy },
    bytes
  );
  return presentChanged(db, actor, documentId);
}

/**
 * A correction that keeps what was written by hand: the next draft starts as a copy of the
 * issued file. Regenerating is the other way to one, from the template and today's data.
 */
export async function startDraftFromIssued(
  db: DataClient,
  files: RevisionFiles,
  actor: Actor,
  documentId: string,
  expected?: CaseRevision
) {
  const document = expected?.document ?? (await readDocument(db, documentId));
  const expectedRevisionId = expected?.revision.id;
  requireCaseRevisionAddress(document, expectedRevisionId);
  const isDossier = document.type_key === 'accident_dossier';
  if (!isDossier) requireEditable(document.type_key);
  if (draftOf(document)) {
    throw ApiError.conflict('draft_exists', 'This document already has a draft.');
  }
  const issued = issuedOf(document);
  if (!issued || (expectedRevisionId && issued.id !== expectedRevisionId))
    throw new ApiError('conflict', 'This document has no issued revision to start from.');
  await requireActiveClient(db, document.client_id);

  const source = await db
    .from('document_revisions')
    .select('template_version_id, edited_at, edited_by, duty_fingerprints')
    .eq('id', issued.id)
    .single();
  if (source.error) throw fromDatabaseError(source.error, 'read issued document revision');
  const path = isDossier ? issued.pdf_path : wordPathOf(issued);
  if (!path) throw new ApiError('not_found', 'This revision has no source file.');
  const bytes = await files.readDocument(path);

  await publishDraft(
    files,
    actor,
    { documentId: document.id, clientId: document.client_id, revision: nextRevision(document) },
    {
      // The same file, so the same origin: the snapshot keeps saying what the file prints,
      // and data changed since then shows on the draft as it would have on the issued one.
      template_version_id: source.data.template_version_id,
      generation_id: issued.generation_id,
      data_snapshot: issued.data_snapshot,
      duty_fingerprints: source.data.duty_fingerprints,
      edited_at: source.data.edited_at,
      edited_by: source.data.edited_by,
    },
    bytes,
    isDossier ? 'pdf' : 'docx'
  );
  return presentChanged(db, actor, documentId);
}

/** What was issued before stays as it is. */
export async function deleteDraft(
  db: DataClient,
  files: RevisionFiles,
  actor: Actor,
  documentId: string,
  expected?: CaseRevision
) {
  const document = expected?.document ?? (await readDocument(db, documentId));
  const expectedRevisionId = expected?.revision.id;
  requireCaseRevisionAddress(document, expectedRevisionId);
  const draft = draftOf(document);
  if (!draft || (expectedRevisionId && draft.id !== expectedRevisionId))
    throw new ApiError('conflict', 'This document has no matching draft to delete.');
  await requireActiveClient(db, document.client_id);
  const { db: admin, storage } = files.publisher();
  const { data, error } = await admin
    .rpc('delete_document_draft', {
      p_member_id: actor.userId,
      p_revision_id: draft.id,
      p_expected_path: draft.docx_path ?? draft.pdf_path!,
    })
    .single();
  if (error) throw publicationError(error);
  await removeReleasedFile(storage, data.remove_path);
}

export function requireSignedCopy(bytes: Uint8Array) {
  if (bytes.length === 0 || bytes.length > maxDocxBytes) {
    throw new ApiError('validation_error', 'The file is empty or larger than 15 MB.');
  }
  if (!isPdf(bytes)) throw new ApiError('validation_error', 'The signed copy is a PDF.');
}

const signedCopyPathOf = (sourcePath: string) => sourcePath.replace(/\.(docx|pdf)$/, '.signed.pdf');

/**
 * The row first, with the hash of the file, because the policies let a file be written only
 * where a row says it lives.
 */
export async function recordSignedCopy(
  db: DataClient,
  files: FileStore,
  copy: {
    revision: { id: string; docxPath: string; hasCopy: boolean };
    documentId: string;
    organizationId: string;
    bytes: Uint8Array;
    uploadedBy: string | null;
    source: 'owner' | 'client';
    context: string;
  }
) {
  const { revision, bytes } = copy;
  const path = signedCopyPathOf(revision.docxPath);
  const uploadedAt = new Date().toISOString();
  // An owner looked at what they attach; a copy from the return link waits for one.
  const confirmed = copy.source === 'owner';
  const recorded = await db.from('document_signed_copies').upsert(
    {
      revision_id: revision.id,
      organization_id: copy.organizationId,
      document_id: copy.documentId,
      storage_path: path,
      sha256: await sha256(bytes),
      uploaded_by: copy.uploadedBy,
      uploaded_at: uploadedAt,
      source: copy.source,
      confirmed_at: confirmed ? uploadedAt : null,
      confirmed_by: confirmed ? copy.uploadedBy : null,
    },
    { onConflict: 'revision_id' }
  );
  if (recorded.error) throw fromDatabaseError(recorded.error, copy.context);
  try {
    await files.writeDocument(path, bytes, { replace: true });
  } catch (error) {
    // Only a first copy: after a failed replacement the row still describes the earlier file,
    // under a hash the next attempt corrects. Only this attempt's row: an owner and the return
    // link write the same row, and the other may have replaced it and stored its file meanwhile.
    if (!revision.hasCopy) {
      await db
        .from('document_signed_copies')
        .delete()
        .eq('revision_id', revision.id)
        .eq('uploaded_at', uploadedAt);
    }
    throw error;
  }
  return uploadedAt;
}

/** Attaches what came back signed to the issued revision, or replaces what was attached. */
export async function attachSignedCopy(
  db: DataClient,
  files: FileStore,
  actor: Actor,
  documentId: string,
  bytes: Uint8Array
) {
  requireSignedCopy(bytes);
  const document = await readDocument(db, documentId);
  requireCaseRevisionAddress(document);
  const issued = issuedOf(document);
  if (!issued) {
    throw ApiError.conflict('not_issued', 'Only an issued document has a signed copy.');
  }
  await requireActiveClient(db, document.client_id);
  await recordSignedCopy(db, files, {
    revision: {
      id: issued.id,
      docxPath: issued.docx_path ?? issued.pdf_path!,
      hasCopy: Boolean(issued.document_signed_copies),
    },
    documentId: document.id,
    organizationId: actor.organizationId,
    bytes,
    uploadedBy: actor.createdBy,
    source: 'owner',
    context: 'record signed copy',
  });
  return presentChanged(db, actor, documentId);
}

/** The owner accepts what came through the return link as the signed copy. */
export async function confirmSignedCopy(db: DataClient, actor: Actor, documentId: string) {
  const document = await readDocument(db, documentId);
  const issued = issuedOf(document);
  if (!issued?.document_signed_copies || issued.document_signed_copies.confirmed_at) {
    throw ApiError.conflict(
      confirmSignedCopyConflictReason,
      'This document has no received copy to confirm.'
    );
  }
  await requireActiveClient(db, document.client_id);
  const { error } = await db
    .from('document_signed_copies')
    .update({ confirmed_at: new Date().toISOString(), confirmed_by: actor.createdBy })
    .eq('revision_id', issued.id);
  if (error) throw fromDatabaseError(error, 'confirm signed copy');
  return presentChanged(db, actor, documentId);
}

export async function removeSignedCopy(db: DataClient, files: FileStore, documentId: string) {
  const document = await readDocument(db, documentId);
  requireCaseRevisionAddress(document);
  const issued = issuedOf(document);
  if (!issued?.document_signed_copies) {
    throw new ApiError('conflict', 'This document has no signed copy to remove.');
  }
  await requireActiveClient(db, document.client_id);
  // The file while the policies still allow it: they follow the row.
  await files.removeDocument(signedCopyPathOf(issued.docx_path ?? issued.pdf_path!));
  const { error } = await db.from('document_signed_copies').delete().eq('revision_id', issued.id);
  if (error) throw fromDatabaseError(error, 'remove signed copy');
}
