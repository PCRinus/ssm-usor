import {
  type GenerateWorkAccidentDocumentRequest,
  hasWorkAccidentDossier,
  type StatementSigningParty,
  type WorkAccidentDocumentTypeKey,
  type WorkAccidentDocumentWarning,
  workAccidentDossierEntrySectionSchema as dossierSectionSchema,
  workAccidentDossierEvidenceSectionSchema,
  type WorkAccidentDossierItem,
  type WorkAccidentRoute,
} from '@ssm-usor/contracts';
import type { WorkAccidentDocumentContext } from '@ssm-usor/document-engine';
import type { PDFDocument } from 'pdf-lib';

import type { Json } from '../../database.types';
import type { DataClient } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { isPdf, type PdfConverter } from '../../lib/pdf';
import { draftOf, issuedOf } from '../documents/rows';
import { type CaseDetailRow, type EvidenceRow, findWorkAccident } from './cases';
import {
  loadWorkAccidentDocumentContext,
  readAccidentStatements,
  type Statement,
} from './document-context';
import {
  assertCaseDocumentsWritable,
  type CaseDocumentScope,
  mergeCaseTemplate,
  readCaseDocuments,
  saveGeneratedCaseRevision,
} from './documents';
import {
  dossierNote,
  DossierPdfWriter,
  dossierTooLarge,
  imageNote,
  maxDossierBytes,
  maxDossierEntries,
  maxDossierPages,
  readDossierPdf,
} from './dossier-pdf';
import { evidenceUnavailable, invalidStep, workAccidentDatabaseError } from './errors';

type Section =
  | 'b'
  | 'c'
  | 'd'
  | 'e'
  | 'f'
  | 'g'
  | 'h'
  | 'i'
  | 'j'
  | 'k'
  | 'l'
  | 'm'
  | 'n'
  | 'o'
  | 'p'
  | 'q'
  | 'r';
const documentSections: Partial<Record<string, Section>> = {
  accident_investigation_report: 'b',
  accident_scene_note: 'c',
  accident_communication: 'g',
  accident_commission_appointment: 'g',
  accident_scene_changes: 'r',
  work_accident_fiam: 'r',
  work_accident_fiam_annex: 'r',
};

const caseRoute = (
  accident: Pick<CaseDetailRow, 'route_override' | 'suggested_route'>
): WorkAccidentRoute => accident.route_override ?? accident.suggested_route;

export const caseHasDossier = (
  accident: Pick<CaseDetailRow, 'route_override' | 'suggested_route' | 'minor_dossier_requested'>
) =>
  hasWorkAccidentDossier({
    route: caseRoute(accident),
    minorDossierRequested: accident.minor_dossier_requested,
  });

function dossierDocumentSection(route: WorkAccidentRoute, typeKey: string): Section | undefined {
  if (route === 'minor') return typeKey === 'accident_communication' ? 'g' : undefined;
  if (route === 'commission') return documentSections[typeKey];
  return undefined;
}

export type DossierEntry = {
  id: string;
  section: Section;
  title: string;
  annexKey?: string;
  read?: (budget: DossierBudget) => AsyncIterable<PDFDocument>;
};

type RenderedEntry = Omit<DossierEntry, 'read'> & { annex: string | null; pages: number };
type DossierPdf = Pick<PdfConverter, 'convertDocx' | 'mergePdfs'>;

export class DossierBudget {
  private bytes = 0;
  private pages = 0;

  constructor(readonly converter: DossierPdf) {}

  get remaining() {
    return maxDossierBytes - this.bytes;
  }

  async read(read: (maxBytes: number) => Promise<Uint8Array>) {
    if (this.remaining < 1) throw dossierTooLarge();
    const bytes = await read(maxDossierBytes);
    if (bytes.length > maxDossierBytes) throw dossierTooLarge();
    return bytes;
  }

