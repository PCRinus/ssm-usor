import { crc32 } from './crc32';
import {
  assertValidEntryName,
  assertValidEntrySize,
  CENTRAL_DIRECTORY_HEADER_FIXED_SIZE,
  CENTRAL_DIRECTORY_HEADER_SIGNATURE,
  dosDateTime,
  encodeLocalFileHeader,
  END_OF_CENTRAL_DIRECTORY_SIGNATURE,
  END_OF_CENTRAL_DIRECTORY_SIZE,
  LOCAL_FILE_HEADER_FIXED_SIZE,
  STORE_COMPRESSION_METHOD,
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
  ZIP64_OFFSET_EXTRA_FIELD_SIZE,
  type ZipEntryRecord,
} from './zip-format';

export const MANIFEST_FILE_NAME = 'Cuprins.txt';

export type ArchivePartDescriptor = {
  size: number;
  entries: readonly ZipEntryRecord[];
  startOffset?: number;
};

export type ArchiveLayoutInput = {
  manifestBytes: Uint8Array;
  // Stored on the export row with the manifest bytes: a continued join must repeat the time it
  // already wrote in the local header.
  manifestModifiedAt: Date;
  parts: readonly ArchivePartDescriptor[];
};

export type ArchiveJoinData = {
  manifestPrefix: Uint8Array;
  centralDirectory: Uint8Array;
  totalLength: number;
  partStartOffsets: readonly number[];
  centralDirectoryOffset: number;
};

type PlannedEntry = {
  entry: ZipEntryRecord;
  nameBytes: Uint8Array;
  absoluteOffset: number;
  needsZip64Offset: boolean;
};

type PlannedArchive = {
  manifestNameBytes: Uint8Array;
  manifestEntry: ZipEntryRecord;
  entries: PlannedEntry[];
  partStartOffsets: number[];
  centralDirectoryOffset: number;
  centralDirectoryHeadersSize: number;
  needsZip64EndRecords: boolean;
  totalLength: number;
};

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
}

function planArchive(input: ArchiveLayoutInput, computeManifestCrc: boolean): PlannedArchive {
  const manifestNameBytes = assertValidEntryName(MANIFEST_FILE_NAME);
  const manifestSize = input.manifestBytes.byteLength;
  assertValidEntrySize(manifestSize);

  const { dosTime, dosDate } = dosDateTime(input.manifestModifiedAt);
  const manifestEntry: ZipEntryRecord = {
    name: MANIFEST_FILE_NAME,
    size: manifestSize,
    crc: computeManifestCrc ? crc32(input.manifestBytes) : 0,
    flags: UTF8_FILENAME_FLAG,
    dosTime,
    dosDate,
    offset: 0,
  };

  const manifestPrefixSize =
    LOCAL_FILE_HEADER_FIXED_SIZE + manifestNameBytes.byteLength + manifestSize;

  const entries: PlannedEntry[] = [
    {
      entry: manifestEntry,
      nameBytes: manifestNameBytes,
      absoluteOffset: 0,
      needsZip64Offset: false,
    },
  ];

  const partStartOffsets: number[] = [];
  let cursor = manifestPrefixSize;
  let anyEntryNeedsZip64 = false;

  for (const part of input.parts) {
    assertNonNegativeInteger(part.size, 'Part size');
    const partStart = part.startOffset ?? cursor;
    assertNonNegativeInteger(partStart, 'Part start offset');
    partStartOffsets.push(partStart);

    for (const entry of part.entries) {
      const nameBytes = assertValidEntryName(entry.name);
      assertValidEntrySize(entry.size);
      assertNonNegativeInteger(entry.offset, 'Entry offset');
      const absoluteOffset = partStart + entry.offset;
      assertNonNegativeInteger(absoluteOffset, 'Entry archive offset');
      const needsZip64Offset = absoluteOffset >= UINT32_MAX;
      if (needsZip64Offset) anyEntryNeedsZip64 = true;
      entries.push({ entry, nameBytes, absoluteOffset, needsZip64Offset });
    }

    cursor = partStart + part.size;
  }

  const centralDirectoryOffset = cursor;
  let centralDirectoryHeadersSize = 0;
  for (const planned of entries) {
    centralDirectoryHeadersSize +=
      CENTRAL_DIRECTORY_HEADER_FIXED_SIZE +
      planned.nameBytes.byteLength +
      (planned.needsZip64Offset ? ZIP64_OFFSET_EXTRA_FIELD_SIZE : 0);
  }

  const needsZip64EndRecords =
    anyEntryNeedsZip64 ||
    entries.length >= UINT16_MAX ||
    centralDirectoryHeadersSize >= UINT32_MAX ||
    centralDirectoryOffset >= UINT32_MAX ||
    centralDirectoryOffset + centralDirectoryHeadersSize + END_OF_CENTRAL_DIRECTORY_SIZE >=
      UINT32_MAX;

  const endRecordsSize = needsZip64EndRecords
    ? ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE +
      ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE +
      END_OF_CENTRAL_DIRECTORY_SIZE
    : END_OF_CENTRAL_DIRECTORY_SIZE;

  const totalLength = centralDirectoryOffset + centralDirectoryHeadersSize + endRecordsSize;

  return {
    manifestNameBytes,
    manifestEntry,
    entries,
    partStartOffsets,
    centralDirectoryOffset,
    centralDirectoryHeadersSize,
    needsZip64EndRecords,
    totalLength,
  };
}

