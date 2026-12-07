import { describe, expect, it } from 'vitest';

import {
  fiamCodeLists,
  fiamMaterialAgents,
  type FiamOption,
  fiamOptionKey,
  searchFiamCodes,
  searchFiamMaterialAgents,
} from './fiam-codes';
import corrections from './fiam-source-corrections.fixture.json' with { type: 'json' };

const counts = {
  accidentScope: 2,
  accidentType: 2,
  activityFrequency: 3,
  activityParticipation: 2,
  activityTraining: 3,
  bodyPart: 41,
  citizenship: 4,
  contact: 48,
  county: 42,
  deviation: 52,
  employerType: 8,
  employmentStatus: 14,
  enterpriseSize: 7,
  environmentCauses: 57,
  equipmentCauses: 63,
  eventHour: 24,
  geographicLocation: 42,
  incapacityEnding: 3,
  injuryType: 46,
  invalidityGrade: 3,
  legalForm: 12,
  maritalStatus: 4,
  materialSuffix: 8,
  ownership: 9,
  physicalActivity: 40,
  region: 8,
  rescue: 2,
  safetyOrganization: 5,
  sex: 2,
  shiftHour: 24,
  shiftLength: 4,
  taskCauses: 17,
  weekday: 7,
  workerCauses: 30,
  workEnvironment: 63,
  workingProcess: 36,
  workstation: 4,
} satisfies Record<keyof typeof fiamCodeLists, number>;

describe('FIAM classifications', () => {
  it.each(Object.entries(fiamCodeLists))('%s has the published options once', (name, options) => {
    expect(options).toHaveLength(counts[name as keyof typeof counts]);
    expect(new Set(options.map(fiamOptionKey)).size).toBe(options.length);
  });

  it('joins the county and region codes as printed in Annex 3', () => {
    const regions = new Set(fiamCodeLists.region.map(({ code }) => code));
    for (const county of fiamCodeLists.county) {
      expect(regions.has(county.regionCode)).toBe(true);
      expect(county.geographicCode).toBe(county.regionCode + county.code);
      expect(fiamCodeLists.geographicLocation).toContainEqual({
        code: county.geographicCode,
        label: county.label,
        regionCode: county.regionCode,
        countyCode: county.code,
      });
    }
  });

  it('keeps each printed material-agent row under an existing parent', () => {
    expect(fiamMaterialAgents).toHaveLength(1476);
    expect(new Set(fiamMaterialAgents.map(fiamOptionKey)).size).toBe(fiamMaterialAgents.length);
    const codes = new Set(fiamMaterialAgents.map(({ code }) => code));

    for (const { rowId, code, parentCode } of fiamMaterialAgents) {
      expect(code).toMatch(/^\d{2}\.\d{2}\.\d{2}\.(?:\d{2}|0[A-HXY])$/);
      expect(rowId).toMatch(new RegExp(`^${code.replaceAll('.', '\\.')}(?::[2-9]|:[1-9]\\d+)?$`));
      const [group, classCode, detail] = code.split('.');
      const parents = [
        `${group}.${classCode}.${detail}.00`,
        `${group}.${classCode}.00.00`,
        `${group}.00.00.00`,
      ];
      expect(parentCode).toBe(
        parents.find((parent) => parent !== code && codes.has(parent)) ?? null
      );
    }
  });

  it('offers every printed meaning of a repeated code as its own row', () => {
    expect(searchFiamMaterialAgents('06.14.01')).toEqual([
      expect.objectContaining({ rowId: '06.14.01.00', label: 'Seringi, ace' }),
      expect.objectContaining({ rowId: '06.14.01.00:2', label: 'Forcepsi' }),
    ]);
    expect(searchFiamMaterialAgents('forcepsi')).toEqual([
      expect.objectContaining({ code: '06.14.01.00', rowId: '06.14.01.00:2' }),
    ]);
    expect(searchFiamMaterialAgents('11.09.05').map(({ rowId, label }) => [rowId, label])).toEqual([
      ['11.09.05.00', 'Ustensile de depozitare (la rece)'],
      ['11.09.05.00:2', 'Ustensile de depozitare (la rece)'],
      ['11.09.05.00:3', 'Pubele, lăzi de gunoi'],
    ]);
  });

  it('prints the packaging headings once, under their .00 codes', () => {
    expect(searchFiamMaterialAgents('10.16.03').map(({ code, label }) => [code, label])).toEqual([
      ['10.16.03.00', 'Mașini pentru umplerea sacilor'],
      ['10.16.03.0Y', 'Mașină de umplere a sacilor'],
    ]);
    expect(searchFiamMaterialAgents('cusut, lipit ambalajele').map(({ rowId }) => rowId)).toEqual([
      '10.16.04.00',
    ]);
  });

  it('ships the corrected labels and codes the source corrections record', () => {
    for (const { list, code, after } of corrections.classificationLabels) {
      const options: readonly FiamOption[] = fiamCodeLists[list as keyof typeof fiamCodeLists];
      expect(options.find((option) => fiamOptionKey(option) === code)?.label).toBe(after);
    }
    const codes = new Set(fiamMaterialAgents.map(({ code }) => code));
    for (const { after } of corrections.materialCodeTranscription) expect(codes).toContain(after);
  });

  it('keeps the form codes where the text edition and published scan differ', () => {
    expect(searchFiamCodes(fiamCodeLists.injuryType, '119')).toEqual([
      { code: '119', label: 'Alte tipuri de șocuri' },
    ]);
    expect(searchFiamMaterialAgents('echipamente pentru tratamentul cu pesticide')).toContainEqual(
      expect.objectContaining({ code: '10.03.01.01' })
    );
    expect(searchFiamMaterialAgents('masini de cusut, lipit ambalajele')).toContainEqual(
      expect.objectContaining({ code: '10.16.04.00' })
    );
  });

  it('finds code prefixes and accent-insensitive labels', () => {
    expect(searchFiamCodes(fiamCodeLists.workEnvironment, '013')).toEqual([
      { code: '013', label: 'Depozite, încărcare/descărcare' },
    ]);
    expect(searchFiamCodes(fiamCodeLists.county, 'BUCURESTI')).toEqual([
      expect.objectContaining({ code: '42' }),
    ]);
    expect(searchFiamMaterialAgents('03.01.02')).toEqual(searchFiamMaterialAgents('030102'));
    expect(searchFiamMaterialAgents('fantani, canale')).toContainEqual(
      expect.objectContaining({
        code: '03.01.02.00',
        label: 'Fântâni, canale',
        parentCode: '03.01.00.00',
      })
    );
    expect(searchFiamMaterialAgents('spiralelor pe caiete')).toContainEqual(
      expect.objectContaining({ code: '10.15.12.0X' })
    );
    expect(searchFiamMaterialAgents('')).toBe(fiamMaterialAgents);
  });
});
