import {
  type AnalyticsChoices,
  analyticsGrantedByDefault,
  type AnalyticsPurpose,
  type SetAnalyticsChoiceRequest,
} from '@ssm-usor/contracts';

import type { Database } from '../database.types';
import { type DataClient, fromDatabaseError } from './db';

type Application = Database['public']['Enums']['analytics_application'];
type ChoiceRow = Database['public']['Functions']['my_analytics_choices']['Returns'][number];

function toAnalyticsChoices(rows: ChoiceRow[]): AnalyticsChoices {
  const choice = (purpose: AnalyticsPurpose) => {
    const row = rows.find((candidate) => candidate.purpose === purpose);
    return row
      ? {
          granted: row.granted,
          noticeVersion: row.notice_version,
          chosenAt: new Date(row.chosen_at).toISOString(),
        }
      : null;
  };
  return {
    grantedByDefault: analyticsGrantedByDefault,
    analytics: choice('analytics'),
    replay: choice('replay'),
  };
}

// Every page waits for the payload that carries them, so a failed read answers null, which the
// clients take as refused, instead of failing the page.
export async function readAnalyticsChoices(db: DataClient, application: Application) {
  const { data, error } = await db.rpc('my_analytics_choices', { p_application: application });
  if (error) {
    console.error(`Analytics choices failed: ${error.code}`);
    return null;
  }
  return toAnalyticsChoices(data);
}

export async function saveAnalyticsChoice(
  db: DataClient,
  application: Application,
  purpose: AnalyticsPurpose,
  { granted, noticeVersion }: SetAnalyticsChoiceRequest
) {
  const { data, error } = await db.rpc('set_analytics_choice', {
    p_application: application,
    p_purpose: purpose,
    p_granted: granted,
    p_notice_version: noticeVersion,
  });
  if (error) throw fromDatabaseError(error, 'set analytics choice');
  return toAnalyticsChoices(data);
}
