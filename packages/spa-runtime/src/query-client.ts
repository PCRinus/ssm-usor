import { type DefaultOptions, QueryClient } from '@tanstack/react-query';

export function createQueryClientDefaults(): DefaultOptions {
  return {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        const status = 'status' in error ? error.status : undefined;
        if (typeof status === 'number' && status >= 400 && status < 500) return false;
        return failureCount < 2;
      },
    },
    mutations: { retry: false },
  };
}

// React Query keeps invalidated data of a query nobody shows, and the next page to show it draws
// that known-wrong data until the refetch lands. Without it, the page draws its loading state.
// A query in flight is left alone: a route loader may be waiting for it.
// The data is gone before `invalidateQueries` refetches, so `refetchType: 'all'` or `'inactive'`
// finds nothing to fetch; call `refetchQueries` for a query nobody shows.
export function dropInvalidatedData<T extends QueryClient>(queryClient: T): T {
  const cache = queryClient.getQueryCache();
  cache.subscribe(({ type, query }) => {
    if (type !== 'updated' && type !== 'observerRemoved') return;
    const { data, isInvalidated, fetchStatus } = query.state;
    if (query.getObserversCount() > 0 || fetchStatus !== 'idle') return;
    if (isInvalidated && data !== undefined) cache.remove(query);
  });
  return queryClient;
}

export function createQueryClient() {
  return dropInvalidatedData(new QueryClient({ defaultOptions: createQueryClientDefaults() }));
}
