import { portalOptionsFromEnv } from '@ssm-usor/legislation-check';

// These refuse GitHub's runners or time out there (measured 2 December 2026), so a runner reads
// them through a relay on a home network, as the law portal is read (ADR 047).
export const relayedHosts = {
  'mmuncii.gov.ro': 'NEWS_RELAY_MMUNCII_ORIGIN',
  'www.cdep.ro': 'NEWS_RELAY_CDEP_ORIGIN',
} as const;

export type RelayedHost = keyof typeof relayedHosts;

export type Relay = { origin: string; headers: Record<string, string> };

export type RelayEnv = Partial<Record<(typeof relayedHosts)[RelayedHost], string>> & {
  LEGISLATION_RELAY_CLIENT_ID?: string;
  LEGISLATION_RELAY_CLIENT_SECRET?: string;
};

export function relaysFromEnv(env: RelayEnv): Partial<Record<RelayedHost, Relay>> {
  const relays: Partial<Record<RelayedHost, Relay>> = {};
  for (const [host, variable] of Object.entries(relayedHosts) as [RelayedHost, string][]) {
    const origin = env[variable as keyof RelayEnv]?.trim();
    if (!origin) continue;
    const options = portalOptionsFromEnv({
      LEGISLATION_RELAY_ORIGIN: origin,
      LEGISLATION_RELAY_CLIENT_ID: env.LEGISLATION_RELAY_CLIENT_ID,
      LEGISLATION_RELAY_CLIENT_SECRET: env.LEGISLATION_RELAY_CLIENT_SECRET,
    });
    const relayOrigin = new URL(origin);
    // The Access token goes to this origin on every read: never in clear text, never to the site
    // the relay stands in for.
    if (relayOrigin.protocol !== 'https:' || relayOrigin.host === host) {
      throw new Error(`${variable} must be an https address other than ${host} itself.`);
    }
    relays[host] = { origin: relayOrigin.origin, headers: options.headers ?? {} };
  }
  return relays;
}

export class NeedsRelay extends Error {
  constructor(readonly host: RelayedHost) {
    super(`${host} is read through a relay, and ${relayedHosts[host]} is not set.`);
  }
}

export type Reader = (url: string, init?: RequestInit) => Promise<string>;

// Which sources answer a runner was measured with a browser's user agent (ADR 047).
export const browserUserAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export function createReader({
  relays = {},
  direct = false,
  fetcher = fetch,
  timeoutMs = 30_000,
  pauseMs = 500,
}: {
  relays?: Partial<Record<RelayedHost, Relay>>;
  // Reads the relayed hosts straight away, from a network they answer (a laptop at home).
  direct?: boolean;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  // The least time between two reads of one site, so that a scan does not hammer a small server.
  pauseMs?: number;
} = {}): Reader {
  const nextFree = new Map<string, number>();
  return async (url, init = {}) => {
    const target = new URL(url);
    const turn = Math.max(Date.now(), nextFree.get(target.host) ?? 0);
    nextFree.set(target.host, turn + pauseMs);
    if (turn > Date.now()) await new Promise((resolve) => setTimeout(resolve, turn - Date.now()));
    const host = target.host as RelayedHost;
    const relay = host in relayedHosts ? relays[host] : undefined;
    if (host in relayedHosts && !relay && !direct) throw new NeedsRelay(host);
    const address = relay ? `${relay.origin}${target.pathname}${target.search}` : url;
    let response: Response;
    try {
      response = await fetcher(address, {
        ...init,
        headers: { 'User-Agent': browserUserAgent, ...relay?.headers, ...init.headers },
        // A redirect followed from the relay would carry the Access token to another host.
        redirect: relay ? 'manual' : 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new Error(
        `${url} could not be fetched: ${error instanceof Error ? error.message : String(error)}`,
        {
          cause: error,
        }
      );
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`${url} answered ${response.status}${relay ? ' through the relay' : ''}.`);
    }
    return response.text();
  };
}
