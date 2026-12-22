import type { AdminNumbers, AdminNumbersFeature } from '@ssm-usor/contracts';

import { apiFetch, type ApiRequestOptions } from '@/api/http';

export interface NumbersSearch {
  includeTests?: true;
}

export const numbersSearchOf = (search: Record<string, unknown>): NumbersSearch => ({
  includeTests: search.includeTests === true || search.includeTests === 'true' || undefined,
});

export const fetchNumbers = (
  search: NumbersSearch,
  options: ApiRequestOptions & { signal?: AbortSignal }
) =>
  apiFetch<AdminNumbers>(`/api/numbers${search.includeTests ? '?includeTests=true' : ''}`, options);

export const featureLabels: Record<AdminNumbersFeature, string> = {
  any: 'Any of these',
  documents: 'Documents',
  trainings: 'Trainings',
  tests: 'Knowledge tests',
  signatures: 'Electronic signatures',
  imports: 'AI imports',
};
