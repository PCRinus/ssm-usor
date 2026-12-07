import type { QueryClient } from '@tanstack/react-query';

import {
  getGetClientOverviewQueryKey,
  getGetWorkAccidentQueryKey,
  getListWorkAccidentsQueryKey,
} from '@/api/generated/api';

export function refreshWorkAccidents(queryClient: QueryClient, clientId: string, caseId?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getListWorkAccidentsQueryKey(clientId) }),
    queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) }),
    ...(caseId
      ? [queryClient.invalidateQueries({ queryKey: getGetWorkAccidentQueryKey(clientId, caseId) })]
      : []),
  ]);
}
