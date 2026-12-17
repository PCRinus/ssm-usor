import { watchOutbound } from '@ssm-usor/observability/testing';
import { waitFor } from '@testing-library/react';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { captureSession } from './posthog';
import { hasConversation, loadSupport, openSupportChat, stopSupport } from './support';

vi.mock('./project-token', () => ({ projectToken: 'phc_test' }));

const accountId = 'aaaaaaaa-0000-4000-8000-000000000001';
const reporter = {
  name: 'Pop Ana',
  email: 'ana@example.ro',
  identity: () => Promise.resolve({ distinctId: accountId, hash: 'support-hash' }),
};

const member = { accountId, person: { name: reporter.name, email: reporter.email } };

let outbound: ReturnType<typeof watchOutbound>;

beforeAll(() => {
  localStorage.clear();
  sessionStorage.clear();
  outbound = watchOutbound();
});

afterAll(() => {
  captureSession.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const storedKeys = () => [...Object.keys(localStorage), ...Object.keys(sessionStorage)];
const conversationRequests = () =>
  outbound.sent.filter(({ url }) => url.includes('/conversations/'));

// One test, as the SDK keeps its clients for as long as the page is open.
it('opens with everything refused, shares no session with the routine one, and forgets on sign-out', async () => {
  const client = await loadSupport(reporter);
  expect(client).not.toBeNull();
  expect(await openSupportChat(client!)).toBe(true);
  expect(document.getElementById('ph-conversations-widget-container')).not.toBeNull();

  await client!.conversations.sendMessage('Nu merge semnarea', undefined, true);
  await waitFor(() => expect(conversationRequests().some(({ body }) => body)).toBe(true));
  expect(await outbound.events()).toEqual([]);
  const message = JSON.parse(conversationRequests().find(({ body }) => body)!.body) as {
    traits: unknown;
    session_id: string;
  };
  expect(message.traits).toMatchObject({ name: reporter.name, email: reporter.email });
  expect(storedKeys()).toEqual(['ph_conv_phc_test']);

  captureSession.follow({ analytics: true, replay: true }, member);
  await waitFor(async () => expect((await outbound.events()).length).toBeGreaterThan(0), {
    timeout: 5_000,
  });
  captureSession.capture('search_opened', {});
  const events = await outbound.events();
  const routine = JSON.stringify([events, { ...sessionStorage }]);
  for (const text of [
    'support-hash',
    message.session_id,
    client!.get_property('$device_id') as string,
  ]) {
    expect(text).toBeTruthy();
    expect(routine).not.toContain(text);
  }
  const { $session_id, $device_id } = events.find(({ event }) => event === 'search_opened')!
    .properties as Record<string, string>;
  const support = JSON.stringify(conversationRequests());
  expect($session_id && $device_id).toBeTruthy();
  expect(support).not.toContain($session_id);
  expect(support).not.toContain($device_id);

  captureSession.follow({ analytics: false, replay: false }, member);
  expect(localStorage.getItem('ph_conv_phc_test')).not.toBeNull();

  const late = loadSupport(reporter);
  stopSupport();
  expect(await late).toBeNull();
  await waitFor(() => expect(client!.get_distinct_id()).not.toBe(accountId));
  expect(client!.config).not.toHaveProperty('identity_hash');
  expect(hasConversation()).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(storedKeys()).not.toContain('ph_conv_phc_test');
});
