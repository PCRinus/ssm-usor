import { getListEvacuationPlansQueryKey, useListEvacuationPlans } from '@/api/generated/api';
import { useApi } from '@/api/use-api';
export function usePlans(clientId?: string, enabled = true) {
  const { key, request, ready } = useApi();
  const params = clientId ? { clientId } : undefined;
  return useListEvacuationPlans(params, {
    request,
    query: { queryKey: key(getListEvacuationPlansQueryKey(params)), enabled: ready && enabled },
  });
}
