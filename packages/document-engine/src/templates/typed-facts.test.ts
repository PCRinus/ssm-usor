import { testMinimumActiveQuestions, testPassMarkPercent } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { documentText } from '../text';
import { read, setEntries, typesetFiles } from './read';

const texts = typesetFiles.map((file) => ({ file, text: documentText(read(file)) }));
const found = (pattern: RegExp) =>
  texts.flatMap(({ file, text }) =>
    [...text.matchAll(pattern)].map((match) => ({ file, groups: match.slice(1) }))
  );

describe('facts the templates type out', () => {
  it('cite an SSM document under its own number and title', () => {
    const citations = found(/documentul (\d+(?:\.\d+)?) – ([^:;]+)/g);
    expect(citations).toHaveLength(7);
    for (const { file, groups } of citations) {
      const [number, words] = groups;
      const cited = setEntries('ssm').find((entry) => entry.number === number);
      expect(cited, `${file}: ${number}`).toBeDefined();
      const { title } = cited!;
      const compared = Math.min(title.length, words!.length);
      expect(words!.slice(0, compared), `${file}: ${number}`).toBe(title.slice(0, compared));
    }
  });

  it('ask for the pass mark and the number of questions the app uses', () => {
    const marks = found(/(\d+)% (?:din )?răspunsuri|\(minimum (\d+)%\)/g);
    expect([...new Set(marks.map(({ file }) => file))].sort()).toEqual([
      '5.1_test_hiring.docx',
      'fire/1.2_fire_decision_training.docx',
      'fire/4.1_fire_test_hiring.docx',
      'fire/4.2_fire_test_annual.docx',
      'fisa_test.docx',
    ]);
    for (const { file, groups } of marks)
      expect(Number(groups[0] ?? groups[1]), file).toBe(testPassMarkPercent);
    const counts = found(/test grilă de minimum (\d+) întrebări/g);
    expect(counts).toHaveLength(2);
    for (const { file, groups } of counts)
      expect(Number(groups[0]), file).toBe(testMinimumActiveQuestions);
  });
});
