import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { fullContext, sparseContext, workAccidentSamples } from '../tools/work-accident-samples';
import { renderDocument, type TemplateData, templatePlaceholders } from './render';
import { documentText } from './text';
import { buildWorkAccidentDocumentData, workAccidentTypeKeys } from './work-accidents';

const templates = Object.values(workAccidentTypeKeys);
const read = (typeKey: string) =>
  new Uint8Array(readFileSync(new URL(`../templates/${typeKey}.docx`, import.meta.url)));
const printed = (typeKey: string, data: TemplateData) =>
  documentText(renderDocument(read(typeKey), data));

const full = buildWorkAccidentDocumentData(fullContext);
const sparse = buildWorkAccidentDocumentData(sparseContext);

// A loop's names are relative to its items, so an item's keys count without the loop's path.
const known = (data: object, prefix = ''): string[] =>
  Object.entries(data).flatMap(([key, value]) => {
    if (Array.isArray(value)) {
      return [`${prefix}${key}`, ...value.flatMap((item: object) => known(item))];
    }
    return value !== null && typeof value === 'object'
      ? [`${prefix}${key}`, ...known(value as object, `${prefix}${key}.`)]
      : [`${prefix}${key}`];
  });

describe('the data of an accident case', () => {
  it('names a victim surname first and counts their age and seniority on the day of the event', () => {
    expect(full.victims[0]).toMatchObject({
      name: 'MIHĂILESCU Andrei',
      age: '34 de ani',
      workSeniority: '14 ani și 3 luni',
      occupationSeniority: '7 ani și 9 luni',
      workplaceSeniority: '5 ani și 5 luni',
    });
  });

  it('opens another block of three victims for a fourth, numbering on', () => {
    expect(full.victimGroups).toHaveLength(1);
    expect(sparse.victimGroups).toHaveLength(2);
    expect(sparse.victimGroups[1]!.first).toMatchObject({
      number: 4,
      lastName: 'GEORGESCU-VLĂDULESCU',
    });
    expect(sparse.victimGroups[1]!.second).toMatchObject({ number: 5, lastName: '' });
  });

  it('ticks an individual accident, or a collective one of three victims or more', () => {
    expect(full.event).toMatchObject({ individualMark: '☒', collectiveMark: '☐', victimCount: '' });
    expect(sparse.event).toMatchObject({
      individualMark: '☐',
      collectiveMark: '☒',
      victimCount: '4',
      deaths: '1',
    });
  });

  it('marks a dangerous incident, which is no accident', () => {
    const incident = buildWorkAccidentDocumentData({
      ...fullContext,
      event: { ...fullContext.event, kind: 'dangerous_incident' },
    }).event;
    expect(incident).toMatchObject({
      dangerousIncident: 'X',
      individualMark: '☐',
      collectiveMark: '☐',
    });
  });

  it('says who registers each accident, and a copy of the report for each that must have one', () => {
    expect(sparse.report.registration.split('\n')).toEqual([
      'Accidentul suferit de MIHĂILESCU Andrei se înregistrează de Rapid Livrări S.R.L.',
      'Accidentul suferit de STAN Daniel se înregistrează de Rapid Livrări S.R.L.',
      'Accidentul suferit de POP Vasile se înregistrează de Imobiliara Nord S.R.L.',
      'Accidentul suferit de GEORGESCU-VLĂDULESCU Ana-Maria se înregistrează de Rapid Livrări S.R.L.',
    ]);
    expect(full.report.copies).toContain('s-a încheiat în 4 exemplare');
    const twoEmployers = buildWorkAccidentDocumentData({
      ...fullContext,
      victims: [
        ...fullContext.victims,
        {
          ...fullContext.victims[0]!,
          lastName: 'Pop',
          firstName: 'Vasile',
          employerName: 'Imobiliara Nord S.R.L.',
          registeredBy: 'Imobiliara Nord S.R.L.',
        },
      ],
    }).report.copies;
    expect(twoEmployers).toContain('s-a încheiat în 6 exemplare');
    expect(twoEmployers).toContain('– un exemplar pentru Imobiliara Nord S.R.L., angajatorul');
    expect(twoEmployers).toContain('– câte un exemplar pentru fiecare victimă.');
  });

  it('leaves the copies to be written for an accident the commission of an employer does not investigate', () => {
    expect(sparse.report.copies).toBe('');
  });

  it('numbers the pages of the dossier on from one document to the next, and totals them', () => {
    expect(full.dossier.documents.map((document) => document.range)).toEqual([
      '1',
      '2–7',
      '8–9',
      '10–12',
      '13–16',
      '17–19',
    ]);
    expect(full.dossier.totalPages).toBe('19');
  });

  it('stops numbering at the first document whose pages are not counted yet', () => {
    const [first, second, ...rest] = fullContext.dossier!.documents;
    const dossier = buildWorkAccidentDocumentData({
      ...fullContext,
      dossier: { documents: [first!, { ...second!, pages: null }, ...rest] },
    }).dossier;
    expect(dossier.documents.map((document) => document.range)).toEqual(['1', '', '', '', '', '']);
    expect(dossier.totalPages).toBe('');
  });

  it('prints each employer of the report once, the owner of the place too when it employs a victim', () => {
    const employers = buildWorkAccidentDocumentData({
      ...fullContext,
      victims: [
        ...fullContext.victims,
        {
          ...fullContext.victims[0]!,
          employerName: 'Imobiliara Nord S.R.L.',
          registeredBy: 'Imobiliara Nord S.R.L.',
        },
      ],
    }).report.employers;
    expect(employers.map((employer) => employer.legalName)).toEqual([
      'Imobiliara Nord S.R.L.',
      'Rapid Livrări S.R.L.',
    ]);
  });

  it('leaves rows to fill in by hand where a list is still empty', () => {
    expect(sparse.commission.blankRows).toHaveLength(3);
    expect(sparse.sceneChanges.blankRows).toHaveLength(3);
    expect(sparse.report.blankMeasures).toHaveLength(3);
    expect(sparse.dossier.blankRows).toHaveLength(8);
    expect(full.commission.blankRows).toEqual([]);
  });

  it('prints a death with its date as the consequence of an accident', () => {
    expect(sparse.event.consequences.split('\n').at(-1)).toBe(
      'GEORGESCU-VLĂDULESCU Ana-Maria: deces, la data de 04.12.2026'
    );
  });
});

