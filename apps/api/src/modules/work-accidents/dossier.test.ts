import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

import { buildWorkAccidentDocumentData, renderTemplate } from '@ssm-usor/document-engine';
import type { Context } from 'hono';
import {
  decodePDFRawStream,
  degrees,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
} from 'pdf-lib';
import { expect, it } from 'vitest';

import { fullContext } from '../../../../../packages/document-engine/tools/work-accident-samples';
import type { ApiEnv } from '../../lib/env';
import { createPdfConverter } from '../../lib/pdf';
import type { EvidenceRow } from './cases';
import type { readCaseDocuments } from './documents';
import {
  assembleDossier,
  DossierBudget,
  type DossierEntry,
  evidencePdfs,
  presentDossierIndex,
} from './dossier';
import {
  dossierNote,
  imageNote,
  maxDossierBytes,
  maxDossierEntries,
  maxDossierPages,
  readDossierPdf,
} from './dossier-pdf';

const readTemplate = (key: string) =>
  readFile(
    new URL(`../../../../../packages/document-engine/templates/${key}.docx`, import.meta.url)
  );
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAUCAIAAAAY12rUAAADd0lEQVR4nA3M0catQACA0fOW/0VMFEVR1KcoiqIoimJiopgo6qKLXvDs9QDr35/AEJgCW+AKfEEoiAWpIBeUglrQCnrBKJgFi2AV7IJDcAkewSv4BP/+LAwL08K2cC18i9AitkgtcovSorZoLXqL0WK2WCxWi93isLgsHovX4rN+kYPhYDrYDq6D7xA6xA6pQ+5QOtQOrUPvMDrMDovD6rA7HA6Xw+PwOnzOL/IwPEwP28P18D1Cj9gj9cg9So/ao/XoPUaP2WPxWD12j8Pj8ng8Xo/P+0UBRoAZYAe4AX5AGBAHpAF5QBlQB7QBfcAYMAcsAWvAHnAEXAFPwBvwBb8owogwI+wIN8KPCCPiiDQijygj6og2oo8YI+aIJWKN2COOiCviiXgjvugXJRgJZoKd4Cb4CWFCnJAm5AllQp3QJvQJY8KcsCSsCXvCkXAlPAlvwpf8ogwjw8ywM9wMPyPMiDPSjDyjzKgz2ow+Y8yYM5aMNWPPODKujCfjzfiyX1RgFJgFdoFb4BeEBXFBWpAXlAV1QVvQF4wFc8FSsBbsBUfBVfAUvAVf8YsqjAqzwq5wK/yKsCKuSCvyirKirmgr+oqxYq5YKtaKveKouCqeirfiq35Rg9FgNtgNboPfEDbEDWlD3lA21A1tQ98wNswNS8PasDccDVfD0/A2fM0v6jA6zA67w+3wO8KOuCPtyDvKjrqj7eg7xo65Y+lYO/aOo+PqeDrejq/7RQPGgDlgD7gD/kA4EA+kA/lAOVAPtAP9wDgwDywD68A+cAxcA8/AO/ANv2jCmDAn7Al3wp8IJ+KJdCKfKCfqiXainxgn5ollYp3YJ46Ja+KZeCe+6RdJDIkpsSWuxJeEkliSSnJJKaklraSXjJJZskhWyS45JJfkkbyST/4ihaEwFbbCVfiKUBErUkWuKBW1olX0ilExKxbFqtgVh+JSPIpX8alftGFsmBv2hrvhb4Qb8Ua6kW+UG/VGu9FvjBvzxrKxbuwbx8a18Wy8G9/2izSGxtTYGlfja0JNrEk1uabU1JpW02tGzaxZNKtm1xyaS/NoXs2nf9GJcWKe2CfuiX8SnsQn6Ul+Up7UJ+1JfzKezCfLyXqynxwn18lz8p585y+6MW7MG/vGvfFvwpv4Jr3Jb8qb+qa96W/Gm/lmuVlv9pvj5rp5bt6b7+Y/W8rKf5QUbgAAAAAASUVORK5CYII=',
  'base64'
);

