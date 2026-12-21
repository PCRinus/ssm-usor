import type { CaptureResult, PostHog, PostHogConfig } from 'posthog-js';

import type { CapturePurpose } from './capture';
import { personEvent, privateEvent, replayRequestTemplate } from './private-event';

export type AllowedCapture = Record<CapturePurpose, boolean>;

type Properties = Record<string, string | undefined>;

export interface CaptureSubject {
  accountId: string;
  // Another participation of the account starts a session of its own, under the same person.
  participationId?: string;
  // What PostHog finds the person by, sent with either choice.
  person: Properties;
  // Further person properties, sent only with analytics.
  profile?: Properties;
  group?: { type: string; key: string; properties: Properties };
  // Sent with every analytics event.
  properties?: Properties;
}

interface CaptureSessionOptions {
  token: string | undefined;
  recording: NonNullable<PostHogConfig['session_recording']>;
}

const nothing: AllowedCapture = { analytics: false, replay: false };

export const postHogHosts = {
  // PostHog's managed proxy on our domain: Firefox's tracking protection blocks PostHog's own hosts.
  api_host: 'https://e.ssmusor.ro',
  ui_host: 'https://eu.posthog.com',
  defaults: '2026-05-30',
} as const;

// The project can switch each of these on from its settings, unless the client refuses.
export const withoutProjectExtras = {
  advanced_disable_feature_flags: true,
  capture_dead_clicks: false,
  // Heatmaps collect coordinates independently of replay, even on blocked answer inputs.
  capture_heatmaps: false,
  capture_pageleave: false,
  capture_pageview: false,
  disable_product_tours: true,
  disable_surveys: true,
  enable_recording_console_log: false,
  // What the client has no option to refuse, console logs among them, arrives as a script fetched
  // from /static/ once the project switches it on, and its requests pass no before_send. Every
  // script in use is imported, so none is fetched.
  disable_external_dependency_loading: true,
} as const;

// Identity is not a purpose of its own: it goes with either.
type Grant = CapturePurpose | 'identity';

const grantOf = (batchKey: string | undefined): Grant =>
  batchKey === 'recordings' ? 'replay' : batchKey === 'identity' ? 'identity' : 'analytics';

async function loadSdk() {
  const [{ default: posthog }] = await Promise.all([
    import('posthog-js'),
    // Content blockers refuse the scripts PostHog would fetch from /static/, and the SDK fetches
    // none whose code is already defined.
    import('posthog-js/dist/posthog-recorder'),
    import('posthog-js/dist/exception-autocapture'),
    import('posthog-js/dist/web-vitals-with-attribution'),
  ]);
  return posthog;
}

function clearStored(token: string) {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      const storage = window[name];
      for (const key of Object.keys(storage)) {
        // The support chat keeps its own conversation, which no choice covers.
        if (key.includes(token) && !key.startsWith('ph_conv_')) storage.removeItem(key);
      }
    } catch {
      // Nothing was stored where storage is refused.
    }
  }
}

