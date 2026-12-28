import type { TrainingDomain } from '@ssm-usor/contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { AuthContext } from '@/features/auth/auth-context';
import type { AuthStore } from '@/features/auth/auth-store';
import { currentWayBack } from '@/features/missing-data/way-back';
import { createQueryClient } from '@/lib/query-client';
import type { RouterContext } from '@/routes/__root';
import { fetchMock, installFetchMock, mockApi } from '@/test/api';
import { makeSession } from '@/test/auth-fixture';

import { TrainingSheetReadiness } from './training-sheet-readiness';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const employeeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const employeePath = `/clients/${clientId}/employees/${employeeId}`;
const employeePage = `/clienti/${clientId}/angajati/${employeeId}`;

type Readiness = { ready: boolean; missing: string[]; stored?: boolean; sequences?: number[] };
const ready: Readiness = { ready: true, missing: [] };

const sheetStatus = (readiness: Readiness) => ({
  stored: false,
  sequences: [],
  versions: {},
  ...readiness,
});

function mockSheetsApi({ ssm = ready, su = ready }: { ssm?: Readiness; su?: Readiness } = {}) {
  mockApi(
    (_init, url) => {
      if (url.pathname === `${employeePath}/training-sheets`)
        return Response.json({ ssm: sheetStatus(ssm), su: sheetStatus(su) });
    },
    { me: null }
  );
}

const snapshot = { status: 'ready', session: makeSession() };
const auth = {
  subscribe: () => () => {},
  getSnapshot: () => snapshot,
} as unknown as AuthStore;

function mount(domains: TrainingDomain[], { readOnly = false }: { readOnly?: boolean } = {}) {
  const queryClient = createQueryClient();
  const context = {
    auth: {} as RouterContext['auth'],
    queryClient,
    apiRequest: { baseUrl: 'http://localhost:8787', getAccessToken: () => 'token' },
  } satisfies RouterContext;
  const root = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });
  const tab = createRoute({
    getParentRoute: () => root,
    path: '/clienti/$clientId/angajati/$employeeId/instruire',
    component: () =>
      domains.map((domain) => (
        <TrainingSheetReadiness
          key={domain}
          clientId={clientId}
          employeeId={employeeId}
          domain={domain}
          readOnly={readOnly}
        />
      )),
  });
  const edit = createRoute({
    getParentRoute: () => root,
    path: '/clienti/$clientId/angajati/$employeeId/editare',
    component: () => <h1>Modifică lucrătorul</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([tab, edit]),
    context,
    history: createMemoryHistory({ initialEntries: [`${employeePage}/instruire`] }),
  });
  render(
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AuthContext.Provider>
  );
  return router;
}

installFetchMock();

