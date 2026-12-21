import { describe, expect, it } from 'vitest';

import { formatExportPhone } from './phone';

describe('formatExportPhone', () => {
  it('replaces a leading plus with 00 and groups Romanian numbers by spaces', () => {
    expect(formatExportPhone('+40721000000')).toBe('0040 721 000 000');
    expect(formatExportPhone('+40722111222')).toBe('0040 722 111 222');
    expect(formatExportPhone('0040721000000')).toBe('0040 721 000 000');
  });

  it('normalizes numbers already stored with spaces or punctuation', () => {
    expect(formatExportPhone('+40 721 000 000')).toBe('0040 721 000 000');
    expect(formatExportPhone('+40 (21) 312-3456')).toBe('0040 213 123 456');
    expect(formatExportPhone('0721 000 000')).toBe('0721 000 000');
    expect(formatExportPhone('0721000000')).toBe('0721 000 000');
  });

  it('formats non-Romanian international numbers with 00 and spaces', () => {
    expect(formatExportPhone('+447911123456')).toBe('0044 791 112 3456');
    expect(formatExportPhone('+49 30 1234567')).toBe('0049 301 234 567');
    expect(formatExportPhone('+33 6 12 34 56 78')).toBe('0033 612 345 678');
    expect(formatExportPhone('+1 (415) 555-0199')).toBe('001 415 555 0199');
  });

  it('returns empty string for blank values and leaves non-phone text untouched', () => {
    expect(formatExportPhone(null)).toBe('');
    expect(formatExportPhone(undefined)).toBe('');
    expect(formatExportPhone('   ')).toBe('');
    expect(formatExportPhone('int. 104')).toBe('int. 104');
  });
});