async function pdfWithText(text: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([595, 100]).drawText(text, { x: 70, y: 65, font, size: 12 });
  return pdf.save();
}

async function dossierFixture(
  converter: NonNullable<ReturnType<typeof createPdfConverter>>,
  sampleImage: Uint8Array
) {
  const index = await readTemplate('accident_dossier_index');
  const data = (part = {}) => buildWorkAccidentDocumentData({ ...fullContext, ...part });
  const word = async (type: string) => renderTemplate(await readTemplate(type), data()).document;
  const entries: DossierEntry[] = [
    { id: 'm', section: 'k', title: 'Fișa individuală de instruire SSM – Andrei Mihăilescu' },
    {
      id: 'paper',
      section: 'e',
      title: 'Declarație pe hârtie – Andrei Mihăilescu',
      async *read(budget) {
        yield await budget.docx(await word('accident_statement'));
        yield await budget.docx(await word('accident_statement_copy'));
      },
    },
    {
      id: 'image',
      section: 'd',
      title: 'Fotografia rampei',
      async *read(budget) {
        yield await budget.docx(
          await imageNote(
            sampleImage,
            'png',
            'Fotografia rampei',
            'Locul căderii, lângă gura de scurgere a rampei de încărcare.'
          )
        );
      },
    },
    {
      id: 'communication',
      section: 'g',
      title: 'Comunicare eveniment',
      async *read(budget) {
        yield await budget.docx(await word('accident_communication'));
      },
    },
    {
      id: 'report',
      section: 'b',
      title: 'Proces-verbal de cercetare',
      async *read(budget) {
        yield await budget.docx(await word('accident_investigation_report'));
      },
    },
  ];
  return assembleDossier(
    entries,
    fullContext.commission.members.map(({ name }) => name),
    converter,
    async (dossier) => {
      const { document } = renderTemplate(index, data({ dossier }));
      return { bytes: document, snapshot: data({ dossier }).dossier };
    }
  );
}

it('numbers each dossier page, preserves statutory order, and omits missing training from the opis', async () => {
  const fakePdf = await pdfWithText('Fixture');
  const converter = {
    convertDocx: async () => fakePdf,
    convertDocuments: async () => fakePdf,
    convertForm: async () => fakePdf,
    mergePdfs: async () => fakePdf,
    convertXlsx: async () => fakePdf,
  };
  const result = await dossierFixture(converter, png);
  expect(result.snapshot.sources.map(({ id, annex, pages }) => [id, annex, pages])).toEqual([
    ['report', null, 1],
    ['image', '1', 1],
    ['paper', '2', 2],
    ['communication', '3', 1],
  ]);
  expect(result.snapshot.index.documents).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ title: 'Opisul dosarului', pages: '1', range: '1' }),
      expect.objectContaining({
        title: 'Declarație pe hârtie – Andrei Mihăilescu',
        pages: '2',
        range: '4–5',
      }),
    ])
  );
  expect(result.snapshot.index.documents).toHaveLength(5);
  const pdf = await readDossierPdf(result.bytes);
  expect(pdf.getPageCount()).toBe(6);
  for (const [index, page] of pdf.getPages().entries()) {
    const streams = page.node.Contents()!;
    const contents = 'asArray' in streams ? streams.asArray() : [streams];
    const text = contents
      .map((part) => {
        const stream = pdf.context.lookup(part);
        if (!(stream instanceof PDFRawStream))
          throw new Error('Dossier page has unreadable content');
        return new TextDecoder().decode(decodePDFRawStream(stream).decode());
      })
      .join('');
    const hex = Buffer.from(String(index + 1)).toString('hex');
    expect(text).toContain(`<${hex}> Tj`);
    expect(page.node.Resources()?.lookup(PDFName.of('XObject'))?.toString()).toMatch(
      /\/EmbeddedPdfPage/
    );
  }
});

