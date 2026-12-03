import { emptyRiskSheetAnswers } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import {
  buildDocumentContext,
  type DocumentFacts,
  missingDocumentData,
  waitingDocuments,
} from './context';
import { facts, officeId, workshopId } from './context.fixture';
import { riskFactorSheetGaps, unansweredRiskSheets } from './risk-factor-sheets';

const [accountant, welder] = facts.jobPositions as [
  DocumentFacts['jobPositions'][number],
  DocumentFacts['jobPositions'][number],
];
const withSheets = (changes: Partial<DocumentFacts['riskSheets']>): DocumentFacts => ({
  ...facts,
  riskSheets: { ...facts.riskSheets, ...changes },
});
const workingAt = (workplaceIds: (string | null)[]) =>
  withSheets({ workplacesOf: { ...facts.riskSheets.workplacesOf, [welder.id]: workplaceIds } });
const sheetsOf = (variant: DocumentFacts) => buildDocumentContext(variant).riskFactorSheets!;
const buildingsOf = (variant: DocumentFacts) =>
  sheetsOf(variant).sheets[1]!.buildings.map(({ building }) => building);

describe('the sheets of document 14', () => {
  it('are one per current post, in the order of the positions table', () => {
    expect(sheetsOf(facts).sheets.map(({ positionId, post }) => [positionId, post])).toEqual([
      [accountant.id, 'Contabil'],
      [welder.id, 'Sudor'],
    ]);
    expect(sheetsOf(facts).unit).toEqual({
      address: 'Timișoara, județul Timiș, Str. Gheorghe Lazăr 24',
      phone: '0722 111 222',
    });
  });

  it('print a dash for a phone the client does not have', () => {
    expect(sheetsOf({ ...facts, client: { ...facts.client, contactPhone: null } }).unit.phone).toBe(
      '—'
    );
  });

  it("take the post's equipment from document 6", () => {
    expect(sheetsOf(facts).sheets.map((sheet) => sheet.individualProtection)).toEqual([
      'nu este cazul',
      'Mască de sudură; Mănuși de sudor; Mască de unică folosință',
    ]);
  });

  it("describe the workplaces of the post's workers, the registered office for one without", () => {
    expect(buildingsOf(facts)).toEqual([' – Punct de lucru „Atelier Ghiroda”', ' – Sediu social']);
    expect(buildingsOf(workingAt([workshopId]))).toEqual(['']);
    expect(sheetsOf(workingAt([])).sheets[1]!.place).toBe('Sediu social');
  });

  it('describe the other workplaces while nothing is done at the registered office', () => {
    const variant = workingAt([]);
    const sheet = sheetsOf({
      ...variant,
      workplaces: variant.workplaces.map((workplace) =>
        workplace.id === officeId ? { ...workplace, officeHasActivity: false } : workplace
      ),
    }).sheets[1]!;
    expect(sheet.place).toBe('Punct de lucru „Atelier Ghiroda”');
  });
});

describe('what document 14 waits for', () => {
  it('is nothing once every question is answered', () => {
    expect(riskFactorSheetGaps(facts)).toEqual([]);
    expect(waitingDocuments(facts)).toEqual([]);
  });

  it('is a post with a question unanswered, for this document alone', () => {
    const variant = withSheets({
      answers: {
        ...facts.riskSheets.answers,
        [welder.id]: { ...facts.riskSheets.answers[welder.id]!, noise: null },
      },
    });
    expect(unansweredRiskSheets(variant)).toEqual({
      positions: [{ id: welder.id, name: 'Sudor' }],
      workplaces: [],
    });
    expect(missingDocumentData(variant)).toEqual([]);
    expect(missingDocumentData(variant, 'ssm_duties')).toEqual([]);
    expect(missingDocumentData(variant, 'risk_factor_sheets')).toEqual([
      'risk_factor_sheets.positions',
    ]);
    expect(buildDocumentContext(variant)).not.toHaveProperty('riskFactorSheets');
  });

  it('is a post nobody opened, whose answers have no row', () => {
    expect(
      unansweredRiskSheets(withSheets({ answers: {} })).positions.map(({ name }) => name)
    ).toEqual(['Contabil', 'Sudor']);
    expect(
      riskFactorSheetGaps(withSheets({ answers: { [accountant.id]: emptyRiskSheetAnswers } }))
    ).toEqual(['risk_factor_sheets.positions']);
  });

  it('is a workplace only when a sheet describes it', () => {
    const unanswered = withSheets({
      workplaces: { [officeId]: facts.riskSheets.workplaces[officeId]! },
    });
    expect(unansweredRiskSheets(unanswered).workplaces).toEqual([
      { id: workshopId, name: 'Atelier Ghiroda' },
    ]);
    expect(
      unansweredRiskSheets({
        ...unanswered,
        riskSheets: {
          ...unanswered.riskSheets,
          workplacesOf: { [accountant.id]: [officeId], [welder.id]: [null] },
        },
      }).workplaces
    ).toEqual([]);
  });

  it('is a workplace to describe, while the client has none', () => {
    const variant = { ...facts, workplaces: [] };
    expect(riskFactorSheetGaps(variant)).toEqual(['risk_factor_sheets.workplaces']);
    expect(unansweredRiskSheets(variant).workplaces).toEqual([]);
  });
});
