import { vi } from 'vitest';

import { postHogHosts } from '../session';

export interface Outbound {
  via: 'fetch' | 'beacon' | 'xhr';
  url: string;
  body: string;
}

export interface SentEvent {
  event: string;
  properties: Record<string, unknown>;
}

const remoteConfig = {
  sessionRecording: { endpoint: '/s/', networkPayloadCapture: { capturePerformance: true } },
  capturePerformance: { web_vitals: true, network_timing: true },
  autocapture_opt_out: false,
  autocaptureExceptions: true,
  heatmaps: true,
  captureDeadClicks: true,
  surveys: false,
  hasFeatureFlags: true,
  supportedCompression: ['gzip', 'gzip-js'],
  conversations: { enabled: true, widgetEnabled: true, token: 'conversations-token' },
  logs: { captureConsoleLogs: true },
};

async function gunzip(bytes: Uint8Array<ArrayBuffer>) {
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function readBody(body: unknown): Promise<string> {
  if (body === null || body === undefined) return '';
  let bytes: Uint8Array<ArrayBuffer>;
  if (typeof body === 'string') return body;
  if (body instanceof Blob) {
    bytes = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error ?? new Error('Unreadable body'));
      reader.readAsArrayBuffer(body);
    });
  } else {
    bytes = new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
  }
  return bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzip(bytes) : new TextDecoder().decode(bytes);
}

// The recorder compresses a snapshot's data into text, one byte per character.
async function unpacked(value: unknown): Promise<unknown> {
  if (typeof value === 'string') {
    return value.startsWith('\u001f\u008b')
      ? JSON.parse(await gunzip(Uint8Array.from(value, (byte) => byte.charCodeAt(0))))
      : value;
  }
  if (Array.isArray(value)) return Promise.all(value.map(unpacked));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      await Promise.all(
        Object.entries(value).map(async ([key, item]) => [key, await unpacked(item)])
      )
    );
  }
  return value;
}

// Everything the page sends, over each way the SDK knows, with a PostHog project that has every
// product switched on.
export function watchOutbound() {
  const sent: Outbound[] = [];
  const pending: Promise<void>[] = [];
  let respond = (url: string): Response =>
    Response.json(url.includes('/array/') ? remoteConfig : {});

  function note(via: Outbound['via'], url: string, body: unknown) {
    const entry = { via, url, body: '' };
    sent.push(entry);
    pending.push(readBody(body).then((text) => void (entry.body = text)));
  }

  const pageFetch = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.startsWith(postHogHosts.api_host)) return pageFetch(input, init);
      note('fetch', url, init?.body);
      return respond(url);
    })
  );
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value(url: string, body: unknown) {
      note('beacon', url, body);
      return true;
    },
  });
  vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation((body) => note('xhr', '', body));

  return {
    sent,
    respondWith(next: typeof respond) {
      respond = next;
    },
    urls: () => sent.map(({ url }) => new URL(url, window.location.href).pathname),
    async events(): Promise<SentEvent[]> {
      await Promise.all(pending);
      const parsed = await Promise.all(
        sent
          .filter(({ url, body }) => /\/(e|s)\/(\?|$)/.test(url) && body)
          .map(async ({ body }) => unpacked(JSON.parse(body)))
      );
      return parsed.flatMap((body) => {
        const { batch } = body as { batch?: SentEvent[] };
        return batch ?? (body as SentEvent | SentEvent[]);
      });
    },
  };
}
