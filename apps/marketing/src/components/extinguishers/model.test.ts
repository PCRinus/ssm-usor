import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';

import { addMonths, maintenance, todayInRomania } from './maintenance';
import { estimate } from './model';
import { makePdf } from './pdf';

function fields(values: Record<string, string | string[] | undefined>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values))
    for (const v of [value].flat()) if (v) data.append(key, v);
  return data;
}
const office = {
  kind: 'office',
  building: 'alone',
  project: 'no',
  inventory: 'yes',
  storage: 'yes',
  confirmed: 'on',
  qualified: 'on',
  special: 'no',
  area: ['180', '160'],
  floor: ['Parter', 'Etajul 1'],
  count: ['1', '2'],
};
const retail = {
  ...office,
  kind: 'shop',
  activity: 'retail',
  levels: 'one',
  area: '145',
  inventory: 'no',
};
const unit = {
  agent: 'co2',
  used: 'no',
  clear: 'on',
  checked: '2026-12-12',
  weighed: '2026-08-18',
  made: '2021-03',
  warranty: '2024-03',
  verified: '2026-04',
  refilled: '2024-05',
  valid: '2027-08',
};
const service = (changes: Record<string, string | undefined> = {}) =>
  maintenance(fields({ ...unit, ...changes }), '2026-12-20');
