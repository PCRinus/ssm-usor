import { readFile, writeFile } from 'node:fs/promises';

import { buildWorkAccidentDocumentData, renderTemplate } from '@ssm-usor/document-engine';
import type { Context } from 'hono';
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream, StandardFonts } from 'pdf-lib';
import { expect, it } from 'vitest';

import { fullContext } from '../../../../../packages/document-engine/tools/work-accident-samples';
import type { ApiEnv } from '../../lib/env';
import { createPdfConverter } from '../../lib/pdf';
import { assembleDossier, type DossierEntry } from './dossier';
import { imageNote, maxDossierEntries, readDossierPdf } from './dossier-pdf';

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
  pdf.addPage().drawText(text, { x: 70, y: 680, font, size: 12 });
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
      read: async (budget) => [
        await budget.docx(await word('accident_statement')),
        await budget.docx(await word('accident_statement_copy')),
      ],
    },
    {
      id: 'image',
      section: 'd',
      title: 'Fotografia rampei',
      read: async (budget) => [
        await budget.docx(
          await imageNote(
            sampleImage,
            'png',
            'Fotografia rampei',
            'Locul căderii, lângă gura de scurgere a rampei de încărcare.'
          )
        ),
      ],
    },
    {
      id: 'communication',
      section: 'g',
      title: 'Comunicare eveniment',
      read: async (budget) => [await budget.docx(await word('accident_communication'))],
    },
    {
      id: 'report',
      section: 'b',
      title: 'Proces-verbal de cercetare',
      read: async (budget) => [await budget.docx(await word('accident_investigation_report'))],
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

it('numbers each dossier page, preserves statutory order, and lists missing training without allocating pages', async () => {
  const fakePdf = await pdfWithText('Fixture');
  const converter = {
    convertDocx: async () => fakePdf,
    convertDocuments: async () => fakePdf,
    convertForm: async () => fakePdf,
    mergePdfs: async () => fakePdf,
  };
  const result = await dossierFixture(converter, png);
  expect(result.snapshot.sources.map(({ id, annex, pages }) => [id, annex, pages])).toEqual([
    ['report', null, 1],
    ['image', '1', 1],
    ['paper', '2', 2],
    ['communication', '3', 1],
    ['m', null, 0],
  ]);
  expect(result.snapshot.index.documents).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ title: 'Opisul dosarului', pages: '1', range: '1' }),
      expect.objectContaining({
        title: 'Declarație pe hârtie – Andrei Mihăilescu',
        pages: '2',
        range: '4–5',
      }),
      expect.objectContaining({
        title: expect.stringContaining('lipsește'),
        pages: '0',
        range: '',
      }),
    ])
  );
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
    read: fail,
  }));
  await expect(assembleDossier(entries, [], converter, fail)).rejects.toMatchObject({
    reason: 'dossier_too_large',
  });
});

it.skipIf(!process.env.B2_DOSSIER_SAMPLE || !process.env.GOTENBERG_URL)(
  'renders the complete sample dossier through Gotenberg',
  async () => {
    const env = { GOTENBERG_URL: process.env.GOTENBERG_URL };
    const converter = createPdfConverter({ env } as unknown as Context<ApiEnv>)!;
    const sampleImage = process.env.B2_DOSSIER_IMAGE
      ? await readFile(process.env.B2_DOSSIER_IMAGE)
      : png;
    const result = await dossierFixture(converter, sampleImage);
    const pdf = await readDossierPdf(result.bytes);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(6);
    await writeFile(process.env.B2_DOSSIER_SAMPLE!, result.bytes);
  },
  120_000
);
