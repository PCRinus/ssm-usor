import { readOnlyReason } from '@ssm-usor/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  FoundSheetsResponse,
  ImportListResponse,
  JobPositionListResponse,
} from '@/api/generated/api';
import { readOnlyMessage, sessionExpiredMessage } from '@/lib/api-errors';
import { installFetchMock, mockApi as mockRoutes, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientOverviewRecord, clientRecord, meRecord, meResponse } from '@/test/records';

const sampleClient = clientRecord({
  legalName: 'OMV PETROM SA',
  vatPayer: true,
  caenCode: '0610',
  tradeRegisterNumber: 'J1997008302407',
  locality: 'Sector 1 Mun. București',
  addressLine: 'Str. Coralilor, nr. 22',
  legalRepresentativeName: null,
  declaredEmployeeCount: 120,
  currentEmployeeCount: 8,
});

const archivedClient = { ...sampleClient, archivedAt: '2026-09-21T08:00:00+00:00' };

const listed = (client: object = sampleClient, work: object = {}) => ({
  ...client,
  serviceContractState: null,
  clientSince: '2026-09-18T07:30:00+00:00',
  documentation: {
    state: 'issued',
    issuedCount: 23,
    totalCount: 23,
    lastGeneratedAt: '2026-09-20T10:00:00+00:00',
  },
  fireSafetyDocumentation: {
    state: 'issued',
    issuedCount: 24,
    totalCount: 24,
    lastGeneratedAt: '2026-10-01T10:00:00+00:00',
  },
  training: {
    employeeCount: 8,
    untrainedCount: 0,
    overdueCount: 0,
    dueCount: 0,
    attentionCount: 0,
    nextDueOn: '2027-02-14',
  },
  ...work,
});

const training = (counts: Partial<Record<string, number | string | null>>) => ({
  training: {
    employeeCount: 8,
    untrainedCount: 0,
    overdueCount: 0,
    dueCount: 0,
    attentionCount: 0,
    nextDueOn: null,
    ...counts,
  },
});

const meAs = (role: 'owner' | 'specialist') => () =>
  Response.json(
    meRecord({
      profile: { ...meResponse.profile, fullName: 'Ana Ionescu' },
      membership: { organization: { ...meResponse.membership.organization, name: 'S' }, role },
    })
  );

const sampleCompany = {
  cui: '1590082',
  legalName: 'OMV PETROM SA',
  vatPayer: true,
  caenCode: '0610',
  tradeRegisterNumber: 'J1997008302407',
  countyCode: 'B',
  locality: 'Sector 1 Mun. București',
  addressLine: 'Str. Coralilor, nr. 22',
  phone: '0256 000 111',
  iban: null,
  registrationStatus: 'INREGISTRAT din data 23.10.1997',
  inactive: false,
};

const emptyDetails = {
  legalRepresentativeName: null,
  legalRepresentativeRole: null,
  legalRepresentativeEmployeeId: null,
  legalRepresentativeEmployee: null,
  periodicTrainingMinutes: null,
  administrativeTrainingIntervalMonths: null,
  administrativeTrainingNotApplicable: false,
  workerTrainingIntervalMonths: null,
  workerTrainingNotApplicable: false,
  trainingFirstMonth: null,
  trainingDayFrom: null,
  trainingDayTo: null,
};

const page = (
  items: unknown[],
  meta: Partial<{ page: number; total: number; unfilteredTotal: number }> = {}
) => ({
  items,
  page: meta.page ?? 1,
  pageSize: 25,
  total: meta.total ?? items.length,
  unfilteredTotal: meta.unfilteredTotal ?? meta.total ?? items.length,
});

type Route = (init: RequestInit | undefined, url: URL) => Response | Promise<Response>;

function mockApi(
  routes: Partial<
    Record<
      | 'me'
      | 'list'
      | 'create'
      | 'lookup'
      | 'get'
      | 'update'
      | 'archive'
      | 'restore'
      | 'delete'
      | 'details'
      | 'saveDetails'
      | 'employees'
      | 'notes'
      | 'saveNotes'
      | 'overview',
      Route
    >
  > = {}
) {
  mockRoutes((init, url) => {
    const method = init?.method ?? 'GET';
    if (url.pathname === '/me' && routes.me) return routes.me(init, url);
    if (url.pathname === '/clients' && method === 'GET') {
      return routes.list?.(init, url) ?? Response.json(page([]));
    }
    if (url.pathname === '/clients' && method === 'POST') {
      return routes.create?.(init, url) ?? Response.json({ client: sampleClient }, { status: 201 });
    }
    if (url.pathname === `/clients/${sampleClient.id}` && method === 'GET') {
      return routes.get?.(init, url) ?? Response.json({ client: sampleClient });
    }
    if (url.pathname === `/clients/${sampleClient.id}` && method === 'PUT') {
      return routes.update?.(init, url) ?? Response.json({ client: sampleClient });
    }
    if (url.pathname === `/clients/${sampleClient.id}` && method === 'DELETE') {
      return routes.delete?.(init, url) ?? new Response(null, { status: 204 });
    }
    if (url.pathname === `/clients/${sampleClient.id}/overview` && method === 'GET') {
      return (
        routes.overview?.(init, url) ??
        Response.json({ overview: clientOverviewRecord({ currentEmployeeCount: 8 }) })
      );
    }
    if (url.pathname === `/clients/${sampleClient.id}/archive` && method === 'POST') {
      return routes.archive?.(init, url) ?? Response.json({ client: archivedClient });
    }
    if (url.pathname === `/clients/${sampleClient.id}/restore` && method === 'POST') {
      return routes.restore?.(init, url) ?? Response.json({ client: sampleClient });
    }
    if (url.pathname === `/clients/${sampleClient.id}/documents` && method === 'GET') {
      return Response.json({
        items:
          url.searchParams.get('set') === 'fire_safety'
            ? [{ draft: { id: 'r3' } }, { draft: null }]
            : [{ draft: { id: 'r1' } }, { draft: null }, { draft: { id: 'r2' } }],
        lastGeneration: null,
        firstDecisionNumber: null,
      });
    }
    if (url.pathname === `/clients/${sampleClient.id}/employees` && method === 'GET') {
      return routes.employees?.(init, url) ?? Response.json(page([]));
    }
    if (url.pathname === `/clients/${sampleClient.id}/document-details`) {
      return method === 'PATCH'
        ? (routes.saveDetails?.(init, url) ??
            Response.json({ documentDetails: JSON.parse(String(init?.body)) }))
        : (routes.details?.(init, url) ?? Response.json({ documentDetails: emptyDetails }));
    }
    if (url.pathname === `/clients/${sampleClient.id}/workplaces` && method === 'GET') {
      return Response.json({ items: [] });
    }
    if (method === 'GET') {
      const clientImports = `/imports?clientId=${sampleClient.id}`;
      switch (`${url.pathname}${url.search}`) {
        case `${clientImports}&kind=client&status=confirmed`:
        case `${clientImports}&kind=employees`:
        case `${clientImports}&kind=employees&status=confirmed`:
          return Response.json({ items: [] } satisfies ImportListResponse);
        case `/clients/${sampleClient.id}/job-positions`:
          return Response.json({ items: [] } satisfies JobPositionListResponse);
        case `/clients/${sampleClient.id}/fire-equipment`:
          return Response.json({ items: [] } satisfies FireEquipmentListResponse);
        case `/clients/${sampleClient.id}/fire-installations`:
          return Response.json({ items: [] } satisfies FireInstallationListResponse);
        case `/clients/${sampleClient.id}/found-sheets`:
          return Response.json({ items: [], total: 0 } satisfies FoundSheetsResponse);
      }
    }
    if (url.pathname === `/clients/${sampleClient.id}/owner-notes`) {
      return method === 'PUT'
        ? (routes.saveNotes?.(init, url) ??
            Response.json({
              notes: { ...JSON.parse(String(init?.body)), updatedAt: '2026-09-18T10:00:00+00:00' },
            }))
        : (routes.notes?.(init, url) ?? Response.json({ notes: { body: '', updatedAt: null } }));
    }
    if (url.pathname === '/companies/lookup') {
      return routes.lookup?.(init, url) ?? Response.json({ company: sampleCompany });
    }
  });
}

installFetchMock();

