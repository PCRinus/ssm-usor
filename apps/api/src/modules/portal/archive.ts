import type { RouteHandler } from '@hono/zod-openapi';
import {
  commuteMeansLabels,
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
import { type Zippable, zipSync } from 'fflate';

import { contentDisposition } from '../../lib/content-disposition';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { createAdminFileStore } from '../../lib/files';
import {
  createPortalReadClient,
  employeeOfParticipation,
  participationOf,
} from '../../lib/participant';
import { createPdfConverter } from '../../lib/pdf';
import { createSigner } from '../../lib/signer';
import { currentDutiesAcknowledgementScanId } from '../duties-acknowledgements/records';
import { type StoredSheet, supabaseSheetStore } from '../signed-sheets/store';
import { currentSheetPdf } from '../signed-sheets/stored';
import { type AgreementRow, employeeSignedAgreement } from '../signing/agreement';
import { renewalOf } from '../signing/agreement-state';
import { employeeTestSheets } from '../test-sheets/test-sheets';
import { accidentDocumentFileName, ownAccidentDocuments } from './accident-documents';
import type { getPortalEmployeeArchiveRoute } from './archive-routes';
import { toCsvBytes } from './csv';
import { portalEmployeeData, trainingRecords } from './handlers';

// A Worker opens at most six connections at once and queues the rest.
const parallelReads = 6;

const methodLabels: Record<string, string> = {
  electronic: 'Electronică',
  paper: 'Pe hârtie',
};

const channelLabels: Record<string, string> = {
  email: 'Email',
  sms: 'SMS',
};

const partyLabels: Record<string, string> = {
  employee: 'Lucrător',
  employer: 'Angajator',
};

const testFileTitleOf = (domain: TrainingDomain, test: KnowledgeTest) =>
  domain === 'su' && test === 'annual'
    ? 'Testul anual SU'
    : domain === 'su'
      ? 'Testul la angajare SU'
      : 'Testul la angajare SSM';

const evidenceHeaders = [
  'Canal',
  'Adresă',
  'Cod trimis la',
  'Cod verificat la',
  'Certificat',
  'Amprentă înainte',
  'Amprentă după',
  'Adresă IP',
  'Browser',
  'Sesiune de semnare',
] as const;

type EvidenceFields = {
  signer_account_id: string | null;
  channel: string | null;
  address: string | null;
  code_sent_at: string | null;
  code_verified_at: string | null;
  certificate_serial: string | null;
  digest_before: string | null;
  digest_after: string | null;
  client_ip: unknown;
  user_agent: string | null;
  signing_session_id: string | null;
};

type TrainingSignatureRow = EvidenceFields & {
  training_record_id: string;
  slot: keyof typeof signerSlotLabels;
  method: string;
  signer_name: string;
  signed_at: string;
  voided_at: string | null;
  void_reason: string | null;
};

type AgreementSignatureRow = EvidenceFields & {
  party: string;
  text_version: number;
  signer_name: string;
  signed_at: string;
};

type TestSheetSignatureRow = EvidenceFields & {
  test_sheet_id: string;
  slot: keyof typeof signerSlotLabels;
  method: string;
  signer_name: string;
  signed_at: string;
};

type ClientFileRow = {
  id: string;
  storage_path: string;
  original_file_name: string;
};

function safeName(raw: string): string {
  return Array.from(raw, (ch) => (ch.charCodeAt(0) < 0x20 ? '' : ch))
    .join('')
    .replace(/[–—]/g, '-')
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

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

function ipText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function ownEvidenceCells(row: EvidenceFields, userAccountId: string, isElectronic: boolean) {
  // GDPR art. 15(4): keep full technical evidence only for the employee's own electronic signatures.
  if (!isElectronic || row.signer_account_id !== userAccountId) {
    return Array.from({ length: evidenceHeaders.length }, () => '');
  }
  return [
    row.channel ? (channelLabels[row.channel] ?? row.channel) : '',
    row.address ?? '',
    row.code_sent_at ?? '',
    row.code_verified_at ?? '',
    row.certificate_serial ?? '',
    row.digest_before ?? '',
    row.digest_after ?? '',
    ipText(row.client_ip),
    row.user_agent ?? '',
    row.signing_session_id ?? '',
  ];
}

function trainingEvidenceCsv(
  signatures: TrainingSignatureRow[],
  recordsById: Map<string, PortalTrainingRecord>,
  userAccountId: string
) {
  const headers = [
    'Data instruirii',
    'Tip instruire',
    'Rubrică',
    'Metodă',
    'Semnatar',
    'Semnat la',
    'Anulat la',
    'Motiv anulare',
    ...evidenceHeaders,
  ];
  const rows = signatures.map((row) => {
    const record = recordsById.get(row.training_record_id);
    return [
      record ? printedDate(record.heldOn) : '',
      record ? trainingPhaseLabels[record.phase] : '',
      signerSlotLabels[row.slot] ?? row.slot,
      methodLabels[row.method] ?? row.method,
      row.signer_name,
      row.signed_at,
      row.voided_at ?? '',
      row.void_reason ?? '',
      ...ownEvidenceCells(row, userAccountId, row.method === 'electronic'),
    ];
  });
  return toCsvBytes(headers, rows);
}

function agreementEvidenceCsv(signatures: AgreementSignatureRow[], userAccountId: string) {
  const headers = ['Parte', 'Versiune text', 'Semnatar', 'Semnat la', ...evidenceHeaders];
  const rows = signatures.map((row) => [
    partyLabels[row.party] ?? row.party,
    row.text_version,
    row.signer_name,
    row.signed_at,
    ...ownEvidenceCells(row, userAccountId, true),
  ]);
  return toCsvBytes(headers, rows);
}

function testSheetEvidenceCsv(signatures: TestSheetSignatureRow[], userAccountId: string) {
  const headers = ['Rubrică', 'Metodă', 'Semnatar', 'Semnat la', ...evidenceHeaders];
  const rows = signatures.map((row) => [
    signerSlotLabels[row.slot] ?? row.slot,
    methodLabels[row.method] ?? row.method,
    row.signer_name,
    row.signed_at,
    ...ownEvidenceCells(row, userAccountId, row.method === 'electronic'),
  ]);
  return toCsvBytes(headers, rows);
}

function romanianMinutes(minutes: number): string {
  if (minutes === 1) return '1 minut';
  const mod = minutes % 100;
  if (minutes === 0 || (mod >= 1 && mod <= 19)) return `${minutes} minute`;
  return `${minutes} de minute`;
}

function romanianHours(hours: number): string {
  if (hours === 1) return '1 oră';
  const mod = hours % 100;
  if (hours === 0 || (mod >= 1 && mod <= 19)) return `${hours} ore`;
  return `${hours} de ore`;
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return romanianMinutes(rest);
  if (rest === 0) return romanianHours(hours);
  return `${romanianHours(hours)} și ${romanianMinutes(rest)}`;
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
  records: PortalTrainingRecordsResponse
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
        : romanianMinutes(employee.commuteMinutes);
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
          : formatDuration(record.durationMinutes);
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

  return new TextEncoder().encode(`${lines.join('\r\n')}\r\n`);
}

function agreementArchiveSource(agreement: AgreementRow | null) {
  if (!agreement) return null;
  if (
    agreement.storage_path &&
    (agreement.state === 'signed_electronically' ||
      agreement.state === 'withdrawn' ||
      agreement.employee_signed_at !== null)
  ) {
    return { kind: 'electronic' as const, storagePath: agreement.storage_path };
  }
  if (agreement.client_file_id && agreement.state !== 'generated') {
    return { kind: 'scan' as const, clientFileId: agreement.client_file_id };
  }
  const renewal = renewalOf(agreement);
  if (renewal?.storage_path) {
    return { kind: 'electronic' as const, storagePath: renewal.storage_path };
  }
  return null;
}

async function readTrainingSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string },
  sheets: StoredSheet[]
): Promise<{
  recordIdsBySheet: Map<string, Set<string>>;
  signatures: TrainingSignatureRow[];
}> {
  const recordIdsBySheet = new Map<string, Set<string>>();
  if (sheets.length === 0) return { recordIdsBySheet, signatures: [] };
  const rows = await db
    .from('signed_sheet_rows')
    .select('signed_sheet_id, training_record_id')
    .in(
      'signed_sheet_id',
      sheets.map((sheet) => sheet.id)
    )
    .eq('client_id', ids.clientId);
  if (rows.error) throw fromDatabaseError(rows.error, 'portal archive sheet rows');
  const allRecordIds = new Set<string>();
  for (const row of rows.data) {
    if (!row.training_record_id) continue;
    allRecordIds.add(row.training_record_id);
    const set = recordIdsBySheet.get(row.signed_sheet_id) ?? new Set<string>();
    set.add(row.training_record_id);
    recordIdsBySheet.set(row.signed_sheet_id, set);
  }
  if (allRecordIds.size === 0) return { recordIdsBySheet, signatures: [] };
  const signatures = await db
    .from('training_signatures')
    .select(
      'training_record_id, slot, method, signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id, voided_at, void_reason'
    )
    .in('training_record_id', [...allRecordIds])
    .eq('client_id', ids.clientId)
    .eq('organization_id', ids.organizationId)
    .order('signed_at')
    .order('id');
  if (signatures.error)
    throw fromDatabaseError(signatures.error, 'portal archive training evidence');
  return { recordIdsBySheet, signatures: signatures.data as TrainingSignatureRow[] };
}

