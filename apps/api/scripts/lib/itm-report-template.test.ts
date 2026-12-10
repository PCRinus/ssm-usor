import { readFileSync } from 'node:fs';

import {
  documentText,
  itmReportSignatureFields,
  itmReportSignatureLabels,
} from '@ssm-usor/document-engine';
import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { sampleReport } from '../../src/modules/itm-reports/document.fixture';
import { renderItmReport } from '../../src/modules/itm-reports/render';

// Lives with the scripts because it reads the repository's files, which the Worker's own
// code cannot: the Word formats' templates, merged with what the API gives them.

const templateOf = (typeKey: string) =>
  new Uint8Array(readFileSync(new URL(`other/${typeKey}.docx`, templatesUrl)));
const template = templateOf('itm_semiannual_report');
const services = { readWordTemplate: async (typeKey: string) => templateOf(typeKey), pdf: null };
const wordsIn = (text: string, word: string) =>
  text.match(new RegExp(`\\b${word}\\b`, 'g'))?.length ?? 0;
const rowsWithEvents = sampleReport.rows.filter((row) => (row.values.eventsYes ?? 0) > 0).length;

describe('the standard report template', () => {
  it('prints the header, every client and the totals', async () => {
    const { bytes } = await renderItmReport(sampleReport, 'file', services);
    const text = documentText(bytes);
    expect(text).toContain('Denumirea: Exemplu Prevenție SRL');
    expect(text).toContain('Nr. 118/08.07.2026*1)');
    expect(text).toContain('Sediu: Str. Exemplului nr. 10, Timișoara, județul Timiș');
    expect(text).toContain('Codul poștal: 300100   Telefon: 0256 000 111   Fax: ');
    expect(text).toContain(
      'Nr. înregistrare în Registrul comerțului: J35/1000/2019 din data 14.03.2019'
    );
    expect(text).toContain('Certificat de abilitare nr. 42 din 02.06.2020');
    expect(text).toContain('Semestrul I anul 2026');
    for (const row of sampleReport.rows) expect(text).toContain(row.values.beneficiary!);
    expect(text).toContain('Nefolosirea echipamentului individual de protecție');
    expect(text).toContain('12,5');
    expect(text).toContain('20,5');
    expect(text).toContain('Administrator, Ioana Exemplescu');
    expect(text).toContain('Radu Probescu');
    expect(text).not.toContain('{{');
  });

  it('keeps the wording of the annex, footnote *2) as amended in 2010, the controls column numbered 16', async () => {
    const text = documentText(template);
    expect(text).toContain(
      '*2) Se vor completa activitățile de prevenire și protecție desfășurate, dintre cele prevăzute la art. 15 din normele metodologice.'
    );
    expect(text).toMatch(/14\s*15\s*16\s*17/);
    for (const line of Object.values(itmReportSignatureLabels.standard).flat()) {
      expect(text).toContain(line);
    }
    expect(text).toContain('*4) Numele și prenumele conducătorului și semnătura.');
    expect(text).not.toMatch(/ssmusor|SSM Ușor/i);
  });

  it('ends the table at the TOTAL row and keeps the signatures with the legend and the notes', () => {
    const xml = strFromU8(unzipSync(template)['word/document.xml']!);
    expect(xml.match(/<w:tbl>/g)).toHaveLength(1);
    const afterTable = xml.slice(xml.indexOf('</w:tbl>')).match(/<w:p>[\s\S]*?<\/w:p>/g)!;
    expect(afterTable.at(-1)).toContain('*4) Numele');
    for (const paragraph of afterTable.slice(0, -1)) expect(paragraph).toContain('<w:keepNext/>');
  });
});

