import { describe, expect, it } from 'vitest';

import { archiveFileName, planClientFolderNames, planExportParts } from './planning';

const hasNoLoneSurrogates = (value: string) =>
  new TextDecoder().decode(new TextEncoder().encode(value)) === value;

describe('organization export planning', () => {
  it('avoids Windows-reserved names, trailing dots, and broken surrogate pairs in client folders', () => {
    const emojiAtBoundary = `${'A'.repeat(79)}😀`;
    const names = planClientFolderNames([
      { id: '1', legal_name: 'CON', cui: null, archived_at: null },
      { id: '2', legal_name: 'NUL.txt', cui: null, archived_at: null },
      { id: '3', legal_name: 'S.C. Exemplu: "Test"/Nord S.R.L... ', cui: null, archived_at: null },
      { id: '4', legal_name: emojiAtBoundary, cui: null, archived_at: null },
      { id: '5', legal_name: '   ...   ', cui: null, archived_at: null },
    ]);

    expect(names.get('1')).toBe('Clienți/CON_');
    expect(names.get('2')).toBe('Clienți/NUL_.txt');
    expect(names.get('3')).toBe('Clienți/S.C. Exemplu Test Nord S.R.L');
    const cut = names.get('4')!;
    expect(cut).toBe(`Clienți/${'A'.repeat(79)}`);
    expect(hasNoLoneSurrogates(cut)).toBe(true);
    expect(names.get('5')).toBe('Clienți/dosar');
  });

  it('disambiguates duplicate client names by CUI, then by number, separately for active and archived', () => {
    const clients = [
      { id: '1', legal_name: 'Alfa S.R.L.', cui: '111', archived_at: null },
      { id: '2', legal_name: 'Alfa S.R.L.', cui: '222', archived_at: null },
      { id: '3', legal_name: 'Alfa S.R.L.', cui: null, archived_at: null },
      { id: '4', legal_name: 'Alfa S.R.L.', cui: null, archived_at: null },
      { id: '5', legal_name: 'Alfa S.R.L.', cui: '333', archived_at: '2026-10-01T00:00:00Z' },
    ];

    const names = planClientFolderNames(clients);

    expect(names.get('1')).toBe('Clienți/Alfa S.R.L (111)');
    expect(names.get('2')).toBe('Clienți/Alfa S.R.L (222)');
    expect(names.get('3')).toBe('Clienți/Alfa S.R.L');
    expect(names.get('4')).toBe('Clienți/Alfa S.R.L (2)');
    expect(names.get('5')).toBe('Clienți arhivați/Alfa S.R.L');
  });

  it('keeps long truncated client names unique without splitting surrogate pairs', () => {
    const longName = `${'A'.repeat(70)}😀${'B'.repeat(20)} S.R.L.`;
    const names = planClientFolderNames([
      { id: '1', legal_name: longName, cui: '1001', archived_at: null },
      { id: '2', legal_name: longName, cui: '1002', archived_at: null },
    ]);

    const first = names.get('1')!;
    const second = names.get('2')!;
    expect(first.startsWith('Clienți/')).toBe(true);
    expect(second.startsWith('Clienți/')).toBe(true);
    expect(first.slice('Clienți/'.length).length).toBeLessThanOrEqual(80);
    expect(second.slice('Clienți/'.length).length).toBeLessThanOrEqual(80);
    expect(hasNoLoneSurrogates(first)).toBe(true);
    expect(hasNoLoneSurrogates(second)).toBe(true);
    expect(first).not.toBe(second);
    expect(first).toContain('(1001)');
    expect(second).toContain('(1002)');
  });

  it('plans client slices and ticked organization-level slices in order', () => {
    const parts = planExportParts(
      [
        { id: 'c2', legal_name: 'Zeta SRL', cui: '2', archived_at: null },
        { id: 'c1', legal_name: 'Beta SRL', cui: '1', archived_at: null },
        { id: 'c3', legal_name: 'Arhivat SRL', cui: '3', archived_at: '2026-09-01T00:00:00Z' },
      ],
      ['client_documentation', 'invoices', 'library']
    );

    expect(parts).toEqual([
      { slice_kind: 'client', client_id: 'c1', folder_name: 'Clienți/Beta SRL', part_order: 0 },
      { slice_kind: 'client', client_id: 'c2', folder_name: 'Clienți/Zeta SRL', part_order: 1 },
      {
        slice_kind: 'client',
        client_id: 'c3',
        folder_name: 'Clienți arhivați/Arhivat SRL',
        part_order: 2,
      },
      { slice_kind: 'library', client_id: null, folder_name: null, part_order: 3 },
      { slice_kind: 'invoices', client_id: null, folder_name: null, part_order: 4 },
    ]);
  });

  it('omits client slices when only organization-level kinds are ticked', () => {
    const parts = planExportParts(
      [{ id: 'c1', legal_name: 'Beta SRL', cui: '1', archived_at: null }],
      ['itm_reports', 'offers']
    );

    expect(parts).toEqual([
      { slice_kind: 'itm_reports', client_id: null, folder_name: null, part_order: 0 },
      { slice_kind: 'offers', client_id: null, folder_name: null, part_order: 1 },
    ]);
  });

  it('formats and sanitizes the archive download file name in Romanian time', () => {
    expect(archiveFileName('Prevenire Plus S.R.L.', '2026-12-20T22:30:00.000Z')).toBe(
      'Prevenire Plus S.R.L - arhivă 21.12.2026.zip'
    );
    expect(archiveFileName('CON', '2026-12-20T12:00:00.000Z')).toBe('CON_ - arhivă 20.12.2026.zip');
    expect(archiveFileName('NUL.txt', '2026-12-20T12:00:00.000Z')).toBe(
      'NUL_.txt - arhivă 20.12.2026.zip'
    );
    const longEmojiOrg = archiveFileName(`${'A'.repeat(99)}😀`, '2026-12-20T12:00:00.000Z');
    expect(longEmojiOrg).toBe(`${'A'.repeat(99)} - arhivă 20.12.2026.zip`);
    expect(hasNoLoneSurrogates(longEmojiOrg)).toBe(true);
  });
});
