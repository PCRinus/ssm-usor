import type { ItmReportDocument } from '@ssm-usor/contracts';
import { strFromU8, unzipSync } from 'fflate';
import PizZip from 'pizzip';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import type { PdfConverter } from '../../lib/pdf';
import { sampleReport } from './document.fixture';
import {
  type ItmReportServices,
  type ItmReportSigner,
  renderItmReport,
  renderItmReportForSigning,
} from './render';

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
      '{{totals.hours}}|{{header.legalRepresentative}}{{#form.on}}|form{{/form.on}}' +
      '</w:t></w:r></w:p></w:body></w:document>'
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
    convertForm: vi.fn<(docx: Uint8Array) => Promise<Uint8Array>>(async () => encode('%PDF form')),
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

describe('the PDF a report is signed on', () => {
  const asText = (pdf: ArrayBuffer) => new TextDecoder().decode(pdf);
  const signer = () => ({
    prepareSheet: vi.fn<ItmReportSigner['prepareSheet']>(async (pdf) => pdf),
    addSignatureFields: vi.fn<ItmReportSigner['addSignatureFields']>(async (pdf) => pdf),
  });
  const noRoom = () =>
    ApiError.conflict('no_room_for_signature', 'The document has no room for a signature field.');
  const workbookSheet = (xlsx: Uint8Array) =>
    strFromU8(unzipSync(xlsx)['xl/worksheets/sheet1.xml']!);

  it('is the standard report drawn as a form, its two controls turned into signature fields', async () => {
    const given = services();
    const fields = signer();
    const pdf = await renderItmReportForSigning(report('standard'), given, fields);
    expect(asText(pdf)).toBe('%PDF form');
    expect(documentText(given.converter.convertForm.mock.calls[0]![0])).toContain('|form');
    expect(fields.prepareSheet.mock.calls[0]![1]).toEqual([
      'itm_sig_legal_representative',
      'itm_sig_head_of_service',
    ]);
    expect(given.converter.convertDocx).not.toHaveBeenCalled();
  });

  it.each([
    ['caras_severin', 'itm_semiannual_report_caras_severin'],
    ['brasov', 'itm_semiannual_report_brasov'],
  ] as const)('is the %s form, from its own template', async (format, typeKey) => {
    const given = services();
    const fields = signer();
    await renderItmReportForSigning(report(format), given, fields);
    expect(given.readWordTemplate).toHaveBeenCalledWith(typeKey);
    expect(documentText(given.converter.convertForm.mock.calls[0]![0])).toContain('|form');
    expect(fields.prepareSheet.mock.calls[0]![1]).toEqual([
      'itm_sig_legal_representative',
      'itm_sig_head_of_service',
    ]);
  });

  it('is the Bihor workbook as PDF, the head of the service signing under the last line of its label', async () => {
    const given = services();
    const fields = signer();
    fields.addSignatureFields.mockRejectedValueOnce(noRoom());
    await renderItmReportForSigning(report('bihor'), given, fields);
    const [, labelled, bottomMargin] = fields.addSignatureFields.mock.calls[0]!;
    expect(labelled.map(({ label }) => label)).toEqual([
      'Titularul certificatului *3)',
      'de prevenire şi protecţie *4)',
    ]);
    expect(bottomMargin).toBe(77);
    const rows = report('bihor').rows.length;
    expect(workbookSheet(given.converter.convertXlsx.mock.calls[1]![0])).toContain(
      `<brk id="${18 + rows - 1}" max="16383" man="1"/>`
    );
  });

  it('is the plain file without the form', async () => {
    const given = services();
    await renderItmReport(report('standard'), 'pdf', given);
    expect(documentText(given.converter.convertDocx.mock.calls[0]![0])).not.toContain('|form');
  });

  it('is the Timiș workbook as PDF, with a field under each label', async () => {
    const given = services();
    const fields = signer();
    const pdf = await renderItmReportForSigning(report('timis'), given, fields);
    expect(asText(pdf)).toBe('%PDF workbook');
    expect(fields.addSignatureFields).toHaveBeenCalledOnce();
    const [, labelled, bottomMargin] = fields.addSignatureFields.mock.calls[0]!;
    expect(labelled).toEqual([
      {
        name: 'itm_sig_legal_representative',
        label: 'Titularul certificatului *3)',
        width: 170,
        height: 40,
      },
      {
        name: 'itm_sig_head_of_service',
        label: 'Conducătorul serviciului extern',
        width: 170,
        height: 40,
      },
    ]);
    // The page's half inch and the rows down to the names, less the field: a field fits only
    // where its name does.
    expect(bottomMargin).toBe(65);
    expect(workbookSheet(given.converter.convertXlsx.mock.calls[0]![0])).not.toContain('rowBreaks');
    expect(fields.prepareSheet).not.toHaveBeenCalled();
  });

  it('moves the Timiș signatures to a new page when they find no room under the rows', async () => {
    const given = services();
    const fields = signer();
    fields.addSignatureFields.mockRejectedValueOnce(noRoom());
    await renderItmReportForSigning(report('timis'), given, fields);
    expect(fields.addSignatureFields).toHaveBeenCalledTimes(2);
    const rows = report('timis').rows.length;
    expect(workbookSheet(given.converter.convertXlsx.mock.calls[1]![0])).toContain(
      `<brk id="${18 + rows - 1}" max="16383" man="1"/>`
    );
  });

  it('gives up when the new page has no room either, or on any other refusal', async () => {
    const given = services();
    const fields = signer();
    fields.addSignatureFields.mockRejectedValue(noRoom());
    await expect(renderItmReportForSigning(report('timis'), given, fields)).rejects.toMatchObject({
      reason: 'no_room_for_signature',
    });
    expect(fields.addSignatureFields).toHaveBeenCalledTimes(2);

    const other = signer();
    other.addSignatureFields.mockRejectedValue(
      ApiError.conflict('label_not_found', 'The document has no label.')
    );
    await expect(
      renderItmReportForSigning(report('timis'), services(), other)
    ).rejects.toMatchObject({ reason: 'label_not_found' });
    expect(other.addSignatureFields).toHaveBeenCalledOnce();
  });

  it('needs the converter', async () => {
    const given = services(false);
    await expect(
      renderItmReportForSigning(report('standard'), given, signer())
    ).rejects.toMatchObject({ reason: 'pdf_unavailable' });
    expect(given.readWordTemplate).not.toHaveBeenCalled();
  });
});
