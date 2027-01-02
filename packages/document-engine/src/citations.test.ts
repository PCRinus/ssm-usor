import { readFileSync } from 'node:fs';

import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import type { LegalAct } from './citation-index';
import { type ActKind, markerPrefix, parseAct, parseMarker, templateCitations } from './citations';
import { buildCitationIndex, templateSources, templatesUrl } from './template-store';
import { paragraphsOf } from './text';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const paragraph = (text: string, numId?: number) =>
  '<w:p>' +
  (numId
    ? `<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>`
    : '') +
  `<w:r><w:t xml:space="preserve">${escape(text)}</w:t></w:r></w:p>`;

const table = (...cells: string[]) =>
  `<w:tbl><w:tr>${cells.map((cell) => `<w:tc>${paragraph(cell)}</w:tc>`).join('')}</w:tr></w:tbl>`;

function cite(...body: string[]) {
  const zip = new PizZip();
  zip.file(
    'word/document.xml',
    `<w:document><w:body>${body.map((part) => (part.startsWith('<') ? part : paragraph(part))).join('')}</w:body></w:document>`
  );
  return templateCitations({
    manifest: 'ssm',
    file: 'test.docx',
    typeKey: 'test',
    source: zip.generate({ type: 'uint8array' }),
  });
}

const quotes = (...body: string[]) => cite(...body).filter((c) => c.form === 'quote');
const references = (...body: string[]) => cite(...body).filter((c) => c.form === 'reference');

describe('a legal act', () => {
  it('is one act whatever case the sentence puts it in', () => {
    expect(parseAct('Legea 319/2006')).toEqual(parseAct('Legii 319/2006'));
    expect(parseAct('Ordinului 427/2002')?.id).toBe('ordin-427-2002');
  });

  it('is named by its kind, number and year', () => {
    expect(parseAct('H.G. 1425/2006')).toEqual({
      id: 'hg-1425-2006',
      kind: 'hg',
      number: '1425',
      year: 2006,
      name: 'H.G. 1425/2006',
    });
    expect(parseAct('Ordinul 450/825/2006')?.id).toBe('ordin-450-825-2006');
    expect(parseAct('OMAI 163/2007')?.name).toBe('OMAI 163/2007');
    expect(parseAct('Legea nr. 319/2006')).toBeNull();
  });
});

describe('the marker of a quoted article', () => {
  it.each([
    ['(Preluare din Legea 319/2006 – Art. 7)', 'lege-319-2006', '7', 'Art. 7'],
    ['(Preluare din H.G. 1425/2006 – Art. 80¹)', 'hg-1425-2006', '80¹', 'Art. 80¹'],
    [
      '(Preluare din Legea 319/2006 – Art. 12 alin. (1) lit. c), d))',
      'lege-319-2006',
      '12',
      'Art. 12 alin. (1) lit. c), d)',
    ],
    [
      '(Preluare din O.U.G. 195/2002 – Art. 5 alin. (1) – (9))',
      'oug-195-2002',
      '5',
      'Art. 5 alin. (1) – (9)',
    ],
    [
      '(Preluare din H.G. 1425/2006 – Art. 99 – conf. H.G. 767/2016 – pct. 6)',
      'hg-1425-2006',
      '99',
      'Art. 99',
    ],
    ['(Preluare din H.G. 767/2016 – Art. II, pct. 1)', 'hg-767-2016', 'II', 'Art. II, pct. 1'],
    ['(Preluare din H.G. 971/2006 – Anexa 2)', 'hg-971-2006', null, 'Anexa 2'],
    ['(Preluare din Legea 307/2006 – art. 22)', 'lege-307-2006', '22', 'Art. 22'],
    [
      '(Preluare din Legea 307/2006 – art. 6 alin. (1)–(3))',
      'lege-307-2006',
      '6',
      'Art. 6 alin. (1) – (3)',
    ],
  ])('%s', (text, act, article, locator) => {
    const marker = parseMarker(`${text} Textul articolului.`);
    expect(marker).toMatchObject({ act: { id: act }, article, locator, length: text.length });
  });

  it.each([
    '(Preluare din Legea 319/ 2006 – Art. 7)',
    '(Preluare din Legea 319/2006, Art. 7)',
    '(Preluare din Legea 53/2003 – Durata timpului de muncă – Art. 112)',
    '(Preluare din Codul penal – Art. 349)',
    '(Preluare din Legea 319/2006 – Art. 5 lit. d)',
  ])('is not %s', (text) => {
    expect(parseMarker(`${text} Textul articolului.`)).toBeNull();
  });
});

