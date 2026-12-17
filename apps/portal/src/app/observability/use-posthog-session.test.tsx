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

  it('follows the choices, as a session of the participation', async () => {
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
        { accountId: 'user-1', participationId: participantId }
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

// One test, as the SDK keeps its client for as long as the page is open.
it('sends nothing that names the participant, the employer or the provider', async () => {
  const outbound = watchOutbound();
  mountPortal(fakeAuthClient(fakeSession({ phone: '40722123456' })), '/');
  await screen.findByTestId('portal-home');
  await waitFor(() => expect(outbound.urls()).toContain('/e/'));
  await userEvent.click(screen.getByTestId('home-my-data'));
  await waitFor(() => expect(outbound.urls()).toContain('/s/'), { timeout: 10_000 });

  const events = await outbound.events();
  const sent = JSON.stringify([events, outbound.urls()]);
  for (const text of [
    'user-1',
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
  expect(sent).toContain('$snapshot');
}, 20_000);
