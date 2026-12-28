export interface BulkOutcome<Item> {
  done: Item[];
  failed: { item: Item; cause: unknown }[];
  // Set when a failure would repeat on every other item, so the rest were not tried.
  stopped: { cause: unknown } | null;
}

// A few at a time: one request per post, and a client can have dozens.
const concurrency = 4;

export async function runBulk<Item>(
  items: readonly Item[],
  action: (item: Item) => Promise<unknown>,
  stopsAll: (cause: unknown) => boolean = () => false
): Promise<BulkOutcome<Item>> {
  const results = new Map<number, { cause: unknown } | 'done'>();
  let stopped: BulkOutcome<Item>['stopped'] = null;
  let next = 0;
  async function worker() {
    while (!stopped && next < items.length) {
      const index = next++;
      try {
        await action(items[index] as Item);
        results.set(index, 'done');
      } catch (cause) {
        results.set(index, { cause });
        if (stopsAll(cause)) stopped = { cause };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  const outcome: BulkOutcome<Item> = { done: [], failed: [], stopped };
  items.forEach((item, index) => {
    const result = results.get(index);
    if (result === 'done') outcome.done.push(item);
    else outcome.failed.push({ item, cause: (result ?? stopped)?.cause });
  });
  return outcome;
}