  async pdf(bytes: Uint8Array) {
    this.bytes += bytes.length;
    if (this.remaining < 0) throw dossierTooLarge();
    const pdf = await readDossierPdf(bytes);
    this.pages += pdf.getPageCount();
    if (this.pages > maxDossierPages) throw dossierTooLarge();
    return pdf;
  }

  async flatten(bytes: Uint8Array) {
    if (!isPdf(bytes)) await readDossierPdf(bytes);
    return this.pdf(await this.converter.mergePdfs([bytes]));
  }

  async note(title: string, lines: string[]) {
    return this.docx(dossierNote(title, lines));
  }

  async docx(bytes: Uint8Array) {
    return this.pdf(await this.converter.convertDocx(bytes));
  }
}

export function orderedDossierEntries(entries: DossierEntry[]) {
  return [...entries].sort((a, b) => a.section.localeCompare(b.section));
}

function caseEvidence(
  accident: CaseDetailRow,
  overrides: GenerateWorkAccidentDocumentRequest['dossierEvidence']
) {
  const available = accident.work_accident_evidence_files.filter(
    (file) => file.ready_at && !file.deleting_at
  );
  if (overrides?.some(({ fileId }) => !available.some((file) => file.id === fileId)))
    throw evidenceUnavailable();
  const sections = new Map(overrides?.map(({ fileId, section }) => [fileId, section]));
  const replacedIds = new Set(available.map((file) => file.replaces_id));
  const allFiles = new Map(accident.work_accident_evidence_files.map((file) => [file.id, file]));
  function originalId(file: EvidenceRow) {
    if (replacedIds.has(file.id)) return file.id;
    let original = file;
    while (original.replaces_id) {
      const earlier = allFiles.get(original.replaces_id);
      if (!earlier) return original.replaces_id;
      original = earlier;
    }
    return original.id;
  }
  const route = caseRoute(accident);
  const minorReport =
    route === 'minor'
      ? available
          .filter((file) => file.purpose === 'minor_report' && !replacedIds.has(file.id))
          .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))[0]
      : undefined;
  return available
    .filter((file) =>
      route === 'minor' && file.purpose === 'minor_report'
        ? file === minorReport
        : !replacedIds.has(file.id) || sections.has(file.id)
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((file) => ({
      file,
      annexKey: originalId(file),
      section:
        route === 'minor' && file.purpose === 'minor_report'
          ? ('b' as const)
          : (sections.get(file.id) ??
            workAccidentDossierEvidenceSectionSchema.safeParse(file.dossier_section).data ??
            (file.mime_type.startsWith('image/') ? ('d' as const) : ('g' as const))),
    }));
}

export async function* evidencePdfs(
  files: Pick<FileStore, 'readClientFile'>,
  file: EvidenceRow,
  budget: DossierBudget
) {
  if (!file.storage_path) throw evidenceUnavailable();
  if (file.size_bytes > maxDossierBytes) throw dossierTooLarge();
  if (file.mime_type === 'image/png' || file.mime_type === 'image/jpeg') {
    const extension = file.mime_type === 'image/png' ? 'png' : 'jpg';
    const bytes = await budget.read((limit) => files.readClientFile(file.storage_path!, limit));
    const docx = await imageNote(bytes, extension, file.original_file_name, file.explanation);
    yield await budget.docx(docx);
    return;
  }
  if (
    file.mime_type !== 'application/pdf' &&
    !file.mime_type.endsWith('wordprocessingml.document')
  ) {
    throw ApiError.conflict(
      'dossier_unsupported_evidence',
      'Use a PDF or image copy of this evidence in the dossier.'
    );
  }
  yield await budget.note(file.original_file_name, [file.explanation]);
  const bytes = await budget.read((limit) => files.readClientFile(file.storage_path!, limit));
  yield file.mime_type === 'application/pdf'
    ? await budget.flatten(bytes)
    : await budget.docx(bytes);
}

