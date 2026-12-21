import type { RouteHandler } from '@hono/zod-openapi';
import {
  commuteMeansLabels,
  countOf,
  formatTrainingDuration,
  type KnowledgeTest,
  type PortalEmployeeData,
  type PortalTrainingRecord,
  type PortalTrainingRecordsResponse,
  printedDate,
  romanianCalendarDay,
  signerSlotLabels,
  supplementaryTrainingReasonLabels,
  type TrainingDomain,
  trainingDomainLabels,
  trainingDomains,
  trainingPhaseLabels,
  trainingStateLabels,
} from '@ssm-usor/contracts';
import { Zip, ZipPassThrough } from 'fflate';

import { contentDisposition } from '../../lib/content-disposition';
import { type DataClient, everyRow, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { createAdminFileStore } from '../../lib/files';
import {
  createPortalReadClient,
  employeeOfParticipation,
  participationOf,
} from '../../lib/participant';
import { createPdfConverter, pdfUnavailable } from '../../lib/pdf';
import { createSigner } from '../../lib/signer';
import { currentDutiesAcknowledgementScanId } from '../duties-acknowledgements/records';
import { sanitizeFileName, sanitizeFolderName } from '../organization-exports/archive/names';
import {
  type AgreementSignatureEvidenceRow,
  buildAgreementSignatureEvidenceCsv,
  buildTestSheetSignatureEvidenceCsv,
  buildTrainingSignatureEvidenceCsv,
  type TestSheetSignatureEvidenceRow,
  type TrainingSignatureEvidenceRow,
} from '../organization-exports/archive/signature-evidence';
import { type StoredSheet, supabaseSheetStore } from '../signed-sheets/store';
import { currentSheetPdf } from '../signed-sheets/stored';
import { type AgreementRow, employeeSignedAgreement } from '../signing/agreement';
import { renewalOf } from '../signing/agreement-state';
import { employeeTestSheets } from '../test-sheets/test-sheets';
import { accidentDocumentFileName, ownAccidentDocuments } from './accident-documents';
import type { getPortalEmployeeArchiveRoute } from './archive-routes';
import { portalEmployeeData, trainingRecords } from './handlers';

const inBatchSize = 100;
const maxArchiveFileBytes = 25 * 1024 * 1024;
const maxArchiveBytes = 60 * 1024 * 1024;

const archiveTooLarge = () =>
  ApiError.conflict('archive_too_large', 'The archive exceeds its 60 MiB size limit.');

const signerUnavailable = () =>
  new ApiError(
    'service_unavailable',
    'The PDF could not be made. Try again in a moment.',
    undefined,
    'signer_unavailable'
  );

const testFileTitleOf = (domain: TrainingDomain, test: KnowledgeTest) =>
  domain === 'su' && test === 'annual'
    ? 'Testul anual SU'
    : domain === 'su'
      ? 'Testul la angajare SU'
      : 'Testul la angajare SSM';

type TrainingSignatureRow = TrainingSignatureEvidenceRow & {
  id: string;
};

type TestSheetSignatureRow = TestSheetSignatureEvidenceRow & {
  id: string;
  test_sheet_id: string;
};

type ClientFileRow = {
  id: string;
  storage_path: string;
  original_file_name: string;
};

function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]{1,10})$/i.exec(fileName.trim());
  return match ? match[1]!.toLowerCase() : 'pdf';
}

function addUniqueEntry(entries: Map<string, Uint8Array>, path: string, bytes: Uint8Array) {
  if (!entries.has(path)) {
    entries.set(path, bytes);
    return;
  }
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
  const file = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = file.lastIndexOf('.');
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : '';
  for (let index = 2; ; index++) {
    const candidate = `${dir}${stem} (${index})${ext}`;
    if (!entries.has(candidate)) {
      entries.set(candidate, bytes);
      return;
    }
  }
}

