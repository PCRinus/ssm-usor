import type { RiskSheetWorkExtra, RiskSheetWorkKind } from '@ssm-usor/contracts';

import { getListJobPositionsQueryKey, useListJobPositions } from '@/api/generated/api';
import { useApi } from '@/api/use-api';

import { isRiskSheetStarted } from './risk-sheet-state';

export type WorkChoice = {
  kinds: RiskSheetWorkKind[];
  extras: RiskSheetWorkExtra[];
  posts: string[];
};

export const noWorkChoice: WorkChoice = { kinds: [], extras: [], posts: [] };

export const isChoiceEmpty = (choice: WorkChoice) =>
  choice.kinds.length + choice.extras.length + choice.posts.length === 0;

export function useCopyablePosts(clientId: string, jobPositionId: string) {
  const { request, key, ready } = useApi();
  const positions = useListJobPositions(clientId, {
    request,
    query: { queryKey: key(getListJobPositionsQueryKey(clientId)), enabled: ready },
  });
  return (positions.data?.items ?? []).filter(
    (position) =>
      position.id !== jobPositionId && isRiskSheetStarted(position.riskSheetUnansweredCount)
  );
}
