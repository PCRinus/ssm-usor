import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AllowedCapture, CaptureSession, CaptureSubject } from './session';
import { watchOutbound } from './testing/outbound';

const token = 'phc_test';
const both = { analytics: true, replay: true };
const analyticsOnly = { analytics: true, replay: false };
const replayOnly = { analytics: false, replay: true };
const none = { analytics: false, replay: false };
const ana: CaptureSubject = {
  accountId: 'aaaaaaaa-0000-4000-8000-000000000001',
  person: { name: 'Ana Ionescu', email: 'ana.ionescu@example.ro' },
  profile: { role: 'owner', organization_id: 'dddddddd-0000-4000-8000-000000000004' },
  group: {
    type: 'organization',
    key: 'dddddddd-0000-4000-8000-000000000004',
    properties: { name: 'Protect Ana' },
  },
  properties: { participant_kind: 'employee' },
};
const ion: CaptureSubject = {
  accountId: 'bbbbbbbb-0000-4000-8000-000000000002',
  person: { name: 'Ion Vasile', email: 'ion.vasile@example.ro' },
  profile: { role: 'specialist', organization_id: 'eeeeeeee-0000-4000-8000-000000000005' },
  group: {
    type: 'organization',
    key: 'eeeeeeee-0000-4000-8000-000000000005',
    properties: { name: 'Vasile Construct' },
  },
};
const identityOf = ({ accountId, person, group }: CaptureSubject) => [
  accountId,
  person.name!,
  person.email!,
  group!.key,
  group!.properties.name!,
];
const clientId = 'cccccccc-0000-4000-8000-000000000003';
const personal = [
  clientId,
  'Pop Ana',
  'pop-ana',
  'ana@example.ro',
  '0722 123 456',
  '0722123456',
  'Mobilă Bună',
  'mobila-buna',
];

let outbound: ReturnType<typeof watchOutbound>;
let session: CaptureSession;

const keepQuiet = (event: Event) => event.preventDefault();

const realTimeout = setTimeout;

// Fake timers pass in steps, with room between them for the compression the recorder awaits. It
// runs off the main thread, so on a busy machine a turn of the loop is not enough: it needs time.
async function pass(milliseconds = 10_000) {
  for (let spent = 0; spent < milliseconds; spent += 500) {
    await vi.advanceTimersByTimeAsync(500);
    await new Promise((resolve) => realTimeout(resolve, 5));
  }
}

async function loadPage() {
  vi.resetModules();
  delete (window as { __PosthogExtensions__?: unknown }).__PosthogExtensions__;
  const [{ createCaptureSession }, { replayPrivacy }] = await Promise.all([
    import('./session'),
    import('./replay'),
  ]);
  session = createCaptureSession({
    token,
    recording: { ...replayPrivacy(), maskTextFn: (text) => text.replace(/\S/g, '*') },
  });
}

async function begin(allowed: AllowedCapture, subject: CaptureSubject = ana) {
  session.follow(allowed, subject);
  await vi.dynamicImportSettled();
  await pass(1_000);
}

function use() {
  const button = document.createElement('button');
  button.textContent = 'Pop Ana';
  button.title = 'Mobilă Bună, 0722 123 456';
  document.body.append(button);
  button.click();
  button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
  window.dispatchEvent(
    new ErrorEvent('error', {
      cancelable: true,
      error: new TypeError('Cannot read properties of undefined (reading "Pop Ana")'),
    })
  );
  session.capture('search_opened', { surface: 'header' });
}

// The old page's SDK stays in the test's window, where a reload would have ended it without
// touching the tab's storage.
function reload() {
  const stored = { ...sessionStorage };
  session.follow(null, null);
  sessionStorage.clear();
  for (const [key, value] of Object.entries(stored)) sessionStorage.setItem(key, value);
}

function leave() {
  window.dispatchEvent(new Event('beforeunload'));
  window.dispatchEvent(new Event('pagehide'));
}

const names = async () => new Set((await outbound.events()).map(({ event }) => event));

const storedKeys = () => [...Object.keys(localStorage), ...Object.keys(sessionStorage)];

type Events = Awaited<ReturnType<typeof outbound.events>>;

