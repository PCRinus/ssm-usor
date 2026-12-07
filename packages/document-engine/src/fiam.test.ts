import { describe, expect, it } from 'vitest';

import { fiamAnnexSample, fiamSample, fiamSamples } from '../tools/fiam-samples';
import { buildFiamAnnexData, buildFiamData, fiamTypeKeys } from './fiam';
import { renderDocument, templatePlaceholders } from './render';
import { buildCitationIndex, manifestEntries } from './template-store';
import { read } from './templates/read';
import { documentText } from './text';

const entries = manifestEntries().filter((entry) =>
  Object.keys(fiamSamples).some((typeKey) => typeKey === entry.typeKey)
);

describe('the FIAM templates', () => {
  it('registers both forms alongside the case documents', () => {
    expect(entries.map(({ typeKey }) => typeKey)).toEqual(Object.values(fiamTypeKeys));
    for (const entry of entries) {
      expect(entry).toMatchObject({ perCase: true, path: `case/${entry.typeKey}.docx` });
      expect(entry).not.toHaveProperty('number');
    }
  });

  it.each(Object.entries(fiamSamples))(
    'prints all choices for %s and ticks the selected ones',
    (typeKey, data) => {
      const source = read(`case/${typeKey}.docx`);
      const checks = Object.entries(data.checks).flatMap(([field, options]) =>
        Object.keys(options).map((code) => `checks.${field}.${code}`)
      );
      expect(
        templatePlaceholders(source)
          .filter((name) => name.startsWith('checks.'))
          .sort()
      ).toEqual(checks.sort());
      const text = documentText(renderDocument(source, data));
      const selected = Object.values(data.checks).flatMap(Object.values).filter(Boolean).length;
      const booleanBoxes = typeKey === fiamTypeKeys.form ? 12 : 0;
      const checkedBooleans = typeKey === fiamTypeKeys.form ? 2 : 0;
      expect(text.match(/[☒☐]/g)).toHaveLength(checks.length + booleanBoxes);
      expect(text.match(/☒/g)).toHaveLength(selected + checkedBooleans);
      expect(text).toContain('MIHĂILESCU');
      expect(text).not.toContain('{{');
    }
  );

  it('defaults annex A1 to the same employer-seat ITM as FIAM A2', () => {
    const data = buildFiamData({
      ...fiamSample,
      inspection: { ...fiamSample.inspection, approvingItm: 'ITM CLUJ' },
    });
    const main = documentText(renderDocument(read('case/work_accident_fiam.docx'), data));
    expect(main).toMatch(/Cod județ.*42.*BUCUREȘTI/);
    expect(main).toMatch(/I\.T\.M\..*ITM CLUJ/);
    const annex = documentText(
      renderDocument(
        read('case/work_accident_fiam_annex.docx'),
        fiamSamples.work_accident_fiam_annex
      )
    );
    expect(annex).toMatch(/Cod județ.*42.*BUCUREȘTI/);
    expect(annex).toContain(fiamAnnexSample.fiam.number);
    expect(annex).not.toContain('Organizarea activit.');
  });

  it('allows the annex registering ITM to be edited', () => {
    const data = buildFiamAnnexData({
      ...fiamAnnexSample,
      case: { ...fiamAnnexSample.case, registeringItm: { code: '13', name: 'CLUJ' } },
    });
    const annex = documentText(renderDocument(read('case/work_accident_fiam_annex.docx'), data));
    expect(annex).toMatch(/Cod județ.*13.*CLUJ/);
  });

  it('refuses a choice or material agent that is not in its published list', () => {
    expect(() => buildFiamData({ ...fiamSample, choices: { J1: 'unknown' } })).toThrow(
      'Unknown FIAM J1 choice: unknown'
    );
    expect(() => buildFiamData({ ...fiamSample, choices: { K23a: ['08', 'unknown'] } })).toThrow(
      'Unknown FIAM K23a choice: unknown'
    );
    expect(() => buildFiamAnnexData({ ...fiamAnnexSample, choices: { C1: 'unknown' } })).toThrow(
      'Unknown FIAM C1 choice: unknown'
    );
    expect(() =>
      buildFiamData({ ...fiamSample, case: { ...fiamSample.case, contactAgent: '06.14.01.00:9' } })
    ).toThrow('Unknown FIAM material agent: 06.14.01.00:9');
  });

  it('prints the label of the selected row where the published code repeats', () => {
    const data = buildFiamData({
      ...fiamSample,
      case: {
        ...fiamSample.case,
        physicalAgent: '06.14.01.00:2',
        deviationAgent: '11.04.02.00:2',
        contactAgent: '14.07.02.00:2',
      },
    });
    expect(data.case.physicalAgent).toEqual({ name: 'Forcepsi', code: '06.14.01.00' });
    const printed = documentText(renderDocument(read('case/work_accident_fiam.docx'), data));
    expect(printed).toContain('\nForcepsi\nCod:  06.14.01.00\n');
    expect(printed).toContain('\nAlte dispozitive mobile acționate manual\nCod:  11.04.02.00\n');
    expect(printed).toMatch(
      /\nProduse pentru tratamente în agricultură \(.*\)\nCod: {2}14\.07\.02\.00\n/
    );
    expect(printed).not.toMatch(/\n(?:Seringi, ace|Motostivuitoare|Alimente)\nCod:/);
  });

  it('leaves the material-agent fields blank when no row is chosen', () => {
    const data = buildFiamData({
      ...fiamSample,
      case: { ...fiamSample.case, physicalAgent: '', deviationAgent: '', contactAgent: '' },
    });
    expect(data.case.deviationAgent).toEqual({ name: '', code: '' });
  });

  it('keeps at least five secondary CAEN rows and prints additional activities', () => {
    expect(fiamSamples.work_accident_fiam.employer.otherCaen).toHaveLength(5);
    const activities = Array.from({ length: 6 }, (_, index) => ({
      division: '01',
      group: '012',
      class: `012${index + 1}`,
    }));
    const data = buildFiamData({
      ...fiamSample,
      employer: { ...fiamSample.employer, otherCaen: activities },
    });
    const text = documentText(renderDocument(read('case/work_accident_fiam.docx'), data));
    expect(text).toContain(activities.at(-1)?.class);
  });

  it('indexes the order’s form and classification annexes and the registration article', () => {
    const { citations } = buildCitationIndex();
    for (const [typeKey, annex] of [
      [fiamTypeKeys.form, 'Anexa 1'],
      [fiamTypeKeys.annex, 'Anexa 2'],
    ]) {
      expect(citations.filter((item) => item.typeKey === typeKey)).toMatchObject([
        { act: 'ordin-3-2007', form: 'reference', locator: annex },
        { act: 'ordin-3-2007', form: 'reference', locator: 'Anexa 3' },
        { act: 'hg-1425-2006', form: 'reference', article: '140' },
      ]);
    }
  });
});
