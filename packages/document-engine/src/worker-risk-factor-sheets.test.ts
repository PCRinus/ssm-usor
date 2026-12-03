import { medicalExams } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { constructionSheets, officeSheets } from '../tools/risk-factor-sheet-samples';
import { setSamples } from '../tools/set-samples';
import {
  ana,
  client,
  copiesOf,
  issued,
  longNamed,
  workerRiskFactorSheetSamples,
} from '../tools/worker-risk-factor-sheet-samples';
import { renderDocument } from './render';
import type { PrintedRiskFactorSheet } from './risk-factor-sheets';
import { read } from './templates/read';
import { documentText } from './text';
import { buildRiskSheetCopies, onCurrentForm } from './worker-risk-factor-sheets';

const plain = (text: string) => text.replaceAll('\u00a0', ' ').replace(/ +/g, ' ');
const rendered = (data: Record<string, unknown>, file = 'fisa_medicina_muncii.docx') =>
  plain(documentText(renderDocument(read(file), data)));
const copy = (...given: Parameters<typeof copiesOf>) => copiesOf(...given).copies[0]!;

// The model of H.G. 355/2007 annex 2, in its order.
const requestFields = [
  'de solicitare a examenului medical la angajare',
  'Subsemnatul',
  'angajator la întreprinderea/societatea comercială/unitatea',
  'adresa:',
  'tel.:',
  'fax: —',
  'Cod CAEN și domeniu de activitate:',
  'solicit examen medical de medicina muncii pentru:',
  'ANGAJARE',
  'CONTROL MEDICAL PERIODIC',
  'ADAPTARE',
  'RELUAREA MUNCII',
  'SUPRAVEGHERE SPECIALĂ',
  'LA CERERE',
  'SCHIMBAREA LOCULUI DE MUNCĂ',
  'ALTELE',
  'conform legislației de securitate și sănătate în muncă în vigoare, pentru:',
  'domnul/doamna',
  'născut/ă la',
  'CNP:',
  'având profesiunea/ocupația de:',
  'și care urmează a fi/este angajat/ă în funcția:',
  'la locul de muncă:',
  'din secția (atelier, compartiment etc.)',
  'Persoana examinată urmează să efectueze activitatea profesională la un loc/post de muncă ce prezintă riscurile profesionale detaliate în Fișa de identificare a factorilor de risc profesional, anexată prezentei cereri.',
  'Data',
  'Semnătura și ștampila angajatorului',
];

describe("a worker's copy", () => {
  it.each(workerRiskFactorSheetSamples())('merges the $label sample', ({ data }) => {
    const text = rendered(data);
    expect(text).not.toContain('{{');
    for (const { workerName, workerCnp } of data.copies) {
      expect(text).toContain(`NUMELE ȘI PRENUMELE LUCRĂTORULUI: ${workerName}`);
      expect(text).toContain(`CNP: ${workerCnp}`);
    }
  });

  it("says what its post's sheet in document 14 says, but for the worker's own lines", () => {
    const data = copiesOf(null, { ...ana, sheet: officeSheets.sheets[0]! });
    const issued = rendered(
      {
        ...setSamples[0]!.data,
        client: data.client,
        issueDate: data.issueDate,
        riskFactorSheets: officeSheets,
      },
      '14_risk_factor_sheets.docx'
    );
    const sheet = issued.slice(issued.indexOf('Unitatea:'), issued.indexOf('Angajator,'));
    const lines = rendered(data).split('\n');
    expect(sheet.split('\n').filter((line) => line && !lines.includes(line))).toEqual([
      'NUMELE ȘI PRENUMELE LUCRĂTORULUI: se completează la trimiterea la examenul medical',
      'CNP: se completează la trimiterea la examenul medical',
      'NAVETĂ: se completează la trimiterea la examenul medical',
    ]);
  });

  it.each([
    [25, 'da ☒, câte ore/zi? 50 de minute (25 de minute la dus și tot atât la întors); nu ☐'],
    [60, 'da ☒, câte ore/zi? 2 ore (1 oră la dus și tot atât la întors); nu ☐'],
    [35, 'da ☒, câte ore/zi? 1 oră și 10 minute (35 de minute la dus și tot atât la întors); nu ☐'],
    [null, 'da ☐, câte ore/zi? ____________________; nu ☐'],
  ])(
    'counts a commute of %s minutes both ways, and never reads a blank as none',
    (minutes, line) => {
      expect(plain(copy(null, { ...ana, commuteMinutes: minutes }).commute)).toBe(line);
    }
  );

  it('is on the current form only with an answer for every field, those of the rows too', () => {
    const sheet = officeSheets.sheets[0]!;
    expect(onCurrentForm(sheet)).toBe(true);
    const withoutNoise = Object.entries(sheet).filter(([name]) => name !== 'noise');
    expect(onCurrentForm(Object.fromEntries(withoutNoise) as PrintedRiskFactorSheet)).toBe(false);
    const dusts = sheet.dusts.map(({ agent, below }) => ({ agent, below }));
    const chemicals = sheet.chemicals.map(({ agent, below }) => ({ agent, below }));
    expect(onCurrentForm({ ...sheet, dusts, chemicals } as unknown as PrintedRiskFactorSheet)).toBe(
      false
    );
  });
});

