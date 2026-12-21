// Raised only when what is collected expands, which takes a fresh grant: one given under an
// earlier notice no longer counts, while a refusal stays (ADR 056).
export const currentAnalyticsNoticeVersion = '2026-12-21';

export const analyticsPurposes = ['analytics', 'replay'] as const;
export type AnalyticsPurpose = (typeof analyticsPurposes)[number];
