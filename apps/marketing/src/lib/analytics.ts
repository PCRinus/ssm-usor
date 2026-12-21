import { uncapitalized } from '@ssm-usor/contracts/romanian';
import type { PostHog } from 'posthog-js';

import { readCookieAnswer } from './cookieAnswer';
import { startCookieCard } from './cookieCard';

type Properties = Record<string, string | number | boolean>;

const token = import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
const siteHost = new URL(import.meta.env.SITE).hostname;
const preferenceKey = 'ssmusor-analytics';
// Everything PostHog stores is named after this, not after the project's token: the app and the
// portal use the same project, and a visitor of the site must not become one of their accounts.
const storageName = 'ssmusor-site';
const consentName = `${storageName}-consent`;

let client: PostHog | undefined;
let stopped = false;
let accepted = false;
const pending: Array<[string, Properties]> = [];

export function track(event: string, properties: Properties = {}) {
  if (stopped) return;
  if (client) client.capture(event, properties, { send_instantly: true });
  else pending.push([event, properties]);
}

// Without cookies PostHog has nothing to filter the owner's own visits on, so the site keeps
// the choice itself: `?analytics=off`, `?analytics=on` (a local build with a token), `?analytics=auto`.
function preference(): 'on' | 'off' | undefined {
  try {
    const wanted = new URLSearchParams(location.search).get('analytics');
    if (wanted === 'on' || wanted === 'off') localStorage.setItem(preferenceKey, wanted);
    else if (wanted === 'auto') localStorage.removeItem(preferenceKey);
    const stored = localStorage.getItem(preferenceKey);
    return stored === 'on' || stored === 'off' ? stored : undefined;
  } catch {
    return undefined;
  }
}

function enabled(): boolean {
  if (!token) return false;
  const choice = preference();
  if (choice) return choice === 'on';
  return location.hostname === siteHost;
}

function forgetVisitor() {
  try {
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) {
        if (key.includes(storageName)) storage.removeItem(key);
      }
    }
  } catch {
    // Storage is blocked, so there is nothing to remove.
  }
}

function applyAnswer(answer: boolean) {
  if (!client) return;
  // A repeated no still counts: another tab may have said yes in the meantime.
  if (answer && accepted) return;
  accepted = answer;
  if (answer) {
    client.opt_in_capturing();
    client.set_config(withAnswer(true));
  } else {
    client.set_config(withAnswer(false));
    client.opt_out_capturing();
    forgetVisitor();
  }
}

// A no given in one tab erases what the others share with it, and they would store it again.
function followOtherTabs() {
  const check = () => {
    try {
      if (accepted && localStorage.getItem(consentName) !== '1') applyAnswer(false);
    } catch {
      // Storage is blocked, so the tabs share nothing.
    }
  };
  window.addEventListener('storage', check);
  // A page kept for the back button gets no storage events.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) check();
  });
}

// No answer counts as a no: PostHog then keeps no identity and stores nothing.
function withAnswer(answer: boolean) {
  return { opt_out_capturing_by_default: !answer, capture_heatmaps: answer };
}

async function load() {
  try {
    const [{ default: posthog }] = await Promise.all([
      import('posthog-js'),
      // Content blockers refuse scripts PostHog fetches from /static/ on the proxy host.
      import('posthog-js/dist/web-vitals-with-attribution'),
    ]);
    accepted = (await readCookieAnswer().catch(() => undefined)) === true;
    if (!accepted) forgetVisitor();
    posthog.init(token!, {
      // PostHog's managed proxy on our domain, as in the app: Firefox's tracking protection
      // blocks PostHog's own hosts.
      api_host: 'https://e.ssmusor.ro',
      ui_host: 'https://eu.posthog.com',
      defaults: '2026-05-30',
      // The project setting "Cookieless server hash mode" must be on, or the events of everyone
      // who has not accepted are dropped.
      cookieless_mode: 'on_reject',
      ...withAnswer(accepted),
      loaded: () => {
        if (accepted) posthog.opt_in_capturing({ captureEventName: false });
      },
      persistence: 'localStorage',
      persistence_name: storageName,
      consent_persistence_name: consentName,
      cross_subdomain_cookie: false,
      // Without it PostHog's servers add the city, looked up from the IP address, to the events of
      // everyone who has accepted.
      before_send: (event) =>
        event && { ...event, properties: { ...event.properties, $geoip_disable: true } },
      person_profiles: 'never',
      autocapture: false,
      rageclick: false,
      capture_pageview: true,
      capture_pageleave: true,
      capture_performance: { web_vitals: true, network_timing: false },
      capture_exceptions: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
    });
    client = posthog;
    followOtherTabs();
    for (const [event, properties] of pending.splice(0)) track(event, properties);
  } catch {
    stopped = true;
    pending.length = 0;
  }
}

function properties(element: HTMLElement): Properties {
  const result: Properties = {};
  for (const [key, value] of Object.entries(element.dataset)) {
    if (key.startsWith('trackProp') && value !== undefined) {
      const name = key.slice('trackProp'.length);
      result[uncapitalized(name)] = value;
    }
  }
  return result;
}

function watchPage() {
  for (const element of document.querySelectorAll<HTMLElement>('[data-track-view]')) {
    track(element.dataset.trackView!, properties(element));
  }

  document.addEventListener('click', (event) => {
    const element = (event.target as Element).closest<HTMLElement>('[data-track]');
    if (element) track(element.dataset.track!, properties(element));
  });

  document.addEventListener(
    'toggle',
    (event) => {
      const details = event.target;
      if (!(details instanceof HTMLDetailsElement) || !details.open) return;
      const question = details.querySelector('summary')?.textContent?.trim();
      if (question) track('faq_opened', { question });
    },
    true
  );

  const sections = document.querySelectorAll<HTMLElement>('main section[id]');
  if (sections.length === 0 || !('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        track('section_viewed', { section: entry.target.id });
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.35 }
  );
  sections.forEach((section) => observer.observe(section));
}

// After load and idle so the bundles never compete with LCP fonts or hero images, with a
// bounded fallback so slow subresources do not drop short visits.
function whenIdle(run: () => void) {
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    run();
  };
  const schedule = () => {
    if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 1500 });
    else setTimeout(start, 300);
  };
  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
    setTimeout(start, 2500);
  }
}

export function startAnalytics() {
  const counting = enabled();
  whenIdle(() => startCookieCard({ ask: counting, onAnswer: applyAnswer }));
  if (!counting) {
    stopped = true;
    return;
  }
  watchPage();
  whenIdle(() => void load());
}
