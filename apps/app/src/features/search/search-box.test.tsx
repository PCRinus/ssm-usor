import { helpTabName } from '@ssm-usor/help-topics/url';
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SearchResponse } from '@/api/generated/api';
import { captureEvent } from '@/app/observability/posthog';
import { installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

import { useSearchShortcut } from './search-shortcut';

vi.mock('@/app/observability/posthog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app/observability/posthog')>()),
  captureEvent: vi.fn(),
}));

const clientId = '11111111-1111-4111-8111-111111111111';
const offerId = '22222222-2222-4222-8222-222222222222';
const employeeId = '33333333-3333-4333-8333-333333333333';

const nothingFound: SearchResponse = {
  clients: { items: [], more: false },
  offers: { items: [], more: false },
  employees: { items: [], more: false },
};

const client = {
  id: clientId,
  legalName: 'Exemplu Construct SRL',
  cui: '1590082',
  vatPayer: true,
  locality: 'Cluj-Napoca',
  currentEmployeeCount: 12,
  archived: false,
};

const worker = {
  id: employeeId,
  clientId,
  clientLegalName: 'Exemplu Construct SRL',
  lastName: 'Popescu',
  firstName: 'Ion',
  jobTitle: 'Sudor',
  employeeNumber: '104',
  former: false,
  clientArchived: false,
};

let answer: (q: string) => SearchResponse = () => nothingFound;

function mount(role: 'owner' | 'specialist' = 'owner', path = '/actualizari') {
  mockApi(
    (_init, url) => {
      if (url.pathname === '/search') return Response.json(answer(url.searchParams.get('q') ?? ''));
      if (['/clients', '/clients/leads'].includes(url.pathname)) {
        return Response.json({ items: [], page: 1, pageSize: 25, total: 0 });
      }
      if (url.pathname === '/employees') {
        return Response.json({ items: [], page: 1, pageSize: 25, total: 0, unfilteredTotal: 0 });
      }
      // The pages a result opens are not under test here.
      if (url.pathname.startsWith('/clients/')) return new Response(null, { status: 404 });
      return undefined;
    },
    { me: meRecord({ membership: { ...meResponse.membership, role } }) }
  );
  return mountApp(authFixture(makeSession()).client, path);
}

async function openBox() {
  const user = userEvent.setup();
  await user.click(await screen.findByTestId('search-trigger'));
  const box = await screen.findByTestId('search-box');
  return { user, box, input: within(box).getByTestId('search-input') };
}

const events = () => JSON.stringify(vi.mocked(captureEvent).mock.calls);

