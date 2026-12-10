import { readFileSync } from 'node:fs';

import { documentText, itmReportSignatureLabels } from '@ssm-usor/document-engine';
import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { sampleReport } from '../../src/modules/itm-reports/document.fixture';
import { renderItmReport } from '../../src/modules/itm-reports/render';

// Lives with the scripts because it reads the repository's files, which the Worker's own
// code cannot: the standard report's template, merged with what the API gives it.

const template = new Uint8Array(
  readFileSync(new URL('other/itm_semiannual_report.docx', templatesUrl))
);
const services = { readStandardTemplate: async () => template, pdf: null };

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