describe('a quoted article', () => {
  it('runs over its alineats and the list items its sentences introduce', () => {
    const [quote] = quotes(
      '(Preluare din Legea 319/2006 – Art. 7) (1) Angajatorul are obligația:',
      'să evalueze riscurile;',
      'să ia măsuri; sau',
      'să instruiască lucrătorii.',
      '(2) Al doilea alineat.',
      'Textul documentului, după citat.'
    );
    expect(quote).toMatchObject({ paragraph: 0, lastParagraph: 4, article: '7' });
    expect(quote!.text).toBe(
      '(1) Angajatorul are obligația:\nsă evalueze riscurile;\nsă ia măsuri; sau\nsă instruiască lucrătorii.\n(2) Al doilea alineat.'
    );
  });

  it('stops at the next marker, a chapter, an empty paragraph or a table', () => {
    const spans = (...body: string[]) => quotes(...body).map((q) => q.lastParagraph);
    expect(
      spans('(Preluare din Legea 319/2006 – Art. 7) a:', '(Preluare din Legea 319/2006 – Art. 8) b')
    ).toEqual([0, 1]);
    expect(spans('(Preluare din Legea 319/2006 – Art. 7) a:', 'Capitolul II. Obligații')).toEqual([
      0,
    ]);
    expect(spans('(Preluare din Legea 319/2006 – Art. 7) a:', '', '(2) b')).toEqual([0]);
    expect(spans('(Preluare din Legea 319/2006 – Art. 7) a:', table('Nr. crt.'))).toEqual([0]);
  });

  it('takes the words after a marker alone on its line', () => {
    const [quote] = quotes(
      '(Preluare din H.G. 1425/2006 – Art. 98)',
      'când un lucrător a lipsit peste 30 de zile lucrătoare;',
      'când au apărut modificări.'
    );
    expect(quote).toMatchObject({ lastParagraph: 2 });
    expect(quote!.text).toBe(
      'când un lucrător a lipsit peste 30 de zile lucrătoare;\ncând au apărut modificări.'
    );
  });

  it("stops at the next article of the document's own numbering", () => {
    const [quote] = quotes(
      paragraph('(Preluare din Legea 319/2006 – Art. 7) Angajatorul are obligația:', 1),
      paragraph('(1) Un articol al documentului.', 1)
    );
    expect(quote!.lastParagraph).toBe(0);
  });

  it('reads digits set as superscript as superscript characters', () => {
    const superscript = (text: string) =>
      `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>${text}</w:t></w:r>`;
    const [quote] = quotes(
      '<w:p><w:pPr><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:pPr>' +
        '<w:r><w:t xml:space="preserve">(Preluare din Legea 307/2006 – Art. 19) r</w:t></w:r>' +
        `${superscript('16')}<w:r><w:t xml:space="preserve">) la art. 30</w:t></w:r>${superscript('3')}` +
        '<w:r><w:t xml:space="preserve"> alin. (4</w:t></w:r>' +
        `${superscript('4')}<w:r><w:t>).</w:t></w:r></w:p>`
    );
    expect(quote!.text).toBe('r¹⁶) la art. 30³ alin. (4⁴).');
  });

  it('is not also a reference to its act, while the act that amended it is', () => {
    expect(
      cite('(Preluare din H.G. 1425/2006 – Art. 99 – conf. H.G. 767/2016 – pct. 6) Durata.').map(
        (c) => [c.form, c.act, c.article]
      )
    ).toEqual([
      ['quote', 'hg-1425-2006', '99'],
      ['reference', 'hg-767-2016', null],
    ]);
  });
});

