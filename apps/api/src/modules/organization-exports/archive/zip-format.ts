export const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
export const CENTRAL_DIRECTORY_HEADER_SIGNATURE = 0x02014b50;
export const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
export const ZIP64_END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06064b50;
export const ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIGNATURE = 0x07064b50;
export const ZIP64_EXTRA_FIELD_HEADER_ID = 0x0001;

export const LOCAL_FILE_HEADER_FIXED_SIZE = 30;
export const CENTRAL_DIRECTORY_HEADER_FIXED_SIZE = 46;
export const END_OF_CENTRAL_DIRECTORY_SIZE = 22;
export const ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE = 56;
export const ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE = 20;
export const ZIP64_OFFSET_EXTRA_FIELD_SIZE = 12;

export const UTF8_FILENAME_FLAG = 0x0800;
export const STORE_COMPRESSION_METHOD = 0;
export const VERSION_STANDARD = 20;
export const VERSION_ZIP64 = 45;

export const UINT16_MAX = 0xffff;
export const UINT32_MAX = 0xffffffff;

// 0xffffffff is the ZIP64 size sentinel, so non-ZIP64 local headers top out one byte below it.
export const MAX_ENTRY_SIZE = UINT32_MAX - 1;

export type ZipEntryRecord = {
  name: string;
  size: number;
  crc: number;
  flags: number;
  dosTime: number;
  dosDate: number;
  offset: number;
};

export type DosDateTime = {
  dosTime: number;
  dosDate: number;
};

const utf8Encoder = new TextEncoder();

export function encodeUtf8(text: string): Uint8Array {
  return utf8Encoder.encode(text);
}

export function assertValidEntryName(name: string): Uint8Array {
  if (name.length === 0) {
    throw new RangeError('ZIP entry name must not be empty');
  }
  const encoded = encodeUtf8(name);
  if (encoded.byteLength > UINT16_MAX) {
    throw new RangeError(`ZIP entry name exceeds ${UINT16_MAX} UTF-8 bytes`);
  }
  return encoded;
}

export function assertValidEntrySize(size: number): void {
  if (!Number.isInteger(size) || size < 0 || size > MAX_ENTRY_SIZE) {
    throw new RangeError(`ZIP entry size must be an integer between 0 and ${MAX_ENTRY_SIZE}`);
  }
}

// Windows and unzip read DOS times as local time, and the archive's readers are in Romania.
const bucharestParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

function bucharestClock(date: Date) {
  const parts: Record<string, number> = {};
  for (const part of bucharestParts.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    hour: parts.hour!,
    minute: parts.minute!,
    second: parts.second!,
  };
}

export function dosDateTime(date: Date): DosDateTime {
  const clock = bucharestClock(date);
  const year = clock.year;
  if (year < 1980) {
    return { dosTime: 0, dosDate: (0 << 9) | (1 << 5) | 1 };
  }
  if (year > 2107) {
    return {
      dosTime: (23 << 11) | (59 << 5) | 29,
      dosDate: (127 << 9) | (12 << 5) | 31,
    };
  }
  const dosTime =
    ((clock.hour & 0x1f) << 11) | ((clock.minute & 0x3f) << 5) | ((clock.second >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((clock.month & 0x0f) << 5) | (clock.day & 0x1f);
  return { dosTime, dosDate };
}

export function encodeLocalFileHeader(
  nameBytes: Uint8Array,
  entry: Pick<ZipEntryRecord, 'size' | 'crc' | 'flags' | 'dosTime' | 'dosDate'>
): Uint8Array {
  const header = new Uint8Array(LOCAL_FILE_HEADER_FIXED_SIZE + nameBytes.byteLength);
  const view = new DataView(header.buffer);
  view.setUint32(0, LOCAL_FILE_HEADER_SIGNATURE, true);
  view.setUint16(4, VERSION_STANDARD, true);
  view.setUint16(6, entry.flags, true);
  view.setUint16(8, STORE_COMPRESSION_METHOD, true);
  view.setUint16(10, entry.dosTime, true);
  view.setUint16(12, entry.dosDate, true);
  view.setUint32(14, entry.crc, true);
  view.setUint32(18, entry.size, true);
  view.setUint32(22, entry.size, true);
  view.setUint16(26, nameBytes.byteLength, true);
  view.setUint16(28, 0, true);
  header.set(nameBytes, LOCAL_FILE_HEADER_FIXED_SIZE);
  return header;
}
