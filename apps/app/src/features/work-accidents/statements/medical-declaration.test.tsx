import { Toaster } from '@ssm-usor/ui/components/sonner';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { WorkAccidentStatementsResponse } from '@/api/generated/api';
import { AuthContext } from '@/features/auth/auth-context';
import type { AuthStore } from '@/features/auth/auth-store';
import { createQueryClient } from '@/lib/query-client';
import type { RouterContext } from '@/routes/__root';
import { bodyOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { makeSession } from '@/test/auth-fixture';
import { clientId, employeeId } from '@/test/records';
import {
  victimId,
  workAccidentCaseRecord,
  workAccidentId,
  workAccidentVictimRecord,
} from '@/test/work-accident-fixture';

import { MedicalDeclaration } from './medical-declaration';

const base = `/clients/${clientId}/work-accidents/${workAccidentId}/statements`;
const declarationId = 'd4d4d4d4-0000-4000-8000-000000000009';
const now = new Date('2026-12-08T09:00:00Z');

type Detail = WorkAccidentStatementsResponse['statements'][number];
type Candidate = WorkAccidentStatementsResponse['candidates'][number];

const declaration = (overrides: Partial<Detail> = {}): Detail => ({
  id: declarationId,
  role: 'medical_declaration',
  state: 'requested',
  declarantName: 'Andrei Mihăilescu',
  employeeId,
  declarantJobTitle: 'șofer',
  outsideEmployerName: null,
  victimId: null,
  requestedAt: '2026-12-07T10:00:00Z',
  notifiedAt: '2026-12-07T10:00:05Z',
  notifiedChannel: 'email',
  notifiedAddressHint: 'a•••@example.test',
  signedAt: null,
  filedAt: null,
  filedByName: null,
  voidedAt: null,
  voidReason: null,
  paperReceivedAt: null,
  pageCount: null,
  correctionReportedAt: null,
  correctionNote: null,
  files: [],
  agreement: null,
  ...overrides,
});

const andrei = (overrides: Partial<Candidate> = {}): Candidate => ({
  employeeId,
  name: 'Andrei Mihăilescu',
  jobTitle: 'șofer',
  workplace: 'Depozit Cluj',
  victimId,
  reach: 'participant',
  agreement: null,
  ...overrides,
});

const list = (statements: Detail[], candidates: Candidate[] = [andrei()]) =>
  ({ statements, candidates, canFile: true }) satisfies WorkAccidentStatementsResponse;

const snapshot = { status: 'ready', session: makeSession() };
const auth = {
  subscribe: () => () => {},
  getSnapshot: () => snapshot,
} as unknown as AuthStore;

function mount(accident = workAccidentCaseRecord({ start: 'medical_certificate' }, { now })) {
  const queryClient = createQueryClient();
  const context = {
    auth,
    queryClient,
    apiRequest: { baseUrl: 'http://localhost:8787', getAccessToken: () => 'token' },
  } satisfies RouterContext;
  const root = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });
  const page = createRoute({
    getParentRoute: () => root,
    path: '/caz',
    component: () => <MedicalDeclaration accident={accident} readOnly={false} current />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    context,
    history: createMemoryHistory({ initialEntries: ['/caz'] }),
  });
  render(
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}

installFetchMock();

