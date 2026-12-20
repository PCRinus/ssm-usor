import { crc32 } from './crc32';
import {
  assertValidEntryName,
  assertValidEntrySize,
  dosDateTime,
  encodeLocalFileHeader,
  UTF8_FILENAME_FLAG,
  type ZipEntryRecord,
} from './zip-format';

export type PartFileInput = {
  name: string;
  bytes: Uint8Array;
  modifiedAt?: Date;
};

export type WrittenPartEntry = {
  header: Uint8Array;
  bytes: Uint8Array;
  entry: ZipEntryRecord;
};

export type PartWriter = {
  add: (file: PartFileInput) => WrittenPartEntry;
  entries: () => readonly ZipEntryRecord[];
  size: () => number;
};

export function createPartWriter(): PartWriter {
  const records: ZipEntryRecord[] = [];
  let offset = 0;

  return {
    add(file) {
      const nameBytes = assertValidEntryName(file.name);
      const size = file.bytes.byteLength;
      assertValidEntrySize(size);

      const { dosTime, dosDate } = dosDateTime(file.modifiedAt ?? new Date());
      const crc = crc32(file.bytes);
      const entry: ZipEntryRecord = {
        name: file.name,
        size,
        crc,
        flags: UTF8_FILENAME_FLAG,
        dosTime,
        dosDate,
        offset,
      };
      const header = encodeLocalFileHeader(nameBytes, entry);

      records.push(entry);
      offset += header.byteLength + size;

      return { header, bytes: file.bytes, entry };
    },
    entries() {
      return records;
    },
    size() {
      return offset;
    },
  };
}
