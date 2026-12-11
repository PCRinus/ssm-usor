import { countOf, emptyRiskSheetAnswers, unansweredRiskSheetQuestions } from '@ssm-usor/contracts';

const questionsOfEmptySheet = unansweredRiskSheetQuestions(emptyRiskSheetAnswers).length;

// Counts the post's own questions only: a workplace's answers are given once for all its posts.
export function riskSheetStateLabel(unanswered: number) {
  if (unanswered >= questionsOfEmptySheet) return 'De completat';
  if (unanswered > 0) return `${countOf(unanswered, 'răspuns', 'răspunsuri')} lipsă`;
  return 'Completă';
}

export const isRiskSheetStarted = (unanswered: number) => unanswered < questionsOfEmptySheet;
