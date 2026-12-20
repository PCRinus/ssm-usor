import type { DocumentSet } from '@ssm-usor/contracts';

import { withAnnexes } from '../../documents/annexes';
import { documentFileName } from '../../documents/downloads';
import { inSetOrder } from '../../documents/present';
import { type DocumentRow, draftOf, issuedOf, readDocuments } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource, SliceExport, SliceListing } from '../slice-source';
import { dateOf, type PathRegistry } from './paths';

const setFolders: readonly { set: DocumentSet; folder: string }[] = [
  { set: 'occupational_safety', folder: 'Documentație SSM' },
  { set: 'fire_safety', folder: 'Documentație SU' },
];

const binderPlace = (document: DocumentRow) => ({
  typeKey: document.type_key,
  title: document.title,
  period: document.period,
});

export async function collectClientDocuments(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport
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
          const pdfPath = issued.pdf_path;
          files.push({
            path: paths.file(folderPath, `${baseName}.pdf`),
            size: null,
            modifiedAt,
            read: () => deps.files.readDocument(pdfPath),
          });
        }
        if (issued.docx_path) {
          const docxPath = issued.docx_path;
          const snapshot = issued.data_snapshot;
          const typeKey = document.type_key;
          files.push({
            path: paths.file(folderPath, `${baseName}.docx`),
            size: null,
            modifiedAt,
            read: async () =>
              withAnnexes(deps.db, typeKey, snapshot, await deps.files.readDocument(docxPath)),
          });
        }
        const signedPath = issued.document_signed_copies?.storage_path;
        if (signedPath) {
          files.push({
            path: paths.file(folderPath, `${baseName} - semnat.pdf`),
            size: null,
            modifiedAt: dateOf(issued.document_signed_copies?.uploaded_at, modifiedAt),
            read: () => deps.files.readDocument(signedPath),
          });
        }
        continue;
      }

      const draft = draftOf(document);
      if (draft?.docx_path) {
        const baseName = `${documentFileName(document)} - rev. ${draft.revision} - ciornă`;
        const docxPath = draft.docx_path;
        const snapshot = draft.data_snapshot;
        const typeKey = document.type_key;
        files.push({
          path: paths.file(folderPath, `${baseName}.docx`),
          size: null,
          modifiedAt: dateOf(draft.edited_at ?? draft.created_at, exportRow.requestedAt),
          read: async () =>
            withAnnexes(deps.db, typeKey, snapshot, await deps.files.readDocument(docxPath)),
        });
      }
    }
  }

  return { files, omissions: [] };
}
