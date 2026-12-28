import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { bodiesOf, installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, jobPositionRecord } from '@/test/records';
import { noRiskZones, riskZonesPath } from '@/test/risk-zones';

const welder = jobPositionRecord({
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  name: 'Sudor',
  equipmentCount: 2,
  needsProtectiveEquipment: true,
});
const accountant = jobPositionRecord({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  name: 'Contabil',
});

const listPath = `/clients/${clientId}/job-positions`;
const equipmentPath = (id: string) => `${listPath}/${id}/protective-equipment`;
const instructionsPath = (id: string) => `${listPath}/${id}/instructions`;
const evaluationsPath = `/clients/${clientId}/risk-evaluations`;

const office = { id: 'module-office', title: 'Lucrul la birou', group: 'work_activity' };
const stairs = { id: 'module-stairs', title: 'Lucrul pe scară', group: 'work_activity' };

function mockBulkApi({
  failing = [] as string[],
  evaluations = [] as unknown[],
}: { failing?: string[]; evaluations?: unknown[] } = {}) {
  mockApi((init, { pathname }) => {
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
    if (pathname === listPath) return Response.json({ items: [welder, accountant] });
    if (pathname === riskZonesPath(clientId)) return Response.json(noRiskZones);
    if (pathname === evaluationsPath) {
      return method === 'POST'
        ? Response.json({ evaluation: { id: 'new-evaluation' } }, { status: 201 })
        : Response.json({ items: evaluations });
    }
    if (failing.some((id) => pathname.startsWith(`${listPath}/${id}/`)) && method !== 'GET') {
      return Response.json({ code: 'error', message: 'Broken.' }, { status: 500 });
    }
    if (pathname.endsWith('/protective-equipment')) {
      return Response.json({ items: [], needsProtectiveEquipment: false });
    }
    if (pathname === instructionsPath(welder.id) && method === 'GET') {
      return Response.json({ items: [{ moduleId: stairs.id }] });
    }
    if (pathname.endsWith('/instructions')) return Response.json({ items: [] });
    if (pathname === '/instruction-modules/choices') {
      return Response.json({
        items: [office, stairs].map((module) => ({ ...module, domain: 'ssm' })),
      });
    }
    if (pathname === '/evaluation-profiles/choices') {
      return Response.json({
        items: [
          {
            id: 'profile-office',
            name: 'Lucrător de birou',
            factorCount: 4,
            unacceptableFactorCount: 0,
            globalRiskLevel: 2.1,
          },
        ],
      });
    }
    if (pathname.endsWith('/apply-profile')) return Response.json({ addedFactorCount: 4 });
  });
}

