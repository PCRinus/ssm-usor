import {
  type GenerateWorkAccidentDocumentRequest,
  type WorkAccidentDocumentWarning,
  workAccidentDossierEvidenceSectionSchema,
} from '@ssm-usor/contracts';
import type { WorkAccidentDocumentContext } from '@ssm-usor/document-engine';
import type { PDFDocument } from 'pdf-lib';

import type { Json } from '../../database.types';
import type { DataClient } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { isPdf, type PdfConverter } from '../../lib/pdf';
import { issuedOf } from '../documents/rows';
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
import { evidenceUnavailable, workAccidentDatabaseError } from './errors';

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

export type DossierEntry = {
  id: string;
  section: Section;
  title: string;
  version?: string;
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
  return available
    .filter((file) => !replacedIds.has(file.id) || sections.has(file.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((file) => ({
      file,
      annexKey: originalId(file),
      section:
        sections.get(file.id) ??
        workAccidentDossierEvidenceSectionSchema.safeParse(file.dossier_section).data ??
        (file.mime_type.startsWith('image/') ? ('d' as const) : ('g' as const)),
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
  party: 'declarant' | 'commission_member';
  signerName: string;
  channel: 'sms' | 'email';
  signedAt: string;
  certificateSerial: string;
};

export const loadStatementSignatureDetails: (
  db: DataClient,
  statementId: string
) => Promise<SignatureDetails[] | null> = async () => null;

const signatureTime = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  dateStyle: 'short',
  timeStyle: 'medium',
});

function statementEntries(scope: CaseDocumentScope, statements: Statement[]): DossierEntry[] {
  return statements
    .filter(
      (statement) => statement.state === 'in_dossier' && statement.role !== 'medical_declaration'
    )
    .map((statement) => {
      const name = statementName(scope.accident, statement);
      const title = ['Declarație', name].filter(Boolean).join(' – ');
      const original = statement.signed_pdf_path ?? statement.paper_original_path;
      return {
        id: statement.id,
        section: statement.role === 'victim' ? 'e' : 'f',
        title,
        version: JSON.stringify([
          original,
          statement.typed_copy_path,
          statement.signature_evidence_path,
          statement.filed_at,
        ]),
        async *read(budget) {
          const read = (path: string) =>
            budget.read((limit) => scope.files.readWorkAccidentStatement(path, limit));
          if (!original || !statement.typed_copy_path) {
            throw ApiError.conflict(
              'dossier_statement_incomplete',
              'A filed statement lacks its original or certified copy.'
            );
          }
          const signatures = await loadStatementSignatureDetails(scope.db, statement.id);
          const hashes = [];
          {
            const bytes = await read(original);
            if (signatures?.length)
              hashes.push(`SHA-256 al declarației semnate: ${await sha256(bytes)}`);
            yield isPdf(bytes)
              ? await budget.flatten(bytes)
              : await budget.docx(
                  await imageNote(bytes, bytes[0] === 0x89 ? 'png' : 'jpg', title, '')
                );
          }
          {
            const copy = await read(statement.typed_copy_path);
            if (signatures?.length)
              hashes.push(`SHA-256 al copiei certificate: ${await sha256(copy)}`);
            yield await budget.flatten(copy);
          }
          if (!signatures?.length) return;
          if (statement.signature_evidence_path) {
            const evidenceDigest = await sha256(await read(statement.signature_evidence_path));
            hashes.push(`SHA-256 al dovezii semnăturii: ${evidenceDigest}`);
          }
          yield await budget.note('Detaliile semnăturii electronice', [
            title,
            ...signatures.flatMap((signature) => [
              signature.party === 'declarant' ? 'Declarația' : 'Copia tehnoredactată',
              `Semnatar: ${signature.signerName}`,
              `Data și ora: ${signatureTime.format(new Date(signature.signedAt))}`,
              `Confirmare prin ${signature.channel === 'sms' ? 'SMS' : 'e-mail'}`,
              `Seria certificatului: ${signature.certificateSerial}`,
            ]),
            ...hashes,
            'Originalul semnat electronic se păstrează în dosarul accidentului.',
          ]);
        },
      };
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
      version: copy.storage_path,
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
  const evidence = caseEvidence(scope.accident, evidenceSections);
  const sources = orderedDossierEntries([
    ...documents.flatMap<DossierEntry>((document) => {
      const section = documentSections[document.type_key];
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
          version: JSON.stringify([
            pdfPath,
            revision.docx_path,
            signedPath ? signed?.sha256 : null,
          ]),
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
      version: file.sha256,
      read: (budget: DossierBudget) => evidencePdfs(scope.files, file, budget),
    })),
    ...statementEntries(scope, statements),
    ...training.filter((entry) => entry.read),
  ]);
  const present = new Set(sources.map(({ section }) => section));
  const { accident } = scope;
  const route = accident.route_override ?? accident.suggested_route;
  const missing = (section: Section, title: string) =>
    present.has(section) ? [] : [{ id: section, section, title }];
  const consequences = accident.work_accident_victims.map(({ consequence }) => consequence);
  const missingItems = orderedDossierEntries([
    ...(route === 'commission' || (route === 'minor' && accident.minor_dossier_requested)
      ? missing('b', 'Procesul-verbal de cercetare')
      : []),
    ...(route === 'commission' ? missing('c', 'Nota de constatare la fața locului') : []),
    ...(consequences.includes('temporary_incapacity')
      ? missing('n', 'Certificatele de concediu medical')
      : []),
    ...(accident.kind === 'road' ? missing('q', 'Procesul-verbal al poliției rutiere') : []),
    ...(!evidence.some(({ section }) => section === 'k')
      ? training.filter((entry) => !entry.read)
      : []),
  ]);
  return {
    documents,
    entries: sources,
    missingItems: missingItems.map(({ id, section, title }) => ({ id, section, title })),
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
  names: string[],
  converter: DossierPdf,
  renderIndex: (
    dossier: NonNullable<WorkAccidentDocumentContext['dossier']>
  ) => Promise<{ bytes: Uint8Array; snapshot: Record<string, unknown> }>,
  previousAnnexes = new Map<string, number>()
) {
  const included = numberedDossierEntries(entries, previousAnnexes);
  if (included.length + 1 > maxDossierEntries) throw dossierTooLarge();
  const budget = new DossierBudget(converter);
  const { height, docx } = commissionFooter(names);
  if (height > 180) throw commissionTooLarge();
  const footer = await budget.docx(docx);
  if (footer.getPageCount() !== 1 || footer.getPage(0).getHeight() > 180)
    throw commissionTooLarge();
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
    const snapshot = { index: index.snapshot, commission: names, sources: rendered };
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

const sourceKey = ({ id, section, title, version }: DossierEntry) =>
  JSON.stringify([id, section, title, version]);

export async function assertDossierSourcesCurrent(
  scope: CaseDocumentScope,
  snapshot: Json,
  authorizedRead: FileStore['readDocument']
) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw staleDossier();
  const { sources, selectedEvidence } = snapshot;
  if (!Array.isArray(sources) || !Array.isArray(selectedEvidence)) throw staleDossier();
  const evidenceSections = selectedEvidence.flatMap((selection) => {
    if (
      !selection ||
      typeof selection !== 'object' ||
      Array.isArray(selection) ||
      typeof selection.fileId !== 'string'
    )
      return [];
    const file = scope.accident.work_accident_evidence_files.find(
      ({ id }) => id === selection.fileId
    );
    const section = workAccidentDossierEvidenceSectionSchema.safeParse(file?.dossier_section).data;
    if (!section || !file?.ready_at || file.deleting_at) return [];
    return [{ fileId: file.id, section }];
  });
  const { entries } = await loadDossierEntries(scope, authorizedRead, evidenceSections);
  const keys = sources.map((source) => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw staleDossier();
    return JSON.stringify([source.id, source.section, source.title, source.version]);
  });
  if (
    entries.length !== keys.length ||
    entries.some((entry, index) => sourceKey(entry) !== keys[index])
  )
    throw staleDossier();
}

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

export async function generateNumberedDossier(
  scope: CaseDocumentScope,
  converter: PdfConverter,
  authorizedRead: FileStore['readDocument'],
  evidenceSections?: EvidenceSections
) {
  await assertCaseDocumentsWritable(scope.db, scope.accident);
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
    context.commission.members.map(({ name }) => name),
    converter,
    (dossier) => mergeCaseTemplate(scope, 'accident_dossier_index', { ...context, dossier }),
    previousAnnexNumbers(documents)
  );
  if (sourceState !== (await dossierSourceState(scope))) throw staleDossier();
  const selectedEvidence = evidenceSections?.map(({ fileId }) => ({ fileId })) ?? [];
  const saved = await saveGeneratedCaseRevision(
    scope,
    'accident_dossier',
    {},
    {
      title: 'Dosarul de cercetare a evenimentului',
      bytes,
      snapshot: { ...snapshot, sourceState, selectedEvidence } as Json,
      format: 'pdf',
    }
  );
  return { ...saved, missingItems, warnings };
}
