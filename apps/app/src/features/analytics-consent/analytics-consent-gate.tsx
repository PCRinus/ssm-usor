import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from '@ssm-usor/contracts';
import { choiceAnswer } from '@ssm-usor/observability';
import { type ReactNode, useState } from 'react';

import { useMe } from '@/features/account/use-me';

import { AnalyticsConsentPage } from './analytics-consent-page';

// Asks on the way in only: what the account's first read finds decides for the whole visit, so a
// later one never puts the questions over a form that is being filled in.
export function AnalyticsConsentGate({ children }: { children: ReactNode }) {
  const me = useMe();
  // Undefined until the account is read, empty once the person is in.
  const [asked, setAsked] = useState<AnalyticsPurpose[]>();
  const choices = me.data?.analyticsChoices;
  // The choices are the account's own, so an admin acting as a member would answer for themselves.
  const acting = Boolean(me.data?.impersonation);

  if (!asked && (me.data || me.isError)) {
    setAsked(
      choices && !acting
        ? analyticsPurposes.filter(
            (purpose) => choiceAnswer(choices, purpose, currentAnalyticsNoticeVersion) === undefined
          )
        : []
    );
  }

  if (asked?.length && !acting) {
    return <AnalyticsConsentPage purposes={asked} onEnter={() => setAsked([])} />;
  }
  return (
    // The app shows while the account is read, and someone who has begun to type in it is not
    // interrupted: they are asked at their next visit.
    <div className="contents" onInputCapture={asked ? undefined : () => setAsked([])}>
      {children}
    </div>
  );
}
