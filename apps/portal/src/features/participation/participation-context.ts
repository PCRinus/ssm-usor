import type { AnalyticsPurpose } from '@ssm-usor/contracts/analytics-notice';
import { currentPrivacyNoticeVersion } from '@ssm-usor/contracts/privacy-notice';
import { createContext, useContext } from 'react';

import type { PortalMeResponseParticipationsItem } from '@/api/generated/api';

export type Participation = PortalMeResponseParticipationsItem;

export type ParticipationState = {
  participations: Participation[];
  // Null while an account with several participations has not chosen one.
  participation: Participation | null;
  choose(participantId: string): void;
  // Empty once the person is in: decided by the visit's first read of the account, so that a later
  // one never puts the questions over a test or a statement.
  unansweredPurposes: AnalyticsPurpose[];
  enter(): void;
};

export const ParticipationContext = createContext<ParticipationState | null>(null);

export function useParticipations() {
  const state = useContext(ParticipationContext);
  if (!state) throw new Error('ParticipationContext is missing.');
  return state;
}

export function useParticipation() {
  const { participation } = useParticipations();
  if (!participation) throw new Error('No participation is chosen.');
  return participation;
}

// Versions are dates, so an older one sorts before the current.
export const needsPrivacyNotice = (participation: Participation) =>
  participation.noticeVersion === null || participation.noticeVersion < currentPrivacyNoticeVersion;

export const isAdministrator = (participation: Participation) =>
  participation.kind === 'client_administrator';