async function readAgreementSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string; employeeId: string }
): Promise<AgreementSignatureRow[]> {
  const { data, error } = await db
    .from('agreement_signatures')
    .select(
      'party, text_version, signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id'
    )
    .eq('organization_id', ids.organizationId)
    .eq('client_id', ids.clientId)
    .eq('employee_id', ids.employeeId)
    .order('signed_at')
    .order('id');
  if (error) throw fromDatabaseError(error, 'portal archive agreement evidence');
  return data as AgreementSignatureRow[];
}

async function readTestSheetSignatures(
  db: DataClient,
  ids: { organizationId: string; clientId: string },
  testSheetIds: string[]
): Promise<TestSheetSignatureRow[]> {
  if (testSheetIds.length === 0) return [];
  const { data, error } = await db
    .from('test_sheet_signatures')
    .select(
      'test_sheet_id, slot, method, signer_account_id, signer_name, channel, address, code_sent_at, code_verified_at, signed_at, digest_before, digest_after, certificate_serial, client_ip, user_agent, signing_session_id'
    )
    .in('test_sheet_id', testSheetIds)
    .eq('client_id', ids.clientId)
    .eq('organization_id', ids.organizationId)
    .order('signed_at')
    .order('id');
  if (error) throw fromDatabaseError(error, 'portal archive test sheet evidence');
  return data as TestSheetSignatureRow[];
}

