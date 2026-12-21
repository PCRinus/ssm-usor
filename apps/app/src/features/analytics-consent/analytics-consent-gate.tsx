import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts';
import { choiceAnswer } from '@ssm-usor/observability';
import { type ReactNode, useState } from 'react';

import { useMe } from '@/features/account/use-me';

import { AnalyticsConsentPage, type ConsentAnswers } from './analytics-consent-page';

// Asks on the way in only. Once the app shows, a later read of the account must not put the
// questions over a form that is being filled in.
export function AnalyticsConsentGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const [entered, setEntered] = useState(false);
  const choices = me.data?.analyticsChoices;
  // The choices are the account's own, so an admin acting as a member would answer for themselves.
  const asked = me.data?.impersonation ? null : choices;
  const answers = asked && storedAnswers(asked);
  const unanswered = answers && analyticsPurposes.some((purpose) => answers[purpose] === undefined);

  if (!entered && (me.data ? !unanswered : me.isError)) setEntered(true);

  if (entered || !answers || !unanswered) return children;
  return <AnalyticsConsentPage stored={answers} onEnter={() => setEntered(true)} />;
}

const storedAnswers = (choices: Parameters<typeof choiceAnswer>[0]): ConsentAnswers => {
  const answer = (purpose: AnalyticsPurpose) =>
    choiceAnswer(choices, purpose, currentAnalyticsNoticeVersion);
  return { analytics: answer('analytics'), replay: answer('replay') };
};
