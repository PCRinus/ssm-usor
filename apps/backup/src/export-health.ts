import { z } from 'zod';

import { micros, utc } from './time';

type Archives = Pick<R2Bucket, 'list' | 'head'>;

const prefix = 'database/v1/';
const archiveKey =
  /^database\/v1\/(.{24})-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.dump\.age$/;
const day = 86_400_000;
const clockSkew = 5000;
const grace = 30 * 60_000;
const nights = 7;

function lastSchedule(at: number) {
  const today = new Date(at).setUTCHours(1, 17, 0, 0);
  return today > at ? today - day : today;
}

async function* listArchives(bucket: Archives) {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let previous = '';
  let count = 0;
  for (;;) {
    const page = await bucket.list(cursor ? { prefix, cursor } : { prefix });
    if (
      !Array.isArray(page.objects) ||
      !Array.isArray(page.delimitedPrefixes) ||
      page.delimitedPrefixes.length ||
      typeof page.truncated !== 'boolean' ||
      (!page.objects.length && page.truncated) ||
      count + page.objects.length > 1000
    )
      throw new Error('Invalid archive listing');
    count += page.objects.length;
    for (const object of page.objects) {
      if (typeof object.key !== 'string' || object.key <= previous)
        throw new Error('Unordered archive listing');
      previous = object.key;
      yield object;
    }
    if (!page.truncated) {
      if ('cursor' in page && page.cursor !== undefined) throw new Error('Unexpected cursor');
      return;
    }
    cursor = page.cursor;
    if (typeof cursor !== 'string' || !cursor.trim() || cursors.has(cursor))
      throw new Error('Invalid archive cursor');
    cursors.add(cursor);
  }
}

function matchesHead(listed: R2Object, head: R2Object | null) {
  if (!head) return false;
  const digest = head.checksums.sha256;
  if (!(digest instanceof ArrayBuffer) || digest.byteLength !== 32) return false;
  const bytes = new Uint8Array(digest);
  const listedDigest = listed.checksums.sha256;
  return (
    head.key === listed.key &&
    typeof listed.version === 'string' &&
    listed.version.trim().length > 0 &&
    head.version === listed.version &&
    typeof listed.etag === 'string' &&
    listed.etag.trim().length > 0 &&
    head.etag === listed.etag &&
    head.size === listed.size &&
    head.uploaded instanceof Date &&
    head.uploaded.getTime() === listed.uploaded.getTime() &&
    (listedDigest === undefined ||
      (listedDigest instanceof ArrayBuffer &&
        listedDigest.byteLength === 32 &&
        new Uint8Array(listedDigest).every((byte, i) => byte === bytes[i])))
  );
}

export async function readExportHealth(bucket: Archives, asOf: string) {
  const checkedAt = utc.safeParse(asOf).data ?? null;
  try {
    if (!checkedAt) throw new Error('Invalid clock');
    const now = Date.parse(checkedAt);
    if (!Number.isFinite(now)) throw new Error('Invalid clock');
    const due = lastSchedule(now - grace);
    const runs = new Map<number, R2Object>();
    let latest: R2Object | undefined;
    let latestTime = -Infinity;
    for await (const object of listArchives(bucket)) {
      const time = archiveKey.exec(object.key)?.[1];
      if (!time || !(object.uploaded instanceof Date)) throw new Error('Invalid archive metadata');
      const scheduled = Date.parse(time);
      const uploaded = object.uploaded.getTime();
      if (
        new Date(scheduled).toISOString() !== time ||
        !Number.isSafeInteger(object.size) ||
        object.size <= 0 ||
        !Number.isFinite(uploaded) ||
        uploaded < scheduled ||
        uploaded > now + clockSkew
      )
        throw new Error('Invalid archive evidence');
      if (uploaded > now) continue;
      if (
        !latest ||
        scheduled > latestTime ||
        (scheduled === latestTime && uploaded > latest.uploaded.getTime())
      ) {
        latest = object;
        latestTime = scheduled;
      }

      const slot = lastSchedule(scheduled);
      if (slot > due || slot <= due - nights * day || scheduled - slot >= 60_000) continue;
      const previous = runs.get(slot);
      if (!previous || uploaded > previous.uploaded.getTime()) runs.set(slot, object);
    }

    const selected = new Set(runs.values());
    if (latest) selected.add(latest);
    for (const object of selected) {
      if (!matchesHead(object, await bucket.head(object.key))) throw new Error('Archive changed');
    }
    const missingRuns = nights - runs.size;
    return {
      status: runs.has(due) ? 'healthy' : 'missing',
      checkedAt,
      missingRuns,
      latestScheduledAt: latest ? new Date(latestTime).toISOString() : null,
      latestUploadedAt: latest ? latest.uploaded.toISOString() : null,
    } as const;
  } catch {
    return {
      status: 'unavailable',
      checkedAt,
      missingRuns: null,
      latestScheduledAt: null,
      latestUploadedAt: null,
    } as const;
  }
}

const exportReceipt = z.strictObject({
  checkedAt: utc,
  status: z.enum(['missing', 'healthy']),
  missingRuns: z.int().min(0).max(nights),
  latestScheduledAt: utc.nullable(),
  latestUploadedAt: utc.nullable(),
});

export function parseExportReceipt(value: unknown, now: bigint) {
  const report = exportReceipt.safeParse(value).data;
  if (!report) return null;
  const checked = micros(report.checkedAt);
  const due = lastSchedule(Number(now / 1000n) - grace);
  if (
    checked > now + BigInt(clockSkew) * 1000n ||
    lastSchedule(Date.parse(report.checkedAt) - grace) !== due
  )
    return null;
  const { latestScheduledAt, latestUploadedAt, missingRuns, status } = report;
  if (latestScheduledAt === null || latestUploadedAt === null)
    return latestScheduledAt === latestUploadedAt && missingRuns === nights && status === 'missing'
      ? report
      : null;
  const scheduled = Date.parse(latestScheduledAt);
  const uploaded = micros(latestUploadedAt);
  if (micros(latestScheduledAt) > uploaded || uploaded > checked) return null;
  if (status === 'healthy') return missingRuns < nights && scheduled >= due ? report : null;
  const latestIsDueRun = scheduled >= due && scheduled < due + 60_000;
  return missingRuns > 0 && !latestIsDueRun ? report : null;
}
