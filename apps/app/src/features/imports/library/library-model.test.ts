import { describe, expect, it } from 'vitest';

import {
  assignmentGroups,
  confirmSummary,
  flagLines,
  identicalSentence,
  instructionPending,
  isExpired,
  isOpenPart,
  type LibraryPart,
  partDescription,
  pickablePosts,
  postsByReference,
  type ProposedInstruction,
  type ProposedPosition,
  rowState,
  sourceArticles,
  sourceQuote,
  undecidedPositions,
  undecidedReasons,
  withChange,
} from './library-model';

const body = (text: string) => ({ blocks: [{ kind: 'article' as const, paragraphs: [text] }] });

const instruction = (
  key: string,
  overrides: Partial<ProposedInstruction> = {}
): ProposedInstruction => ({
  key,
  file: 'Dosar/IPSSM.docx',
  number: 'XIII.I',
  writtenTitle: 'Instrucțiuni proprii privind utilizarea mașinii de tocat',
  title: 'Utilizarea mașinii de tocat',
  category: 'work_equipment',
  body: body('Mașina de tocat se pornește numai cu capacul montat și cu mâinile uscate.'),
  articleCount: 1,
  sourceNumbers: [4],
  location: { file: 'Dosar/IPSSM.docx', start: 0, end: 10, firstParagraph: 2, lastParagraph: 3 },
  status: 'new',
  match: null,
  choice: null,
  posts: ['theme-1'],
  flags: [],
  sameAs: [],
  ...overrides,
});

const match = {
  moduleId: 'm-1',
  title: 'Scări metalice',
  similarity: 0.7,
  decidedBy: 'overlap' as const,
  differences: [],
};

const positionPosts = { 'theme-1': 'position-1', 'theme-2': 'position-2', 'theme-3': null };

const part = (overrides: Partial<LibraryPart> = {}): LibraryPart => ({
  part: 'instructions_ssm',
  domain: 'ssm',
  status: 'to_review',
  attempt: 1,
  failureReason: null,
  version: 0,
  changes: null,
  counts: { identical: 7, similar: 1, new: 2, unread: 0 },
  positionPosts,
  readAt: '2026-11-02T09:00:00Z',
  confirmedAt: null,
  expiresAt: null,
  credits: 25,
  proposal: null,
  ...overrides,
});

it('uses an identical entry as the stable assignment for a shared library module', () => {
  const similar = instruction('first', { status: 'similar', choice: 'use_existing', match });
  const identical = instruction('second', { status: 'identical', match: similar.match });
  const [group] = assignmentGroups([
    rowState(similar, undefined, {}),
    rowState(identical, undefined, {}),
  ]);
  expect(group?.primary.instruction).toBe(identical);
  expect(group?.rows.map((row) => row.instruction.key)).toEqual(['second', 'first']);
});

describe('a proposed instruction as the member left it', () => {
  it("takes the themes' posts, the proposed title and the pack's text until the member changes them", () => {
    const row = rowState(
      instruction('i-1', { posts: ['theme-1', 'theme-3'] }),
      undefined,
      positionPosts
    );
    expect(row).toMatchObject({
      included: true,
      usesLibrary: false,
      title: 'Utilizarea mașinii de tocat',
      posts: ['position-1'],
      edited: { title: false, posts: false, body: false },
    });
  });

  it('keeps the library module of a similar one unless the member adds it as new', () => {
    const similar = instruction('i-2', { status: 'similar', match, choice: 'use_existing' });
    expect(rowState(similar, undefined, positionPosts).usesLibrary).toBe(true);
    const added = rowState(
      similar,
      { choice: 'add_new', title: 'Scări (Brutăria)' },
      positionPosts
    );
    expect(added).toMatchObject({
      usesLibrary: false,
      choice: 'add_new',
      title: 'Scări (Brutăria)',
    });
    expect(added.edited.title).toBe(true);
  });

  it('drops a change set back to what the proposal says', () => {
    expect(withChange({ title: 'Altul', posts: [] }, 'title', undefined)).toEqual({ posts: [] });
    expect(withChange({}, 'included', false)).toEqual({ included: false });
  });
});

