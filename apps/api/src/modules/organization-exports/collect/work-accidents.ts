import type { Database } from '../../../database.types';
import { everyRow } from '../../../lib/db';
import { romanianDay } from '../../../lib/romanian';
import { fileNameOf } from '../../../lib/text';
import { documentColumns, type DocumentRow, draftOf, issuedOf } from '../../documents/rows';
import type { OrganizationExportQueueDeps } from '../queue';
import type {
  ArchiveFileSource,
  SliceExport,
  SliceListing,
  SliceListingContext,
} from '../slice-source';
import {
  boundedReadLimit,
  cellString,
  clientFilesBucketMaxBytes,
  csvFile,
  dateOf,
  documentsBucketMaxBytes,
  extensionFromFileName,
  type PathRegistry,
  shouldSkipKey,
  workAccidentStatementsBucketMaxBytes,
} from './paths';

type Tables = Database['public']['Tables'];

type CaseRow = Pick<
  Tables['work_accident_cases']['Row'],
  'id' | 'kind' | 'occurred_at' | 'updated_at'
>;

type VictimRow = Pick<Tables['work_accident_victims']['Row'], 'id' | 'case_id' | 'outside_name'> & {
  employees: { first_name: string; last_name: string } | null;
};

type CaseDocumentRow = DocumentRow & {
  work_accident_case_id: string;
  work_accident_victim_id: string | null;
};

type StatementExportRow = Pick<
  Tables['work_accident_statements']['Row'],
  | 'id'
  | 'case_id'
  | 'role'
  | 'state'
  | 'outside_name'
  | 'requested_at'
  | 'signed_at'
  | 'filed_at'
  | 'paper_received_at'
  | 'signed_pdf_path'
  | 'typed_copy_path'
  | 'paper_original_path'
> & {
  employees: { first_name: string; last_name: string } | null;
};

type StatementSignatureRow = Omit<
  Tables['work_accident_statement_signatures']['Row'],
  'printed_data'
>;

type EvidenceRow = Pick<
  Tables['work_accident_evidence_files']['Row'],
  | 'id'
  | 'case_id'
  | 'replaces_id'
  | 'original_file_name'
  | 'storage_path'
  | 'size_bytes'
  | 'created_at'
>;

type SendingRow = Pick<
  Tables['work_accident_sendings']['Row'],
  | 'id'
  | 'case_id'
  | 'step'
  | 'sent_on'
  | 'recipient'
  | 'channel'
  | 'registration_number'
  | 'answer'
  | 'answer_note'
  | 'created_at'
>;

const caseFolderMaxLength = 36;

const kindLabels: Record<Database['public']['Enums']['work_accident_kind'], string> = {
  accident: 'Accident',
  dangerous_incident: 'Incident periculos',
  commute: 'Accident de traseu',
  road: 'Accident de circulație',
  missing_person: 'Persoană dispărută',
};

const contentTypeExtensions: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xls',
};

const statementSignatureColumns = [
  'id',
  'organization_id',
  'client_id',
  'case_id',
  'statement_id',
  'party',
  'document',
  'signer_account_id',
  'signer_name',
  'channel',
  'address',
  'code_sent_at',
  'code_verified_at',
  'signed_at',
  'digest_before',
  'digest_after',
  'certificate_serial',
  'client_ip',
  'user_agent',
  'signing_session_id',
  'storage_path',
  'attested_original_path',
  'attested_original_digest',
  'created_at',
] as const satisfies readonly (keyof StatementSignatureRow)[];

const sendingHeaders = [
  'Etapă',
  'Data trimiterii',
  'Destinatar',
  'Canal',
  'Număr înregistrare',
  'Răspuns',
  'Observații răspuns',
  'Înregistrat la',
] as const;

function personName(
  employee: { first_name: string; last_name: string } | null,
  outsideName: string | null,
  fallback: string
) {
  if (employee) return `${employee.last_name} ${employee.first_name}`.trim();
  return outsideName?.trim() || fallback;
}

async function paperOriginalExtension(
  deps: OrganizationExportQueueDeps,
  storagePath: string
): Promise<string> {
  const fromPath = extensionFromFileName(storagePath.split('/').pop() ?? '');
  if (fromPath) return fromPath;
  try {
    const contentType = await deps.files.statementObjectContentType(storagePath);
    const mime = contentType?.split(';')[0]?.trim().toLowerCase();
    return (mime && contentTypeExtensions[mime]) || '';
  } catch {
    return '';
  }
}