it('rejects a dossier over the entry budget before reading or converting files', async () => {
  const fail = async () => {
    throw new Error('The converter must stay idle');
  };
  const converter = { convertDocx: fail, mergePdfs: fail };
  const entries = Array.from({ length: maxDossierEntries }, (_, index): DossierEntry => ({
    id: String(index),
    section: 'd',
    title: 'Fotografie',
    async *read() {
      yield await fail();
    },
  }));
  await expect(assembleDossier(entries, [], converter, fail)).rejects.toMatchObject({
    reason: 'dossier_too_large',
  });
});

it.skipIf(!process.env.DOSSIER_SAMPLE_PATH || !process.env.GOTENBERG_URL)(
  'renders the complete sample dossier through Gotenberg',
  async () => {
    const env = { GOTENBERG_URL: process.env.GOTENBERG_URL };
    const converter = createPdfConverter({ env } as unknown as Context<ApiEnv>)!;
    const sampleImage = process.env.DOSSIER_SAMPLE_IMAGE_PATH
      ? await readFile(process.env.DOSSIER_SAMPLE_IMAGE_PATH)
      : png;
    const result = await dossierFixture(converter, sampleImage);
    const pdf = await readDossierPdf(result.bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(6);
    await writeFile(process.env.DOSSIER_SAMPLE_PATH!, result.bytes);
  },
  120_000
);

const index = async () => ({ bytes: new Uint8Array(), snapshot: {} });

it('accepts 180 numbered pages including the opis and rejects page 181', async () => {
  const page = await pdfWithText('Footer and index');
  const converter = { convertDocx: async () => page, mergePdfs: async () => page };
  const pdf = await PDFDocument.create();
  const entry: DossierEntry = {
    id: 'report',
    section: 'b',
    title: 'Raport',
    async *read(budget) {
      yield await budget.pdf(await pdf.save());
    },
  };
  for (let count = 0; count < maxDossierPages - 1; count++) pdf.addPage();
  const result = await assembleDossier([entry], [], converter, index);
  expect((await readDossierPdf(result.bytes)).getPageCount()).toBe(maxDossierPages);
  pdf.addPage();
  await expect(assembleDossier([entry], [], converter, index)).rejects.toMatchObject({
    reason: 'dossier_too_large',
  });
});

it('retains existing annex numbers when a reworked dossier gains an earlier section', async () => {
  const page = await pdfWithText('Contents');
  const converter = { convertDocx: async () => page, mergePdfs: async () => page };
  const makeEntry = (id: string, section: 'd' | 'g', annexKey?: string): DossierEntry => ({
    id,
    section,
    annexKey,
    title: id,
    async *read(budget) {
      yield await budget.pdf(page);
    },
  });
  const result = await assembleDossier(
    [makeEntry('new photo', 'd'), makeEntry('replacement', 'g', 'original')],
    [],
    converter,
    index,
    new Map([['original', 1]])
  );
  expect(result.snapshot.sources.map(({ id, annex }) => [id, annex])).toEqual([
    ['new photo', '2'],
    ['replacement', '1'],
  ]);
});

it('checks the cumulative byte budget before parsing the next part', async () => {
  const bytes = await pdfWithText('First PDF');
  const budget = new DossierBudget({
    convertDocx: async () => bytes,
    mergePdfs: async () => bytes,
  });
  await budget.pdf(bytes);
  await expect(
    budget.pdf(new Uint8Array(maxDossierBytes - bytes.length + 1))
  ).rejects.toMatchObject({
    reason: 'dossier_too_large',
  });
});

it('fits rotated crop boxes and landscape pages while sharing a source font', async () => {
  const base = await pdfWithText('Footer and index');
  const converter = { convertDocx: async () => base, mergePdfs: async () => base };
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const rotated = pdf.addPage([500, 700]);
  rotated.setCropBox(100, 100, 300, 450);
  rotated.setRotation(degrees(90));
  rotated.drawText('Rotated', { x: 110, y: 430, font });
  pdf.addPage([640, 480]).drawText('Landscape', { font });
  const result = await assembleDossier(
    [
      {
        id: 'mixed',
        section: 'g',
        title: 'Pagini',
        async *read(budget) {
          yield await budget.pdf(await pdf.save());
        },
      },
    ],
    [],
    converter,
    index
  );
  const output = await readDossierPdf(result.bytes);
  const [, first, second] = output.getPages();
  expect(first!.getWidth()).toBeGreaterThan(first!.getHeight());
  expect(second!.getWidth()).toBeGreaterThan(second!.getHeight());
  const fonts = output.context
    .enumerateIndirectObjects()
    .filter(([, object]) => object.toString().startsWith('<<\n/Type /Font\n'));
  expect(fonts).toHaveLength(4);
});

async function annotatedEvidence() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const form = pdf.getForm();
  const field = form.createTextField('inspection');
  field.addToPage(page, { x: 50, y: 700, width: 400, height: 30 });
  field.setText('Filled inspection finding');
  const bytes = await pdf.save();
  return {
    file: {
      original_file_name: 'Constatare.pdf',
      explanation: 'Constatarea de la rampă',
      mime_type: 'application/pdf',
      size_bytes: bytes.length,
      storage_path: 'fixture.pdf',
    } as EvidenceRow,
    store: { readClientFile: async () => new Uint8Array(bytes) },
  };
}

