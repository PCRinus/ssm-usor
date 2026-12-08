import type { QueryClient } from '@tanstack/react-query';

import {
  getGetClientOverviewQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetWorkAccidentQueryKey,
  getListWorkAccidentDocumentsQueryKey,
  getListWorkAccidentsQueryKey,
} from '@/api/generated/api';

export function refreshWorkAccidents(queryClient: QueryClient, clientId: string, caseId?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListWorkAccidentsQueryKey(clientId) }),
    queryClient.invalidateQueries({ queryKey: getGetClientOverviewQueryKey(clientId) }),
    ...(caseId
      ? [
          queryClient.invalidateQueries({ queryKey: getGetWorkAccidentQueryKey(clientId, caseId) }),
          queryClient.invalidateQueries({
            queryKey: getListWorkAccidentDocumentsQueryKey(clientId, caseId),
          }),
          queryClient.invalidateQueries({
            predicate: ({ queryKey: [path] }) =>
              typeof path === 'string' &&
              path.startsWith(`/clients/${clientId}/work-accidents/${caseId}/victims/`),
          }),
        ]
      : []),
  ]);
}
