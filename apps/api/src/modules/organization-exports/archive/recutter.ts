export const RESUMABLE_UPLOAD_CHUNK_SIZE = 6 * 1024 * 1024;

export type RecutChunk = {
  offset: number;
  bytes: Uint8Array<ArrayBuffer>;
};

export type RecutterOptions = {
  chunkSize?: number;
  startOffset?: number;
  baseOffset?: number;
};

export function recutStream(
  source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
  options?: RecutterOptions
): AsyncGenerator<RecutChunk> {
  const chunkSize = options?.chunkSize ?? RESUMABLE_UPLOAD_CHUNK_SIZE;
  const baseOffset = options?.baseOffset ?? 0;
  const startOffset = options?.startOffset ?? baseOffset;

  if (!Number.isSafeInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError('chunkSize must be a positive safe integer');
  }
  if (!Number.isSafeInteger(baseOffset) || baseOffset < 0) {
    throw new RangeError('baseOffset must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(startOffset) || startOffset < baseOffset) {
    throw new RangeError('startOffset must be a safe integer greater than or equal to baseOffset');
  }

  return iterateRecut(source, chunkSize, startOffset, startOffset - baseOffset);
}

async function* iterateRecut(
  source: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
  chunkSize: number,
  startOffset: number,
  bytesToSkip: number
): AsyncGenerator<RecutChunk> {
  let skipped = 0;
  let emittedOffset = startOffset;
  let buffer: Uint8Array<ArrayBuffer> | null = null;
  let filled = 0;

  for await (const input of source) {
    if (input.byteLength === 0) continue;

    let pos = 0;
    if (skipped < bytesToSkip) {
      const skipNow = Math.min(bytesToSkip - skipped, input.byteLength);
      skipped += skipNow;
      pos += skipNow;
    }

    while (pos < input.byteLength) {
      if (filled === 0 && input.byteLength - pos >= chunkSize) {
        yield {
          offset: emittedOffset,
          bytes: input.slice(pos, pos + chunkSize),
        };
        emittedOffset += chunkSize;
        pos += chunkSize;
        continue;
      }

      if (buffer === null) {
        buffer = new Uint8Array(chunkSize);
      }
      const take = Math.min(chunkSize - filled, input.byteLength - pos);
      buffer.set(input.subarray(pos, pos + take), filled);
      filled += take;
      pos += take;

      if (filled === chunkSize) {
        yield { offset: emittedOffset, bytes: buffer };
        emittedOffset += chunkSize;
        buffer = null;
        filled = 0;
      }
    }
  }

  if (skipped < bytesToSkip) {
    throw new RangeError('The source ended before the resume offset');
  }
  if (filled > 0 && buffer !== null) {
    yield { offset: emittedOffset, bytes: buffer.slice(0, filled) };
  }
}