function recordSigningLines(record: PortalTrainingRecord): string[] {
  if (record.source === 'paper') {
    return ['  Semnături: Transcrisă de pe fișă. Semnată pe hârtie.'];
  }
  const groups = new Map<string, { day: string | null; roles: string[] }>();
  for (const slot of record.slots) {
    if (slot.state !== 'signed' && slot.state !== 'paper') continue;
    const day =
      slot.state === 'signed' && slot.signedAt ? romanianCalendarDay(slot.signedAt) : null;
    const key = day ?? 'paper';
    const existing = groups.get(key) ?? { day, roles: [] };
    existing.roles.push(signerSlotLabels[slot.slot].toLocaleLowerCase('ro'));
    groups.set(key, existing);
  }
  if (groups.size === 0) return [];
  return [...groups.values()].map((group) =>
    group.day
      ? `  Semnat electronic pe ${printedDate(group.day)} (${group.roles.join(', ')}).`
      : `  Semnat pe hârtie (${group.roles.join(', ')}).`
  );
}

function buildEmployeeDataText(
  data: PortalEmployeeData,
  records: PortalTrainingRecordsResponse,
  missingFiles: readonly string[]
): Uint8Array {
  const { employee, client, provider, training } = data;
  const birth = [employee.birthDate && printedDate(employee.birthDate), employee.birthPlace]
    .filter(Boolean)
    .join(', ');
  const rh =
    employee.rhFactor === '+' ? 'Rh pozitiv' : employee.rhFactor === '-' ? 'Rh negativ' : null;
  const blood = [employee.bloodGroup, rh].filter(Boolean).join(', ');
  const means = commuteMeansLabels({
    means: employee.commuteMeans,
    other: employee.commuteMeansOther,
  });
  const commuteDuration =
    employee.commuteMinutes === null
      ? 'Necompletat'
      : employee.commuteMinutes === 0
        ? 'Nu faci navetă'
        : countOf(employee.commuteMinutes, 'minut', 'minute');
  const providerLine = provider.phone ? `${provider.name}, ${provider.phone}` : provider.name;

  const lines: string[] = [
    'DATELE MELE',
    `Angajator: ${client.name}`,
    `Serviciu SSM: ${providerLine}`,
    '',
    'La locul de muncă',
    `Nume și prenume: ${employee.lastName} ${employee.firstName}`,
    `Marca: ${employee.employeeNumber ?? 'Necompletat'}`,
    `Post de lucru: ${employee.position}`,
    `Funcția din contract: ${employee.contractTitle}`,
    `Punct de lucru: ${employee.workplace ?? 'Necompletat'}`,
    `Angajat din: ${printedDate(employee.hiredAt)}`,
    '',
    'Date personale',
    `Data și locul nașterii: ${birth || 'Necompletat'}`,
    `Domiciliu: ${employee.homeAddress ?? 'Necompletat'}`,
  ];
  if (employee.residenceAddress) {
    lines.push(`Adresa unde locuiești: ${employee.residenceAddress}`);
  }
  lines.push(
    `Grupa sanguină: ${blood || 'Necompletat'}`,
    `Studii: ${employee.education ?? 'Necompletat'}`,
    `Calificare: ${employee.qualification ?? 'Necompletat'}`,
    `Autorizații: ${employee.authorizations ?? 'Necompletat'}`,
    '',
    'Traseul de deplasare',
    `Ruta: ${employee.commuteRoute ?? 'Necompletat'}`
  );
  if (means.length > 0) {
    lines.push(`Mijloace de transport: ${means.join(', ')}`);
  }
  lines.push(`Durata: ${commuteDuration}`, '', 'INSTRUIRI');

  for (const domain of trainingDomains) {
    const status = training[domain];
    if (!status.state) continue;
    const due = status.dueOn ? `, termen: ${printedDate(status.dueOn)}` : '';
    lines.push(`${trainingDomainLabels[domain]}: ${trainingStateLabels[status.state]}${due}`);
  }

  lines.push('');
  if (records.items.length === 0) {
    lines.push('Nicio instruire înregistrată încă.');
  } else {
    for (const record of records.items) {
      const phase = record.admission
        ? `${trainingPhaseLabels[record.phase]}, admis la lucru`
        : trainingPhaseLabels[record.phase];
      lines.push(
        `- ${printedDate(record.heldOn)} | ${trainingDomainLabels[record.domain]} | ${phase}`
      );
      if (record.supplementaryReason) {
        lines.push(`  Motiv: ${supplementaryTrainingReasonLabels[record.supplementaryReason]}`);
      }
      lines.push(`  Material predat: ${record.material ?? 'Necompletat pe fișă'}`);
      const trainer =
        record.trainer.name === null
          ? record.trainer.jobTitle
            ? `nume neînscris pe fișă, ${record.trainer.jobTitle}`
            : 'nume neînscris pe fișă'
          : record.trainer.jobTitle
            ? `${record.trainer.name}, ${record.trainer.jobTitle}`
            : record.trainer.name;
      const duration =
        record.durationMinutes === null
          ? 'Durata necompletată pe fișă'
          : record.durationMinutes < 60
            ? countOf(record.durationMinutes, 'minut', 'minute')
            : formatTrainingDuration(record.durationMinutes);
      lines.push(`  Instructor: ${trainer}. ${duration}.`);
      if (record.verifier) {
        lines.push(`  Verificator: ${record.verifier.name}, ${record.verifier.jobTitle}`);
      }
      if (record.admission) {
        const admitter = record.admission.jobTitle
          ? `${record.admission.name}, ${record.admission.jobTitle}`
          : record.admission.name;
        lines.push(`  Admis la lucru: ${printedDate(record.admission.admittedOn)} (${admitter})`);
      }
      lines.push(...recordSigningLines(record));
    }
  }

  if (missingFiles.length > 0) {
    lines.push('', `Lipsesc din arhivă: ${missingFiles.join(', ')}`);
  }

  return new TextEncoder().encode(`${lines.join('\r\n')}\r\n`);
}

