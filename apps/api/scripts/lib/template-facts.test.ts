import { readdirSync, readFileSync } from 'node:fs';

import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import {
  fireControlMonths,
  fireOwnInstructionsChapters,
  generalTrainingChapters,
  monthNames,
  ownInstructionsChapters,
} from '../../src/modules/documents/themes';

// The training themes cite chapters of 3.1, 2.1 and the IPSU as article ranges written into the
// code and the 4.1 template (ADR 014, ADR 019); an article added to any of them moves them.

const fireOwnInstructions = 'fire/2.1_fire_own_instructions.docx';

function documentXml(file: string) {
  return new PizZip(readFileSync(new URL(file, templatesUrl))).file('word/document.xml')!.asText();
}

function articlesByChapter(file: string) {
  const xml = documentXml(file);
  const paragraphs = (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((paragraph) => {
    const numbering = /<w:pPr>[\s\S]*?<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(paragraph)?.[1] ?? '';
    const level = /<w:ilvl w:val="(\d+)"\/>/.exec(numbering)?.[1];
    const numId = /<w:numId w:val="(\d+)"\/>/.exec(numbering)?.[1];
    let text = '';
    paragraph.replace(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g, (_, run: string) => {
      text += run;
      return '';
    });
    return { list: level === '0' && numId && numId !== '0' ? numId : null, text: text.trim() };
  });
  const counts = new Map<string, number>();
  for (const { list } of paragraphs) if (list) counts.set(list, (counts.get(list) ?? 0) + 1);
  const articles = [...counts].sort((a, b) => b[1] - a[1])[0]![0];

  const chapterStarts: number[] = [];
  const texts = new Map<number, string>();
  let count = 0;
  const sections: string[] = [];
  for (const paragraph of paragraphs) {
    // "Capitolul. X." also occurs, with a dot after the word.
    if (/^(Capitolul|CAPITOLUL)\b/.test(paragraph.text)) chapterStarts.push(count + 1);
    // An article printed in one of two wordings (IPSU art. 14, by headcount) is written twice,
    // its `{{^…}}` wording after its `{{#…}}` one, and numbered once in either document.
    if (paragraph.list === articles && !sections.some((tag) => tag.startsWith('^'))) count += 1;
    texts.set(count, `${texts.get(count) ?? ''}${paragraph.text}\n`);
    for (const [, kind, name] of paragraph.text.matchAll(/\{\{([#^/])([^{}]+)\}\}/g)) {
      if (kind === '/') sections.pop();
      else sections.push(`${kind}${name}`);
    }
  }
  return { chapterStarts, total: count, texts };
}

describe('the chapters the training themes cite', () => {
  it('fall where the own instructions template has them, chapter XIII being the annexes', () => {
    expect(articlesByChapter('3.1_own_instructions.docx')).toMatchObject({
      chapterStarts: [
        ...ownInstructionsChapters.chapterStarts,
        ownInstructionsChapters.articleCount + 1,
      ],
      total: ownInstructionsChapters.articleCount,
    });
  });

  it('fall where the general training material template has them', () => {
    expect(articlesByChapter('2.1_general_training_material.docx')).toMatchObject({
      chapterStarts: [...generalTrainingChapters.chapterStarts],
      total: generalTrainingChapters.articleCount,
    });
  });

  it('fall where the fire-safety own instructions template has them, chapter XXIV being the annexes', () => {
    expect(articlesByChapter(fireOwnInstructions)).toMatchObject({
      chapterStarts: [
        ...fireOwnInstructionsChapters.chapterStarts,
        fireOwnInstructionsChapters.articleCount + 1,
      ],
      total: fireOwnInstructionsChapters.articleCount,
    });
  });

  it('are the chapters the fire-safety training themes template prints, each once', () => {
    const text = documentXml('fire/3.1_fire_training_themes.docx')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '');
    const { chapterStarts: starts, total } = articlesByChapter(fireOwnInstructions);
    const chapterStarts = starts.filter((start) => start <= total);
    const chapters = chapterStarts.map((start, index) => [
      start,
      (chapterStarts[index + 1] ?? total + 1) - 1,
    ]);
    const rows = [...text.matchAll(/^IPSU art\. (\d+)(?:–(\d+))?(?=$|\{\{#)/gm)].map(
      ([, from, to]) => [Number(from), Number(to ?? from)]
    );
    expect([...rows].sort((a, b) => a[0]! - b[0]!)).toEqual(chapters);
    const summaries = [
      ...text.matchAll(/^Conținutul materialului de instruire: IPSU art\. ([^;]+);/gm),
    ]
      .flatMap(([, list]) => list!.split(', '))
      .map((range) => range.split('–').map(Number));
    const covered = summaries.flatMap(([from, to]) =>
      Array.from({ length: (to ?? from!) - from! + 1 }, (_, index) => from! + index)
    );
    expect([...covered].sort((a, b) => a - b)).toEqual(
      Array.from({ length: total }, (_, index) => index + 1)
    );
    for (const [from, to] of summaries) {
      expect(chapterStarts).toContain(from);
      expect([...chapterStarts.slice(1).map((start) => start - 1), total]).toContain(to ?? from);
    }
  });

  it('are the ranges the training themes template prints', () => {
    const text = documentXml('4.1_training_themes.docx')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '');
    const printed = (prefix: string) =>
      [...text.matchAll(new RegExp(`^${prefix} Art\\. (\\d+)(?: – (\\d+))?$`, 'gm'))].map(
        ([, from, to]) => [Number(from), Number(to ?? from)]
      );
    const ranges = (file: string) => {
      const { chapterStarts, total } = articlesByChapter(file);
      const starts = chapterStarts.filter((start) => start <= total);
      return starts.map((start, index) => [start, (starts[index + 1] ?? total + 1) - 1]);
    };

    expect(printed('I\\.P\\.S\\.S\\.M\\.')).toEqual(ranges('3.1_own_instructions.docx'));
    expect(printed('MISSMIG')).toEqual(ranges('2.1_general_training_material.docx'));
    expect(text).toContain(
      `I.P.S.S.M. Art.\u00a01\u00a0–\u00a0${articlesByChapter('3.1_own_instructions.docx').total};`
    );
  });
});

// The built-in questions and the IPSU itself cite articles of the own instructions by a typed
// number, which an article added before them moves.
describe('the own instructions articles cited by number', () => {
  const instructions = { 'I.P.S.S.M.': '3.1_own_instructions.docx', IPSU: fireOwnInstructions };
  const cited: [keyof typeof instructions, number, RegExp][] = [
    ['I.P.S.S.M.', 78, /^Orice intervenție asupra instalațiilor electrice/],
    ['IPSU', 151, /^Ușile spre căile de evacuare, ieșirile, casele scărilor/],
    [
      'IPSU',
      163,
      /^\(2\) Stingătoarele de incendiu se vor folosi astfel:\na\) ?stingătoarele cu dioxid/m,
    ],
    [
      'IPSU',
      164,
      /^\(2\) Efectul .*\na\) ?stingătoarele portabile .* se trage inelul de siguranță/m,
    ],
    [
      'IPSU',
      165,
      /^\(2\) Stingerea incendiilor la instalațiile electrice .*\n.*\nb\) ?alimentarea cu energie/m,
    ],
    ['IPSU', 165, /^\(4\) Stingerea îmbrăcămintei/m],
    ['IPSU', 166, /^b\) ?înainte de a deschide o ușă/m],
    ['IPSU', 237, /^\(1\) Controlul propriu al respectării/m],
    ['IPSU', 238, /În baza concluziilor rezultate din controalele/],
    ['IPSU', 252, /^Compatibilitatea de utilizare a stingătoarelor/m],
  ];

  it.each(cited)('%s art. %i says what it is cited for', (document, article, words) => {
    expect(articlesByChapter(instructions[document]).texts.get(article)).toMatch(words);
  });

  it('are all checked here', () => {
    const migrations = new URL('../../../../supabase/migrations/', import.meta.url);
    const questions = readdirSync(migrations)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(new URL(name, migrations), 'utf8'))
      .join('\n');
    const known = new Set(cited.map(([document, article]) => `${document} ${article}`));
    const citations = [...questions.matchAll(/'(I\.P\.S\.S\.M\.|IPSU), ([^']+)'/g)];
    expect(citations).not.toHaveLength(0);
    for (const [, document, articles] of citations)
      for (const [, article] of articles!.matchAll(/art\. (\d+)/g))
        expect(known).toContain(`${document} ${article}`);

    // 33 and 302 are the quoted acts' own articles.
    const own = [...articlesByChapter(fireOwnInstructions).texts.values()]
      .join('\n')
      .matchAll(
        /(?:potrivit|se aplică|tabelul de la) art\. (\d+)(?: alin\. \(\d+\))?(?:[;.]$| din prezentele instrucțiuni)/gm
      );
    expect([...own].map(([, article]) => Number(article))).toEqual([
      33, 302, 165, 252, 165, 237, 238,
    ]);
  });
});

describe('the months of decision 1.9', () => {
  const file = 'fire/1.9_fire_decision_control.docx';
  const named = (months: readonly number[]) =>
    months
      .map((month) => monthNames[month - 1]!)
      .join(', ')
      .replace(/, (?=[^,]*$)/, ' și ');
  const rows = (documentXml(file).match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []).map((row) =>
    (row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map((cell) =>
      cell.replace(/<[^>]+>|\{\{[^}]+\}\}/g, '').trim()
    )
  );
  const marked = (label: string) =>
    rows
      .filter((cells) => cells.some((cell) => cell.includes(label)))
      .map((cells) => cells.slice(-12).flatMap((cell, index) => (cell === 'X' ? [index + 1] : [])));

  it('are the ones the annual report and the site sheet print', () => {
    const text = documentXml(file).replace(/<[^>]+>/g, '');
    expect(text).toContain(`trimestrial, în lunile ${named(fireControlMonths.quarterly)},`);
    expect(text).toContain(`anual, în luna ${named(fireControlMonths.yearly)}`);
    expect(marked('TRIMESTRIAL')).toEqual([
      fireControlMonths.quarterly,
      fireControlMonths.quarterly,
    ]);
    expect(marked('prin cântărire')).toEqual([fireControlMonths.weighing]);
    expect(marked('ANUAL')).toEqual([fireControlMonths.yearly]);
  });
});
