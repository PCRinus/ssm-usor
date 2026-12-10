import type { ItmReportDocument } from '@ssm-usor/contracts';
import { strFromU8, unzipSync } from 'fflate';
import PizZip from 'pizzip';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import type { PdfConverter } from '../../lib/pdf';
import { sampleReport } from './document.fixture';
import { type ItmReportServices, renderItmReport } from './render';

const encode = (text: string) => new TextEncoder().encode(text);

const standardTemplate = () => {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Override PartName="/word/document.xml" ContentType="application/' +
      'vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      '<w:p><w:r><w:t>{{header.reportNumber}}/{{header.reportDate}} {{header.fax}}|' +
      '{{semester.label}} {{semester.year}}|' +
      '{{#rows}}{{number}}:{{yesMark}}/{{noMark}}:{{hours}}:{{employees}};{{/rows}}|' +
      '{{totals.hours}}|{{header.legalRepresentative}}</w:t></w:r></w:p></w:body></w:document>'
  );
  return zip.generate({ type: 'uint8array' });
};

const documentText = (docx: Uint8Array) =>
  new PizZip(docx)
    .file('word/document.xml')!
    .asText()
    .replace(/<[^>]+>/g, '');

function services(withConverter = true) {
  const converter = {
    convertDocx: vi.fn<(docx: Uint8Array) => Promise<Uint8Array>>(async () => encode('%PDF word')),
    convertXlsx: vi.fn<(xlsx: Uint8Array) => Promise<Uint8Array>>(async () =>
      encode('%PDF workbook')
    ),
  };
  const given = {
    readWordTemplate: vi.fn<(typeKey: string) => Promise<Uint8Array>>(async () =>
      standardTemplate()
    ),
    pdf: withConverter ? (converter as unknown as PdfConverter) : null,
  } satisfies ItmReportServices;
  return { ...given, converter };
}

const report = (format: ItmReportDocument['format']): ItmReportDocument => ({
  ...sampleReport,
  format,
});

