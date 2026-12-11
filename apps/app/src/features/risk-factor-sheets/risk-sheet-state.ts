import { countOf, emptyRiskSheetAnswers, unansweredRiskSheetQuestions } from '@ssm-usor/contracts';

const questionsOfEmptySheet = unansweredRiskSheetQuestions(emptyRiskSheetAnswers).length;

export const isRiskSheetStarted = (unanswered: number) => unanswered < questionsOfEmptySheet;

// Counts the post's own questions only: a workplace's answers are given once for all its posts.
export function riskSheetMissingNote(unanswered: number) {
  if (unanswered === 0 || !isRiskSheetStarted(unanswered)) return null;
  return `${countOf(unanswered, 'răspuns', 'răspunsuri')} lipsă`;
}
