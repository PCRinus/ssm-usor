export const DEFAULT_PART_CHUNK_SIZE = 8 * 1024 * 1024;
// Reserve 8 MiB outside this budget for the emitted chunk while it uploads, so steady-state
// read-ahead plus pending and in-flight chunks stay within 24 MiB per slice (peaking around
// 41 MiB briefly when a single 25 MiB file is admitted alone).
export const DEFAULT_SLICE_MEMORY_BUDGET = 16 * 1024 * 1024;

export type PartChunkCallback = (chunk: Uint8Array, index: number) => void | Promise<void>;

export type PartChunkerOptions = {
  maxChunkSize?: number;
};

export type PartChunker = {
  write: (data: Uint8Array) => Promise<void>;
  flush: () => Promise<readonly number[]>;
  bufferedBytes: () => number;
  chunkSizes: () => readonly number[];
  totalBytes: () => number;
};

export type ReadAheadBudgetInput = {
  fileSize: number;
  readAheadBytes: number;
  chunkBufferedBytes: number;
  budgetBytes?: number;
};

export function canAdmitToReadAhead({
  fileSize,
  readAheadBytes,
  chunkBufferedBytes,
  budgetBytes = DEFAULT_SLICE_MEMORY_BUDGET,
}: ReadAheadBudgetInput): boolean {
  if (!Number.isFinite(fileSize) || fileSize < 0) {
    throw new RangeError('fileSize must be a non-negative number');
  }
  if (!Number.isFinite(readAheadBytes) || readAheadBytes < 0) {
    throw new RangeError('readAheadBytes must be a non-negative number');
  }
  if (!Number.isFinite(chunkBufferedBytes) || chunkBufferedBytes < 0) {
    throw new RangeError('chunkBufferedBytes must be a non-negative number');
  }
  if (!Number.isFinite(budgetBytes) || budgetBytes <= 0) {
    throw new RangeError('budgetBytes must be a positive number');
  }

  // Always admit when no other file is held in read-ahead so a 25 MB upload cannot deadlock
  // behind a partially filled 8 MB chunk buffer (25 + 8 > 32 MB).
  if (readAheadBytes === 0) return true;
  return readAheadBytes + chunkBufferedBytes + fileSize <= budgetBytes;
}

export function createPartChunker(
  onChunk: PartChunkCallback,
  options?: PartChunkerOptions
): PartChunker {
  const maxChunkSize = options?.maxChunkSize ?? DEFAULT_PART_CHUNK_SIZE;
  if (!Number.isSafeInteger(maxChunkSize) || maxChunkSize <= 0) {
    throw new RangeError('maxChunkSize must be a positive safe integer');
  }

  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let chunkIndex = 0;
  let totalWritten = 0;
  const emittedSizes: number[] = [];

  async function emit(chunk: Uint8Array): Promise<void> {
    const index = chunkIndex++;
    emittedSizes.push(chunk.byteLength);
    await onChunk(chunk, index);
  }

  return {
    async write(data) {
      if (data.byteLength === 0) return;

      totalWritten += data.byteLength;
      let offset = 0;

      while (data.byteLength - offset >= maxChunkSize - pendingBytes) {
        const needed = maxChunkSize - pendingBytes;
        let chunk: Uint8Array;
        if (pending.length === 0) {
          // Copy instead of subarray so an emitted chunk cannot retain a much larger source buffer.
          chunk = data.slice(offset, offset + maxChunkSize);
        } else {
          chunk = new Uint8Array(maxChunkSize);
          let cursor = 0;
          for (const piece of pending) {
            chunk.set(piece, cursor);
            cursor += piece.byteLength;
          }
          chunk.set(data.subarray(offset, offset + needed), cursor);
          pending = [];
          pendingBytes = 0;
        }
        offset += needed;
        await emit(chunk);
      }

      if (offset < data.byteLength) {
        // Copy the tail so the caller's input buffer can be garbage-collected right after write().
        const tail = data.slice(offset);
        pending.push(tail);
        pendingBytes += tail.byteLength;
      }
    },

    async flush() {
      if (pendingBytes > 0) {
        let chunk: Uint8Array;
        if (pending.length === 1) {
          chunk = pending[0]!;
        } else {
          chunk = new Uint8Array(pendingBytes);
          let cursor = 0;
          for (const piece of pending) {
            chunk.set(piece, cursor);
            cursor += piece.byteLength;
          }
        }
        pending = [];
        pendingBytes = 0;
        await emit(chunk);
      }
      return [...emittedSizes];
    },

    bufferedBytes() {
      return pendingBytes;
    },

    chunkSizes() {
      return [...emittedSizes];
    },

    totalBytes() {
      return totalWritten;
    },
  };
}
