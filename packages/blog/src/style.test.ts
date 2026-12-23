import { describe, expect, it } from 'vitest';

import { styleChanges } from './style';

const image =
  "![Axă: termenele de 10 și 15 zile.](../../assets/blog/posts/x-1.svg 'Pașii (art. 38).')";

const before = {
  title: 'T',
  description: 'D',
  lede: 'Afli în 10 zile ce trimiți.',
  body: [
    'Pe scurt, raportul se trimite în **15 zile** (art. 34 alin. (2)).',
    '',
    '## Ce pui în dosar?',
    '',
    '- cererea (art. 38);',
    '- dovada pregătirii, după art. 80¹.',
    '',
    image,
    '',
    '1. Trimiți.',
    '2. Păstrezi copia.',
  ].join('\n'),
};

const edit = (from: string, to: string) => ({ ...before, body: before.body.replace(from, to) });

describe('styleChanges', () => {
  it('takes a rewording that keeps the facts and the layout', () => {
    expect(
      styleChanges(before, {
        ...edit('Pe scurt, raportul se trimite', 'Trimiți raportul'),
        lede: 'Afli ce trimiți, în 10 zile.',
      })
    ).toEqual([]);
  });

  it('takes a number moved from the lede into the body', () => {
    expect(
      styleChanges(before, { ...edit('Trimiți.', 'Trimiți în 10 zile.'), lede: 'Afli ce trimiți.' })
    ).toEqual([]);
  });

  it('refuses an image line changed, dropped or moved', () => {
    expect(styleChanges(before, edit('Pașii', 'Etapele'))).toEqual([
      'the image lines differ (1 before, 1 after)',
    ]);
    expect(styleChanges(before, edit(`${image}\n`, ''))).toContain(
      'the image lines differ (1 before, 0 after)'
    );
    const second = "![Al doilea.](../../assets/blog/posts/x-2.svg 'Doi.')";
    const two = { ...before, body: `${before.body}\n\n${second}` };
    const swapped = {
      ...two,
      body: two.body.replace(image, '@').replace(second, image).replace('@', second),
    };
    expect(styleChanges(two, swapped)).toEqual(['the image lines differ (2 before, 2 after)']);
  });

  it('refuses a cited article lost or added', () => {
    expect(styleChanges(before, edit(' (art. 34 alin. (2))', ''))).toEqual([
      'the cited articles differ (lost: 34; added: none)',
      'the numbers differ (lost: 34, 2; added: none)',
    ]);
    expect(
      styleChanges(before, edit('(art. 34 alin. (2))', '(art. 34 alin. (2), art. 41)'))
    ).toEqual([
      'the cited articles differ (lost: none; added: 41)',
      'the numbers differ (lost: none; added: 41)',
    ]);
  });

  it('counts numbers as a multiset, so a repeated one dropped is caught', () => {
    expect(styleChanges(before, { ...before, lede: 'Afli ce trimiți.' })).toEqual([
      'the numbers differ (lost: 10; added: none)',
    ]);
  });

  it('refuses a superscript index lost', () => {
    expect(styleChanges(before, edit('art. 80¹', 'art. 80'))).toEqual([
      'the cited articles differ (lost: 80^1; added: 80)',
      'the numbers differ (lost: ¹; added: none)',
    ]);
  });

  it('refuses a heading or a list item merged away', () => {
    expect(styleChanges(before, edit('## Ce pui în dosar?\n\n', ''))).toEqual([
      'the headings went from 1 to 0',
    ]);
    expect(
      styleChanges(before, edit('1. Trimiți.\n2. Păstrezi copia.', 'Trimiți și păstrezi copia.'))
    ).toEqual(['the numbers differ (lost: 1, 2; added: none)', 'the list items went from 4 to 2']);
  });

  it('refuses a link dropped, added or pointed elsewhere', () => {
    const linked = edit('Păstrezi copia.', 'Păstrezi [copia](/plan-de-evacuare/).');
    const rewording = linked.body.replace('[copia]', '[o copie]');
    expect(styleChanges(linked, { ...linked, body: rewording })).toEqual([]);
    expect(styleChanges(linked, before)).toEqual([
      'the links differ (lost: /plan-de-evacuare/; added: none)',
    ]);
    expect(styleChanges(before, linked)).toEqual([
      'the links differ (lost: none; added: /plan-de-evacuare/)',
    ]);
  });
});
