import { describe, expect, it } from 'vitest';

import { createReader, NeedsRelay, relaysFromEnv } from './reader';

type Call = { url: string; init: RequestInit };

function recording(status = 200) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response('<html></html>', { status });
  }) as typeof fetch;
  return { calls, fetcher };
}

const headersOf = (call: Call) => new Headers(call.init.headers);

const token = {
  LEGISLATION_RELAY_CLIENT_ID: 'id',
  LEGISLATION_RELAY_CLIENT_SECRET: 'secret',
};

describe('relaysFromEnv', () => {
  it('gives each relayed host its own relay, with the Access token', () => {
    const relays = relaysFromEnv({
      ...token,
      NEWS_RELAY_MMUNCII_ORIGIN: 'https://mmuncii-relay.home-server.me/',
    });
    expect(relays).toEqual({
      'mmuncii.gov.ro': {
        origin: 'https://mmuncii-relay.home-server.me',
        headers: { 'CF-Access-Client-Id': 'id', 'CF-Access-Client-Secret': 'secret' },
      },
    });
  });

  it.each(['http://relay.home-server.me', 'https://mmuncii.gov.ro'])(
    'refuses %s as a relay, since the Access token would travel there',
    (origin) => {
      expect(() => relaysFromEnv({ ...token, NEWS_RELAY_MMUNCII_ORIGIN: origin })).toThrow(
        /must be an https address/
      );
    }
  );

  it('has no relay while no origin is set, even with the token', () => {
    expect(relaysFromEnv(token)).toEqual({});
  });
});

describe('createReader', () => {
  it('reads other hosts directly with a browser user agent and no token', async () => {
    const { calls, fetcher } = recording();
    const relays = relaysFromEnv({
      ...token,
      NEWS_RELAY_CDEP_ORIGIN: 'https://cdep-relay.example',
    });
    await createReader({ relays, fetcher })('https://igsu.ro/comunicate-de-presa');
    expect(calls[0]!.url).toBe('https://igsu.ro/comunicate-de-presa');
    expect(headersOf(calls[0]!).get('User-Agent')).toMatch(/^Mozilla\//);
    expect(headersOf(calls[0]!).has('CF-Access-Client-Secret')).toBe(false);
    expect(calls[0]!.init.redirect).toBe('follow');
  });

  it('sends a relayed host through its relay, keeping the path and refusing redirects', async () => {
    const { calls, fetcher } = recording();
    const relays = relaysFromEnv({
      ...token,
      NEWS_RELAY_CDEP_ORIGIN: 'https://cdep-relay.example',
    });
    await createReader({ relays, fetcher })(
      'https://www.cdep.ro/ords/pls/proiecte/upl_pck2015.lista?anp=2026'
    );
    expect(calls[0]!.url).toBe(
      'https://cdep-relay.example/ords/pls/proiecte/upl_pck2015.lista?anp=2026'
    );
    expect(headersOf(calls[0]!).get('CF-Access-Client-Id')).toBe('id');
    expect(calls[0]!.init.redirect).toBe('manual');
  });

  it('skips a relayed host without its relay, unless told to read it directly', async () => {
    const { calls, fetcher } = recording();
    await expect(
      createReader({ fetcher })('https://mmuncii.gov.ro/transparenta-decizionala/')
    ).rejects.toBeInstanceOf(NeedsRelay);
    expect(calls).toHaveLength(0);
    await createReader({ fetcher, direct: true })(
      'https://mmuncii.gov.ro/transparenta-decizionala/'
    );
    expect(calls[0]!.url).toBe('https://mmuncii.gov.ro/transparenta-decizionala/');
  });

  it('fails on any answer but 200, naming the relay', async () => {
    const { fetcher } = recording(302);
    const relays = relaysFromEnv({
      ...token,
      NEWS_RELAY_CDEP_ORIGIN: 'https://cdep-relay.example',
    });
    await expect(createReader({ relays, fetcher })('https://www.cdep.ro/x')).rejects.toThrow(
      'https://www.cdep.ro/x answered 302 through the relay.'
    );
  });
});

describe('createReader pauses', () => {
  it('keeps the pause between two reads of one site and none between sites', async () => {
    const times: Record<string, number[]> = {};
    const fetcher = (async (url: string) => {
      (times[new URL(url).host] ??= []).push(Date.now());
      return new Response('x');
    }) as typeof fetch;
    const read = createReader({ fetcher, pauseMs: 80 });
    await Promise.all([
      read('https://igsu.ro/a'),
      read('https://igsu.ro/b'),
      read('https://senat.ro/c'),
    ]);
    expect(times['igsu.ro']![1]! - times['igsu.ro']![0]!).toBeGreaterThanOrEqual(70);
    expect(Math.abs(times['senat.ro']![0]! - times['igsu.ro']![0]!)).toBeLessThan(50);
  });
});