describe('clients list', () => {
  it('lists clients from the API with the VAT prefix under the name', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    mountApp(authFixture(makeSession()).client, '/clienti');
    const row = await screen.findByTestId('clients-row');
    expect(within(row).getByText('OMV PETROM SA')).toBeTruthy();
    expect(within(row).queryByText('CAEN 0610')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Sediu social' })).toBeNull();
    expect(within(row).getByTestId('clients-cui').textContent).toBe('RO1590082');
    expect(within(row).queryByText(/Sector 1/)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /^CUI/ })).toBeNull();
    // The list count, not what was declared.
    expect(within(row).getByText('8')).toBeTruthy();
    expect(within(row).queryByText('120')).toBeNull();
    expect(screen.getByTestId('clients-count').textContent).toBe('1 client');
    const [url, init] = requestsTo('/clients')[0]!;
    const query = new URL(String(url)).searchParams;
    expect(query.get('page')).toBe('1');
    expect(query.get('pageSize')).toBe('25');
    expect(query.get('sort')).toBe('legalName');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-access-token');
  });

  it('shows where each client stands with its SSM and its SU documentation', async () => {
    mockApi({
      list: () =>
        Response.json(
          page([
            listed(sampleClient, {
              documentation: {
                state: 'none',
                issuedCount: 0,
                totalCount: 23,
                lastGeneratedAt: null,
              },
              fireSafetyDocumentation: {
                state: 'none',
                issuedCount: 0,
                totalCount: 24,
                lastGeneratedAt: null,
              },
            }),
            listed(
              { ...sampleClient, id: 'b2', legalName: 'IN LUCRU SRL' },
              {
                documentation: {
                  state: 'in_progress',
                  issuedCount: 18,
                  totalCount: 24,
                  lastGeneratedAt: '2026-09-20T10:00:00+00:00',
                },
                fireSafetyDocumentation: {
                  state: 'in_progress',
                  issuedCount: 1,
                  totalCount: 24,
                  lastGeneratedAt: '2026-10-01T10:00:00+00:00',
                },
              }
            ),
            listed({ ...sampleClient, id: 'c3', legalName: 'GATA SRL' }),
          ])
        ),
    });
    mountApp(authFixture(makeSession()).client, '/clienti');
    const [none, working, done] = await screen.findAllByTestId('clients-row');
    expect(screen.getByRole('columnheader', { name: /Documentație SSM/ })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /Documentație SU/ })).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: /Posturi/ })).toBeNull();
    expect(within(none!).getByTestId('clients-documentation').textContent).toBe('Negenerată');
    expect(within(none!).queryByTestId('clients-documentation-progress')).toBeNull();
    expect(within(none!).getByTestId('clients-fire-safety-documentation').textContent).toBe(
      'Negenerată'
    );
    expect(within(none!).queryByTestId('clients-fire-safety-documentation-progress')).toBeNull();
    expect(within(working!).getByTestId('clients-documentation').textContent).toBe('În lucru');
    expect(within(working!).getByTestId('clients-documentation-progress').textContent).toBe(
      '18/24'
    );
    expect(within(working!).getByText('18 din 24 emise').className).toContain('sr-only');
    expect(within(working!).getByTestId('clients-fire-safety-documentation').textContent).toBe(
      'În lucru'
    );
    expect(
      within(working!).getByTestId('clients-fire-safety-documentation-progress').textContent
    ).toBe('1/24');
    expect(within(done!).getByTestId('clients-documentation').textContent).toBe('Emisă');
    expect(within(done!).getByTestId('clients-fire-safety-documentation').textContent).toBe(
      'Emisă'
    );
    expect(
      within(done!).getByTestId('clients-fire-safety-documentation-progress').textContent
    ).toBe('24/24');
  });

  it('sorts by the progress of either documentation set through the API', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    await user.click(screen.getByTestId('sort-documentation'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ sort: 'documentation' })
    );
    await user.click(screen.getByTestId('sort-fireSafetyDocumentation'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ sort: 'fireSafetyDocumentation' })
    );
    const sorts = requestsTo('/clients').map(([url]) =>
      new URL(String(url)).searchParams.get('sort')
    );
    expect(sorts).toEqual(expect.arrayContaining(['documentation', 'fireSafetyDocumentation']));
  });

  it('shows when each company became a client, newest first on the first click', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const row = await screen.findByTestId('clients-row');
    expect(within(row).getByText('18.09.2026')).toBeTruthy();
    await userEvent.setup().click(screen.getByTestId('sort-clientSince'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ sort: 'clientSince', order: 'desc' })
    );
    const query = new URL(String(requestsTo('/clients').at(-1)![0])).searchParams;
    expect(query.get('sort')).toBe('clientSince');
    expect(query.get('order')).toBe('desc');
  });

  it('dims the earlier rows while another sort loads', async () => {
    let answerSorted: (response: Response) => void = () => {};
    mockApi({
      list: (_, url) =>
        url.searchParams.get('sort') === 'currentEmployeeCount'
          ? new Promise<Response>((resolve) => {
              answerSorted = resolve;
            })
          : Response.json(page([sampleClient])),
    });
    mountApp(authFixture(makeSession()).client, '/clienti');
    await screen.findByTestId('clients-row');
    const table = screen.getByRole('table');
    expect(table.getAttribute('aria-busy')).toBeNull();
    await userEvent.setup().click(screen.getByTestId('sort-currentEmployeeCount'));
    await waitFor(() => expect(table.getAttribute('aria-busy')).toBe('true'));
    expect(screen.getByTestId('clients-row').closest('tbody')?.className).toContain('opacity-50');
    answerSorted(Response.json(page([sampleClient])));
    await waitFor(() => expect(table.getAttribute('aria-busy')).toBeNull());
    expect(screen.getByTestId('clients-row').closest('tbody')?.className).not.toContain(
      'opacity-50'
    );
  });

  it('rolls up the training of each client and opens its workers in that state', async () => {
    mockApi({
      list: () =>
        Response.json(
          page([
            listed(
              { ...sampleClient, id: 'a1', legalName: 'NEINSTRUITI SRL' },
              training({ untrainedCount: 3, attentionCount: 3 })
            ),
            listed(
              { ...sampleClient, id: 'a2', legalName: 'AMESTEC SRL' },
              training({ untrainedCount: 1, overdueCount: 2, attentionCount: 3, dueCount: 1 })
            ),
            listed(
              { ...sampleClient, id: 'a3', legalName: 'SCADENTE SRL' },
              training({ dueCount: 1, nextDueOn: '2026-11-20' })
            ),
            listed({ ...sampleClient, id: 'a4', legalName: 'LA ZI SRL' }),
            listed(
              { ...sampleClient, id: 'a5', legalName: 'FARA OAMENI SRL' },
              training({ employeeCount: 0 })
            ),
          ])
        ),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const [untrained, mixed, due, current, empty] = await screen.findAllByTestId('clients-row');
    expect(within(untrained!).getByTestId('clients-training').textContent).toBe('3 de instruit');
    expect(within(mixed!).getByTestId('clients-training').textContent).toBe('3 de instruit');
    expect(within(due!).getByTestId('clients-training').textContent).toBe('1 scadentă');
    expect(within(due!).getByText('20.11.2026')).toBeTruthy();
    expect(within(current!).getByTestId('clients-training').textContent).toBe('La zi');
    expect(within(current!).getByText('14.02.2027')).toBeTruthy();
    expect(within(empty!).queryByTestId('clients-training')).toBeNull();
    expect(within(untrained!).getByTestId('clients-training').getAttribute('href')).toBe(
      '/clienti/a1/angajati?attention=toTrain'
    );
    expect(within(mixed!).getByTestId('clients-training').getAttribute('href')).toBe(
      '/clienti/a2/angajati?attention=toTrain'
    );
    expect(within(current!).getByTestId('clients-training').getAttribute('href')).toBe(
      '/clienti/a4/angajati?ssmTraining=current&suTraining=current'
    );
    expect(within(due!).getByTestId('clients-training').getAttribute('href')).toBe(
      '/clienti/a3/angajati?attention=trainingDue'
    );
    await userEvent.setup().click(screen.getByTestId('sort-training'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ sort: 'training' }));
    expect(new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.get('sort')).toBe(
      'training'
    );
  });

  it('searches through the URL and counts the matches out of every client', async () => {
    mockApi({
      list: (_, url) =>
        Response.json(
          url.searchParams.get('q')
            ? page([listed()], { total: 1, unfilteredTotal: 80 })
            : page([listed()], { total: 80 })
        ),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    await screen.findByTestId('clients-row');
    expect(screen.getByTestId('clients-count').textContent).toBe('80 de clienți');
    await userEvent.setup().type(screen.getByTestId('clients-search'), 'RO 1590082');
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ q: 'RO 1590082' }));
    await waitFor(() =>
      expect(screen.getByTestId('clients-count').textContent).toBe('1 din 80 de clienți')
    );
    expect(new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.get('q')).toBe(
      'RO 1590082'
    );
  });

  it('filters from the panel, shows each filter in the strip, and removes it there', async () => {
    mockApi({
      me: meAs('owner'),
      list: (_, url) =>
        Response.json(
          url.searchParams.has('training')
            ? page([listed()], { total: 1, unfilteredTotal: 26 })
            : page([listed()], { total: 26 })
        ),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    await user.click(screen.getByTestId('clients-filters'));
    const panel = await screen.findByTestId('clients-filters-panel');
    expect(within(panel).getByText('Contract')).toBeTruthy();
    await user.click(within(panel).getByTestId('clients-filters-training-untrained'));
    await user.click(within(panel).getByTestId('clients-filters-training-overdue'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({
        training: ['untrained', 'overdue'],
      })
    );
    const query = new URL(String(requestsTo('/clients').at(-1)![0])).searchParams;
    expect(query.getAll('training')).toEqual(['untrained', 'overdue']);
    await waitFor(() =>
      expect(screen.getByTestId('clients-count').textContent).toBe('1 din 26 de clienți')
    );
    expect(screen.getByTestId('clients-filters-count').textContent).toBe('1');
    expect(within(panel).getByTestId('clients-filters-show').textContent).toBe('Arată 1 client');
    await user.click(within(panel).getByTestId('clients-filters-show'));
    const strip = screen.getByTestId('clients-applied-filters');
    expect(within(strip).getByTestId('clients-applied-filters-training').textContent).toContain(
      'Neinstruiți, Depășită'
    );
    await user.click(within(strip).getByRole('button', { name: 'Scoate filtrul Instruire' }));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    expect(screen.queryByTestId('clients-applied-filters')).toBeNull();
  });

  it('keeps the scroll where it was when a filter or the sort changes', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    vi.mocked(window.scrollTo).mockClear();
    await user.click(screen.getByTestId('clients-filters'));
    await user.click(await screen.findByTestId('clients-filters-county-add'));
    await user.click(await screen.findByTestId('clients-filters-county-BN'));
    await waitFor(() => expect(runtime.router.state.location.searchStr).toBe('?county=BN'));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /Lucrători/ }));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toMatchObject({ sort: 'currentEmployeeCount' })
    );
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('picks counties from their own searchable list', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    await user.click(screen.getByTestId('clients-filters'));
    await user.click(await screen.findByTestId('clients-filters-county-add'));
    await user.type(await screen.findByTestId('clients-filters-county-search'), 'bistrita');
    await user.click(screen.getByTestId('clients-filters-county-BN'));
    await waitFor(() => expect(runtime.router.state.location.searchStr).toBe('?county=BN'));
    expect(
      new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.getAll('county')
    ).toEqual(['BN']);
  });

  it("keeps an owner's contract filter from a link while the role loads", async () => {
    mockApi({ me: meAs('owner'), list: () => Response.json(page([listed()])) });
    mountApp(authFixture(makeSession()).client, '/clienti?contract=%5B%22endingWithin60Days%22%5D');
    await screen.findByTestId('clients-row');
    expect(requestsTo('/clients').length).toBeGreaterThan(0);
    expect(
      requestsTo('/clients').every(
        ([url]) => new URL(String(url)).searchParams.get('contract') === 'endingWithin60Days'
      )
    ).toBe(true);
    expect(screen.getByTestId('clients-applied-filters-contract')).toBeTruthy();
  });

  it('keeps the contract filter away from a specialist, even from a link', async () => {
    mockApi({ me: meAs('specialist'), list: () => Response.json(page([listed()])) });
    mountApp(
      authFixture(makeSession()).client,
      '/clienti?contract=%5B%22endingWithin60Days%22%5D&county=%5B%22CJ%22%5D'
    );
    await screen.findByTestId('clients-row');
    await waitFor(() =>
      expect(
        new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.getAll('county')
      ).toEqual(['CJ'])
    );
    expect(
      requestsTo('/clients').every(([url]) => !new URL(String(url)).searchParams.has('contract'))
    ).toBe(true);
    await userEvent.setup().click(screen.getByTestId('clients-filters'));
    const panel = await screen.findByTestId('clients-filters-panel');
    expect(within(panel).queryByText('Contract')).toBeNull();
  });

  it('says when no client matches, and clears the filters from there', async () => {
    mockApi({
      list: (_, url) =>
        Response.json(
          url.searchParams.has('training')
            ? page([], { total: 0, unfilteredTotal: 80 })
            : page([listed()], { total: 80 })
        ),
    });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/clienti?training=%5B%22overdue%22%5D'
    );
    const empty = await screen.findByTestId('clients-empty-filtered');
    expect(screen.queryByTestId('clients-empty')).toBeNull();
    expect(screen.getByTestId('clients-count').textContent).toBe('0 din 80 de clienți');
    expect(screen.getByTestId('clients-add')).toBeTruthy();
    expect(screen.getByTestId('clients-applied-filters')).toBeTruthy();
    await userEvent.setup().click(within(empty).getByTestId('clients-empty-clear'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    await screen.findByTestId('clients-row');
  });

  it('clears the filters from the panel and from the strip, leaving the search', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/clienti?q=alfa&county=%5B%22CJ%22%5D&training=%5B%22due%22%5D'
    );
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    await user.click(screen.getByTestId('clients-applied-filters-clear'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ q: 'alfa' }));

    await act(() =>
      runtime.router.navigate({
        to: '/clienti',
        search: { q: 'alfa', county: ['BH'] },
      })
    );
    await user.click(await screen.findByTestId('clients-filters'));
    const panel = await screen.findByTestId('clients-filters-panel');
    await user.click(within(panel).getByTestId('clients-filters-clear'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ q: 'alfa' }));
  });

  it('keeps the good values of a filter when a link holds a bad one', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    mountApp(authFixture(makeSession()).client, '/clienti?county=%5B%22CJ%22%2C%22XX%22%5D');
    await screen.findByTestId('clients-row');
    expect(
      new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.getAll('county')
    ).toEqual(['CJ']);
  });

  it('loads the list without the contract filter when the account cannot be read', async () => {
    mockApi({
      me: () => Response.json({ error: 'internal_error' }, { status: 500 }),
      list: () => Response.json(page([listed()])),
    });
    mountApp(authFixture(makeSession()).client, '/clienti?contract=%5B%22endingWithin60Days%22%5D');
    await screen.findByTestId('clients-row', {}, { timeout: 5000 });
    expect(
      requestsTo('/clients').every(([url]) => !new URL(String(url)).searchParams.has('contract'))
    ).toBe(true);
  });

  it('announces the count as it changes, in the list and in the panel', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    mountApp(authFixture(makeSession()).client, '/clienti');
    await screen.findByTestId('clients-row');
    expect(screen.getByTestId('clients-count').getAttribute('aria-live')).toBe('polite');
    await userEvent.setup().click(screen.getByTestId('clients-filters'));
    const show = within(await screen.findByTestId('clients-filters-panel')).getByTestId(
      'clients-filters-show'
    );
    expect(show.querySelector('[aria-live="polite"]')?.textContent).toBe('Arată 1 client');
  });

  it('clears a search that finds nothing from the empty state', async () => {
    mockApi({
      list: (_, url) =>
        Response.json(
          url.searchParams.get('q')
            ? page([], { total: 0, unfilteredTotal: 25 })
            : page([listed()], { total: 25 })
        ),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti?q=zzz');
    const empty = await screen.findByTestId('clients-empty-filtered');
    expect(empty.textContent).toContain('căutării „zzz”');
    const clear = within(empty).getByTestId('clients-empty-clear');
    expect(clear.textContent).toBe('Șterge căutarea');
    await userEvent.setup().click(clear);
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    await screen.findByTestId('clients-row');
  });

  it('offers no filters among the archived clients, and still searches them', async () => {
    mockApi({ list: () => Response.json(page([listed(archivedClient)])) });
    mountApp(authFixture(makeSession()).client, '/clienti?status=archived&county=%5B%22CJ%22%5D');
    await screen.findByTestId('clients-row');
    expect(screen.getByTestId('clients-search')).toBeTruthy();
    expect(screen.queryByTestId('clients-filters')).toBeNull();
    expect(screen.queryByTestId('clients-applied-filters')).toBeNull();
    expect(new URL(String(requestsTo('/clients').at(-1)![0])).searchParams.has('county')).toBe(
      false
    );
  });

  describe('on a phone', () => {
    beforeEach(() => {
      const media = window.matchMedia;
      vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({ ...media(query), matches: query === '(max-width: 767px)' }))
      );
    });

    it('leaves the list as it was when the sheet closes without applying', async () => {
      mockApi({ list: () => Response.json(page([listed()])) });
      const runtime = mountApp(authFixture(makeSession()).client, '/clienti?county=%5B%22CJ%22%5D');
      const user = userEvent.setup();
      await screen.findByTestId('clients-row');
      await user.click(screen.getByTestId('clients-filters'));
      const sheet = await screen.findByTestId('clients-filters-sheet');
      await user.click(within(sheet).getByTestId('clients-filters-group-training'));
      await user.click(within(sheet).getByTestId('clients-filters-training-due'));
      await user.click(within(sheet).getByTestId('clients-filters-clear'));
      expect(within(sheet).getByTestId('clients-filters-open-county').textContent).toContain(
        'Toate'
      );
      await user.click(within(sheet).getByRole('button', { name: 'Închide' }));
      await waitFor(() => expect(screen.queryByTestId('clients-filters-sheet')).toBeNull());
      expect(runtime.router.state.location.search).toEqual({ county: ['CJ'] });
    });

    it('clears every filter from the sheet once applied', async () => {
      mockApi({ list: () => Response.json(page([listed()])) });
      const runtime = mountApp(
        authFixture(makeSession()).client,
        '/clienti?county=%5B%22CJ%22%5D&training=%5B%22due%22%5D'
      );
      const user = userEvent.setup();
      await screen.findByTestId('clients-row');
      await user.click(screen.getByTestId('clients-filters'));
      const sheet = await screen.findByTestId('clients-filters-sheet');
      await user.click(within(sheet).getByTestId('clients-filters-clear'));
      await user.click(within(sheet).getByTestId('clients-filters-apply'));
      await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    });

    it('moves focus into the county list and back to its row, and Escape goes back', async () => {
      mockApi({ list: () => Response.json(page([listed()])) });
      mountApp(authFixture(makeSession()).client, '/clienti');
      const user = userEvent.setup();
      await screen.findByTestId('clients-row');
      await user.click(screen.getByTestId('clients-filters'));
      const sheet = await screen.findByTestId('clients-filters-sheet');
      await user.click(within(sheet).getByTestId('clients-filters-open-county'));
      const search = await within(sheet).findByTestId('clients-filters-county-search');
      await waitFor(() => expect(document.activeElement).toBe(search));
      await user.click(within(sheet).getByTestId('clients-filters-county-CJ'));
      await user.click(within(sheet).getByTestId('clients-filters-back'));
      await waitFor(() =>
        expect(document.activeElement).toBe(
          within(sheet).getByTestId('clients-filters-open-county')
        )
      );
      await user.click(within(sheet).getByTestId('clients-filters-open-county'));
      await within(sheet).findByTestId('clients-filters-county-search');
      await user.keyboard('{Escape}');
      const row = await within(sheet).findByTestId('clients-filters-open-county');
      expect(row.textContent).toContain('Cluj');
      expect(screen.getByTestId('clients-filters-sheet')).toBeTruthy();
    });

    it('chooses in a sheet that counts the choice before showing it', async () => {
      mockApi({
        list: (_, url) =>
          Response.json(
            url.searchParams.has('county')
              ? page([listed()], { total: 3, unfilteredTotal: 80 })
              : page([listed()], { total: 80 })
          ),
      });
      const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
      const user = userEvent.setup();
      await screen.findByTestId('clients-row');
      const counts = () =>
        requestsTo('/clients').filter(
          ([url]) => new URL(String(url)).searchParams.get('pageSize') === '1'
        );
      expect(counts()).toHaveLength(0);
      await user.click(screen.getByTestId('clients-filters'));
      const sheet = await screen.findByTestId('clients-filters-sheet');
      expect(within(sheet).getByTestId('clients-filters-apply').textContent).toBe(
        'Arată 80 de clienți'
      );
      await user.click(within(sheet).getByTestId('clients-filters-open-county'));
      await user.click(await within(sheet).findByTestId('clients-filters-county-CJ'));
      await waitFor(() =>
        expect(within(sheet).getByTestId('clients-filters-apply').textContent).toBe(
          'Arată 3 clienți'
        )
      );
      expect(runtime.router.state.location.search).toEqual({});
      await user.click(within(sheet).getByTestId('clients-filters-back'));
      expect(within(sheet).getByTestId('clients-filters-open-county').textContent).toContain(
        'Cluj'
      );
      await user.click(within(sheet).getByTestId('clients-filters-apply'));
      await waitFor(() => expect(runtime.router.state.location.searchStr).toBe('?county=CJ'));
      await waitFor(() => expect(screen.queryByTestId('clients-filters-sheet')).toBeNull());

      await user.click(screen.getByRole('button', { name: 'Scoate filtrul Județ' }));
      await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
      await user.click(screen.getByTestId('clients-filters'));
      const reopened = await screen.findByTestId('clients-filters-sheet');
      expect(within(reopened).getByTestId('clients-filters-open-county').textContent).toContain(
        'Toate'
      );
    });
  });

  it('opens a client from anywhere on its row', async () => {
    mockApi({ list: () => Response.json(page([sampleClient])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const row = await screen.findByTestId('clients-row');
    await userEvent.setup().click(within(row).getByText('RO1590082'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${sampleClient.id}`)
    );
  });

  it('pages and sorts through the URL', async () => {
    mockApi({
      list: (_, url) =>
        Response.json(
          page(
            url.searchParams.get('page') === '2'
              ? [{ ...sampleClient, id: 'b2', legalName: 'ZETA SRL' }]
              : [sampleClient],
            { page: Number(url.searchParams.get('page') ?? 1), total: 26 }
          )
        ),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    expect(screen.getByTestId('pager-summary').textContent).toBe('1–25 din 26 de clienți');
    await user.click(screen.getByTestId('pager-next'));
    await screen.findByText('ZETA SRL');
    expect(runtime.router.state.location.search).toEqual({ page: 2 });
    // A sort change replaces the entry and returns to the first page.
    await user.click(screen.getByTestId('sort-currentEmployeeCount'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ sort: 'currentEmployeeCount' })
    );
    expect(screen.getByRole('columnheader', { name: /Lucrători/ }).getAttribute('aria-sort')).toBe(
      'ascending'
    );
    const last = requestsTo('/clients').at(-1)!;
    const query = new URL(String(last[0])).searchParams;
    expect(query.get('sort')).toBe('currentEmployeeCount');
    expect(query.get('page')).toBe('1');
  });

  it('shows an empty state that leads to the creation page, whose arrow goes back to it', async () => {
    mockApi();
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    await screen.findByTestId('clients-empty');
    expect(screen.queryByTestId('page-back')).toBeNull();
    expect(screen.getByTestId('clients-count').textContent).toBe('0 clienți');
    expect(screen.getByRole('main').classList).toContain('max-w-[110rem]');
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: /^Adaugă manual/ }));
    await screen.findByTestId('new-client-page');
    expect(screen.getByRole('main').classList).toContain('max-w-7xl');
    await waitFor(() => expect(document.title).toBe('Client nou — Clienți — SSM Ușor'));
    expect(runtime.router.state.location.pathname).toBe('/clienti/nou');
    expect(screen.getByRole('heading', { level: 1, name: 'Client nou' })).toBeTruthy();
    const back = screen.getByRole('link', { name: 'Înapoi' });
    expect(back.getAttribute('href')).toBe('/clienti');
    await user.click(back);
    await screen.findByTestId('clients-empty');
    expect(screen.getByRole('main').classList).toContain('max-w-[110rem]');
    expect(runtime.router.state.location.pathname).toBe('/clienti');
  });

  it('names the documents that can wait when creating a client', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const page = within(await screen.findByTestId('new-client-page'));
    expect(page.getByText(/Câmpurile cu steluță/)).toBeTruthy();
    expect(page.getByLabelText(/Cod CAEN.*pentru fișa de solicitare/)).toBeTruthy();
    expect(page.getByLabelText(/Telefon.*pentru fișele pentru medicina muncii/)).toHaveProperty(
      'required',
      false
    );
    expect(page.getByText(/Adresa completă.*pentru contract și fișele/)).toBeTruthy();
    expect(page.getByText(/nume și funcție.*pentru contract, documentația SSM și SU/)).toBeTruthy();
  });

  it('names the clients list as the way back on a new client opened from a link', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    await screen.findByTestId('new-client-page');
    const back = screen.getByRole('link', { name: 'Înapoi la clienți' });
    expect(back.getAttribute('href')).toBe('/clienti');
    expect(screen.queryByRole('navigation', { name: 'breadcrumb' })).toBeNull();
  });

  it('offers the first client only in the empty state, not again above the list', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti');
    const empty = await screen.findByTestId('clients-empty');
    expect(within(empty).getByTestId('clients-start-form')).toBeTruthy();
    expect(within(empty).getByTestId('clients-start-import')).toBeTruthy();
    expect(screen.queryByTestId('clients-add')).toBeNull();
    expect(screen.queryByTestId('clients-import')).toBeNull();
  });

  it('shows the header actions once the loaded list has rows, and not while it loads', async () => {
    let answer: ((response: Response) => void) | undefined;
    mockApi({ list: () => new Promise<Response>((resolve) => (answer = resolve)) });
    mountApp(authFixture(makeSession()).client, '/clienti');
    await screen.findByTestId('clients-page');
    await waitFor(() => expect(answer).toBeDefined());
    expect(screen.queryByTestId('clients-add')).toBeNull();
    expect(screen.queryByTestId('clients-import')).toBeNull();
    answer!(Response.json(page([listed()])));
    await screen.findByText('OMV PETROM SA');
    expect(screen.getByTestId('clients-add')).toBeTruthy();
    expect(screen.getByTestId('clients-import')).toBeTruthy();
    expect(screen.queryByTestId('clients-empty')).toBeNull();
  });

  it('keeps the table, the pager and the header actions on a page past the last one', async () => {
    mockApi({
      list: (_init, url) => {
        const requested = Number(url.searchParams.get('page'));
        return Response.json(
          requested > 2
            ? page([], { page: requested, total: 30 })
            : page([listed()], { page: requested, total: 30 })
        );
      },
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti?page=5');
    expect((await screen.findByTestId('data-table-page-empty')).textContent).toBe(
      'Pagina 5 nu are rânduri.'
    );
    expect(screen.getByTestId('clients-table')).toBeTruthy();
    expect(screen.getByTestId('pager-summary')).toBeTruthy();
    expect(screen.getByTestId('clients-add')).toBeTruthy();
    expect(screen.queryByTestId('clients-empty')).toBeNull();
    await userEvent.setup().click(screen.getByTestId('data-table-last-page'));
    await screen.findByText('OMV PETROM SA');
    expect(runtime.router.state.location.search).toEqual({ page: 2 });
  });

  it('keeps the header actions on an empty archived list, which offers none of its own', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti?status=archived');
    const empty = await screen.findByTestId('clients-empty');
    expect(empty.textContent).toContain('Niciun client arhivat');
    expect(within(empty).queryByTestId('clients-start-ways')).toBeNull();
    expect(screen.getByTestId('clients-add')).toBeTruthy();
    expect(screen.getByTestId('clients-import')).toBeTruthy();
  });

  it('uses the loaded client name and active section in the browser title', async () => {
    mockApi({ me: meAs('owner') });
    mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}/angajati`);
    await screen.findByTestId('client-page');
    await waitFor(() => expect(document.title).toBe('Lucrători — OMV PETROM SA — SSM Ușor'));
  });

  it('explains a missing membership and can retry', async () => {
    let attempts = 0;
    mockApi({
      list: () => {
        attempts += 1;
        return attempts === 1
          ? Response.json({ error: 'forbidden', message: 'No membership' }, { status: 403 })
          : Response.json(page([sampleClient]));
      },
    });
    mountApp(authFixture(makeSession()).client, '/clienti');
    const error = await screen.findByTestId('clients-error');
    expect(error.textContent).toContain('nu face parte dintr-o organizație');
    await userEvent.setup().click(screen.getByTestId('clients-retry'));
    await screen.findByTestId('clients-row');
  });

  it('protects the creation page', async () => {
    mockApi();
    const runtime = mountApp(authFixture().client, '/clienti/nou');
    await screen.findByTestId('login-page');
    expect(runtime.router.state.location.pathname).toBe('/autentificare');
  });
});

describe('client home', () => {
  const home = `/clienti/${sampleClient.id}`;
  const sectionLabels = () =>
    screen
      .getAllByTestId('client-section')
      .map((link) => link.querySelector('span > span')!.textContent);

  it('is where a client opens, under its header, with every section in three groups', async () => {
    mockApi({ me: meAs('owner') });
    const runtime = mountApp(authFixture(makeSession()).client, home);
    await screen.findByTestId('client-todo-none');
    expect(runtime.router.state.location.pathname).toBe(home);
    const header = screen.getByTestId('client-page').querySelector('header')!;
    expect(within(header).getByRole('heading', { level: 1 }).textContent).toBe('OMV PETROM SA');
    expect(header.textContent).toContain('RO1590082');
    expect(screen.getByTestId('client-employee-count').textContent).toBe('8');
    expect(screen.getByTestId('client-import')).toBeTruthy();
    expect(screen.getByTestId('client-archive')).toBeTruthy();
    expect(screen.getByTestId('client-todo-none').textContent).toBe(
      'Nimic urgent pentru acest client.'
    );
    expect(
      screen
        .getAllByTestId('client-section-group')
        .map((group) => group.querySelector('h2')!.textContent)
    ).toEqual(['Lucrători și instruiri', 'Documentație', 'Datele clientului']);
    expect(sectionLabels()).toEqual([
      'Lucrători',
      'Program de instruire și responsabili',
      'Instruiri ținute',
      'Portal și semnături',
      'Accidente de muncă',
      'Documentație SSM',
      'Documentație SU',
      'Contract',
      'Alte documente',
      'Firmă, reprezentant și contacte',
      'Puncte de lucru',
      'Mijloace de apărare',
      'Posturi și riscuri',
    ]);
    const states = Object.fromEntries(
      screen
        .getAllByTestId('client-section')
        .map((link) => [
          link.getAttribute('data-key'),
          within(link).queryByTestId('client-section-state')?.textContent,
        ])
    );
    expect(states).toMatchObject({
      workers: '8 lucrători',
      trainings: 'ultima pe 12.11.2026',
      documents: 'Emisă',
      company: 'Complet',
      files: 'niciun fișier',
      workAccidents: 'niciun eveniment în lucru',
    });
    const workplaces = screen
      .getAllByTestId('client-section')
      .find((link) => link.getAttribute('data-key') === 'workplaces')!;
    expect(workplaces.getAttribute('href')).toBe(`${home}/detalii#puncte-de-lucru`);
  });

  it('keeps the contract from a specialist', async () => {
    mockApi({ me: meAs('specialist') });
    mountApp(authFixture(makeSession()).client, home);
    await screen.findByTestId('client-todo-none');
    expect(sectionLabels()).not.toContain('Contract');
    expect(screen.queryByTestId('client-archive')).toBeNull();
  });

  it('says what is to do, the waiting import first, then the overdue, each with its way there', async () => {
    mockApi({
      me: meAs('owner'),
      overview: () =>
        Response.json({
          overview: clientOverviewRecord({
            training: { ...training({ dueCount: 2 }).training },
            pendingSignatureCount: 5,
            documentation: {
              occupationalSafety: {
                state: 'issued',
                issuedCount: 20,
                totalCount: 20,
                missingDataCount: 0,
                waitingDataCount: 0,
                behindCount: 2,
              },
              fireSafety: {
                state: 'in_progress',
                issuedCount: 3,
                totalCount: 24,
                missingDataCount: 4,
                waitingDataCount: 0,
                behindCount: 0,
              },
            },
            fireChecks: {
              overdue: {
                equipmentCount: 1,
                installationCount: 0,
                since: '2026-11-01',
                workplaceName: 'Sediu social',
              },
              nextOn: null,
            },
            import: {
              id: '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f',
              status: 'confirmed',
              openPartCount: 3,
              expiresAt: '2026-12-12T10:00:00+00:00',
            },
          }),
        }),
    });
    const runtime = mountApp(authFixture(makeSession()).client, home);
    const user = userEvent.setup();
    await screen.findAllByTestId('client-todo-row');
    const rows = screen.getAllByTestId('client-todo-row');
    expect(rows.map((row) => row.getAttribute('data-key'))).toEqual([
      'import',
      'fire-checks',
      'training-due',
      'missing-su',
      'behind-ssm',
      'signatures',
    ]);
    expect(rows[1]!.textContent).toContain(
      '1 stingător cu termenul de verificare depășit la Sediu social, din 01.11.2026'
    );
    expect(rows[3]!.textContent).toContain('4 date lipsă pentru Documentația SU');
    const actions = screen.getAllByTestId('client-todo-action');
    expect(actions.filter((action) => action.getAttribute('data-variant') === 'default')).toEqual([
      actions[0],
    ]);
    const states = screen.getAllByTestId('client-section-state').map((state) => state.textContent);
    expect(states).toContain('termen depășit');
    expect(states).toContain('de actualizat');
    expect(states).not.toContain('5 semnături în așteptare');
    await user.click(within(rows[2]!).getByTestId('client-todo-action'));
    await waitFor(() => expect(runtime.router.state.location.pathname).toBe(`${home}/angajati`));
    expect(runtime.router.state.location.search).toMatchObject({ attention: 'trainingDue' });
  });

  it('shows the sections by name alone when what is to do cannot be read', async () => {
    mockApi({
      me: meAs('owner'),
      overview: () => Response.json({ error: 'not_found', message: 'x' }, { status: 404 }),
    });
    mountApp(authFixture(makeSession()).client, home);
    await screen.findByTestId('client-todo-failed');
    expect(screen.queryAllByTestId('client-section-state')).toEqual([]);
    expect(screen.getAllByTestId('client-section')).toHaveLength(13);
  });

  it('starts a client with nothing filled in from its first steps, with grey states', async () => {
    mockApi({
      me: meAs('owner'),
      overview: () =>
        Response.json({
          overview: clientOverviewRecord({
            currentEmployeeCount: 0,
            training: { ...training({ employeeCount: 0 }).training },
            lastTrainingHeldOn: null,
            workAccidents: null,
            documentation: {
              occupationalSafety: {
                state: 'none',
                issuedCount: 0,
                totalCount: 20,
                missingDataCount: 6,
                waitingDataCount: 0,
                behindCount: 0,
              },
              fireSafety: {
                state: 'none',
                issuedCount: 0,
                totalCount: 24,
                missingDataCount: 6,
                waitingDataCount: 0,
                behindCount: 0,
              },
            },
            missingData: { company: 2, workplaces: 1 },
          }),
        }),
    });
    mountApp(authFixture(makeSession()).client, home);
    const steps = await screen.findByTestId('client-first-steps');
    expect(screen.queryByTestId('client-todo')).toBeNull();
    expect(within(steps).getAllByTestId('client-first-step')).toHaveLength(5);
    expect(
      within(steps)
        .getAllByRole('link')
        .filter((link) => link.getAttribute('data-variant') === 'default')
    ).toHaveLength(1);
    const company = screen
      .getAllByTestId('client-section')
      .find((link) => link.getAttribute('data-key') === 'company')!;
    const state = within(company).getByTestId('client-section-state');
    expect(state.textContent).toBe('de completat');
    expect(state.getAttribute('data-tone')).toBe('blank');
  });
});

describe('client section pages', () => {
  it('names the section and its client, with the way back home and its neighbours', async () => {
    mockApi({ me: meAs('owner') });
    mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}/angajati`);
    const page = await screen.findByTestId('client-page');
    expect(page.getAttribute('data-section')).toBe('workers');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toBe('Lucrători');
    expect(screen.getByTestId('client-fact').getAttribute('href')).toBe(
      `/clienti/${sampleClient.id}`
    );
    expect(screen.getByTestId('page-back').getAttribute('href')).toBe(
      `/clienti/${sampleClient.id}`
    );
    expect(screen.queryByRole('navigation', { name: 'Secțiunile clientului' })).toBeNull();
    for (const testId of ['client-section-steps', 'client-section-steps-bottom']) {
      const steps = screen.getByTestId(testId);
      expect(within(steps).queryByTestId('client-section-previous')).toBeNull();
      expect(within(steps).getByTestId('client-section-next').textContent).toBe(
        'Program de instruire și responsabili'
      );
    }
  });
});

describe('client creation', () => {
  it('validates required fields and formats before contacting the API', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.click(screen.getByTestId('client-submit'));
    expect((await screen.findByTestId('cui-error')).textContent).toBe('Introdu codul CUI.');
    expect(screen.getByTestId('legalName-error')).toBeTruthy();
    expect(screen.getByTestId('client-cui').getAttribute('aria-invalid')).toBe('true');
    await user.type(screen.getByTestId('client-cui'), '1590083');
    await user.type(screen.getByTestId('client-legal-name'), 'Firma');
    await user.click(screen.getByTestId('client-submit'));
    expect((await screen.findByTestId('cui-error')).textContent).toContain('CUI invalid');
    // A client's headcount is its employee list; only a lead declares one.
    expect(screen.queryByTestId('client-employees')).toBeNull();
    expect(requestsTo('/clients', 'POST')).toHaveLength(0);
  });

  it('requires a valid CUI before looking it up', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.click(screen.getByTestId('client-lookup'));
    expect((await screen.findByTestId('cui-error')).textContent).toContain('CUI valid');
    expect(requestsTo('/companies/lookup')).toHaveLength(0);
  });

  it('prefills from ANAF, auto-fills the representative role, sends the normalized request, and opens the client', async () => {
    mockApi({ list: () => Response.json(page([sampleClient])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    expect(screen.getByTestId('client-lookup').getAttribute('data-variant')).toBe('secondary');
    await user.type(screen.getByTestId('client-cui'), 'RO 1590082');
    await user.click(screen.getByTestId('client-lookup'));
    const status = await screen.findByTestId('client-lookup-status');
    expect(status.textContent).toContain('OMV PETROM SA');
    const [lookupUrl, lookupInit] = requestsTo('/companies/lookup')[0]!;
    expect(new URL(String(lookupUrl)).searchParams.get('cui')).toBe('1590082');
    expect(new Headers(lookupInit?.headers).get('Authorization')).toBe('Bearer test-access-token');
    expect((screen.getByTestId('client-legal-name') as HTMLInputElement).value).toBe(
      'OMV PETROM SA'
    );
    expect(screen.getByTestId('client-vat-payer').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('client-caen').textContent).toContain('0610');
    expect(screen.getByTestId('client-caen').textContent).toContain('Extracția petrolului brut');
    expect(screen.getByTestId('client-county').textContent).toContain('București');
    expect((screen.getByTestId('client-locality') as HTMLInputElement).value).toBe(
      'Sector 1 Mun. București'
    );
    await user.click(screen.getByTestId('client-office-activity'));
    await user.type(screen.getByTestId('client-representative'), 'Ion Popescu');
    expect((screen.getByTestId('client-representative-role') as HTMLInputElement).value).toBe(
      'Administrator'
    );
    await user.type(screen.getByTestId('client-contact-name'), 'Ana Contact');
    await user.click(screen.getByTestId('client-submit'));
    await screen.findByTestId('client-page');
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${sampleClient.id}`);
    const [, init] = requestsTo('/clients', 'POST')[0]!;
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-access-token');
    expect(JSON.parse(String(init?.body))).toEqual({
      legalName: 'OMV PETROM SA',
      cui: '1590082',
      vatPayer: true,
      caenCode: '0610',
      tradeRegisterNumber: 'J1997008302407',
      countyCode: 'B',
      locality: 'Sector 1 Mun. București',
      addressLine: 'Str. Coralilor, nr. 22',
      legalRepresentativeName: 'Ion Popescu',
      legalRepresentativeRole: 'Administrator',
      registeredOfficeHasActivity: true,
      contactName: 'Ana Contact',
      contactEmail: null,
      contactPhone: null,
      stage: 'client',
    });
    expect(await screen.findByText('OMV PETROM SA a fost adăugat.')).toBeTruthy();
  });

  it('clears the auto-filled representative role if the name is cleared before touching the role', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    const name = screen.getByTestId('client-representative') as HTMLInputElement;
    const role = screen.getByTestId('client-representative-role') as HTMLInputElement;
    await user.type(name, 'Ion Popescu');
    expect(role.value).toBe('Administrator');
    await user.clear(name);
    expect(role.value).toBe('');
  });

  it('keeps manual representative role edits and resets ANAF status, checkbox, and form on save-and-add-another', async () => {
    mockApi();
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.click(screen.getByTestId('client-lookup'));
    await screen.findByTestId('client-lookup-status');
    await user.click(screen.getByTestId('client-office-activity'));
    await user.type(screen.getByTestId('client-representative-role'), 'Director general');
    await user.type(screen.getByTestId('client-representative'), 'Maria Ionescu');
    expect((screen.getByTestId('client-representative-role') as HTMLInputElement).value).toBe(
      'Director general'
    );
    await user.click(screen.getByTestId('client-submit-another'));
    expect(await screen.findByText('OMV PETROM SA a fost adăugat.')).toBeTruthy();
    expect(runtime.router.state.location.pathname).toBe('/clienti/nou');
    expect(JSON.parse(String(requestsTo('/clients', 'POST')[0]![1]?.body))).toMatchObject({
      legalRepresentativeName: 'Maria Ionescu',
      legalRepresentativeRole: 'Director general',
      registeredOfficeHasActivity: true,
    });
    expect((screen.getByTestId('client-cui') as HTMLInputElement).value).toBe('');
    expect((screen.getByTestId('client-legal-name') as HTMLInputElement).value).toBe('');
    expect((screen.getByTestId('client-representative-role') as HTMLInputElement).value).toBe('');
    expect(screen.getByTestId('client-office-activity').getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByTestId('client-lookup-status')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('client-cui')));

    await user.type(screen.getByTestId('client-cui'), '1');
    expect(screen.getByTestId('client-cui').getAttribute('aria-invalid')).toBe('false');
    expect(screen.queryByTestId('cui-error')).toBeNull();
  });

  it('returns to the filtered clients list when pressing Back after saving a new client', async () => {
    mockApi({ list: () => Response.json(page([listed()])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti?q=omv');
    const user = userEvent.setup();
    await screen.findByTestId('clients-row');
    await user.click(screen.getByTestId('clients-add'));
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.type(screen.getByTestId('client-legal-name'), 'OMV PETROM SA');
    await user.click(screen.getByTestId('client-submit'));
    await screen.findByTestId('client-page');
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${sampleClient.id}`);

    await user.click(screen.getByTestId('page-back'));
    await screen.findByTestId('clients-page');
    expect(runtime.router.state.location.pathname).toBe('/clienti');
    expect(runtime.router.state.location.search).toEqual({ q: 'omv' });
  });

  it('warns when ANAF reports an inactive company, with a link to why it matters', async () => {
    mockApi({ lookup: () => Response.json({ company: { ...sampleCompany, inactive: true } }) });
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.click(screen.getByTestId('client-lookup'));
    const status = await screen.findByTestId('client-lookup-status');
    expect(status.textContent).toContain('compania figurează ca inactivă');
    expect(status.querySelector('[data-help-topic]')?.getAttribute('data-help-topic')).toBe(
      'clienti.firma-inactiva'
    );
  });

  it('keeps manual entry when ANAF has no record', async () => {
    mockApi({
      lookup: () => Response.json({ error: 'not_found', message: 'none' }, { status: 404 }),
    });
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.click(screen.getByTestId('client-lookup'));
    const status = await screen.findByTestId('client-lookup-status');
    expect(status.getAttribute('role')).toBe('alert');
    expect(status.textContent).toContain('Nu am găsit');
    await user.type(screen.getByTestId('client-legal-name'), 'Firma Mea SRL');
    await user.click(screen.getByTestId('client-county'));
    await user.type(screen.getByTestId('client-county-search'), 'clu');
    await user.click(
      await within(await screen.findByRole('listbox')).findByRole('option', { name: /Cluj/ })
    );
    expect(screen.getByTestId('client-county').textContent).toContain('Cluj');
    await user.click(screen.getByTestId('client-vat-payer'));
    await user.click(screen.getByTestId('client-caen'));
    // Pasted, not typed: each keystroke filters and renders the 600 classes again.
    await user.click(screen.getByTestId('client-caen-search'));
    await user.paste('soft-ului la comanda');
    const listbox = await screen.findByRole('listbox');
    await user.click(await within(listbox).findByRole('option', { name: /6210/ }));
    expect(screen.getByTestId('client-caen').textContent).toContain('6210');
    expect(screen.getByTestId('client-caen').textContent).toContain('soft-ului la comandă');
    await user.click(screen.getByTestId('client-submit'));
    await screen.findByTestId('client-page');
    expect(JSON.parse(String(requestsTo('/clients', 'POST')[0]![1]?.body))).toMatchObject({
      legalName: 'Firma Mea SRL',
      cui: '1590082',
      vatPayer: true,
      countyCode: 'CJ',
      caenCode: '6210',
    });
    expect(JSON.parse(String(requestsTo('/clients', 'POST')[0]![1]?.body))).not.toHaveProperty(
      'declaredEmployeeCount'
    );
  });

  it('finds CAEN classes by code prefix and accepts an unclassified four-digit code', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.click(screen.getByTestId('client-caen'));
    await user.type(screen.getByTestId('client-caen-search'), '62');
    const listbox = await screen.findByRole('listbox');
    const options = await within(listbox).findAllByRole('option');
    expect(options[0]?.textContent).toContain('6210');
    expect(options.every((option) => /^62/.test(option.textContent ?? ''))).toBe(true);
    await user.clear(screen.getByTestId('client-caen-search'));
    await user.type(screen.getByTestId('client-caen-search'), '9999');
    await user.click(await within(listbox).findByRole('option', { name: /Folosește/ }));
    expect(screen.getByTestId('client-caen').textContent).toContain('9999');
    expect(screen.getByTestId('client-caen').textContent).toContain('nu apare');
    await user.click(screen.getByTestId('client-caen'));
    // By test id: with the whole list open, a role query names each of the 600 options.
    await user.click(await screen.findByTestId('client-caen-clear'));
    expect(screen.getByTestId('client-caen').textContent).toContain('Caută după cod');
  });

  it('reports an ANAF outage without blocking the form', async () => {
    mockApi({ lookup: () => new Response('Service Unavailable', { status: 503 }) });
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.click(screen.getByTestId('client-lookup'));
    expect((await screen.findByTestId('client-lookup-status')).textContent).toContain(
      'nu este disponibil'
    );
    expect((screen.getByTestId('client-submit') as HTMLButtonElement).disabled).toBe(false);
  });

  it('maps a duplicate CUI to the field', async () => {
    mockApi({
      create: () => Response.json({ error: 'conflict', message: 'duplicate' }, { status: 409 }),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.type(screen.getByTestId('client-legal-name'), 'Firma Mea SRL');
    await user.click(screen.getByTestId('client-submit'));
    expect((await screen.findByTestId('cui-error')).textContent).toContain('Există deja');
    expect(runtime.router.state.location.pathname).toBe('/clienti/nou');
    const cui = screen.getByTestId('client-cui');
    await waitFor(() => expect(document.activeElement).toBe(cui));
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(cui);
  });

  it('maps server validation issues to fields and other failures to the form', async () => {
    let attempts = 0;
    mockApi({
      create: () => {
        attempts += 1;
        return attempts === 1
          ? Response.json(
              {
                error: 'validation_error',
                message: 'invalid',
                issues: [{ path: 'caenCode', message: 'CAEN code must have four digits.' }],
              },
              { status: 400 }
            )
          : Response.json({ error: 'internal_error', message: 'boom' }, { status: 500 });
      },
    });
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.type(screen.getByTestId('client-legal-name'), 'Firma Mea SRL');
    await user.click(screen.getByTestId('client-submit'));
    expect((await screen.findByTestId('caenCode-error')).textContent).toBe(
      'Valoarea nu a fost acceptată. Verifică acest câmp.'
    );
    await user.click(screen.getByTestId('client-submit'));
    await waitFor(() => expect(screen.getByTestId('client-form-error')).toBeTruthy());
    expect(screen.getByTestId('client-form-error').textContent).toContain('Nu am putut salva');
  });
});

describe('client editing', () => {
  it('opens the details from the list menu, where each card edits its own data', async () => {
    mockApi({ list: () => Response.json(page([sampleClient])) });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('clients-row-menu'));
    await user.click(await screen.findByTestId('clients-edit'));
    await screen.findByTestId('client-details-page');
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${sampleClient.id}/detalii`);
    expect(screen.getByTestId('company-edit')).toBeTruthy();
  });
});