describe('the Caraș-Severin report template', () => {
  const caras = templateOf('itm_semiannual_report_caras_severin');

  it('prints the header, every client, DA or NU and the totals', async () => {
    const report = { ...sampleReport, format: 'caras_severin' as const };
    const text = documentText((await renderItmReport(report, 'file', services)).bytes);
    expect(text).toContain('Denumirea: Exemplu Prevenție SRL');
    expect(text).toContain('Nr. 118/08.07.2026');
    expect(text).toContain('RAPORT DE ACTIVITATE PENTRU SEMESTRUL I ANUL 2026');
    for (const row of sampleReport.rows) expect(text).toContain(row.values.beneficiary!);
    const blank = documentText(caras);
    expect(wordsIn(text, 'DA') - wordsIn(blank, 'DA')).toBe(rowsWithEvents);
    expect(wordsIn(text, 'NU') - wordsIn(blank, 'NU')).toBe(
      sampleReport.rows.length - rowsWithEvents
    );
    expect(text).toContain('20,5');
    expect(text).toContain('Radu Probescu');
    expect(text).not.toContain('{{');
  });

  it('keeps the signature labels and the notes on cols. 1, 13 and 16', () => {
    const text = documentText(caras);
    for (const line of Object.values(itmReportSignatureLabels.caras_severin).flat()) {
      expect(text).toContain(line);
    }
    expect(text).toMatch(/Col\.\s*1/);
    expect(text).toMatch(/Col\.\s*13/);
    expect(text).toMatch(/Col\.\s*16/);
    expect(text).toMatch(/14\s*15\s*16\s*17/);
    expect(text).not.toMatch(/ssmusor|SSM Ușor/i);
  });
});

describe('the Brașov report template', () => {
  const brasov = templateOf('itm_semiannual_report_brasov');

  it('prints the header without fax or trade-register date, every client, an X and the totals', async () => {
    const report = { ...sampleReport, format: 'brasov' as const };
    const text = documentText((await renderItmReport(report, 'file', services)).bytes);
    expect(text).toContain('Denumirea: Exemplu Prevenție SRL');
    expect(text).toContain('Anexa nr. 10 la HG 1425/2006');
    expect(text).toContain('Nr. 118/08.07.2026 *1)');
    expect(text).toContain('Cod poștal: 300100,  Telefon: 0256 000 111');
    expect(text).not.toContain('Fax');
    expect(text).toContain('Nr. înregistrare în Registrul Comerțului: J35/1000/2019');
    expect(text).not.toContain('14.03.2019');
    expect(text).toContain('Semestrul I / Anul 2026');
    for (const row of sampleReport.rows) expect(text).toContain(row.values.beneficiary!);
    expect(wordsIn(text, 'X') - wordsIn(documentText(brasov), 'X')).toBe(sampleReport.rows.length);
    expect(text).toContain('20,5');
    expect(text).toContain('Radu Probescu');
    expect(text).not.toContain('{{');
  });

  it('keeps the signature labels, the A–C legend and the controls column numbered 16', () => {
    const text = documentText(brasov);
    for (const line of Object.values(itmReportSignatureLabels.brasov).flat()) {
      expect(text).toContain(line);
    }
    expect(text).toContain('A = profilul de activitate');
    expect(text).toContain('Accidente de traseu');
    expect(text).not.toContain('circulație');
    expect(text).toMatch(/14\s*15\s*16\s*\{\{#rows\}\}/);
    expect(text).not.toMatch(/ssmusor|SSM Ușor/i);
  });
});

describe.each([
  ['standard', 'itm_semiannual_report'],
  ['caras_severin', 'itm_semiannual_report_caras_severin'],
  ['brasov', 'itm_semiannual_report_brasov'],
] as const)('the %s template signed in the app', (format, typeKey) => {
  const xmlOf = (docx: Uint8Array) => strFromU8(unzipSync(docx)['word/document.xml']!);
  const fields = Object.values(itmReportSignatureFields);

  it('holds a text control per signature field, named for it, in the form alone', () => {
    const xml = xmlOf(templateOf(typeKey));
    const form = xml.slice(xml.indexOf('{{#form.on}}'), xml.lastIndexOf('{{/form.on}}'));
    for (const field of fields) {
      expect(form).toContain(`<w:alias w:val="${field}"/><w:tag w:val="${field}"/>`);
      expect(xml.split(`w:val="${field}"`)).toHaveLength(3);
    }
    expect(form).toContain('<w:text/>');
  });

  it('prints the names once and no field in the file', async () => {
    const report = { ...sampleReport, format };
    const { bytes } = await renderItmReport(report, 'file', services);
    for (const field of fields) expect(xmlOf(bytes)).not.toContain(field);
    expect(documentText(bytes).split('Administrator, Ioana Exemplescu')).toHaveLength(2);
  });
});
