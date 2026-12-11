import {
  combinedRiskSheetAnswer,
  isRiskSheetQuestionAsked,
  type RiskSheetAnswers,
  riskSheetAnswersSchema,
  type RiskSheetQuestion,
  riskSheetQuestions,
  type RiskSheetSuggestion,
  type UpdateRiskSheetRequest,
} from '@ssm-usor/contracts';

import { riskSheetQuestionInfo } from './risk-sheet-questions';
import { formatDecimal } from './risk-sheet-summary';

/** A number is kept as typed until it is saved, so „7,” can be on its way to „7,5”. */
export type DraftValue = RiskSheetAnswers[RiskSheetQuestion] | string;
export type RiskSheetDraft = Partial<Record<RiskSheetQuestion, DraftValue>>;

export const fieldId = (question: RiskSheetQuestion) => `risk-sheet-${question}`;

const draftValue = (value: unknown) =>
  (typeof value === 'number' ? String(value).replace('.', ',') : value) as DraftValue;

export function draftOf(answers: RiskSheetAnswers): RiskSheetDraft {
  return Object.fromEntries(
    Object.entries(answers).map(([question, value]) => [question, draftValue(value)])
  );
}

function numberFrom(text: string) {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  return /^\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

export function answerOf(question: RiskSheetQuestion, value: DraftValue | undefined): unknown {
  const { control } = riskSheetQuestionInfo[question];
  if (value === undefined) return null;
  if (control.kind === 'number') return typeof value === 'string' ? numberFrom(value) : value;
  if (control.kind === 'text') {
    const text = typeof value === 'string' ? value.trim() : '';
    return text === '' ? null : text;
  }
  if (control.kind === 'agents' && Array.isArray(value) && value.length > 0) {
    const named = (value as { name: string }[])
      .map((agent) => ({ ...agent, name: agent.name.trim() }))
      .filter((agent) => agent.name !== '');
    // Rows left without a name are no answer; an empty list would print „nu este cazul”.
    return named.length > 0 ? named : null;
  }
  return value;
}

export function mergedAnswers(saved: RiskSheetAnswers, edits: RiskSheetDraft): RiskSheetAnswers {
  const merged: Record<string, unknown> = { ...saved };
  for (const [question, value] of Object.entries(edits)) {
    const answer = answerOf(question as RiskSheetQuestion, value);
    merged[question] = Number.isNaN(answer) ? null : answer;
  }
  return merged as RiskSheetAnswers;
}

/**
 * The draft once a suggestion is accepted: a question typed in keeps what was typed, with the
 * suggestion joined to it, since saving the dialog sends the draft over what the accepting saved.
 */
export function draftWithSuggestion(
  edits: RiskSheetDraft,
  suggestion: RiskSheetSuggestion
): RiskSheetDraft {
  const next: RiskSheetDraft = { ...edits };
  for (const [key, suggested] of Object.entries(suggestion.answers)) {
    const question = key as RiskSheetQuestion;
    if (!(question in edits)) continue;
    const typed = answerOf(question, edits[question]);
    if (typed === null || Number.isNaN(typed) || suggested === null || suggested === undefined) {
      delete next[question];
      continue;
    }
    next[question] = draftValue(combinedRiskSheetAnswer(question, [typed, suggested] as never));
  }
  return next;
}

export const draftFor = (saved: RiskSheetAnswers, edits: RiskSheetDraft): RiskSheetDraft => ({
  ...draftOf(saved),
  ...edits,
});

export function shownQuestions(
  opened: readonly RiskSheetQuestion[],
  saved: RiskSheetAnswers,
  merged: RiskSheetAnswers
) {
  return riskSheetQuestions.filter(
    (question) =>
      isRiskSheetQuestionAsked(question, merged) &&
      (opened.includes(question) || !isRiskSheetQuestionAsked(question, saved))
  );
}

function errorFor(question: RiskSheetQuestion) {
  const { control } = riskSheetQuestionInfo[question];
  if (control.kind === 'number') {
    return `Scrie un număr de la ${formatDecimal(control.min)} la ${formatDecimal(control.max)}, din jumătate în jumătate.`;
  }
  if (control.kind === 'text') return `Scrie cel mult ${control.max} de caractere.`;
  return 'Verifică răspunsul.';
}

/** Only the questions changed in the dialog are sent, so nothing else on the sheet is touched. */
export function requestOf(
  saved: RiskSheetAnswers,
  edits: RiskSheetDraft
): { body: UpdateRiskSheetRequest; errors: Partial<Record<RiskSheetQuestion, string>> } {
  const merged = mergedAnswers(saved, edits);
  const body: Record<string, unknown> = {};
  const errors: Partial<Record<RiskSheetQuestion, string>> = {};
  for (const [key, value] of Object.entries(edits)) {
    const question = key as RiskSheetQuestion;
    // A follow-up its first question no longer asks is dropped by the save, whatever it holds.
    if (!isRiskSheetQuestionAsked(question, merged)) continue;
    const answer = answerOf(question, value);
    if (!riskSheetAnswersSchema.shape[question].safeParse(answer).success) {
      errors[question] = errorFor(question);
    } else if (JSON.stringify(answer) !== JSON.stringify(saved[question])) {
      // Exact, unlike `sameRiskSheetAnswer`: a corrected diacritic is a change worth saving.
      body[question] = answer;
    }
  }
  return { body: body as UpdateRiskSheetRequest, errors };
}