const identityKeys = new Set([
  'distinct_id',
  '$user_id',
  '$set',
  '$groups',
  '$group_key',
  '$group_set',
  'participant_kind',
]);

const withoutIdentity = (events: Events) =>
  events.map((event) =>
    Object.fromEntries(
      Object.entries({
        ...event,
        properties: Object.fromEntries(
          Object.entries(event.properties).filter(([key]) => !identityKeys.has(key))
        ),
      }).filter(([key]) => key !== '$set')
    )
  );

const personSets = (events: Events) =>
  events.filter(({ event }) => event === '$set').map(({ properties }) => properties.$set);

function expectIdentified(events: Events, subject: CaptureSubject) {
  expect(events.length).toBeGreaterThan(0);
  expect(new Set(events.map(({ properties }) => properties.distinct_id))).toEqual(
    new Set([subject.accountId])
  );
  expect(new Set(events.map(({ properties }) => properties.$geoip_disable))).toEqual(
    new Set([true])
  );
  expect(personSets(events)).toContainEqual(expect.objectContaining(subject.person));
  expect(JSON.stringify(events)).not.toContain('$anon_distinct_id');
}

function idsOf(events: Events, keys = ['$device_id', '$session_id', '$window_id']) {
  return new Set(
    events.flatMap(({ properties }) => keys.map((key) => properties[key]).filter(Boolean))
  );
}

function expectNewSession(first: Events, second: Events) {
  expect(idsOf(first).size).toBeGreaterThan(2);
  expect(idsOf(second).size).toBeGreaterThan(2);
  expect([...idsOf(first)].filter((id) => idsOf(second).has(id))).toEqual([]);
}

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  document.title = 'Pop Ana · SSM Ușor';
  history.replaceState(null, '', `/clienti/${clientId}/angajati?q=pop+ana#pop-ana`);
  window.addEventListener('error', keepQuiet);
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  outbound = watchOutbound();
  await loadPage();
});

afterEach(() => {
  session.stop();
  window.removeEventListener('error', keepQuiet);
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the four combinations', () => {
  it('sends events and recordings under the account with both on', async () => {
    await begin(both);
    use();
    await pass();
    expect(await names()).toEqual(
      new Set([
        '$set',
        '$groupidentify',
        '$pageview',
        '$autocapture',
        '$exception',
        'search_opened',
        '$snapshot',
      ])
    );
    const events = await outbound.events();
    expectIdentified(events, ana);
    expect(personSets(events)).toEqual([{ ...ana.person, ...ana.profile }]);
  });

  it('sends no recording with analytics alone', async () => {
    await begin(analyticsOnly);
    use();
    await pass();
    leave();
    await pass();
    expect(await names()).toEqual(
      new Set([
        '$set',
        '$groupidentify',
        '$pageview',
        '$autocapture',
        '$exception',
        'search_opened',
      ])
    );
    expect(outbound.urls()).not.toContain('/s/');
    const events = await outbound.events();
    expectIdentified(events, ana);
    const pageview = events.find(({ event }) => event === '$pageview')!;
    expect(pageview.properties).toMatchObject({
      $groups: { organization: ana.group!.key },
      participant_kind: 'employee',
    });
    expect(events.find(({ event }) => event === '$groupidentify')!.properties).toMatchObject({
      $group_type: 'organization',
      $group_key: ana.group!.key,
      $group_set: ana.group!.properties,
    });
  });

  it('sends the recording and only the person it belongs to with replay alone', async () => {
    await begin(replayOnly);
    use();
    await pass();
    leave();
    await pass();
    expect(await names()).toEqual(new Set(['$set', '$snapshot']));
    expect(new Set(outbound.urls())).toEqual(new Set([`/array/${token}/config`, '/e/', '/s/']));
    const events = await outbound.events();
    expectIdentified(events, ana);
    const person = events.filter(({ event }) => event !== '$snapshot');
    expect(person.map((event) => event.properties)).toStrictEqual([
      {
        token,
        distinct_id: ana.accountId,
        $process_person_profile: true,
        $geoip_disable: true,
        $set: ana.person,
      },
    ]);
    expect(JSON.stringify(events)).not.toContain(ana.group!.key);
  });

  it('loads, stores and sends nothing with both off', async () => {
    await begin(none);
    use();
    session.page('/clienti');
    await pass();
    leave();
    expect(outbound.sent).toEqual([]);
    expect(storedKeys()).toEqual([]);
    expect(window).not.toHaveProperty('__PosthogExtensions__');
  });

  it('loads, stores and sends nothing while the choices load', async () => {
    session.follow(null, ana);
    await vi.dynamicImportSettled();
    use();
    session.page('/clienti');
    await pass();
    leave();
    expect(outbound.sent).toEqual([]);
    expect(storedKeys()).toEqual([]);
    expect(window).not.toHaveProperty('__PosthogExtensions__');
  });

  it('stays off without a project token', async () => {
    const { createCaptureSession } = await import('./session');
    session = createCaptureSession({ token: undefined, recording: {} });
    await begin(both);
    use();
    await pass();
    expect(outbound.sent).toEqual([]);
    expect(storedKeys()).toEqual([]);
  });
});

