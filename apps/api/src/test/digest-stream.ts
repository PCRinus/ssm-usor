import { createHash } from 'node:crypto';

import { vi } from 'vitest';

class TestDigestStream extends WritableStream<Uint8Array> {
  private readonly hash;

  constructor(algorithm: string) {
    const hash = createHash(algorithm);
    super({
      write(chunk) {
        hash.update(chunk);
      },
    });
    this.hash = hash;
  }

  get digest() {
    return Promise.resolve(this.hash.digest().buffer);
  }
}

export function stubDigestStream() {
  vi.stubGlobal('crypto', {
    randomUUID: crypto.randomUUID.bind(crypto),
    subtle: crypto.subtle,
    DigestStream: TestDigestStream,
  });
}
