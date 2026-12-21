import { z } from 'zod';

import {
  type AnalyticsPurpose,
  analyticsPurposes,
  currentAnalyticsNoticeVersion,
} from './analytics-notice';

export { type AnalyticsPurpose, analyticsPurposes, currentAnalyticsNoticeVersion };

export const analyticsPurposeSchema = z.enum(analyticsPurposes);

export const analyticsChoiceSchema = z.object({
  granted: z.boolean(),
  noticeVersion: z.iso.date(),
  chosenAt: z.iso.datetime({ offset: true }),
});

export type AnalyticsChoice = z.infer<typeof analyticsChoiceSchema>;

export const analyticsChoicesSchema = z.object({
  // Null until the person chose, and off until then.
  analytics: analyticsChoiceSchema.nullable(),
  replay: analyticsChoiceSchema.nullable(),
});

export type AnalyticsChoices = z.infer<typeof analyticsChoicesSchema>;

export const setAnalyticsChoiceRequestSchema = z.object({
  granted: z.boolean(),
  // The version of the notice the person was shown, which an older build may have behind. One
  // that does not exist yet would outlast every later notice.
  noticeVersion: z.iso.date().refine((version) => version <= currentAnalyticsNoticeVersion),
});

export type SetAnalyticsChoiceRequest = z.infer<typeof setAnalyticsChoiceRequestSchema>;
