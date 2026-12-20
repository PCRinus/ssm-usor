import type { DocumentSet } from '@ssm-usor/contracts';

import { type MissingAnnexInfo, withAnnexes } from '../../documents/annexes';
import { documentFileName } from '../../documents/downloads';
import { inSetOrder } from '../../documents/present';
import { type DocumentRow, draftOf, issuedOf, readDocuments } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import { dateOf, documentsBucketMaxBytes, type PathRegistry, shouldSkipKey } from './paths';

const setFolders: readonly { set: DocumentSet; folder: string }[] = [
  { set: 'occupational_safety', folder: 'Documentație SSM' },
  { set: 'fire_safety', folder: 'Documentație SU' },
];

const binderPlace = (document: DocumentRow) => ({
  typeKey: document.type_key,
  title: document.title,
  period: document.period,
});

function missingAnnexOmission(filePath: string, annex: MissingAnnexInfo): string {
  if (annex.number !== null && annex.title) {
    return `${filePath}: anexa ${annex.number} (${annex.title}) nu se mai află în bibliotecă și a fost omisă din document.`;
  }
  if (annex.title) {
    return `${filePath}: anexa „${annex.title}” nu se mai află în bibliotecă și a fost omisă din document.`;
  }
  return `${filePath}: o instrucțiune anexată nu se mai află în bibliotecă și a fost omisă din document.`;
}

export async function collectClientDocuments(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport,
  afterKey?: string
): Promise<SliceListing> {
  const files: ArchiveFileSource[] = [];

  for (const { set, folder } of setFolders) {
    const documents = await readDocuments(deps.db, clientId, set);
    const order = inSetOrder(set);
    documents.sort((a, b) => order(binderPlace(a), binderPlace(b)) || a.id.localeCompare(b.id));
    const folderPath = `${clientPrefix}/${folder}`;

    for (const document of documents) {
      const issued = issuedOf(document);
      if (issued) {
        const baseName = `${documentFileName(document)} - rev. ${issued.revision}`;
        const modifiedAt = dateOf(issued.issued_at ?? issued.created_at, exportRow.requestedAt);

        if (issued.pdf_path) {
          const key = `client_documents:${document.id}:issued:pdf`;
          if (!shouldSkipKey(key, afterKey)) {
            const pdfPath = issued.pdf_path;
            files.push({
              key,
              path: paths.file(folderPath, `${baseName}.pdf`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: () => deps.files.readDocument(pdfPath, documentsBucketMaxBytes),
            });
          }
        }
        if (issued.docx_path) {
          const key = `client_documents:${document.id}:issued:docx`;
          if (!shouldSkipKey(key, afterKey)) {
            const docxPath = issued.docx_path;
            const snapshot = issued.data_snapshot;
            const typeKey = document.type_key;
            const filePath = paths.file(folderPath, `${baseName}.docx`);
            files.push({
              key,
              path: filePath,
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: async (reportOmission) =>
                withAnnexes(
                  deps.db,
                  typeKey,
                  snapshot,
                  await deps.files.readDocument(docxPath, documentsBucketMaxBytes),
                  {
                    organizationId: exportRow.organizationId,
                    onMissingAnnex: (annex) =>
                      reportOmission?.(missingAnnexOmission(filePath, annex)),
                  }
                ),
            });
          }
        }
        const signedCopy = issued.document_signed_copies;
        if (signedCopy?.confirmed_at && signedCopy.storage_path) {
          const key = `client_documents:${document.id}:issued:signed`;
          if (!shouldSkipKey(key, afterKey)) {
            const signedPath = signedCopy.storage_path;
            files.push({
              key,
              path: paths.file(folderPath, `${baseName} - semnat.pdf`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt: dateOf(signedCopy.uploaded_at, modifiedAt),
              read: () => deps.files.readDocument(signedPath, documentsBucketMaxBytes),
            });
          }
        }
        continue;
      }

      const draft = draftOf(document);
      if (draft?.docx_path) {
        const key = `client_documents:${document.id}:draft:docx`;
        if (!shouldSkipKey(key, afterKey)) {
          const baseName = `${documentFileName(document)} - rev. ${draft.revision} - ciornă`;
          const docxPath = draft.docx_path;
          const snapshot = draft.data_snapshot;
          const typeKey = document.type_key;
          const filePath = paths.file(folderPath, `${baseName}.docx`);
          files.push({
            key,
            path: filePath,
            size: null,
            maxBytes: documentsBucketMaxBytes,
            modifiedAt: dateOf(draft.edited_at ?? draft.created_at, exportRow.requestedAt),
            read: async (reportOmission) =>
              withAnnexes(
                deps.db,
                typeKey,
                snapshot,
                await deps.files.readDocument(docxPath, documentsBucketMaxBytes),
                {
                  organizationId: exportRow.organizationId,
                  onMissingAnnex: (annex) =>
                    reportOmission?.(missingAnnexOmission(filePath, annex)),
                }
              ),
          });
        }
      }
    }
  }

  return { files, omissions: [] };
}
