import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { bodyOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { importId, readyDetail } from '@/test/import-fixture';
import { mountApp } from '@/test/mount';

installFetchMock();

const partFields = {
  status: 'failed',
  attempt: 1,
  failureReason: null,
  version: 0,
  counts: null,
  readAt: null,
  confirmedAt: null,
  expiresAt: null,
  credits: 25,
  changes: null,
  proposal: null,
};

const instructions = { ...partFields, part: 'instructions_ssm', domain: 'ssm', positionPosts: {} };
const risks = {
  ...partFields,
  part: 'risk_evaluations',
  postReferences: {},
  existingFactors: null,
};

function mockParts(parts: unknown[], posts: unknown[] = [], detail = readyDetail()) {
  mockApi((init, url) => {
    const method = init?.method ?? 'GET';
    if (url.pathname === `/imports/${importId}` && method === 'GET') {
      return Response.json({ import: detail });
    }
    if (url.pathname === `/imports/${importId}/library-parts`) {
      return Response.json({ parts, posts });
    }
    if (url.pathname.endsWith('/changes') && method === 'PUT')
      return Response.json({ version: requestsTo(url.pathname, method).length });
    if (url.pathname.endsWith('/retry') && method === 'POST')
      return new Response(null, { status: 204 });
    if (url.pathname === '/imports') return Response.json({ items: [] });
    return undefined;
  });
}

const mount = (page: string) =>
  mountApp(authFixture(makeSession()).client, `/clienti/import/${importId}/${page}`);

describe('a library part’s task page', () => {
  it.each([false, true])(
    'shows and saves the chosen ending (complete text in library: %s)',
    async (full) => {
      const file = 'IPSU.docx';
      const instruction = {
        key: 'su-1',
        title: 'Brutării (Meridian)',
        writtenTitle: 'Instrucțiuni pentru brutării',
        number: '2',
        file,
        category: 'premises_activity',
        location: { file },
        articleCount: 1,
        sourceNumbers: [80],
        body: { blocks: [{ kind: 'article', paragraphs: ['Se verifică ușile.'] }] },
        status: 'identical',
        match: { title: 'Brutării', moduleId: 'mi' },
        posts: [],
        sameAs: [],
        flags: [{ kind: 'possible_continuation' }],
        continuation: {
          fullMatch: full
            ? { moduleId: 'mi-full', title: 'Brutării cu dispoziții finale' }
            : undefined,
          heading: 'Capitolul VI. Dispoziții finale',
          articles: [{ number: 81, text: 'Se notează ora în registru.' }],
          location: { file },
        },
      };
      mockParts(
        [
          {
            ...instructions,
            part: 'instructions_su',
            domain: 'su',
            status: 'to_review',
            proposal: { domain: 'su', instructions: [instruction], positions: [], unread: [] },
          },
        ],
        [],
        readyDetail({ status: 'confirmed' })
      );
      mount('instructiuni/su');
      const end = await screen.findByTestId('library-ending');
      expect(end.textContent).toContain('Capitolul VI. Dispoziții finale');
      expect(end.textContent).toContain('Art. 81. Se notează ora în registru.');
      const confirm = screen.getByTestId('library-confirm') as HTMLButtonElement;
      expect(confirm.disabled).toBe(true);
      expect(screen.queryByTestId('library-instruction-edit-body')).toBeNull();
      const endpoint = `/imports/${importId}/library-parts/instructions_su/changes`;
      await userEvent.click(screen.getByTestId('library-ending-include'));
      expect(confirm.disabled).toBe(false);
      expect(screen.getByTestId('library-instruction').textContent).toContain('2 articole');
      await waitFor(() =>
        expect(bodyOf(endpoint, 'PUT')).toEqual({
          version: 0,
          changes: { instructions: { 'su-1': { ending: 'include' } } },
        })
      );
      if (full) {
        expect(screen.getByTestId('library-instruction-title').textContent).toBe(
          'Brutării cu dispoziții finale'
        );
        expect(screen.queryByTestId('library-instruction-edit-body')).toBeNull();
        expect(end.textContent).not.toContain('instrucțiune separată');
      } else {
        await userEvent.click(screen.getByTestId('library-instruction-edit-body'));
        const articles = await screen.findAllByTestId('instruction-article-text');
        expect((articles[1] as HTMLTextAreaElement).value).toBe('Se notează ora în registru.');
        expect(screen.queryByTestId('library-body-reset')).toBeNull();
        await userEvent.click(screen.getByRole('button', { name: 'Renunță' }));
      }
      await userEvent.click(screen.getByTestId('library-ending-keep'));
      expect(confirm.disabled).toBe(false);
      expect(screen.queryByTestId('library-instruction-edit-body')).toBeNull();
      await waitFor(() =>
        expect(bodyOf(endpoint, 'PUT', 1)).toEqual({
          version: 1,
          changes: { instructions: { 'su-1': { ending: 'keep' } } },
        })
      );
    }
  );

  it('shows an interrupted article even if the remaining text matches the library', async () => {
    const file = 'Dosar/IPSSM.docx';
    const instruction = {
      key: 'ssm-1',
      title: 'Recepția mărfurilor',
      writtenTitle: 'Instrucțiuni privind recepția mărfurilor',
      number: '2',
      file,
      location: { file },
      category: 'work_activity',
      articleCount: 1,
      sourceNumbers: [4],
      body: { blocks: [{ kind: 'article', paragraphs: ['Se verifică ambalajul.'] }] },
      status: 'identical',
      match: { title: 'Recepția mărfurilor', moduleId: 'mi' },
      posts: [],
      sameAs: [],
      flags: [{ kind: 'excluded_passage' }],
    };
    mockParts([
      {
        ...instructions,
        status: 'to_review',
        proposal: { domain: 'ssm', instructions: [instruction], positions: [], unread: [] },
      },
    ]);
    mount('instructiuni/ssm');
    const notice = await screen.findByTestId('library-identical');
    expect(notice.textContent).toContain('altă firmă');
    expect(notice.textContent).toContain('Un articol poate fi incomplet');
    expect(within(notice).getByRole('button', { name: 'Vezi în document' })).toBeTruthy();
  });

  it('lets a reviewer assign and remove an existing instruction without disturbing other posts', async () => {
    const file = 'SSM/IPSSM.docx';
    const instruction = {
      key: 'ssm-1',
      title: 'Lucrul la casa de marcat',
      writtenTitle: 'Instrucțiuni privind lucrul la casa de marcat',
      number: 'XIII.II',
      file,
      location: { file },
      sourceNumbers: [21, 22, 23],
      body: {
        blocks: [{ kind: 'article', paragraphs: ['Verifică alimentarea înainte de pornire.'] }],
      },
      status: 'identical',
      match: { title: 'Casa de marcat' },
      posts: ['theme-1'],
      flags: [],
      sameAs: ['ssm-2'],
    };
    const position = {
      key: 'theme-2',
      post: 'VÂNZĂTOR',
      clientPost: 'Vânzător',
      variant: 'Schimbul de zi',
      citations: [{ file: 'Tematica.docx', quote: 'Vânzător – IPSSM art. 1–22' }],
      resolution: {
        kind: 'undecided',
        reasons: [{ kind: 'cuts_instruction', instruction: 'ssm-2' }],
      },
    };
    mockParts(
      [
        {
          ...instructions,
          status: 'nothing_new',
          positionPosts: { 'theme-1': 'p1', 'theme-2': 'p2' },
          proposal: {
            domain: 'ssm',
            instructions: [instruction],
            positions: [position],
            unread: [],
          },
        },
      ],
      [
        { id: 'p1', name: 'Casier', jobPositionId: null },
        { id: 'p2', name: 'Vânzător', jobPositionId: null },
      ]
    );
    mount('instructiuni/ssm');

    const notice = await screen.findByTestId('library-undecided');
    expect(notice.textContent).toContain('Schimbul de zi');
    expect(notice.textContent).toContain('instrucțiunea „Casa de marcat”');
    expect(
      within(notice).getByRole('button', { name: 'Vezi tematica pentru Vânzător' })
    ).toBeTruthy();
    await userEvent.click(within(notice).getByText('Alege instrucțiunile'));
    const choice = await within(notice).findByRole('checkbox', { name: 'Casa de marcat' });
    expect(choice.getAttribute('aria-checked')).toBe('false');
    expect(notice.textContent).toContain('Art. 21–23');
    const endpoint = `/imports/${importId}/library-parts/instructions_ssm/changes`;
    expect(requestsTo(endpoint, 'PUT')).toHaveLength(0);
    await userEvent.click(choice);
    expect(notice.textContent).toContain('La acest post: Casa de marcat');
    expect(screen.getByTestId('library-identical').textContent).toContain('Casier și Vânzător');
    await waitFor(() =>
      expect(bodyOf(endpoint, 'PUT')).toEqual({
        version: 0,
        changes: { instructions: { 'ssm-1': { posts: ['p1', 'p2'] } } },
      })
    );
    await userEvent.click(choice);
    await waitFor(() =>
      expect(bodyOf(endpoint, 'PUT', 1)).toEqual({
        version: 1,
        changes: { instructions: {} },
      })
    );
  });

  it('removes all links to the same library module for one post in a single save', async () => {
    const file = 'Instructions.docx';
    const rows = ['first', 'second'].map((key, i) => ({
      key,
      file,
      title: 'Verificarea echipamentului',
      writtenTitle: 'Verificare',
      number: String(i + 1),
      location: { file },
      sourceNumbers: [1, 2],
      body: { blocks: [{ kind: 'article', paragraphs: ['Verifică alimentarea.'] }] },
      status: 'identical',
      match: { title: 'Verificare', moduleId: 'module' },
      posts: ['theme'],
      sameAs: [],
      flags: [{ kind: 'empty_article', number: 3 }],
    }));
    const position = {
      key: 'theme',
      post: 'Vânzător',
      clientPost: 'Vânzător',
      variant: '',
      citations: [{ quote: 'Art. 1–2', file }],
      resolution: {
        kind: 'undecided',
        reasons: [{ kind: 'cuts_instruction', instruction: 'first' }],
      },
    };
    mockParts(
      [
        {
          ...instructions,
          status: 'to_review',
          positionPosts: { theme: 'p1' },
          proposal: { domain: 'ssm', instructions: rows, positions: [position], unread: [] },
        },
      ],
      [{ id: 'p1', name: 'Vânzător', jobPositionId: null }]
    );
    mount('instructiuni/ssm');
    const notice = await screen.findByTestId('library-undecided');
    await userEvent.click(within(notice).getByText('Schimbă instrucțiunile'));
    const choice = await within(notice).findByRole('checkbox', { name: 'Verificare' });
    expect(notice.textContent).toContain('Art. 3 fără text');
    await userEvent.click(choice);
    const endpoint = `/imports/${importId}/library-parts/instructions_ssm/changes`;
    await waitFor(() =>
      expect(bodyOf(endpoint, 'PUT')).toMatchObject({
        changes: { instructions: { first: { posts: [] }, second: { posts: [] } } },
      })
    );
    expect(requestsTo(endpoint, 'PUT')).toHaveLength(1);
    expect(choice.getAttribute('aria-checked')).toBe('false');
  });

  it.each([
    ['heading_too_long', 'titlu de secțiune are peste 300 de caractere', true],
    ['invalid_text', 'caracterele neobișnuite', false],
    ['start_not_found', 'nu am putut găsi textul', false],
  ] as const)(
    'explains %s without claiming an empty result',
    async (reason, advice, showLimits) => {
      mockParts([
        {
          ...instructions,
          status: 'to_review',
          counts: { identical: 0, new: 0, similar: 0, unread: 1 },
          proposal: {
            domain: 'ssm',
            instructions: [],
            positions: [],
            unread: [
              {
                key: 'ssm-1',
                title: 'Reguli de lucru',
                file: 'Dosar/Reguli.docx',
                number: '1',
                category: 'work_activity',
                reason,
              },
            ],
          },
        },
      ]);
      mount('instructiuni/ssm');

      const warning = await screen.findByTestId('library-unread');
      expect(warning.textContent).toContain('Dosar/Reguli.docx');
      expect(warning.textContent).toContain(advice);
      expect(warning.textContent).not.toContain('rândurile goale');
      expect(warning.textContent?.includes('Se aplică aceleași limite')).toBe(showLimits);
      expect(screen.queryByTestId('library-nothing-new')).toBeNull();
    }
  );

  it.each([
    [
      'instructiuni/ssm',
      instructions,
      'instructions_ssm',
      'Nu am putut citi IPSSM',
      'Citirea instrucțiunilor proprii s-a oprit.',
      'Clientul și celelalte instrucțiuni rămân cum sunt.',
    ],
    [
      'evaluari-de-risc',
      risks,
      'risk_evaluations',
      'Nu am putut citi evaluările de risc',
      'Citirea evaluărilor de risc s-a oprit.',
      'Clientul și instrucțiunile proprii rămân cum sunt.',
    ],
  ])(
    'offers to read a failed part again, %s',
    async (page, part, name, title, fallback, untouched) => {
      mockParts([part]);
      mount(page);

      const failed = await screen.findByTestId('library-failed');
      expect(failed.textContent).toContain(title);
      expect(failed.textContent).toContain(fallback);
      expect(failed.textContent).toContain(`ți le returnăm. ${untouched}`);
      await userEvent.click(screen.getByTestId('library-retry'));

      await waitFor(() =>
        expect(requestsTo(`/imports/${importId}/library-parts/${name}/retry`, 'POST')).toHaveLength(
          1
        )
      );
      await waitFor(() =>
        expect(requestsTo(`/imports/${importId}/library-parts`).length).toBeGreaterThan(1)
      );
      await waitFor(() => expect(requestsTo('/imports').length).toBeGreaterThan(1));
    }
  );

  it.each([
    ['instructiuni/ssm', risks, 'În documentația importată nu am găsit'],
    ['evaluari-de-risc', instructions, 'În documentația importată nu am găsit evaluări de risc.'],
  ])('says when the import has no such part, %s', async (page, other, text) => {
    mockParts([other]);
    mount(page);

    expect((await screen.findByTestId('library-task-missing')).textContent).toContain(text);
    expect(screen.getByTestId('library-back-to-import').getAttribute('href')).toBe(
      `/clienti/import/${importId}`
    );
  });

  it.each([
    ['instructiuni/ssm', instructions, 'Instrucțiunile le poți adăuga în Instrucțiuni proprii'],
    ['evaluari-de-risc', risks, 'Fișele le completezi pe pagina clientului'],
  ])('says an expired part can no longer be confirmed, %s', async (page, part, after) => {
    mockParts([{ ...part, status: 'ready', expiresAt: '2026-10-01T10:00:00+00:00' }]);
    mount(page);

    const expired = await screen.findByTestId('library-expired');
    expect(expired.textContent).toContain(
      'la 14 zile după crearea clientului, așa că nu mai poate fi confirmată.'
    );
    expect(expired.textContent).toContain(after);
  });
});
