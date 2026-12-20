import { execFileSync } from 'node:child_process';
import {
  closeSync,
  ftruncateSync,
  mkdtempSync,
  openSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join as join_ } from 'node:path';

import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  type ArchiveLayoutInput,
  type ArchivePartDescriptor,
  archiveTotalLength,
  buildArchiveJoinData,
  MANIFEST_FILE_NAME,
} from './central-directory';
import { createPartChunker } from './chunker';
import { encodeCsv } from './csv';
import { createPartWriter } from './part-writer';
import { recutStream } from './recutter';
import {
  CENTRAL_DIRECTORY_HEADER_FIXED_SIZE,
  CENTRAL_DIRECTORY_HEADER_SIGNATURE,
  END_OF_CENTRAL_DIRECTORY_SIGNATURE,
  END_OF_CENTRAL_DIRECTORY_SIZE,
  UINT16_MAX,
  UINT32_MAX,
  UTF8_FILENAME_FLAG,
  VERSION_STANDARD,
  VERSION_ZIP64,
  ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIGNATURE,
  ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE,
  ZIP64_END_OF_CENTRAL_DIRECTORY_SIGNATURE,
  ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE,
  ZIP64_EXTRA_FIELD_HEADER_ID,
  type ZipEntryRecord,
} from './zip-format';

const utf8 = (text: string) => new TextEncoder().encode(text);

function concat(pieces: readonly Uint8Array[]): Uint8Array {
  const total = pieces.reduce((sum, piece) => sum + piece.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.byteLength;
  }
  return out;
}