describe('the worker’s declaration step', () => {
  it('asks the injured worker for the declaration through the portal', async () => {
    const user = userEvent.setup();
    let statements: Detail[] = [];
    mockApi((init, url) => {
      if (url.pathname !== base) return undefined;
      if (init?.method === 'POST') {
        statements = [declaration()];
        return Response.json({ ...list(statements), unreached: [] }, { status: 201 });
      }
      return Response.json(list(statements));
    });
    mount();
    const ask = await screen.findByTestId('medical-declaration-ask');
    expect(ask.textContent).toContain('data, locul, modul și împrejurările');
    await user.click(within(ask).getByTestId('medical-declaration-request'));
    await user.click(await screen.findByTestId('medical-declaration-request-confirm'));
    await waitFor(() =>
      expect(bodyOf(base, 'POST')).toEqual({
        requests: [{ employeeId, role: 'medical_declaration', victimId: null }],
      })
    );
    const row = await screen.findByTestId('medical-declaration-row');
    expect(row.dataset.state).toBe('requested');
    expect(row.textContent).toContain('E-mail la a•••@example.test');
    expect(within(row).getByTestId('medical-declaration-resend')).toBeTruthy();
  });

  it('explains why the declaration goes on paper when a trial refuses SMS', async () => {
    const user = userEvent.setup();
    const row = declaration({ notifiedAt: null, notifiedChannel: null, notifiedAddressHint: null });
    mockApi((init, url) => {
      if (url.pathname !== base) return undefined;
      return init?.method === 'POST'
        ? Response.json(
            { ...list([row]), unreached: [row.id], smsTrialRefused: [row.id] },
            { status: 201 }
          )
        : Response.json(list([]));
    });
    mount();
    const ask = await screen.findByTestId('medical-declaration-ask');
    await user.click(within(ask).getByTestId('medical-declaration-request'));
    await user.click(await screen.findByTestId('medical-declaration-request-confirm'));
    expect(
      await screen.findByText(
        'În perioada de probă codurile nu se trimit prin SMS: declarația se ia pe hârtie.'
      )
    ).toBeTruthy();
  });

  it('takes the declaration on paper from a worker the portal cannot reach', async () => {
    const user = userEvent.setup();
    let statements: Detail[] = [];
    mockApi((init, url) => {
      if (url.pathname === `${base}/paper`) {
        statements = [declaration({ state: 'on_paper', notifiedAt: null })];
        return Response.json(list(statements), { status: 201 });
      }
      if (url.pathname === `${base}/${declarationId}/paper-original`) {
        statements = [
          declaration({
            state: 'on_paper',
            paperReceivedAt: '2026-12-08T08:00:00Z',
            files: ['paper_original'],
          }),
        ];
        return Response.json(list(statements));
      }
      if (url.pathname === base && (init?.method ?? 'GET') === 'GET') {
        return Response.json(list(statements, [andrei({ reach: 'unreachable' })]));
      }
      return undefined;
    });
    mount();
    const ask = await screen.findByTestId('medical-declaration-ask');
    expect(ask.textContent).toContain('Nu are e-mail sau telefon');
    expect(within(ask).queryByTestId('medical-declaration-request')).toBeNull();
    await user.click(within(ask).getByTestId('medical-declaration-paper'));
    const dialog = await screen.findByTestId('medical-declaration-paper-dialog');
    expect(within(dialog).queryByRole('textbox')).toBeNull();
    await user.upload(
      within(dialog).getByTestId('medical-declaration-file'),
      new File(['%PDF'], 'declaratie.pdf', { type: 'application/pdf' })
    );
    await user.click(within(dialog).getByTestId('medical-declaration-paper-save'));
    await waitFor(() =>
      expect(requestsTo(`${base}/${declarationId}/paper-original`, 'PUT')).toHaveLength(1)
    );
    expect(bodyOf(`${base}/paper`, 'POST')).toEqual({
      statementId: null,
      declarant: { type: 'employee', employeeId },
      role: 'medical_declaration',
      victimId: null,
      statementText: null,
      pageCount: null,
    });
    const row = await screen.findByTestId('medical-declaration-row');
    expect(within(row).getByTestId('medical-declaration-download')).toBeTruthy();
    expect(screen.getByTestId('medical-declaration-next').textContent).toContain(
      'nu s-a produs la muncă, arhiveaz-o'
    );
  });

  it('records a requested declaration given on paper instead', async () => {
    const user = userEvent.setup();
    mockApi((init, url) => {
      if (url.pathname === `${base}/paper`) {
        return Response.json(list([declaration({ state: 'on_paper' })]), { status: 201 });
      }
      if (url.pathname === `${base}/${declarationId}/paper-original`) {
        return Response.json(list([declaration({ state: 'on_paper', files: ['paper_original'] })]));
      }
      if (url.pathname === base) return Response.json(list([declaration()]));
      return undefined;
    });
    mount();
    const row = await screen.findByTestId('medical-declaration-row');
    await user.click(within(row).getByTestId('medical-declaration-more'));
    await user.click(await screen.findByTestId('medical-declaration-to-paper'));
    const dialog = await screen.findByTestId('medical-declaration-paper-dialog');
    await user.upload(
      within(dialog).getByTestId('medical-declaration-file'),
      new File(['%PDF'], 'declaratie.pdf', { type: 'application/pdf' })
    );
    await user.click(within(dialog).getByTestId('medical-declaration-paper-save'));
    await waitFor(() =>
      expect(requestsTo(`${base}/${declarationId}/paper-original`, 'PUT')).toHaveLength(1)
    );
    expect(bodyOf(`${base}/paper`, 'POST')).toMatchObject({
      statementId: declarationId,
      declarant: null,
      statementText: null,
      pageCount: null,
    });
  });

  it('takes an outside worker’s declaration on paper, under their own employer', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) => {
      if (url.pathname === `${base}/paper`) {
        return Response.json(list([declaration({ state: 'on_paper', employeeId: null })]), {
          status: 201,
        });
      }
      if (url.pathname === `${base}/${declarationId}/paper-original`)
        return Response.json(list([]));
      if (url.pathname === base) return Response.json(list([], []));
      return undefined;
    });
    mount(
      workAccidentCaseRecord(
        {
          start: 'medical_certificate',
          victims: [
            workAccidentVictimRecord({
              person: {
                type: 'outside',
                name: 'Radu Ionescu',
                cnp: null,
                employerName: 'Imobiliara Nord S.R.L.',
              },
              displayName: 'Radu Ionescu',
              registration: { type: 'other_employer', employerName: 'Imobiliara Nord S.R.L.' },
            }),
          ],
        },
        { now }
      )
    );
    const ask = await screen.findByTestId('medical-declaration-ask');
    expect(ask.textContent).toContain('Lucrează la altă firmă');
    expect(within(ask).queryByTestId('medical-declaration-request')).toBeNull();
    await user.click(within(ask).getByTestId('medical-declaration-paper'));
    const dialog = await screen.findByTestId('medical-declaration-paper-dialog');
    await user.upload(
      within(dialog).getByTestId('medical-declaration-file'),
      new File(['%PDF'], 'declaratie.pdf', { type: 'application/pdf' })
    );
    await user.click(within(dialog).getByTestId('medical-declaration-paper-save'));
    await waitFor(() =>
      expect(bodyOf(`${base}/paper`, 'POST')).toMatchObject({
        declarant: {
          type: 'outside',
          name: 'Radu Ionescu',
          employerName: 'Imobiliara Nord S.R.L.',
        },
        role: 'medical_declaration',
      })
    );
  });

  it('offers no request again when voiding a declaration', async () => {
    const user = userEvent.setup();
    mockApi((_init, url) =>
      url.pathname === base
        ? Response.json(
            list([
              declaration({ state: 'signed', files: ['signed'], signedAt: '2026-12-08T07:30:00Z' }),
            ])
          )
        : undefined
    );
    mount();
    const row = await screen.findByTestId('medical-declaration-row');
    expect(row.textContent).toContain('Semnată');
    expect(within(row).queryByTestId('medical-declaration-more')).toBeNull();
    await user.click(within(row).getByRole('button', { name: 'Anulează declarația' }));
    const dialog = await screen.findByTestId('void-statement-dialog');
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
  });
});
