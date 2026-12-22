import { describe, expect, it } from 'vitest';

import { countWords, lengthAnnotation, lengthSummary, longTexts, sectionsOf } from './lib/length';

const words = (count: number) => Array.from({ length: count }, () => 'cuvânt').join(' ');
const file = 'apps/help/src/content/docs/clienti/index.md';

describe('countWords', () => {
  it('reads a link as its text and leaves out list marks and dashes', () => {
    expect(countWords('- **Marca** – vezi [CNP-ul](/clienti/angajati/#cnp-ul)')).toBe(3);
  });

  it.each([
    '(HG 1425/2006, norme metodologice, art. 116 alin. (7))',
    '(Legea 319/2006, art. 30 alin. (1) lit. g) și alin. (2))',
    '(H.G. nr. 1425/2006, art. 116 alin. (1¹) lit. b)–c) și alin. (1²))',
    '(art. 20 alin. (1))',
    '(Regulamentul (CE) 1907/2006, anexa II)',
  ])('leaves out the citation %s', (citation) => {
    expect(countWords(`Scrie traseul ${citation}, apoi durata.`)).toBe(4);
  });

  it('leaves out the numbers of a numbered list', () => {
    expect(countWords('1. Apasă **Adaugă**.\n2. Alege postul.')).toBe(4);
  });

  it('reads a lone "<" as text, not as the start of a tag', () => {
    expect(countWords('Scrie „< 50 V” în loc de „> 50 V”.<br />Gata')).toBe(9);
  });

  it('counts parentheses that cite no law', () => {
    expect(countWords('Fișa obiectivului (7.1) numără lucrătorii (toți).')).toBe(6);
  });
});

describe('sectionsOf', () => {
  it('splits the body at its headings and leaves out the front matter', () => {
    expect(
      sectionsOf(
        '---\ntitle: Titlu lung\n---\n\nDoar atât.\n\n## Unu\n\nun text\n\n### Doi\n\ntrei'
      )
    ).toEqual([
      { heading: '', words: 2, acts: 0 },
      { heading: 'Unu', words: 2, acts: 0 },
      { heading: 'Doi', words: 1, acts: 0 },
    ]);
  });

  it('counts an act once, however it is written', () => {
    const [section] = sectionsOf(
      '## Unu\n\n(HG 1093/2006, art. 1; H.G. nr. 1.093/2006, art. 2; Legea 319/2006, art. 5)'
    );
    expect(section?.acts).toBe(2);
  });
});

describe('longTexts', () => {
  it('names a section that grew past the limit', () => {
    expect(longTexts(file, `## Unu\n\n${words(140)}`, `## Unu\n\n${words(151)}`)).toEqual([
      { file, heading: 'Unu', words: 151, before: 140, limit: 150 },
    ]);
  });

  it('leaves alone a long section that did not grow', () => {
    expect(longTexts(file, `## Unu\n\n${words(300)}`, `## Unu\n\n${words(290)}`)).toEqual([]);
  });

  it('leaves alone a section reworded or split while the article got shorter', () => {
    const old = `## Vechi\n\n${words(600)}`;
    expect(longTexts(file, old, `## Nou\n\n${words(300)}`)).toEqual([]);
    expect(longTexts(file, old, `## Vechi\n\n${words(200)}\n\n## Nou\n\n${words(200)}`)).toEqual(
      []
    );
  });

  it('names a new section past the limit when the article grew', () => {
    const old = `## Vechi\n\n${words(100)}`;
    expect(longTexts(file, old, `${old}\n\n## Nou\n\n${words(200)}`)).toEqual([
      { file, heading: 'Nou', words: 200, before: 0, limit: 150 },
    ]);
  });

  it('gives more room to a section that cites several acts', () => {
    const law = '(HG 355/2007, art. 8; Legea 319/2006, art. 13)';
    expect(longTexts(file, '', `## Unu\n\n${words(240)} ${law}`)).toEqual([]);
    expect(longTexts(file, '', `## Unu\n\n${words(251)} ${law}`)).toHaveLength(1);
  });

  it('names an article past the limit that grew, though each section is short', () => {
    const sections = (count: number) =>
      Array.from({ length: count }, (_, index) => `## S${index}\n\n${words(100)}`).join('\n\n');
    expect(longTexts(file, sections(10), sections(11))).toEqual([
      { file, heading: null, words: 1100, before: 1000, limit: 1000 },
    ]);
    expect(longTexts(file, sections(12), sections(11))).toEqual([]);
  });
});

describe('reporting', () => {
  const grown = { file, heading: 'Unu', words: 180, before: 140, limit: 150 };

  it('annotates the article as a warning', () => {
    expect(lengthAnnotation(grown)).toMatch(
      /^::warning file=apps\/help\/src\/content\/docs\/clienti\/index\.md,title=[^:]+::The section "Unu" has 180 words, 40 more than before; the limit is 150\./
    );
  });

  it('lists each text in the summary', () => {
    expect(lengthSummary([{ ...grown, heading: null, before: 0 }])).toContain(
      '- `apps/help/src/content/docs/clienti/index.md`: The article: 180 words; the limit is 150'
    );
    expect(lengthSummary([])).toBe('');
  });
});