function statementName(accident: CaseDetailRow, statement: Statement) {
  const worker = accident.work_accident_statements.find(
    (row) => row.id === statement.id
  )?.employees;
  return statement.outside_name ?? (worker ? `${worker.first_name} ${worker.last_name}` : '');
}

type SignatureDetails = {
  party: StatementSigningParty;
  signerName: string;
  channel: 'sms' | 'email';
  signedAt: string;
  certificateSerial: string;
  storagePath: string;
  digestAfter: string;
  attestedOriginalPath: string | null;
  attestedOriginalDigest: string | null;
};

export async function loadStatementSignatureDetails(
  db: DataClient,
  statementId: string
): Promise<SignatureDetails[]> {
  const { data, error } = await db
    .from('work_accident_statement_signatures')
    .select(
      'party, signer_name, channel, signed_at, certificate_serial, storage_path, digest_after, attested_original_path, attested_original_digest'
    )
    .eq('statement_id', statementId)
    .order('signed_at')
    .order('id');
  if (error) throw workAccidentDatabaseError(error, 'read statement signatures');
  return data.map((row) => ({
    party:
      row.party === 'declarant'
        ? 'declarant'
        : row.party === 'statement_taker'
          ? 'statement_taker'
          : 'commission_member',
    signerName: row.signer_name,
    channel: row.channel === 'sms' ? 'sms' : 'email',
    signedAt: row.signed_at,
    certificateSerial: row.certificate_serial,
    storagePath: row.storage_path,
    digestAfter: row.digest_after,
    attestedOriginalPath: row.attested_original_path,
    attestedOriginalDigest: row.attested_original_digest,
  }));
}

const signatureTime = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  dateStyle: 'short',
  timeStyle: 'medium',
});

const filedStatement = (statement: Statement) =>
  statement.state !== 'voided' && statement.role !== 'medical_declaration';

const statementSection = (statement: Statement): Section =>
  statement.role === 'victim' ? 'e' : 'f';

const statementTitle = (accident: CaseDetailRow, statement: Statement) =>
  ['Declarație', statementName(accident, statement)].filter(Boolean).join(' – ');

const statementIncomplete = () =>
  ApiError.conflict(
    'dossier_statement_incomplete',
    'A filed statement lacks its original or certified copy.'
  );

function statementEntries(scope: CaseDocumentScope, statements: Statement[]): DossierEntry[] {
  return statements
    .filter((statement) => filedStatement(statement) && statement.state === 'in_dossier')
    .map((statement) => {
      const title = statementTitle(scope.accident, statement);
      const original = statement.signed_pdf_path ?? statement.paper_original_path;
      return {
        id: statement.id,
        section: statementSection(statement),
        title,
        async *read(budget) {
          const read = (path: string) =>
            budget.read((limit) => scope.files.readWorkAccidentStatement(path, limit));
          if (!original || !statement.typed_copy_path) throw statementIncomplete();
          const signatures = await loadStatementSignatureDetails(scope.db, statement.id);
          const signed = new Map(
            signatures.map((signature) => [signature.storagePath, signature.digestAfter])
          );
          for (const signature of signatures) {
            if (signature.attestedOriginalPath && signature.attestedOriginalDigest) {
              signed.set(signature.attestedOriginalPath, signature.attestedOriginalDigest);
            }
          }
          const hashes: string[] = [];
          const digestOf = async (path: string, bytes: Uint8Array, label: string) => {
            const expected = signed.get(path);
            if (!expected) return;
            const digest = await sha256(bytes);
            if (digest !== expected)
              throw new ApiError(
                'internal_error',
                'A signed statement file differs from its evidence.'
              );
            hashes.push(`SHA-256 al ${label}: ${digest}`);
          };
          {
            const bytes = await read(original);
            await digestOf(original, bytes, 'declarației semnate');
            yield isPdf(bytes)
              ? await budget.flatten(bytes)
              : await budget.docx(
                  await imageNote(bytes, bytes[0] === 0x89 ? 'png' : 'jpg', title, '')
                );
          }
          {
            const copy = await read(statement.typed_copy_path);
            await digestOf(statement.typed_copy_path, copy, 'copiei certificate');
            yield await budget.flatten(copy);
          }
          if (!signatures.length) return;
          if (statement.signature_evidence_path) {
            const evidenceDigest = await sha256(await read(statement.signature_evidence_path));
            hashes.push(`SHA-256 al dovezii semnăturii: ${evidenceDigest}`);
          }
          yield await budget.note('Detaliile semnăturii electronice', [
            title,
            ...signatures.flatMap((signature) => [
              signature.party === 'declarant'
                ? 'Declarația, semnată de declarant'
                : signature.attestedOriginalPath
                  ? 'Rubrica „Dată în fața mea/noastră” de pe original și copia tehnoredactată, certificată conform cu originalul'
                  : 'Copia tehnoredactată, certificată conform cu originalul',
              `Semnatar: ${signature.signerName}`,
              `Data și ora: ${signatureTime.format(new Date(signature.signedAt))}`,
              `Confirmare prin cod trimis prin ${signature.channel === 'sms' ? 'SMS' : 'e-mail'}`,
              `Seria certificatului: ${signature.certificateSerial}`,
            ]),
            ...hashes,
            'Documentele semnate electronic se păstrează în dosarul accidentului din aplicație.',
          ]);
        },
      };
    });
}