describe('withdrawal', () => {
  it('stops both at once and clears what PostHog stored', async () => {
    localStorage.setItem('ph_conv_phc_test', '{"ticketId":"t"}');
    await begin(both);
    use();
    expect(storedKeys()).toContain('ph_phc_test_window_id');
    const sent = outbound.sent.length;

    session.follow(none, ana);
    expect(storedKeys()).toEqual(['ph_conv_phc_test']);
    use();
    leave();
    await pass();
    expect(outbound.sent).toHaveLength(sent);
    expect(storedKeys()).toEqual(['ph_conv_phc_test']);
  });

  it('drops a recording not sent yet and keeps the events', async () => {
    await begin(both);
    use();
    session.follow(analyticsOnly, ana);
    use();
    leave();
    await pass();
    expect(outbound.urls()).not.toContain('/s/');
    expect((await outbound.events()).filter(({ event }) => event === '$autocapture')).toHaveLength(
      2
    );
  });

  it('drops the events and keeps the recording, under the person alone', async () => {
    await begin(both);
    const before = (await outbound.events()).length;
    session.follow(replayOnly, ana);
    use();
    await pass();
    const after = (await outbound.events()).slice(before);
    expect(new Set(after.map(({ event }) => event))).toEqual(new Set(['$set', '$snapshot']));
    expect(personSets(after)).toEqual([ana.person]);
  });

  it.each([
    ['is retried while allowed', both, true],
    ['is dropped after a withdrawal', none, false],
  ])('a request that failed %s', async (_, next, retried) => {
    await begin(analyticsOnly);
    outbound.respondWith(() => new Response('', { status: 500 }));
    session.capture('search_opened', {});
    await vi.advanceTimersByTimeAsync(10);
    const sent = outbound.sent.length;
    session.follow(next, ana);
    await pass(20_000);
    leave();
    expect(outbound.sent.slice(sent).some(({ url }) => url.includes('retry_count'))).toBe(retried);
    if (!retried) expect(outbound.sent).toHaveLength(sent);
  });

  it.each([
    ['the choice is granted again', ana],
    ['another person takes the tab', ion],
  ])('a request that failed before a withdrawal stays unsent when %s', async (_, next) => {
    await begin(analyticsOnly);
    outbound.respondWith(() => new Response('', { status: 500 }));
    session.capture('search_opened', {});
    await vi.advanceTimersByTimeAsync(10);
    session.follow(none, ana);
    await vi.advanceTimersByTimeAsync(1_000);
    outbound.respondWith(() => Response.json({ status: 1 }));
    const sent = outbound.sent.length;
    session.follow(analyticsOnly, next);
    await pass(60_000);
    leave();
    const after = outbound.sent.slice(sent);
    expect(after.filter(({ url }) => url.includes('retry_count'))).toEqual([]);
    expect(after.some(({ body }) => body.includes('search_opened'))).toBe(false);
    expect(after.some(({ body }) => body.includes('$pageview'))).toBe(true);
  });

  it('never sends the person of a failed request under the next account', async () => {
    await begin(replayOnly);
    outbound.respondWith(() => new Response('', { status: 500 }));
    session.follow(replayOnly, { ...ana, person: { ...ana.person, name: 'Ana Ionescu-Pop' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(outbound.sent.at(-1)!.body).toContain('Ana Ionescu-Pop');
    session.stop();
    await vi.advanceTimersByTimeAsync(1_000);
    outbound.respondWith(() => Response.json({ status: 1 }));
    const sent = outbound.sent.length;
    await begin(replayOnly, ion);
    use();
    await pass(60_000);
    leave();
    const after = JSON.stringify(outbound.sent.slice(sent));
    expect(after).toContain(ion.person.email);
    for (const text of [...identityOf(ana), 'Ana Ionescu-Pop']) expect(after).not.toContain(text);
  });

  it('sends a person set with analytics no more once analytics is withdrawn', async () => {
    await begin(both);
    outbound.respondWith(() => new Response('', { status: 500 }));
    session.follow(both, { ...ana, profile: { ...ana.profile, role: 'specialist' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(outbound.sent.some(({ body }) => body.includes('specialist'))).toBe(true);
    outbound.respondWith(() => Response.json({ status: 1 }));
    const sent = outbound.sent.length;
    const before = (await outbound.events()).length;
    session.follow(replayOnly, ana);
    await pass(60_000);
    leave();
    const after = outbound.sent.slice(sent);
    expect(after.filter(({ url }) => url.includes('retry_count'))).toEqual([]);
    expect(JSON.stringify(after)).not.toContain('specialist');
    expect(personSets((await outbound.events()).slice(before))).toEqual([ana.person]);
  });

  it('fetches no script and sends no console line when the project switches logs on', async () => {
    await begin(both);
    console.warn('Angajatul Pop Ana nu are fișă');
    await pass();
    leave();
    expect(outbound.sent.filter(({ url }) => /\/static\/|\/logs/.test(url))).toEqual([]);
    expect(document.querySelector('script[src*="/static/"]')).toBeNull();
  });

  it('stops while the choices are read again', async () => {
    await begin(both);
    session.follow(null, ana);
    const sent = outbound.sent.length;
    const stored = storedKeys();
    use();
    leave();
    await pass();
    expect(outbound.sent).toHaveLength(sent);
    expect(storedKeys()).toEqual(stored);
  });

  it('holds when it comes while the SDK is loading', async () => {
    session.follow(both, ana);
    session.follow(none, ana);
    await vi.dynamicImportSettled();
    use();
    await pass();
    expect(outbound.sent).toEqual([]);
    expect(storedKeys()).toEqual([]);
  });
});

describe('turning on', () => {
  it('starts without a reload and sends nothing from before', async () => {
    await begin(none);
    use();
    await begin(both);
    expect((await outbound.events()).map(({ event }) => event)).toEqual([
      '$set',
      '$groupidentify',
      '$pageview',
    ]);
    use();
    await pass();
    expect(await names()).toContain('$snapshot');
  });

  it('starts again after a withdrawal, as a session of its own of the same person', async () => {
    await begin(both);
    use();
    await pass();
    const first = await outbound.events();
    session.follow(none, ana);
    session.follow(both, ana);
    use();
    await pass();
    const second = (await outbound.events()).slice(first.length);
    expect(new Set(second.map(({ event }) => event))).toEqual(
      new Set([
        '$set',
        '$groupidentify',
        '$pageview',
        '$autocapture',
        '$exception',
        'search_opened',
        '$snapshot',
      ])
    );
    expectIdentified(second, ana);
    expectNewSession(first, second);
  });

  it('adds events, and the organization, to a recording that runs already', async () => {
    await begin(replayOnly);
    use();
    session.follow(both, ana);
    use();
    await pass();
    const events = await outbound.events();
    expectIdentified(events, ana);
    for (const name of ['$pageview', '$autocapture', '$groupidentify']) {
      expect(events.filter(({ event }) => event === name)).toHaveLength(1);
    }
  });
});

describe('who the session belongs to', () => {
  it.each([
    ['two accounts in sequence, signed out between them', ana, ion, true],
    ['two accounts without a sign-out', ana, ion, false],
    ['the same account after a sign-out', ana, ana, true],
    [
      'two participations of one account',
      { ...ana, participationId: 'one' },
      { ...ana, participationId: 'two' },
      false,
    ],
  ])('keeps apart %s', async (_, first, second, signOut) => {
    await begin(both, first);
    use();
    await pass();
    const firstEvents = await outbound.events();
    if (signOut) session.stop();
    session.follow(both, second);
    use();
    await pass();
    const secondEvents = (await outbound.events()).slice(firstEvents.length);
    expectIdentified(firstEvents, first);
    expectIdentified(secondEvents, second);
    expectNewSession(firstEvents, secondEvents);
    if (first.accountId !== second.accountId) {
      const sent = JSON.stringify(secondEvents);
      for (const text of identityOf(first)) expect(sent).not.toContain(text);
    }
  });

  it('continues after a reload of the page, and names the person again', async () => {
    await begin(both);
    use();
    await pass();
    const first = await outbound.events();
    reload();
    await loadPage();
    // What the page knows until the choices are read.
    session.follow(null, null);
    await begin(both);
    use();
    await pass();
    const second = (await outbound.events()).slice(first.length);
    expectIdentified(second, ana);
    expect(idsOf(second, ['$device_id', '$session_id'])).toEqual(
      idsOf(first, ['$device_id', '$session_id'])
    );
  });

  it('starts apart after a reload into another participation of the account', async () => {
    await begin(both, { ...ana, participationId: 'one' });
    use();
    await pass();
    const first = await outbound.events();
    reload();
    await loadPage();
    session.follow(null, null);
    const { group, properties, ...chooser } = ana;
    await begin(both, { ...chooser, participationId: 'two' });
    use();
    await pass();
    const second = (await outbound.events()).slice(first.length);
    expectNewSession(first, second);
    const sent = JSON.stringify(second);
    for (const text of [group!.properties.name!, properties!.participant_kind!, '$groups']) {
      expect(JSON.stringify(first)).toContain(text);
      expect(sent).not.toContain(text);
    }
  });

  it('starts apart after a reload signed in as another account', async () => {
    await begin(both);
    use();
    await pass();
    const first = await outbound.events();
    reload();
    await loadPage();
    session.follow(null, null);
    await begin(both, ion);
    use();
    await pass();
    const second = (await outbound.events()).slice(first.length);
    expectIdentified(second, ion);
    expectNewSession(first, second);
    const sent = JSON.stringify(second);
    for (const text of identityOf(ana)) expect(sent).not.toContain(text);
  });
});

describe('what an event and a recording carry', () => {
  it('names the account only where PostHog looks for it, and holds no record id', async () => {
    await begin(both, { ...ana, participationId: clientId });
    use();
    session.page(`/clienti/${clientId}/documente?q=ana@example.ro`);
    await pass();
    const events = await outbound.events();
    const pageviews = events.filter(({ event }) => event === '$pageview');
    expect(pageviews.map(({ properties }) => properties.$current_url)).toEqual([
      `${window.location.origin}/clienti/:id/angajati`,
      `${window.location.origin}/clienti/:id/documente`,
    ]);
    const exception = events.find(({ event }) => event === '$exception')!;
    expect(exception.properties.$exception_list).toMatchObject([
      { type: 'TypeError', value: 'Cannot read properties of undefined (reading "***")' },
    ]);
    const snapshots = events.filter(({ event }) => event === '$snapshot');
    expect(JSON.stringify(snapshots)).toContain('$posthog_config');
    expect(JSON.stringify(snapshots)).toContain('*** ***');
    expect(JSON.stringify(snapshots)).toContain('/clienti/:id/documente');
    expectIdentified(events, ana);

    const payload = JSON.stringify([withoutIdentity(events), outbound.sent.map(({ url }) => url)]);
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    // The recording keeps the SDK's settings, the account it was started under among them.
    const [, ...person] = identityOf(ana);
    for (const text of [...personal, ...person]) {
      expect(payload).not.toContain(text);
      expect(decodeURIComponent(payload.replaceAll('%', '%25'))).not.toContain(text);
    }
    for (const text of ['pop+ana', 'pop-ana', 'pop ana']) {
      expect(stored).not.toContain(text);
    }
    for (const { properties } of events) {
      expect(properties).not.toHaveProperty('title');
    }
  });

  it('sends one page view per page', async () => {
    await begin(analyticsOnly);
    session.page(window.location.href);
    session.page('/clienti');
    session.page('/clienti');
    await pass();
    const events = await outbound.events();
    expect(events.filter(({ event }) => event === '$pageview')).toHaveLength(2);
  });
});
