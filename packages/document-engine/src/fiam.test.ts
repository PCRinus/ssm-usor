import { describe, expect, it } from 'vitest';

import { fiamAnnexSample, fiamSample, fiamSamples } from '../tools/fiam-samples';
import { buildFiamData, fiamTypeKeys } from './fiam';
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

  it('prints the employer-seat, approving and registering inspectorates from separate fields', () => {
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
    expect(annex).toMatch(/Cod județ.*13.*CLUJ/);
    expect(annex).toContain(fiamAnnexSample.fiam.number);
    expect(annex).not.toContain('Organizarea activit.');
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
