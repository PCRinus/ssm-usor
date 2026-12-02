import { describe, expect, it } from 'vitest';

import { formatDate, postDates } from './dates';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe('post dates', () => {
  it('writes the day in Romanian', () => {
    expect(formatDate(day('2026-12-03'))).toBe('3 decembrie 2026');
  });

  it('shows the update only when it differs from publication', () => {
    expect(postDates({ published: day('2026-12-03') }).updated).toBeUndefined();
    expect(
      postDates({ published: day('2026-12-03'), updated: day('2026-12-03') }).updated
    ).toBeUndefined();
    expect(postDates({ published: day('2026-12-03'), updated: day('2027-01-15') })).toMatchObject({
      published: 'Publicat pe 3 decembrie 2026',
      updated: 'Actualizat pe 15 ianuarie 2027',
    });
  });
});