function hasSystemUnzip(): boolean {
  try {
    execFileSync('unzip', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

type ParsedCentralDirectoryEntry = {
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  dosTime: number;
  dosDate: number;
  crc: number;
  size: number;
  name: string;
  headerOffsetField: number;
  zip64RelativeOffset: bigint | null;
};

type ParsedCentralDirectory = {
  entries: ParsedCentralDirectoryEntry[];
  zip64Eocd: {
    recordSize: bigint;
    entriesOnDisk: bigint;
    totalEntries: bigint;
    centralDirectorySize: bigint;
    centralDirectoryOffset: bigint;
  } | null;
  zip64Locator: {
    diskWithZip64Eocd: number;
    zip64EocdOffset: bigint;
    totalDisks: number;
  } | null;
  eocd: {
    entriesOnDisk: number;
    totalEntries: number;
    centralDirectorySize: number;
    centralDirectoryOffset: number;
  };
};

function parseCentralDirectory(bytes: Uint8Array): ParsedCentralDirectory {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries: ParsedCentralDirectoryEntry[] = [];
  let pos = 0;

  while (
    pos + 4 <= bytes.byteLength &&
    view.getUint32(pos, true) === CENTRAL_DIRECTORY_HEADER_SIGNATURE
  ) {
    const versionMadeBy = view.getUint16(pos + 4, true);
    const versionNeeded = view.getUint16(pos + 6, true);
    const flags = view.getUint16(pos + 8, true);
    const dosTime = view.getUint16(pos + 12, true);
    const dosDate = view.getUint16(pos + 14, true);
    const crc = view.getUint32(pos + 16, true);
    const size = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const headerOffsetField = view.getUint32(pos + 42, true);
    const name = decoder.decode(
      bytes.subarray(
        pos + CENTRAL_DIRECTORY_HEADER_FIXED_SIZE,
        pos + CENTRAL_DIRECTORY_HEADER_FIXED_SIZE + nameLen
      )
    );

    let zip64RelativeOffset: bigint | null = null;
    let extraPos = pos + CENTRAL_DIRECTORY_HEADER_FIXED_SIZE + nameLen;
    const extraEnd = extraPos + extraLen;
    while (extraPos + 4 <= extraEnd) {
      const id = view.getUint16(extraPos, true);
      const dataSize = view.getUint16(extraPos + 2, true);
      if (id === ZIP64_EXTRA_FIELD_HEADER_ID) {
        expect(dataSize).toBe(8);
        zip64RelativeOffset = view.getBigUint64(extraPos + 4, true);
      }
      extraPos += 4 + dataSize;
    }

    entries.push({
      versionMadeBy,
      versionNeeded,
      flags,
      dosTime,
      dosDate,
      crc,
      size,
      name,
      headerOffsetField,
      zip64RelativeOffset,
    });
    pos = extraEnd + commentLen;
  }

  let zip64Eocd: ParsedCentralDirectory['zip64Eocd'] = null;
  let zip64Locator: ParsedCentralDirectory['zip64Locator'] = null;

  if (
    pos + 4 <= bytes.byteLength &&
    view.getUint32(pos, true) === ZIP64_END_OF_CENTRAL_DIRECTORY_SIGNATURE
  ) {
    zip64Eocd = {
      recordSize: view.getBigUint64(pos + 4, true),
      entriesOnDisk: view.getBigUint64(pos + 24, true),
      totalEntries: view.getBigUint64(pos + 32, true),
      centralDirectorySize: view.getBigUint64(pos + 40, true),
      centralDirectoryOffset: view.getBigUint64(pos + 48, true),
    };
    pos += ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE;

    expect(view.getUint32(pos, true)).toBe(ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIGNATURE);
    zip64Locator = {
      diskWithZip64Eocd: view.getUint32(pos + 4, true),
      zip64EocdOffset: view.getBigUint64(pos + 8, true),
      totalDisks: view.getUint32(pos + 16, true),
    };
    pos += ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE;
  }

  expect(view.getUint32(pos, true)).toBe(END_OF_CENTRAL_DIRECTORY_SIGNATURE);
  const eocd = {
    entriesOnDisk: view.getUint16(pos + 8, true),
    totalEntries: view.getUint16(pos + 10, true),
    centralDirectorySize: view.getUint32(pos + 12, true),
    centralDirectoryOffset: view.getUint32(pos + 16, true),
  };
  expect(pos + END_OF_CENTRAL_DIRECTORY_SIZE).toBe(bytes.byteLength);

  return { entries, zip64Eocd, zip64Locator, eocd };
}

async function buildThreePartArchive() {
  const modifiedAt = new Date('2026-12-20T11:22:34Z');
  const manifestBytes = utf8('Organizație: Prevent S.R.L.\nDată: 20.12.2026\nFișiere: 5\n');

  const partDefinitions: Array<Array<{ name: string; bytes: Uint8Array }>> = [
    [
      {
        name: 'Clienți/Prevent S.R.L/Documentație SSM/Fișă.pdf',
        bytes: utf8('%PDF-1.4\nFișă de instruire individuală\n%%EOF\n'),
      },
      {
        name: 'Clienți/Prevent S.R.L/Lucrători/Registru lucrători.csv',
        bytes: encodeCsv(['Nume', 'Telefon'], [['Popescu Ștefan', '+40 722 123 456']]),
      },
    ],
    [
      {
        name: 'Clienți arhivați/Construct Alfa S.R.L/Planuri de evacuare/Parter.pdf',
        bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x10, 0x20, 0x30]),
      },
      {
        name: 'Clienți arhivați/Construct Alfa S.R.L/Fișiere/Contract semnat.pdf',
        bytes: utf8('Contract de prestări servicii SSM și SU'),
      },
    ],
    [
      {
        name: 'Rapoarte ITM/Raport semestrial 2026.pdf',
        bytes: utf8('Raport ITM semestrul II 2026'),
      },
    ],
  ];

  const partChunksList: Uint8Array[][] = [];
  const partDescriptors: ArchivePartDescriptor[] = [];
  const expectedFiles = new Map<string, Uint8Array>([[MANIFEST_FILE_NAME, manifestBytes]]);

  for (const files of partDefinitions) {
    const writer = createPartWriter();
    const chunks: Uint8Array[] = [];
    const chunker = createPartChunker(
      (chunk) => {
        chunks.push(chunk);
      },
      { maxChunkSize: 64 }
    );

    for (const file of files) {
      expectedFiles.set(file.name, file.bytes);
      const written = writer.add({ name: file.name, bytes: file.bytes, modifiedAt });
      await chunker.write(written.header);
      await chunker.write(written.bytes);
    }
    await chunker.flush();

    partChunksList.push(chunks);
    partDescriptors.push({
      size: writer.size(),
      entries: JSON.parse(JSON.stringify(writer.entries())) as ZipEntryRecord[],
    });
  }

  const layoutInput: ArchiveLayoutInput = {
    manifestBytes,
    manifestModifiedAt: modifiedAt,
    parts: partDescriptors,
  };

  const advanceLength = archiveTotalLength(layoutInput);
  const joinData = buildArchiveJoinData(layoutInput);

  const streamPieces: Uint8Array[] = [
    joinData.manifestPrefix,
    ...partChunksList.flat(),
    joinData.centralDirectory,
  ];

  const recutChunks: Uint8Array[] = [];
  for await (const chunk of recutStream(streamPieces, { chunkSize: 128 })) {
    recutChunks.push(chunk.bytes);
  }

  const archiveBytes = concat(recutChunks);
  return { archiveBytes, advanceLength, joinData, expectedFiles };
}

describe('full archive assembly', () => {
  it('round-trips a three-part archive with Romanian diacritics through fflate unzipSync and matches advance length', async () => {
    const { archiveBytes, advanceLength, joinData, expectedFiles } = await buildThreePartArchive();

    expect(joinData.totalLength).toBe(advanceLength);
    expect(archiveBytes.byteLength).toBe(advanceLength);

    const extracted = unzipSync(archiveBytes);
    expect(Object.keys(extracted).sort()).toEqual([...expectedFiles.keys()].sort());
    for (const [name, expected] of expectedFiles) {
      expect(extracted[name]).toEqual(expected);
    }
  });

  it('passes system unzip -t verification', async (ctx) => {
    if (!hasSystemUnzip()) {
      ctx.skip('system unzip is not installed');
    }
    const { archiveBytes } = await buildThreePartArchive();
    const dir = mkdtempSync(join_(tmpdir(), 'ssm-usor-archive-'));
    const zipPath = join_(dir, 'arhiva.zip');
    try {
      writeFileSync(zipPath, archiveBytes);
      const output = execFileSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
      expect(output).toContain('No errors detected in compressed data');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('ZIP64 central directory', () => {
  it('writes ZIP64 extra fields and end records when part offsets pass 4 GiB without allocating 4 GiB', () => {
    const manifestBytes = utf8('Cuprins arhivă mare\n');
    const hugePartSize = 0x1_0000_0000;
    const part0Entry: ZipEntryRecord = {
      name: 'Clienți/Alfa S.R.L/Fișă.pdf',
      size: 128,
      crc: 0x12345678,
      flags: UTF8_FILENAME_FLAG,
      dosTime: 0x4821,
      dosDate: 0x5994,
      offset: 0,
    };
    const part1Entry: ZipEntryRecord = {
      name: 'Clienți/Beta S.R.L/Documentație SSM/Registru.csv',
      size: 256,
      crc: 0x89abcdef,
      flags: UTF8_FILENAME_FLAG,
      dosTime: 0x4822,
      dosDate: 0x5994,
      offset: 512,
    };

    const layoutInput: ArchiveLayoutInput = {
      manifestBytes,
      manifestModifiedAt: new Date('2026-12-20T12:00:00Z'),
      parts: [
        { size: hugePartSize, entries: [part0Entry] },
        { size: 4096, entries: [part1Entry] },
      ],
    };

    const advanceLength = archiveTotalLength(layoutInput);
    const joinData = buildArchiveJoinData(layoutInput);

    expect(joinData.totalLength).toBe(advanceLength);
    expect(joinData.partStartOffsets[0]).toBe(joinData.manifestPrefix.byteLength);
    expect(joinData.partStartOffsets[1]).toBe(joinData.manifestPrefix.byteLength + hugePartSize);
    expect(joinData.centralDirectoryOffset).toBe(
      joinData.manifestPrefix.byteLength + hugePartSize + 4096
    );
    expect(joinData.centralDirectoryOffset + joinData.centralDirectory.byteLength).toBe(
      advanceLength
    );

    const parsed = parseCentralDirectory(joinData.centralDirectory);
    expect(parsed.entries).toHaveLength(3);

    expect(parsed.entries[0]!.name).toBe(MANIFEST_FILE_NAME);
    expect(parsed.entries[0]!.versionNeeded).toBe(VERSION_STANDARD);
    expect(parsed.entries[0]!.headerOffsetField).toBe(0);
    expect(parsed.entries[0]!.zip64RelativeOffset).toBeNull();

    expect(parsed.entries[1]!.name).toBe(part0Entry.name);
    expect(parsed.entries[1]!.versionNeeded).toBe(VERSION_STANDARD);
    expect(parsed.entries[1]!.headerOffsetField).toBe(joinData.partStartOffsets[0]);
    expect(parsed.entries[1]!.zip64RelativeOffset).toBeNull();

    const expectedPart1AbsoluteOffset = BigInt(joinData.partStartOffsets[1]! + part1Entry.offset);
    expect(parsed.entries[2]!.name).toBe(part1Entry.name);
    expect(parsed.entries[2]!.versionMadeBy).toBe(VERSION_ZIP64);
    expect(parsed.entries[2]!.versionNeeded).toBe(VERSION_ZIP64);
    expect(parsed.entries[2]!.headerOffsetField).toBe(UINT32_MAX);
    expect(parsed.entries[2]!.zip64RelativeOffset).toBe(expectedPart1AbsoluteOffset);
    expect(parsed.entries[2]!.flags).toBe(part1Entry.flags);
    expect(parsed.entries[2]!.dosTime).toBe(part1Entry.dosTime);
    expect(parsed.entries[2]!.dosDate).toBe(part1Entry.dosDate);

    const expectedCdHeadersSize =
      joinData.centralDirectory.byteLength -
      ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE -
      ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE -
      END_OF_CENTRAL_DIRECTORY_SIZE;

    expect(parsed.zip64Eocd).toEqual({
      recordSize: 44n,
      entriesOnDisk: 3n,
      totalEntries: 3n,
      centralDirectorySize: BigInt(expectedCdHeadersSize),
      centralDirectoryOffset: BigInt(joinData.centralDirectoryOffset),
    });
    expect(parsed.zip64Locator).toEqual({
      diskWithZip64Eocd: 0,
      zip64EocdOffset: BigInt(joinData.centralDirectoryOffset + expectedCdHeadersSize),
      totalDisks: 1,
    });
    expect(parsed.eocd).toEqual({
      entriesOnDisk: 3,
      totalEntries: 3,
      centralDirectorySize: expectedCdHeadersSize,
      centralDirectoryOffset: UINT32_MAX,
    });
  });

  it('writes ZIP64 end records when entry count reaches 65,535', () => {
    const manifestBytes = utf8('Cuprins\n');
    const entries: ZipEntryRecord[] = Array.from({ length: UINT16_MAX }, (_, index) => ({
      name: `f/${index}.txt`,
      size: 0,
      crc: 0,
      flags: UTF8_FILENAME_FLAG,
      dosTime: 0,
      dosDate: 0x0021,
      offset: index * 40,
    }));

    const layoutInput: ArchiveLayoutInput = {
      manifestBytes,
      manifestModifiedAt: new Date('2026-12-20T12:00:00Z'),
      parts: [{ size: entries.length * 40, entries }],
    };

    const advanceLength = archiveTotalLength(layoutInput);
    const joinData = buildArchiveJoinData(layoutInput);
    expect(joinData.totalLength).toBe(advanceLength);

    const parsed = parseCentralDirectory(joinData.centralDirectory);
    const expectedTotalEntries = UINT16_MAX + 1;
    expect(parsed.entries).toHaveLength(expectedTotalEntries);
    expect(parsed.zip64Eocd?.totalEntries).toBe(BigInt(expectedTotalEntries));
    expect(parsed.zip64Locator?.totalDisks).toBe(1);
    expect(parsed.eocd.entriesOnDisk).toBe(UINT16_MAX);
    expect(parsed.eocd.totalEntries).toBe(UINT16_MAX);
  });
});

describe('ZIP64 archive read by an independent reader', () => {
  it('passes system unzip -t on a sparse archive whose second part starts past 4 GiB', (ctx) => {
    if (!hasSystemUnzip()) {
      ctx.skip('system unzip is not installed');
    }
    const modifiedAt = new Date('2026-12-20T12:00:00Z');
    const first = createPartWriter().add({
      name: 'Clienți/Prevent S.R.L/Fișă.pdf',
      bytes: utf8('prima'),
      modifiedAt,
    });
    const second = createPartWriter().add({
      name: 'Clienți arhivați/Ușor S.R.L/Notă.txt',
      bytes: utf8('a doua'),
      modifiedAt,
    });
    const gapPartSize = 4_500_000_000;
    const join = buildArchiveJoinData({
      manifestBytes: utf8('Cuprins'),
      manifestModifiedAt: modifiedAt,
      parts: [
        { size: gapPartSize, entries: [first.entry] },
        { size: second.header.byteLength + second.bytes.byteLength, entries: [second.entry] },
      ],
    });

    const dir = mkdtempSync(join_(tmpdir(), 'zip64-'));
    const zipPath = join_(dir, 'arhivă.zip');
    const fd = openSync(zipPath, 'w');
    try {
      writeSync(fd, join.manifestPrefix, 0, join.manifestPrefix.byteLength, 0);
      writeSync(fd, concat([first.header, first.bytes]), 0, undefined, join.partStartOffsets[0]!);
      writeSync(fd, concat([second.header, second.bytes]), 0, undefined, join.partStartOffsets[1]!);
      writeSync(
        fd,
        join.centralDirectory,
        0,
        join.centralDirectory.byteLength,
        join.centralDirectoryOffset
      );
      ftruncateSync(fd, join.totalLength);
      closeSync(fd);
      const output = execFileSync('unzip', ['-t', zipPath], { encoding: 'utf8' });
      expect(output).toContain('No errors detected');
      expect(output.match(/\bOK\b/g)).toHaveLength(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
