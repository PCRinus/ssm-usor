const phoneCharsOnly = /^[+\d\s().-]+$/;

function groupDigits(digits: string): string[] {
  const groups: string[] = [];
  let index = 0;
  while (index < digits.length) {
    const remaining = digits.length - index;
    const take = remaining === 4 ? 4 : Math.min(3, remaining);
    groups.push(digits.slice(index, index + take));
    index += take;
  }
  return groups;
}

// Replaces leading "+" with "00" and groups digits with spaces so spreadsheets keep the cell
// as text, preserving leading zeros and avoiding formula parsing.
export function formatExportPhone(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!phoneCharsOnly.test(trimmed)) return trimmed;

  const rawDigits = trimmed.replace(/\D/g, '');
  if (!rawDigits) return trimmed;

  const normalized = trimmed.startsWith('+') ? `00${rawDigits}` : rawDigits;

  if (normalized.startsWith('00') && normalized.length > 4) {
    const prefixLength = normalized.startsWith('001') || normalized.startsWith('007') ? 3 : 4;
    const prefix = normalized.slice(0, prefixLength);
    const rest = normalized.slice(prefixLength);
    return rest ? [prefix, ...groupDigits(rest)].join(' ') : prefix;
  }

  if (normalized.startsWith('0') && normalized.length >= 7) {
    return [normalized.slice(0, 4), ...groupDigits(normalized.slice(4))].join(' ');
  }

  return normalized.length >= 4 ? groupDigits(normalized).join(' ') : normalized;
}
