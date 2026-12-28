import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  ImportListResponse,
} from '@/api/generated/api';
import { installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  documentDetailsRecord,
  fireSafetyRecord,
  workplaceListItem,
} from '@/test/records';

import { currentWayBack, endWayBack } from './way-back';

const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});

function mockApi({
  readiness = {
    ready: false,
    missing: ['client.representativeRole', 'responsible.first_aid'] as string[],
    waitingDocuments: [] as { typeKey: string; missing: string[] }[],
  },
  workplaces = [workplaceListItem()],
} = {}) {
  let currentReadiness = readiness;
  mockRoutes((init, { pathname, search }) => {
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
    if (pathname === `/clients/${clientId}/documents`) {
      return Response.json({
        items: [],
        lastGeneration: null,
        notApplicable: [],
        currentEmployeeCount: 6,
      });
    }
    if (pathname === `/clients/${clientId}/documents/jobs/current`) {
      return Response.json({ job: null });
    }
    if (pathname === `/clients/${clientId}/documents/readiness`) {
      return Response.json({
        currentEmployeeCount: 6,
        hints: [],
        workersRepresentativeClash: null,
        undecidedJobPositions: [],
        incompleteRiskEvaluations: [],
        unansweredRiskSheets: { positions: [], workplaces: [] },
        incompleteFireSubstances: [],
        workplacesWithoutExtinguisher: [],
        ...currentReadiness,
      });
    }
    if (pathname === '/documents/behind') return Response.json({ items: [] });
    if (pathname === `/clients/${clientId}/document-details`) {
      if (method === 'PATCH') {
        currentReadiness = {
          ...currentReadiness,
          missing: currentReadiness.missing.filter((code) => code !== 'client.representativeRole'),
        };
      }
      return Response.json({ documentDetails: documentDetailsRecord() });
    }
    if (pathname === `/clients/${clientId}/fire-safety`) {
      return Response.json({ fireSafety: fireSafetyRecord(), exists: false });
    }
    if (pathname === `/clients/${clientId}/fire-equipment`) {
      return Response.json({ items: [] } satisfies FireEquipmentListResponse);
    }
    if (pathname === `/clients/${clientId}/fire-installations`) {
      return Response.json({ items: [] } satisfies FireInstallationListResponse);
    }
    if (pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: workplaces });
    }
    if (pathname.startsWith(`/clients/${clientId}/workplaces/`) && method === 'PUT') {
      return Response.json({ workplace: workplaces[0] });
    }
    if (pathname === `/clients/${clientId}/responsible-persons`) {
      return Response.json({ items: [] });
    }
    if (pathname === `/clients/${clientId}/job-positions`) {
      return Response.json({ items: [] });
    }
    if (pathname === `/clients/${clientId}/employees`) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0 });
    }
    if (pathname === `/clients/${clientId}/owner-notes`) {
      return Response.json({ notes: { body: '', updatedAt: null } });
    }
    if (`${pathname}${search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`) {
      return Response.json({ items: [] } satisfies ImportListResponse);
    }
  });
}

afterEach(() => {
  endWayBack();
  vi.restoreAllMocks();
});

installFetchMock();

describe('persistent contextual return bar', () => {
  it('stays hidden on the source page, shows on destinations, chains to the next item, and returns', async () => {
    mockApi();
    const runtime = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm`
    );
    const user = userEvent.setup();

    const readiness = await screen.findByTestId('documents-readiness');
    expect(screen.queryByTestId('way-back-bar')).toBeNull();

    const firstRow = within(readiness).getAllByTestId('readiness-missing-row')[0]!;
    await user.click(firstRow);

    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/detalii`)
    );
    const bar = await screen.findByTestId('way-back-bar');
    expect(within(bar).getByTestId('way-back-origin').textContent).toBe('Documentație SSM');
    expect(within(bar).getByTestId('way-back-remaining').textContent).toBe('2 date rămase');
    expect(within(bar).getByTestId('way-back-return').textContent).toContain(
      'Înapoi la Documentație SSM'
    );
    expect(within(bar).getByTestId('way-back-next').textContent).toContain('Următoarea dată');

    await user.click(within(bar).getByTestId('way-back-next'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/instruire`)
    );
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByTestId('way-back-return'));
    await waitFor(() =>
      expect(runtime.router.state.location.pathname).toBe(`/clienti/${clientId}/documente-ssm`)
    );
    expect(currentWayBack('user-one')).toBeNull();
    expect(screen.queryByTestId('way-back-bar')).toBeNull();
  });

  it('can be dismissed with X and stays gone', async () => {
    mockApi();
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);
    const user = userEvent.setup();

    const readiness = await screen.findByTestId('documents-readiness');
    await user.click(within(readiness).getAllByTestId('readiness-missing-row')[0]!);

    const bar = await screen.findByTestId('way-back-bar');
    await user.click(within(bar).getByTestId('way-back-dismiss'));

    expect(screen.queryByTestId('way-back-bar')).toBeNull();
    expect(currentWayBack('user-one')).toBeNull();
  });

  it('offers the return toast when saving a workplace during a way-back trip', async () => {
    mockApi({
      readiness: {
        ready: true,
        missing: [],
        waitingDocuments: [
          { typeKey: 'risk_factor_sheets', missing: ['risk_factor_sheets.workplaces'] },
        ],
      },
    });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);
    const user = userEvent.setup();

    const readiness = await screen.findByTestId('documents-readiness');
    await user.click(within(readiness).getByTestId('readiness-waiting-row'));

    const dialog = await screen.findByTestId('workplace-dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Salvează' }));

    expect(await screen.findByText('Punctul de lucru a fost salvat.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Înapoi la generare' })).toBeTruthy();
  });
});