describe.each(templates)('the template %s', (typeKey) => {
  it('asks only for what the data of a case has', () => {
    const names = new Set([...known(full), ...known(sparse), '$index']);
    expect(templatePlaceholders(read(typeKey)).filter((name) => !names.has(name))).toEqual([]);
  });

  it.each(workAccidentSamples())('prints the $label sample whole', ({ data }) => {
    expect(printed(typeKey, data)).not.toContain('{{');
  });
});

describe('the documents of an accident case', () => {
  it('print a line to write on in a sentence, where the case lacks the fact', () => {
    expect(printed(workAccidentTypeKeys.sceneNote, sparse)).toContain(
      'Încheiată astăzi, __________, ora ______, la depozitul din Str. Fabricii nr. 12'
    );
    expect(printed(workAccidentTypeKeys.commissionAppointment, sparse)).toContain(
      'DECIZIA nr. ______ din __________'
    );
  });

  it('have the witnesses sign the scene note, as the model of the ITM Iași does', () => {
    expect(printed(workAccidentTypeKeys.sceneNote, full)).toContain('Semnăturile martorilor');
  });

  it('give annex 13 a block for every three victims', () => {
    const one = printed(workAccidentTypeKeys.communication, full);
    const four = printed(workAccidentTypeKeys.communication, sparse);
    expect(one).toContain('Victima 3');
    expect(one).not.toContain('Victima 4');
    expect(four).toContain('Victima 6');
    expect(four).toContain('GEORGESCU-VLĂDULESCU');
  });

  it('print the statement as annex 14 does, and its typed copy certified by a member', () => {
    const statement = printed(workAccidentTypeKeys.statement, full);
    for (const line of [
      'Anexa nr. 14 la Normele metodologice de aplicare a Legii 319/2006',
      'Dată în fața mea/noastră, azi',
      'Membru comisie de cercetare/inspector de muncă',
      'Posesor legitimație nr.',
      'Membrii comisiei de cercetare a evenimentului',
      'fiul (fiica) lui',
      'declar următoarele:',
      'Semnătura,',
    ]) {
      expect(statement).toContain(line);
    }
    expect(statement).not.toContain('DECLARAȚIE – continuare');
    const paper = printed(workAccidentTypeKeys.statement, sparse);
    expect(paper).toContain('DECLARAȚIE – continuare');
    expect(paper.match(/Semnătura,/g)).toHaveLength(2);
    const copy = printed(workAccidentTypeKeys.statementCopy, full);
    expect(copy).toContain('Conform cu originalul,');
    expect(copy).toContain('Cristina Dobre');
  });

  it('give the report every chapter of art. 128, in its order', () => {
    const lines = printed(workAccidentTypeKeys.investigationReport, full).split('\n');
    const chapters = lines
      .map((line) => /^([a-w])\) /.exec(line)?.[1])
      .filter((letter) => letter !== undefined);
    expect(chapters).toEqual([...'abcdefghijklmnopqrstuvw']);
  });

  it('leave room for the stamp beside the employer’s signature', () => {
    for (const typeKey of [
      workAccidentTypeKeys.commissionAppointment,
      workAccidentTypeKeys.sceneNote,
      workAccidentTypeKeys.sceneChanges,
      workAccidentTypeKeys.investigationReport,
      workAccidentTypeKeys.coverLetter,
    ]) {
      expect(printed(typeKey, full)).toContain('semnătura și ștampila');
    }
  });
});