function groupByCase<T extends { case_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.case_id) ?? [];
    list.push(row);
    map.set(row.case_id, list);
  }
  return map;
}

export async function collectClientWorkAccidents(
  deps: OrganizationExportQueueDeps,
  paths: PathRegistry,
  clientPrefix: string,
  clientId: string,
  exportRow: SliceExport,
  context?: SliceListingContext
): Promise<SliceListing> {
  const organizationId = exportRow.organizationId;
  const afterKey = context?.afterKey;
  const cases = await everyRow(
    (from, to) =>
      deps.db
        .from('work_accident_cases')
        .select('id, kind, occurred_at, updated_at')
        .eq('organization_id', organizationId)
        .eq('client_id', clientId)
        .is('deleting_at', null)
        .order('occurred_at')
        .order('id')
        .range(from, to)
        .returns<CaseRow[]>(),
    'list work accident cases for export'
  );

  if (cases.length === 0) return { files: [], omissions: [] };

  const [documents, victims, statements, statementSignatures, evidenceFiles, sendings] =
    await Promise.all([
      everyRow(
        (from, to) =>
          deps.db
            .from('client_documents')
            .select(`${documentColumns}, work_accident_case_id, work_accident_victim_id`)
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .not('work_accident_case_id', 'is', null)
            .order('type_key')
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<CaseDocumentRow[]>(),
        'list work accident documents for export'
      ),
      everyRow(
        (from, to) =>
          deps.db
            .from('work_accident_victims')
            .select('id, case_id, outside_name, employees(first_name, last_name)')
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<VictimRow[]>(),
        'list work accident victims for export'
      ),
      // `id_photo_path` is left out on purpose: ADR 029 and ADR 050 exclude ID photos from exports.
      everyRow(
        (from, to) =>
          deps.db
            .from('work_accident_statements')
            .select(
              'id, case_id, role, state, outside_name, requested_at, signed_at, filed_at, paper_received_at, signed_pdf_path, typed_copy_path, paper_original_path, employees!work_accident_statements_employee(first_name, last_name)'
            )
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .neq('state', 'voided')
            .order('requested_at')
            .order('id')
            .range(from, to)
            .returns<StatementExportRow[]>(),
        'list work accident statements for export'
      ),
      everyRow(
        (from, to) =>
          deps.db
            .from('work_accident_statement_signatures')
            .select(statementSignatureColumns.join(', '))
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .order('signed_at')
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<StatementSignatureRow[]>(),
        'list work accident statement signatures for export'
      ),
      everyRow(
        (from, to) =>
          deps.db
            .from('work_accident_evidence_files')
            .select(
              'id, case_id, replaces_id, original_file_name, storage_path, size_bytes, created_at'
            )
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .not('ready_at', 'is', null)
            .is('deleting_at', null)
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<EvidenceRow[]>(),
        'list work accident evidence for export'
      ),
      everyRow(
        (from, to) =>
          deps.db
            .from('work_accident_sendings')
            .select(
              'id, case_id, step, sent_on, recipient, channel, registration_number, answer, answer_note, created_at'
            )
            .eq('organization_id', organizationId)
            .eq('client_id', clientId)
            .order('sent_on')
            .order('created_at')
            .order('id')
            .range(from, to)
            .returns<SendingRow[]>(),
        'list work accident sendings for export'
      ),
    ]);

  const victimNameById = new Map(
    victims.map((victim) => [victim.id, personName(victim.employees, victim.outside_name, '')])
  );
  const documentsByCase = new Map<string, CaseDocumentRow[]>();
  for (const doc of documents) {
    const list = documentsByCase.get(doc.work_accident_case_id) ?? [];
    list.push(doc);
    documentsByCase.set(doc.work_accident_case_id, list);
  }
  const statementsByCase = groupByCase(statements);
  const signaturesByStatement = new Map<string, StatementSignatureRow[]>();
  for (const sig of statementSignatures) {
    const list = signaturesByStatement.get(sig.statement_id) ?? [];
    list.push(sig);
    signaturesByStatement.set(sig.statement_id, list);
  }
  const replacedEvidenceIds = new Set(
    evidenceFiles.map((file) => file.replaces_id).filter((id): id is string => id !== null)
  );
  const evidenceByCase = groupByCase(
    evidenceFiles.filter((file) => !replacedEvidenceIds.has(file.id))
  );
  const sendingsByCase = groupByCase(sendings);

  const accidentsDir = `${clientPrefix}/Accidente de muncă`;
  const files: ArchiveFileSource[] = [];
  const folders: Record<string, string> = {};

  for (const accident of cases) {
    const caseDir =
      context?.folders?.[accident.id] ??
      paths.folder(
        accidentsDir,
        `${romanianDay(accident.occurred_at)} - ${kindLabels[accident.kind]}`,
        caseFolderMaxLength
      );
    folders[accident.id] = caseDir;

    for (const doc of documentsByCase.get(accident.id) ?? []) {
      const victimSuffix =
        doc.work_accident_victim_id && victimNameById.get(doc.work_accident_victim_id)
          ? ` - ${victimNameById.get(doc.work_accident_victim_id)}`
          : '';
      const issued = issuedOf(doc);
      if (issued) {
        const baseName = `${fileNameOf(doc.title)}${victimSuffix} - rev. ${issued.revision}`;
        const modifiedAt = dateOf(issued.issued_at ?? issued.created_at, exportRow.requestedAt);

        if (issued.pdf_path) {
          const key = `work_accident_documents:${accident.id}:${doc.id}:issued:pdf`;
          if (!shouldSkipKey(key, afterKey)) {
            const pdfPath = issued.pdf_path;
            files.push({
              key,
              path: paths.file(caseDir, `${baseName}.pdf`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: () => deps.files.readDocument(pdfPath, documentsBucketMaxBytes),
            });
          }
        }
        if (issued.docx_path) {
          const key = `work_accident_documents:${accident.id}:${doc.id}:issued:docx`;
          if (!shouldSkipKey(key, afterKey)) {
            const docxPath = issued.docx_path;
            files.push({
              key,
              path: paths.file(caseDir, `${baseName}.docx`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: () => deps.files.readDocument(docxPath, documentsBucketMaxBytes),
            });
          }
        }
        const signedCopy = issued.document_signed_copies;
        if (signedCopy?.confirmed_at && signedCopy.storage_path) {
          const key = `work_accident_documents:${accident.id}:${doc.id}:issued:signed`;
          if (!shouldSkipKey(key, afterKey)) {
            const signedPath = signedCopy.storage_path;
            files.push({
              key,
              path: paths.file(caseDir, `${baseName} - semnat.pdf`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt: dateOf(signedCopy.uploaded_at, modifiedAt),
              read: () => deps.files.readDocument(signedPath, documentsBucketMaxBytes),
            });
          }
        }
        continue;
      }

      const draft = draftOf(doc);
      if (draft) {
        const baseName = `${fileNameOf(doc.title)}${victimSuffix} - rev. ${draft.revision} - ciornă`;
        const modifiedAt = dateOf(draft.edited_at ?? draft.created_at, exportRow.requestedAt);
        if (draft.docx_path) {
          const key = `work_accident_documents:${accident.id}:${doc.id}:draft:docx`;
          if (!shouldSkipKey(key, afterKey)) {
            const docxPath = draft.docx_path;
            files.push({
              key,
              path: paths.file(caseDir, `${baseName}.docx`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: () => deps.files.readDocument(docxPath, documentsBucketMaxBytes),
            });
          }
        } else if (draft.pdf_path) {
          const key = `work_accident_documents:${accident.id}:${doc.id}:draft:pdf`;
          if (!shouldSkipKey(key, afterKey)) {
            const pdfPath = draft.pdf_path;
            files.push({
              key,
              path: paths.file(caseDir, `${baseName}.pdf`),
              size: null,
              maxBytes: documentsBucketMaxBytes,
              modifiedAt,
              read: () => deps.files.readDocument(pdfPath, documentsBucketMaxBytes),
            });
          }
        }
      }
    }

    for (const statement of statementsByCase.get(accident.id) ?? []) {
      const declarant = personName(statement.employees, statement.outside_name, 'Declarant');
      const statementBase = `Declarație - ${declarant}`;

      if (statement.signed_pdf_path) {
        const key = `work_accident_statements:${statement.id}:signed_pdf`;
        if (!shouldSkipKey(key, afterKey)) {
          const storagePath = statement.signed_pdf_path;
          files.push({
            key,
            path: paths.file(caseDir, `${statementBase}.pdf`),
            size: null,
            maxBytes: workAccidentStatementsBucketMaxBytes,
            modifiedAt: dateOf(
              statement.filed_at ?? statement.signed_at ?? statement.requested_at,
              exportRow.requestedAt
            ),
            read: () =>
              deps.files.readWorkAccidentStatement(
                storagePath,
                workAccidentStatementsBucketMaxBytes
              ),
          });
        }
      }
      if (statement.typed_copy_path) {
        const key = `work_accident_statements:${statement.id}:typed_copy`;
        if (!shouldSkipKey(key, afterKey)) {
          const storagePath = statement.typed_copy_path;
          files.push({
            key,
            path: paths.file(caseDir, `${statementBase} - copie tehnoredactată.pdf`),
            size: null,
            maxBytes: workAccidentStatementsBucketMaxBytes,
            modifiedAt: dateOf(
              statement.filed_at ?? statement.signed_at ?? statement.requested_at,
              exportRow.requestedAt
            ),
            read: () =>
              deps.files.readWorkAccidentStatement(
                storagePath,
                workAccidentStatementsBucketMaxBytes
              ),
          });
        }
      }
      if (statement.paper_original_path) {
        const key = `work_accident_statements:${statement.id}:paper_original`;
        if (!shouldSkipKey(key, afterKey)) {
          const storagePath = statement.paper_original_path;
          const ext = await paperOriginalExtension(deps, storagePath);
          files.push({
            key,
            path: paths.file(caseDir, `${statementBase} - original hârtie${ext}`),
            size: null,
            maxBytes: workAccidentStatementsBucketMaxBytes,
            modifiedAt: dateOf(
              statement.paper_received_at ?? statement.requested_at,
              exportRow.requestedAt
            ),
            read: () =>
              deps.files.readWorkAccidentStatement(
                storagePath,
                workAccidentStatementsBucketMaxBytes
              ),
          });
        }
      }

      const sigs = signaturesByStatement.get(statement.id) ?? [];
      const sigsKey = `work_accident_statement_signatures:${statement.id}:csv`;
      if (sigs.length > 0 && !shouldSkipKey(sigsKey, afterKey)) {
        const sigRows = sigs.map((sig) =>
          statementSignatureColumns.map((column) => cellString(sig[column]))
        );
        files.push(
          csvFile(
            sigsKey,
            paths.file(caseDir, `${statementBase} - dovezi semnături.csv`),
            statementSignatureColumns,
            sigRows,
            exportRow.requestedAt
          )
        );
      }
    }

    for (const evidence of evidenceByCase.get(accident.id) ?? []) {
      if (!evidence.storage_path) continue;
      const key = `work_accident_evidence_files:${evidence.id}`;
      if (shouldSkipKey(key, afterKey)) continue;
      const storagePath = evidence.storage_path;
      const readLimit = boundedReadLimit(evidence.size_bytes, clientFilesBucketMaxBytes);
      files.push({
        key,
        path: paths.file(caseDir, evidence.original_file_name),
        size: evidence.size_bytes,
        maxBytes: readLimit,
        modifiedAt: dateOf(evidence.created_at, exportRow.requestedAt),
        read: () => deps.files.readClientFile(storagePath, readLimit),
      });
    }

    const caseSendings = sendingsByCase.get(accident.id) ?? [];
    const sendingsKey = `work_accident_sendings:${accident.id}:csv`;
    if (caseSendings.length > 0 && !shouldSkipKey(sendingsKey, afterKey)) {
      files.push(
        csvFile(
          sendingsKey,
          paths.file(caseDir, 'Trimiteri.csv'),
          sendingHeaders,
          caseSendings.map((sending) => [
            sending.step,
            sending.sent_on,
            sending.recipient,
            sending.channel,
            sending.registration_number,
            sending.answer,
            sending.answer_note,
            sending.created_at,
          ]),
          exportRow.requestedAt
        )
      );
    }
  }

  return { files, omissions: [], folders };
}
