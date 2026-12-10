import { itmReportSignatureLabels, itmWorkbookTemplate } from '@ssm-usor/document-engine';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { fillWorkbook, type WorkbookValue } from './xlsx';

type Cell = { value?: string; text?: string; formula?: string; style?: string };

function read(workbook: Uint8Array) {
  const parts = unzipSync(workbook);
  const sheet = strFromU8(parts['xl/worksheets/sheet1.xml']!);
  const cells = new Map<string, Cell>();
  for (const [, reference, attributes, inner] of sheet.matchAll(
    /<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
  )) {
    cells.set(reference!, {
      style: /s="(\d+)"/.exec(attributes!)?.[1],
      value: /<v>([^<]*)<\/v>/.exec(inner ?? '')?.[1],
      text: /<t[^>]*>([^<]*)<\/t>/.exec(inner ?? '')?.[1],
      formula: /<f>([^<]*)<\/f>/.exec(inner ?? '')?.[1],
    });
  }
  return {
    sheet,
    cells,
    rows: [...sheet.matchAll(/<row r="(\d+)"/g)].map((match) => Number(match[1])),
    merges: [...sheet.matchAll(/<mergeCell ref="([^"]+)"/g)].map((match) => match[1]),
    dimension: /<dimension ref="([^"]+)"/.exec(sheet)?.[1],
    names: Object.fromEntries(
      [
        ...strFromU8(parts['xl/workbook.xml']!).matchAll(
          /<definedName name="([^"]+)"[^>]*>([^<]*)<\/definedName>/g
        ),
      ].map((match) => [match[1], match[2]])
    ),
  };
}

