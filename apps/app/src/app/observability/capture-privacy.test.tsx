import { watchOutbound } from '@ssm-usor/observability/testing';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, meResponse } from '@/test/records';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));

installFetchMock();

// One test, as the SDK keeps its client for as long as the page is open.
it('sends no name, email, organization, client or record id from a signed-in page', async () => {
  const outbound = watchOutbound();
  mockApi(() => undefined, { me: meResponse });
  history.replaceState(null, '', `/clienti/${clientId}?q=veloce`);
  mountApp(authFixture(makeSession()).client);

  await waitFor(() => expect(outbound.urls()).toContain('/e/'));
  await userEvent.click(await screen.findByTestId('search-trigger'));
  await waitFor(() => expect(outbound.urls()).toContain('/s/'), { timeout: 10_000 });

  const events = await outbound.events();
  expect(new Set(events.map(({ event }) => event))).toEqual(
    new Set(['$pageview', '$autocapture', 'search_opened', '$snapshot'])
  );
  const sent = JSON.stringify([events, outbound.urls()]);
  expect(sent).toContain('/clienti/:id');
  for (const text of [
    'user-one',
    meResponse.user.email,
    meResponse.profile.fullName,
    meResponse.membership.organization.id,
    meResponse.membership.organization.name,
    clientId,
    'veloce',
  ]) {
    expect(sent).not.toContain(text);
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain(
      text === clientId ? `"${text}"` : text
    );
  }
});