beforeEach(() => {
  answer = () => nothingFound;
  localStorage.clear();
  vi.mocked(captureEvent).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

installFetchMock();

describe('SearchBox', () => {
  it("shows the server's near spellings, which its own filter would hide", async () => {
    answer = () => ({
      clients: { items: [{ ...client, archived: true }], more: false },
      offers: {
        items: [
          {
            id: offerId,
            legalName: 'Popas Turistic SRL',
            cui: '42118790',
            vatPayer: false,
            locality: null,
            archived: false,
          },
        ],
        more: false,
      },
      employees: {
        items: [
          worker,
          {
            ...worker,
            id: '44444444-4444-4444-8444-444444444444',
            firstName: 'Ana',
            former: true,
            clientArchived: true,
          },
        ],
        more: false,
      },
    });
    mount();
    const { user, box, input } = await openBox();
    expect(captureEvent).toHaveBeenCalledWith('search_opened', {});

    await user.type(input, 'popesku');

    const [ion, ana] = await within(box).findAllByTestId('search-employee');
    expect(ion?.textContent).toContain('Popescu Ion');
    expect(ion?.textContent).toContain('Exemplu Construct SRL · Sudor');
    expect(ion?.textContent).not.toContain('Fost lucrător');
    expect(ana?.textContent).toContain('Fost lucrător');
    expect(ana?.textContent).toContain('Client arhivat');
    const found = within(box).getByTestId('search-client');
    expect(found.textContent).toContain('CUI RO1590082 · Cluj-Napoca · 12 lucrători');
    expect(found.textContent).toContain('Arhivat');
    expect(within(box).getByTestId('search-offer').textContent).toContain('CUI 42118790');
    expect(
      requestsTo('/search').map(([input]) => new URL(String(input)).searchParams.get('q'))
    ).toEqual(['popesku']);
    expect(events()).not.toContain('popesku');
  });

  it('orders the groups clients, offers, workers, pages, help, and Enter opens the first row', async () => {
    answer = () => ({
      ...nothingFound,
      clients: { items: [{ ...client, legalName: 'Abonament Grup SRL' }], more: false },
    });
    const runtime = mount();
    const { user, box, input } = await openBox();

    await user.type(input, 'abonament');
    await within(box).findByTestId('search-client');
    const headings = [...box.querySelectorAll('[cmdk-group-heading]')].map((h) => h.textContent);
    expect(headings).toEqual(['Clienți', 'Pagini', 'Ajutor']);

    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}`)
    );
    expect(captureEvent).toHaveBeenCalledWith('search_result_opened', { kind: 'client' });
  });

  it('finds pages and help from one letter, without asking the server', async () => {
    mount();
    const { user, box, input } = await openBox();

    await user.type(input, 'ab');
    expect(await within(box).findAllByTestId('search-page')).not.toHaveLength(0);
    expect(within(box).getByText('Clienții și lucrătorii apar de la 3 litere')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(requestsTo('/search')).toHaveLength(0);
  });

  it("drops an earlier term's records once the term is cleared", async () => {
    answer = () => ({ ...nothingFound, clients: { items: [client], more: false } });
    mount();
    const { user, box, input } = await openBox();

    await user.type(input, 'exemplu');
    await within(box).findByTestId('search-client');
    await user.clear(input);
    await user.type(input, 'setari');
    expect(within(box).queryByTestId('search-client')).toBeNull();
    expect(within(box).getAllByTestId('search-page')[0]?.textContent).toContain('Setări');
  });

  it("adds the open client's sections to the pages", async () => {
    mount('owner', `/clienti/${clientId}`);
    const { user, box, input } = await openBox();

    await user.type(input, 'invitatii');
    expect(
      (await within(box).findAllByTestId('search-page')).map((row) => row.textContent)
    ).toEqual(expect.arrayContaining([expect.stringContaining('Portal și semnături')]));
  });

  it('leads a full group to the list with the same search', async () => {
    answer = () => ({
      clients: { items: [client], more: true },
      offers: { items: [], more: false },
      employees: { items: [worker], more: true },
    });
    const runtime = mount();
    const { user, box, input } = await openBox();

    await user.type(input, 'exemplu');
    expect((await within(box).findByTestId('search-more-employees')).textContent).toContain(
      'Caută „exemplu” în lista de lucrători'
    );
    const more = within(box).getByTestId('search-more-clients');
    expect(more.textContent).toContain('Caută „exemplu” în lista de clienți');
    await user.click(more);

    await waitFor(() => {
      expect(runtime.router.state.location.pathname).toBe('/clienti');
      expect(runtime.router.state.location.search).toMatchObject({ q: 'exemplu' });
    });
    expect(captureEvent).toHaveBeenCalledWith('search_result_opened', { kind: 'more' });
    expect(events()).not.toContain('exemplu');
  });

  it('opens a worker and keeps it under "Deschise recent" for this member', async () => {
    answer = () => ({ ...nothingFound, employees: { items: [worker], more: false } });
    const runtime = mount();
    const opened = await openBox();
    const { user, input } = opened;
    let { box } = opened;

    await user.type(input, 'popescu');
    await user.click(await within(box).findByTestId('search-employee'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(
        `/clienti/${clientId}/angajati/${employeeId}`
      )
    );

    ({ box } = await openBox());
    expect(within(box).getByText('Deschise recent')).toBeTruthy();
    expect(within(box).getByTestId('search-recent').textContent).toContain('Popescu Ion');
    expect(JSON.stringify(localStorage)).toContain(employeeId);
  });

  it('keeps recent items for the visit when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const runtime = mount();
    const opened = await openBox();
    const { user, input } = opened;
    let { box } = opened;
    expect(within(box).queryByText('Deschise recent')).toBeNull();

    await user.type(input, 'setari');
    await user.click(await within(box).findByTestId('search-page'));
    await waitFor(() =>
      expect(runtime.router.state.location.href).toBe('/actualizari?setari=profil')
    );
    expect(captureEvent).toHaveBeenCalledWith('search_result_opened', { kind: 'page' });

    ({ box } = await openBox());
    expect(within(box).getByTestId('search-recent').textContent).toContain('Setări');
  });

  it('says when nothing matches, links the help site and opens help in its tab', async () => {
    const tab = { focus: vi.fn() };
    const open = vi.fn(() => tab);
    vi.stubGlobal('open', open);
    mount();
    const { user, box, input } = await openBox();

    await user.type(input, 'macara turn');
    const nothing = await within(box).findByTestId('search-nothing');
    expect(nothing.textContent).toContain('Nu am găsit nimic pentru „macara turn”.');
    expect(within(nothing).getByTestId('search-help-home').getAttribute('target')).toBe(
      helpTabName
    );

    await user.clear(input);
    await user.type(input, 'cnp');
    await user.click((await within(box).findAllByTestId('search-help'))[0]!);
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/^http:\/\/localhost:4331\/.+#/),
      helpTabName
    );
    expect(tab.focus).toHaveBeenCalled();
    expect(captureEvent).toHaveBeenCalledWith('search_result_opened', { kind: 'help' });
  });

  it('opens on phones as a drawer with "Închide", and Ctrl+K toggles it', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === '(max-width: 767px)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Caută' }));
    await user.click(within(await screen.findByTestId('search-box')).getByTestId('search-close'));
    await waitFor(() => expect(screen.queryByTestId('search-box')).toBeNull());

    await user.keyboard('{Control>}k{/Control}');
    expect(await screen.findByTestId('search-box')).toBeTruthy();
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.queryByTestId('search-box')).toBeNull());
  });

  it('hides security and privacy settings while /me is pending or fails', async () => {
    let resolveMe!: (response: Response) => void;
    let meCalls = 0;
    mockApi((_init, url) => {
      if (url.pathname === '/me') {
        meCalls += 1;
        if (meCalls === 1) return new Promise<Response>((resolve) => (resolveMe = resolve));
        return Response.json({ error: 'internal' }, { status: 500 });
      }
      if (url.pathname === '/search') return Response.json(nothingFound);
      return undefined;
    });
    mountApp(authFixture(makeSession()).client, '/actualizari');
    const { user, box, input } = await openBox();

    await user.type(input, 'securitate');
    expect(within(box).queryAllByTestId('search-page')).toHaveLength(0);

    await user.clear(input);
    await user.type(input, 'confidentialitate');
    expect(within(box).queryAllByTestId('search-page')).toHaveLength(0);

    resolveMe(Response.json({ error: 'internal' }, { status: 500 }));
    await waitFor(() => expect(meCalls).toBeGreaterThanOrEqual(1));

    await user.clear(input);
    await user.type(input, 'securitate');
    expect(within(box).queryAllByTestId('search-page')).toHaveLength(0);
  });
});

describe('useSearchShortcut', () => {
  it('leaves Cmd/Ctrl+K alone where it is turned off, as in the document editor', () => {
    const toggle = vi.fn();
    const { rerender } = renderHook(({ enabled }) => useSearchShortcut(enabled, toggle), {
      initialProps: { enabled: false },
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
    expect(toggle).not.toHaveBeenCalled();

    rerender({ enabled: true });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});
