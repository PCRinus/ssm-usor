import type { GenerateWorkAccidentDocumentRequest } from '@ssm-usor/contracts';
import type { WorkAccidentDocumentContext } from '@ssm-usor/document-engine';
import type { PDFDocument } from 'pdf-lib';

import type { Database, Json } from '../../database.types';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { isPdf, type PdfConverter } from '../../lib/pdf';
import { printedDay } from '../../lib/romanian';
import { issuedOf } from '../documents/rows';
import type { CaseDetailRow, EvidenceRow } from './cases';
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
  dossierTooLarge,
  imageNote,
  maxDossierBytes,
  maxDossierEntries,
  maxDossierPages,
  readDossierPdf,
  stampDossier,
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
  accident_cover_letter: 'r',
  work_accident_fiam: 'r',
  work_accident_fiam_annex: 'r',
};

export type DossierEntry = {
  id: string;
  section: Section;
  title: string;
  read?: (budget: DossierBudget) => Promise<PDFDocument[]>;
};

type RenderedEntry = DossierEntry & { annex: string | null; pages: number; pdfs: PDFDocument[] };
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
    const bytes = await read(this.remaining);
    this.bytes += bytes.length;
    if (this.remaining < 0) throw dossierTooLarge();
    return bytes;
  }

  async pdf(bytes: Uint8Array) {
    const pdf = await readDossierPdf(bytes);
    this.pages += pdf.getPageCount();
    if (this.pages >= maxDossierPages) throw dossierTooLarge();
    return pdf;
  }

  async note(title: string, lines: string[]) {
    return this.docx(dossierNote(title, lines));
  }

  async docx(bytes: Uint8Array) {
    return this.pdf(await this.read(() => this.converter.convertDocx(bytes)));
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
  return available
    .filter((file) => !replacedIds.has(file.id) || sections.has(file.id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((file) => ({
      file,
      section:
        sections.get(file.id) ??
        (file.mime_type.startsWith('image/') ? ('d' as const) : ('g' as const)),
    }));
}

async function evidencePdfs(files: FileStore, file: EvidenceRow, budget: DossierBudget) {
  if (!file.storage_path) throw evidenceUnavailable();
  if (file.size_bytes > budget.remaining) throw dossierTooLarge();
  const bytes = await budget.read((limit) => files.readClientFile(file.storage_path!, limit));
  if (file.mime_type === 'image/png' || file.mime_type === 'image/jpeg') {
    const extension = file.mime_type === 'image/png' ? 'png' : 'jpg';
    const docx = await imageNote(bytes, extension, file.original_file_name, file.explanation);
    return [await budget.docx(docx)];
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
  const notes = await budget.note(file.original_file_name, [file.explanation]);
  const source =
    file.mime_type === 'application/pdf' ? await budget.pdf(bytes) : await budget.docx(bytes);
  return [notes, source];
}

function statementName(accident: CaseDetailRow, statement: Statement) {
  const worker = accident.work_accident_statements.find(
    (row) => row.id === statement.id
  )?.employees;
  return statement.outside_name ?? (worker ? `${worker.first_name} ${worker.last_name}` : '');
}

type SignatureDetails =
  Database['public']['Functions']['work_accident_dossier_signature_details']['Returns'][number];

function statementEntries(
  scope: CaseDocumentScope,
  statements: Statement[],
  signatures: SignatureDetails[]
): DossierEntry[] {
  return statements
    .filter(
      (statement) => statement.state === 'in_dossier' && statement.role !== 'medical_declaration'
    )
    .map((statement) => {
      const name = statementName(scope.accident, statement);
      const title = ['Declarație', name].filter(Boolean).join(' – ');
      const details = signatures.filter((signature) => signature.statement_id === statement.id);
      return {
        id: statement.id,
        section: statement.role === 'victim' ? 'e' : 'f',
        title,
        async read(budget) {
          const read = (path: string) =>
            budget.read((limit) => scope.files.readWorkAccidentStatement(path, limit));
          const original = statement.signed_pdf_path ?? statement.paper_original_path;
          if (!original || !statement.typed_copy_path) {
            throw ApiError.conflict(
              'dossier_statement_incomplete',
              'A filed statement lacks its original or certified copy.'
            );
          }
          const bytes = await read(original);
          const copy = await read(statement.typed_copy_path);
          const paperCopy = async () => {
            const certifiedElectronically = details.some(
              (signature) => signature.party === 'commission_member'
            );
            const readingCopy = certifiedElectronically
              ? await budget.read(() => budget.converter.mergePdfs([copy]))
              : copy;
            return budget.pdf(readingCopy);
          };
          if (!statement.signed_pdf_path && !isPdf(bytes)) {
            const png = bytes[0] === 0x89;
            const docx = await imageNote(bytes, png ? 'png' : 'jpg', title, '');
            return [await budget.docx(docx), await paperCopy()];
          }
          if (statement.signed_pdf_path) {
            const printed = await budget.pdf(
              await budget.read(() => budget.converter.mergePdfs([bytes, copy]))
            );
            const evidenceDigest = statement.signature_evidence_path
              ? await sha256(await read(statement.signature_evidence_path))
              : null;
            const signatureLines = details.length
              ? details.flatMap((signature) => [
                  signature.party === 'declarant' ? 'Declarația' : 'Copia tehnoredactată',
                  `Semnatar: ${signature.signer_name}`,
                  `Data și ora: ${signature.signed_at}`,
                  `Confirmare prin ${signature.channel === 'sms' ? 'SMS' : 'e-mail'}`,
                  `Seria certificatului: ${signature.certificate_serial}`,
                ])
              : [
                  `Semnată la ${statement.signed_at ?? '________________'}.`,
                  `Depusă în dosar la ${statement.filed_at ? printedDay(statement.filed_at) : '________________'}.`,
                ];
            const evidencePage = await budget.note('Detaliile semnăturii electronice', [
              title,
              ...signatureLines,
              `SHA-256 al declarației semnate: ${await sha256(bytes)}`,
              `SHA-256 al copiei certificate: ${await sha256(copy)}`,
              ...(evidenceDigest ? [`SHA-256 al dovezii semnăturii: ${evidenceDigest}`] : []),
              'Originalul semnat electronic se păstrează în dosarul accidentului.',
            ]);
            return [printed, evidencePage];
          }
          return [await budget.pdf(bytes), await paperCopy()];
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
    const employee = victim.employees;
    const name = employee ? `${employee.first_name} ${employee.last_name}` : victim.outside_name;
    const title = `Fișa individuală de instruire SSM – ${name ?? ''}`;
    const copies = data.filter((copy) => copy.employee_id === victim.employee_id);
    if (!copies.length) return [{ id: victim.id, section: 'k', title }];
    return copies.map((copy) => ({
      id: `${victim.id}/${copy.sequence}/${copy.version}`,
      section: 'k',
      title: copy.sequence > 1 ? `${title}, continuarea ${copy.sequence}` : title,
      async read(budget) {
        const bytes = await budget.read((limit) => authorizedRead(copy.storage_path, limit));
        return [await budget.pdf(await budget.read(() => budget.converter.mergePdfs([bytes])))];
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
  let signatures: SignatureDetails[] = [];
  if (
    statements.some(
      (statement) => statement.state === 'in_dossier' && statement.role !== 'medical_declaration'
    )
  ) {
    const { data, error } = await scope.db.rpc('work_accident_dossier_signature_details', {
      p_case_id: scope.accident.id,
    });
    if (error)
      throw workAccidentDatabaseError(error, 'read filed accident statement signature details');
    signatures = data;
  }
  return orderedDossierEntries([
    ...documents.flatMap<DossierEntry>((document) => {
      const section = documentSections[document.type_key];
      const revision = issuedOf(document);
      if (!section || !revision) return [];
      return [
        {
          id: revision.id,
          section,
          title: document.title,
          async read(budget) {
            if (revision.pdf_path)
              return [
                await budget.pdf(
                  await budget.read((limit) => scope.files.readDocument(revision.pdf_path!, limit))
                ),
              ];
            if (!revision.docx_path)
              throw new ApiError('internal_error', 'The issued revision lacks its document file.');
            return [
              await budget.docx(
                await budget.read((limit) => scope.files.readDocument(revision.docx_path!, limit))
              ),
            ];
          },
        },
      ];
    }),
    ...caseEvidence(scope.accident, evidenceSections).map(({ file, section }) => ({
      id: file.id,
      section,
      title: file.original_file_name,
      read: (budget: DossierBudget) => evidencePdfs(scope.files, file, budget),
    })),
    ...statementEntries(scope, statements, signatures),
    ...training,
  ]);
}

const missingTitle = (title: string) => `${title} — lipsește`;

export function unnumberedDossierIndex(
  entries: DossierEntry[]
): NonNullable<WorkAccidentDocumentContext['dossier']> {
  let annex = 0;
  return {
    documents: entries.map((entry) => ({
      title: entry.read ? entry.title : missingTitle(entry.title),
      annex: entry.read && entry.section !== 'b' ? String(++annex) : null,
      pages: entry.read ? null : 0,
    })),
  };
}

export async function assembleDossier(
  entries: DossierEntry[],
  names: string[],
  converter: DossierPdf,
  renderIndex: (
    dossier: NonNullable<WorkAccidentDocumentContext['dossier']>
  ) => Promise<{ bytes: Uint8Array; snapshot: Record<string, unknown> }>
) {
  if (entries.length + 1 > maxDossierEntries) throw dossierTooLarge();
  const budget = new DossierBudget(converter);
  let annexNumber = 0;
  const rendered: RenderedEntry[] = [];
  for (const entry of orderedDossierEntries(entries)) {
    const pdfs = entry.read ? await entry.read(budget) : [];
    const annex = pdfs.length && entry.section !== 'b' ? String(++annexNumber) : null;
    rendered.push({
      ...entry,
      annex,
      pdfs,
      pages: pdfs.reduce((sum, pdf) => sum + pdf.getPageCount(), 0),
    });
  }

  const footerLines = [
    'Comisia de cercetare',
    ...(names.length ? names : ['________________________']).map(
      (name) => `${name}   ______________________________________`
    ),
  ];
  const footerHeight =
    16 + footerLines.reduce((height, line) => height + 17 * Math.ceil(line.length / 90), 0);
  if (footerHeight > 160) throw dossierTooLarge();
  const footer = await readDossierPdf(
    await converter.convertDocx(dossierNote('', footerLines, { footerHeight }))
  );
  if (footer.getPageCount() !== 1) throw dossierTooLarge();
  let indexPages = 1;
  for (let attempt = 0; attempt < 4; attempt++) {
    const index = await renderIndex({
      documents: [
        { title: 'Opisul dosarului', pages: indexPages, annex: null },
        ...rendered.map(({ title, annex, pages }) => ({
          title: pages ? title : missingTitle(title),
          annex,
          pages,
        })),
      ],
    });
    const pdf = await readDossierPdf(await converter.convertDocx(index.bytes));
    const pageCount = pdf.getPageCount();
    if (pageCount !== indexPages) {
      indexPages = pageCount;
      continue;
    }
    if (indexPages + rendered.reduce((sum, entry) => sum + entry.pages, 0) > maxDossierPages)
      throw dossierTooLarge();
    const bytes = await stampDossier(
      [
        { pdf, annex: null },
        ...rendered.flatMap((entry) =>
          entry.pdfs.map((part) => ({ pdf: part, annex: entry.annex }))
        ),
      ],
      footer
    );
    const snapshot = {
      index: index.snapshot,
      commission: names,
      sources: rendered.map(({ id, section, title, annex, pages }) => ({
        id,
        section,
        title,
        annex,
        pages,
      })),
    };
    return { bytes, snapshot };
  }
  throw ApiError.conflict('dossier_index_unstable', 'The index did not settle on a page count.');
}

export async function generateNumberedDossier(
  scope: CaseDocumentScope,
  converter: PdfConverter,
  authorizedRead: FileStore['readDocument'],
  evidenceSections?: GenerateWorkAccidentDocumentRequest['dossierEvidence']
) {
  await assertCaseDocumentsWritable(scope.db, scope.accident);
  const [context, entries] = await Promise.all([
    loadWorkAccidentDocumentContext(scope.db, scope.accident),
    loadDossierEntries(scope, authorizedRead, evidenceSections),
  ]);
  if (!entries.some((entry) => entry.read))
    throw ApiError.conflict('dossier_empty', 'The dossier has no available documents or evidence.');
  const { bytes, snapshot } = await assembleDossier(
    entries,
    context.commission.members.map(({ name }) => name),
    converter,
    (dossier) => mergeCaseTemplate(scope, 'accident_dossier_index', { ...context, dossier })
  );
  return saveGeneratedCaseRevision(
    scope,
    'accident_dossier',
    {},
    {
      title: 'Dosarul de cercetare a evenimentului',
      bytes,
      snapshot: snapshot as Json,
      format: 'pdf',
    }
  );
}