describe('client details', () => {
  const clientPath = `/clients/${sampleClient.id}`;
  const detailsPath = `/clienti/${sampleClient.id}/detalii`;
  const withContact = {
    ...sampleClient,
    contactName: 'Andrei Pop',
    contactEmail: 'andrei@petrom.example',
    contactPhone: '0722 000 111',
  };
  const registration = {
    legalName: 'OMV PETROM SA',
    cui: '1590082',
    vatPayer: true,
    caenCode: '0610',
    tradeRegisterNumber: 'J1997008302407',
    countyCode: 'B',
    locality: 'Sector 1 Mun. București',
    addressLine: 'Str. Coralilor, nr. 22',
  };

  it('shows the company, its people and its workplaces on a page of their own', async () => {
    mockApi({ me: meAs('owner') });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const page = await screen.findByTestId('client-details-page');
    await waitFor(() =>
      expect(document.title).toBe('Firmă și puncte de lucru — OMV PETROM SA — SSM Ușor')
    );
    await screen.findByTestId('owner-notes-card');
    const steps = screen.getByTestId('client-section-steps');
    expect(within(steps).queryByTestId('client-section-previous')).toBeNull();
    expect(within(steps).getByTestId('client-section-next').textContent).toBe(
      'Mijloace de apărare'
    );
    const cards = Array.from(page.querySelectorAll(':scope > [data-testid]')).map((card) =>
      card.getAttribute('data-testid')
    );
    expect(cards).toEqual(['company-people-panel', 'owner-notes-card']);
    expect(page.querySelector('#puncte-de-lucru [data-testid="workplaces-card"]')).toBeTruthy();
    const header = screen.getByTestId('client-page').querySelector('header')!;
    expect(header.textContent).toContain('OMV PETROM SA');
    expect(header.textContent).not.toContain('CAEN');
    expect(header.textContent).not.toContain('Sediu');
    expect(within(header).queryByText('Modifică')).toBeNull();
    const panel = screen.getByTestId('company-people-panel');
    expect(within(panel).getByRole('heading', { level: 2 }).textContent).toBe(
      'Date firmă și persoane'
    );
    expect(within(panel).getByTestId('company-edit').textContent).toBe('Modifică datele firmei');
    expect(
      within(panel)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual([
      'Nr. Reg. Com.',
      'Cod CAEN',
      'Sediul social',
      'Plătitor de TVA',
      'Client din',
      'Reprezentant legal',
      'Persoană de contact',
    ]);
    expect(within(panel).getByTestId('company-trade-register').textContent).toBe('J1997008302407');
    expect(within(panel).getByTestId('company-caen').textContent).toBe(
      '0610Extracția petrolului brut'
    );
    expect(within(panel).getByTestId('company-address').textContent).toBe(
      'Str. Coralilor, nr. 22, Sector 1 Mun. București, București'
    );
    expect(within(panel).getByTestId('company-vat-payer').textContent).toBe('Da');
    expect(within(panel).getByTestId('company-client-since').textContent).toBe('17.09.2026');
    expect(panel.textContent).not.toContain('jud.');
    expect(panel.textContent).not.toContain('OMV PETROM SA');
    expect(panel.textContent).not.toContain('1590082');
  });

  it('dates a promoted client from its promotion, says when it pays no VAT and names the county of its office', async () => {
    mockApi({
      get: () =>
        Response.json({
          client: {
            ...sampleClient,
            vatPayer: false,
            promotedAt: '2026-10-02T09:00:00+00:00',
            countyCode: 'CJ',
            locality: 'Florești',
          },
        }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    expect((await screen.findByTestId('company-client-since')).textContent).toBe('02.10.2026');
    expect(screen.getByTestId('company-vat-payer').textContent).toBe('Nu');
    expect(screen.getByTestId('company-address').textContent).toBe(
      'Str. Coralilor, nr. 22, Florești, jud. Cluj'
    );
  });

  it('opens the company data at the address a missing-data row asks for', async () => {
    mockApi({ get: () => Response.json({ client: { ...sampleClient, addressLine: null } }) });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `${detailsPath}?focus=company-address`
    );
    expect(await screen.findByTestId('company-form')).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.id).toBe('addressLine'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    expect(screen.getByTestId('legal-representative-row')).toBeTruthy();
  });

  it('corrects the registration data in place, leaving the contact alone', async () => {
    let saved = withContact;
    mockApi({
      get: () => Response.json({ client: saved }),
      update: () => {
        saved = { ...saved, legalName: 'Petrom Nou SA' };
        return Response.json({ client: saved });
      },
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('company-edit'));
    const name = screen.getByTestId<HTMLInputElement>('client-legal-name');
    expect(name.value).toBe('OMV PETROM SA');
    expect(screen.getByTestId('client-vat-payer').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByTestId('client-contact-name')).toBeNull();
    await user.clear(name);
    await user.type(name, 'Petrom Nou SA');
    await user.click(screen.getByTestId('company-save'));

    expect(await screen.findByText('Datele firmei au fost salvate.')).toBeTruthy();
    expect(JSON.parse(String(requestsTo(clientPath, 'PUT')[0]![1]?.body))).toEqual({
      ...registration,
      legalName: 'Petrom Nou SA',
    });
    await waitFor(() => expect(screen.queryByTestId('company-form')).toBeNull());
    expect(screen.getByTestId('company-trade-register').textContent).toBe('J1997008302407');
    await waitFor(() =>
      expect(screen.getByTestId('client-fact').textContent).toBe('Petrom Nou SA')
    );
  });

  it('puts a taken CUI on its field and an archived client above the buttons', async () => {
    let message = 'A client with this CUI already exists in your organization.';
    let reason = 'cui_taken';
    mockApi({
      update: () => Response.json({ error: 'conflict', message, reason }, { status: 409 }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('company-edit'));
    await user.type(screen.getByTestId('client-locality'), ' Nord');
    await user.click(screen.getByTestId('company-save'));
    expect((await screen.findByTestId('cui-error')).textContent).toContain('Există deja');
    message = 'An archived client is not edited.';
    reason = 'client_archived';
    await user.click(screen.getByTestId('company-save'));
    expect((await screen.findByTestId('company-error')).textContent).toContain('arhivat');
  });

  it('fills the card from ANAF', async () => {
    mockApi({
      lookup: () => Response.json({ company: { ...sampleCompany, locality: 'Ploiești' } }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('company-edit'));
    await user.click(screen.getByTestId('client-lookup'));
    expect((await screen.findByTestId('client-lookup-status')).textContent).toContain(
      'Date preluate de la ANAF'
    );
    expect(screen.getByTestId<HTMLInputElement>('client-locality').value).toBe('Ploiești');
    expect(screen.getByTestId<HTMLButtonElement>('company-save').disabled).toBe(false);
  });

  it('gives up an edit without saving and returns to the edit button', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('company-edit'));
    await user.type(screen.getByTestId('client-legal-name'), ' X');
    await user.click(screen.getByTestId('company-cancel'));
    expect(screen.queryByTestId('company-form')).toBeNull();
    expect(screen.getByTestId('company-trade-register').textContent).toBe('J1997008302407');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('company-edit')));
    expect(requestsTo(clientPath, 'PUT')).toHaveLength(0);
  });

  it('adds a contact in place, sending the registration data as it is', async () => {
    let saved = sampleClient;
    mockApi({
      get: () => Response.json({ client: saved }),
      update: (init) => {
        saved = { ...saved, ...JSON.parse(String(init?.body)) };
        return Response.json({ client: saved });
      },
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    expect(await screen.findByTestId('contact-empty')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Adaugă persoana de contact' })).toBe(
      screen.getByTestId('contact-edit')
    );
    await user.click(screen.getByTestId('contact-edit'));
    await user.type(screen.getByTestId('client-contact-name'), 'Andrei Pop');
    await user.type(screen.getByTestId('client-contact-email'), 'andrei@');
    await user.click(screen.getByTestId('contact-save'));
    expect((await screen.findByTestId('contactEmail-error')).textContent).toContain('validă');
    expect(requestsTo(clientPath, 'PUT')).toHaveLength(0);

    await user.type(screen.getByTestId('client-contact-email'), 'petrom.example');
    await user.click(screen.getByTestId('contact-save'));
    expect(await screen.findByText('Persoana de contact a fost salvată.')).toBeTruthy();
    expect(JSON.parse(String(requestsTo(clientPath, 'PUT')[0]![1]?.body))).toEqual({
      ...registration,
      contactName: 'Andrei Pop',
      contactEmail: 'andrei@petrom.example',
      contactPhone: null,
    });
    expect((await screen.findByTestId('contact-name')).textContent).toBe('Andrei Pop');
    expect(screen.getByTestId('contact-email').getAttribute('href')).toBe(
      'mailto:andrei@petrom.example'
    );
    expect(screen.queryByTestId('contact-phone')).toBeNull();
    expect(screen.getByRole('button', { name: 'Modifică persoana de contact' })).toBe(
      screen.getByTestId('contact-edit')
    );
  });

  it('shows the legal representative and corrects it in place', async () => {
    mockApi({
      details: () =>
        Response.json({
          documentDetails: {
            ...emptyDetails,
            legalRepresentativeName: 'Maria Popescu',
            legalRepresentativeRole: 'Administrator',
          },
        }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    expect((await screen.findByTestId('legal-representative-name')).textContent).toBe(
      'Maria Popescu'
    );
    await user.click(screen.getByTestId('legal-representative-edit'));
    const role = screen.getByTestId<HTMLInputElement>('details-representative-role');
    expect(screen.getByTestId<HTMLButtonElement>('legal-representative-save').disabled).toBe(true);
    await user.clear(role);
    await user.type(role, 'Director general');
    await user.click(screen.getByTestId('legal-representative-save'));
    expect(await screen.findByText('Reprezentantul legal a fost salvat.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo(`${clientPath}/document-details`, 'PATCH')[0]![1]?.body))
    ).toEqual({
      legalRepresentativeName: 'Maria Popescu',
      legalRepresentativeRole: 'Director general',
      legalRepresentativeEmployeeId: null,
    });
    await waitFor(() => expect(screen.queryByTestId('legal-representative-form')).toBeNull());
  });

  const owner = {
    id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f',
    clientId: sampleClient.id,
    lastName: 'Popescu',
    firstName: 'Maria',
    employeeNumber: null,
    email: null,
    phone: null,
    jobTitle: 'Tâmplar',
    hiredAt: '2020-03-01',
    status: 'active',
    terminatedAt: null,
    createdAt: '2026-09-17T10:00:00+00:00',
    updatedAt: '2026-09-17T10:00:00+00:00',
  };
  const namesake = { ...owner, id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', jobTitle: 'Vânzător' };
  const representative = {
    ...emptyDetails,
    legalRepresentativeName: 'Maria Popescu',
    legalRepresentativeRole: 'Administrator',
  };

  it('links the representative to the one employee of the same name when the box is ticked', async () => {
    let saved: Record<string, unknown> = representative;
    mockApi({
      details: () => Response.json({ documentDetails: saved }),
      saveDetails: (init) => {
        saved = {
          ...representative,
          ...(JSON.parse(String(init?.body)) as Record<string, unknown>),
          legalRepresentativeEmployee: owner,
        };
        return Response.json({ documentDetails: saved });
      },
      employees: () => Response.json(page([owner, { ...namesake, firstName: 'Ana' }])),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('legal-representative-edit'));
    expect(screen.queryByTestId('details-representative-employee')).toBeNull();
    await user.click(screen.getByTestId('details-representative-is-employee'));
    await waitFor(() =>
      expect(screen.getByTestId('details-representative-employee').textContent).toContain(
        'Popescu Maria'
      )
    );
    await user.click(screen.getByTestId('legal-representative-save'));
    expect(await screen.findByText('Reprezentantul legal a fost salvat.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo(`${clientPath}/document-details`, 'PATCH')[0]![1]?.body))
    ).toMatchObject({
      legalRepresentativeName: 'Maria Popescu',
      legalRepresentativeEmployeeId: owner.id,
    });
    const employee = await screen.findByTestId('legal-representative-employee');
    expect(employee.textContent).toBe('Popescu Maria');
    expect(employee.getAttribute('href')).toBe(`/clienti/${sampleClient.id}/angajati/${owner.id}`);
    expect(screen.getByTestId('legal-representative-row').textContent).toContain(
      'Administrator · și lucrător al firmei: Popescu Maria'
    );
  });

  it('suggests nobody between two namesakes, and asks for a choice before saving', async () => {
    mockApi({
      details: () => Response.json({ documentDetails: representative }),
      employees: () => Response.json(page([owner, namesake])),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('legal-representative-edit'));
    await user.click(screen.getByTestId('details-representative-is-employee'));
    const picker = await screen.findByTestId('details-representative-employee');
    await waitFor(() => expect(picker.hasAttribute('disabled')).toBe(false));
    expect(picker.textContent).toContain('Alege un lucrător');
    await user.click(screen.getByTestId('legal-representative-save'));
    expect((await screen.findByTestId('details-representative-employee-error')).textContent).toBe(
      'Alege lucrătorul din listă sau debifează căsuța.'
    );
    expect(requestsTo(`${clientPath}/document-details`, 'PATCH')).toHaveLength(0);
  });

  it('clears the link when the box is unticked', async () => {
    mockApi({
      details: () =>
        Response.json({
          documentDetails: {
            ...representative,
            legalRepresentativeEmployeeId: owner.id,
            legalRepresentativeEmployee: owner,
          },
        }),
      employees: () => Response.json(page([owner])),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    expect((await screen.findByTestId('legal-representative-employee')).textContent).toBe(
      'Popescu Maria'
    );
    await user.click(screen.getByTestId('legal-representative-edit'));
    expect(
      screen.getByTestId('details-representative-is-employee').getAttribute('data-state')
    ).toBe('checked');
    await user.click(screen.getByTestId('details-representative-is-employee'));
    expect(screen.queryByTestId('details-representative-employee')).toBeNull();
    await user.click(screen.getByTestId('legal-representative-save'));
    expect(await screen.findByText('Reprezentantul legal a fost salvat.')).toBeTruthy();
    expect(
      JSON.parse(String(requestsTo(`${clientPath}/document-details`, 'PATCH')[0]![1]?.body))
    ).toMatchObject({ legalRepresentativeEmployeeId: null });
  });

  it('keeps an archived client read-only on every card', async () => {
    mockApi({ me: meAs('owner'), get: () => Response.json({ client: archivedClient }) });
    mountApp(authFixture(makeSession()).client, detailsPath);
    expect(await screen.findByTestId('client-archived-banner')).toBeTruthy();
    expect((await screen.findByTestId('owner-notes-empty')).textContent).toBe('Nicio notiță.');
    expect(await screen.findByTestId('legal-representative-empty')).toBeTruthy();
    expect(await screen.findByTestId('workplaces-empty')).toBeTruthy();
    for (const testId of [
      'company-edit',
      'legal-representative-edit',
      'workplace-add',
      'contact-edit',
      'owner-notes-edit',
    ]) {
      expect(screen.queryByTestId(testId)).toBeNull();
    }
    expect(
      within(screen.getByTestId('client-details-page')).queryAllByRole('button', {
        name: /^(Modifică|Adaugă)/,
      })
    ).toHaveLength(0);
  });

  it('writes an address from the parts it has', async () => {
    mockApi({
      get: () =>
        Response.json({
          client: { ...sampleClient, countyCode: 'CJ', locality: null, addressLine: null },
        }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    expect((await screen.findByTestId('company-address')).textContent).toBe('jud. Cluj');
  });

  it('shows a dash for an office without an address', async () => {
    mockApi({
      get: () =>
        Response.json({
          client: { ...sampleClient, countyCode: null, locality: null, addressLine: null },
        }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    await screen.findByTestId('company-trade-register');
    expect(screen.queryByTestId('company-address')).toBeNull();
    const office = screen.getByText('Sediul social').closest('div')!;
    expect(office.textContent).toBe('Sediul social—');
  });

  it('names each button by what it changes', async () => {
    mockApi({
      me: meAs('owner'),
      details: () => Response.json({ documentDetails: representative }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    await screen.findByTestId('legal-representative-name');
    await screen.findByTestId('owner-notes-empty');
    const names = within(screen.getByTestId('client-details-page'))
      .getAllByRole('button', { name: /^(Modifică|Adaugă)/ })
      .map((button) => button.getAttribute('data-testid'));
    expect(names).toEqual([
      'company-edit',
      'legal-representative-edit',
      'contact-edit',
      'workplace-add',
      'owner-notes-edit',
    ]);
    for (const name of [
      'Modifică datele firmei',
      'Modifică reprezentantul legal',
      'Adaugă persoana de contact',
      'Adaugă un punct de lucru',
      'Adaugă o notiță',
    ]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });

  it('keeps each form open while another one opens and closes', async () => {
    mockApi({ details: () => Response.json({ documentDetails: representative }) });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('legal-representative-edit'));
    await user.click(screen.getByTestId('company-edit'));
    expect(screen.getByTestId('company-form')).toBeTruthy();
    expect(screen.getByTestId('legal-representative-form')).toBeTruthy();
    await user.click(screen.getByTestId('company-cancel'));
    expect(screen.queryByTestId('company-form')).toBeNull();
    expect(screen.getByTestId('legal-representative-form')).toBeTruthy();
    await user.click(screen.getByTestId('company-edit'));
    await user.click(screen.getByTestId('legal-representative-cancel'));
    expect(screen.queryByTestId('legal-representative-form')).toBeNull();
    expect(screen.getByTestId('company-form')).toBeTruthy();
  });

  it.each([
    ['legal-representative-edit', 'legal-representative-cancel'],
    ['contact-edit', 'contact-cancel'],
  ])('puts the focus back on %s when its form closes', async (button, cancel) => {
    mockApi({ details: () => Response.json({ documentDetails: representative }) });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await screen.findByTestId('legal-representative-name');
    await user.click(screen.getByTestId(button));
    await user.click(screen.getByTestId(cancel));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId(button)));
  });

  it.each([
    ['legal-representative-name', 'details-representative-name'],
    ['legal-representative-role', 'details-representative-role'],
    ['company-trade-register', 'tradeRegisterNumber'],
    ['company-caen', 'caenCode'],
  ])('opens ?focus=%s at its field', async (focus, field) => {
    mockApi({ details: () => Response.json({ documentDetails: representative }) });
    const runtime = mountApp(authFixture(makeSession()).client, `${detailsPath}?focus=${focus}`);
    await waitFor(() => expect(document.activeElement?.id).toBe(field));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('keeps the notes away from a specialist', async () => {
    mockApi({ me: meAs('specialist') });
    mountApp(authFixture(makeSession()).client, detailsPath);
    await screen.findByTestId('contact-row');
    await waitFor(() => expect(requestsTo('/me').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('owner-notes-card')).toBeNull();
    expect(requestsTo(`${clientPath}/owner-notes`)).toHaveLength(0);
  });
});

describe('client notes', () => {
  const notesPath = `/clients/${sampleClient.id}/owner-notes`;
  const detailsPath = `/clienti/${sampleClient.id}/detalii`;

  it('reads as text, and opens for editing only when asked', async () => {
    mockApi({
      me: meAs('owner'),
      notes: () =>
        Response.json({
          notes: { body: 'Sunat pe 12.09.\nVrea ofertă.', updatedAt: '2026-09-12T10:00:00+00:00' },
        }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    const text = await screen.findByTestId('owner-notes-text');
    expect(text.textContent).toBe('Sunat pe 12.09.\nVrea ofertă.');
    expect(screen.queryByTestId('owner-notes-body')).toBeNull();
    expect(screen.getByRole('button', { name: 'Modifică notițele' })).toBe(
      screen.getByTestId('owner-notes-edit')
    );

    await user.click(screen.getByTestId('owner-notes-edit'));
    const body = screen.getByTestId<HTMLTextAreaElement>('owner-notes-body');
    expect(body.value).toBe('Sunat pe 12.09.\nVrea ofertă.');
    expect(document.activeElement).toBe(body);
    expect(screen.getByTestId<HTMLButtonElement>('owner-notes-save').disabled).toBe(true);
    await user.type(body, ' Revin luni.');
    await user.click(screen.getByTestId('owner-notes-cancel'));
    expect(screen.getByTestId('owner-notes-text').textContent).toBe(
      'Sunat pe 12.09.\nVrea ofertă.'
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('owner-notes-edit'))
    );
    expect(requestsTo(notesPath, 'PUT')).toHaveLength(0);
  });

  it('adds the first note and saves it with the button', async () => {
    mockApi({ me: meAs('owner') });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    expect((await screen.findByTestId('owner-notes-empty')).textContent).toBe('Nicio notiță încă.');
    expect(screen.getByRole('button', { name: 'Adaugă o notiță' })).toBe(
      screen.getByTestId('owner-notes-edit')
    );
    await user.click(screen.getByTestId('owner-notes-edit'));
    await user.type(screen.getByTestId('owner-notes-body'), 'Vrea ofertă.');
    await user.click(screen.getByTestId('owner-notes-save'));
    expect(await screen.findByText('Notițele au fost salvate.')).toBeTruthy();
    expect(JSON.parse(String(requestsTo(notesPath, 'PUT')[0]![1]?.body))).toEqual({
      body: 'Vrea ofertă.',
    });
    expect((await screen.findByTestId('owner-notes-text')).textContent).toBe('Vrea ofertă.');
    expect(screen.queryByTestId('owner-notes-form')).toBeNull();
  });

  it('keeps the note open with what was typed when a reload of the notes fails', async () => {
    let reads = 0;
    mockApi({
      me: meAs('owner'),
      notes: () => {
        reads += 1;
        return reads === 1
          ? Response.json({ notes: { body: 'Vrea ofertă.', updatedAt: null } })
          : Response.json({ error: 'not_found', message: 'gone' }, { status: 404 });
      },
    });
    const runtime = mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('owner-notes-edit'));
    await user.type(screen.getByTestId('owner-notes-body'), ' Revin luni.');
    await act(() => runtime.queryClient.refetchQueries({ type: 'active' }));
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    expect(screen.getByTestId<HTMLTextAreaElement>('owner-notes-body').value).toBe(
      'Vrea ofertă. Revin luni.'
    );
  });

  it('keeps the note open with what was typed when saving fails', async () => {
    mockApi({
      me: meAs('owner'),
      saveNotes: () => Response.json({ error: 'internal_error', message: 'boom' }, { status: 500 }),
    });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('owner-notes-edit'));
    await user.type(screen.getByTestId('owner-notes-body'), 'Vrea ofertă.');
    await user.click(screen.getByTestId('owner-notes-save'));
    expect(await screen.findByTestId('owner-notes-error')).toBeTruthy();
    expect(screen.getByTestId<HTMLTextAreaElement>('owner-notes-body').value).toBe('Vrea ofertă.');
  });

  it.each([
    [
      'an expired session',
      () => Response.json({ error: 'unauthorized', message: 'Expired' }, { status: 401 }),
      sessionExpiredMessage,
    ],
    [
      'a read-only account',
      () =>
        Response.json(
          { error: 'forbidden', message: 'Read-only', reason: readOnlyReason },
          { status: 403 }
        ),
      readOnlyMessage,
    ],
  ])('tells %s why the note was not saved', async (_, saveNotes, message) => {
    mockApi({ me: meAs('owner'), saveNotes });
    mountApp(authFixture(makeSession()).client, detailsPath);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('owner-notes-edit'));
    await user.type(screen.getByTestId('owner-notes-body'), 'Vrea ofertă.');
    await user.click(screen.getByTestId('owner-notes-save'));
    expect((await screen.findByTestId('owner-notes-error')).textContent).toBe(message);
  });
});

describe('client archiving', () => {
  const clientPath = `/clients/${sampleClient.id}`;

  it('lets an owner archive from the list, after counting the drafts of both sets', async () => {
    let archived = false;
    mockApi({
      me: meAs('owner'),
      list: () => Response.json(page(archived ? [] : [sampleClient])),
      archive: () => {
        archived = true;
        return Response.json({ client: archivedClient });
      },
    });
    mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('clients-row-menu'));
    await user.click(await screen.findByTestId('clients-archive'));
    const dialog = await screen.findByTestId('client-archive-dialog');
    expect(dialog.textContent).toContain('OMV PETROM SA');
    expect((await screen.findByTestId('client-archive-drafts')).textContent).toContain(
      '3 documente sunt încă ciorne'
    );
    await user.click(screen.getByTestId('client-archive-confirm'));
    expect(await screen.findByText('OMV PETROM SA a fost arhivat.')).toBeTruthy();
    await screen.findByTestId('clients-empty');
    expect(requestsTo(`${clientPath}/archive`, 'POST')).toHaveLength(1);
  });

  it('keeps archiving away from a specialist', async () => {
    mockApi({ me: meAs('specialist'), list: () => Response.json(page([sampleClient])) });
    mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('clients-row-menu'));
    await screen.findByTestId('clients-edit');
    expect(screen.queryByTestId('clients-archive')).toBeNull();
  });

  it('lists the archived clients apart, where an owner reactivates one', async () => {
    mockApi({
      me: meAs('owner'),
      list: (_init, url) =>
        Response.json(page(url.searchParams.get('status') === 'archived' ? [archivedClient] : [])),
    });
    const runtime = mountApp(authFixture(makeSession()).client, '/clienti');
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('clients-filter-archived'));
    await user.click(await screen.findByTestId('clients-row-menu'));
    expect(runtime.router.state.location.search).toEqual({ status: 'archived' });
    expect(screen.queryByTestId('clients-edit')).toBeNull();
    await user.click(await screen.findByTestId('clients-restore'));
    await user.click(await screen.findByTestId('client-archive-confirm'));
    expect(await screen.findByText('OMV PETROM SA a fost reactivat.')).toBeTruthy();
    expect(requestsTo(`${clientPath}/restore`, 'POST')).toHaveLength(1);
  });

  it('shows an archived client read-only, with the way back for an owner', async () => {
    let client: typeof sampleClient | typeof archivedClient = archivedClient;
    mockApi({
      me: meAs('owner'),
      get: () => Response.json({ client }),
      restore: () => {
        client = sampleClient;
        return Response.json({ client });
      },
    });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${sampleClient.id}/angajati`
    );
    const user = userEvent.setup();
    const sectionBanner = await screen.findByTestId('client-archived-banner');
    expect(sectionBanner.textContent).toContain('Client arhivat');
    expect(screen.queryByTestId('employees-start-ways')).toBeNull();
    expect(screen.queryByTestId('client-restore')).toBeNull();
    await act(() => runtime.router.navigate({ to: `/clienti/${sampleClient.id}` }));
    const banner = await screen.findByTestId('client-archived-banner');
    expect(banner.textContent).toContain('Client arhivat');
    expect(screen.queryByTestId('client-archive')).toBeNull();
    expect(screen.queryByTestId('client-todo')).toBeNull();
    await user.click(await screen.findByTestId('client-restore'));
    await user.click(await screen.findByTestId('client-archive-confirm'));
    await screen.findByTestId('client-archive');
    expect(screen.queryByTestId('client-archived-banner')).toBeNull();
    expect(await screen.findByTestId('client-todo')).toBeTruthy();
  });

  it('tells a specialist who can reactivate it', async () => {
    mockApi({ me: meAs('specialist'), get: () => Response.json({ client: archivedClient }) });
    mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}`);
    const banner = await screen.findByTestId('client-archived-banner');
    expect(banner.textContent).toContain('Un admin al organizației îl poate reactiva.');
    expect(screen.queryByTestId('client-restore')).toBeNull();
  });

  describe('deleting it outright', () => {
    const archivedResponse = (canDelete: boolean) => () =>
      Response.json({ client: archivedClient, canDelete });

    it('is offered only where the API says the caller may', async () => {
      mockApi({ me: meAs('owner'), get: archivedResponse(false) });
      mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}`);
      await screen.findByTestId('client-restore');
      expect(screen.queryByTestId('client-delete')).toBeNull();
    });

    it('asks for the name before it deletes, then returns to the archived clients', async () => {
      mockApi({
        me: meAs('specialist'),
        get: archivedResponse(true),
        list: () => Response.json(page([])),
      });
      const runtime = mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}`);
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('client-delete'));
      const dialog = await screen.findByTestId('client-delete-dialog');
      expect(dialog.textContent).toContain('lucrătorii');
      expect(dialog.textContent).toContain('documentele');
      expect(dialog.textContent).toContain('fișierele');
      const confirm = within(dialog).getByTestId<HTMLButtonElement>('client-delete-confirm');
      expect(confirm.textContent).toBe('Șterge definitiv');
      await user.type(within(dialog).getByTestId('client-delete-name'), 'OMV PETROM');
      expect(confirm.disabled).toBe(true);
      await user.type(within(dialog).getByTestId('client-delete-name'), ' SA');
      expect(confirm.disabled).toBe(false);
      await user.click(confirm);
      expect(await screen.findByText('OMV PETROM SA a fost șters definitiv.')).toBeTruthy();
      await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/clienti'));
      expect(runtime.router.state.location.search).toEqual({ status: 'archived' });
      expect(requestsTo(clientPath, 'DELETE')).toHaveLength(1);
    });

    it('is offered in the archived list only on the rows the API says the caller may delete', async () => {
      mockApi({
        me: meAs('owner'),
        list: () => Response.json(page([listed(archivedClient, { canDelete: false })])),
      });
      mountApp(authFixture(makeSession()).client, '/clienti?status=archived');
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('clients-row-menu'));
      await screen.findByTestId('clients-restore');
      expect(screen.queryByTestId('clients-delete')).toBeNull();
    });

    it('deletes from the archived list and refreshes it there', async () => {
      let deleted = false;
      mockApi({
        me: meAs('specialist'),
        list: () =>
          Response.json(page(deleted ? [] : [listed(archivedClient, { canDelete: true })])),
        delete: () => {
          deleted = true;
          return new Response(null, { status: 204 });
        },
      });
      const runtime = mountApp(authFixture(makeSession()).client, '/clienti?status=archived');
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('clients-row-menu'));
      expect(screen.queryByTestId('clients-restore')).toBeNull();
      await user.click(await screen.findByTestId('clients-delete'));
      const dialog = await screen.findByTestId('client-delete-dialog');
      await user.type(within(dialog).getByTestId('client-delete-name'), 'OMV PETROM SA');
      await user.click(within(dialog).getByTestId('client-delete-confirm'));
      expect(await screen.findByText('OMV PETROM SA a fost șters definitiv.')).toBeTruthy();
      await screen.findByTestId('clients-empty');
      expect(requestsTo(clientPath, 'DELETE')).toHaveLength(1);
      expect(runtime.router.state.location.pathname).toBe('/clienti');
      expect(runtime.router.state.location.search).toEqual({ status: 'archived' });
    });

    it('keeps the dialog open with the reason when the API refuses', async () => {
      let refuse: (response: Response) => void = () => undefined;
      mockApi({
        me: meAs('owner'),
        get: archivedResponse(true),
        delete: () =>
          new Promise<Response>((resolve) => {
            refuse = resolve;
          }),
      });
      mountApp(authFixture(makeSession()).client, `/clienti/${sampleClient.id}`);
      const user = userEvent.setup();
      await user.click(await screen.findByTestId('client-delete'));
      await user.type(await screen.findByTestId('client-delete-name'), 'OMV PETROM SA');
      await user.click(screen.getByTestId('client-delete-confirm'));
      await waitFor(() => expect(requestsTo(clientPath, 'DELETE')).toHaveLength(1));
      await user.keyboard('{Escape}');
      expect(screen.getByTestId('client-delete-dialog')).toBeTruthy();
      refuse(Response.json({ error: 'forbidden', message: 'Only an admin' }, { status: 403 }));
      expect((await screen.findByTestId('client-delete-error')).textContent).toContain(
        'administrator al platformei'
      );
      expect(screen.getByTestId('client-delete-dialog')).toBeTruthy();
    });
  });

  it.each([
    ['cui_taken_by_archived', 'Un client arhivat'],
    ['cui_taken_by_lead', 'printre ofertele'],
  ])('says where the company holding the CUI is: %s', async (reason, wording) => {
    mockApi({
      create: () => Response.json({ error: 'conflict', message: 'taken', reason }, { status: 409 }),
    });
    mountApp(authFixture(makeSession()).client, '/clienti/nou');
    const user = userEvent.setup();
    await screen.findByTestId('new-client-page');
    await user.type(screen.getByTestId('client-cui'), '1590082');
    await user.type(screen.getByTestId('client-legal-name'), 'Firma Mea SRL');
    await user.click(screen.getByTestId('client-submit'));
    expect((await screen.findByTestId('cui-error')).textContent).toContain(wording);
  });
});