describe('a reference', () => {
  const found = (text: string) => references(text).map((c) => [c.act, c.article]);

  it('takes the article the sentence names before the act', () => {
    expect(found('Instruirea prevăzută la art. 20 alin. (4) din Legea 319/2006 se face.')).toEqual([
      ['lege-319-2006', '20'],
    ]);
  });

  it('takes the article that follows the act after the separator', () => {
    expect(found('Unitatea are sub 10 lucrători (H.G. 1425/2006 – art. 53 alin. (2)).')).toEqual([
      ['hg-1425-2006', '53'],
    ]);
    expect(
      found('(Legea 307/2006 – art. 19 alin. (1) lit. r¹⁶))'.replaceAll(' ', '\u00a0'))
    ).toEqual([['lege-307-2006', '19']]);
  });

  it('keeps each article of a list to its own act', () => {
    expect(
      found('Cele de la art. 12 alin. (1) din Legea 319/2006, art. 16 și 17 din Legea 319/2006.')
    ).toEqual([
      ['lege-319-2006', '12'],
      ['lege-319-2006', '16'],
      ['lege-319-2006', '17'],
    ]);
  });

  it('takes every article of a list after the act, however its items are joined', () => {
    expect(
      found(
        'În baza OMAI 163/2007 – art. 5 lit. b), art. 17 lit. c) și art. 24 alin. (1) sau art. 87, 88 și 89 și ale Legii 307/2006 – art. 27.'
      )
    ).toEqual([
      ['omai-163-2007', '5'],
      ['omai-163-2007', '17'],
      ['omai-163-2007', '24'],
      ['omai-163-2007', '87'],
      ['omai-163-2007', '88'],
      ['omai-163-2007', '89'],
      ['lege-307-2006', '27'],
    ]);
  });

  it('takes every article of a list before the act', () => {
    expect(
      found('Cu excepția celor de la art. 5, 6, 18 alin. (2), art. 23 și 25 din O.U.G. 96/2003.')
    ).toEqual([
      ['oug-96-2003', '5'],
      ['oug-96-2003', '6'],
      ['oug-96-2003', '18'],
      ['oug-96-2003', '23'],
      ['oug-96-2003', '25'],
    ]);
  });

  it('goes on after several points of one article', () => {
    expect(
      found('Din H.G. 1425/2006 – Art. 14, Art. 15 alin. (1), punctele 7 și 8, Art. 85, Art. 94,')
    ).toEqual([
      ['hg-1425-2006', '14'],
      ['hg-1425-2006', '15'],
      ['hg-1425-2006', '85'],
      ['hg-1425-2006', '94'],
    ]);
  });

  it('takes each article of a range', () => {
    expect(found('Conform OMAI 712/2005 – art. 32–34 și Legea 319/2006 – Art. 5 – 7, 9.')).toEqual([
      ['omai-712-2005', '32'],
      ['omai-712-2005', '33'],
      ['omai-712-2005', '34'],
      ['lege-319-2006', '5'],
      ['lege-319-2006', '6'],
      ['lege-319-2006', '7'],
      ['lege-319-2006', '9'],
    ]);
  });

  it('leaves out of a range the articles the portal lists as repealed', () => {
    const articles = references('Potrivit H.G. 1425/2006 – art. 108–177.').map((c) => c.article);
    expect(articles).toHaveLength(68);
    expect(articles).toEqual(expect.arrayContaining(['154', '157']));
    expect(articles).not.toEqual(expect.arrayContaining(['155']));
    expect(articles).not.toEqual(expect.arrayContaining(['156']));
  });

  it('keeps an article with a superscript one article, in a list too', () => {
    expect(found('Potrivit Legii 307/2006 – art. 12² și art. 17¹ alin. (1).')).toEqual([
      ['lege-307-2006', '12²'],
      ['lege-307-2006', '17¹'],
    ]);
  });

  it('takes a bare number for an article only where the list goes on or ends', () => {
    expect(found('Conform Legii 319/2006 – art. 16 și 10 lucrători.')).toEqual([
      ['lege-319-2006', '16'],
    ]);
  });

  it("takes the article named before the act with words between them, but not a sentence's", () => {
    expect(
      found(
        'Conform art. 20 privind instruirea din Legea 319/2006. Vezi anexa 1 din H.G. 355/2007.'
      )
    ).toEqual([
      ['lege-319-2006', '20'],
      ['hg-355-2007', null],
    ]);
  });

  it('has no article where the sentence gives none', () => {
    expect(found('Conform Legii 53/2003 – Codul muncii, republicată.')).toEqual([
      ['lege-53-2003', null],
    ]);
  });

  it.each([
    ['după modelul din anexa nr. 3 la H.G. 355/2007, semnată', ['Anexa 3']],
    ['cele din anexele nr. 1 și 2 din H.G. 1091/2006.', ['Anexa 1', 'Anexa 2']],
    ['prevederile anexelor 1\u00a0–\u00a03 din H.G. 1048/2006.', ['Anexa 1', 'Anexa 2', 'Anexa 3']],
    ['conținutul din anexa nr. 6 lit. A din H.G. 1425/2006', ['Anexa 6']],
    ['anexa nr. 11 la normele metodologice aprobate prin H.G. 1425/2006', ['Anexa 11']],
    ['Permisul de lucru cu foc (OMAI 163/2007, anexa 4).', ['Anexa 4']],
    ['potrivit Ordinului 427/2002 – Anexa 2; pentru', ['Anexa 2']],
    ['Ordinul 427/2002 – Anexele 2, 3', ['Anexa 2', 'Anexa 3']],
  ])('names the annexes of its act: %s', (text, locators) => {
    expect(references(text).map(({ article, locator }) => [article, locator])).toEqual(
      locators.map((locator) => [null, locator])
    );
  });

  it('keeps an annex to the act it belongs to, beside an article of the other', () => {
    expect(
      references('art. 8 din Legea 319/2006, anexa nr. 13 la H.G. 1425/2006').map(
        ({ act, article, locator }) => [act, article, locator]
      )
    ).toEqual([
      ['lege-319-2006', '8', null],
      ['hg-1425-2006', null, 'Anexa 13'],
    ]);
    expect(
      references('H.G. 971/2006 – Art. 2, 3, Anexele 1, 2 (cu completări), 4 – 5;').map(
        ({ article, locator }) => article ?? locator
      )
    ).toEqual(['2', '3', 'Anexa 1', 'Anexa 2', 'Anexa 4', 'Anexa 5']);
  });

  it.each([
    ['art. 8 din Legea 319/2006, anexele 1, 2 din H.G. 971/2006', ['Anexa 1', 'Anexa 2']],
    ['art. 8 din Legea 319/2006, anexa nr. 6 lit. A din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6 lit. a din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6 lit. a) din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6, pct. 3 din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6 pct. 3 din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6, lit. a) din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6 lit. a) pct. 2 din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6, alin. (2) din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6 lit. a-c din H.G. 1425/2006', ['Anexa 6']],
    ['art. 8 din Legea 319/2006, anexa 6, pct. 3.1 din H.G. 1425/2006', ['Anexa 6']],
    [
      'art. 8 din Legea 319/2006, anexele 1 – 3 lit. b și c din H.G. 1048/2006',
      ['Anexa 1', 'Anexa 2', 'Anexa 3'],
    ],
    [
      'art. 8 din Legea 319/2006, anexele 1 (cu modificări), 2 din H.G. 971/2006',
      ['Anexa 1', 'Anexa 2'],
    ],
    [
      'art. 8 din Legea 319/2006, anexele nr. 1 – 3 la H.G. 1048/2006',
      ['Anexa 1', 'Anexa 2', 'Anexa 3'],
    ],
  ])("gives the previous act none of the next act's annexes: %s", (text, locators) => {
    expect(references(text).map(({ act, article, locator }) => [act, article ?? locator])).toEqual([
      ['lege-319-2006', '8'],
      ...locators.map((locator) => [expect.any(String), locator]),
    ]);
  });

  it.each([
    'prezenta anexă, potrivit H.G. 1425/2006',
    'pct. I din anexa la H.G. 600/2007',
    'anexele la aceasta se aplică H.G. 1048/2006',
  ])('has no annex where the sentence gives no number: %s', (text) => {
    expect(references(text).map(({ locator }) => locator)).toEqual([null]);
  });

  it('is counted once per paragraph for the same act and article', () => {
    expect(found('Legea 319/2006 și iar Legea 319/2006.')).toEqual([['lege-319-2006', null]]);
  });

  it('is not a loose mention, an EU act or a standard', () => {
    expect(
      found(
        'Potrivit legii și legislației în vigoare, Regulamentul (UE) 2016/425 și CEI 812/1985 se aplică.'
      )
    ).toEqual([]);
  });
});

