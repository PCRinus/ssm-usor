import type { DocumentSet } from '@ssm-usor/contracts';

import {
  getGetDocumentReadinessQueryKey,
  getListRiskZonesQueryKey,
  useGetDocumentReadiness,
  useListRiskZones,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';
import { useMe } from '@/features/account/use-me';

import { setParams } from './document-sets';
import { buildReadinessSections, hasRiskZonesDecidedGap } from './readiness-sections';

export function usePackReadiness(
  clientId: string,
  set: DocumentSet,
  generatedTypeKeys: readonly string[],
  enabled = true
) {
  const { request, key } = useApi();
  const isOwner = useMe().data?.membership?.role === 'owner';
  // Asked again every time the form opens: the data is filled in on other pages.
  const readiness = useGetDocumentReadiness(clientId, setParams(set), {
    request,
    query: {
      queryKey: key(getGetDocumentReadinessQueryKey(clientId, setParams(set))),
      enabled,
      staleTime: 0,
    },
  });
  const needsRiskZonesCheck = hasRiskZonesDecidedGap(readiness.data, generatedTypeKeys);
  const riskZones = useListRiskZones(clientId, {
    request,
    query: {
      queryKey: key(getListRiskZonesQueryKey(clientId)),
      enabled: enabled && needsRiskZonesCheck,
      staleTime: 0,
    },
  });
  const canDeclareNoRiskZones = Boolean(
    riskZones.isSuccess &&
    !riskZones.isFetching &&
    riskZones.data.state === 'undecided' &&
    riskZones.data.zones.length === 0 &&
    riskZones.data.suggestions.length === 0
  );
  const sections = buildReadinessSections({
    readiness: enabled && readiness.isSuccess ? readiness.data : undefined,
    clientId,
    set,
    canEditOrganization: isOwner,
    canDeclareNoRiskZones,
    generatedTypeKeys,
  });

  return { readiness, isOwner, ...sections };
}
