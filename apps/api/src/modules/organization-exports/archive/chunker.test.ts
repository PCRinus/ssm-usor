import { describe, expect, it } from 'vitest';

import { canAdmitToReadAhead, createPartChunker, DEFAULT_SLICE_MEMORY_BUDGET } from './chunker';

function seqBytes(length: number, start = 0): Uint8Array {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    bytes[i] = (start + i) & 0xff;
  }
  return bytes;
}

function concat(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

describe('createPartChunker', () => {
  it('splits writes into fixed-size chunks with a shorter final chunk on flush', async () => {
    const emitted: Array<{ index: number; bytes: Uint8Array }> = [];
    const chunker = createPartChunker(
      async (chunk, index) => {
        emitted.push({ index, bytes: chunk });
      },
      { maxChunkSize: 10 }
    );

    const a = seqBytes(4, 0);
    const b = seqBytes(15, 4);
    const c = seqBytes(6, 19);

    await chunker.write(a);
    expect(chunker.bufferedBytes()).toBe(4);
    expect(emitted).toHaveLength(0);

    await chunker.write(b);
    expect(chunker.bufferedBytes()).toBe(9);
    expect(emitted.map((e) => e.bytes.byteLength)).toEqual([10]);

    await chunker.write(c);
    expect(chunker.bufferedBytes()).toBe(5);
    expect(emitted.map((e) => e.bytes.byteLength)).toEqual([10, 10]);

    const sizes = await chunker.flush();
    expect(sizes).toEqual([10, 10, 5]);
    expect(chunker.bufferedBytes()).toBe(0);
    expect(chunker.totalBytes()).toBe(25);
    expect(chunker.chunkSizes()).toEqual([10, 10, 5]);
    expect(emitted.map((e) => e.index)).toEqual([0, 1, 2]);
    expect(concat(emitted.map((e) => e.bytes))).toEqual(seqBytes(25, 0));
  });

  it('handles inputs spanning multiple chunks and exact multiples without an empty trailing chunk', async () => {
    const emitted: Uint8Array[] = [];
    const chunker = createPartChunker(
      (chunk) => {
        emitted.push(chunk);
      },
      { maxChunkSize: 8 }
    );

    await chunker.write(new Uint8Array(0));
    await chunker.write(seqBytes(24, 0));
    const sizes = await chunker.flush();

    expect(sizes).toEqual([8, 8, 8]);
    expect(emitted).toHaveLength(3);
    expect(concat(emitted)).toEqual(seqBytes(24, 0));
  });

  it('emits nothing when flushed empty and isolates chunks from caller mutations', async () => {
    const emitted: Uint8Array[] = [];
    const chunker = createPartChunker(
      (chunk) => {
        emitted.push(chunk);
      },
      { maxChunkSize: 4 }
    );
    expect(await chunker.flush()).toEqual([]);

    const source = new Uint8Array([1, 2, 3, 4, 5, 6]);
    await chunker.write(source);
    source.fill(99);
    await chunker.flush();

    expect(emitted).toEqual([new Uint8Array([1, 2, 3, 4]), new Uint8Array([5, 6])]);
  });

  it('rejects non-positive chunk sizes', () => {
    expect(() => createPartChunker(() => {}, { maxChunkSize: 0 })).toThrow(RangeError);
    expect(() => createPartChunker(() => {}, { maxChunkSize: -1 })).toThrow(RangeError);
  });
});

describe('canAdmitToReadAhead', () => {
  const MiB = 1024 * 1024;

  it('always admits the next file when no other file is held in read-ahead', () => {
    expect(
      canAdmitToReadAhead({
        fileSize: 25 * MiB,
        readAheadBytes: 0,
        chunkBufferedBytes: 0,
      })
    ).toBe(true);

    expect(
      canAdmitToReadAhead({
        fileSize: 25 * MiB,
        readAheadBytes: 0,
        chunkBufferedBytes: 8 * MiB,
      })
    ).toBe(true);

    expect(
      canAdmitToReadAhead({
        fileSize: 40 * MiB,
        readAheadBytes: 0,
        chunkBufferedBytes: 0,
      })
    ).toBe(true);
  });

  it('admits a file only when read-ahead, chunk buffer and file fit in the 32 MiB budget', () => {
    expect(DEFAULT_SLICE_MEMORY_BUDGET).toBe(32 * MiB);

    expect(
      canAdmitToReadAhead({
        fileSize: 10 * MiB,
        readAheadBytes: 14 * MiB,
        chunkBufferedBytes: 8 * MiB,
      })
    ).toBe(true);

    expect(
      canAdmitToReadAhead({
        fileSize: 10 * MiB + 1,
        readAheadBytes: 14 * MiB,
        chunkBufferedBytes: 8 * MiB,
      })
    ).toBe(false);

    expect(
      canAdmitToReadAhead({
        fileSize: 5 * MiB,
        readAheadBytes: 25 * MiB,
        chunkBufferedBytes: 3 * MiB,
      })
    ).toBe(false);
  });

  it('supports a custom budget and rejects invalid negative inputs', () => {
    expect(
      canAdmitToReadAhead({
        fileSize: 4,
        readAheadBytes: 3,
        chunkBufferedBytes: 3,
        budgetBytes: 10,
      })
    ).toBe(true);

    expect(
      canAdmitToReadAhead({
        fileSize: 5,
        readAheadBytes: 3,
        chunkBufferedBytes: 3,
        budgetBytes: 10,
      })
    ).toBe(false);

    expect(() =>
      canAdmitToReadAhead({ fileSize: -1, readAheadBytes: 0, chunkBufferedBytes: 0 })
    ).toThrow(RangeError);
    expect(() =>
      canAdmitToReadAhead({ fileSize: 1, readAheadBytes: 0, chunkBufferedBytes: 0, budgetBytes: 0 })
    ).toThrow(RangeError);
  });
});