describe('TrainingSheetReadiness', () => {
  it('counts what the sheet lacks and lists it in a dialog, each row to its field on the edit form', async () => {
    mockSheetsApi({
      ssm: { ready: false, missing: ['employee.commute_route', 'employee.workplace'] },
    });
    mount(['ssm']);
    const notice = await screen.findByTestId('training-sheet-ssm-missing');
    expect(notice.textContent).toContain('Fișa SSM nu se poate întocmi încă: 2 date de completat.');

    await userEvent.click(within(notice).getByRole('button', { name: 'Vezi ce lipsește' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ce lipsește pentru fișa SSM' });
    expect(within(dialog).getByRole('heading', { name: 'Datele lucrătorului' })).toBeTruthy();
    const rows = within(dialog).getAllByTestId('training-sheet-missing-row');
    expect(rows.map((row) => [row.textContent, row.getAttribute('href')])).toEqual([
      [
        'Traseul de deplasareDrumul lucrătorului între domiciliu și locul de muncă, cerut de fișa SSM.',
        `${employeePage}/editare?focus=commute-route`,
      ],
      [
        'Punctul de lucruClientul are mai multe puncte de lucru active; alege-l pe cel al lucrătorului.',
        `${employeePage}/editare?focus=workplace`,
      ],
    ]);
  });

  it('links straight to the missing field without a modal when exactly one item is missing', async () => {
    mockSheetsApi({
      ssm: { ready: false, missing: ['employee.commute_route'] },
    });
    const router = mount(['ssm']);
    const notice = await screen.findByTestId('training-sheet-ssm-missing');
    expect(notice.textContent).toContain(
      'Fișa SSM nu se poate întocmi încă: lipsește traseul de deplasare.'
    );
    expect(within(notice).queryByRole('button', { name: 'Vezi ce lipsește' })).toBeNull();

    await userEvent.click(within(notice).getByRole('link', { name: 'Completează traseul' }));

    await screen.findByRole('heading', { name: 'Modifică lucrătorul' });
    expect(router.state.location.pathname).toBe(`${employeePage}/editare`);
    expect(router.state.location.search).toEqual({ focus: 'commute-route' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentWayBack('user-one')).toMatchObject({
      clientId,
      to: 'training-sheet',
      employeeId,
      domain: 'ssm',
    });
  });

  it('links straight to the workplace field when only the workplace is missing', async () => {
    mockSheetsApi({ su: { ready: false, missing: ['employee.workplace'] } });
    const router = mount(['su']);
    const notice = await screen.findByTestId('training-sheet-su-missing');
    expect(notice.textContent).toContain(
      'Fișa SU nu se poate întocmi încă: lipsește punctul de lucru.'
    );

    await userEvent.click(within(notice).getByRole('link', { name: 'Alege punctul de lucru' }));

    await screen.findByRole('heading', { name: 'Modifică lucrătorul' });
    expect(router.state.location.pathname).toBe(`${employeePage}/editare`);
    expect(router.state.location.search).toEqual({ focus: 'workplace' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentWayBack('user-one')).toMatchObject({
      clientId,
      to: 'training-sheet',
      employeeId,
      domain: 'su',
    });
  });

  it('starts the way back to the tab when a row is followed from the dialog, and closes the dialog', async () => {
    mockSheetsApi({
      ssm: { ready: false, missing: ['employee.commute_route', 'employee.workplace'] },
    });
    const router = mount(['ssm']);
    const notice = await screen.findByTestId('training-sheet-ssm-missing');
    await userEvent.click(within(notice).getByRole('button', { name: 'Vezi ce lipsește' }));
    const rows = await screen.findAllByTestId('training-sheet-missing-row');
    await userEvent.click(rows[1]!);

    await screen.findByRole('heading', { name: 'Modifică lucrătorul' });
    expect(router.state.location.pathname).toBe(`${employeePage}/editare`);
    expect(router.state.location.search).toEqual({ focus: 'workplace' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentWayBack('user-one')).toMatchObject({
      clientId,
      to: 'training-sheet',
      employeeId,
      domain: 'ssm',
    });
  });

  it('shows nothing while the sheet can be drawn up', async () => {
    mockSheetsApi({ su: { ready: false, missing: ['employee.workplace'] } });
    mount(['ssm', 'su']);
    await screen.findByTestId('training-sheet-su-missing');
    expect(screen.queryByTestId('training-sheet-ssm-missing')).toBeNull();
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('shows no edit action for an archived client, whether one or several items are missing', async () => {
    mockSheetsApi({
      ssm: { ready: false, missing: ['employee.commute_route', 'employee.workplace'] },
      su: { ready: false, missing: ['employee.workplace'] },
    });
    mount(['ssm', 'su'], { readOnly: true });
    const ssm = await screen.findByTestId('training-sheet-ssm-missing');
    const su = await screen.findByTestId('training-sheet-su-missing');
    expect(ssm.textContent).toContain('Fișa SSM nu se poate întocmi încă: 2 date de completat.');
    expect(su.textContent).toContain(
      'Fișa SU nu se poate întocmi încă: lipsește punctul de lucru.'
    );
    expect(within(ssm).queryByRole('button')).toBeNull();
    expect(within(ssm).queryByRole('link')).toBeNull();
    expect(within(su).queryByRole('button')).toBeNull();
    expect(within(su).queryByRole('link')).toBeNull();
  });

  it('says so when the readiness cannot be read', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: 'not_found', message: 'x' }, { status: 404 })
    );
    mount(['ssm']);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Nu am putut verifica dacă fișa se poate întocmi. Reîncarcă pagina.'
    );
  });
});