const awaitedStatementLabels: Partial<Record<Statement['state'], string>> = {
  requested: 'cerută, nesemnată încă',
  signed: 'semnată, de pus în dosar',
  on_paper: 'pe hârtie, de pus în dosar',
};

function awaitedStatements(accident: CaseDetailRow, statements: Statement[]) {
  return statements.flatMap((statement) => {
    const label = filedStatement(statement) ? awaitedStatementLabels[statement.state] : undefined;
    if (!label) return [];
    return [
      {
        id: statement.id,
        section: statementSection(statement),
        title: `${statementTitle(accident, statement)} (${label})`,
      },
    ];
  });
}

async function trainingEntries(
  scope: CaseDocumentScope,
  authorizedRead: FileStore['readDocument']
): Promise<DossierEntry[]> {
  const { db, accident } = scope;
  if (!accident.work_accident_victims.length) return [];
  const { data, error } = await db.rpc('work_accident_training_sheet_copies', {
    p_case_id: accident.id,
  });
  if (error) throw workAccidentDatabaseError(error, 'read historical accident training sheets');
  return accident.work_accident_victims.flatMap<DossierEntry>((victim) => {
    if (!victim.employee_id) return [];
    const employee = victim.employees;
    const name = employee ? `${employee.first_name} ${employee.last_name}` : victim.outside_name;
    const title = `Fișa individuală de instruire SSM – ${name ?? ''}`;
    const copies = data.filter((copy) => copy.employee_id === victim.employee_id);
    if (!copies.length) return [{ id: victim.id, section: 'k', title }];
    return copies.map((copy) => ({
      id: `${victim.id}/${copy.sequence}/${copy.version}`,
      section: 'k',
      title: copy.sequence > 1 ? `${title}, continuarea ${copy.sequence}` : title,
      annexKey: `${victim.id}/${copy.sequence}`,
      async *read(budget) {
        yield await budget.flatten(
          await budget.read((limit) => authorizedRead(copy.storage_path, limit))
        );
      },
    }));
  });
}

