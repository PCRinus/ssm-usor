import { itmDirectory, suggestWorkAccidentRoute } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { bodiesOf, installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  meRecord,
  meResponse,
  pageOf,
  workplaceListItem,
} from '@/test/records';
import {
  caseSideRequest,
  workAccidentCaseRecord,
  workAccidentId,
} from '@/test/work-accident-fixture';

import { routeLabels } from './work-accident-labels';

installFetchMock();

const casePath = `/clients/${clientId}/work-accidents/${workAccidentId}`;
const casePage = `/clienti/${clientId}/accidente-de-munca/${workAccidentId}`;
const now = new Date('2026-12-08T09:00:00Z');

const communicated = workAccidentCaseRecord(
  {
    sendings: [
      {
        id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
        step: 'communication',
        victimId: null,
        sentOn: '2026-12-07',
        recipient: 'ITM București',
        channel: 'online_form',
        registrationNumber: '4512',
        answer: null,
        answerNote: null,
        evidenceFileIds: [],
        documentRevisionIds: [],
        createdAt: '2026-12-07T10:00:00.000Z',
      },
    ],
  },
  {
    records: [
      {
        step: 'communication',
        victimId: null,
        completedAt: '2026-12-07T10:00:00.000Z',
        note: null,
        extendedDueOn: null,
      },
    ],
    now,
  }
);

function mockCase(
  accident = workAccidentCaseRecord({}, { now }),
  role: 'owner' | 'specialist' = 'owner'
) {
  let current = accident;
  mockApi(
    (init, url) => {
      const method = init?.method ?? 'GET';
      const side = caseSideRequest(url, method);
      if (side) return side;
      if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
      if (url.pathname === `/clients/${clientId}/workplaces`) {
        return Response.json({ items: [workplaceListItem()] });
      }
      if (url.pathname === casePath && method === 'GET') return Response.json({ case: current });
      if (url.pathname === `${casePath}/sendings` && method === 'POST') {
        return Response.json({ sending: current.sendings[0] ?? null }, { status: 201 });
      }
      if (url.pathname === `${casePath}/steps/communication` && method === 'PATCH') {
        current = communicated;
        return Response.json({ case: current });
      }
    },
    { me: meRecord({ membership: { ...meResponse.membership, role } }) }
  );
}

const step = (key: string) =>
  screen.getAllByTestId('work-accident-step').find((item) => item.dataset.step === key)!;

describe('a work accident case', () => {
  it('opens on the communication, with its deadline, the worker facts and the county ITM', async () => {
    mockCase();
    mountApp(authFixture(makeSession()).client, casePage);
    const page = await screen.findByTestId('work-accident-page');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toContain(
      'Andrei Mihăilescu'
    );
    expect(screen.getByTestId('work-accident-header-route').textContent).toBe(
      routeLabels.commission
    );

    const communication = step('communication');
    expect(communication.dataset.current).toBe('true');
    expect(
      within(communication).getByTestId('work-accident-step-toggle').getAttribute('aria-expanded')
    ).toBe('true');
    expect(within(communication).getByTestId('work-accident-step-deadline').textContent).toMatch(
      /^(până pe|termen depășit)/
    );
    expect(within(communication).getByTestId('worker-facts-missing').textContent).toContain('6');
    const itm = within(communication).getByTestId('work-accident-itm');
    expect(itm.textContent).toContain(itmDirectory.B.name.value);
    expect(within(communication).getByTestId('work-accident-step-send')).toBeTruthy();

    expect(await screen.findByTestId('work-accident-delete')).toBeTruthy();
  });

  it('shows a later step as coming soon, without an action', async () => {
    mockCase();
    const user = userEvent.setup();
    mountApp(authFixture(makeSession()).client, casePage);
    await screen.findByTestId('work-accident-page');
    const statements = step('statements');
    await user.click(within(statements).getByTestId('work-accident-step-toggle'));
    expect(within(statements).getByTestId('work-accident-step-coming-soon')).toBeTruthy();
    expect(within(statements).queryByRole('button', { name: /făcut|trimiterea/i })).toBeNull();
  });

  it('records the sending of the communication and moves on to the commission', async () => {
    mockCase();
    const user = userEvent.setup();
    mountApp(authFixture(makeSession()).client, casePage);
    await screen.findByTestId('work-accident-page');
    await user.click(within(step('communication')).getByTestId('work-accident-step-send'));
    const dialog = await screen.findByTestId('work-accident-sending');
    await user.type(within(dialog).getByTestId('sending-number'), '4512');
    await user.click(within(dialog).getByTestId('sending-save'));

    await waitFor(() => expect(step('commission_decision').dataset.current).toBe('true'));
    expect(bodiesOf(`${casePath}/sendings`, 'POST')).toEqual([
      expect.objectContaining({
        step: 'communication',
        channel: 'online_form',
        recipient: itmDirectory.B.name.value,
        registrationNumber: '4512',
      }),
    ]);
    expect(bodiesOf(`${casePath}/steps/communication`, 'PATCH')).toEqual([{ completed: true }]);
    expect(step('communication').dataset.state).toBe('done');
    expect(screen.queryByTestId('work-accident-delete')).toBeNull();
  });

  it('keeps the delete from a specialist', async () => {
    mockCase(undefined, 'specialist');
    mountApp(authFixture(makeSession()).client, casePage);
    await screen.findByTestId('work-accident-page');
    expect(screen.queryByTestId('work-accident-delete')).toBeNull();
  });
});

describe('announcing an event', () => {
  it('shows the route the kind and the people suggest, and offers ITM', async () => {
    mockApi((init, url) => {
      if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
      if (url.pathname === `/clients/${clientId}/work-accidents`)
        return Response.json({ items: [] });
      if (url.pathname === `/clients/${clientId}/employees`) return Response.json(pageOf([]));
      if (url.pathname === `/clients/${clientId}/workplaces`) {
        return Response.json({ items: [workplaceListItem()] });
      }
    });
    const user = userEvent.setup();
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/accidente-de-munca`);
    await user.click(await screen.findByTestId('work-accidents-announce'));
    const dialog = await screen.findByTestId('work-accident-intake');
    expect(within(dialog).queryByTestId('intake-outlook')).toBeNull();

    await user.selectOptions(within(dialog).getByTestId('intake-kind'), 'accident');
    expect(within(dialog).getByTestId('intake-route').textContent).toContain(
      routeLabels[suggestWorkAccidentRoute('accident', [])]
    );
    expect(within(dialog).getByTestId('intake-itm')).toBeTruthy();

    await user.selectOptions(within(dialog).getByTestId('intake-kind'), 'dangerous_incident');
    expect(within(dialog).getByTestId('intake-route').textContent).toContain(routeLabels.itm);
    expect(within(dialog).queryByTestId('intake-itm')).toBeNull();
  });
});
