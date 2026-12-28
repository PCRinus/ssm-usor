import { describe, expect, it } from 'vitest';

import { runBulk } from './bulk-run';

const items = Array.from({ length: 10 }, (_, index) => index);

describe('runBulk', () => {
  it('tries every item and keeps the order in what it reports', async () => {
    const outcome = await runBulk(items, async (item) => {
      await new Promise((resolve) => setTimeout(resolve, 10 - item));
      if (item % 3 === 0) throw new Error(String(item));
    });
    expect(outcome.done).toEqual([1, 2, 4, 5, 7, 8]);
    expect(outcome.failed.map(({ item }) => item)).toEqual([0, 3, 6, 9]);
    expect(outcome.stopped).toBeNull();
  });

  it('starts nothing more after a failure that would repeat', async () => {
    const tried: number[] = [];
    const cause = new Error('archived');
    const outcome = await runBulk(
      items,
      async (item) => {
        tried.push(item);
        throw cause;
      },
      () => true
    );
    expect(tried.length).toBeLessThan(items.length);
    expect(outcome.done).toEqual([]);
    expect(outcome.failed).toHaveLength(items.length);
    expect(outcome.stopped).toEqual({ cause });
  });
});