export async function loadDossierEntries(
  scope: CaseDocumentScope,
  authorizedRead: FileStore['readDocument'],
  evidenceSections?: GenerateWorkAccidentDocumentRequest['dossierEvidence']
) {
  const [documents, statements, training] = await Promise.all([
    readCaseDocuments(scope.db, scope.accident),
    readAccidentStatements(scope.db, scope.accident),
    trainingEntries(scope, authorizedRead),
  ]);
  const { accident } = scope;
  const route = caseRoute(accident);
  const hasDossier = caseHasDossier(accident);
  const evidence = caseEvidence(accident, evidenceSections);
  const sources = orderedDossierEntries([
    ...documents.flatMap<DossierEntry>((document) => {
      const section = dossierDocumentSection(route, document.type_key);
      const revision = issuedOf(document);
      if (!section || !revision) return [];
      const signed = revision.document_signed_copies;
      const signedPath = signed?.confirmed_at ? signed.storage_path : null;
      const pdfPath = signedPath ?? revision.pdf_path;
      return [
        {
          id: revision.id,
          section,
          title: document.title,
          annexKey: document.id,
          async *read(budget) {
            if (pdfPath) {
              const pdf = await budget.read((limit) => scope.files.readDocument(pdfPath, limit));
              if (signedPath && signed?.sha256 && (await sha256(pdf)) !== signed.sha256)
                throw staleDossier();
              yield signedPath ? await budget.flatten(pdf) : await budget.pdf(pdf);
              return;
            }
            if (!revision.docx_path)
              throw new ApiError('internal_error', 'The issued revision lacks its document file.');
            yield await budget.docx(
              await budget.read((limit) => scope.files.readDocument(revision.docx_path!, limit))
            );
          },
        },
      ];
    }),
    ...evidence.map(({ file, section, annexKey }) => ({
      id: file.id,
      annexKey,
      section,
      title: file.original_file_name,
      read: (budget: DossierBudget) => evidencePdfs(scope.files, file, budget),
    })),
    ...statementEntries(scope, statements),
    ...training.filter((entry) => entry.read),
  ]);
  const present = new Set(sources.map(({ section }) => section));
  const missing = (section: Section, title: string) =>
    present.has(section) ? [] : [{ id: section, section, title }];
  const consequences = accident.work_accident_victims.map(({ consequence }) => consequence);
  const reportTitle =
    route === 'minor' ? 'Procesul-verbal al accidentului ușor' : 'Procesul-verbal de cercetare';
  const missingTraining = !evidence.some(({ section }) => section === 'k')
    ? training.filter((entry) => !entry.read)
    : [];
  const missingItems = hasDossier
    ? orderedDossierEntries([
        ...missing('b', reportTitle),
        ...(route === 'commission' ? missing('c', 'Nota de constatare la fața locului') : []),
        ...(consequences.includes('temporary_incapacity')
          ? missing('n', 'Certificatele de concediu medical')
          : []),
        ...(accident.kind === 'road' ? missing('q', 'Procesul-verbal al poliției rutiere') : []),
        ...missingTraining,
        ...awaitedStatements(accident, statements),
      ])
    : [];
  const docItem = (
    typeKey: WorkAccidentDocumentTypeKey,
    section: 'a' | Section,
    title: string,
    documentId?: string
  ): WorkAccidentDossierItem => ({
    kind: 'document',
    id: documentId ?? typeKey,
    section,
    title,
    typeKey,
    ...(documentId ? { documentId } : {}),
  });
  const activeStatements = statements.filter(filedStatement);
  const dossierItems: WorkAccidentDossierItem[] = hasDossier
    ? [
        docItem('accident_dossier_index', 'a', 'Opisul dosarului'),
        ...(route === 'commission'
          ? [
              docItem('accident_investigation_report', 'b', 'Procesul-verbal de cercetare'),
              docItem('accident_scene_note', 'c', 'Nota de constatare la fața locului'),
              docItem('accident_commission_appointment', 'g', 'Decizia de numire a comisiei'),
              docItem('accident_communication', 'g', 'Comunicarea evenimentului (anexa 13)'),
              ...(accident.scene_changed
                ? [
                    docItem(
                      'accident_scene_changes',
                      'r',
                      'Procesul-verbal al modificărilor la locul evenimentului'
                    ),
                  ]
                : []),
              ...documents.flatMap<WorkAccidentDossierItem>((document) =>
                (document.type_key === 'work_accident_fiam' ||
                  document.type_key === 'work_accident_fiam_annex') &&
                issuedOf(document)
                  ? [docItem(document.type_key, 'r', document.title, document.id)]
                  : []
              ),
            ]
          : [
              ...(!present.has('b')
                ? [
                    {
                      kind: 'missing' as const,
                      id: 'b',
                      section: 'b' as const,
                      title: reportTitle,
                      reason: 'missing' as const,
                    },
                  ]
                : []),
              docItem('accident_communication', 'g', 'Comunicarea evenimentului (anexa 13)'),
            ]),
        ...evidence.map(({ file, section }): WorkAccidentDossierItem => ({
          kind: 'evidence',
          id: file.id,
          section,
          title: file.original_file_name,
          fileId: file.id,
        })),
        ...(activeStatements.length > 0
          ? activeStatements.map((statement): WorkAccidentDossierItem => ({
              kind: 'statement',
              id: statement.id,
              section: statementSection(statement),
              title: statementTitle(accident, statement),
              statementId: statement.id,
              state: statement.state,
            }))
          : route === 'commission' || accident.minor_statements_taken
            ? [
                {
                  kind: 'missing' as const,
                  id: 'statements',
                  section: 'e' as const,
                  title: 'Declarațiile',
                  reason: 'not_requested' as const,
                },
              ]
            : []),
        ...training
          .filter((entry) => entry.read)
          .map((entry): WorkAccidentDossierItem => ({
            kind: 'training',
            id: entry.id,
            section: 'k',
            title: entry.title,
            ready: true,
          })),
        ...missingTraining.map((entry): WorkAccidentDossierItem => ({
          kind: 'training',
          id: entry.id,
          section: 'k',
          title: entry.title,
          ready: false,
        })),
        ...(consequences.includes('temporary_incapacity') && !present.has('n')
          ? [
              {
                kind: 'missing' as const,
                id: 'n',
                section: 'n' as const,
                title: 'Certificatele de concediu medical',
                reason: 'missing' as const,
              },
            ]
          : []),
        ...(accident.kind === 'road' && !present.has('q')
          ? [
              {
                kind: 'missing' as const,
                id: 'q',
                section: 'q' as const,
                title: 'Procesul-verbal al poliției rutiere',
                reason: 'missing' as const,
              },
            ]
          : []),
      ].sort((a, b) => a.section.localeCompare(b.section))
    : [];
  return {
    documents,
    entries: sources,
    missingItems: missingItems.map(({ id, section, title }) => ({ id, section, title })),
    dossierItems,
  };
}

