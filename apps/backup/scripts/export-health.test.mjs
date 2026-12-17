import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { expect, it, vi } from 'vitest';

import { parseExportReceipt, readExportHealth } from '../src/export-health.ts';

const asOf = '2027-01-01T01:47:00Z';
const unavailable = {
  checkedAt: asOf,
  status: 'unavailable',
  missingRuns: null,
  latestScheduledAt: null,
  latestUploadedAt: null,
};

function archive(daysAgo, attempt = 1) {
  const scheduled = Date.parse('2027-01-01T01:17:00Z') - daysAgo * 86_400_000;
  const id = `10000000-0000-4000-8000-00000000000${attempt}`;
  return {
    key: `database/v1/${new Date(scheduled).toISOString()}-${id}.dump.age`,
    uploaded: new Date(scheduled + 60_000),
    size: 12,
    etag: 'etag',
    version: 'version',
    checksums: { sha256: new Uint8Array(32).fill(11).buffer },
  };
}

const week = [6, 5, 4, 3, 2, 1, 0].map((n) => archive(n));
const latest = {
  checkedAt: asOf,
  latestScheduledAt: '2027-01-01T01:17:00.000Z',
  latestUploadedAt: '2027-01-01T01:18:00.000Z',
};

function page(objects, extra = {}) {
  return { objects, truncated: false, delimitedPrefixes: [], ...extra };
}

function bucket(...pages) {
  const objects = pages.flatMap((p) => p.objects);
  return {
    list: vi.fn(async () => pages.shift()),
    head: vi.fn(async (key) => objects.find((o) => o.key === key)),
  };
}

it('checks seven due nights at the grace boundary across the UTC year change', async () => {
  const yesterday = page([archive(7), ...week.slice(0, -1)]);
  const before = await readExportHealth(bucket(yesterday), '2027-01-01T01:46:59.999Z');
  expect(parseExportReceipt(before, BigInt(Date.parse(asOf)) * 1000n)).toBeNull();
  expect(before).toEqual({
    checkedAt: '2027-01-01T01:46:59.999Z',
    status: 'healthy',
    missingRuns: 0,
    latestScheduledAt: '2026-12-31T01:17:00.000Z',
    latestUploadedAt: '2026-12-31T01:18:00.000Z',
  });
  expect(await readExportHealth(bucket(yesterday), asOf)).toEqual({
    ...before,
    checkedAt: asOf,
    status: 'missing',
    missingRuns: 1,
  });
  expect(await readExportHealth(bucket(page(week)), asOf)).toEqual({
    ...latest,
    status: 'healthy',
    missingRuns: 0,
  });
});

it('reports an early success during grace without dropping the oldest due night', async () => {
  expect(await readExportHealth(bucket(page(week)), '2027-01-01T01:19:00Z')).toEqual({
    ...latest,
    checkedAt: '2027-01-01T01:19:00Z',
    status: 'healthy',
    missingRuns: 1,
  });
});

it('counts gaps despite retries and pairs the newest schedule with its last upload', async () => {
  const oldRetry = { ...archive(3, 2), uploaded: new Date(asOf) };
  const last = { ...archive(0), uploaded: new Date('2027-01-01T01:21:00Z') };
  const store = bucket(
    page([archive(6), archive(4), archive(3), oldRetry, archive(1), last], {
      truncated: true,
      cursor: 'opaque',
    }),
    page([archive(0, 2)])
  );
  expect(await readExportHealth(store, asOf)).toEqual({
    ...latest,
    latestUploadedAt: last.uploaded.toISOString(),
    status: 'healthy',
    missingRuns: 2,
  });
  expect(store.list.mock.calls).toEqual([
    [{ prefix: 'database/v1/' }],
    [{ prefix: 'database/v1/', cursor: 'opaque' }],
  ]);
  expect(store.head).toHaveBeenCalledTimes(5);
});

it('ignores manual runs for scheduled coverage and verifies at most one attempt per due night plus the latest', async () => {
  const manual = {
    ...archive(0),
    key: archive(0).key.replace('01:17', '01:21'),
    uploaded: new Date('2027-01-01T01:23:00Z'),
  };
  const old = Array.from({ length: 60 }, (_, i) => archive(66 - i));
  const store = bucket(page([...old, ...week, manual]));
  expect(await readExportHealth(store, asOf)).toEqual({
    checkedAt: asOf,
    status: 'healthy',
    missingRuns: 0,
    latestScheduledAt: '2027-01-01T01:21:00.000Z',
    latestUploadedAt: manual.uploaded.toISOString(),
  });
  expect(store.head).toHaveBeenCalledTimes(8);
  const missed = await readExportHealth(bucket(page([...week.slice(0, -1), manual])), asOf);
  expect(parseExportReceipt(missed, BigInt(Date.parse(asOf)) * 1000n)).toMatchObject({
    status: 'missing',
    missingRuns: 1,
  });
});

it('counts deliveries in the scheduled minute and defers uploads just after the observation', async () => {
  const delayed = { ...archive(0), key: archive(0).key.replace('.000Z', '.250Z') };
  const earlier = week.slice(0, -1);
  expect((await readExportHealth(bucket(page([...earlier, delayed])), asOf)).status).toBe(
    'healthy'
  );
  const incoming = { ...delayed, uploaded: new Date('2027-01-01T01:47:00.001Z') };
  expect(await readExportHealth(bucket(page([...earlier, incoming])), asOf)).toMatchObject({
    status: 'missing',
    missingRuns: 1,
  });
});

