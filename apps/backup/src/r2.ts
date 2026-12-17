import type { BackupStore } from './copy';

export function r2(bucket: R2Bucket): BackupStore {
  return {
    async get(key) {
      return (await bucket.get(key))?.body ?? null;
    },
    head: (key) => bucket.head(key),
    async createIfAbsent(key, body, sizeBytes, sha256) {
      const { readable, writable } = new FixedLengthStream(sizeBytes);
      const stop = new AbortController();
      let streamError: unknown;
      const pumping = body.pipeTo(writable, { signal: stop.signal }).catch((error: unknown) => {
        if (!stop.signal.aborted) streamError = error;
      });
      try {
        const stored = await bucket.put(key, readable, {
          onlyIf: new Headers({ 'If-None-Match': '*' }),
          sha256,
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
