import { printedDate } from '@ssm-usor/contracts';

import { documentFileName } from '../../documents/downloads';
import { type DocumentRow, draftOf, issuedOf } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource } from '../slice-source';
import { dateOf, type PathRegistry } from './paths';

export type ContractMeta = {
  contract_number: number;
  contract_date: string;
};

export function collectServiceContractFiles(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  folderPath: string,
  contractDocument: DocumentRow | null,
  contractMeta: ContractMeta | null,
  fallbackDate: Date
): ArchiveFileSource[] {
  if (!contractDocument || contractDocument.document_revisions.length === 0) return [];

  const files: ArchiveFileSource[] = [];
  const issued = issuedOf(contractDocument);

  if (issued) {
    const baseName = contractMeta
      ? `Contract nr. ${contractMeta.contract_number} din ${printedDate(contractMeta.contract_date)}`
      : `${documentFileName(contractDocument)} - rev. ${issued.revision}`;
    const modifiedAt = dateOf(issued.issued_at ?? issued.created_at, fallbackDate);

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
      files.push({
        path: paths.file(folderPath, `${baseName}.docx`),
        size: null,
        modifiedAt,
        read: () => deps.files.readDocument(docxPath),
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
    return files;
  }

  const draft = draftOf(contractDocument);
  if (draft?.docx_path) {
    const baseName = contractMeta
      ? `Contract nr. ${contractMeta.contract_number} din ${printedDate(contractMeta.contract_date)}`
      : `${documentFileName(contractDocument)} - rev. ${draft.revision}`;
    const docxPath = draft.docx_path;
    files.push({
      path: paths.file(folderPath, `${baseName} - ciornă.docx`),
      size: null,
      modifiedAt: dateOf(draft.edited_at ?? draft.created_at, fallbackDate),
      read: () => deps.files.readDocument(docxPath),
    });
  }

  return files;
}
