import { describe, expect, it } from 'vitest';

import { DEFAULT_MAX_PATH_LENGTH, sanitizeFileName, sanitizeFolderName } from './names';

describe('sanitizeFolderName', () => {
  it('replaces Windows-forbidden and control characters and drops trailing dots and spaces', () => {
    expect(sanitizeFolderName('Prevent S.R.L.')).toBe('Prevent S.R.L');
    expect(sanitizeFolderName('Prevent S.R.L. . ')).toBe('Prevent S.R.L');
    expect(sanitizeFolderName('A<B>C:D"E/F\\G|H?I*J')).toBe('A B C D E F G H I J');
    expect(sanitizeFolderName('Linia\x001\x1f\t\n2\x7f')).toBe('Linia 1 2');
    expect(sanitizeFolderName('   ???...   ')).toBe('dosar');
  });

  it('avoids Windows reserved device names including case-insensitive and dotted variants', () => {
    for (const reserved of ['CON', 'prn', 'Aux', 'NUL', 'COM1', 'com9', 'LPT1', 'lpt9']) {
      const sanitized = sanitizeFolderName(reserved);
      expect(sanitized.toUpperCase()).not.toBe(reserved.toUpperCase());
    }
    expect(sanitizeFolderName('CON.firma')).toBe('CON_.firma');
    expect(sanitizeFolderName('COM10')).toBe('COM10');
    expect(sanitizeFolderName('CONSOLIDAT', { maxLength: 3 })).toBe('CO_');
  });

  it('cuts names to stay within the max path length and deduplicates after cutting', () => {
    expect(DEFAULT_MAX_PATH_LENGTH).toBe(200);

    const parentPath = 'Clienți';
    const longA = `${'A'.repeat(220)} 1`;
    const longB = `${'A'.repeat(220)} 2`;

    const first = sanitizeFolderName(longA, { parentPath });
    expect(`${parentPath}/${first}`.length).toBeLessThanOrEqual(200);

    const used = new Set([first.toLowerCase()]);
    const second = sanitizeFolderName(longB, { parentPath, used });
    expect(second.endsWith(' (2)')).toBe(true);
    expect(`${parentPath}/${second}`.length).toBeLessThanOrEqual(200);

    used.add(second.toLowerCase());
    const third = sanitizeFolderName(longB, { parentPath, used });
    expect(third.endsWith(' (3)')).toBe(true);
    expect(`${parentPath}/${third}`.length).toBeLessThanOrEqual(200);
  });

  it('matches already-used names case-insensitively', () => {
    const used = new Set(['prevent s.r.l']);
    expect(sanitizeFolderName('prevent s.r.l.', { used })).toBe('prevent s.r.l (2)');
  });
});

describe('sanitizeFileName', () => {
  it('preserves extensions while sanitizing stems and deduplicating before the extension', () => {
    expect(sanitizeFileName('Fișă: 01/2026.pdf')).toBe('Fișă 01 2026.pdf');
    expect(sanitizeFileName('Prevent S.R.L..pdf')).toBe('Prevent S.R.L.pdf');
    expect(sanitizeFileName('NUL.pdf')).toBe('NUL_.pdf');
    expect(sanitizeFileName('lpt3.docx')).toBe('lpt3_.docx');
    expect(sanitizeFileName('CON.tar.gz')).toBe('CON_.tar.gz');

    const used = new Set<string>();
    const first = sanitizeFileName('Fișă.pdf', { used });
    used.add(first.toLowerCase());
    const second = sanitizeFileName('fișă.pdf', { used });
    used.add(second.toLowerCase());
    const third = sanitizeFileName('FIȘĂ.PDF', { used });

    expect(first).toBe('Fișă.pdf');
    expect(second).toBe('fișă (2).pdf');
    expect(third).toBe('FIȘĂ (3).PDF');
  });

  it('keeps the full path within a configurable maximum including the deduplication suffix', () => {
    const parentPath = 'Clienți/Prevent S.R.L/Documentație SSM';
    const raw = `${'Documentație foarte lungă '.repeat(12)}.docx`;

    const first = sanitizeFileName(raw, { parentPath, maxPathLength: 100 });
    expect(first.endsWith('.docx')).toBe(true);
    expect(`${parentPath}/${first}`.length).toBeLessThanOrEqual(100);

    const used = new Set([first.toLowerCase()]);
    const second = sanitizeFileName(raw, { parentPath, maxPathLength: 100, used });
    expect(second.endsWith(' (2).docx')).toBe(true);
    expect(`${parentPath}/${second}`.length).toBeLessThanOrEqual(100);
    expect(second).not.toBe(first);
  });

  it('handles extensionless files and numbered titles without confusing dots for extensions', () => {
    const used = new Set(['1. raport anual']);
    expect(sanitizeFileName('1. Raport anual', { used })).toBe('1. Raport anual (2)');
    expect(sanitizeFileName('???')).toBe('fisier');
  });

  it('throws when the parent path leaves no room within maxPathLength', () => {
    expect(() =>
      sanitizeFileName('a.pdf', { parentPath: 'a'.repeat(200), maxPathLength: 200 })
    ).toThrow(RangeError);
  });
});