const inline = (reference: string, text: string, style = 1) =>
  `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;

function template() {
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<dimension ref="A1:D7"/><sheetData>' +
    `<row r="1">${inline('A1', 'Denumirea: {{name}} &amp; asociații')}</row>` +
    `<row r="2">${inline('A2', 'Nr.')}<c r="B2" s="2"><v>1</v></c></row>` +
    `<row r="3">${inline('A3', '{{row.number}}')}${inline('B3', '{{row.caen}}', 4)}` +
    `${inline('C3', '{{row.hours}}')}${inline('D3', '{{row.cause}}')}</row>` +
    `<row r="4">${inline('A4', 'TOTAL')}<c r="C4" s="3"><f>SUM(C3:C3)</f><v>0</v></c>` +
    `${inline('D4', '{{people}}')}</row>` +
    `<row r="6">${inline('A6', 'Semnătura')}</row>` +
    `<row r="7">${inline('C7', '{{head}}')}</row>` +
    '</sheetData><mergeCells count="3"><mergeCell ref="A1:D1"/><mergeCell ref="A6:B6"/>' +
    '<mergeCell ref="C7:D7"/></mergeCells></worksheet>';
  const workbook =
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><definedNames>' +
    `<definedName name="_xlnm.Print_Area" localSheetId="0">'MODEL'!$A$1:$D$7</definedName>` +
    `<definedName name="_xlnm.Print_Titles" localSheetId="0">'MODEL'!$1:$2</definedName>` +
    '</definedNames></workbook>';
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'xl/workbook.xml': strToU8(workbook),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  });
}

const values = { name: 'Exemplu Prevenție SRL', people: 2, head: 'Dana Rusu' };
const row = (number: number, hours: WorkbookValue, cause: WorkbookValue = '') => ({
  number,
  caen: '0119',
  hours,
  cause,
});

describe('a filled workbook', () => {
  it('writes one row per row given and moves what follows below them', () => {
    const filled = read(
      fillWorkbook(template(), { values, rows: [row(1, 6.5), row(2, 2), row(3, 0.1)] })
    );
    expect(filled.rows).toEqual([1, 2, 3, 4, 5, 6, 8, 9]);
    expect(filled.cells.get('A5')).toMatchObject({ value: '3', style: '1' });
    expect(filled.cells.get('B4')).toMatchObject({ text: '0119', style: '4' });
    expect(filled.cells.get('A6')?.text).toBe('TOTAL');
    expect(filled.cells.get('C6')).toMatchObject({ formula: 'SUM(C3:C5)', value: '8.6' });
    expect(filled.cells.get('D6')?.value).toBe('2');
    expect(filled.cells.get('C9')?.text).toBe('Dana Rusu');
    expect(filled.merges).toEqual(['A1:D1', 'A8:B8', 'C9:D9']);
    expect(filled.dimension).toBe('A1:D9');
    expect(filled.names).toEqual({
      '_xlnm.Print_Area': "'MODEL'!$A$1:$D$9",
      '_xlnm.Print_Titles': "'MODEL'!$1:$2",
    });
  });

  it('keeps the text around a placeholder, escaped once', () => {
    const filled = read(
      fillWorkbook(template(), { values: { ...values, name: 'A & B <test>' }, rows: [row(1, 1)] })
    );
    expect(filled.cells.get('A1')?.text).toBe('Denumirea: A &amp; B &lt;test&gt; &amp; asociații');
  });

  it('leaves a cleared cell empty, with its borders', () => {
    const filled = read(fillWorkbook(template(), { values, rows: [row(1, null, null)] }));
    expect(filled.cells.get('C3')).toEqual({ style: '1' });
    expect(filled.cells.get('D3')).toEqual({ style: '1' });
    expect(filled.cells.get('C4')).toMatchObject({ formula: 'SUM(C3:C3)', value: '0' });
  });

  it('prints one empty row when there are no rows, so the sums keep their range', () => {
    const filled = read(fillWorkbook(template(), { values, rows: [] }));
    expect(filled.rows).toEqual([1, 2, 3, 4, 6, 7]);
    expect(filled.cells.get('A3')).toEqual({ style: '1' });
    expect(filled.cells.get('C4')).toMatchObject({ formula: 'SUM(C3:C3)', value: '0' });
    expect(filled.sheet).not.toContain('{{');
  });

  it('writes text as given, line breaks included, and drops what XML cannot hold', () => {
    const filled = read(
      fillWorkbook(template(), { values, rows: [row(1, 1, 'Cădere\nde la înălțime\u0007')] })
    );
    expect(filled.cells.get('D3')?.text).toBe('Cădere\nde la înălțime');
  });

  it('refuses a page break in a template without a page setup to put it after', () => {
    expect(() => fillWorkbook(template(), { values, rows: [], pageBreakBefore: 6 })).toThrow(
      /page setup/
    );
  });

  it('refuses a placeholder it has no value for', () => {
    expect(() => fillWorkbook(template(), { values: { name: 'X' }, rows: [] })).toThrow(/people/);
    expect(() =>
      fillWorkbook(template(), { values, rows: [{ number: 1, caen: '0119', hours: 1 }] })
    ).toThrow(/row\.cause|cause/);
  });
});

describe('the Timiș template', () => {
  const header = {
    serviceName: 'Exemplu Prevenție SRL',
    reportNumber: '12',
    reportDate: '08.07.2026',
    locality: 'Timișoara',
    address: 'Str. Exemplului nr. 1',
    county: 'Timiș',
    postalCode: '300001',
    phone: '0256 000 000',
    fax: '',
    email: 'contact@example.ro',
    cui: 'RO10000008',
    tradeRegisterNumber: 'J35/100/2020',
    tradeRegisterDate: '01.02.2020',
    certificateNumber: '7',
    certificateDate: '03.04.2021',
    semesterNumber: '01',
    year: '2026',
    'totals.people': 2,
    legalRepresentative: 'Administrator, Ion Exemplu',
    headOfServiceName: 'Dana Rusu',
  };
  const client = (number: number, workAccidents: number) => ({
    number,
    activities: 'Art. 15 alin. (1) pct. 1, 7 din H.G. 1425/2006',
    beneficiary: `Client Exemplu ${number} SRL`,
    caen: '0119',
    employees: 10,
    participants: 8,
    eventsYes: workAccidents,
    eventsNo: 0,
    minorAccidents: 0,
    workAccidents,
    commuteAccidents: 0,
    dangerousIncidents: 0,
    occupationalDiseases: 0,
    cause: '',
    people: 'Dana Rusu',
    hours: 4.5,
    controls: '',
    remarks: '',
  });

  it('fills the header, the client rows, the TOTAL row and the signatures', () => {
    const filled = read(
      fillWorkbook(itmWorkbookTemplate('timis'), {
        values: header,
        rows: [client(1, 0), client(2, 1), client(3, 0)],
      })
    );
    expect(filled.sheet).not.toContain('{{');
    expect(filled.cells.get('A2')?.text).toBe('Denumirea: Exemplu Prevenție SRL');
    expect(filled.cells.get('O2')?.text).toBe('Nr 12 /08.07.2026 *1)');
    expect(filled.cells.get('A10')?.text).toBe('Semestrul 01 /2026');
    expect(filled.cells.get('D17')?.text).toBe('0119');
    expect(filled.cells.get('J17')?.value).toBe('1');
    expect(filled.cells.get('C19')?.text).toBe('TOTAL');
    expect(filled.cells.get('G19')).toMatchObject({ formula: 'SUM(G16:G18)', value: '1' });
    expect(filled.cells.get('H19')).toMatchObject({ formula: 'SUM(H16:H18)', value: '0' });
    expect(filled.cells.get('P19')).toMatchObject({ formula: 'SUM(P16:P18)', value: '13.5' });
    expect(filled.cells.get('O19')?.value).toBe('2');
    expect(filled.cells.get('B21')?.text).toBe('Titularul certificatului *3)');
    expect(filled.cells.get('C23')?.text).toBe('Administrator, Ion Exemplu');
    expect(filled.cells.get('P23')?.text).toBe('Dana Rusu');
    expect(filled.merges).toContain('P21:R21');
    expect(filled.merges).toContain('P23:R23');
    expect(filled.names['_xlnm.Print_Area']).toBe("'MODEL RAPORT'!$A$1:$R$23");
    expect(filled.names['_xlnm.Print_Titles']).toBe("'MODEL RAPORT'!$12:$15");
    expect(filled.sheet).not.toContain('<rowBreaks');
  });

  it('starts a new page at the signatures when asked, wherever the rows moved them', () => {
    const filled = read(
      fillWorkbook(itmWorkbookTemplate('timis'), {
        values: header,
        rows: [client(1, 0), client(2, 1), client(3, 0)],
        pageBreakBefore: 19,
      })
    );
    expect(filled.sheet).toMatch(
      /<pageSetup [^>]*\/><rowBreaks count="1" manualBreakCount="1"><brk id="20" max="16383" man="1"\/><\/rowBreaks><\/worksheet>$/
    );
  });
});

describe('the Bihor template', () => {
  const header = {
    serviceName: 'Exemplu Prevenție SRL',
    reportNumber: '12',
    reportDate: '08.07.2026',
    locality: 'Oradea',
    address: 'Str. Exemplului nr. 1',
    county: 'Bihor',
    postalCode: '410001',
    phone: '0259 000 000',
    fax: '',
    email: 'contact@example.ro',
    cui: 'RO10000008',
    tradeRegisterNumber: 'J05/100/2020',
    tradeRegisterDate: '01.02.2020',
    certificateNumber: '7',
    certificateDate: '03.04.2021',
    legalRepresentative: 'Administrator, Ion Exemplu',
    headOfServiceName: 'Dana Rusu',
  };
  const client = (number: number, workAccidents: number) => ({
    number,
    activities: '1;7',
    beneficiary: `Client Exemplu ${number} SRL`,
    caen: '0119',
    employees: 10,
    participants: 8,
    eventsYes: workAccidents,
    eventsNo: 0,
    minorAccidents: 0,
    workAccidents,
    commuteAccidents: 0,
    dangerousIncidents: 0,
    occupationalDiseases: 0,
    cause: '',
    people: 'Dana Rusu',
    hours: 4.5,
    controls: '',
    remarks: '',
  });

  it('fills the header, the client rows, the TOTAL row and the signatures', () => {
    const filled = read(
      fillWorkbook(itmWorkbookTemplate('bihor'), {
        values: header,
        rows: [client(1, 0), client(2, 1), client(3, 0)],
      })
    );
    expect(filled.sheet).not.toContain('{{');
    expect(filled.cells.get('A1')?.text).toBe('Nr. 12 / 08.07.2026 *1)');
    expect(filled.cells.get('A3')?.text).toBe('CUI: RO10000008');
    expect(filled.cells.get('A5')?.text).toBe(
      'Codul poştal: 410001   Telefon: 0259 000 000   Fax:    E-mail: contact@example.ro'
    );
    expect(filled.cells.get('B17')?.text).toBe('1;7');
    expect(filled.cells.get('D17')?.text).toBe('0119');
    expect(filled.cells.get('A19')?.text).toBe('TOTAL:');
    expect(filled.merges).toContain('A19:D19');
    expect(filled.cells.get('E19')).toMatchObject({ formula: 'SUM(E16:E18)', value: '30' });
    expect(filled.cells.get('F19')).toMatchObject({ formula: 'SUM(F16:F18)', value: '24' });
    expect(filled.cells.get('G19')).toMatchObject({ formula: 'SUM(G16:G18)', value: '1' });
    expect(filled.cells.get('P19')).toMatchObject({ formula: 'SUM(P16:P18)', value: '13.5' });
    expect(filled.cells.get('O19')?.text).toBeUndefined();
    expect(filled.cells.get('A21')?.text).toBe('Titularul certificatului *3)');
    expect(filled.cells.get('A22')?.text).toBe('Administrator, Ion Exemplu');
    expect(filled.merges).toContain('A23:R24');
    expect(filled.cells.get('E25')?.text).toBe('Dana Rusu');
    expect(filled.names['_xlnm.Print_Area']).toBe("'Draft'!$A$1:$R$40");
    expect(filled.names['_xlnm.Print_Titles']).toBe("'Draft'!$12:$15");
  });
});

describe('the signature labels', () => {
  it.each(['timis', 'bihor'] as const)('are the ones the %s workbook prints', (format) => {
    const sheet = strFromU8(unzipSync(itmWorkbookTemplate(format))['xl/worksheets/sheet1.xml']!);
    const { holder, head } = itmReportSignatureLabels[format];
    expect(sheet).toContain(`>${holder.join('\n')}</t>`);
    expect(sheet).toContain(`>${head.join('\n')}</t>`);
  });
});
