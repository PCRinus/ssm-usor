import {
  getListWorkAccidentStatementsQueryKey,
  type WorkAccidentStatementsResponse,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';

import { refreshWorkAccidents } from '../work-accident-queries';

// A statement's change also moves the case on and changes what the dossier lacks, so the case and
// its documents are read again: a step saved against the older case would be refused as changed.
export function useStatementsCache(clientId: string, caseId: string) {
  const { queryClient, key } = useApi();
  const queryKey = key(getListWorkAccidentStatementsQueryKey(clientId, caseId));
  return {
    store(list: WorkAccidentStatementsResponse) {
      queryClient.setQueryData<WorkAccidentStatementsResponse>(queryKey, list);
      return refreshWorkAccidents(queryClient, clientId, caseId);
    },
    refresh() {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        refreshWorkAccidents(queryClient, clientId, caseId),
      ]);
    },
  };
}
