import { printedDate } from '@ssm-usor/contracts';

import { documentFileName } from '../../documents/downloads';
import { type DocumentRow, draftOf, issuedOf } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type { ArchiveFileSource } from '../slice-source';
import { dateOf, documentsBucketMaxBytes, type PathRegistry, shouldSkipKey } from './paths';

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
  fallbackDate: Date,
  afterKey?: string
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
      const key = `service_contracts:${contractDocument.id}:issued:pdf`;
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
      const key = `service_contracts:${contractDocument.id}:issued:docx`;
      if (!shouldSkipKey(key, afterKey)) {
        const docxPath = issued.docx_path;
        files.push({
          key,
          path: paths.file(folderPath, `${baseName}.docx`),
          size: null,
          maxBytes: documentsBucketMaxBytes,
          modifiedAt,
          read: () => deps.files.readDocument(docxPath, documentsBucketMaxBytes),
        });
      }
    }
    const signedCopy = issued.document_signed_copies;
    if (signedCopy?.confirmed_at && signedCopy.storage_path) {
      const key = `service_contracts:${contractDocument.id}:issued:signed`;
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
    return files;
  }

  const draft = draftOf(contractDocument);
  if (draft?.docx_path) {
    const key = `service_contracts:${contractDocument.id}:draft:docx`;
    if (!shouldSkipKey(key, afterKey)) {
      const baseName = contractMeta
        ? `Contract nr. ${contractMeta.contract_number} din ${printedDate(contractMeta.contract_date)}`
        : `${documentFileName(contractDocument)} - rev. ${draft.revision}`;
      const docxPath = draft.docx_path;
      files.push({
        key,
        path: paths.file(folderPath, `${baseName} - ciornă.docx`),
        size: null,
        maxBytes: documentsBucketMaxBytes,
        modifiedAt: dateOf(draft.edited_at ?? draft.created_at, fallbackDate),
        read: () => deps.files.readDocument(docxPath, documentsBucketMaxBytes),
      });
    }
  }

  return files;
}
