import { describe, expect, it } from 'vitest';

import { crc32 } from './crc32';
import { createPartWriter } from './part-writer';
import {
  dosDateTime,
  LOCAL_FILE_HEADER_FIXED_SIZE,
  LOCAL_FILE_HEADER_SIGNATURE,
  MAX_ENTRY_SIZE,
  STORE_COMPRESSION_METHOD,
  UTF8_FILENAME_FLAG,
} from './zip-format';

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('crc32', () => {
  it('matches the IEEE 802.3 check value and empty input', () => {
    expect(crc32(new Uint8Array())).toBe(0x00000000);
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);
    expect(crc32(utf8('Fișă de instruire SSM'))).toBe(crc32(utf8('Fișă de instruire SSM')));
  });
});

describe('dosDateTime', () => {
  it('packs Bucharest local time into MS-DOS time and date fields', () => {
    const winter = dosDateTime(new Date('2026-12-20T14:35:42Z'));
    expect(winter.dosDate).toBe(((2026 - 1980) << 9) | (12 << 5) | 20);
    expect(winter.dosTime).toBe((16 << 11) | (35 << 5) | 21);

    const summerMidnight = dosDateTime(new Date('2026-07-31T21:30:00Z'));
    expect(summerMidnight.dosDate).toBe(((2026 - 1980) << 9) | (8 << 5) | 1);
    expect(summerMidnight.dosTime).toBe((0 << 11) | (30 << 5) | 0);
  });

  it('clamps timestamps outside the MS-DOS year range (1980-2107)', () => {
    expect(dosDateTime(new Date('1970-01-01T00:00:00Z'))).toEqual({
      dosTime: 0,
      dosDate: (0 << 9) | (1 << 5) | 1,
    });
    expect(dosDateTime(new Date('2150-06-15T10:20:30Z'))).toEqual({
      dosTime: (23 << 11) | (59 << 5) | 29,
      dosDate: (127 << 9) | (12 << 5) | 31,
    });
  });
});

describe('createPartWriter', () => {
  it('writes stored local file headers with UTF-8 flag, DOS timestamp, CRC-32 and tracks offsets', () => {
    const writer = createPartWriter();
    const modifiedAt = new Date('2026-12-20T09:15:30Z');
    const firstBytes = utf8('Conținut document SSM');
    const secondBytes = new Uint8Array([0, 1, 2, 3, 255]);

    const first = writer.add({
      name: 'Clienți/Prevent S.R.L/Fișă.pdf',
      bytes: firstBytes,
      modifiedAt,
    });
    const second = writer.add({
      name: 'Clienți/Prevent S.R.L/Anexă.bin',
      bytes: secondBytes,
      modifiedAt,
    });

    const firstNameLen = utf8('Clienți/Prevent S.R.L/Fișă.pdf').byteLength;
    expect(first.header.byteLength).toBe(LOCAL_FILE_HEADER_FIXED_SIZE + firstNameLen);
    expect(first.bytes).toBe(firstBytes);

    const view = new DataView(
      first.header.buffer,
      first.header.byteOffset,
      first.header.byteLength
    );
    expect(view.getUint32(0, true)).toBe(LOCAL_FILE_HEADER_SIGNATURE);
    expect(view.getUint16(6, true)).toBe(UTF8_FILENAME_FLAG);
    expect(view.getUint16(8, true)).toBe(STORE_COMPRESSION_METHOD);
    expect(view.getUint16(10, true)).toBe(first.entry.dosTime);
    expect(view.getUint16(12, true)).toBe(first.entry.dosDate);
    expect(view.getUint32(14, true)).toBe(crc32(firstBytes));
    expect(view.getUint32(18, true)).toBe(firstBytes.byteLength);
    expect(view.getUint32(22, true)).toBe(firstBytes.byteLength);
    expect(view.getUint16(26, true)).toBe(firstNameLen);
    expect(view.getUint16(28, true)).toBe(0);

    const expectedSecondOffset = first.header.byteLength + firstBytes.byteLength;
    expect(first.entry.offset).toBe(0);
    expect(second.entry.offset).toBe(expectedSecondOffset);
    expect(writer.size()).toBe(
      expectedSecondOffset + second.header.byteLength + secondBytes.byteLength
    );
    expect(writer.entries()).toEqual([first.entry, second.entry]);
  });

  it('produces JSON-serialisable entry records', () => {
    const writer = createPartWriter();
    const { entry } = writer.add({
      name: 'Rapoarte ITM/2026.pdf',
      bytes: utf8('raport'),
      modifiedAt: new Date('2026-06-01T12:00:00Z'),
    });

    const roundTripped = JSON.parse(JSON.stringify(entry));
    expect(roundTripped).toEqual(entry);
  });

  it('refuses entries at or above 4 GiB and invalid names', () => {
    const writer = createPartWriter();
    const oversized = new Uint8Array(0);
    Object.defineProperty(oversized, 'byteLength', { value: MAX_ENTRY_SIZE + 1 });

    expect(() => writer.add({ name: 'too-big.bin', bytes: oversized })).toThrow(RangeError);
    expect(() => writer.add({ name: '', bytes: new Uint8Array(1) })).toThrow(RangeError);
    expect(writer.entries()).toHaveLength(0);
    expect(writer.size()).toBe(0);
  });
});
