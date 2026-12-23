import { describe, expect, it } from 'vitest';

import {
  checkDraft,
  citedArticles,
  correctDraft,
  correctText,
  dashFindings,
  describeFinding,
  leiFindings,
  wordCount,
} from './checks';
import type { ActReading } from './law';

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

  const linkFindings = (text: string) =>
    checkDraft({ ...clean, body: `${clean.body}\n\n${text}` }, fetched).filter(
      (finding) => finding.kind === 'link'
    );

  it.each([
    '[un articol](/blog/instruirea-periodica-ssm/)',
    '[blogul](/blog/)',
    '[calculatorul](/calculator-risc-incdpm/)',
    '[stingătoarele](/calculator-stingatoare/)',
    '[planul](/plan-de-evacuare/)',
    '[indicatoarele](/indicatoare-de-securitate/)',
    '[raportul](/functionalitati/raport-semestrial-itm/)',
    '[termenele](/blog/instruirea-periodica-ssm/#cât-durează-instruirea)',
    '[unu](/plan-de-evacuare/) și [doi](/blog/a/)',
  ])('takes a link to a page of the site: %s', (text) => {
    expect(linkFindings(text)).toEqual([]);
  });

  it.each([
    '[afară](https://example.ro/blog/a/)',
    '[afară](http://example.ro)',
    '[afară](//example.ro/blog/a/)',
    '[afară](www.example.ro)',
    '[scrie](mailto:a@example.ro)',
    '[sus](../alt-articol/)',
    '[sus](/blog/../admin/)',
    '[altceva](/preturi/)',
    '[aproape](/blogx/a/)',
    '[aproape](/calculator-stingatoare-x/)',
    '[fără bară](/plan-de-evacuare)',
    '[cu titlu](/blog/a/ "titlu")',
    '[doar ancora](#sus)',
    '[vezi [1]](/preturi/)',
    '[ref]: /preturi/',
    '<a href="/preturi/">prețuri</a>',
    'scrie la mailto:a@example.ro',
    '![sigla](https://example.ro/a.png)',
    '![sigla](//example.ro/a.png)',
  ])('reports %s', (text) => {
    expect(linkFindings(text)).toHaveLength(1);
  });

  it('reports a forbidden link that follows an allowed one', () => {
    expect(linkFindings('[bun](/plan-de-evacuare/) și [rău](/preturi/)')).toEqual([
      { kind: 'link', text: '[rău](/preturi/)' },
    ]);
    expect(describeFinding({ kind: 'link', text: '[rău](/preturi/)' })).toContain(
      '[text](/blog/slug/)'
    );
  });

  it('does not take an image of the post for a link', () => {
    const image = String.raw`![Pașii \[1\] și \"2\" \(art. 34\)](../../assets/blog/posts/a-1.svg "Spune \"da\" (art. 34)")`;
    const quoted = `![Axă](../../assets/blog/posts/a-2.svg 'De la „anunț” la certificat (art. 34).')`;
    expect(linkFindings(`${image}\n\n${quoted}`)).toEqual([]);
    expect(linkFindings(`${quoted} [rău](/preturi/)`)).toHaveLength(1);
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

describe('leiFindings', () => {
  const oug99: ActReading = {
    act: 'oug-99-2000',
    title: 'ORDONANȚĂ DE URGENȚĂ nr. 99 din 29 iunie 2000',
    portalId: 23101,
    url: 'https://legislatie.just.ro/Public/DetaliiDocument/23101',
    consolidatedOn: null,
    lei: 'old',
    passages: [
      {
        act: 'oug-99-2000',
        reference: 'art. 10',
        label: '10',
        kind: 'article',
        where: null,
        text: 'Constituie contravenție și se sancționează cu amendă de la 15.000.000 lei la 25.000.000 lei.',
      },
    ],
  };

  const lege319: ActReading = {
    act: 'lege-319-2006',
    title: 'LEGE nr. 319 din 14 iulie 2006',
    portalId: 73772,
    url: 'https://legislatie.just.ro/Public/DetaliiDocument/73772',
    consolidatedOn: null,
    passages: [
      {
        act: 'lege-319-2006',
        reference: 'art. 39',
        label: '39',
        kind: 'article',
        where: null,
        text: 'Se sancționează cu amendă de la 5.000 lei la 10.000 lei.',
      },
    ],
  };

  const draft = (body: string) => ({ title: 'T', description: 'D', lede: 'L', body });

  it('passes when the post states only the converted amounts from an old-lei act', () => {
    expect(leiFindings(draft('Amenda este de **1.500–2.500 lei** (art. 10).'), [oug99])).toEqual(
      []
    );
    expect(
      leiFindings(draft('Amenda merge de la **1.500** la **2.500 de lei** (art. 10).'), [oug99])
    ).toEqual([]);
  });

  it('fails when the post carries an unconverted old-lei amount', () => {
    const findings = leiFindings(
      draft('Amenda este de la 15.000.000 lei la 25.000.000 lei (art. 10).'),
      [oug99]
    );
    expect(findings).toEqual([
      { kind: 'old_lei_amount', amount: '15.000.000 lei', converted: '1.500 lei' },
      { kind: 'old_lei_amount', amount: '25.000.000 lei', converted: '2.500 lei' },
    ]);
    expect(describeFinding(findings[0]!)).toContain('1.500 lei');
  });

  it('fails when a converted amount has no matching old figure × 10.000 in the law', () => {
    expect(leiFindings(draft('Amenda este de 150–250 lei (art. 10).'), [oug99])).toEqual([
      { kind: 'unmatched_lei_amount', amount: '150 lei' },
      { kind: 'unmatched_lei_amount', amount: '250 lei' },
    ]);
    expect(leiFindings(draft('Amenda este de 1.500–3.000 lei (art. 10).'), [oug99])).toEqual([
      { kind: 'unmatched_lei_amount', amount: '3.000 lei' },
    ]);
  });

  it('fails when the post mentions old lei or redenomination, without tripping on "rol"', () => {
    const findings = leiFindings(draft('După denominare, amenda este de 1.500 lei (art. 10).'), [
      oug99,
    ]);
    expect(findings).toEqual([{ kind: 'old_lei_mention', text: 'denominare' }]);
    expect(
      leiFindings(draft('Angajatorul are un rol important; amenda este de 1.500 lei.'), [oug99])
    ).toEqual([]);
  });

  it('accepts a converted amount even when the same number also appears in the old act', () => {
    const overlapping: ActReading = {
      ...oug99,
      passages: [
        {
          ...oug99.passages[0]!,
          text: 'Amendă de la 1.000 lei la 10.000.000 lei.',
        },
      ],
    };
    expect(leiFindings(draft('Amenda ajunge la 1.000 lei (art. 10).'), [overlapping])).toEqual([]);
    expect(leiFindings(draft('Amenda ajunge la 10.000.000 lei (art. 10).'), [overlapping])).toEqual(
      [{ kind: 'old_lei_amount', amount: '10.000.000 lei', converted: '1.000 lei' }]
    );
  });

  it('ignores pre-2005 acts marked lei: new', () => {
    const codulMuncii: ActReading = {
      act: 'lege-53-2003',
      title: 'LEGE nr. 53 din 24 ianuarie 2003',
      portalId: 41625,
      url: 'https://legislatie.just.ro/Public/DetaliiDocument/41625',
      consolidatedOn: '2026-01-01',
      lei: 'new',
      passages: [
        {
          act: 'lege-53-2003',
          reference: 'art. 260',
          label: '260',
          kind: 'article',
          where: null,
          text: 'Se sancționează cu amendă de la 5.000 lei la 10.000 lei.',
        },
      ],
    };
    expect(leiFindings(draft('Amenda este de 5.000–10.000 lei.'), [codulMuncii])).toEqual([]);
  });

  it('allows post-2005 amounts alongside converted old-lei amounts when a post cites both', () => {
    expect(
      leiFindings(
        draft('Amenda este de 1.500–2.500 lei (art. 10) sau 5.000–10.000 lei (art. 39).'),
        [oug99, lege319]
      )
    ).toEqual([]);
    expect(leiFindings(draft('Amenda este de 7.000 lei (art. 39).'), [oug99, lege319])).toEqual([
      { kind: 'unmatched_lei_amount', amount: '7.000 lei' },
    ]);
  });

  it('runs inside checkDraft and ignores posts resting only on post-2005 acts', () => {
    expect(leiFindings(draft('Amenda este de 7.000 lei.'), [lege319])).toEqual([]);
    const findings = checkDraft(
      {
        title: 'Temperaturi extreme',
        description: 'D',
        lede: 'L',
        body: `${words(1000)} 15.000.000 lei (art. 10)`,
      },
      new Set(['10']),
      [oug99]
    );
    expect(findings.map((finding) => finding.kind)).toEqual(['old_lei_amount']);
  });
});
