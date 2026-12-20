import { type CsvCellValue, encodeCsv } from '../archive/csv';
import { sanitizeFileName, sanitizeFolderName } from '../archive/names';
import { type ArchiveFileSource, compareArchiveFileKeys } from '../slice-source';

// Match each bucket's file_size_limit in supabase/migrations.
export const documentsBucketMaxBytes = 20 * 1024 * 1024;
export const clientFilesBucketMaxBytes = 25 * 1024 * 1024;
export const workAccidentStatementsBucketMaxBytes = 25 * 1024 * 1024;
export const billingInvoicesBucketMaxBytes = 5 * 1024 * 1024;
const generatedCsvAdmissionBytes = 1024 * 1024;

export class PathRegistry {
  private readonly usedByFolder = new Map<string, Set<string>>();

  private usedFor(parentPath: string): Set<string> {
    let used = this.usedByFolder.get(parentPath);
    if (!used) {
      used = new Set<string>();
      this.usedByFolder.set(parentPath, used);
    }
    return used;
  }

  // Reserve only leaf file names from earlier parts so continuations re-enter existing folders
  // without bumping their suffixes while still guaranteeing unique file names across parts.
  seedFiles(existingPaths: readonly string[]): void {
    for (const fullPath of existingPaths) {
      const normalized = fullPath.replace(/^\/+|\/+$/g, '');
      if (!normalized) continue;
      const slash = normalized.lastIndexOf('/');
      const parent = slash === -1 ? '' : normalized.slice(0, slash);
      const leaf = slash === -1 ? normalized : normalized.slice(slash + 1);
      if (leaf) this.usedFor(parent).add(leaf);
    }
  }

  reserveFolder(fullFolderPath: string): void {
    const normalized = fullFolderPath.replace(/^\/+|\/+$/g, '');
    if (!normalized) return;
    const slash = normalized.lastIndexOf('/');
    const parent = slash === -1 ? '' : normalized.slice(0, slash);
    const leaf = slash === -1 ? normalized : normalized.slice(slash + 1);
    if (leaf) this.usedFor(parent).add(leaf);
  }

  folder(parentPath: string, rawName: string, maxLength?: number): string {
    const normalizedParent = parentPath.replace(/^\/+|\/+$/g, '');
    const used = this.usedFor(normalizedParent);
    const segment = sanitizeFolderName(rawName, {
      parentPath: normalizedParent,
      maxLength,
      used,
    });
    used.add(segment);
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
    used.add(segment);
    return normalizedParent ? `${normalizedParent}/${segment}` : segment;
  }
}

export function shouldSkipKey(key: string, afterKey: string | undefined): boolean {
  return afterKey !== undefined && compareArchiveFileKeys(key, afterKey) <= 0;
}

export function dateOf(iso: string | null | undefined, fallback: Date): Date {
  if (!iso) return fallback;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? fallback : new Date(parsed);
}

export function csvFile(
  key: string,
  path: string,
  headers: readonly string[],
  rows: readonly (readonly CsvCellValue[])[],
  modifiedAt: Date
): ArchiveFileSource {
  return {
    key,
    path,
    size: null,
    maxBytes: generatedCsvAdmissionBytes,
    modifiedAt,
    read: async () => encodeCsv(headers, rows),
  };
}

export function cellString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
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
