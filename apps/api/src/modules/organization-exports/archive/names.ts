export const DEFAULT_MAX_PATH_LENGTH = 200;

export type SanitizeNameOptions = {
  parentPath?: string;
  maxPathLength?: number;
  maxLength?: number;
  used?: ReadonlySet<string>;
};

const FORBIDDEN_WINDOWS_CHARS = new Set(['<', '>', ':', '"', '/', '\\', '|', '?', '*']);
const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i;
const MAX_EXTENSION_LENGTH = 16;

function replaceForbiddenChars(raw: string): string {
  let result = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || FORBIDDEN_WINDOWS_CHARS.has(ch)) {
      result += ' ';
    } else {
      result += ch;
    }
  }
  return result.replace(/\s+/g, ' ').trim();
}

function stripTrailingDotsAndSpaces(value: string): string {
  return value.replace(/[. ]+$/, '');
}

function sliceUtf16Safe(value: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  if (value.length <= maxLength) return value;
  let end = maxLength;
  const lastCode = value.charCodeAt(end - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    end -= 1;
  }
  return value.slice(0, end);
}

function avoidReservedBase(base: string, maxLength: number): string {
  // Windows rejects reserved device names even with extensions or trailing spaces before a dot.
  const dotIndex = base.indexOf('.');
  const head = (dotIndex === -1 ? base : base.slice(0, dotIndex)).trimEnd();
  if (!WINDOWS_RESERVED_NAME.test(head)) return base;

  const marker = '_';
  if (dotIndex !== -1) {
    const tail = base.slice(dotIndex);
    const maxHead = maxLength - tail.length - marker.length;
    if (maxHead >= 1) {
      return `${sliceUtf16Safe(head, maxHead)}${marker}${tail}`;
    }
  }
  const kept = stripTrailingDotsAndSpaces(sliceUtf16Safe(base, maxLength - marker.length));
  return `${kept}${marker}`;
}

function resolveAvailableLength(options?: SanitizeNameOptions): number {
  const maxPathLength = options?.maxPathLength ?? DEFAULT_MAX_PATH_LENGTH;
  if (!Number.isSafeInteger(maxPathLength) || maxPathLength <= 0) {
    throw new RangeError('maxPathLength must be a positive safe integer');
  }

  const normalizedParent = options?.parentPath ? options.parentPath.replace(/^\/+|\/+$/g, '') : '';
  const prefixLength = normalizedParent.length > 0 ? normalizedParent.length + 1 : 0;
  let available = maxPathLength - prefixLength;

  if (options?.maxLength !== undefined) {
    if (!Number.isSafeInteger(options.maxLength) || options.maxLength <= 0) {
      throw new RangeError('maxLength must be a positive safe integer');
    }
    available = Math.min(available, options.maxLength);
  }

  if (available <= 0) {
    throw new RangeError(
      `Parent path "${normalizedParent}" leaves no room within ${maxPathLength} characters`
    );
  }

  return available;
}

function splitExtension(cleaned: string, availableLength: number): { stem: string; ext: string } {
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot <= 0) {
    return { stem: cleaned, ext: '' };
  }
  const candidateExt = cleaned.slice(lastDot);
  if (
    candidateExt.length <= 1 ||
    candidateExt.length > MAX_EXTENSION_LENGTH ||
    candidateExt.length >= availableLength ||
    /\s/.test(candidateExt)
  ) {
    return { stem: cleaned, ext: '' };
  }
  const stem = stripTrailingDotsAndSpaces(cleaned.slice(0, lastDot));
  return { stem, ext: candidateExt };
}

function buildCandidate(
  stem: string,
  ext: string,
  suffix: string,
  fallback: string,
  availableLength: number
): string {
  const maxStemLength = availableLength - ext.length - suffix.length;
  if (maxStemLength <= 0) {
    throw new RangeError(`No room left to fit "${suffix}${ext}" within ${availableLength} chars`);
  }

  let base = stripTrailingDotsAndSpaces(sliceUtf16Safe(stem, maxStemLength));
  if (base.length === 0) {
    base = sliceUtf16Safe(fallback, maxStemLength);
  }
  base = avoidReservedBase(base, maxStemLength);
  base = stripTrailingDotsAndSpaces(base);
  if (base.length === 0) {
    base = '_';
  }
  return `${base}${suffix}${ext}`;
}

function lowercaseUsedSet(used?: ReadonlySet<string>): Set<string> | null {
  if (!used || used.size === 0) return null;
  const normalized = new Set<string>();
  for (const name of used) {
    normalized.add(name.toLowerCase());
  }
  return normalized;
}

function sanitizeSegment(
  rawName: string,
  hasExtension: boolean,
  fallback: string,
  options?: SanitizeNameOptions
): string {
  const availableLength = resolveAvailableLength(options);
  const cleaned = stripTrailingDotsAndSpaces(replaceForbiddenChars(rawName));

  let stem: string;
  let ext: string;
  if (hasExtension) {
    ({ stem, ext } = splitExtension(cleaned, availableLength));
  } else {
    stem = cleaned;
    ext = '';
  }

  const usedLower = lowercaseUsedSet(options?.used);
  const first = buildCandidate(stem, ext, '', fallback, availableLength);
  if (!usedLower || !usedLower.has(first.toLowerCase())) {
    return first;
  }

  for (let n = 2; ; n++) {
    const candidate = buildCandidate(stem, ext, ` (${n})`, fallback, availableLength);
    if (!usedLower.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

export function sanitizeFolderName(rawName: string, options?: SanitizeNameOptions): string {
  return sanitizeSegment(rawName, false, 'dosar', options);
}

export function sanitizeFileName(rawName: string, options?: SanitizeNameOptions): string {
  return sanitizeSegment(rawName, true, 'fisier', options);
}
