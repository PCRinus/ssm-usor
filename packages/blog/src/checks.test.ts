import { describe, expect, it } from 'vitest';

import {
  checkDraft,
  citedArticles,
  correctDraft,
  correctText,
  describeFinding,
  wordCount,
} from './checks';
import { parseTimeline } from './timeline';

const words = (count: number) => Array.from({ length: count }, () => 'cuvânt').join(' ');

describe('correctText', () => {
  it('turns cedilla letters into comma-below ones', () => {
    expect(correctText('Şeful îşi ţine fişa; ŢARA').text).toBe('Șeful își ține fișa; ȚARA');
  });

  it('turns straight and English quotes into Romanian ones', () => {
    expect(correctText('Scrie "Pe scurt" și “Mai simplu”.').text).toBe(
      'Scrie „Pe scurt” și „Mai simplu”.'
    );
  });

  it('leaves a lone straight quote alone', () => {
    expect(correctText('un 5" ecran').text).toBe('un 5" ecran');
  });

  it('raises the index of an article or paragraph number', () => {
    expect(correctText('art. 80^1 și alin. (2^1), art. 45^12').text).toBe(
      'art. 80¹ și alin. (2¹), art. 45¹²'
    );
  });

  it('counts each kind of correction', () => {
    expect(correctText('"ş" art. 80^1 ţ').corrections).toEqual([
      { kind: 'cedilla', count: 2 },
      { kind: 'quotes', count: 1 },
      { kind: 'superscript', count: 1 },
    ]);
  });

  it('reports nothing for clean text', () => {
    expect(correctText('Totul e „corect” la art. 80¹.').corrections).toEqual([]);
  });
});

describe('correctDraft', () => {
  it('corrects the title, the description and the body, and sums the counts', () => {
    const { draft, corrections } = correctDraft({
      title: 'Fişa "nouă"',
      description: 'art. 80^1',
      lede: 'Ce "contează"',
      body: 'ţ',
    });
    expect(draft).toEqual({
      title: 'Fișa „nouă”',
      description: 'art. 80¹',
      lede: 'Ce „contează”',
      body: 'ț',
    });
    expect(corrections).toContainEqual({ kind: 'cedilla', count: 2 });
  });

  it('leaves the quotes of a timeline alone, and corrects the text around it', () => {
    const block =
      '```timeline\nsteps:\n  - label: "Anunţul"\n  - label: Dosarul\ncaption: După art. 38^1.\n```';
    const { draft } = correctDraft({
      title: 'T',
      description: 'D',
      lede: 'L',
      body: `Spune "da".\n\n${block}\n\nŞi "nu".`,
    });
    expect(draft.body).toBe(
      'Spune „da”.\n\n```timeline\nsteps:\n  - label: "Anunțul"\n  - label: Dosarul\ncaption: După art. 38¹.\n```\n\nȘi „nu”.'
    );
    const parsed = parseTimeline(draft.body.split('\n').slice(3, 7).join('\n'));
    expect(parsed).toMatchObject({ ok: true, timeline: { steps: [{ label: 'Anunțul' }, {}] } });
  });
});

describe('citedArticles', () => {
  it.each([
    ['(art. 28, 31 și 36 din norme)', ['28', '31', '36']],
    ['(art. 50–51)', ['50', '51']],
    ['(art. 39 alin. 2 lit. e–g din norme)', ['39']],
    ['(art. 42 alin. 1–2)', ['42']],
    ['(art. 43 și art. 42 alin. 5 din norme)', ['43', '42']],
    ['(art. 45^1–45^4)', ['45^1', '45^4']],
    ['(art. 80¹)', ['80^1']],
    ['(art. 96 alin. (2¹))', ['96']],
    ['Articolul 34 spune', ['34']],
    ['(art. 40 din Legea nr. 319/2006)', ['40']],
  ])('reads %s', (text, expected) => {
    expect(citedArticles(text)).toEqual(expected);
  });

  it('lists each article once', () => {
    expect(citedArticles('(art. 34) și apoi (art. 34 alin. 2)')).toEqual(['34']);
  });
});

describe('wordCount', () => {
  it('skips list markers and heading signs', () => {
    expect(wordCount('## Cine face?\n\n- primul punct\n1. al doilea')).toBe(6);
  });

  it('does not count a timeline', () => {
    expect(
      wordCount('Un text.\n\n```timeline\nsteps:\n  - label: Unu doi trei\n```\n\nAlt text.')
    ).toBe(4);
  });
});

