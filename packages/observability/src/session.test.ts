import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AllowedCapture, CaptureSession, CaptureSubject } from './session';
import { watchOutbound } from './testing/outbound';

const token = 'phc_test';
const both = { analytics: true, replay: true };
const analyticsOnly = { analytics: true, replay: false };
const replayOnly = { analytics: false, replay: true };
const none = { analytics: false, replay: false };
const ana = { accountId: 'aaaaaaaa-0000-4000-8000-000000000001' };
const ion = { accountId: 'bbbbbbbb-0000-4000-8000-000000000002' };
const clientId = 'cccccccc-0000-4000-8000-000000000003';
const personal = [
  ana.accountId,
  ion.accountId,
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

function leave() {
  window.dispatchEvent(new Event('beforeunload'));
  window.dispatchEvent(new Event('pagehide'));
}

const names = async () => new Set((await outbound.events()).map(({ event }) => event));

const storedKeys = () => [...Object.keys(localStorage), ...Object.keys(sessionStorage)];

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
  it('sends events and recordings with both on', async () => {
    await begin(both);
    use();
    await pass();
    expect(await names()).toEqual(
      new Set(['$pageview', '$autocapture', '$exception', 'search_opened', '$snapshot'])
    );
  });

  it('sends no recording with analytics alone', async () => {
    await begin(analyticsOnly);
    use();
    await pass();
    leave();
    await pass();
    expect(await names()).toEqual(
      new Set(['$pageview', '$autocapture', '$exception', 'search_opened'])
    );
    expect(outbound.urls()).not.toContain('/s/');
  });

  it('sends nothing but the recording with replay alone', async () => {
    await begin(replayOnly);
    use();
    await pass();
    leave();
    await pass();
    expect(await names()).toEqual(new Set(['$snapshot']));
    expect(new Set(outbound.urls())).toEqual(new Set([`/array/${token}/config`, '/s/']));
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

  it('stays off without a project token', async () => {
    const { createCaptureSession } = await import('./session');
    session = createCaptureSession({ token: undefined, recording: {} });
    await begin(both);
    use();
    await pass();
    expect(outbound.sent).toEqual([]);
    expect(storedKeys()).toEqual([]);
  });

  it('stays off where the browser has no random ids', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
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

  it('drops the events and keeps the recording', async () => {
    await begin(both);
    const before = (await outbound.events()).length;
    session.follow(replayOnly, ana);
    use();
    await pass();
    const after = (await outbound.events()).slice(before);
    expect(new Set(after.map(({ event }) => event))).toEqual(new Set(['$snapshot']));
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
    session.follow(null, null);
    const sent = outbound.sent.length;
    use();
    leave();
    await pass();
    expect(outbound.sent).toHaveLength(sent);
    expect(storedKeys()).toContain('capture-pseudonym');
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
    expect((await outbound.events()).map(({ event }) => event)).toEqual(['$pageview']);
    use();
    await pass();
    expect(await names()).toContain('$snapshot');
  });

  it('starts again after a withdrawal, as a session of its own', async () => {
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
      new Set(['$pageview', '$autocapture', '$exception', 'search_opened', '$snapshot'])
    );
    expectUnrelated(first, second);
  });

  it('adds events to a recording that runs already', async () => {
    await begin(replayOnly);
    use();
    session.follow(both, ana);
    use();
    await pass();
    const events = await outbound.events();
    expect(events.filter(({ event }) => event === '$pageview')).toHaveLength(1);
    expect(events.filter(({ event }) => event === '$autocapture')).toHaveLength(1);
  });
});

type Events = Awaited<ReturnType<typeof outbound.events>>;

function idsOf(events: Events) {
  return new Set(
    events.flatMap(({ properties }) =>
      ['distinct_id', '$device_id', '$session_id', '$window_id']
        .map((key) => properties[key])
        .filter(Boolean)
    )
  );
}

function expectUnrelated(first: Events, second: Events) {
  expect(idsOf(first).size).toBeGreaterThan(2);
  expect(idsOf(second).size).toBeGreaterThan(2);
  expect([...idsOf(first)].filter((id) => idsOf(second).has(id))).toEqual([]);
}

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
    expectUnrelated(firstEvents, (await outbound.events()).slice(firstEvents.length));
  });

  it('continues after a reload of the page', async () => {
    await begin(both);
    use();
    await pass();
    const first = await outbound.events();
    await loadPage();
    // What the page knows until the choices are read.
    session.follow(null, null);
    await begin(both);
    use();
    await pass();
    const ids = (events: Events) => new Set(events.map(({ properties }) => properties.distinct_id));
    const second = (await outbound.events()).slice(first.length);
    expect(ids(second)).toEqual(ids(first));
    expect(ids(first).size).toBe(1);
  });
});

describe('what an event and a recording carry', () => {
  it('holds no identity and no record id', async () => {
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

    const payload = JSON.stringify([events, outbound.sent.map(({ url }) => url)]);
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    for (const text of personal) {
      expect(payload).not.toContain(text);
      expect(decodeURIComponent(payload.replaceAll('%', '%25'))).not.toContain(text);
    }
    for (const text of [ana.accountId, 'pop+ana', 'pop-ana', 'pop ana']) {
      expect(stored).not.toContain(text);
    }
    for (const { properties } of events) {
      expect(properties).not.toHaveProperty('$groups');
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
