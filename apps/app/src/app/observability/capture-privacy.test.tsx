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

const identityKeys = new Set([
  'distinct_id',
  '$user_id',
  '$set',
  '$groups',
  '$group_key',
  '$group_set',
]);

// One test, as the SDK keeps its client for as long as the page is open.
it('names the member and their organization, and sends no record id or search term', async () => {
  const outbound = watchOutbound();
  mockApi(() => undefined, { me: meResponse });
  history.replaceState(null, '', `/clienti/${clientId}?q=veloce`);
  mountApp(authFixture(makeSession()).client);

  await waitFor(() => expect(outbound.urls()).toContain('/e/'));
  await userEvent.click(await screen.findByTestId('search-trigger'));
  await waitFor(() => expect(outbound.urls()).toContain('/s/'), { timeout: 10_000 });

  const events = await outbound.events();
  const { organization } = meResponse.membership;
  expect(new Set(events.map(({ event }) => event))).toEqual(
    new Set(['$set', '$groupidentify', '$pageview', '$autocapture', 'search_opened', '$snapshot'])
  );
  expect(new Set(events.map(({ properties }) => properties.distinct_id))).toEqual(
    new Set(['user-one'])
  );
  expect(events.find(({ event }) => event === '$set')!.properties.$set).toEqual({
    name: meResponse.profile.fullName,
    email: meResponse.user.email,
    role: 'owner',
    organization_id: organization.id,
  });
  expect(events.find(({ event }) => event === '$groupidentify')!.properties).toMatchObject({
    $group_type: 'organization',
    $group_key: organization.id,
    $group_set: { name: organization.name },
  });
  expect(events.find(({ event }) => event === '$pageview')!.properties.$groups).toEqual({
    organization: organization.id,
  });

  const rest = events.map(({ properties }) =>
    Object.entries(properties).filter(([key]) => !identityKeys.has(key))
  );
  const sent = JSON.stringify([rest, outbound.urls()]);
  expect(sent).toContain('/clienti/:id');
  for (const text of [
    meResponse.user.email,
    meResponse.profile.fullName,
    organization.id,
    clientId,
    'veloce',
  ]) {
    expect(sent).not.toContain(text);
  }
  // The menu shows the member's organization, and so does the recording of their account.
  const isSnapshot = (index: number) => events[index]!.event === '$snapshot';
  expect(JSON.stringify(rest.filter((_, index) => isSnapshot(index)))).toContain(organization.name);
  expect(JSON.stringify(rest.filter((_, index) => !isSnapshot(index)))).not.toContain(
    organization.name
  );
  expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('veloce');
});