describe('the standard report', () => {
  it('is the Word template with an X under Da or Nu, Romanian dates and decimal commas', async () => {
    const given = services();
    const rendered = await renderItmReport(report('standard'), 'file', given);
    expect(given.readWordTemplate).toHaveBeenCalledWith('itm_semiannual_report');
    expect(rendered.fileName).toBe('raport-semestrial-itm-S1-2026.docx');
    expect(rendered.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    expect(documentText(rendered.bytes)).toBe(
      '118/08.07.2026 |I 2026|1:/X:6:14;2:X/:12,5:38;3:/X:2:6;4:/X::3;|20,5|Administrator, Ioana Exemplescu'
    );
  });

  it('names the second semester II and leaves out a role that is not given', async () => {
    const second = {
      ...report('standard'),
      semester: { year: 2026, half: 2 as const },
      header: { ...sampleReport.header, legalRepresentativeRole: null },
    };
    const rendered = await renderItmReport(second, 'file', services());
    expect(rendered.fileName).toBe('raport-semestrial-itm-S2-2026.docx');
    const text = documentText(rendered.bytes);
    expect(text).toContain('|II 2026|');
    expect(text).toMatch(/\|Ioana Exemplescu$/);
  });

  it('prints a value still missing as an empty field', async () => {
    const missing = {
      ...report('standard'),
      reportNumber: null,
      reportDate: null,
      header: { ...sampleReport.header, legalRepresentativeName: null },
    };
    const text = documentText((await renderItmReport(missing, 'file', services())).bytes);
    expect(text).toMatch(/^\/ \|I 2026\|/);
    expect(text).toMatch(/\|Administrator$/);
  });

  it('goes to PDF through the Word converter', async () => {
    const given = services();
    const rendered = await renderItmReport(report('standard'), 'pdf', given);
    expect(rendered).toMatchObject({
      fileName: 'raport-semestrial-itm-S1-2026.pdf',
      contentType: 'application/pdf',
    });
    expect(strFromU8(rendered.bytes)).toBe('%PDF word');
    expect(documentText(given.converter.convertDocx.mock.calls[0]![0])).toContain('|I 2026|');
  });
});

describe('the Caraș-Severin report', () => {
  it('is its own Word template, with DA or NU written out', async () => {
    const given = services();
    const rendered = await renderItmReport(report('caras_severin'), 'file', given);
    expect(given.readWordTemplate).toHaveBeenCalledWith('itm_semiannual_report_caras_severin');
    expect(rendered.fileName).toBe('raport-semestrial-itm-S1-2026.docx');
    expect(documentText(rendered.bytes)).toContain(
      '|1:/NU:6:14;2:DA/:12,5:38;3:/NU:2:6;4:/NU::3;|'
    );
  });
});

describe('the Brașov report', () => {
  it('is its own Word template, with an X under Da or Nu', async () => {
    const given = services();
    const rendered = await renderItmReport(report('brasov'), 'file', given);
    expect(given.readWordTemplate).toHaveBeenCalledWith('itm_semiannual_report_brasov');
    expect(documentText(rendered.bytes)).toContain('|1:/X:6:14;2:X/:12,5:38;3:/X:2:6;4:/X::3;|');
  });
});

describe('the Timiș report', () => {
  it('is the workbook, with a 0 in every event column a client had none in', async () => {
    const given = services();
    const rendered = await renderItmReport(report('timis'), 'file', given);
    expect(rendered.fileName).toBe('raport-semestrial-itm-S1-2026.xlsx');
    expect(rendered.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(given.readWordTemplate).not.toHaveBeenCalled();
    const sheet = strFromU8(unzipSync(rendered.bytes)['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('Semestrul 01 /2026');
    expect(sheet).toContain('Nr 118 /08.07.2026 *1)');
    expect(sheet).toMatch(/<c r="J17" s="\d+"><v>1<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="H19" s="\d+"><v>0<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="P19" s="\d+"\/>/);
    expect(sheet).toMatch(/<c r="P20" s="\d+"><f>SUM\(P16:P19\)<\/f><v>20.5<\/v><\/c>/);
    expect(sheet).toContain('Administrator, Ioana Exemplescu');
  });

  it('counts a cleared event cell as 0', async () => {
    const cleared = report('timis');
    const [first] = sampleReport.rows;
    cleared.rows = [{ ...first!, values: { ...first!.values, minorAccidents: null } }];
    const rendered = await renderItmReport(cleared, 'file', services());
    const sheet = strFromU8(unzipSync(rendered.bytes)['xl/worksheets/sheet1.xml']!);
    expect(sheet).toMatch(/<c r="I16" s="\d+"><v>0<\/v><\/c>/);
  });

  it('goes to PDF through the workbook converter', async () => {
    const given = services();
    const rendered = await renderItmReport(report('timis'), 'pdf', given);
    expect(rendered.fileName).toBe('raport-semestrial-itm-S1-2026.pdf');
    expect(strFromU8(rendered.bytes)).toBe('%PDF workbook');
    const sent = given.converter.convertXlsx.mock.calls[0]![0];
    expect(unzipSync(sent)['xl/worksheets/sheet1.xml']).toBeDefined();
    expect(given.converter.convertDocx).not.toHaveBeenCalled();
  });
});

describe('the Bihor report', () => {
  it('is its workbook, every event column counted, the sums of cols. 4 and 5 in the TOTAL row', async () => {
    const given = services();
    const rendered = await renderItmReport(report('bihor'), 'file', given);
    expect(rendered.fileName).toBe('raport-semestrial-itm-S1-2026.xlsx');
    expect(given.readWordTemplate).not.toHaveBeenCalled();
    const sheet = strFromU8(unzipSync(rendered.bytes)['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('Nr. 118 / 08.07.2026 *1)');
    expect(sheet).toContain('Sediu: Str. Exemplului nr. 10, Timișoara, județ Timiș');
    expect(sheet).toContain('E-mail: raportari@example.ro');
    expect(sheet).toMatch(/<c r="J17" s="\d+"><v>1<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="H19" s="\d+"><v>0<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="E20" s="\d+"><f>SUM\(E16:E19\)<\/f><v>61<\/v><\/c>/);
    expect(sheet).toMatch(/<c r="P20" s="\d+"><f>SUM\(P16:P19\)<\/f><v>20.5<\/v><\/c>/);
    expect(sheet).toContain('Administrator, Ioana Exemplescu');
    expect(sheet).not.toContain('{{');
  });
});

it('refuses a PDF when there is no converter, before reading a template', async () => {
  const given = services(false);
  const refused = await renderItmReport(report('standard'), 'pdf', given).catch(
    (error: unknown) => error
  );
  expect(refused).toBeInstanceOf(ApiError);
  expect((refused as ApiError).reason).toBe('pdf_unavailable');
  expect(given.readWordTemplate).not.toHaveBeenCalled();
});
