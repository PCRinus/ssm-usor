import { postHogHosts, withoutProjectExtras } from '@ssm-usor/observability';
import type { PostHog } from 'posthog-js';

import type { SupportIdentity } from '@/api/generated/api';

import { projectToken } from './project-token';

export interface Reporter {
  name: string | undefined;
  email: string | undefined;
  identity: () => Promise<SupportIdentity>;
}

const conversationKey = `ph_conv_${projectToken}`;

let loading: Promise<PostHog> | null = null;
let reporters = 0;

async function load(token: string) {
  const [{ default: posthog }] = await Promise.all([
    import('posthog-js'),
    import('posthog-js/dist/conversations'),
  ]);
  // A client of its own: the chat sends the session id and the recording's address of the client it
  // runs on, next to the reporter's name (ADR 056). This one stays opted out and never records, so
  // a report carries only the reporter, what they wrote and the page they wrote it on.
  return posthog.init(
    token,
    {
      ...postHogHosts,
      ...withoutProjectExtras,
      autocapture: false,
      before_send: () => null,
      capture_exceptions: false,
      capture_performance: false,
      disable_session_recording: true,
      opt_out_capturing_by_default: true,
      persistence: 'memory',
      persistence_name: 'support',
    },
    'support'
  );
}

// Null where the chat cannot open, so the caller offers our email address instead.
export async function loadSupport(reporter: Reporter): Promise<PostHog | null> {
  if (!projectToken) return null;
  const turn = reporters;
  const { distinctId, hash } = await reporter.identity();
  loading ??= load(projectToken).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  const client = await loading;
  for (let attempt = 0; attempt < 30 && !client.conversations.isAvailable(); attempt++) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  // The member may have signed out meanwhile.
  if (turn !== reporters || !client.conversations.isAvailable()) return null;
  client.identify(distinctId, { name: reporter.name, email: reporter.email });
  client.setIdentity(distinctId, hash);
  return client;
}

export function hasConversation() {
  try {
    const stored = JSON.parse(localStorage.getItem(conversationKey) ?? '{}') as {
      ticketId?: string;
    };
    return Boolean(stored.ticketId);
  } catch {
    return false;
  }
}

function forgetConversation() {
  try {
    localStorage.removeItem(conversationKey);
  } catch {
    // Nothing was stored where storage is refused.
  }
}

export function stopSupport() {
  reporters++;
  void loading
    ?.then((client) => {
      client.conversations.hide();
      client.clearIdentity();
      client.reset(true);
      // The reset starts a widget session of its own and stores it.
      forgetConversation();
    })
    .catch(() => {});
  forgetConversation();
}

export async function openSupportChat(client: PostHog): Promise<boolean> {
  client.conversations.show();

  // PostHog's public show() renders the widget in its saved open/closed state. Its closed
  // launcher is hidden because the app's sidebar is the entry point, so activate that button.
  return new Promise<boolean>((resolve) => {
    function openWhenRendered() {
      const container = document.getElementById('ph-conversations-widget-container');
      const launcher = container?.querySelector<HTMLButtonElement>(
        'button[aria-label^="Open chat"]'
      );
      if (launcher) {
        launcher.click();
        return true;
      }
      return Boolean(container?.querySelector('button[aria-label="Close"]'));
    }

    if (openWhenRendered()) return resolve(true);
    const timeout = window.setTimeout(() => {
      observer.disconnect();
      resolve(false);
    }, 2_000);
    const observer = new MutationObserver(() => {
      if (!openWhenRendered()) return;
      observer.disconnect();
      clearTimeout(timeout);
      resolve(true);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
}
