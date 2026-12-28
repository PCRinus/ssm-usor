import type { InstructionDomain } from '@ssm-usor/contracts';

import {
  getListInstructionModuleChoicesQueryKey,
  useListInstructionModuleChoices,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';

export function useModuleChoices(domain: InstructionDomain, enabled: boolean) {
  const { request, key } = useApi();
  const params = { domain };
  return useListInstructionModuleChoices(params, {
    request,
    query: { queryKey: key(getListInstructionModuleChoicesQueryKey(params)), enabled },
  });
}
