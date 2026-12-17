import { watchOutbound } from '@ssm-usor/observability/testing';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));

installFetchMock();

it('loads, stores and sends nothing while an administrator acts as a member', async () => {
  const outbound = watchOutbound();
  mockApi(() => undefined, {
    me: meRecord({
      impersonation: {
        targetMemberId: '0e0c1d36-5a4e-4b19-9d4b-8a1f1b6f9f10',
        targetOrganizationId: meResponse.membership.organization.id,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        targetName: 'Ana Popescu',
      },
    }),
  });
  mountApp(authFixture(makeSession()).client);
  await screen.findByTestId('impersonation-banner');
  await userEvent.click(await screen.findByTestId('search-trigger'));
  await new Promise((resolve) => setTimeout(resolve, 500));

  expect(outbound.sent).toEqual([]);
  expect(
    Object.keys({ ...sessionStorage, ...localStorage }).filter((key) => key.startsWith('ph_'))
  ).toEqual([]);
  expect(window).not.toHaveProperty('__PosthogExtensions__');
});
