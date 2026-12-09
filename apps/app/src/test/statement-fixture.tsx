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
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';

import type { WorkAccidentStatementsResponse } from '@/api/generated/api';
import { AuthContext } from '@/features/auth/auth-context';
import type { AuthStore } from '@/features/auth/auth-store';
import { createQueryClient } from '@/lib/query-client';
import type { RouterContext } from '@/routes/__root';

import { makeSession } from './auth-fixture';

export type StatementRecord = WorkAccidentStatementsResponse['statements'][number];

export const statementRecord = (overrides: Partial<StatementRecord> = {}): StatementRecord => ({
  id: 'd4d4d4d4-0000-4000-8000-000000000002',
  role: 'witness',
  state: 'requested',
  declarantName: 'Ioana Pătrașcu',
  employeeId: 'e1e1e1e1-0000-4000-8000-000000000002',
  declarantJobTitle: 'gestionar',
  outsideEmployerName: null,
  victimId: null,
  requestedAt: '2026-11-15T07:00:00Z',
  notifiedAt: null,
  notifiedChannel: null,
  notifiedAddressHint: null,
  signedAt: null,
  filedAt: null,
  filedByName: null,
  voidedAt: null,
  voidReason: null,
  paperReceivedAt: null,
  pageCount: null,
  correctionReportedAt: null,
  correctionNote: null,
  canFile: true,
  formOutdated: false,
  files: [],
  agreement: null,
  ...overrides,
});

const snapshot = { status: 'ready', session: makeSession() };
const auth = {
  subscribe: () => () => {},
  getSnapshot: () => snapshot,
} as unknown as AuthStore;

export function mountWithRouter(element: ReactNode) {
  const queryClient = createQueryClient();
  const context = {
    auth,
    queryClient,
    apiRequest: { baseUrl: 'http://localhost:8787', getAccessToken: () => 'token' },
  } satisfies RouterContext;
  const root = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });
  const page = createRoute({ getParentRoute: () => root, path: '/caz', component: () => element });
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
