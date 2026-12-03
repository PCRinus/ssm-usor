import { type RiskSheetAnswers, riskSheetQuestions } from '@ssm-usor/contracts';

import type { Json } from '../../database.types';

/** Reads what the database holds question by question: the form may have changed since the save. */
export function storedRiskSheetAnswers(stored: Json | undefined): RiskSheetAnswers {
  const saved = (stored ?? {}) as Partial<RiskSheetAnswers>;
  return Object.fromEntries(
    riskSheetQuestions.map((question) => [question, saved[question] ?? null])
  ) as RiskSheetAnswers;
}
