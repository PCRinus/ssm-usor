import {
  type EmployeeRiskSheetCopyResponse,
  emptyRiskSheetAnswers,
  type RiskSheetResponse,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';

export const emptyRiskSheet = (jobPositionId: string): RiskSheetResponse => ({
  riskSheet: {
    jobPositionId,
    answers: emptyRiskSheetAnswers,
    unanswered: unansweredRiskSheetQuestions(emptyRiskSheetAnswers),
    updatedAt: null,
  },
  suggestions: [],
  dismissedSuggestions: [],
  workplaceIds: [],
});

export const notIssuedCopy: EmployeeRiskSheetCopyResponse = {
  ready: false,
  reasons: ['risk_sheets_not_issued'],
  requestReasons: [],
  issueDate: null,
  ionizingRadiation: false,
};

export function riskSheetReads(pathname: string, method = 'GET') {
  if (method !== 'GET') return undefined;
  const post = pathname.match(/\/job-positions\/([^/]+)\/risk-factor-sheet$/);
  if (post) return Response.json(emptyRiskSheet(post[1]!));
  if (/\/employees\/[^/]+\/risk-factor-sheet$/.test(pathname)) return Response.json(notIssuedCopy);
  if (/^\/clients\/[^/]+\/workplaces$/.test(pathname)) {
    return Response.json({ items: [], unassignedEmployeeCount: 0 });
  }
  return undefined;
}