it('flattens an uploaded form and budgets the output once', async () => {
  const { file, store } = await annotatedEvidence();
  const note = await pdfWithText('Evidence explanation');
  let flattenedSize = 0;
  let receivedValue: string | undefined;
  const budget = new DossierBudget({
    convertDocx: async () => note,
    async mergePdfs([bytes]) {
      const pdf = await PDFDocument.load(bytes!);
      const form = pdf.getForm();
      receivedValue = form.getTextField('inspection').getText();
      form.flatten();
      const flattened = await pdf.save();
      flattenedSize = flattened.length;
      return flattened;
    },
  });
  for await (const pdf of evidencePdfs(store, file, budget)) {
    expect(pdf.getPageCount()).toBe(1);
  }
  expect(receivedValue).toBe('Filled inspection finding');
  expect(budget.remaining).toBe(maxDossierBytes - note.length - flattenedSize);
});

it.skipIf(!process.env.GOTENBERG_URL)(
  'preserves a filled PDF field in the numbered dossier',
  async () => {
    const { file, store } = await annotatedEvidence();
    const env = { GOTENBERG_URL: process.env.GOTENBERG_URL };
    const converter = createPdfConverter({ env } as unknown as Context<ApiEnv>)!;
    const result = await assembleDossier(
      [
        {
          id: 'uploaded',
          section: 'g',
          title: file.original_file_name,
          read: (budget) => evidencePdfs(store, file, budget),
        },
      ],
      Array.from({ length: 10 }, (_, index) => `Membru comisie ${index + 1}`),
      converter,
      async () => ({
        bytes: dossierNote('Opis', ['Constatare.pdf']),
        snapshot: {},
      })
    );
    const text = execFileSync('pdftotext', ['-', '-'], { input: result.bytes, encoding: 'utf8' });
    expect(text).toContain('Filled inspection finding');
    expect(text).toContain('Membru comisie 10');
  },
  30_000
);

type CaseDocuments = Awaited<ReturnType<typeof readCaseDocuments>>;
const dossierDocument = (
  revisions: { id: string; status: 'draft' | 'issued' | 'superseded'; data_snapshot: unknown }[]
) =>
  [
    {
      type_key: 'accident_dossier',
      document_revisions: revisions,
    },
  ] as unknown as CaseDocuments;

