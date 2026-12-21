import { describe, expect, it } from 'vitest';

import { type RecutChunk, recutStream, RESUMABLE_UPLOAD_CHUNK_SIZE } from './recutter';

function seqBytes(length: number, start = 0): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    bytes[i] = (start + i) & 0xff;
  }
  return bytes;
}

async function collect(gen: AsyncIterable<RecutChunk>): Promise<RecutChunk[]> {
  const chunks: RecutChunk[] = [];
  for await (const chunk of gen) {
    chunks.push(chunk);
  }
  return chunks;
}

describe('recutStream', () => {
  it('re-cuts irregular input pieces across chunk boundaries with a shorter last chunk', async () => {
    const inputs = [
      seqBytes(3, 0),
      new Uint8Array(0),
      seqBytes(1, 3),
      seqBytes(17, 4),
      seqBytes(4, 21),
    ];

    const chunks = await collect(recutStream(inputs, { chunkSize: 6 }));

    expect(chunks.map((c) => ({ offset: c.offset, size: c.bytes.byteLength }))).toEqual([
      { offset: 0, size: 6 },
      { offset: 6, size: 6 },
      { offset: 12, size: 6 },
      { offset: 18, size: 6 },
      { offset: 24, size: 1 },
    ]);
    expect(chunks[0]!.bytes).toEqual(seqBytes(6, 0));
    expect(chunks[1]!.bytes).toEqual(seqBytes(6, 6));
    expect(chunks[2]!.bytes).toEqual(seqBytes(6, 12));
    expect(chunks[3]!.bytes).toEqual(seqBytes(6, 18));
    expect(chunks[4]!.bytes).toEqual(seqBytes(1, 24));
  });

  it('defaults to 6 MiB chunks for Supabase resumable uploads', async () => {
    expect(RESUMABLE_UPLOAD_CHUNK_SIZE).toBe(6 * 1024 * 1024);

    const eightMiB = new Uint8Array(8 * 1024 * 1024);
    eightMiB.fill(7);
    const fiveMiB = new Uint8Array(5 * 1024 * 1024);
    fiveMiB.fill(9);

    const chunks = await collect(recutStream([eightMiB, fiveMiB]));
    expect(chunks.map((c) => ({ offset: c.offset, size: c.bytes.byteLength }))).toEqual([
      { offset: 0, size: 6 * 1024 * 1024 },
      { offset: 6 * 1024 * 1024, size: 6 * 1024 * 1024 },
      { offset: 12 * 1024 * 1024, size: 1 * 1024 * 1024 },
    ]);
    expect(chunks[1]!.bytes[2 * 1024 * 1024 - 1]).toBe(7);
    expect(chunks[1]!.bytes[2 * 1024 * 1024]).toBe(9);
  });

  it('resumes from an arbitrary byte offset across async inputs', async () => {
    async function* asyncSource() {
      yield seqBytes(5, 0);
      yield seqBytes(9, 5);
      yield seqBytes(11, 14);
    }

    for (const startOffset of [0, 3, 5, 11, 14, 24, 25]) {
      const chunks = await collect(recutStream(asyncSource(), { chunkSize: 6, startOffset }));
      const expectedTotal = Math.max(0, 25 - startOffset);
      const assembled = new Uint8Array(expectedTotal);
      let cursor = 0;
      for (const chunk of chunks) {
        expect(chunk.offset).toBe(startOffset + cursor);
        assembled.set(chunk.bytes, cursor);
        cursor += chunk.bytes.byteLength;
      }
      expect(cursor).toBe(expectedTotal);
      expect(assembled).toEqual(seqBytes(expectedTotal, startOffset));
      if (chunks.length > 1) {
        for (const full of chunks.slice(0, -1)) {
          expect(full.bytes.byteLength).toBe(6);
        }
      }
    }
  });

  it('refuses a resume offset past the end of the source', async () => {
    await expect(
      collect(recutStream([seqBytes(10, 0)], { chunkSize: 6, startOffset: 12 }))
    ).rejects.toThrow(RangeError);
  });

  it('supports skipping ahead with baseOffset when earlier chunks were not fetched', async () => {
    const chunks = await collect(
      recutStream([seqBytes(10, 100), seqBytes(10, 110)], {
        chunkSize: 6,
        baseOffset: 100,
        startOffset: 104,
      })
    );

    expect(chunks.map((c) => ({ offset: c.offset, size: c.bytes.byteLength }))).toEqual([
      { offset: 104, size: 6 },
      { offset: 110, size: 6 },
      { offset: 116, size: 4 },
    ]);
    expect(chunks[0]!.bytes).toEqual(seqBytes(6, 104));
    expect(chunks[1]!.bytes).toEqual(seqBytes(6, 110));
    expect(chunks[2]!.bytes).toEqual(seqBytes(4, 116));
  });

  it('validates options eagerly', () => {
    expect(() => recutStream([], { chunkSize: 0 })).toThrow(RangeError);
    expect(() => recutStream([], { startOffset: -1 })).toThrow(RangeError);
    expect(() => recutStream([], { baseOffset: 10, startOffset: 5 })).toThrow(RangeError);
  });
});