it('distinguishes an empty bucket from unavailable evidence', async () => {
  expect(await readExportHealth(bucket(page([])), asOf)).toEqual({
    ...unavailable,
    status: 'missing',
    missingRuns: 7,
  });
});

const more = { truncated: true, cursor: 'cursor' };

it('accepts a final empty page without overlooking a missing night', async () => {
  for (const missingRuns of [0, 1]) {
    const store = bucket(page(week.slice(missingRuns), more), page([]));
    expect(await readExportHealth(store, asOf)).toEqual({
      ...latest,
      missingRuns,
      status: 'healthy',
    });
  }
});

it.each([
  ['missing truncation flag', page(week, { truncated: undefined })],
  ['missing continuation', page(week, { truncated: true })],
  ['unexpected continuation', page(week, { cursor: 'next' })],
  ['blank continuation', page(week, { truncated: true, cursor: ' ' })],
  ['prefixes', page(week, { delimitedPrefixes: ['database/v1/'] })],
  ['empty first page', page([], more), page(week)],
  ['repeated cursor', page(week.slice(0, 2), more), page(week.slice(2), more)],
  ['duplicate key', page(week, more), page([archive(0)])],
  ['backwards key', page(week, more), page([archive(8)])],
  ['oversized inventory', page(Array.from({ length: 1001 }, (_, i) => archive(1000 - i)))],
])('refuses partial results on %s', async (_, ...pages) => {
  expect(await readExportHealth(bucket(...pages), asOf)).toEqual(unavailable);
});

it.each([
  { key: archive(0).key.replace('v1', 'v2') },
  { key: archive(0).key.replace('01-01', '02-30') },
  { key: archive(0).key.replace('-4000-', '-1000-') },
  { key: archive(0).key + '.tmp' },
  { size: 0 },
  { size: 1.5 },
  { uploaded: new Date(NaN) },
  { uploaded: new Date('2027-01-01T01:16:59Z') },
  { uploaded: new Date('2027-01-01T01:47:05.001Z') },
  archive(-1),
])('refuses invalid evidence %# even alongside valid runs', async (changes) => {
  const store = bucket(page([...week.slice(0, -1), { ...archive(0), ...changes }]));
  expect(await readExportHealth(store, asOf)).toEqual(unavailable);
});

it.each([
  null,
  { key: 'other' },
  { version: 'other' },
  { etag: 'other' },
  { size: 1 },
  { uploaded: new Date(asOf) },
  { checksums: {} },
  { checksums: { sha256: new ArrayBuffer(31) } },
  { checksums: { sha256: new ArrayBuffer(32) } },
  { checksums: { sha256: { byteLength: 32 } } },
])('requires matching R2 metadata and SHA-256 on head %#', async (change) => {
  const store = bucket(page(week));
  store.head.mockResolvedValueOnce(change && { ...week[0], ...change });
  expect(await readExportHealth(store, asOf)).toEqual(unavailable);
});

it('allows a listing without SHA-256 when head supplies it', async () => {
  const store = bucket(page([{ ...week[0], checksums: {} }, ...week.slice(1)]));
  store.head.mockResolvedValueOnce(week[0]);
  expect((await readExportHealth(store, asOf)).status).toBe('healthy');
});

it('discards partial results and raw provider errors on failure', async () => {
  const interrupted = bucket(page(week));
  interrupted.list
    .mockResolvedValueOnce(page(week, more))
    .mockRejectedValueOnce(new Error('private'));
  expect(await readExportHealth(interrupted, asOf)).toEqual(unavailable);

  const failed = bucket(page(week));
  failed.head.mockRejectedValueOnce(new Error(week[0].key));
  expect(await readExportHealth(failed, asOf)).toEqual(unavailable);
});

it.each(['2027-01-01', '2027-02-30T12:00:00Z', '2027-01-01T04:00:00+02:00'])(
  'refuses a malformed or non-UTC clock %s before listing',
  async (time) => {
    const store = bucket(page(week));
    expect(await readExportHealth(store, time)).toEqual({ ...unavailable, checkedAt: null });
    expect(store.list).not.toHaveBeenCalled();
  }
);

it('reads the original export schedule from local R2', { timeout: 15_000 }, async () => {
  const writer = stripTypeScriptTypes(readFileSync('../database-backup/src/store.ts', 'utf8'));
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      compatibilityDate: '2026-12-08',
      r2Buckets: ['ARCHIVES'],
      script:
        writer +
        `
        export default {
          async fetch(_, env) {
            const body = new TextEncoder().encode('synthetic');
            const hash = await crypto.subtle.digest('SHA-256', body);
            const headers = {
              'x-archive-size': String(body.length),
              'x-archive-sha256': new Uint8Array(hash).toHex(),
            };
            await storeExport(env.ARCHIVES, new Response(body, {headers}), Date.parse('2020-01-01T01:17:00Z'));
            return new Response(null);
          }
        }`,
    })
  );
  try {
    expect((await mf.dispatchFetch('http://localhost/')).ok).toBe(true);
    const store = await mf.getR2Bucket('ARCHIVES');
    const {
      objects: [object],
    } = await store.list();
    const checkedAt = new Date().toISOString();
    expect(await readExportHealth(store, checkedAt)).toEqual({
      checkedAt,
      status: 'missing',
      missingRuns: 7,
      latestScheduledAt: '2020-01-01T01:17:00.000Z',
      latestUploadedAt: object.uploaded.toISOString(),
    });
  } finally {
    await mf.dispose();
  }
});
