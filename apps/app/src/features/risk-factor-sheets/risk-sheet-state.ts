import { countOf } from '@ssm-usor/contracts';

import type { JobPosition } from '@/features/job-positions/job-position-schema';

// Counts the post's own questions only: a workplace's answers are given once for all its posts.
export function riskSheetMissingNote({
  riskSheetUnansweredCount: unanswered,
  riskSheetStarted,
}: Pick<JobPosition, 'riskSheetUnansweredCount' | 'riskSheetStarted'>) {
  if (unanswered === 0 || !riskSheetStarted) return null;
  return `${countOf(unanswered, 'răspuns', 'răspunsuri')} lipsă`;
}