async function chooseAll() {
  const user = userEvent.setup();
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/posturi`);
  await screen.findAllByTestId('job-position-row');
  await user.click(screen.getByRole('checkbox', { name: 'Alege toate posturile afișate' }));
  await screen.findByTestId('job-positions-selection');
  return user;
}

installFetchMock();

describe('the posts chosen together', () => {
  it('shows the selection bar in place of the toolbar, until they are let go', async () => {
    mockBulkApi();
    const user = await chooseAll();

    expect(screen.getByTestId('job-positions-selection').textContent).toContain('2 posturi alese');
    expect(screen.queryByTestId('job-positions-filters')).toBeNull();

    await user.click(screen.getByTestId('job-positions-clear-selection'));
    expect(screen.queryByTestId('job-positions-selection')).toBeNull();
    expect(screen.getByTestId('job-positions-filters')).toBeTruthy();
  });

  it('asks before leaving aside the posts that already have equipment', async () => {
    mockBulkApi();
    const user = await chooseAll();

    await user.click(screen.getByTestId('job-positions-bulk-equipment'));
    const dialog = await screen.findByTestId('job-positions-bulk-equipment-dialog');
    expect(dialog.textContent).toContain('Un post ales are articole de echipament');
    await user.click(within(dialog).getByTestId('job-positions-bulk-equipment-confirm'));

    await waitFor(() => expect(bodiesOf(equipmentPath(accountant.id), 'PATCH')).toHaveLength(1));
    expect(bodiesOf(equipmentPath(accountant.id), 'PATCH')[0]).toEqual({
      needsProtectiveEquipment: false,
    });
    expect(bodiesOf(equipmentPath(welder.id), 'PATCH')).toHaveLength(0);
    expect(await screen.findByText('Am notat că postul nu necesită echipament.')).toBeTruthy();
  });

  it('adds the picked instructions to what each post applies already', async () => {
    mockBulkApi();
    const user = await chooseAll();

    await user.click(screen.getByTestId('job-positions-bulk-ssm'));
    const dialog = await screen.findByTestId('bulk-instructions-dialog');
    const [first] = await within(dialog).findAllByTestId('bulk-instructions-pick-option');
    await user.click(first!);
    await user.click(within(dialog).getByTestId('bulk-instructions-save'));

    await waitFor(() => expect(bodiesOf(instructionsPath(welder.id), 'PUT')).toHaveLength(1));
    expect(bodiesOf(instructionsPath(welder.id), 'PUT')[0]).toEqual({
      domain: 'ssm',
      moduleIds: [stairs.id, office.id],
    });
    await waitFor(() => expect(bodiesOf(instructionsPath(accountant.id), 'PUT')).toHaveLength(1));
    expect(bodiesOf(instructionsPath(accountant.id), 'PUT')[0]).toEqual({
      domain: 'ssm',
      moduleIds: [office.id],
    });
    await waitFor(() => expect(screen.queryByTestId('bulk-instructions-dialog')).toBeNull());
    expect(screen.queryByTestId('job-positions-selection')).toBeNull();
  });

  it('starts each opening of a picker with nothing picked', async () => {
    mockBulkApi();
    const user = await chooseAll();
    const open = async () => {
      await user.click(screen.getByTestId('job-positions-bulk-ssm'));
      return within(await screen.findByTestId('bulk-instructions-dialog'));
    };

    let dialog = await open();
    const [first] = await dialog.findAllByTestId('bulk-instructions-pick-option');
    await user.click(first!);
    await user.click(dialog.getByRole('button', { name: 'Renunță' }));
    await user.click(await screen.findByRole('button', { name: 'Închide fără salvare' }));
    await waitFor(() => expect(screen.queryByTestId('bulk-instructions-dialog')).toBeNull());

    dialog = await open();
    expect(
      dialog.getByRole<HTMLButtonElement>('button', { name: 'Adaugă la posturi' }).disabled
    ).toBe(true);
  });

  it('names the posts that failed and keeps only those chosen', async () => {
    mockBulkApi({ failing: [accountant.id] });
    const user = await chooseAll();

    await user.click(screen.getByTestId('job-positions-bulk-su'));
    const dialog = await screen.findByTestId('bulk-instructions-dialog');
    const [first] = await within(dialog).findAllByTestId('bulk-instructions-pick-option');
    await user.click(first!);
    await user.click(within(dialog).getByTestId('bulk-instructions-save'));

    expect(
      await screen.findByText(/Am salvat 1 din 2 posturi\. Nu am reușit la: Contabil\./)
    ).toBeTruthy();
    expect(screen.getByTestId('job-positions-selection').textContent).toContain('1 post ales');
  });

  it('starts an evaluation where a post has none, then applies the chosen one', async () => {
    mockBulkApi({
      evaluations: [
        {
          id: 'welder-evaluation',
          clientId,
          kind: 'job_position',
          jobPosition: { id: welder.id, name: welder.name },
          name: null,
          globalRiskLevel: 2,
          factorCount: 3,
          unacceptableFactorCount: 0,
        },
      ],
    });
    const user = await chooseAll();
    await waitFor(() =>
      expect(screen.getByTestId<HTMLButtonElement>('job-positions-bulk-evaluation').disabled).toBe(
        false
      )
    );

    await user.click(screen.getByTestId('job-positions-bulk-evaluation'));
    const dialog = await screen.findByTestId('bulk-evaluation-dialog');
    expect(within(dialog).getByTestId('bulk-evaluation-existing').textContent).toContain(
      'Un post ales are deja factori'
    );
    await user.click(await within(dialog).findByTestId('apply-profile-option'));
    await user.click(within(dialog).getByTestId('bulk-evaluation-save'));

    for (const evaluationId of ['welder-evaluation', 'new-evaluation']) {
      const path = `${evaluationsPath}/${evaluationId}/factors/apply-profile`;
      await waitFor(() =>
        expect(bodiesOf(path, 'POST')).toEqual([{ profileId: 'profile-office' }])
      );
    }
    expect(bodiesOf(evaluationsPath, 'POST')).toEqual([
      { kind: 'job_position', jobPositionId: accountant.id },
    ]);
  });
});
