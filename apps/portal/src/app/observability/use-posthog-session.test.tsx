import '@/test/api-mock';

import { watchOutbound } from '@ssm-usor/observability/testing';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useGetPortalMe } from '@/api/generated/api';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockQuery,
  mountPortal,
  participation,
  portalMe,
  stubEmployeePortal,
} from '@/test/portal';

import { captureSession } from './posthog';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));

const on = { analytics: true, replay: true };
const off = { analytics: false, replay: false };
const ana = participation();
const { participantId } = ana;
const other = participation({
  participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
  clientName: 'Altă Firmă S.R.L.',
});

beforeEach(() => stubEmployeePortal());

afterEach(() => {
  disposeRuntimes();
  vi.restoreAllMocks();
});

describe('what the session may capture', () => {
  const apply = vi.fn<typeof captureSession.follow>();
  beforeEach(() => {
    apply.mockReset();
    vi.spyOn(captureSession, 'follow').mockImplementation(apply);
  });

  it('follows the choices, as the participant and their client', async () => {
    mockQuery(useGetPortalMe, {
      ...portalMe(ana),
      analyticsChoices: {
        grantedByDefault: true,
        analytics: null,
        replay: { granted: false, noticeVersion: '2999-01-01', chosenAt: '2026-12-17T10:00:00Z' },
      },
    });
    mountPortal(fakeAuthClient(fakeSession()), '/');
    await waitFor(() =>
      expect(apply).toHaveBeenLastCalledWith(
        { analytics: true, replay: false },
        {
          accountId: 'user-1',
          participationId: participantId,
          person: { name: ana.fullName, email: 'ana@example.ro', phone: undefined },
          group: {
            type: 'client',
            key: ana.clientId,
            properties: { name: ana.clientName, organization_name: ana.organizationName },
          },
          properties: { participant_kind: 'employee', organization_name: ana.organizationName },
        }
      )
    );
  });

  it('has no participation until one of several is chosen', async () => {
    mockQuery(useGetPortalMe, portalMe(ana, other));
    mountPortal(fakeAuthClient(fakeSession()), '/');
    await waitFor(() =>
      expect(apply).toHaveBeenLastCalledWith(on, {
        accountId: 'user-1',
        participationId: undefined,
        person: { name: undefined, email: 'ana@example.ro', phone: undefined },
      })
    );
  });

  it('is nothing when the choices could not be read', async () => {
    mockFailure(useGetPortalMe, 500);
    mountPortal(fakeAuthClient(fakeSession()), '/');
    await screen.findByTestId('portal-load-error');
    expect(apply.mock.calls.map(([allowed]) => allowed)).toEqual([off]);
  });

  it('ends on sign-out', async () => {
    const stop = vi.spyOn(captureSession, 'stop');
    const runtime = mountPortal(fakeAuthClient(fakeSession()), '/');
    await waitFor(() => expect(apply).toHaveBeenCalled());
    await runtime.auth.signOut();
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
});

const identityKeys = new Set([
  'distinct_id',
  '$user_id',
  '$set',
  '$groups',
  '$group_key',
  '$group_set',
  'organization_name',
]);

// One test, as the SDK keeps its client for as long as the page is open.
it('names the participant and their client, and sends no record id', async () => {
  const outbound = watchOutbound();
  mountPortal(fakeAuthClient(fakeSession({ phone: '40722123456' })), '/');
  await screen.findByTestId('portal-home');
  await waitFor(() => expect(outbound.urls()).toContain('/e/'));
  await userEvent.click(screen.getByTestId('home-my-data'));
  await waitFor(() => expect(outbound.urls()).toContain('/s/'), { timeout: 10_000 });

  const events = await outbound.events();
  expect(new Set(events.map(({ properties }) => properties.distinct_id))).toEqual(
    new Set(['user-1'])
  );
  expect(events.find(({ event }) => event === '$set')!.properties.$set).toEqual({
    name: ana.fullName,
    email: 'ana@example.ro',
    phone: '40722123456',
  });
  expect(events.find(({ event }) => event === '$groupidentify')!.properties).toMatchObject({
    $group_type: 'client',
    $group_key: ana.clientId,
    $group_set: { name: ana.clientName, organization_name: ana.organizationName },
  });
  expect(events.find(({ event }) => event === '$pageview')!.properties).toMatchObject({
    $groups: { client: ana.clientId },
    participant_kind: 'employee',
    organization_name: ana.organizationName,
  });

  const rest = events.map(({ properties }) =>
    Object.entries(properties).filter(([key]) => !identityKeys.has(key))
  );
  const sent = JSON.stringify([rest, outbound.urls()]);
  expect(sent).toContain('$snapshot');
  for (const text of [
    'ana@example.ro',
    '722123456',
    'Pop Ana',
    ana.participantId,
    ana.clientId,
    ana.clientName,
    ana.organizationName,
    ana.employeeId!,
  ]) {
    expect(sent).not.toContain(text);
  }
}, 20_000);
