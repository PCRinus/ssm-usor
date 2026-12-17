import { screen, waitFor } from '@testing-library/react';
import type { PostHog } from 'posthog-js';
import { afterEach, expect, it, vi } from 'vitest';

import { installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meResponse } from '@/test/records';

import { loadSupport, type Reporter } from './support';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));
vi.mock('./support', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./support')>()),
  loadSupport: vi.fn(async ({ identity }: Reporter) => {
    await identity();
    return {
      conversations: {
        isAvailable: () => true,
        getTickets: async () => ({ results: [{ unread_count: 3 }] }),
      },
    } as unknown as PostHog;
  }),
}));

installFetchMock();
afterEach(() => {
  localStorage.clear();
  vi.mocked(loadSupport).mockClear();
});

const refused = { granted: false, noticeVersion: '2026-12-17', chosenAt: '2026-12-17T10:00:00Z' };

function mount() {
  mockApi(
    (_init, { pathname }) =>
      pathname === '/me/support-identity'
        ? Response.json({ distinctId: 'user-one', hash: 'support-hash' })
        : undefined,
    {
      me: {
        ...meResponse,
        analyticsChoices: { grantedByDefault: true, analytics: refused, replay: refused },
      },
    }
  );
  return mountApp(authFixture(makeSession()).client);
}

it('contacts nobody for a member who never asked', async () => {
  mount();
  await screen.findByTestId('account-organization');
  expect(loadSupport).not.toHaveBeenCalled();
  expect(requestsTo('/me/support-identity')).toEqual([]);
});

it('shows the answers to an open conversation, whatever the choices, until sign-out', async () => {
  localStorage.setItem('ph_conv_phc_test', JSON.stringify({ ticketId: 'ticket-one' }));
  const runtime = mount();
  await screen.findByLabelText('3 răspunsuri necitite');
  await runtime.auth.signOut();
  await waitFor(() => expect(localStorage.getItem('ph_conv_phc_test')).toBeNull());
});
