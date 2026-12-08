import type { ActText, ActUnit, FetchedActText } from '@ssm-usor/legislation-check';
import { describe, expect, it } from 'vitest';

import {
  actName,
  displayNumber,
  fetchedArticleNumbers,
  lawText,
  parseReference,
  plainNumber,
  resolveSource,
} from './law';

const unit = (kind: ActUnit['kind'], label: string, content: (string | ActUnit)[]): ActUnit => ({
  kind,
  label,
  heading: null,
  content,
  notes: [],
  anchor: null,
});

const article = (label: string, text: string) => unit('article', label, [text]);

const long = (text: string) => `${text} — un text destul de lung ca să conteze ca articol.`;

// H.G. 1425/2006 holds three articles of its own and the norms as its annex.
const text: ActText = {
  title: 'HOTĂRÂRE nr. 1425 din 11 octombrie 2006',
  notes: [],
  references: [],
  content: [
    article('1', long('Se aprobă normele')),
    unit('annex', 'Anexa', [
      article('1', long('Normele stabilesc')),
      article('34', long('Raportul semestrial')),
      article('79', long('Baza materială')),
      article('80', long('Programele de instruire')),
      article('80^1', long('Durata instruirii')),
      article('81', long('Fișa de instruire')),
      article('81^1', 'Abrogat.'),
      article('82', long('Instruirea introductiv-generală')),
      unit('annex', '10', ['la normele metodologice']),
      unit('annex', '11', [long('FIȘĂ DE INSTRUIRE INDIVIDUALĂ')]),
    ]),
  ],
};

const fetched: FetchedActText = {
  portalId: 76337,
  formPortalId: 252029,
  consolidatedOn: '2022-03-07',
  kind: 'consolidated',
  forms: [],
  source: 'page',
  url: 'https://legislatie.just.ro/Public/DetaliiDocument/76337',
  annexUrls: [],
  text,
} as unknown as FetchedActText;

const source = (articles: string[]) => ({ act: 'hg-1425-2006', portalId: 76337, articles });

describe('actName', () => {
  it.each([
    ['hg-1425-2006', 'H.G. nr. 1425/2006'],
    ['lege-319-2006', 'Legea nr. 319/2006'],
    ['oug-195-2002', 'O.U.G. nr. 195/2002'],
    ['omai-712-2005', 'O.M.A.I. nr. 712/2005'],
  ])('names %s', (id, name) => {
    expect(actName(id)).toBe(name);
  });
});

describe('numbers', () => {
  it('writes superscripts as the legislation package does, and back', () => {
    expect(plainNumber('80¹')).toBe('80^1');
    expect(plainNumber('45¹²')).toBe('45^12');
    expect(displayNumber('80^1')).toBe('80¹');
  });
});

describe('parseReference', () => {
  it.each([
    ['art. 34', { kind: 'article', label: '34' }],
    ['art. 80¹', { kind: 'article', label: '80^1' }],
    ['art. 41 alin. (1)', { kind: 'article', label: '41' }],
    ['art. 76–100', { kind: 'range', from: '76', to: '100' }],
    ['art. 76-100', { kind: 'range', from: '76', to: '100' }],
    ['anexa nr. 10', { kind: 'annex', label: '10' }],
    ['anexa 8A', { kind: 'annex', label: '8A' }],
  ])('reads %s', (reference, expected) => {
    expect(parseReference(reference)).toEqual(expected);
  });

  it('refuses anything else', () => {
    expect(() => parseReference('articolul 34')).toThrow(/not a reference/);
  });
});

describe('resolveSource', () => {
  it('reads a range with the indexed articles inside it, and skips the repealed ones', () => {
    const reading = resolveSource(source(['art. 80–81']), fetched);
    expect(reading.passages.map((passage) => passage.reference)).toEqual([
      'art. 80',
      'art. 80¹',
      'art. 81',
    ]);
  });

  it('reads an article named in a range and on its own once', () => {
    const reading = resolveSource(source(['art. 79–80', 'art. 80¹', 'art. 80']), fetched);
    expect(reading.passages.map((passage) => passage.reference)).toEqual([
      'art. 79',
      'art. 80',
      'art. 80¹',
    ]);
  });

  it('keeps both articles when the act and its annex share a number', () => {
    const reading = resolveSource(source(['art. 1']), fetched);
    expect(reading.passages.map((passage) => passage.where)).toEqual([null, 'Anexa']);
  });

  it('reads an annex that has text', () => {
    const reading = resolveSource(source(['anexa nr. 11']), fetched);
    expect(reading.passages[0]).toMatchObject({ kind: 'annex', reference: 'anexa nr. 11' });
  });

  it('stops at an annex that holds only its title', () => {
    expect(() => resolveSource(source(['anexa nr. 10']), fetched)).toThrow(/holds no text/);
  });

  it('stops at an article the text does not have', () => {
    expect(() => resolveSource(source(['art. 35']), fetched)).toThrow(/not in the text/);
  });

  it('stops at a repealed article named on its own', () => {
    expect(() => resolveSource(source(['art. 81¹']), fetched)).toThrow(/holds no text/);
  });

  it('carries an explicit lei setting onto the reading', () => {
    const reading = resolveSource({ ...source(['art. 34']), lei: 'new' }, fetched);
    expect(reading.lei).toBe('new');
  });

  it('stops at a range whose ends are missing', () => {
    expect(() => resolveSource(source(['art. 79–83']), fetched)).toThrow(/not found whole/);
  });
});

