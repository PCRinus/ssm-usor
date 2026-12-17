import { z } from 'zod';

// Whether someone who never chose counts as agreeing. A default that is on is not consent: it holds
// only while every account was invited as a tester, and goes to false before public sign-up opens
// (ADR 056, amendment 2026-12-17).
export const analyticsGrantedByDefault = true;

// Raised only when what is collected expands, which takes a fresh grant: one given under an
// earlier notice no longer counts, while a refusal stays (ADR 056).
export const currentAnalyticsNoticeVersion = '2026-12-17';

export const analyticsPurposes = ['analytics', 'replay'] as const;
export const analyticsPurposeSchema = z.enum(analyticsPurposes);
export type AnalyticsPurpose = z.infer<typeof analyticsPurposeSchema>;

export const analyticsChoiceSchema = z.object({
  granted: z.boolean(),
  noticeVersion: z.iso.date(),
  chosenAt: z.iso.datetime({ offset: true }),
});

export type AnalyticsChoice = z.infer<typeof analyticsChoiceSchema>;

export const analyticsChoicesSchema = z.object({
  // `analyticsGrantedByDefault` as the API has it: a tab left open on an older build follows a
  // change of the default at its next read.
  grantedByDefault: z.boolean(),
  // Null until the person chose.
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
