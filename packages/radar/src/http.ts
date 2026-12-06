import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Servers behind bot filters refuse a script's default agent.
export const userAgent = 'curl/8.7.1';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface HttpClient {
  json(url: string, init?: { method?: 'GET' | 'POST'; body?: string }): Promise<unknown>;
  download(url: string, path: string): Promise<{ cached: boolean; bytes: number }>;
}

export function createHttpClient(
  options: { fetchImpl?: typeof fetch; retries?: number; timeoutMs?: number } = {}
): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const retries = options.retries ?? 3;
  const timeoutMs = options.timeoutMs ?? 60_000;

  async function attempt<T>(label: string, run: () => Promise<T>) {
    let lastError: unknown;
    for (let tries = 0; tries <= retries; tries++) {
      if (tries > 0) await sleep(2_000 * 2 ** (tries - 1));
      try {
        return await run();
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(
      `${label} failed: ${lastError instanceof Error ? lastError.message : String(lastError)}`
    );
  }

  return {
    json: (url, init = {}) =>
      attempt(`${init.method ?? 'GET'} ${new URL(url).host}${new URL(url).pathname}`, async () => {
        const response = await fetchImpl(url, {
          method: init.method ?? 'GET',
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json',
            ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: init.body,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      }),

    // A file downloaded once is reused while it stays in the cache: the bulk files are hundreds of
    // megabytes and change monthly at most.
    download: async (url, path) => {
      if (existsSync(path)) return { cached: true, bytes: statSync(path).size };
      mkdirSync(dirname(path), { recursive: true });
      const partial = `${path}.partial`;
      return attempt(`Downloading ${url}`, async () => {
        const response = await fetchImpl(url, {
          headers: { 'User-Agent': userAgent },
          signal: AbortSignal.timeout(30 * 60_000),
        });
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
        await pipeline(
          Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
          createWriteStream(partial)
        );
        renameSync(partial, path);
        return { cached: false, bytes: statSync(path).size };
      });
    },
  };
}