describe('lawText', () => {
  it('names the act and the form above every passage', () => {
    const law = lawText([resolveSource(source(['art. 34', 'art. 80¹']), fetched)], '2026-12-02');
    expect(law).toContain(
      '## H.G. nr. 1425/2006 (forma consolidată la 2022-03-07, citită la 2026-12-02 de pe https://legislatie.just.ro/Public/DetaliiDocument/76337)'
    );
    expect(law).toContain('\n\nTitlul actului: HOTĂRÂRE nr. 1425 din 11 octombrie 2006\n\n');
    expect(law).toContain('### H.G. nr. 1425/2006, art. 80¹\n\nDurata instruirii');
  });

  it('says which part holds an article when the act has several', () => {
    const law = lawText([resolveSource(source(['art. 1']), fetched)], '2026-12-02');
    expect(law).toContain('### H.G. nr. 1425/2006, art. 1\n');
    expect(law).toContain('### H.G. nr. 1425/2006, art. 1 (Anexa)\n');
  });

  it('adds a deterministic conversion note for acts marked lei: old and keeps the original passage text', () => {
    const law = lawText(
      [
        {
          act: 'oug-99-2000',
          title: 'ORDONANȚĂ DE URGENȚĂ nr. 99 din 29 iunie 2000',
          portalId: 23101,
          url: 'https://legislatie.just.ro/Public/DetaliiDocument/23101',
          consolidatedOn: '2001-07-24',
          lei: 'old',
          passages: [
            {
              act: 'oug-99-2000',
              reference: 'art. 10',
              label: '10',
              kind: 'article',
              where: null,
              text: '(1) Se sancționează cu amendă de la 15.000.000 lei la 25.000.000 lei.',
            },
          ],
        },
      ],
      '2026-12-09'
    );
    expect(law).toContain('- 15.000.000 lei vechi → 1.500 lei');
    expect(law).toContain('- 25.000.000 lei vechi → 2.500 lei');
    expect(law).toContain('amendă de la 15.000.000 lei la 25.000.000 lei.');
  });

  it('stops when an act dated up to 2005 holds lei amounts without an explicit lei setting', () => {
    expect(() =>
      lawText(
        [
          {
            act: 'lege-53-2003',
            title: 'LEGE nr. 53/2003',
            portalId: 1,
            url: 'https://legislatie.just.ro/Public/DetaliiDocument/1',
            consolidatedOn: null,
            passages: [
              {
                act: 'lege-53-2003',
                reference: 'art. 260',
                label: '260',
                kind: 'article',
                where: null,
                text: 'Se sancționează cu amendă de 5.000 lei.',
              },
            ],
          },
        ],
        '2026-12-09'
      )
    ).toThrow(/lege-53-2003.*lei: old.*lei: new/);
  });

  it('omits the conversion note when a pre-2005 act is marked lei: new', () => {
    const law = lawText(
      [
        {
          act: 'lege-53-2003',
          title: 'LEGE nr. 53/2003',
          portalId: 1,
          url: 'https://legislatie.just.ro/Public/DetaliiDocument/1',
          consolidatedOn: null,
          lei: 'new',
          passages: [
            {
              act: 'lege-53-2003',
              reference: 'art. 260',
              label: '260',
              kind: 'article',
              where: null,
              text: 'Se sancționează cu amendă de 5.000 lei.',
            },
          ],
        },
      ],
      '2026-12-09'
    );
    expect(law).not.toContain('Notă monedă');
  });
});

describe('fetchedArticleNumbers', () => {
  it('lists the articles read, not the annexes', () => {
    const reading = resolveSource(source(['art. 34', 'art. 80¹', 'anexa nr. 11']), fetched);
    expect([...fetchedArticleNumbers([reading])]).toEqual(['34', '80^1']);
  });
});