describe('extinguisher estimates', () => {
  it('never applies an upstairs surplus to a downstairs shortfall', () => {
    const r = estimate(fields({ ...office, count: ['1', '4'] }));
    expect(r.rows.at(-1)).toEqual(['Total', '4', '5', '1']);
    expect(r.title).toContain('parter');
    expect(r.details.join()).toContain('6 kg');
    expect(r.details.join()).toContain('21A');
  });
  it('keeps independent spaces on a shared level separate', () => {
    const r = estimate(fields({ ...office, floor: ['Parter', 'Parter'], count: ['0', '5'] }));
    expect(r.rows.at(-1)).toEqual(['Total', '4', '5', '2']);
  });
  it('withholds the total at precisely 200 square metres', () => {
    const r = estimate(fields({ ...office, area: ['199.99', '200'] }));
    expect(r.rows[1][1]).toBe('2');
    expect(r.rows[2][1]).toBe('De verificat');
    expect(r.rows).toHaveLength(3);
    expect(r.warning).toBe(true);
  });
  it.each([
    { activity: 'food' },
    { activity: 'service' },
    { levels: 'many' },
    { levels: 'unknown' },
    { building: '' },
    { confirmed: '' },
    { storage: 'unknown' },
    { project: 'yes' },
    { project: 'unknown' },
    { area: '-1' },
    { area: '' },
    { area: '0' },
    { area: '1.007' },
    { special: 'unknown' },
    { special: 'yes', batteries: 'on' },
    { inventory: 'yes', qualified: '', count: '2' },
  ])('avoids a retail count for %o', (change) => {
    const r = estimate(fields({ ...retail, ...change }));
    expect(r.rows).toHaveLength(0);
    expect(r.warning).toBe(true);
  });
  it('does not request hidden fields when the project status is unknown', () => {
    const report = estimate(fields({ kind: 'office', building: 'alone', project: 'unknown' }));
    expect(report.title).toContain('documentație');
  });
  it.each(['service', 'food', ''])('omits the shop owner rule for activity "%s"', (activity) => {
    const report = estimate(fields({ ...retail, building: 'embedded', activity }));
    expect(report.notes.join()).not.toContain('Proprietarul');
  });
  it('explains who equips a shop and the special CO₂ size', () => {
    const r = estimate(fields({ ...retail, building: 'embedded' }));
    expect(r.notes.join()).toContain('Proprietarul');
    expect(r.details.join()).toContain('2,5 kg');
    expect(r.rows[1]).toEqual(['Magazin · 145 m²', '2', '0', '2']);
  });
  it('does not count units of unknown performance as qualified', () => {
    const r = estimate(fields({ ...office, inventory: 'unknown', count: ['5', '8'] }));
    expect(r.rows.at(-1)).toEqual(['Total', '4', '—', '—']);
  });
  it('keeps cooking oil and electrical compatibility separate', () => {
    const r = estimate(
      fields({
        ...retail,
        activity: 'food',
        special: 'yes',
        cooking: 'on',
        solid: 'on',
        electric: 'on',
        voltage: 'low',
      })
    );
    expect(r.agents.map((a) => a.badge)).toEqual(['Soluție F', 'Pulbere ABC', 'CO₂']);
    expect(r.rows).toHaveLength(0);
  });
  it.each(['unknown', 'high', ''])('does not guess electrical compatibility for %s', (voltage) => {
    const r = estimate(fields({ ...office, electric: 'on', voltage }));
    expect(r.agents).toEqual([]);
    expect(r.rows).toEqual([]);
    if (voltage === 'unknown') expect(r.summary).not.toContain('Peste');
  });
});
describe('maintenance dates', () => {
  it('uses the Romanian calendar, including leap years', () => {
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28');
    expect(todayInRomania(new Date('2026-05-01T22:00:00Z'))).toBe('2026-05-02');
  });
  it('keeps day and month precision separate', () => {
    const r = service({ label: '2027-06' });
    expect(r.rows.slice(1).map((row) => row[1])).toEqual([
      '12 ianuarie 2027',
      '18 februarie 2027',
      'aprilie 2027',
      'mai 2027',
      'martie 2041',
    ]);
    expect(r.notes.join()).toContain('iunie 2027');
  });
  it('uses the earliest overdue date, including an earlier label', () => {
    const r = service({ verified: '2025-07', label: '2026-06', checked: '2026-09-10' });
    expect(r.title).toBe('iunie 2026');
    expect(r.label).toContain('depășit');
  });
  it('takes the earlier refill limit and respects operation type', () => {
    expect(service({ valid: '2027-01' }).rows).toContainEqual(['Reîncărcare', 'ianuarie 2027']);
    expect(service({ label: '2026-11', operation: 'refill' }).label).toContain('Reîncărcare');
  });
  it.each(['powder', 'water', 'foam', 'wet'])('omits weighing for %s', (agent) =>
    expect(service({ agent }).rows.flat()).not.toContain('Cântărire')
  );
  it.each([{ used: 'unknown' }, { damage: 'on' }, { seal: 'on' }, { pressure: 'on', gauge: 'on' }])(
    'prioritises inspection for %o',
    (changes) => {
      const r = service(changes);
      expect(r.title).toContain('verificarea acum');
      expect(r.rows).toEqual([]);
    }
  );
  it('prioritises recharging after use or low mass', () => {
    expect(service({ agent: 'clean', underweight: 'on' }).title).toContain('reîncărcarea');
    expect(service({ used: 'yes' }).title).toContain('reîncărcarea');
  });
  it('avoids inferring a first service from warranty expiry', () => {
    expect(service({ verified: '' }).rows.flat()).not.toContain('Verificare tehnică');
  });
  it('marks a partial history even if the only known deadline is in the future', () => {
    const report = maintenance(
      fields({ agent: 'powder', used: 'no', clear: 'on', made: '2023-01' }),
      '2026-12-20'
    );
    expect(report.label).toContain('Date parțiale');
    expect(report.warning).toBe(true);
    expect(service({ valid: '2027-01-30' }).title).toBe('Verifică datele');
  });
  it('flags retirement and invalid histories', () => {
    expect(service({ life: '2026-10' }).title).toContain('scoaterea din uz');
    expect(service({ made: '2001-01' }).title).toContain('scoaterea din uz');
    expect(service({ checked: '2026-12-21' }).rows).toEqual([]);
  });
});
it('exports an advisory and paginates long reports', async () => {
  const report = estimate(fields({ ...office, project: 'yes' }));
  expect((await PDFDocument.load(await makePdf(report, true))).getPageCount()).toBe(1);
  const repeated = (s: string) => Array(50).fill(s);
  const full = estimate(
    fields({ ...office, area: repeated('100'), floor: repeated('Parter'), count: repeated('1') })
  );
  expect((await PDFDocument.load(await makePdf(full, true))).getPageCount()).toBeGreaterThan(1);
});