function agreementArchiveSource(agreement: AgreementRow | null) {
  if (!agreement) return null;
  // Require an actual electronic signature: a withdrawn row can still keep an unsigned storage_path.
  if (
    agreement.storage_path &&
    (agreement.state === 'signed_electronically' || agreement.employee_signed_at !== null)
  ) {
    return { kind: 'electronic' as const, storagePath: agreement.storage_path };
  }
  // Only signed_on_paper guarantees client_file_id is the signed addendum scan; withdrawn and
  // in_contract rows may carry a different file (such as an employment contract).
  if (agreement.client_file_id && agreement.state === 'signed_on_paper') {
    return { kind: 'scan' as const, clientFileId: agreement.client_file_id };
  }
  const renewal = renewalOf(agreement);
  if (renewal?.storage_path) {
    return { kind: 'electronic' as const, storagePath: renewal.storage_path };
  }
  return null;
}

async function inBatches<T>(
  ids: readonly string[],
  fetchPage: (
    batch: string[],
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  context: string
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; start < ids.length; start += inBatchSize) {
    const batch = ids.slice(start, start + inBatchSize);
    rows.push(...(await everyRow((from, to) => fetchPage(batch, from, to), context)));
  }
  return rows;
}

const bySignedAtThenId = (
  a: { signed_at: string; id: string },
  b: { signed_at: string; id: string }
) => a.signed_at.localeCompare(b.signed_at) || a.id.localeCompare(b.id);

