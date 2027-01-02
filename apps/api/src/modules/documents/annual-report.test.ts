import { fireSafetyDocumentTitles } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import type { DocumentFacts } from './context';
import { facts } from './context.fixture';
import { buildFireSafetyContext, type FirePeriodRecords } from './fire-safety';

const reportOf = (variant: Partial<DocumentFacts> = {}) =>
  buildFireSafetyContext({ ...facts, currentEmployeeCount: 12, period: 20261, ...variant }).fire
    .annualReport!;

describe('the evaluation report', () => {
  it("is in a dated document's data only, for its half-year", () => {
    expect(buildFireSafetyContext({ ...facts, currentEmployeeCount: 12 }).fire).not.toHaveProperty(
      'annualReport'
    );
    expect(reportOf()).toMatchObject({
      year: 2026,
      periodTitle: 'semestrul I 2026',
      annual: false,
      covered: 'semestrul I al anului 2026',
      next: 'semestrul II al anului 2026',
    });
  });

  it('covers the second half below ten employees, its measures being for the first half of the next year', () => {
    expect(reportOf({ currentEmployeeCount: 4, period: 20262 })).toMatchObject({
      periodTitle: 'semestrul II 2026',
      annual: false,
      covered: 'semestrul II al anului 2026',
      next: 'semestrul I al anului 2027',
    });
  });

  it('covers the whole year in the second half from ten employees, as the annual report too', () => {
    expect(reportOf({ period: 20262 })).toMatchObject({
      periodTitle: 'semestrul II 2026 (raport\u00a0anual)',
      annual: true,
      covered: 'anul 2026',
      next: 'anul 2027',
    });
  });

  it('names the decisions of the set with their numbers and dates, and the people who hold the roles', () => {
    expect(reportOf()).toMatchObject({
      decisions: [
        {
          title: 'Decizia privind organizarea apărării împotriva incendiilor',
          reference: 'nr. 5 SU din 19.01.2026',
        },
        {
          title: 'Decizia privind instruirea în domeniul situațiilor de urgență',
          reference: 'nr. 6 SU din 19.01.2026',
        },
      ],
      coordinator: 'Florin Cristian TALOȘ, Administrator',
      interventionLeader: 'Ioana PETRE, Șef de echipă',
      workplaceManagers: 'Florin Cristian TALOȘ și Ioana PETRE',
      staff: [
        { label: 'Personal administrativ', posts: 'Contabil', headcount: '1 angajat' },
        { label: 'Personal de execuție', posts: 'Sudor', headcount: '5 angajați' },
      ],
      headcount: '12 angajați',
    });
  });

  it('counts the means of each workplace by kind, with the next dates of their checks', () => {
    const [office, workshop] = reportOf().workplaces;
    expect(workshop).toEqual({
      name: 'Atelier Ghiroda',
      place: 'Atelier Ghiroda, Ghiroda, județul Timiș, Str. Industriilor 4',
      rows: [
        {
          what: 'Stingător P6 – pulbere, 6 kg',
          quantity: '2 buc.',
          next: '15.01.2027, 12.03.2027',
        },
        { what: 'Stingător P50 carosabil – pulbere, 50 kg', quantity: '1 buc.', next: '—' },
        {
          what: 'Stingător G5 – dioxid de carbon (CO₂), 5 kg',
          quantity: '1 buc.',
          next: '—',
        },
        { what: 'Ladă cu nisip', quantity: '1 buc.', next: '—' },
        { what: 'Hidranți exteriori – Doi hidranți în curte', quantity: '1 instalație', next: '—' },
      ],
    });
    expect(office!.rows.at(-1)).toEqual({
      what: 'Hidranți interiori – Câte unul pe nivel',
      quantity: '1 instalație',
      next: '12.03.2027',
    });
  });

  describe('plans the training of each staff category as decision 2 does', () => {
    const monthsOf = (report: ReturnType<typeof reportOf>) =>
      report.training.map((category) => category.months);

    it('in the months of its half-year only', () => {
      expect(reportOf()).toMatchObject({
        periodicLabel: '2 ore',
        training: [
          {
            label: 'Personal administrativ',
            posts: 'Contabil',
            interval: 'la 6 luni',
            months: 'februarie',
          },
          {
            label: 'Personal de execuție',
            posts: 'Sudor',
            interval: 'la 3 luni',
            months: 'februarie, mai',
          },
        ],
        trainingPlanned: true,
        trainingDecisionLater: null,
      });
      expect(monthsOf(reportOf({ currentEmployeeCount: 4, period: 20262 }))).toEqual([
        'august',
        'august, noiembrie',
      ]);
    });

    it('in every month of the year in the annual report', () => {
      expect(monthsOf(reportOf({ period: 20262 }))).toEqual([
        'februarie, august',
        'februarie, mai, august, noiembrie',
      ]);
    });

    it('with a dash for a category that trains in no month of the half-year', () => {
      const yearly = reportOf({
        currentEmployeeCount: 4,
        period: 20262,
        fireSafety: {
          ...facts.fireSafety,
          card: { ...facts.fireSafety.card!, administrativeTrainingIntervalMonths: 12 },
        },
      });
      expect(monthsOf(yearly)[0]).toBe('—');
    });

    it('as monthly, not every one month', () => {
      const monthly = reportOf({
        fireSafety: {
          ...facts.fireSafety,
          card: { ...facts.fireSafety.card!, administrativeTrainingIntervalMonths: 1 },
        },
      });
      expect(monthly.training[0]!.interval).toBe('lunar');
    });
  });

  it("plans the controls of decision 9, the third parties' and the weighing only where they apply", () => {
    const scopes = (report: ReturnType<typeof reportOf>) =>
      report.controls.map((control) => control.scope);
    expect(scopes(reportOf())).toEqual([
      'pe tot perimetrul',
      'la persoanele fizice și juridice care desfășoară activități în perimetrul operatorului',
      'fiecare stingător de incendiu',
      'stingătoarele cu CO₂ sau agent curat, prin cântărire',
      'locul de muncă condus',
      'zona de lucru, la terminarea programului',
      'pe tot perimetrul',
    ]);
    const plain = reportOf({
      fireSafety: {
        ...facts.fireSafety,
        card: { ...facts.fireSafety.card!, hasThirdParties: false },
        equipment: facts.fireSafety.equipment.filter((unit) => unit.agent !== 'co2'),
      },
    });
    expect(scopes(plain)).toHaveLength(5);
    const designated = { ...facts.client, representativeName: 'Ana VOINEA' };
    expect(reportOf({ client: designated }).controls.at(-1)!.who).toBe(
      'Administratorul, cu coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic'
    );
    const chaired = reportOf({ client: { ...designated, representativeRole: 'Președinte' } });
    expect(chaired.controls.at(-1)!.who).toBe(
      'Conducerea, cu coordonatorul privind apărarea împotriva incendiilor și cadrul tehnic'
    );
  });

  it('has the representative who is also the coordinator control yearly in one role, as decision 9 does', () => {
    expect(reportOf().controls.at(-1)).toEqual({
      who: 'Administratorul (coordonator privind apărarea împotriva incendiilor), cu cadrul tehnic',
      interval: 'anual: ianuarie',
      scope: 'pe tot perimetrul',
    });
  });

  it("gives the controls' months inside the half-year only, and the yearly control only in its own", () => {
    const intervals = (report: ReturnType<typeof reportOf>) =>
      report.controls.map((control) => control.interval);
    expect(intervals(reportOf())).toEqual([
      'trimestrial: martie, iunie',
      'trimestrial: martie, iunie',
      'lunar',
      'la cel mult 6 luni: iunie',
      'zilnic sau pe schimb',
      'zilnic',
      'anual: ianuarie',
    ]);
    const secondHalf = reportOf({
      currentEmployeeCount: 4,
      period: 20262,
      fireSafety: { ...facts.fireSafety, generatedFromTenEmployees: ['fire_decision_control'] },
    });
    expect(intervals(secondHalf)).toEqual([
      'trimestrial: septembrie, decembrie',
      'trimestrial: septembrie, decembrie',
      'lunar',
      'la cel mult 6 luni: decembrie',
      'zilnic sau pe schimb',
      'zilnic',
    ]);
    expect(intervals(reportOf({ period: 20262 }))).toContain(
      'trimestrial: martie, iunie, septembrie, decembrie'
    );
  });

  it('plans no control while the set does not hold decision 9', () => {
    expect(reportOf({ currentEmployeeCount: 4 })).toMatchObject({
      controls: [],
      hasControls: false,
      noControls: true,
    });
  });

  it('states every document of the set but the covers and the dated ones, and counts those missing', () => {
    const report = reportOf();
    expect(report.documents.slice(0, 3)).toEqual([
      {
        title: 'Decizia privind organizarea apărării împotriva incendiilor',
        state: 'emis, rev. 1 din 19.01.2026',
      },
      {
        title: 'Decizia privind instruirea în domeniul situațiilor de urgență',
        state: 'emis, rev. 1 din 19.01.2026; în curs de actualizare, rev. 2 din 02.06.2026',
      },
      { title: 'Decizia privind lucrul cu foc deschis', state: 'neîntocmit' },
    ]);
    expect(report.documents).toContainEqual({
      title: 'Lista mijloacelor de apărare împotriva incendiilor',
      state: 'în curs de întocmire, rev. 1',
    });
    expect(report.documents.map((document) => document.title)).not.toContain(
      'Raportul de evaluare a capacității de apărare împotriva incendiilor'
    );
    expect(report.documents.some((document) => document.title.startsWith('Copertă'))).toBe(false);
    expect(report.documents).toHaveLength(26);
    expect(report).toMatchObject({
      missingCount: 23,
      allGenerated: false,
      documentsSummary:
        'Din cele 26 de documente cerute operatorului, 2 sunt emise (unul în curs de actualizare), unul este în curs de întocmire și 23 nu sunt întocmite încă.',
    });
    expect(reportOf({ currentEmployeeCount: 4 }).documents).toHaveLength(23);
    expect(
      reportOf({
        currentEmployeeCount: 4,
        fireSafety: { ...facts.fireSafety, installations: [] },
      }).documents
    ).toHaveLength(22);
  });

  it('says the documents are issued only when every one is, and what the table says otherwise', () => {
    const issuedRevision = { revision: 1, issueDate: '2026-01-19' };
    const listedTitles = reportOf().documents.map((document) => document.title);
    const everyDocument = (
      draft: { revision: number; issueDate: string } | null,
      issued: { revision: number; issueDate: string } | null = issuedRevision,
      drafts = Infinity
    ) =>
      reportOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: Object.entries(fireSafetyDocumentTitles)
            .filter(([, title]) => listedTitles.includes(title))
            .map(([typeKey, title], index) => ({
              typeKey,
              title,
              decisionNumber: null,
              period: null,
              draft: index < drafts ? draft : null,
              issued,
              issuedRevisions: [],
            })),
        },
      });
    expect(everyDocument(null)).toMatchObject({
      missingCount: 0,
      allGenerated: true,
      documentsSummary: 'Toate documentele cerute operatorului sunt emise.',
    });
    expect(everyDocument({ revision: 2, issueDate: '2026-06-02' })).toMatchObject({
      allGenerated: true,
      documentsSummary:
        'Toate documentele cerute operatorului sunt emise, iar 26 sunt în curs de actualizare.',
    });
    expect(
      everyDocument({ revision: 2, issueDate: '2026-06-02' }, issuedRevision, 1).documentsSummary
    ).toBe(
      'Toate documentele cerute operatorului sunt emise, iar unul este în curs de actualizare.'
    );
    expect(everyDocument({ revision: 1, issueDate: '2026-12-06' }, null)).toMatchObject({
      allGenerated: true,
      documentsSummary: 'Toate documentele cerute operatorului sunt în curs de întocmire.',
    });
    expect(reportOf({ fireSafety: { ...facts.fireSafety, documents: [] } }).documentsSummary).toBe(
      'Niciunul dintre documentele cerute operatorului nu este întocmit încă.'
    );
    const revised = {
      ...facts.fireSafety.documents[0]!,
      draft: { revision: 2, issueDate: '2026-06-02' },
      issued: issuedRevision,
    };
    expect(
      reportOf({ fireSafety: { ...facts.fireSafety, documents: [revised] } }).documentsSummary
    ).toContain('unul este emis (în curs de actualizare) și ');
    const alsoRevised = { ...revised, typeKey: 'fire_decision_training' as const };
    expect(
      reportOf({ fireSafety: { ...facts.fireSafety, documents: [revised, alsoRevised] } })
        .documentsSummary
    ).toContain('2 sunt emise (2 în curs de actualizare) și ');
  });

  describe('presents the decisions as they stood at the end of the time covered', () => {
    const [organization, training] = facts.fireSafety.documents;

    it('each by its newest revision issued by then', () => {
      const report = reportOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            organization!,
            {
              ...training!,
              draft: null,
              issued: { revision: 2, issueDate: '2026-09-01' },
              issuedRevisions: [
                { revision: 1, issueDate: '2026-01-19', issuedOn: '2026-01-20' },
                { revision: 2, issueDate: '2026-09-01', issuedOn: '2026-09-01' },
              ],
            },
          ],
        },
      });
      expect(report.decisions.map((decision) => decision.reference)).toEqual([
        'nr.\u00a05\u00a0SU din 19.01.2026',
        'nr.\u00a06\u00a0SU din 19.01.2026',
      ]);
      expect(report).toMatchObject({ hasDecisions: true, laterDecisions: [] });
    });

    it('names apart a decision uploaded after it, which bears no date, by the day it was issued', () => {
      const report = reportOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            {
              ...organization!,
              issued: { revision: 1, issueDate: null },
              issuedRevisions: [{ revision: 1, issueDate: null, issuedOn: '2026-09-01' }],
            },
          ],
        },
      });
      expect(report).toMatchObject({
        decisions: [],
        laterDecisions: [{ reference: 'nr.\u00a05\u00a0SU' }],
      });
    });

    it('and names apart, with their dates, those first drawn up after it, whose plans it then leaves out', () => {
      const drawnUpLater = (document: (typeof facts.fireSafety.documents)[number]) => ({
        ...document,
        draft: { revision: 1, issueDate: '2026-12-06' },
        issued: null,
        issuedRevisions: [],
      });
      const report = reportOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            organization!,
            drawnUpLater(training!),
            drawnUpLater({
              ...organization!,
              typeKey: 'fire_decision_control',
              title: 'Decizia privind controlul propriu',
              decisionNumber: 13,
            }),
          ],
        },
      });
      expect(report).toMatchObject({
        decisions: [
          {
            title: 'Decizia privind organizarea apărării împotriva incendiilor',
            reference: 'nr.\u00a05\u00a0SU din 19.01.2026',
          },
        ],
        hasDecisions: true,
        laterDecisions: [
          {
            title: 'Decizia privind instruirea în domeniul situațiilor de urgență',
            reference: 'nr.\u00a06\u00a0SU din 06.12.2026',
          },
          {
            title: 'Decizia privind controlul propriu',
            reference: 'nr.\u00a013\u00a0SU din 06.12.2026',
          },
        ],
        hasLaterDecisions: true,
        trainingPlanned: false,
        trainingDecisionLater: { reference: 'nr.\u00a06\u00a0SU din 06.12.2026' },
        controls: [],
        hasControls: false,
        noControls: false,
        controlDecisionLater: { reference: 'nr.\u00a013\u00a0SU din 06.12.2026' },
      });
    });

    it('says of a decision never issued that it is being drawn up, and plans no training without decision 2', () => {
      const report = reportOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            {
              ...organization!,
              draft: { revision: 1, issueDate: '2026-01-19' },
              issued: null,
              issuedRevisions: [],
            },
          ],
        },
      });
      expect(report).toMatchObject({
        decisions: [{ reference: 'nr.\u00a05\u00a0SU din 19.01.2026 (în curs de întocmire)' }],
        trainingPlanned: false,
        trainingDecisionLater: null,
      });
    });

    it('lists none as in force for a client taken on after the half-year', () => {
      const report = reportOf({
        period: 20252,
        fireSafety: {
          ...facts.fireSafety,
          documents: facts.fireSafety.documents.filter(
            (document) => document.typeKey !== 'fire_annual_report'
          ),
        },
      });
      expect(report).toMatchObject({
        decisions: [],
        hasDecisions: false,
        hasLaterDecisions: true,
        trainingPlanned: false,
      });
      expect(report.laterDecisions).toHaveLength(2);
    });
  });

  describe('lists the decisions issued in the time it covers', () => {
    const decisionsOf = (variant: Partial<DocumentFacts> = {}, period = 20261) =>
      reportOf({ period, ...variant });

    it('each revision issued in the half-year, with its number and date, the revision after the first', () => {
      const [organization, training] = facts.fireSafety.documents;
      const report = decisionsOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            organization!,
            {
              ...training!,
              issuedRevisions: [
                { revision: 1, issueDate: '2025-12-20', issuedOn: '2025-12-20' },
                { revision: 2, issueDate: '2026-06-02', issuedOn: '2026-06-03' },
              ],
            },
          ],
        },
      });
      expect(report.yearDecisions).toEqual([
        {
          text: 'Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a05\u00a0SU din 19.01.2026',
        },
        {
          text: 'Decizia privind instruirea în domeniul situațiilor de urgență, nr.\u00a06\u00a0SU din 02.06.2026, revizia 2',
        },
      ]);
      expect(report).toMatchObject({ hasYearDecisions: true, noYearDecisions: false });
    });

    it('by the day an uploaded revision was issued, which prints no date', () => {
      const [organization] = facts.fireSafety.documents;
      const report = decisionsOf(
        {
          fireSafety: {
            ...facts.fireSafety,
            documents: [
              {
                ...organization!,
                issuedRevisions: [{ revision: 3, issueDate: null, issuedOn: '2026-09-01' }],
              },
            ],
          },
        },
        20262
      );
      expect(report.yearDecisions).toEqual([
        {
          text: 'Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a05\u00a0SU, revizia 3',
        },
      ]);
    });

    it('the whole year in the annual report from ten employees, the second half alone below', () => {
      const [organization] = facts.fireSafety.documents;
      const twice = {
        fireSafety: {
          ...facts.fireSafety,
          documents: [
            {
              ...organization!,
              issuedRevisions: [
                { revision: 1, issueDate: '2026-01-19', issuedOn: '2026-01-19' },
                { revision: 2, issueDate: '2026-09-01', issuedOn: '2026-09-01' },
              ],
            },
          ],
        },
      };
      expect(decisionsOf(twice, 20262).yearDecisions).toHaveLength(2);
      expect(decisionsOf({ ...twice, currentEmployeeCount: 4 }, 20262).yearDecisions).toEqual([
        {
          text: 'Decizia privind organizarea apărării împotriva incendiilor, nr.\u00a05\u00a0SU din 01.09.2026, revizia 2',
        },
      ]);
    });

    it('none for a half-year with no decision issued, nor for a document that is no decision', () => {
      expect(
        decisionsOf(
          {
            fireSafety: {
              ...facts.fireSafety,
              periodRecords: { 20271: { trainings: [], passes: [] } },
            },
          },
          20271
        )
      ).toMatchObject({
        yearDecisions: [],
        hasYearDecisions: false,
        noYearDecisions: true,
      });
      const listOnly = decisionsOf({
        fireSafety: {
          ...facts.fireSafety,
          documents: facts.fireSafety.documents.map((document) =>
            document.typeKey === 'fire_means_list'
              ? {
                  ...document,
                  issuedRevisions: [
                    { revision: 1, issueDate: '2026-03-01', issuedOn: '2026-03-01' },
                  ],
                }
              : document
          ),
        },
      });
      expect(listOnly.yearDecisions.map((decision) => decision.text)).not.toContain(
        expect.stringContaining('Lista mijloacelor')
      );
    });
  });

  describe('states the trainings held in the time it covers from the training records', () => {
    const [ana, bogdan, carmen, dan] = [1, 2, 3, 4].map(
      (index) => `e1e1e1e1-0000-4000-8000-00000000010${index}`
    ) as [string, string, string, string];
    type Records = FirePeriodRecords;
    type Training = Records['trainings'][number];
    const withRecords = (records: Records): Partial<DocumentFacts> => ({
      period: 20262,
      fireSafety: { ...facts.fireSafety, periodRecords: { 20262: records } },
    });
    const passed = (employeeId: string, test: 'hiring' | 'annual', takenOn = '2026-03-10') => ({
      employeeId,
      test,
      takenOn,
    });
    const recordsOf = (trainings: Training[], passes: Records['passes'] = []) =>
      reportOf(withRecords({ trainings, passes })).trainingRecords.map(
        (paragraph) => paragraph.text
      );
    const held = (phase: Training['phase'], heldOn: string, employeeIds: string[]): Training => ({
      phase,
      heldOn,
      employeeIds,
    });

    it('per phase held, with the trainings, the employees who attended and the months of the periodic ones', () => {
      expect(
        recordsOf([
          held('introductory_general', '2026-02-02', [ana]),
          held('introductory_general', '2026-07-01', [bogdan, carmen]),
          held('workplace', '2026-02-02', [ana]),
          held('periodic', '2026-03-10', [ana, bogdan, carmen, dan]),
          held('periodic', '2026-09-15', [ana, bogdan, carmen]),
          held('periodic', '2026-09-16', [dan]),
          held('supplementary', '2026-10-05', [dan]),
        ])
      ).toEqual([
        'Potrivit evidenței instruirilor, în anul 2026 s-au efectuat: 2 instructaje introductive generale, la care au participat 3 angajați; 1 instructaj specific locului de muncă, la care a participat 1 angajat; 3 instructaje periodice, în lunile martie și septembrie, la care au participat 4 angajați; 1 instructaj suplimentar, la care a participat 1 angajat.',
      ]);
    });

    it('in the singular for one training, and only for the phases held', () => {
      expect(recordsOf([held('periodic', '2026-03-10', [ana, bogdan])])).toEqual([
        'Potrivit evidenței instruirilor, în anul 2026 s-a efectuat: 1 instructaj periodic, în luna martie, la care au participat 2 angajați.',
      ]);
    });

    it('counts no training that nobody attended', () => {
      expect(
        recordsOf([held('periodic', '2026-03-10', [ana]), held('supplementary', '2026-04-01', [])])
      ).toEqual([
        'Potrivit evidenței instruirilor, în anul 2026 s-a efectuat: 1 instructaj periodic, în luna martie, la care a participat 1 angajat.',
      ]);
      expect(
        reportOf(withRecords({ trainings: [held('periodic', '2026-03-10', [])], passes: [] }))
      ).toMatchObject({ trainingRecords: [], noTrainingRecords: true });
    });

    it('then, from the results recorded, how many employees passed each test, never who sat it', () => {
      const [, tests] = recordsOf(
        [held('periodic', '2026-03-10', [ana, bogdan, carmen, dan])],
        [
          passed(ana, 'hiring'),
          passed(ana, 'annual'),
          passed(ana, 'annual', '2026-09-15'),
          passed(bogdan, 'annual'),
        ]
      );
      expect(tests).toBe(
        'În aceeași perioadă, potrivit rezultatelor consemnate, testul la angajare a fost promovat de 1 angajat, iar testul anual de 2 angajați.'
      );
      const [, annualOnly] = recordsOf(
        [held('periodic', '2026-03-10', [ana, bogdan])],
        [passed(carmen, 'annual')]
      );
      expect(annualOnly).toBe(
        'În aceeași perioadă, potrivit rezultatelor consemnate, testul anual a fost promovat de 1 angajat.'
      );
    });

    it('in the second half alone below ten employees, from the trainings and the tests of those months', () => {
      const report = reportOf({
        ...withRecords({
          trainings: [
            held('periodic', '2026-03-10', [ana, bogdan]),
            held('periodic', '2026-09-15', [ana]),
          ],
          passes: [passed(ana, 'annual'), passed(bogdan, 'annual', '2026-09-15')],
        }),
        currentEmployeeCount: 4,
      });
      expect(report.trainingRecords.map((paragraph) => paragraph.text)).toEqual([
        'Potrivit evidenței instruirilor, în semestrul II al anului 2026 s-a efectuat: 1 instructaj periodic, în luna septembrie, la care a participat 1 angajat.',
        'În aceeași perioadă, potrivit rezultatelor consemnate, testul anual a fost promovat de 1 angajat.',
      ]);
    });

    it('says nothing of the tests when none was passed in the time covered', () => {
      expect(recordsOf([held('periodic', '2026-03-10', [ana])])).toHaveLength(1);
    });

    it('stays a gap when no training was recorded in the time covered, whatever the tests', () => {
      const report = reportOf(withRecords({ trainings: [], passes: [passed(ana, 'annual')] }));
      expect(report).toMatchObject({ trainingRecords: [], noTrainingRecords: true });
    });

    it('refuses a half-year whose records were not loaded rather than print a gap', () => {
      expect(() => reportOf({ period: 20241 })).toThrow('records of 20241 were not loaded');
    });
  });
});
