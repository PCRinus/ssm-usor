import type { BackupStore } from './copy';

export function r2(bucket: R2Bucket): BackupStore {
  return {
    async get(key) {
      return (await bucket.get(key))?.body ?? null;
    },
    async createIfAbsent(key, body, sizeBytes) {
      const { readable, writable } = new FixedLengthStream(sizeBytes);
      const stop = new AbortController();
      const pumping = body.pipeTo(writable, { signal: stop.signal });
      try {
        const put = bucket.put(key, readable, { onlyIf: new Headers({ 'If-None-Match': '*' }) });
        const result = await Promise.race([put, pumping.then(() => put)]);
        if (result) await pumping;
      } finally {
        // R2 can reject the condition before consuming the stream.
        stop.abort();
        await pumping.catch(() => undefined);
      }
    },
  };
}