export function archiveTotalLength(input: ArchiveLayoutInput): number {
  return planArchive(input, false).totalLength;
}

export function buildArchiveJoinData(input: ArchiveLayoutInput): ArchiveJoinData {
  const plan = planArchive(input, true);

  const manifestHeader = encodeLocalFileHeader(plan.manifestNameBytes, plan.manifestEntry);
  const manifestPrefix = new Uint8Array(manifestHeader.byteLength + input.manifestBytes.byteLength);
  manifestPrefix.set(manifestHeader, 0);
  manifestPrefix.set(input.manifestBytes, manifestHeader.byteLength);

  const endRecordsSize = plan.needsZip64EndRecords
    ? ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE +
      ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE +
      END_OF_CENTRAL_DIRECTORY_SIZE
    : END_OF_CENTRAL_DIRECTORY_SIZE;

  const centralDirectory = new Uint8Array(plan.centralDirectoryHeadersSize + endRecordsSize);
  const view = new DataView(centralDirectory.buffer);
  let pos = 0;

  for (const { entry, nameBytes, absoluteOffset, needsZip64Offset } of plan.entries) {
    const version = needsZip64Offset ? VERSION_ZIP64 : VERSION_STANDARD;
    view.setUint32(pos, CENTRAL_DIRECTORY_HEADER_SIGNATURE, true);
    view.setUint16(pos + 4, version, true);
    view.setUint16(pos + 6, version, true);
    view.setUint16(pos + 8, entry.flags, true);
    view.setUint16(pos + 10, STORE_COMPRESSION_METHOD, true);
    view.setUint16(pos + 12, entry.dosTime, true);
    view.setUint16(pos + 14, entry.dosDate, true);
    view.setUint32(pos + 16, entry.crc, true);
    view.setUint32(pos + 20, entry.size, true);
    view.setUint32(pos + 24, entry.size, true);
    view.setUint16(pos + 28, nameBytes.byteLength, true);
    view.setUint16(pos + 30, needsZip64Offset ? ZIP64_OFFSET_EXTRA_FIELD_SIZE : 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, needsZip64Offset ? UINT32_MAX : absoluteOffset, true);
    pos += CENTRAL_DIRECTORY_HEADER_FIXED_SIZE;

    centralDirectory.set(nameBytes, pos);
    pos += nameBytes.byteLength;

    if (needsZip64Offset) {
      // APPNOTE 4.5.3: only fields set to 0xFFFFFFFF in the header may appear in the ZIP64 extra
      // field. Entry sizes stay below 4 GiB, so only the 8-byte relative header offset is written.
      view.setUint16(pos, ZIP64_EXTRA_FIELD_HEADER_ID, true);
      view.setUint16(pos + 2, 8, true);
      view.setBigUint64(pos + 4, BigInt(absoluteOffset), true);
      pos += ZIP64_OFFSET_EXTRA_FIELD_SIZE;
    }
  }

  const totalEntries = plan.entries.length;

  if (plan.needsZip64EndRecords) {
    const zip64EocdOffset = plan.centralDirectoryOffset + plan.centralDirectoryHeadersSize;

    view.setUint32(pos, ZIP64_END_OF_CENTRAL_DIRECTORY_SIGNATURE, true);
    view.setBigUint64(pos + 4, BigInt(ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE - 12), true);
    view.setUint16(pos + 12, VERSION_ZIP64, true);
    view.setUint16(pos + 14, VERSION_ZIP64, true);
    view.setUint32(pos + 16, 0, true);
    view.setUint32(pos + 20, 0, true);
    view.setBigUint64(pos + 24, BigInt(totalEntries), true);
    view.setBigUint64(pos + 32, BigInt(totalEntries), true);
    view.setBigUint64(pos + 40, BigInt(plan.centralDirectoryHeadersSize), true);
    view.setBigUint64(pos + 48, BigInt(plan.centralDirectoryOffset), true);
    pos += ZIP64_END_OF_CENTRAL_DIRECTORY_SIZE;

    view.setUint32(pos, ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIGNATURE, true);
    view.setUint32(pos + 4, 0, true);
    view.setBigUint64(pos + 8, BigInt(zip64EocdOffset), true);
    // Total number of disks is 1-based, unlike the 0-based disk indices around it.
    view.setUint32(pos + 16, 1, true);
    pos += ZIP64_END_OF_CENTRAL_DIRECTORY_LOCATOR_SIZE;
  }

  const eocdEntries = totalEntries >= UINT16_MAX ? UINT16_MAX : totalEntries;
  const eocdCdSize =
    plan.centralDirectoryHeadersSize >= UINT32_MAX ? UINT32_MAX : plan.centralDirectoryHeadersSize;
  const eocdCdOffset =
    plan.centralDirectoryOffset >= UINT32_MAX ? UINT32_MAX : plan.centralDirectoryOffset;

  view.setUint32(pos, END_OF_CENTRAL_DIRECTORY_SIGNATURE, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, eocdEntries, true);
  view.setUint16(pos + 10, eocdEntries, true);
  view.setUint32(pos + 12, eocdCdSize, true);
  view.setUint32(pos + 16, eocdCdOffset, true);
  view.setUint16(pos + 20, 0, true);

  return {
    manifestPrefix,
    centralDirectory,
    totalLength: plan.totalLength,
    partStartOffsets: plan.partStartOffsets,
    centralDirectoryOffset: plan.centralDirectoryOffset,
  };
}
