import { describe, expect, it } from 'vitest';

import {
  checkDraft,
  citedArticles,
  correctDraft,
  correctText,
  dashFindings,
  describeFinding,
  wordCount,
} from './checks';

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
});

describe('checkDraft', () => {
  const fetched = new Set(['34', '41', '80^1']);
  const clean = {
    title: 'Raportul semestrial al serviciului extern',
    description: 'Ce trimiți, când și unde.',
    lede: 'Afli ce trimiți la inspectorat și până când, ca să nu pierzi certificatul.',
    body: `${words(1000)} (art. 34) (art. 80¹)`,
  };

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

  it('takes ## and ### headings', () => {
    expect(
      checkDraft({ ...clean, body: `## Când?\n\n### Unde?\n\n${clean.body}` }, fetched)
    ).toEqual([]);
  });
});

describe('dashFindings', () => {
  const clean = { title: 'T', description: 'D', lede: 'L', body: 'B' };

  it('reports an em dash in each field it appears in, with its count', () => {
    const findings = dashFindings({
      title: 'Raportul — pe scurt',
      description: 'D',
      lede: 'Afli — repede — tot',
      body: 'Șeful — nu tu — face instructajul.',
    });
    expect(findings).toEqual([
      { kind: 'em_dash', field: 'title', count: 1, text: 'Raportul — pe scurt' },
      { kind: 'em_dash', field: 'lede', count: 2, text: 'Afli — repede — tot' },
      { kind: 'em_dash', field: 'body', count: 2, text: 'Șeful — nu tu — face instructajul.' },
    ]);
  });

  it('reports a spaced en dash used as punctuation in the body', () => {
    expect(dashFindings({ ...clean, body: 'Fișa contează – mai ales la control.' })).toEqual([
      { kind: 'spaced_en_dash', count: 1, text: 'Fișa contează – mai ales la control.' },
    ]);
  });

  it.each([['1–3 luni'], ['art. 12–13'], ['alin. (1)–(3)'], ['art. 45¹–45⁴']])(
    'takes the en dash of a range: %s',
    (range) => {
      expect(dashFindings({ ...clean, body: `Vezi ${range}.` })).toEqual([]);
    }
  );

  it('is part of the checks and tells the writer what to use instead', () => {
    const findings = checkDraft(
      {
        title: 'Raportul semestrial',
        description: 'D',
        lede: 'L',
        body: `${words(1000)} — final (art. 34)`,
      },
      new Set(['34'])
    );
    expect(findings.map((finding) => finding.kind)).toEqual(['em_dash']);
    expect(describeFinding(findings[0]!)).toMatch(/The body has 1 em dash\(es\).*a comma, a colon/);
  });
});