describe('checkDraft', () => {
  const fetched = new Set(['34', '41', '80^1']);
  const clean = {
    title: 'Raportul semestrial al serviciului extern',
    description: 'Ce trimiți, când și unde.',
    lede: 'Afli ce trimiți la inspectorat și până când, ca să nu pierzi certificatul.',
    body: `${words(1000)} (art. 34) (art. 80¹)`,
  };
  const timeline = (yaml: string) => `\n\n\`\`\`timeline\n${yaml}\`\`\`\n\n`;
  const goodTimeline = timeline(
    'steps:\n  - label: Anunțul\n  - label: Întrunirea\n# un comentariu\nspans:\n  - from: 1\n    to: 2\n    label: cel puțin 15 zile înainte\ncaption: De la anunț la întrunire (art. 34).\n'
  );

  it('passes a clean draft', () => {
    expect(checkDraft(clean, fetched)).toEqual([]);
  });

  it('reports a long title and description by their characters', () => {
    const findings = checkDraft(
      { ...clean, title: 'ș'.repeat(66), description: 'ț'.repeat(156) },
      fetched
    );
    expect(findings).toContainEqual({ kind: 'title_length', length: 66 });
    expect(findings).toContainEqual({ kind: 'description_length', length: 156 });
  });

  it('takes a title of exactly 65 characters', () => {
    expect(checkDraft({ ...clean, title: 'ă'.repeat(65) }, fetched)).toEqual([]);
  });

  it('reports a body outside 900–1,400 words', () => {
    expect(checkDraft({ ...clean, body: words(899) }, fetched)).toEqual([
      { kind: 'word_count', words: 899 },
    ]);
    expect(checkDraft({ ...clean, body: words(1401) }, fetched)).toEqual([
      { kind: 'word_count', words: 1401 },
    ]);
  });

  it('reports an article that was not read', () => {
    expect(checkDraft({ ...clean, body: `${clean.body} (art. 44)` }, fetched)).toEqual([
      { kind: 'unfetched_article', article: '44' },
    ]);
  });

  it.each([
    ['a Markdown link', 'vezi [site-ul](https://example.ro)', 'link'],
    ['a bare address', 'pe https://inspectiamuncii.ro', 'link'],
    ['a www address', 'pe www.inspectiamuncii.ro', 'link'],
    ['the product', 'cu SSM Ușor e simplu', 'product_name'],
    ['the product without diacritics', 'cu ssm usor e simplu', 'product_name'],
    ['conform art.', 'raportul se trimite conform art. 34', 'citation_tail'],
    ['potrivit art.', 'Potrivit art. 34, raportul', 'citation_tail'],
    ['a # heading', '# Titlu', 'h1_heading'],
  ])('reports %s', (_, text, kind) => {
    const findings = checkDraft({ ...clean, body: `${clean.body}\n\n${text}` }, fetched);
    expect(findings.map((finding) => finding.kind)).toEqual([kind]);
  });

  it('reports a missing lede and one over 160 characters', () => {
    expect(checkDraft({ ...clean, lede: ' ' }, fetched)).toEqual([{ kind: 'lede_missing' }]);
    expect(checkDraft({ ...clean, lede: 'ă'.repeat(161) }, fetched)).toEqual([
      { kind: 'lede_length', length: 161 },
    ]);
    expect(checkDraft({ ...clean, lede: 'ă'.repeat(160) }, fetched)).toEqual([]);
  });

  it('takes a valid timeline, its comment line included, and checks the articles of its caption', () => {
    expect(checkDraft({ ...clean, body: `${clean.body}${goodTimeline}Gata.` }, fetched)).toEqual(
      []
    );
    expect(
      checkDraft(
        { ...clean, body: `${clean.body}${goodTimeline.replace('art. 34', 'art. 44')}` },
        fetched
      )
    ).toEqual([{ kind: 'unfetched_article', article: '44' }]);
  });

  it('reports a timeline that does not match its format', () => {
    const findings = checkDraft(
      {
        ...clean,
        body: `${clean.body}${timeline('steps:\n  - label: Singurul pas\ncaption: x\ncolor: red\n')}`,
      },
      fetched
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ kind: 'timeline', index: 1 });
    expect(describeFinding(findings[0]!)).toMatch(/^Timeline 1 does not match its format: .*steps/);
  });

  it('reports a second timeline and one left open', () => {
    expect(
      checkDraft({ ...clean, body: `${clean.body}${goodTimeline}${goodTimeline}` }, fetched)
    ).toEqual([{ kind: 'timeline_count', count: 2 }]);
    expect(
      checkDraft({ ...clean, body: `${clean.body}\n\n\`\`\`timeline\nsteps: []\n` }, fetched).map(
        (finding) => finding.kind
      )
    ).toContain('timeline_unclosed');
  });

  it('takes ## and ### headings', () => {
    expect(
      checkDraft({ ...clean, body: `## Când?\n\n### Unde?\n\n${clean.body}` }, fetched)
    ).toEqual([]);
  });
});
