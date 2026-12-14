import { emptyReading } from '@ssm-usor/import/testing';
import { describe, expect, it } from 'vitest';

import { clientBatches, maxReadingCharacters, restoreSources } from './client-text';

describe('client reading requests', () => {
  it('keeps the exact limit in one request and moves a whole file to the next', () => {
    const large = { path: 'a.docx', text: 'a'.repeat(maxReadingCharacters - 1) };
    const small = { path: 'b.docx', text: 'b' };
    const result = clientBatches([large, small, { path: 'c.docx', text: 'cd' }]);
    expect(result.map((b) => b.map((f) => f.id))).toEqual([['S1', 'S2'], ['S3']]);
    expect(result[0]![0]).toMatchObject(large);
  });

  it('splits a single long source at row boundaries without counting a row twice', () => {
    const row = '| Depozit | Stingător | 2 |\n';
    const text = row.repeat(45000);
    const result = clientBatches([{ path: 'listă.docx', text }]);
    expect(result.length).toBeGreaterThan(2);
    for (const [fragment] of result) {
      expect(fragment!.text.length).toBeLessThanOrEqual(maxReadingCharacters);
      expect(fragment!.text.endsWith(row)).toBe(true);
      expect(fragment!.path).toBe('listă.docx');
    }
    expect(
      result
        .flat()
        .map((f) => f.text)
        .join('')
    ).toBe(text);
  });

  it('does not split a surrogate pair at a hard boundary', () => {
    const first = 'A'.repeat(maxReadingCharacters - 1);
    const result = clientBatches([{ path: 'x', text: first + '📋123' }]);
    expect(result[1]![0]!.text).toBe('📋123');
  });

  it('resolves nested citations only in the batch that supplied them', () => {
    const path = 'Dosar/S\u0326ef —  șantier.docx';
    const batch = [{ id: 'S4', path, text: 'Act' }];
    const reading = emptyReading({
      responsiblePersons: [
        {
          fullName: 'Ion Pop',
          jobTitle: null,
          workplace: null,
          file: '=== FILE: S4 ===',
          quote: 'Act',
          otherCompany: null,
          roles: [{ role: 'fire_safety_coordinator', file: 'S3', quote: 'text' }],
        },
      ],
      workplaceSuggestions: [
        {
          field: 'ignitionSources',
          workplace: 'Atelier',
          value: 'Scântei',
          sources: [{ file: '=== FILE: S4 ===', quote: 'Act' }],
        },
      ],
    });
    const resolved = restoreSources(reading, batch);
    expect(resolved.responsiblePersons[0]?.file).toBe(path);
    expect(resolved.responsiblePersons[0]?.roles[0]?.file).toBe('');
    expect(resolved.workplaceSuggestions[0]?.sources).toEqual([{ file: path, quote: 'Act' }]);
  });
});

it('carries the table heading into the next request without repeating equipment in its rows', () => {
  const heading = 'Dotări pentru sudor\n| Echipament | Cantitate |\n';
  const text = heading + '| Mănuși | 2 |\n'.repeat(41000);
  const fragments = clientBatches([{ path: 'Listă.docx', text }]).flat();
  expect(fragments.length).toBe(2);
  expect(fragments[1]?.tableContext).toContain(heading.trim());
  expect(fragments[1]?.tableContext).not.toContain('Mănuși');
  expect(fragments.map((f) => f.text).join('')).toBe(text);
  expect(
    fragments.every((f) => f.text.length + (f.tableContext?.length ?? 0) <= maxReadingCharacters)
  ).toBe(true);
});