export function createCaptureSession({ token, recording }: CaptureSessionOptions) {
  let allowed = nothing;
  let subject: CaptureSubject | null = null;
  // Whose session PostHog's ids belong to, account and participation, which a reloaded page reads
  // from the tab's storage. The SDK keeps only the account there.
  let runningAs: string | null = null;
  const scopeKey = `capture-scope-${token}`;
  let identified: string | null = null;
  let client: PostHog | null = null;
  let loading = false;
  let running = nothing;
  let lastPage: string | null = null;
  let webVitals = false;
  // A failed request waits up to 45 minutes for its retry, and the SDK offers no way to take it
  // back. Each request carries the grant it was made under, so one that outlived a withdrawal or
  // a change of person is refused on its way out, even after the choice is granted again.
  const grant: Record<Grant, number> = { analytics: 0, replay: 0, identity: 0 };

  const anyAllowed = () => allowed.analytics || allowed.replay;

  const permits = (purpose: Grant) => (purpose === 'identity' ? anyAllowed() : allowed[purpose]);

  // PostHog looks up the city and coordinates of the IP address as an event arrives, before its
  // "Discard client IP data" setting drops the address, unless the event asks it not to.
  function beforeSend(event: CaptureResult | null): CaptureResult | null {
    const kept = privateCopy(event);
    return kept && { ...kept, properties: { ...kept.properties, $geoip_disable: true } };
  }

  function privateCopy(event: CaptureResult | null) {
    // Whatever the SDK captures before the session runs as the account belongs to no one who
    // allowed it.
    if (!event || !subject || event.properties.distinct_id !== subject.accountId) return null;
    if (event.event === '$snapshot') return allowed.replay ? privateEvent(event) : null;
    if (event.event === '$set') return anyAllowed() ? personEvent(event, personKeys()) : null;
    if (!allowed.analytics || (event.event === '$web_vitals' && !webVitals)) return null;
    return privateEvent(event, Object.keys(subject.properties ?? {}));
  }

  function configFor({ analytics, replay }: AllowedCapture) {
    return {
      autocapture: analytics && { dom_event_allowlist: ['click', 'submit'] },
      capture_exceptions: {
        capture_unhandled_errors: analytics,
        capture_unhandled_rejections: analytics,
        capture_console_errors: false,
      },
      capture_performance: { web_vitals: analytics && webVitals, network_timing: replay },
      disable_session_recording: !replay,
      opt_out_capturing_by_default: !analytics && !replay,
    } satisfies Partial<PostHogConfig>;
  }

  const personOf = ({ person, profile }: CaptureSubject) =>
    allowed.analytics ? { ...person, ...profile } : person;

  const personKeys = () => (subject ? Object.keys(personOf(subject)) : []);

  // `group` sends its properties again on every call, and they leave only with analytics.
  function identify(posthog: PostHog, current: CaptureSubject) {
    const { accountId, group, properties } = current;
    const person = personOf(current);
    const key = JSON.stringify([accountId, person, group, properties, allowed.analytics]);
    if (key === identified) return;
    identified = key;
    posthog.identify(accountId, person);
    if (properties) posthog.register(properties);
    if (group) posthog.group(group.type, group.key, group.properties);
  }

  function start(posthog: PostHog, current: CaptureSubject) {
    const scope = `${current.accountId}/${current.participationId ?? ''}`;
    if (runningAs !== scope) {
      // A plain reset keeps the device id, which would join two accounts on one device. Identified
      // from the start, the person has no anonymous id to merge, and identify sends only a $set.
      posthog.reset({
        resetDeviceID: true,
        bootstrap: { distinctID: current.accountId, isIdentifiedID: true },
      });
      runningAs = scope;
      identified = null;
      try {
        sessionStorage.setItem(scopeKey, scope);
      } catch {
        // Where storage is refused, a reloaded page starts a session of its own.
      }
    }
    const before = running;
    if (before.analytics && !allowed.analytics) grant.analytics += 1;
    if (before.replay && !allowed.replay) grant.replay += 1;
    running = allowed;
    posthog.set_config(configFor(allowed));
    identify(posthog, current);
    if (allowed.replay && !before.replay) posthog.startSessionRecording(true);
    if (!allowed.analytics) lastPage = null;
    else if (!before.analytics) page(window.location.href);
  }

  // `allowed` is already off here, so what the recorder flushes while stopping goes nowhere.
  function stop(posthog: PostHog) {
    if (!running.analytics && !running.replay) return;
    running = nothing;
    grant.analytics += 1;
    grant.replay += 1;
    grant.identity += 1;
    posthog.set_config(configFor(nothing));
  }

  function forget() {
    lastPage = null;
    runningAs = null;
    identified = null;
    if (token) clearStored(token);
  }

  function init(posthog: PostHog) {
    webVitals = allowed.analytics;
    posthog.init(token!, {
      ...postHogHosts,
      ...withoutProjectExtras,
      ...configFor(allowed),
      // Nothing may be captured before the session runs as the account.
      autocapture: false,
      disable_session_recording: true,
      before_send: beforeSend,
      mask_all_element_attributes: true,
      mask_all_text: true,
      // On localhost the SDK would mark the anonymous visitor a test person before the session runs
      // as the account.
      internal_or_test_user_hostname: null,
      persistence: 'sessionStorage',
      opt_out_persistence_by_default: true,
      // The SDK keeps the address a session began at in the tab's storage. It can drop a search term
      // or a payment secret from it, but not the record ids; those go when an event leaves.
      disable_capture_url_hashes: true,
      mask_personal_data_properties: true,
      custom_personal_data_properties: [
        'q',
        'payment_intent_client_secret',
        'setup_intent_client_secret',
      ],
      save_campaign_params: false,
      save_referrer: false,
      // An event waiting for its batch, or for the browser to compress it, would still leave after
      // a withdrawal.
      request_batching: false,
      disable_compression: true,
      // The support chat runs on a client of its own, so a report never meets this session.
      disable_conversations: true,
      error_tracking: { exception_steps: { enabled: false } },
      session_recording: {
        ...recording,
        // The project can switch canvas recording on, and a canvas holds what no mask reaches.
        captureCanvas: { recordCanvas: false },
        maskCapturedNetworkRequestFn: replayRequestTemplate,
      },
    });
    const capture = posthog.capture.bind(posthog);
    posthog.capture = (name, properties, options) => {
      // A person set with analytics holds more than one set with the recording alone, so it goes
      // with the analytics grant.
      const batchKey =
        options?._batchKey ?? (name === '$set' && !allowed.analytics ? 'identity' : 'events');
      return capture(name, properties, {
        ...options,
        _batchKey: `${batchKey}@${grant[grantOf(batchKey)]}`,
      });
    };
    // Every request the SDK makes passes this check on its way out, failed ones waiting to be
    // retried included. It offers no other way to drop those.
    const { rateLimiter } = posthog;
    const limited = rateLimiter.isServerRateLimited.bind(rateLimiter);
    rateLimiter.isServerRateLimited = (stamped) => {
      const [batchKey, madeUnder] = stamped?.split('@') ?? [];
      if (batchKey === 'remote_config') return !anyAllowed() || limited(batchKey);
      const purpose = grantOf(batchKey);
      if (madeUnder !== undefined && Number(madeUnder) !== grant[purpose]) return true;
      return !permits(purpose) || limited(purpose === 'identity' ? 'events' : batchKey);
    };
    try {
      const scope = sessionStorage.getItem(scopeKey);
      runningAs = scope?.startsWith(`${posthog.get_distinct_id()}/`) ? scope : null;
    } catch {
      runningAs = null;
    }
    return posthog;
  }

  async function load() {
    if (loading || !token) return;
    loading = true;
    try {
      const posthog = await loadSdk();
      // The choice, or the person, may have changed while the code was loading.
      if (!subject || !anyAllowed()) return;
      client = init(posthog);
      start(client, subject);
    } catch {
      // Without its code PostHog stays off; the next change of the choices tries again.
    } finally {
      loading = false;
    }
  }

  // Null while the choices load: nothing runs, and the session continues if they still allow it.
  function follow(next: AllowedCapture | null, nextSubject: CaptureSubject | null) {
    if (!next) {
      allowed = nothing;
      if (client) stop(client);
      return;
    }
    const sameSubject =
      subject?.accountId === nextSubject?.accountId &&
      subject?.participationId === nextSubject?.participationId;
    if (!sameSubject) {
      allowed = nothing;
      if (client) stop(client);
      lastPage = null;
      // Null before the first subject of a page, whose ids may continue a reloaded session.
      if (subject) runningAs = null;
    }
    subject = nextSubject;
    allowed = token && subject && (next.analytics || next.replay) ? { ...next } : nothing;
    if (!allowed.analytics) webVitals = false;

    if (!subject || !anyAllowed()) {
      if (client) stop(client);
      forget();
    } else if (client) start(client, subject);
    else void load();
  }

  function capture(event: string, properties?: Record<string, unknown>) {
    if (running.analytics && allowed.analytics) client?.capture(event, properties);
  }

  function page(href: string) {
    const address = new URL(href, window.location.origin).href;
    if (!running.analytics || address === lastPage) return;
    lastPage = address;
    capture('$pageview', { $current_url: address });
  }

  return { follow, capture, page, stop: () => follow(nothing, null) };
}

export type CaptureSession = ReturnType<typeof createCaptureSession>;