async function readTrainingSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string },
  sheets: StoredSheet[]
): Promise<{
  recordIdsBySheet: Map<string, Set<string>>;
  liveRecordIdsBySheet: Map<string, Set<string>>;
  signatures: TrainingSignatureRow[];
}> {
  const recordIdsBySheet = new Map<string, Set<string>>();
  // A corrected training can move to another sheet; the voided row it leaves behind still names
  // it, and must not make the old sheet look signed.
  const liveRecordIdsBySheet = new Map<string, Set<string>>();
  if (sheets.length === 0) return { recordIdsBySheet, liveRecordIdsBySheet, signatures: [] };
  const sheetRows = await inBatches(
    sheets.map((sheet) => sheet.id),
    (batch, from, to) =>
      db
        .from('signed_sheet_rows')
        .select('id, signed_sheet_id, training_record_id, voided_at')
        .in('signed_sheet_id', batch)
        .eq('client_id', ids.clientId)
        .order('id')
        .range(from, to),
    'portal archive sheet rows'
  );
  const allRecordIds = new Set<string>();
  for (const row of sheetRows) {
    if (!row.training_record_id) continue;
    allRecordIds.add(row.training_record_id);
    for (const map of row.voided_at === null
      ? [recordIdsBySheet, liveRecordIdsBySheet]
      : [recordIdsBySheet]) {
      const set = map.get(row.signed_sheet_id) ?? new Set<string>();
      set.add(row.training_record_id);
      map.set(row.signed_sheet_id, set);
    }
  }
  if (allRecordIds.size === 0) return { recordIdsBySheet, liveRecordIdsBySheet, signatures: [] };
  const signatures = await inBatches<TrainingSignatureRow>(
    [...allRecordIds],
    (batch, from, to) =>
      db
        .from('training_signatures')
        .select(
          'id, training_record_id, slot, method, signer_account_id, signer_name, signer_job_title, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id, voided_at, void_reason'
        )
        .in('training_record_id', batch)
        .eq('client_id', ids.clientId)
        .eq('organization_id', ids.organizationId)
        .order('signed_at')
        .order('id')
        .range(from, to) as PromiseLike<{ data: TrainingSignatureRow[] | null; error: unknown }>,
    'portal archive training evidence'
  );
  signatures.sort(bySignedAtThenId);
  return { recordIdsBySheet, liveRecordIdsBySheet, signatures };
}

async function readAgreementSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string; employeeId: string }
): Promise<AgreementSignatureEvidenceRow[]> {
  return everyRow<AgreementSignatureEvidenceRow>(
    (from, to) =>
      db
        .from('agreement_signatures')
        .select(
          'party, text_version, signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id'
        )
        .eq('organization_id', ids.organizationId)
        .eq('client_id', ids.clientId)
        .eq('employee_id', ids.employeeId)
        .order('signed_at')
        .order('id')
        .range(from, to) as PromiseLike<{
        data: AgreementSignatureEvidenceRow[] | null;
        error: unknown;
      }>,
    'portal archive agreement evidence'
  );
}

async function readTestSheetSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string },
  testSheetIds: string[]
): Promise<TestSheetSignatureRow[]> {
  if (testSheetIds.length === 0) return [];
  const signatures = await inBatches<TestSheetSignatureRow>(
    testSheetIds,
    (batch, from, to) =>
      db
        .from('test_sheet_signatures')
        .select(
          'id, test_sheet_id, slot, method, signer_account_id, signer_name, signer_job_title, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id'
        )
        .in('test_sheet_id', batch)
        .eq('client_id', ids.clientId)
        .eq('organization_id', ids.organizationId)
        .order('signed_at')
        .order('id')
        .range(from, to) as PromiseLike<{ data: TestSheetSignatureRow[] | null; error: unknown }>,
    'portal archive test sheet evidence'
  );
  signatures.sort(bySignedAtThenId);
  return signatures;
}

async function readClientFiles(
  db: DataClient,
  ids: { organizationId: string; clientId: string; employeeId: string },
  fileIds: string[]
): Promise<Map<string, ClientFileRow>> {
  const uniqueIds = [...new Set(fileIds)];
  if (uniqueIds.length === 0) return new Map();
  // Scope to this employee and exclude imported files/pages so a mislinked FK never leaks them.
  const { data, error } = await db
    .from('client_files')
    .select('id, storage_path, original_file_name')
    .in('id', uniqueIds)
    .eq('client_id', ids.clientId)
    .eq('organization_id', ids.organizationId)
    .eq('employee_id', ids.employeeId)
    .is('import_id', null)
    .is('import_file_id', null)
    .is('import_page', null);
  if (error) throw fromDatabaseError(error, 'portal archive scan files');
  return new Map((data as ClientFileRow[]).map((row) => [row.id, row]));
}

function sheetEntryPath(domain: TrainingDomain, sheet: StoredSheet, totalInDomain: number) {
  const label = trainingDomainLabels[domain];
  const fileName =
    totalInDomain === 1 ? `Fișa ${label}.pdf` : `Fișa ${label} - ${sheet.sequence}.pdf`;
  return `Instruiri ${label}/${fileName}`;
}

