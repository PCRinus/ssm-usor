import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { fullContext, sparseContext, workAccidentSamples } from '../tools/work-accident-samples';
import { templateCitations } from './citations';
import { renderDocument, type TemplateData, templatePlaceholders } from './render';
import { entries, read as readTemplate } from './templates/read';
import { documentText } from './text';
import { buildWorkAccidentDocumentData, workAccidentTypeKeys } from './work-accidents';

const templates = Object.values(workAccidentTypeKeys);
const read = (typeKey: string) =>
  readTemplate(entries.find((entry) => entry.typeKey === typeKey)!.path);
const printed = (typeKey: string, data: TemplateData) =>
  documentText(renderDocument(read(typeKey), data));

const full = buildWorkAccidentDocumentData(fullContext);
const sparse = buildWorkAccidentDocumentData(sparseContext);
const placeOwner = fullContext.event.placeOwner!;
const secondVictim = {
  ...fullContext.victims[0]!,
  lastName: 'Pop',
  firstName: 'Vasile',
  employerName: placeOwner.legalName,
};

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
      victims: [...fullContext.victims, secondVictim],
    }).report.copies;
    expect(twoEmployers).toContain('s-a încheiat în 6 exemplare');
    expect(twoEmployers).toContain(
      '– un exemplar pentru Rapid Livrări S.R.L., angajatorul care înregistrează accidentul;'
    );
    expect(twoEmployers).toContain(
      '– un exemplar pentru Imobiliara Nord S.R.L., angajatorul victimei;'
    );
    expect(twoEmployers).toContain('– câte un exemplar pentru fiecare victimă.');
    expect(twoEmployers.match(/angajatorul care înregistrează accidentul/g)).toHaveLength(1);
  });

  it('leaves the copies blank when the case is moved to the ITM', () => {
    const data = buildWorkAccidentDocumentData({ ...fullContext, route: 'itm' });
    expect(data.report.copies).toBe('');
  });

  it('uses the article 130 finding in chapters q and r and leaves chapter u for the actual copies', () => {
    const data = buildWorkAccidentDocumentData({
      ...fullContext,
      report: {
        ...fullContext.report!,
        workAccident: false,
      },
    });
    const report = printed(workAccidentTypeKeys.investigationReport, data);
    const finding =
      'Accidentul nu întrunește condițiile pentru a fi încadrat ca accident de muncă.';
    expect(report.match(new RegExp(finding, 'g'))).toHaveLength(2);
    expect(report).not.toContain('se înregistrează de Rapid Livrări');
    expect(report).not.toContain('un exemplar pentru');
    expect(data.report.copies).toBe('');
  });

  it.each([
    ['passport', 'pașaport'],
    ['residence_permit', 'permis de ședere'],
  ] as const)(
    'prints the %s kind beside its number, not after „seria”, and leaves an unknown issuer out',
    (type, label) => {
      const statement = fullContext.statement!;
      const data = buildWorkAccidentDocumentData({
        ...fullContext,
        statement: {
          ...statement,
          declarant: {
            ...statement.declarant,
            identityDocument: { ...statement.declarant.identityDocument!, type, issuedBy: null },
          },
        },
      });
      expect(data.statement.declarant.identity).toEqual({
        series: 'CJ',
        number: `123456 (${label})`,
        issuedOn: '11.05.2020',
      });
    }
  );

  it('uses annex 13 marital codes and keeps the full marital status in the report', () => {
    const data = buildWorkAccidentDocumentData({
      ...fullContext,
      victims: [
        fullContext.victims[0]!,
        { ...secondVictim, maritalStatus: 'divorced' },
        { ...secondVictim, maritalStatus: 'single' },
        { ...secondVictim, maritalStatus: 'widowed' },
      ],
    });
    const [first, second] = data.victimGroups;
    expect(
      [first!.first, first!.second, first!.third, second!.first].map(
        (victim) => victim?.maritalStatus
      )
    ).toEqual(['C', 'D', 'N', 'N']);
    expect(data.victims[3]?.maritalStatus).toBe('văduv(ă)');
  });

  it('uses the place owner’s contact details when it employs a victim', () => {
    const data = buildWorkAccidentDocumentData({
      ...fullContext,
      victims: [...fullContext.victims, secondVictim],
    });
    expect(data.victimEmployers).toContainEqual({
      legalName: placeOwner.legalName,
      address: placeOwner.address,
      phone: placeOwner.phone,
    });
  });

  it('uses the place owner to appoint the commission for victims of different employers', () => {
    expect(full.appointingEmployer).toEqual(full.client);
    const context = { ...fullContext, victims: [...fullContext.victims, secondVictim] };
    const data = buildWorkAccidentDocumentData(context);
    const decision = printed(workAccidentTypeKeys.commissionAppointment, data);
    expect(decision.startsWith(placeOwner.legalName)).toBe(true);
    expect(decision).toContain(
      'Mihai Oprea, în calitate de Director general al Imobiliara Nord S.R.L.'
    );
    expect(decision).toContain('semnătura\nMihai Oprea');
    expect(printed(workAccidentTypeKeys.investigationReport, data)).toContain(
      'Decizia nr. ______ din __________ a Imobiliara Nord S.R.L.'
    );
    expect(
      buildWorkAccidentDocumentData({ ...context, appointingEmployer: context.client })
        .appointingEmployer
    ).toEqual(full.client);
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
    expect(sparse.dossier.blankRows).toHaveLength(8);
    expect(full.commission.blankRows).toEqual([]);
  });

  it('prints each victim consequence in the communication summary', () => {
    expect(sparse.event.consequences.split('\n').at(-1)).toBe(
      'GEORGESCU-VLĂDULESCU Ana-Maria: deces'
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

  it('name the owner of a place outside the client once in the scene note, and on a statement where the place has no name', () => {
    const outside = {
      ...fullContext,
      statement: undefined,
      event: { ...fullContext.event, place: { ...fullContext.event.place, name: null } },
    };
    const note = printed(workAccidentTypeKeys.sceneNote, buildWorkAccidentDocumentData(outside));
    expect(note).toContain(
      'la lângă rampa de descărcare, la gura de scurgere fără capac, Bd. Muncii nr. 80, Cluj-Napoca, jud. Cluj, aparținând Imobiliara Nord S.R.L., de'
    );
    expect(note.match(/Imobiliara Nord/g)).toHaveLength(1);

    const statement = buildWorkAccidentDocumentData({
      ...outside,
      statement: fullContext.statement,
    });
    expect(statement.event.place).toContain('capac, Imobiliara Nord S.R.L., Bd. Muncii');
    expect(statement.statement.workplace).toBe('Imobiliara Nord S.R.L.');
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
    expect(one.indexOf('Numele/Funcția persoanei care comunică')).toBeGreaterThan(
      one.indexOf('Prenume')
    );
    expect(four.match(/Numele\/Funcția persoanei care comunică/g)).toHaveLength(1);
    expect(one).toContain('Starea civilă:\nC - căsătorit\nD - divorțat\nN - necăsătorit');
  });

  it('print the statement as annex 14 does, and its typed copy certified by a member', () => {
    const statement = printed(workAccidentTypeKeys.statement, full);
    for (const line of [
      'Anexa nr. 14 la Normele metodologice de aplicare a Legii 319/2006',
      'Dată în fața mea/noastră, azi',
      'Membru comisie de cercetare/inspector de muncă',
      'Conține 2 pagini',
      'Posesor legitimație nr. ______/______',
      'Membrii comisiei de cercetare a evenimentului',
      'fiul (fiica) lui',
      'strada\nObservatorului',
      'posesor al BI/CI seria\nCJ',
      'eliberat(ă) la data de\n11.05.2020, SPCLEP Cluj-Napoca',
      'declar următoarele:',
      'Semnătura,',
    ]) {
      expect(statement).toContain(line);
    }
    expect(statement.indexOf('sectorul')).toBeGreaterThan(statement.indexOf('\nap.'));
    expect(statement).not.toContain('eliberat(ă) de');
    expect(statement).not.toContain('DECLARAȚIE – continuare');
    const paper = printed(workAccidentTypeKeys.statement, sparse);
    expect(paper).toContain('DECLARAȚIE – continuare');
    expect(paper).toContain('Posesor legitimație nr. ______/______');
    expect(paper.match(/Semnătura,/g)).toHaveLength(2);
    const copy = printed(workAccidentTypeKeys.statementCopy, full);
    expect(copy).toContain('strada\nObservatorului');
    expect(copy).toContain('Conform cu originalul,\nmembru al comisiei de cercetare');
    expect(copy).toContain('Cristina Dobre');
  });

  it('prints the minor statement without the commission box and with „Persoana care a luat declarația”', () => {
    const minor = buildWorkAccidentDocumentData({ ...fullContext, route: 'minor' });
    const statement = printed(workAccidentTypeKeys.statement, minor);
    expect(statement).toContain('Dată în fața mea/noastră, azi');
    expect(statement).toContain('Persoana care a luat declarația');
    expect(statement).not.toContain('Membru comisie de cercetare/inspector de muncă');
    expect(statement).not.toContain('Membrii comisiei de cercetare a evenimentului');
    const copy = printed(workAccidentTypeKeys.statementCopy, minor);
    expect(copy).toContain('Persoana care a luat declarația');
    expect(copy).not.toContain('Membrii comisiei de cercetare a evenimentului');
    expect(copy).toContain('Conform cu originalul,\npersoana care a luat declarația');
    expect(copy).not.toContain('membru al comisiei de cercetare');
  });

  it('print the art. 134 declaration with no identity boxes and no commission rubric', () => {
    const declaration = printed(workAccidentTypeKeys.medicalDeclaration, full);
    for (const line of [
      'DECLARAȚIE',
      'declar următoarele despre data, locul, modul și împrejurările',
      'Semnătura,',
      'art. 134 alin. (1) din H.G. 1425/2006',
    ]) {
      expect(declaration).toContain(line);
    }
    for (const line of [
      'Anexa nr. 14',
      'Dată în fața mea/noastră',
      'Membrii comisiei',
      'fiul (fiica) lui',
      'CNP',
      'BI/CI',
      'Conține',
    ]) {
      expect(declaration).not.toContain(line);
    }
  });

  it.each([
    [workAccidentTypeKeys.communication, 'Anexa 13', 'COMUNICAREA EVENIMENTELOR'],
    [workAccidentTypeKeys.statement, 'Anexa 14', 'NOTĂ: Când rândurile pentru declarație'],
  ])('indexes the official annex for %s', (typeKey, locator, quote) => {
    expect(
      templateCitations({
        manifest: 'other',
        file: `${typeKey}.docx`,
        typeKey,
        source: read(typeKey),
      })
    ).toContainEqual(
      expect.objectContaining({
        form: 'quote',
        act: 'hg-1425-2006',
        locator,
        text: expect.stringContaining(quote),
      })
    );
  });

  it('turn the statement’s signing spaces and its rubric’s day, and the copy’s, into fields when drawn as a form', () => {
    const controls = (typeKey: string, on: boolean) => {
      const xml = new PizZip(renderDocument(read(typeKey), { ...full, form: { on } }))
        .file('word/document.xml')!
        .asText();
      return [...xml.matchAll(/<w:alias w:val="([^"]+)"\/>/g)].map((match) => match[1]);
    };
    expect(controls(workAccidentTypeKeys.statement, true)).toEqual([
      'statement_date_member',
      'statement_sig_member',
      'statement_sig_declarant',
    ]);
    expect(controls(workAccidentTypeKeys.statementCopy, true)).toEqual(['copy_sig_member']);
    expect(controls(workAccidentTypeKeys.medicalDeclaration, true)).toEqual([
      'statement_sig_declarant',
    ]);
    expect(controls(workAccidentTypeKeys.statement, false)).toEqual([]);
    expect(printed(workAccidentTypeKeys.statement, full)).toContain('semnătura');
  });

  it('give the report every chapter of art. 128, in its order', () => {
    const lines = printed(workAccidentTypeKeys.investigationReport, full).split('\n');
    const chapters = lines
      .map((line) => /^([a-w])\) /.exec(line)?.[1])
      .filter((letter) => letter !== undefined);
    expect(chapters).toEqual([...'abcdefghijklmnopqrstuvw']);
  });

  it('ask the employer for a signature, not for a stamp', () => {
    for (const typeKey of [
      workAccidentTypeKeys.commissionAppointment,
      workAccidentTypeKeys.sceneNote,
      workAccidentTypeKeys.sceneChanges,
      workAccidentTypeKeys.investigationReport,
      workAccidentTypeKeys.coverLetter,
    ]) {
      const text = printed(typeKey, full);
      expect(text).toMatch(/^semnătura$/m);
      expect(text).not.toMatch(/ștampil/i);
    }
  });
});