describe('the exam request', () => {
  it("prints the model's fields, in the model's order", () => {
    const text = rendered(copiesOf('hiring', ana));
    let at = text.indexOf('de solicitare');
    for (const field of requestFields) {
      const found = text.indexOf(field, at);
      expect(found, field).not.toBe(-1);
      at = found + field.length;
    }
  });

  it.each(medicalExams)('ticks the box of %s alone', (exam) => {
    const boxes = copy(exam, ana)
      .request!.examLines.map(({ exams }) => exams)
      .join('');
    expect(boxes.match(/[☐☒]/g)!.map((each) => each === '☒')).toEqual(
      medicalExams.map((each) => each === exam)
    );
  });

  it('leaves a line for what the client has not recorded', () => {
    const unknown = { representativeName: null, representativeRole: ' ', address: '', phone: null };
    const data = buildRiskSheetCopies({
      issued,
      client: { ...client, ...unknown },
      request: 'hiring',
      workers: [ana],
    });
    const line = '____________________';
    expect(data.riskFactorSheets.unit).toEqual({ address: line, phone: line });
    expect(data.client).toMatchObject({ representativeName: line, representativeRole: line });
  });

  it("names the worker's own workplace where the post has several, else the sheet's", () => {
    const sheet = constructionSheets.sheets[0]!;
    const workplace = 'Punct de lucru „Atelier”';
    expect(copy('hiring', { ...ana, sheet, workplace }).request!.workplace).toBe(workplace);
    expect(copy('hiring', { ...ana, sheet, workplace: null }).request!.workplace).toBe(sheet.place);
    expect(copy('hiring', { ...ana, workplace }).request!.workplace).toBe('Birou');
  });

  it.each(medicalExams)('cites the articles on hiring only where they apply: %s', (exam) => {
    const basis = rendered(copiesOf(exam, ana))
      .split('\n')
      .find((line) => line.includes('anexa nr. 2'));
    expect(basis).toBe(
      exam === 'hiring' || exam === 'workplace_change'
        ? 'Temei legal: art. 15 din H.G. 355/2007, art. 16 alin. (1) din H.G. 355/2007; modelul din anexa nr. 2 la H.G. 355/2007.'
        : 'Temei legal: modelul din anexa nr. 2 la H.G. 355/2007.'
    );
  });

  it('is left out when not asked for', () => {
    expect(rendered(copiesOf(null, ana))).not.toContain('solicit examen medical');
  });

  it('reads the birth date from the CNP, and leaves a line for what nobody wrote', () => {
    expect(copy('hiring', longNamed).request).toMatchObject({
      born: '14.03.1985',
      occupation: '____________________',
      contractTitle: longNamed.contractTitle,
    });
    const foreign = { ...longNamed, cnp: `7${longNamed.cnp.slice(1)}` };
    expect(copy('hiring', foreign).request!.born).toBe('____________________');
  });
});