// Stream stored entries one by one and drop each input buffer once pushed so peak memory stays
// within the input budget instead of doubling it for a contiguous zipSync output buffer.
function streamZip(entries: Map<string, Uint8Array>): ReadableStream<Uint8Array> {
  const names = [...entries.keys()];
  let index = 0;
  let zip: Zip | null = null;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      zip = new Zip((error, data, final) => {
        if (error) {
          controller.error(error);
          return;
        }
        if (data.length > 0) controller.enqueue(data);
        if (final) controller.close();
      });
    },
    pull() {
      if (!zip) return;
      if (index < names.length) {
        const name = names[index++]!;
        const bytes = entries.get(name)!;
        entries.delete(name);
        const entry = new ZipPassThrough(name);
        zip.add(entry);
        entry.push(bytes, true);
      } else {
        zip.end();
        zip = null;
      }
    },
    cancel() {
      entries.clear();
      zip = null;
    },
  });
}

export const getPortalEmployeeArchive: RouteHandler<
  typeof getPortalEmployeeArchiveRoute,
  ApiEnv
> = async (c) => {
  const { participantId } = c.req.valid('param');
  const participation = participationOf(c, participantId);
  const { clientId, employeeId } = employeeOfParticipation(participation);
  const { organizationId } = participation;
  const userAccountId = c.get('user').id;
  const db = createPortalReadClient(c);
  const files = createAdminFileStore(c);
  const sheetStore = supabaseSheetStore(db);

  const [
    data,
    records,
    candidateSsmSheets,
    candidateSuSheets,
    agreement,
    dutiesFileId,
    rawTestSheets,
    accidentDocuments,
  ] = await Promise.all([
    portalEmployeeData(db, participation),
    trainingRecords(db, { clientId, employeeId, organizationId }),
    sheetStore.sheets(employeeId, 'ssm', clientId, organizationId),
    sheetStore.sheets(employeeId, 'su', clientId, organizationId),
    employeeSignedAgreement(db, { organizationId, clientId, employeeId }),
    currentDutiesAcknowledgementScanId(db, { organizationId, clientId, employeeId }),
    employeeTestSheets(db, { organizationId, clientId, employeeId }),
    ownAccidentDocuments(c, participation),
  ]);

  const candidateSheetsByDomain: Record<TrainingDomain, StoredSheet[]> = {
    ssm: candidateSsmSheets,
    su: candidateSuSheets,
  };
  const allCandidateSheets = [...candidateSsmSheets, ...candidateSuSheets];
  const agreementSource = agreementArchiveSource(agreement);
  const scanIds = [
    ...(agreementSource?.kind === 'scan' ? [agreementSource.clientFileId] : []),
    ...(dutiesFileId ? [dutiesFileId] : []),
  ];

  const [trainingEvidence, agreementSignatures, testSheetSignatures, scanFiles] = await Promise.all(
    [
      readTrainingSignatures(db, { organizationId, clientId }, allCandidateSheets),
      agreementSource?.kind === 'electronic'
        ? readAgreementSignatures(db, { organizationId, clientId, employeeId })
        : Promise.resolve<AgreementSignatureEvidenceRow[]>([]),
      readTestSheetSignatures(
        db,
        { organizationId, clientId },
        rawTestSheets.map((sheet) => sheet.id)
      ),
      readClientFiles(db, { organizationId, clientId, employeeId }, scanIds),
    ]
  );

  const liveElectronicRecordIds = new Set(
    trainingEvidence.signatures
      .filter((row) => row.method === 'electronic' && row.voided_at === null)
      .map((row) => row.training_record_id)
  );
  const isSignedSheet = (sheet: StoredSheet) => {
    if (sheet.certifiedAt === null) return false;
    for (const recordId of trainingEvidence.liveRecordIdsBySheet.get(sheet.id) ?? []) {
      if (liveElectronicRecordIds.has(recordId)) return true;
    }
    return false;
  };
  const sheetsByDomain: Record<TrainingDomain, StoredSheet[]> = {
    ssm: candidateSheetsByDomain.ssm.filter(isSignedSheet),
    su: candidateSheetsByDomain.su.filter(isSignedSheet),
  };

  const signaturesByTestSheet = new Map<string, TestSheetSignatureRow[]>();
  for (const signature of testSheetSignatures) {
    const list = signaturesByTestSheet.get(signature.test_sheet_id) ?? [];
    list.push(signature);
    signaturesByTestSheet.set(signature.test_sheet_id, list);
  }
  const testSheets = rawTestSheets.filter((sheet) =>
    (signaturesByTestSheet.get(sheet.id) ?? []).some((sig) => sig.method === 'electronic')
  );

  let committedBytes = 0;
  function chargeBytes(length: number) {
    committedBytes += length;
    if (committedBytes > maxArchiveBytes) throw archiveTooLarge();
  }

  async function readBounded(
    read: (maxBytes: number) => Promise<Uint8Array>
  ): Promise<Uint8Array | null> {
    const remaining = maxArchiveBytes - committedBytes;
    if (remaining < 1) throw archiveTooLarge();
    const limit = Math.min(maxArchiveFileBytes, remaining);
    try {
      const bytes = await read(limit);
      if (bytes.length > limit) throw archiveTooLarge();
      chargeBytes(bytes.length);
      return bytes;
    } catch (error) {
      if (error instanceof ApiError && error.diagnosticCode === 'storage.404') {
        return null;
      }
      if (error instanceof ApiError && error.reason === 'dossier_too_large') {
        throw archiveTooLarge();
      }
      throw error;
    }
  }

  const entries = new Map<string, Uint8Array>();
  const missingFiles: string[] = [];

  // Run multi-sheet stamped copies first so a PDF Worker 503 fails before reading other files.
  const multiSheetDomains = trainingDomains.filter((domain) => sheetsByDomain[domain].length > 1);
  if (multiSheetDomains.length > 0) {
    const pdf = createPdfConverter(c);
    if (!pdf) throw pdfUnavailable();
    const signer = createSigner(c);
    if (!signer) throw signerUnavailable();

    for (const domain of multiSheetDomains) {
      const label = trainingDomainLabels[domain];
      const sheets = sheetsByDomain[domain];
      const bytesByPath = new Map<string, Uint8Array>();
      let vanished = false;
      for (const sheet of sheets) {
        const entryPath = sheetEntryPath(domain, sheet, sheets.length);
        const bytes = await readBounded((limit) => files.readDocument(sheet.storagePath, limit));
        if (bytes) {
          addUniqueEntry(entries, entryPath, bytes);
          bytesByPath.set(sheet.storagePath, bytes);
        } else {
          vanished = true;
          missingFiles.push(entryPath);
        }
      }

      const copyPath = `Instruiri ${label}/Fișa ${label} - copie de citire.pdf`;
      if (vanished) {
        missingFiles.push(copyPath);
        continue;
      }
      const merged = await currentSheetPdf(
        {
          store: { sheets: async () => sheets },
          files: {
            readDocument: async (path) => bytesByPath.get(path)!,
          },
          pdf,
          signer,
        },
        employeeId,
        domain,
        { clientId }
      );
      if (merged?.copy) {
        chargeBytes(merged.pdf.length);
        addUniqueEntry(entries, copyPath, merged.pdf);
      }
    }
  }

  type QueuedRead = {
    entryPath: string;
    read: (maxBytes: number) => Promise<Uint8Array>;
  };
  const queuedReads: QueuedRead[] = [];

  for (const domain of trainingDomains) {
    const sheets = sheetsByDomain[domain];
    if (sheets.length !== 1) continue;
    const sheet = sheets[0]!;
    queuedReads.push({
      entryPath: sheetEntryPath(domain, sheet, 1),
      read: (limit) => files.readDocument(sheet.storagePath, limit),
    });
  }

  if (agreementSource?.kind === 'electronic') {
    queuedReads.push({
      entryPath: 'Act adițional semnare electronică.pdf',
      read: (limit) => files.readDocument(agreementSource.storagePath, limit),
    });
  } else if (agreementSource?.kind === 'scan') {
    const scan = scanFiles.get(agreementSource.clientFileId);
    if (scan) {
      queuedReads.push({
        entryPath: `Act adițional semnare electronică.${extensionOf(scan.original_file_name)}`,
        read: (limit) => files.readClientFile(scan.storage_path, limit),
      });
    } else {
      missingFiles.push('Act adițional semnare electronică');
    }
  }

  if (dutiesFileId) {
    const scan = scanFiles.get(dutiesFileId);
    if (scan) {
      queuedReads.push({
        entryPath: `Fișa atribuții SSM.${extensionOf(scan.original_file_name)}`,
        read: (limit) => files.readClientFile(scan.storage_path, limit),
      });
    } else {
      missingFiles.push('Fișa atribuții SSM');
    }
  }

  const usedTestNames = new Set<string>();
  const testEntries = testSheets.map((sheet) => {
    const pdfName = sanitizeFileName(
      `${testFileTitleOf(sheet.test_results.domain, sheet.test_results.test)} - ${printedDate(sheet.test_results.taken_on)}.pdf`,
      { parentPath: 'Teste', used: usedTestNames }
    );
    usedTestNames.add(pdfName.toLowerCase());
    return { sheet, basePath: `Teste/${pdfName.slice(0, -4)}` };
  });
  for (const { sheet, basePath } of testEntries) {
    queuedReads.push({
      entryPath: `${basePath}.pdf`,
      read: (limit) => files.readDocument(sheet.storage_path, limit),
    });
  }

  for (const document of accidentDocuments) {
    const { bucket, path } = document.file;
    const name = sanitizeFileName(accidentDocumentFileName(document), {
      parentPath: 'Accident de muncă',
    });
    queuedReads.push({
      entryPath: `Accident de muncă/${name}`,
      read: (limit) =>
        bucket === 'statements'
          ? files.readWorkAccidentStatement(path, limit)
          : bucket === 'documents'
            ? files.readDocument(path, limit)
            : files.readClientFile(path, limit),
    });
  }

  for (const item of queuedReads) {
    const bytes = await readBounded(item.read);
    if (bytes) {
      addUniqueEntry(entries, item.entryPath, bytes);
    } else {
      missingFiles.push(item.entryPath);
    }
  }

  const redaction = { redactOtherSignersForAccountId: userAccountId };
  const recordsById = new Map(records.items.map((record) => [record.id, record]));
  for (const domain of trainingDomains) {
    const label = trainingDomainLabels[domain];
    const sheets = sheetsByDomain[domain];
    if (sheets.length === 0) continue;
    const domainRecordIds = new Set<string>();
    for (const sheet of sheets) {
      for (const recordId of trainingEvidence.recordIdsBySheet.get(sheet.id) ?? []) {
        domainRecordIds.add(recordId);
      }
    }
    const domainSignatures = trainingEvidence.signatures.filter((row) =>
      domainRecordIds.has(row.training_record_id)
    );
    if (domainSignatures.length > 0) {
      const csv = buildTrainingSignatureEvidenceCsv(domainSignatures, recordsById, redaction);
      chargeBytes(csv.length);
      addUniqueEntry(entries, `Instruiri ${label}/Dovezi semnături ${label}.csv`, csv);
    }
  }

  if (agreementSource?.kind === 'electronic' && agreementSignatures.length > 0) {
    const csv = buildAgreementSignatureEvidenceCsv(agreementSignatures, redaction);
    chargeBytes(csv.length);
    addUniqueEntry(entries, 'Act adițional semnare electronică - dovezi semnături.csv', csv);
  }

  for (const { sheet, basePath } of testEntries) {
    const signatures = signaturesByTestSheet.get(sheet.id);
    if (signatures && signatures.length > 0) {
      const csv = buildTestSheetSignatureEvidenceCsv(signatures, redaction);
      chargeBytes(csv.length);
      addUniqueEntry(entries, `${basePath} - dovezi semnături.csv`, csv);
    }
  }

  const myDataText = buildEmployeeDataText(data, records, missingFiles);
  chargeBytes(myDataText.length);
  addUniqueEntry(entries, 'Datele mele.txt', myDataText);

  const displayName = sanitizeFolderName(`${data.employee.lastName} ${data.employee.firstName}`);
  const fileName = sanitizeFileName(`${displayName} - documente.zip`);

  return c.body(streamZip(entries), 200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': contentDisposition('attachment', fileName),
  });
};