function numberedDossierEntries(entries: DossierEntry[], previous: Map<string, number>) {
  let next = Math.max(0, ...previous.values());
  const used = new Set<number>();
  return orderedDossierEntries(entries).flatMap(({ read, id, annexKey = id, ...entry }) => {
    if (!read) return [];
    let annex: string | null = null;
    if (entry.section !== 'b') {
      const earlier = previous.get(annexKey);
      const number = earlier && !used.has(earlier) ? earlier : ++next;
      used.add(number);
      annex = String(number);
    }
    return [{ ...entry, read, id, annexKey, annex }];
  });
}

export function unnumberedDossierIndex(
  entries: DossierEntry[],
  documents: Awaited<ReturnType<typeof readCaseDocuments>>
): NonNullable<WorkAccidentDocumentContext['dossier']> {
  return {
    documents: numberedDossierEntries(entries, previousAnnexNumbers(documents)).map(
      ({ title, annex }) => ({
        title,
        annex,
        pages: null,
      })
    ),
  };
}

function commissionFooter(names: string[]) {
  const label = 'Comisia de cercetare';
  const rows: string[][] = [];
  for (const [index, name] of (names.length ? names : ['']).entries()) {
    if (index % 2 === 0) rows.push([]);
    rows.at(-1)!.push(`${name}   ____________________`);
  }
  const height =
    29 +
    rows.reduce(
      (total, row) => total + 11 * Math.max(...row.map((line) => Math.ceil(line.length / 45))),
      0
    );
  return { height, docx: dossierNote(label, [], { footerHeight: height, signatures: rows }) };
}

