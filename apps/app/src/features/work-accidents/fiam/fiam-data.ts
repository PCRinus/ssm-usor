import {
  getGetWorkAccidentFiamQueryKey,
  saveWorkAccidentFiam,
  type SaveWorkAccidentFiamRequest,
  useGetWorkAccidentFiam,
  type WorkAccidentFiamResponse,
} from '@/api/generated/api';
import { useApi } from '@/api/use-api';

import type { AccidentCase } from '../steps/step-parts';
import { refreshWorkAccidents } from '../work-accident-queries';

export type FiamData = WorkAccidentFiamResponse;
export type FiamAnswers = FiamData['answers'];
export type FiamCaseAnswers = FiamData['caseAnswers'];
export type FiamGap = FiamData['gaps']['form'][number];

export function useFiamData(accident: Pick<AccidentCase, 'clientId' | 'id'>, victimId: string) {
  const { request, ready, key } = useApi();
  return useGetWorkAccidentFiam(accident.clientId, accident.id, victimId, {
    request,
    query: {
      queryKey: key(getGetWorkAccidentFiamQueryKey(accident.clientId, accident.id, victimId)),
      enabled: ready,
    },
  });
}

export function useSaveFiamAnswers(
  accident: Pick<AccidentCase, 'clientId' | 'id'>,
  victimId: string
) {
  const { request, queryClient } = useApi();
  return async (data: SaveWorkAccidentFiamRequest) => {
    try {
      return await saveWorkAccidentFiam(accident.clientId, accident.id, victimId, data, request);
    } finally {
      await refreshWorkAccidents(queryClient, accident.clientId, accident.id);
    }
  };
}

// The dialog shows some of the answers; the others stay as they were, and a field emptied in it
// is dropped from what is saved.
export function mergedAnswers<Answers extends FiamAnswers | FiamCaseAnswers>(
  saved: Answers,
  changed: Partial<Record<keyof Answers, unknown>>
) {
  const next: Record<string, unknown> = { ...saved };
  for (const [field, value] of Object.entries(changed)) {
    const empty =
      value === '' ||
      value === undefined ||
      value === false ||
      (Array.isArray(value) && value.length === 0);
    if (empty) delete next[field];
    else next[field] = value;
  }
  return next as Answers;
}
