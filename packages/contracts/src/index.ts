import { z } from 'zod';

import { analyticsChoicesSchema } from './analytics-choices';
import type { ApiErrorReason } from './api-error-reasons';
import {
  billingCreditsUsageSchema,
  billingSmsUsageSchema,
  employeesOverStepSchema,
} from './billing';
import { missingDocumentDataSchema } from './documents';
import { creditsShortSchema } from './imports';
import { membershipSchema } from './organizations';
import { planFeaturesSchema } from './plan-features';
import { profileSchema } from './profile';
import { subscriptionSummarySchema } from './subscriptions';

export * from './admin-impersonation';
export * from './admin-imports';
export * from './admin-legislation';
export * from './admin-numbers';
export * from './analytics-choices';
export * from './api-error-reasons';
export * from './auth-limits';
export * from './backups';
export * from './banks';
export * from './billing';
export * from './caen';
export * from './client-contract';
export * from './client-files';
export * from './client-import-rules';
export * from './client-overview';
export * from './clients';
export * from './cnp';
export * from './commute-means';
export * from './counties';
export * from './cui';
export * from './dashboard';
export * from './document-data';
export * from './documents';
export * from './duties-acknowledgements';
export * from './employee-import-rules';
export * from './employees';
export * from './evacuation-plans';
export * from './evaluation-profiles';
export * from './extractor';
export * from './extractor-http';
export * from './extras';
export * from './files';
export * from './fire-safety';
export * from './fold-text';
export * from './home-address';
export * from './iban';
export * from './import-change-paths';
export * from './import-workplace';
export * from './imports';
export * from './instruction-body';
export * from './instruction-modules';
export * from './instruction-splitter';
export * from './invitations';
export * from './itm-directory';
export * from './itm-reports';
export * from './job-positions';
export * from './legal-citations';
export * from './legislation';
export * from './list';
export * from './mail';
export * from './name-match';
export * from './organization-employees';
export * from './organization-exports';
export * from './organizations';
export * from './participant-channels';
export * from './participants';
export * from './pdf';
export * from './person-names';
export * from './phone';
export * from './plan-copy';
export * from './plan-features';
export * from './profile';
export * from './protective-equipment';
export * from './radar';
export * from './releases';
export * from './risk-evaluations';
export * from './risk-factor-sheet-presets';
export * from './risk-factor-sheets';
export * from './risk-levels';
export * from './risk-zones';
export * from './romanian';
export * from './search';
export * from './service-contracts';
export * from './setup';
export * from './signatures';
export * from './signed-sheet';
export * from './signer';
export * from './signer-http';
export * from './sms';
export * from './statement-id-read';
export * from './subscriptions';
export * from './tests';
export * from './training-categories';
export * from './training-sheets';
export * from './trainings';
export * from './two-factor';
export * from './waitlist';
export * from './worker-risk-factor-sheets';

export const apiHealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('ssm-usor-api'),
});

export type ApiHealth = z.infer<typeof apiHealthSchema>;

export const currentUserSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
});

export type CurrentUser = z.infer<typeof currentUserSchema>;

export const meResponseSchema = z.object({
  user: currentUserSchema,
  // Null until the person has named themselves.
  profile: profileSchema.nullable(),
  // Null for an account that belongs to no organization. During an impersonation this is
  // the impersonated user's membership, while `user` and `profile` stay the caller's own.
  membership: membershipSchema.nullable(),
  impersonation: z
    .object({
      targetMemberId: z.uuid(),
      // Null once the member has left their organization.
      targetOrganizationId: z.uuid().nullable(),
      expiresAt: z.iso.datetime({ offset: true }),
      // The member's name, else their email; null when neither can be read.
      targetName: z.string().nullable(),
    })
    .nullable()
    .optional(),
  // Null for an organization without a subscription, which has full access indefinitely.
  subscription: subscriptionSummarySchema.nullable().optional(),
  // The same counts as GET /billing, for the bar and the plan badge on every page; that route asks
  // Stripe for the owner's amounts. Null without a subscription, or when they could not be read.
  smsThisMonth: billingSmsUsageSchema.nullable().optional(),
  creditsThisMonth: billingCreditsUsageSchema.nullable().optional(),
  // As on GET /billing, for every member: the employees screens and the imports say it.
  employeesOverStep: employeesOverStepSchema.nullable().optional(),
  // Null for an account that belongs to no organization, or when the plan could not be read.
  features: planFeaturesSchema.nullable().optional(),
  // The caller's own, during an impersonation too. Null when they could not be read, which
  // counts as refused; a purpose that is null inside was never answered.
  analyticsChoices: analyticsChoicesSchema.nullable(),
});

export type MeResponse = z.infer<typeof meResponseSchema>;

export const supportIdentitySchema = z.object({
  distinctId: z.uuid(),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
});

export type SupportIdentity = z.infer<typeof supportIdentitySchema>;

export const apiErrorCodeSchema = z.enum([
  'unauthorized',
  'forbidden',
  'validation_error',
  'not_found',
  'conflict',
  'unprocessable',
  'service_unavailable',
  'internal_error',
  'client_outdated',
]);

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorResponseSchema = z.object({
  error: apiErrorCodeSchema,
  message: z.string(),
  // Field-level details for validation errors; paths use dot notation.
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  // A stable identifier for errors a client words itself, such as `already_member`. A string, not
  // an enum of `apiErrorReasons`: an enum would change the clients' contract fingerprints
  // (ADR 040) with every new reason.
  reason: z.string().optional(),
  // With the reason `missing_document_data`: what is missing, in the order of the readiness list.
  missing: z.array(missingDocumentDataSchema).optional(),
  // With `code_invalid`: how many more tries the signing code has.
  attemptsLeft: z.int().min(0).optional(),
  // With `code_rate_limited`: how long until another code may be asked for.
  retryAfterSeconds: z.int().min(1).optional(),
  // With `credits_insufficient`: what an import needs and what is left.
  credits: creditsShortSchema.optional(),
  // With `sms_allowance_reached`: when the month's signing codes by SMS
  // start again.
  resumesAt: z.iso.datetime({ offset: true }).optional(),
  // With `office_has_employees`: how many current employees work at the registered office.
  employeeCount: z.int().min(1).optional(),
  // With a refusal to make a Radar organisation an offer because its CUI is taken: the client or
  // offer that holds it.
  clientId: z.uuid().optional(),
  // With a refusal of a safety data sheet's reading: true when the reading had been charged and
  // its credits were given back, false when they could not be; absent when nothing was charged.
  creditsRefunded: z.boolean().optional(),
});

export type ApiErrorResponse = Omit<z.infer<typeof apiErrorResponseSchema>, 'reason'> & {
  reason?: ApiErrorReason;
};

export * from './work-accident-deadlines';
export * from './work-accident-documents';
export * from './work-accident-statements';
export * from './work-accidents';
export * from './worker-facts';
export * from './working-days';
