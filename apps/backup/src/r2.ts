import type { BackupStore } from './copy';
import type { RetentionReader } from './retention';

async function read(bucket: Pick<R2Bucket, 'get'>, key: string) {
  return (await bucket.get(key))?.body ?? null;
}

export function r2Inventory(bucket: Pick<R2Bucket, 'get' | 'list'>): RetentionReader {
  return {
    get: (key) => read(bucket, key),
    async listPage(prefix, cursor) {
      const page = await bucket.list(cursor === null ? { prefix } : { prefix, cursor });
      if (
        page.delimitedPrefixes.length ||
        typeof page.truncated !== 'boolean' ||
        (page.truncated && !page.cursor)
      )
        throw new Error('Incomplete R2 listing');
      return {
        keys: page.objects.map((object) => object.key),
        next: page.truncated ? page.cursor : null,
      };
    },
  };
}

export function r2(bucket: R2Bucket): BackupStore {
  return {
    get: (key) => read(bucket, key),
    async createIfAbsent(key, body, sizeBytes) {
      const { readable, writable } = new FixedLengthStream(sizeBytes);
      const stop = new AbortController();
      let streamError: unknown;
      const pumping = body.pipeTo(writable, { signal: stop.signal }).catch((error: unknown) => {
        if (!stop.signal.aborted) streamError = error;
      });
      try {
        const stored = await bucket.put(key, readable, {
          onlyIf: new Headers({ 'If-None-Match': '*' }),
        });
        // R2 can reject the condition before consuming the stream.
        if (!stored) stop.abort();
      } catch (error) {
        stop.abort();
        await pumping;
        throw streamError ?? error;
      }
      await pumping;
      if (streamError) throw streamError;
    },
  };
}