describe('the decisions still visible in an instruction', () => {
  it('keeps the source choice and the missing post together without changing the effective default', () => {
    const row = rowState(
      instruction('similar', { status: 'similar', match, choice: 'use_existing' }),
      undefined,
      positionPosts
    );
    expect(instructionPending(row, new Map(), true)).toEqual(['ce primesc posturile', 'posturile']);
    expect(row.usesLibrary).toBe(true);
  });

  it('counts a refused new title separately from posts, and ignores instructions left out', () => {
    const row = rowState(instruction('new'), undefined, positionPosts);
    expect(instructionPending(row, new Map(), true)).toEqual(['title', 'posturile']);
    expect(instructionPending({ ...row, included: false }, new Map(), true)).toEqual([]);
  });
});

describe('what confirming does', () => {
  it('counts the modules added, those used as they are and the posts they go on', () => {
    const instructions = [
      instruction('i-1'),
      instruction('i-2', { status: 'identical', match, posts: ['theme-1', 'theme-2'] }),
      instruction('i-3', { status: 'similar', match, choice: 'use_existing', posts: ['theme-2'] }),
      instruction('i-4'),
    ];
    const changes = {
      instructions: { 'i-3': { choice: 'add_new' as const }, 'i-4': { included: false } },
    };
    const posts = [
      { id: 'position-1', name: 'Brutar', jobPositionId: 'b0000000-0000-4000-8000-000000000001' },
      { id: 'position-2', name: 'Paznic', jobPositionId: null },
    ];
    expect(confirmSummary(instructions, changes, positionPosts, postsByReference(posts))).toEqual({
      created: 2,
      used: 1,
      posts: 2,
    });
    expect(
      confirmSummary(
        instructions,
        changes,
        positionPosts,
        postsByReference(pickablePosts(posts, true))
      )
    ).toEqual({ created: 2, used: 1, posts: 1 });
  });

  it('counts a post named by its job position once', () => {
    const jobPositionId = 'b0000000-0000-4000-8000-000000000001';
    const posts = postsByReference([{ id: 'position-1', name: 'Brutar', jobPositionId }]);
    const changes = { instructions: { 'i-2': { posts: [jobPositionId] } } };
    expect(
      confirmSummary([instruction('i-1'), instruction('i-2')], changes, positionPosts, posts).posts
    ).toBe(1);
  });
});

describe('the task on the hub', () => {
  it('describes the contents without repeating the status or the group prerequisite', () => {
    expect(partDescription(part(), false)).toBe('2 noi și una asemănătoare. 7 deja în bibliotecă.');
    expect(
      partDescription(
        part({ status: 'nothing_new', counts: { identical: 3, similar: 0, new: 0, unread: 0 } }),
        true
      )
    ).toBe('Nimic nou: toate sunt deja în biblioteca ta.');
  });

  it('reports unread instructions even when every successful cut matched the library', () => {
    expect(
      partDescription(part({ counts: { identical: 1, similar: 0, new: 0, unread: 2 } }), false)
    ).toBe('2 instrucțiuni necitite. 1 deja în bibliotecă.');
  });

  it('does not dismiss a possible continuation when the quoted text matches the library', () => {
    expect(
      partDescription(part({ counts: { identical: 1, similar: 0, new: 0, unread: 0 } }), false)
    ).toMatch(/Verifică dacă textul/);
  });

  it('is open until confirmed or 14 days after the client', () => {
    const now = Date.parse('2026-11-10T00:00:00Z');
    expect(isOpenPart({ status: 'to_review', expiresAt: '2026-11-16T10:00:00Z' }, now)).toBe(true);
    expect(isOpenPart({ status: 'failed', expiresAt: null }, now)).toBe(true);
    expect(isOpenPart({ status: 'to_review', expiresAt: '2026-11-09T10:00:00Z' }, now)).toBe(false);
    expect(isOpenPart({ status: 'confirmed', expiresAt: '2026-11-16T10:00:00Z' }, now)).toBe(false);
    expect(partDescription(part({ expiresAt: '2026-11-09T10:00:00Z' }), true, now)).toBe(
      'A expirat pe 9 noiembrie, la 14 zile după crearea clientului.'
    );
  });

  it('stays open until the moment it expires, and expires at that moment', () => {
    const expiresAt = '2026-11-19T10:00:00.000Z';
    const last = Date.parse(expiresAt) - 1;
    expect(isOpenPart({ status: 'to_review', expiresAt }, last)).toBe(true);
    expect(isExpired({ status: 'to_review', expiresAt }, last)).toBe(false);
    expect(isExpired({ status: 'to_review', expiresAt }, Date.parse(expiresAt))).toBe(true);
    expect(isOpenPart({ status: 'to_review', expiresAt }, Date.parse(expiresAt))).toBe(false);
  });

  it('counts the identical ones in a sentence', () => {
    expect(identicalSentence(7)).toBe('7 instrucțiuni din pachet sunt deja în biblioteca ta');
    expect(identicalSentence(1)).toBe('O instrucțiune din pachet este deja în biblioteca ta');
  });
});