describe('the block a citation sits in', () => {
  it('is, for each article of a list, the section the article stands in', () => {
    expect(
      cite(
        'În baza OMAI 163/2007 – {{#fromTenEmployees}}art. 17 lit. j), {{/fromTenEmployees}}{{^fromTenEmployees}}art. 20 alin. (2){{/fromTenEmployees}} și art. 95.'
      ).map((c) => [c.article, c.block])
    ).toEqual([
      ['17', '#fromTenEmployees'],
      ['20', '^fromTenEmployees'],
      ['95', null],
    ]);
  });

  it('is the innermost section open where the citation stands', () => {
    expect(
      cite(
        '{{#contract.renewsAutomatically}}',
        'În temeiul Legii 307/2006.',
        '{{/contract.renewsAutomatically}}',
        'Sub 10 lucrători{{^workersRepresentativeDecision}} (H.G. 1425/2006 – art. 53){{/workersRepresentativeDecision}}, Legea 319/2006.'
      ).map((c) => [c.act, c.block])
    ).toEqual([
      ['lege-307-2006', '#contract.renewsAutomatically'],
      ['hg-1425-2006', '^workersRepresentativeDecision'],
      ['lege-319-2006', null],
    ]);
  });
});

describe("the built-in templates' citations", () => {
  const sources = templateSources();
  const index = buildCitationIndex(sources);
  const { acts } = JSON.parse(readFileSync(new URL('legal-acts.json', templatesUrl), 'utf8')) as {
    acts: LegalAct[];
  };

  it('open every quoted article with a marker the parser reads', () => {
    const unread = sources.flatMap((template) =>
      paragraphsOf(new PizZip(template.source).file('word/document.xml')?.asText() ?? '')
        .map((p, index) => ({ text: p.text.trimStart(), index }))
        .filter(({ text }) => text.startsWith(markerPrefix) && !parseMarker(text))
        .map(({ text, index }) => `${template.file} ¶${index}: ${text.slice(0, 90)}`)
    );
    expect(unread).toEqual([]);
  });

  it('name only acts of the act list', () => {
    const known = new Set(acts.map((act) => act.id));
    const unknown = [...new Set(index.citations.map((c) => c.act))].filter((id) => !known.has(id));
    expect(unknown, 'add them to templates/legal-acts.json').toEqual([]);
  });

  it('list each act once, with a positive portal id when it has one', () => {
    expect(new Set(acts.map((act) => act.id)).size).toBe(acts.length);
    for (const act of acts) {
      if (act.portalId !== null)
        expect(Number.isInteger(act.portalId) && act.portalId > 0).toBe(true);
    }
  });

  // The legislation check, the Worker and the API take the list as it is typed, unparsed.
  it('give each act the fields its type names, its number as text', () => {
    const kinds: ActKind[] = ['lege', 'hg', 'oug', 'og', 'ordin', 'omai'];
    for (const act of acts) {
      expect(Object.keys(act).sort(), act.id).toEqual([
        'id',
        'kind',
        'name',
        'number',
        'portalId',
        'title',
        'year',
      ]);
      expect(act.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)+$/);
      expect(kinds, act.id).toContain(act.kind);
      expect(typeof act.number, act.id).toBe('string');
      expect(act.number, act.id).toMatch(/^[1-9][0-9]*(\/[1-9][0-9]*)*$/);
      expect(Number.isInteger(act.year) && act.year >= 1800 && act.year <= 2100, act.id).toBe(true);
      expect(act.name.length, act.id).toBeGreaterThanOrEqual(2);
      expect(act.name.length, act.id).toBeLessThanOrEqual(120);
      expect(act.title === null || typeof act.title === 'string', act.id).toBe(true);
    }
  });

  const unresolved = acts.filter((act) => act.portalId === null).map((act) => act.name);
  if (unresolved.length) console.warn(`Legal acts without a portal page: ${unresolved.join(', ')}`);
  // ADR 048: a sheet laid out on a form quotes no article, so only these mark document 14 for review.
  it('name every unit document 14 rests on', () => {
    const units = buildCitationIndex()
      .citations.filter(({ file }) => file === '14_risk_factor_sheets.docx')
      .map(({ act, article, locator }) => `${act} ${article ?? locator}`);
    expect(units.sort()).toEqual([
      'hg-355-2007 16',
      'hg-355-2007 38',
      'hg-355-2007 8',
      'hg-355-2007 Anexa 2',
      'hg-355-2007 Anexa 3',
    ]);
  });

  it('are the committed index, regenerated after every template change', () => {
    const committed = JSON.parse(readFileSync(new URL('citations.json', templatesUrl), 'utf8'));
    expect(committed, 'run pnpm --filter @ssm-usor/document-engine citations').toEqual(index);
  });
});
