import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MeResponse } from '@/api/generated/api';
import { meQueryKey } from '@/features/account/use-me';
import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, meRecord, meResponse } from '@/test/records';

import { captureSession } from './posthog';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));

const on = { analytics: true, replay: true };
const off = { analytics: false, replay: false };
const { organization } = meResponse.membership;
const account = {
  accountId: 'user-one',
  person: {
    name: meResponse.profile.fullName,
    email: meResponse.user.email,
    role: 'owner',
    organization_id: organization.id,
  },
  group: { type: 'organization', key: organization.id, properties: { name: organization.name } },
};
const answer = (granted: boolean, noticeVersion = '2999-01-01') => ({
  granted,
  noticeVersion,
  chosenAt: '2026-12-17T10:00:00Z',
});

installFetchMock();

const apply = vi.spyOn(captureSession, 'follow').mockImplementation(() => {});

beforeEach(() => void apply.mockClear());

function mount(me: MeResponse, path?: string) {
  mockApi(
    (_init, { pathname }) =>
      pathname === `/clients/${clientId}`
        ? Response.json({ client: clientRecord(), canDelete: false })
        : undefined,
    { me }
  );
  return mountApp(authFixture(makeSession()).client, path);
}

describe('what the session may capture', () => {
  it('follows the choices, live, as the member and their organization', async () => {
    const runtime = mount(meResponse);
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(on, account));
    expect(apply.mock.calls[0]).toEqual([null, null]);

    const choose = (analyticsChoices: MeResponse['analyticsChoices']) =>
      runtime.queryClient.setQueryData(meQueryKey('user-one'), { ...meResponse, analyticsChoices });
    const { analyticsChoices } = meResponse;
    choose({ ...analyticsChoices, replay: answer(false) });
    await waitFor(() =>
      expect(apply).toHaveBeenLastCalledWith({ analytics: true, replay: false }, account)
    );
    choose({ ...analyticsChoices, analytics: answer(true, '2026-01-01') });
    await waitFor(() =>
      expect(apply).toHaveBeenLastCalledWith({ analytics: false, replay: true }, account)
    );
    choose(null);
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(off, account));
  });

  it('is nothing while acting as a member', async () => {
    mount(
      meRecord({
        impersonation: {
          targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
          targetOrganizationId: meResponse.membership.organization.id,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          targetName: 'Ana Popescu',
        },
      })
    );
    await screen.findByTestId('impersonation-banner');
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(off, expect.anything()));
    expect(apply.mock.calls.some(([allowed]) => allowed?.analytics || allowed?.replay)).toBe(false);
  });

  it('ends on sign-out', async () => {
    const runtime = mount(meResponse);
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(on, account));
    const stop = vi.spyOn(captureSession, 'stop');
    await runtime.auth.signOut();
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
});