const commissionTooLarge = () =>
  ApiError.conflict(
    'dossier_commission_too_large',
    'Semnăturile comisiei nu încap în subsolul dosarului.'
  );

export async function assembleDossier(
  entries: DossierEntry[],
  names: string[] | null,
  converter: DossierPdf,
  renderIndex: (
    dossier: NonNullable<WorkAccidentDocumentContext['dossier']>
  ) => Promise<{ bytes: Uint8Array; snapshot: Record<string, unknown> }>,
  previousAnnexes = new Map<string, number>()
) {
  const included = numberedDossierEntries(entries, previousAnnexes);
  if (included.length + 1 > maxDossierEntries) throw dossierTooLarge();
  const budget = new DossierBudget(converter);
  let footer: PDFDocument | null = null;
  if (names !== null) {
    const { height, docx } = commissionFooter(names);
    if (height > 180) throw commissionTooLarge();
    footer = await budget.docx(docx);
    if (footer.getPageCount() !== 1 || footer.getPage(0).getHeight() > 180)
      throw commissionTooLarge();
  }
  const writer = await DossierPdfWriter.create(footer);
  const rendered: RenderedEntry[] = [];
  for (const { read, ...entry } of included) {
    let pages = 0;
    for await (const pdf of read(budget)) {
      pages += pdf.getPageCount();
      await writer.append(pdf, entry.annex);
    }
    rendered.push({ ...entry, pages });
  }

  let indexPages = 1;
  for (let attempt = 0; attempt < 4; attempt++) {
    const index = await renderIndex({
      documents: [
        { title: 'Opisul dosarului', pages: indexPages, annex: null },
        ...rendered.map(({ title, annex, pages }) => ({ title, annex, pages })),
      ],
    });
    const indexBytes = await converter.convertDocx(index.bytes);
    const pdf = await readDossierPdf(indexBytes);
    const pageCount = pdf.getPageCount();
    if (pageCount !== indexPages) {
      indexPages = pageCount;
      continue;
    }
    if (indexBytes.length > budget.remaining) throw dossierTooLarge();
    await writer.append(pdf, null, true);
    const bytes = await writer.save();
    const snapshot = {
      index: index.snapshot,
      indexPages,
      commission: names ?? [],
      sources: rendered,
    };
    return { bytes, snapshot };
  }
  throw ApiError.conflict('dossier_index_unstable', 'The index did not settle on a page count.');
}

type EvidenceSections = NonNullable<GenerateWorkAccidentDocumentRequest['dossierEvidence']>;

export async function saveDossierEvidenceSections(
  scope: CaseDocumentScope,
  sections: EvidenceSections = []
) {
  if (!sections.length) return scope;
  const { db, accident } = scope;
  const { error } = await db.rpc('save_work_accident_dossier_sections', {
    p_case_id: accident.id,
    p_expected_updated_at: accident.updated_at,
    p_sections: sections.map(({ fileId, section }) => ({ id: fileId, section })),
  });
  if (error) throw workAccidentDatabaseError(error, 'save accident dossier evidence sections');
  return { ...scope, accident: await findWorkAccident(db, accident.client_id, accident.id) };
}

const staleDossier = () =>
  ApiError.conflict(
    'dossier_stale',
    'Documentele din dosar s-au schimbat. Regenerează dosarul înainte de emitere.'
  );

async function dossierSourceState(scope: CaseDocumentScope) {
  const { data, error } = await scope.db.rpc('work_accident_dossier_source_state', {
    p_case_id: scope.accident.id,
  });
  if (error) throw workAccidentDatabaseError(error, 'read dossier source state');
  if (!data) throw staleDossier();
  return data;
}