it('reads the page ranges and annexes of the newest dossier revision', () => {
  const sources = [
    { id: 'report', section: 'b', title: 'Procesul-verbal de cercetare', annex: null, pages: 3 },
    { id: 'photo', section: 'd', title: 'Rampa.png', annex: '1', pages: 1 },
    { id: 'contract', section: 'j', title: 'Contract.pdf', annex: '2', pages: 4 },
  ];
  expect(
    presentDossierIndex(
      dossierDocument([
        {
          id: '11111111-1111-4111-8111-111111111111',
          status: 'issued',
          data_snapshot: { indexPages: 1, sources: sources.slice(0, 1) },
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          status: 'draft',
          data_snapshot: { indexPages: 2, sources, sourceState: 'generated' },
        },
      ]),
      'changed'
    )
  ).toEqual({
    stale: true,
    revisionId: '22222222-2222-4222-8222-222222222222',
    status: 'draft',
    indexPages: 2,
    entries: [
      {
        id: 'report',
        section: 'b',
        title: sources[0]!.title,
        annex: null,
        firstPage: 3,
        lastPage: 5,
      },
      { id: 'photo', section: 'd', title: 'Rampa.png', annex: '1', firstPage: 6, lastPage: 6 },
      {
        id: 'contract',
        section: 'j',
        title: 'Contract.pdf',
        annex: '2',
        firstPage: 7,
        lastPage: 10,
      },
    ],
  });
});

it('omits the commission signature footer when assembling a dossier without a commission', async () => {
  const page = await pdfWithText('Minor case document');
  const converted: Uint8Array[] = [];
  const converter = {
    convertDocx: async (bytes: Uint8Array) => {
      converted.push(bytes);
      return page;
    },
    mergePdfs: async () => page,
  };
  const result = await assembleDossier(
    [
      {
        id: 'minor-report',
        section: 'b',
        title: 'Proces-verbal accident ușor.pdf',
        async *read(budget) {
          yield await budget.pdf(page);
        },
      },
      {
        id: 'communication',
        section: 'g',
        title: 'Comunicarea evenimentului (anexa 13)',
        async *read(budget) {
          yield await budget.pdf(page);
        },
      },
    ],
    null,
    converter,
    async () => ({ bytes: new Uint8Array([1, 2, 3]), snapshot: {} })
  );
  expect(converted).toEqual([new Uint8Array([1, 2, 3])]);
  expect(result.snapshot.commission).toEqual([]);
  expect(result.snapshot.sources.map(({ id, annex, pages }) => [id, annex, pages])).toEqual([
    ['minor-report', null, 1],
    ['communication', '1', 1],
  ]);
  const pdf = await readDossierPdf(result.bytes);
  expect(pdf.getPageCount()).toBe(3);
  for (const [pageIndex, pdfPage] of pdf.getPages().entries()) {
    const streams = pdfPage.node.Contents()!;
    const contents = 'asArray' in streams ? streams.asArray() : [streams];
    const text = contents
      .map((part) => {
        const stream = pdf.context.lookup(part);
        if (!(stream instanceof PDFRawStream))
          throw new Error('Dossier page has unreadable content');
        return new TextDecoder().decode(decodePDFRawStream(stream).decode());
      })
      .join('');
    const hex = Buffer.from(String(pageIndex + 1)).toString('hex');
    expect(text).toContain(`<${hex}> Tj`);
  }
});

it('has no dossier index without a dossier or with a snapshot that lacks its page counts', () => {
  expect(presentDossierIndex([] as unknown as CaseDocuments)).toBeNull();
  expect(
    presentDossierIndex(
      dossierDocument([
        {
          id: '11111111-1111-4111-8111-111111111111',
          status: 'issued',
          data_snapshot: { sources: [] },
        },
      ])
    )
  ).toBeNull();
});
