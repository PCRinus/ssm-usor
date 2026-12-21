import { type CsvCellValue, encodeCsv } from '../archive/csv';
import { sanitizeFileName, sanitizeFolderName } from '../archive/names';
import type { ArchiveFileSource } from '../slice-source';

// Match each bucket's file_size_limit in supabase/migrations.
export const documentsBucketMaxBytes = 20 * 1024 * 1024;
// The app draws these PDFs itself, a few pages each. Budgeted at the bucket's cap they would be
// read one at a time, and a client with a thousand of them would outlast the queue's 15 minutes.
export const signedSheetExpectedBytes = 1024 * 1024;
// Fills the read budget, so nothing else runs beside it: the PDF Worker converts one document at
// a time, and a conversion queued behind five others runs out its timeout.
export const drawnAloneBytes = 16 * 1024 * 1024;
export const clientFilesBucketMaxBytes = 25 * 1024 * 1024;
export const workAccidentStatementsBucketMaxBytes = 25 * 1024 * 1024;
export const billingInvoicesBucketMaxBytes = 5 * 1024 * 1024;

export function boundedReadLimit(size: number | null, bucketCap: number): number {
  return size !== null && size >= 0 ? Math.min(size, bucketCap) : bucketCap;
}

export class PathRegistry {
  private readonly usedByFolder = new Map<string, Set<string>>();

  private usedFor(parentPath: string): Set<string> {
    const key = parentPath.toLowerCase();
    let used = this.usedByFolder.get(key);
    if (!used) {
      used = new Set<string>();
      this.usedByFolder.set(key, used);
    }
    return used;
  }

  folder(parentPath: string, rawName: string, maxLength?: number): string {
    const normalizedParent = parentPath.replace(/^\/+|\/+$/g, '');
    const used = this.usedFor(normalizedParent);
    const segment = sanitizeFolderName(rawName, {
      parentPath: normalizedParent,
      maxLength,
      used,
    });
    used.add(segment.toLowerCase());
    return normalizedParent ? `${normalizedParent}/${segment}` : segment;
  }

  file(parentPath: string, rawName: string, maxLength?: number): string {
    const normalizedParent = parentPath.replace(/^\/+|\/+$/g, '');
    const used = this.usedFor(normalizedParent);
    const segment = sanitizeFileName(rawName, {
      parentPath: normalizedParent,
      maxLength,
      used,
    });
    used.add(segment.toLowerCase());
    return normalizedParent ? `${normalizedParent}/${segment}` : segment;
  }
}

export function dateOf(iso: string | null | undefined, fallback: Date): Date {
  if (!iso) return fallback;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? fallback : new Date(parsed);
}

export function csvFile(
  path: string,
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[],
  modifiedAt: Date
): ArchiveFileSource {
  return csvBytesFile(path, () => encodeCsv(headers, rows), modifiedAt);
}

export function csvBytesFile(
  path: string,
  build: () => Uint8Array,
  modifiedAt: Date
): ArchiveFileSource {
  return {
    path,
    size: null,
    modifiedAt,
    read: async () => build(),
  };
}

export function extensionFromFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return '';
  const ext = fileName.slice(dot).toLowerCase();
  return ext.length <= 16 && !/\s/.test(ext) ? ext : '';
}

export function folderWithSuffix(
  rawBase: string,
  rawSuffix: string,
  maxLength: number,
  maxSuffixLength = 16
): string {
  const cleanSuffix = sanitizeFolderName(rawSuffix, { maxLength: maxSuffixLength });
  const suffixPart = ` (${cleanSuffix})`;
  const room = Math.max(1, maxLength - suffixPart.length);
  const cleanBase = sanitizeFolderName(rawBase, { maxLength: room });
  return `${cleanBase}${suffixPart}`;
}