describe('the posts the themes leave undecided', () => {
  const position = (overrides: Partial<ProposedPosition>): ProposedPosition => ({
    key: 'theme-1',
    post: 'BRUTAR',
    variant: '',
    clientPost: 'Brutar',
    citations: [],
    resolution: { kind: 'resolved', instructions: ['i-1'] },
    missing: [],
    ...overrides,
  });

  it('lists the undecided ones and those that match none of the posts, saying why', () => {
    const cut = position({
      resolution: {
        kind: 'undecided',
        reasons: [
          { kind: 'cuts_instruction', instruction: 'i-1' },
          { kind: 'cuts_instruction', instruction: 'i-2' },
        ],
      },
    });
    const stranger = position({ key: 'theme-3', post: 'PAZNIC', clientPost: null });
    expect(undecidedPositions([position({}), cut, stranger])).toEqual([cut, stranger]);
    expect(undecidedReasons(cut, () => 'Utilizarea mașinii de tocat')).toEqual([
      'Nu putem confirma că intervalul citat acoperă toată instrucțiunea „Utilizarea mașinii de tocat”.',
    ]);
    expect(undecidedReasons(stranger, () => undefined)).toEqual([
      'Postul din tematică nu se potrivește cu niciunul dintre posturile clientului.',
    ]);
  });

  it('shows gaps and repeated numbers without inventing article numbers', () => {
    expect(sourceArticles([21, 22, 23, 25, 25, 26, null])).toBe(
      'Art. 21–23, 25, 25–26 și text fără număr'
    );
    expect(sourceArticles([null, null])).toBe('Fără numerotare');
  });

  it('quotes a citation it could not read', () => {
    const unread = position({
      resolution: {
        kind: 'undecided',
        reasons: [{ kind: 'unread_citation', citation: 'IPSSM Subcapitolul XIII.II' }],
      },
    });
    expect(undecidedReasons(unread, () => undefined)).toEqual([
      'Nu am putut citi citarea din tematică: „IPSSM Subcapitolul XIII.II”.',
    ]);
  });
});

it("shows the source at the instruction's first words", () => {
  const long = Array.from({ length: 40 }, (_, index) => `cuvânt${index}`).join(' ');
  expect(sourceQuote(body(long)).split(' ')).toHaveLength(30);
});

describe('flagLines', () => {
  it('asks the reader to check the numbered text after the quote', () => {
    expect(flagLines([{ kind: 'possible_continuation' }])).toEqual([
      'În document urmează și alte puncte numerotate. Verifică dacă fac parte din instrucțiune înainte să confirmi.',
    ]);
  });

  it('names the articles a pack’s table rows went into once, beside the other warnings', () => {
    expect(
      flagLines([
        { kind: 'table_row', article: 16 },
        { kind: 'table_row', article: 16 },
        { kind: 'empty_article', number: 9 },
        { kind: 'table_row', article: 23 },
      ])
    ).toEqual([
      'Art. 16 și art. 23 aveau tabele în document. Le-am trecut ca text, cu celulele despărțite de o liniuță: verifică-le.',
      'Art. 9 din pachet nu are text, poate doar o imagine, și nu a fost preluat. Articolele de după el au aici numărul cu unu mai mic.',
    ]);
    expect(flagLines([{ kind: 'table_row', article: 4 }])).toEqual([
      'Art. 4 avea un tabel în document. L-am trecut ca text, cu celulele despărțite de o liniuță: verifică-l.',
    ]);
  });
});

describe('the instruction switches and what confirming writes', () => {
  it('adds an instruction exactly when its switch is on, as the confirm reads `included`', () => {
    const changes = [
      undefined,
      {},
      { included: false },
      { included: true },
      { title: 'Alt titlu' },
    ];
    for (const change of changes) {
      expect(rowState(instruction('mincer'), change, positionPosts).included).toBe(
        change?.included !== false
      );
    }
  });
});
