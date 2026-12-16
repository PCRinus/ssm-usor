import { type QueryFunction, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from './query-client';

const queryKey = ['list'];

const clients: ReturnType<typeof createQueryClient>[] = [];

function setup(answer: QueryFunction<string> = async () => 'new') {
  const queryFn = vi.fn(answer);
  const queryClient = createQueryClient();
  clients.push(queryClient);
  queryClient.setQueryData(queryKey, 'old');
  const observe = () =>
    new QueryObserver(queryClient, { queryKey, queryFn, retry: false }).subscribe(() => {});
  return { queryClient, queryFn, observe };
}

afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

describe('invalidated data', () => {
  it('is dropped when nobody shows it', async () => {
    const { queryClient } = setup();

    await queryClient.invalidateQueries({ queryKey });

    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
  });

  it('stays in view and is read again while somebody shows it', async () => {
    const { queryClient, queryFn, observe } = setup();
    observe();

    const refetched = queryClient.invalidateQueries({ queryKey });
    expect(queryClient.getQueryData(queryKey)).toBe('old');
    await refetched;

    expect(queryFn).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(queryKey)).toBe('new');
  });

  it('is dropped once its last viewer leaves, when it was only marked stale', async () => {
    const { queryClient, observe } = setup();
    const leaveFirst = observe();
    const leaveLast = observe();

    await queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
    leaveFirst();
    expect(queryClient.getQueryData(queryKey)).toBe('old');
    leaveLast();

    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
  });

  it('is dropped when the last viewer leaves before the refetch lands', async () => {
    const { queryClient, observe } = setup(
      // Reading the signal is what makes React Query cancel the fetch and restore the old data.
      ({ signal }) => new Promise((_, reject) => (signal.onabort = reject))
    );
    const leave = observe();

    void queryClient.invalidateQueries({ queryKey });
    leave();

    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
  });

  it('is left to a fetch already under way', async () => {
    const { queryClient, queryFn } = setup();
    const fetched = queryClient.fetchQuery({ queryKey, queryFn, staleTime: 0 });

    await queryClient.invalidateQueries({ queryKey });

    await expect(fetched).resolves.toBe('new');
    expect(queryClient.getQueryData(queryKey)).toBe('new');
  });

  it('leaves data that is merely old in the cache', () => {
    const { queryClient, observe } = setup();

    observe()();

    expect(queryClient.getQueryData(queryKey)).toBe('old');
  });
});