function previousAnnexNumbers(documents: Awaited<ReturnType<typeof readCaseDocuments>>) {
  const dossier = documents.find(({ type_key }) => type_key === 'accident_dossier');
  const snapshot = dossier ? issuedOf(dossier)?.data_snapshot : undefined;
  const annexes = new Map<string, number>();
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    !Array.isArray(snapshot.sources)
  )
    return annexes;
  for (const source of snapshot.sources) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    const key = source.annexKey ?? source.id;
    const annex = Number(source.annex);
    if (typeof key === 'string' && Number.isSafeInteger(annex) && annex > 0)
      annexes.set(key, annex);
  }
  return annexes;
}

const pageCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;

export function presentDossierIndex(
  documents: Awaited<ReturnType<typeof readCaseDocuments>>,
  currentSourceState?: string
) {
  const dossier = documents.find(({ type_key }) => type_key === 'accident_dossier');
  const revision = dossier && (draftOf(dossier) ?? issuedOf(dossier));
  const snapshot = revision?.data_snapshot;
  if (!revision || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))
    return null;
  const indexPages = pageCount(snapshot.indexPages);
  if (!indexPages || !Array.isArray(snapshot.sources)) return null;
  let lastPage = indexPages;
  const entries = [];
  for (const source of snapshot.sources) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    const pages = pageCount(source.pages);
    const section = dossierSectionSchema.safeParse(source.section).data;
    if (!pages || !section || typeof source.id !== 'string' || typeof source.title !== 'string')
      return null;
    entries.push({
      id: source.id,
      section,
      title: source.title,
      annex: typeof source.annex === 'string' ? source.annex : null,
      firstPage: lastPage + 1,
      lastPage: lastPage + pages,
    });
    lastPage += pages;
  }
  const stale =
    currentSourceState !== undefined &&
    typeof snapshot.sourceState === 'string' &&
    snapshot.sourceState !== currentSourceState;
  return { revisionId: revision.id, status: revision.status, indexPages, entries, stale };
}

export async function inspectDossierIndex(
  scope: CaseDocumentScope,
  documents: Awaited<ReturnType<typeof readCaseDocuments>>
) {
  if (!documents.some(({ type_key }) => type_key === 'accident_dossier')) return null;
  return presentDossierIndex(documents, await dossierSourceState(scope));
}

export async function generateNumberedDossier(
  scope: CaseDocumentScope,
  converter: PdfConverter,
  authorizedRead: FileStore['readDocument'],
  evidenceSections?: EvidenceSections
) {
  await assertCaseDocumentsWritable(scope.db, scope.accident);
  if (!caseHasDossier(scope.accident)) throw invalidStep();
  scope = await saveDossierEvidenceSections(scope, evidenceSections);
  const sourceState = await dossierSourceState(scope);
  const warnings: WorkAccidentDocumentWarning[] = [];
  const [context, { documents, entries, missingItems }] = await Promise.all([
    loadWorkAccidentDocumentContext(scope.db, scope.accident, undefined, warnings),
    loadDossierEntries(scope, authorizedRead, evidenceSections),
  ]);
  if (!entries.length)
    throw ApiError.conflict('dossier_empty', 'The dossier has no available documents or evidence.');
  const { bytes, snapshot } = await assembleDossier(
    entries,
    caseRoute(scope.accident) === 'commission'
      ? context.commission.members.map(({ name }) => name)
      : null,
    converter,
    (dossier) => mergeCaseTemplate(scope, 'accident_dossier_index', { ...context, dossier }),
    previousAnnexNumbers(documents)
  );
  if (sourceState !== (await dossierSourceState(scope))) throw staleDossier();
  const saved = await saveGeneratedCaseRevision(
    scope,
    'accident_dossier',
    {},
    {
      title: 'Dosarul de cercetare a evenimentului',
      bytes,
      snapshot: { ...snapshot, sourceState } as Json,
      format: 'pdf',
    }
  );
  return { ...saved, missingItems, warnings };
}