async function readClientFiles(
  db: DataClient,
  ids: { organizationId: string; clientId: string },
  fileIds: string[]
): Promise<Map<string, ClientFileRow>> {
  const uniqueIds = [...new Set(fileIds)];
  if (uniqueIds.length === 0) return new Map();
  const { data, error } = await db
    .from('client_files')
    .select('id, storage_path, original_file_name')
    .in('id', uniqueIds)
    .eq('client_id', ids.clientId)
    .eq('organization_id', ids.organizationId);
  if (error) throw fromDatabaseError(error, 'portal archive scan files');
  return new Map((data as ClientFileRow[]).map((row) => [row.id, row]));
}

async function readAll<T>(reads: (() => Promise<T>)[]) {
  const contents: T[] = [];
  let next = 0;
  async function worker() {
    while (next < reads.length) {
      const index = next++;
      contents[index] = await reads[index]!();
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallelReads, reads.length) }, worker));
  return contents;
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
    ssmSheets,
    suSheets,
    agreement,
    dutiesFileId,
    testSheets,
    accidentDocuments,
  ] = await Promise.all([
    portalEmployeeData(db, participation),
    trainingRecords(db, { clientId, employeeId }),
    sheetStore.sheets(employeeId, 'ssm', clientId),
    sheetStore.sheets(employeeId, 'su', clientId),
    employeeSignedAgreement(db, { organizationId, clientId, employeeId }),
    currentDutiesAcknowledgementScanId(db, { organizationId, clientId, employeeId }),
    employeeTestSheets(db, { organizationId, clientId, employeeId }),
    ownAccidentDocuments(c, participation),
  ]);

  const sheetsByDomain: Record<TrainingDomain, StoredSheet[]> = {
    ssm: ssmSheets,
    su: suSheets,
  };
  const allSheets = [...ssmSheets, ...suSheets];
  const agreementSource = agreementArchiveSource(agreement);
  const scanIds = [
    ...(agreementSource?.kind === 'scan' ? [agreementSource.clientFileId] : []),
    ...(dutiesFileId ? [dutiesFileId] : []),
  ];

  const [trainingEvidence, agreementSignatures, testSheetSignatures, scanFiles] = await Promise.all(
    [
      readTrainingSignatures(db, { organizationId, clientId }, allSheets),
      agreementSource?.kind === 'electronic'
        ? readAgreementSignatures(db, { organizationId, clientId, employeeId })
        : Promise.resolve<AgreementSignatureRow[]>([]),
      readTestSheetSignatures(
        db,
        { organizationId, clientId },
        testSheets.map((sheet) => sheet.id)
      ),
      readClientFiles(db, { organizationId, clientId }, scanIds),
    ]
  );

  type QueuedRead = {
    entryPath: string;
    sheetStoragePath?: string;
    read: () => Promise<Uint8Array>;
  };
  const queuedReads: QueuedRead[] = [];

  for (const domain of trainingDomains) {
    const label = trainingDomainLabels[domain];
    const sheets = sheetsByDomain[domain];
    for (const sheet of sheets) {
      const fileName =
        sheets.length === 1 ? `Fișa ${label}.pdf` : `Fișa ${label} - ${sheet.sequence}.pdf`;
      queuedReads.push({
        entryPath: `Instruiri ${label}/${fileName}`,
        sheetStoragePath: sheet.storagePath,
        read: () => files.readDocument(sheet.storagePath),
      });
    }
  }

  if (agreementSource?.kind === 'electronic') {
    queuedReads.push({
      entryPath: 'Act adițional semnare electronică.pdf',
      read: () => files.readDocument(agreementSource.storagePath),
    });
  } else if (agreementSource?.kind === 'scan') {
    const scan = scanFiles.get(agreementSource.clientFileId);
    if (scan) {
      queuedReads.push({
        entryPath: `Act adițional semnare electronică.${extensionOf(scan.original_file_name)}`,
        read: () => files.readClientFile(scan.storage_path),
      });
    }
  }

  if (dutiesFileId) {
    const scan = scanFiles.get(dutiesFileId);
    if (scan) {
      queuedReads.push({
        entryPath: `Fișa atribuții SSM.${extensionOf(scan.original_file_name)}`,
        read: () => files.readClientFile(scan.storage_path),
      });
    }
  }

  const seenTestPaths = new Set<string>();
  const testEntries = testSheets.map((sheet) => {
    const base = `Teste/${safeName(
      `${testFileTitleOf(sheet.test_results.domain, sheet.test_results.test)} - ${printedDate(sheet.test_results.taken_on)}`
    )}`;
    let basePath = base;
    for (let index = 2; seenTestPaths.has(basePath); index++) {
      basePath = `${base} (${index})`;
    }
    seenTestPaths.add(basePath);
    return { sheet, basePath };
  });
  for (const { sheet, basePath } of testEntries) {
    queuedReads.push({
      entryPath: `${basePath}.pdf`,
      read: () => files.readDocument(sheet.storage_path),
    });
  }

  for (const document of accidentDocuments) {
    const { bucket, path } = document.file;
    queuedReads.push({
      entryPath: `Accident de muncă/${safeName(accidentDocumentFileName(document))}`,
      read: () =>
        bucket === 'statements'
          ? files.readStatementObject(path)
          : bucket === 'documents'
            ? files.readDocument(path)
            : files.readClientFile(path),
    });
  }

  const readBytes = await readAll(queuedReads.map((item) => item.read));

  const entries = new Map<string, Uint8Array>();
  addUniqueEntry(entries, 'Datele mele.txt', buildEmployeeDataText(data, records));

  const sheetBytesByPath = new Map<string, Uint8Array>();
  queuedReads.forEach((item, index) => {
    const bytes = readBytes[index]!;
    addUniqueEntry(entries, item.entryPath, bytes);
    if (item.sheetStoragePath) sheetBytesByPath.set(item.sheetStoragePath, bytes);
  });

  const recordsById = new Map(records.items.map((record) => [record.id, record]));
  const pdf = createPdfConverter(c);
  const signer = createSigner(c);

  for (const domain of trainingDomains) {
    const label = trainingDomainLabels[domain];
    const sheets = sheetsByDomain[domain];
    if (sheets.length === 0) continue;

    if (sheets.length > 1) {
      const merged = await currentSheetPdf(
        {
          store: { sheets: async () => sheets },
          files: {
            readDocument: async (path) => sheetBytesByPath.get(path) ?? files.readDocument(path),
          },
          pdf,
          signer,
        },
        employeeId,
        domain,
        { clientId }
      );
      if (merged?.copy) {
        addUniqueEntry(
          entries,
          `Instruiri ${label}/Fișa ${label} - copie de citire.pdf`,
          merged.pdf
        );
      }
    }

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
      addUniqueEntry(
        entries,
        `Instruiri ${label}/Dovezi semnături ${label}.csv`,
        trainingEvidenceCsv(domainSignatures, recordsById, userAccountId)
      );
    }
  }

  if (agreementSource?.kind === 'electronic' && agreementSignatures.length > 0) {
    addUniqueEntry(
      entries,
      'Act adițional semnare electronică - dovezi semnături.csv',
      agreementEvidenceCsv(agreementSignatures, userAccountId)
    );
  }

  const signaturesByTestSheet = new Map<string, TestSheetSignatureRow[]>();
  for (const signature of testSheetSignatures) {
    const list = signaturesByTestSheet.get(signature.test_sheet_id) ?? [];
    list.push(signature);
    signaturesByTestSheet.set(signature.test_sheet_id, list);
  }
  for (const { sheet, basePath } of testEntries) {
    const signatures = signaturesByTestSheet.get(sheet.id);
    if (signatures && signatures.length > 0) {
      addUniqueEntry(
        entries,
        `${basePath} - dovezi semnături.csv`,
        testSheetEvidenceCsv(signatures, userAccountId)
      );
    }
  }

  // Stored, not deflated: PDFs and scans are compressed already.
  const zippable: Zippable = Object.fromEntries(
    [...entries.entries()].map(([name, bytes]) => [name, [bytes, { level: 0 }]])
  );
  const zipBytes = zipSync(zippable);
  const displayName =
    safeName(`${data.employee.lastName} ${data.employee.firstName}`) || 'Documente';
  const fileName = `${displayName} - documente.zip`;

  return c.body(new Uint8Array(zipBytes), 200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': contentDisposition('attachment', fileName),
  });
};
