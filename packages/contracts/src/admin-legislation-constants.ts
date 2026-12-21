import { legalChangeOutcomes } from './legislation-constants';

export const adminLegalChangeStatusFilters = ['open', 'resolved'] as const;

// `unassessed`: the daily check has not compared the change yet.
export const adminLegalChangeOutcomeFilters = [...legalChangeOutcomes, 'unassessed'] as const;

export const minLegalChangeNoteLength = 2;
export const maxLegalChangeNoteLength = 500;

export const maxAdminLegalCheckRunPage = 100_000;

// The `reason` of a refused write, which the admin app words itself.
export const adminLegislationErrorReasons = {
  // 409: someone or the daily check resolved the change first.
  changeNotOpen: 'legal_change_not_open',
  // 422: the version is not one of the change's candidates.
  versionCannotAnswer: 'template_version_cannot_answer',
  // 422: the date is after the newest form seen on the portal, or the act has none.
  formNotSeen: 'form_not_seen',
  // 422: a change of the act at or before the date is still open; it is resolved first.
  openChangesAtOrBefore: 'open_changes_at_or_before',
  // 422: the daily check has yet to assess the change.
  changeNotAssessed: 'change_not_assessed',
  // 422: a change of the act of an earlier form is still open; it is resolved first.
  olderChangeOpen: 'older_change_open',
} as const;
