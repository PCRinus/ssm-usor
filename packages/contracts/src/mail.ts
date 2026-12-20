import { z } from 'zod';

import {
  organizationExportKindLabels,
  organizationExportKinds,
  organizationExportKindSchema,
} from './organization-exports';

export { organizationExportKindLabels, organizationExportKinds };

export const waitlistConfirmationEmailSchema = z.object({
  to: z.email(),
  confirmUrl: z.url(),
});

export type WaitlistConfirmationEmail = z.infer<typeof waitlistConfirmationEmailSchema>;

export const organizationInvitationEmailSchema = z.object({
  to: z.email(),
  /** The accept page in the SPA, token included. */
  acceptUrl: z.url(),
  organizationName: z.string().trim().min(2).max(160),
  /** Null when the person who invited has no profile name. */
  inviterName: z.string().trim().min(2).max(120).nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
});

export type OrganizationInvitationEmail = z.infer<typeof organizationInvitationEmailSchema>;

export const passwordResetEmailSchema = z.object({
  to: z.email(),
  /** The reset page in the SPA, carrying Supabase's recovery token hash. */
  resetUrl: z.url(),
  /** How long the link works; Supabase Auth's OTP expiry, in minutes. */
  expiresInMinutes: z
    .int()
    .min(1)
    .max(24 * 60),
});

export type PasswordResetEmail = z.infer<typeof passwordResetEmailSchema>;

/** Tells the owner of an account that its password changed, in case it was not them. */
export const passwordChangedEmailSchema = z.object({
  to: z.email(),
  /** Where to ask for a reset link in the SPA, for someone who did not make the change. */
  forgotPasswordUrl: z.url(),
});

export type PasswordChangedEmail = z.infer<typeof passwordChangedEmailSchema>;

/** Tells the owner of an account that its two-factor authentication was reset via recovery code or support. */
export const twoFactorResetEmailSchema = z.object({
  to: z.email(),
  reason: z.enum(['recovery_code', 'admin_reset']),
  /** The Securitate section in Settings, where a new authenticator can be configured. */
  securityUrl: z.url(),
});

export type TwoFactorResetEmail = z.infer<typeof twoFactorResetEmailSchema>;

export const signupConfirmationEmailSchema = z.object({
  to: z.email(),
  /** The confirmation page in the SPA, carrying Supabase's signup token hash. */
  confirmUrl: z.url(),
  /** How long the link works; Supabase Auth's OTP expiry, in minutes. */
  expiresInMinutes: z
    .int()
    .min(1)
    .max(24 * 60),
});

export type SignupConfirmationEmail = z.infer<typeof signupConfirmationEmailSchema>;

/**
 * A service contract sent by an owner to the company's contact (ADR 007). Unlike the other
 * emails it goes to someone who has no account, in the owner's name: replies go to the owner,
 * who also gets a copy.
 */
export const serviceContractEmailSchema = z.object({
  to: z.email(),
  /** The owner who sends it: where replies go, and who is copied. */
  senderEmail: z.email(),
  /** Null when the owner has no profile name. */
  senderName: z.string().trim().min(2).max(120).nullable(),
  organizationName: z.string().trim().min(2).max(200),
  clientName: z.string().trim().min(2).max(200),
  contractNumber: z.int().min(1),
  contractDate: z.iso.date(),
  /** A few words of the owner's own, above the standard text. */
  note: z.string().trim().max(1000).nullable(),
  /** The public page where the signed copy comes back, token included. */
  returnUrl: z.url(),
  /** The issued PDF, in Base64. Resend takes 40 MB an email; a contract is well under one. */
  attachment: z.object({
    fileName: z.string().min(5).max(200).endsWith('.pdf'),
    contentBase64: z.string().min(1).max(14_000_000),
  }),
});

export type ServiceContractEmail = z.infer<typeof serviceContractEmailSchema>;

/** Tells the owner who sent a contract that its signed copy came back through the return link. */
export const signedCopyReceivedEmailSchema = z.object({
  to: z.email(),
  clientName: z.string().trim().min(2).max(200),
  contractNumber: z.int().min(1),
  contractDate: z.iso.date(),
  /** The lead's page in the SPA, where the copy is confirmed. */
  leadUrl: z.url(),
});

export type SignedCopyReceivedEmail = z.infer<typeof signedCopyReceivedEmailSchema>;

/**
 * Tells a participant who invited them to the portal and where it is (ADR 022). It carries no
 * token: the person signs in with a code sent to the address this email came to.
 */
export const participantInvitationEmailSchema = z.object({
  to: z.email(),
  clientName: z.string().trim().min(2).max(200),
  organizationName: z.string().trim().min(2).max(200),
  portalUrl: z.url(),
});

export type ParticipantInvitationEmail = z.infer<typeof participantInvitationEmailSchema>;

/** The portal's one-time sign-in code, sent through Supabase Auth's Send Email hook. */
export const signInCodeEmailSchema = z.object({
  to: z.email(),
  code: z.string().regex(/^\d{6,10}$/),
  /** How long the code works; Supabase Auth's email OTP expiry, in minutes. */
  expiresInMinutes: z
    .int()
    .min(1)
    .max(24 * 60),
});

export type SignInCodeEmail = z.infer<typeof signInCodeEmailSchema>;

/** The code a signer types to sign (ADR 023): the API's own, not Supabase Auth's. */
export const signingCodeEmailSchema = z.object({
  to: z.email(),
  code: z.string().regex(/^\d{6}$/),
  expiresInMinutes: z.int().min(1).max(60),
});

export type SigningCodeEmail = z.infer<typeof signingCodeEmailSchema>;

/**
 * Tells a signer that trainings wait for their signature (ADR 023): a count, never the list, and
 * the place they sign in, the portal for a participant or the app for a member.
 */
export const signatureRequestEmailSchema = z.object({
  to: z.email(),
  count: z.int().min(1).max(10_000),
  organizationName: z.string().trim().min(2).max(200),
  signUrl: z.url(),
  place: z.enum(['portal', 'app']),
});

export type SignatureRequestEmail = z.infer<typeof signatureRequestEmailSchema>;

/** Asks a worker for a statement about an accident (ADR 050): nothing of the event itself. */
export const statementRequestEmailSchema = z.object({
  to: z.email(),
  organizationName: z.string().trim().min(2).max(200),
  portalUrl: z.url(),
});

export type StatementRequestEmail = z.infer<typeof statementRequestEmailSchema>;

/**
 * Tells the specialist who asked for a statement that the declarant reported a wrong fact. The
 * note stays in the app, so no personal data travels by email.
 */
export const statementCorrectionEmailSchema = z.object({
  to: z.email(),
  declarantName: z.string().trim().min(1).max(300),
  clientName: z.string().trim().min(1).max(300),
  caseUrl: z.url(),
});

export type StatementCorrectionEmail = z.infer<typeof statementCorrectionEmailSchema>;

export const smsUsageNoticeKinds = ['sms_80', 'sms_100'] as const;
export type SmsUsageNoticeKind = (typeof smsUsageNoticeKinds)[number];

/**
 * Tells an organization's owner that the month's signing codes by SMS reached 80 % or all those
 * included (ADR 029). Once per kind and month.
 */
export const smsUsageNoticeEmailSchema = z.object({
  to: z.email(),
  kind: z.enum(smsUsageNoticeKinds),
  organizationName: z.string().trim().min(2).max(200),
  /** "Start" or "Profesional"; null for a tester's trial, whose codes are no plan's. */
  planName: z.string().trim().min(2).max(40).nullable(),
  /**
   * True when the owner turned SMS extras on: codes past the included ones go on and are billed,
   * up to the ceiling. False for a stop at the included ones.
   */
  billed: z.boolean(),
  used: z.int().min(0),
  /** The plan's codes plus any granted by hand. */
  included: z.int().min(1),
  /** The included codes plus the extra ones the ceiling allows; null for a stop. */
  cap: z.int().min(1).nullable(),
  overageCents: z.int().min(1),
  periodStart: z.iso.datetime({ offset: true }),
  /** The first moment of the next month, when the count starts again. */
  periodEnd: z.iso.datetime({ offset: true }),
  /** The Abonament tab in the SPA. */
  subscriptionUrl: z.url(),
});

export type SmsUsageNoticeEmail = z.infer<typeof smsUsageNoticeEmailSchema>;

export const employeesOverStepNoticeKinds = ['employees_over', 'employees_soon'] as const;
export type EmployeesOverStepNoticeKind = (typeof employeesOverStepNoticeKinds)[number];

/**
 * Tells an organization's owner that its active employees passed the plan's step, and again three
 * days before the last day new employees can be added (ADR 029). Once per kind each time the
 * count passes the step.
 */
export const employeesOverStepNoticeEmailSchema = z.object({
  to: z.email(),
  kind: z.enum(employeesOverStepNoticeKinds),
  organizationName: z.string().trim().min(2).max(200),
  employees: z.int().min(1),
  /** The step, or a trial's own limit. */
  limit: z.int().min(1),
  /** The last day, in Romanian time, new employees can be added. */
  lastDay: z.iso.date(),
  /** The Abonament tab in the SPA. */
  subscriptionUrl: z.url(),
});

export type EmployeesOverStepNoticeEmail = z.infer<typeof employeesOverStepNoticeEmailSchema>;

/**
 * Tells an organization's owner that one kind of extras reached 80 % of what its monthly ceiling
 * buys, or the ceiling itself (ADR 029, amendment of 2026-11-14). Once per kind, level and month.
 */
export const extrasNoticeEmailSchema = z.object({
  to: z.email(),
  kind: z.enum(['sms', 'credits']),
  level: z.enum(['near', 'reached']),
  organizationName: z.string().trim().min(2).max(200),
  ceilingCents: z.int().min(100),
  // Without VAT.
  spentCents: z.int().min(0),
  // Extra codes sent, or extra credits bought, this month; and what the ceiling buys.
  used: z.int().min(0),
  limit: z.int().min(0),
  /** The first moment of the next month, which bills this one and starts again. */
  periodEnd: z.iso.datetime({ offset: true }),
  subscriptionUrl: z.url(),
});

export type ExtrasNoticeEmail = z.infer<typeof extrasNoticeEmailSchema>;

const billingPaymentNoticeBase = {
  to: z.email(),
  organizationName: z.string().trim().min(2).max(200),
  /** The Abonament tab in the SPA. */
  subscriptionUrl: z.url(),
};

/**
 * Tells an organization's owner (and invoice email, if distinct) when a renewal or plan-change
 * payment fails, a few days before full access ends, or when Stripe cancels the subscription
 * after failed retries (ADR 029).
 */
export const billingPaymentNoticeEmailSchema = z.discriminatedUnion('kind', [
  z.object({
    ...billingPaymentNoticeBase,
    kind: z.literal('payment_failed'),
    reason: z.enum(['renewal', 'change']),
    // Amount due in minor units (cents), VAT included.
    amountCents: z.int().min(1),
    currency: z.string().trim().length(3),
    // Romanian calendar day full access ends (14 days from first failure); null when not past due.
    accessUntil: z.iso.date().nullable(),
    nextStep: z.enum(['retry', 'confirmation', 'none']),
  }),
  z.object({
    ...billingPaymentNoticeBase,
    kind: z.literal('payment_failed_reminder'),
    accessUntil: z.iso.date(),
  }),
  z.object({
    ...billingPaymentNoticeBase,
    kind: z.literal('subscription_canceled_unpaid'),
    // Romanian calendar day full access ends (or ended); 30 days of read-only follow it.
    accessUntil: z.iso.date().nullable(),
  }),
]);

export type BillingPaymentNoticeEmail = z.infer<typeof billingPaymentNoticeEmailSchema>;

const accessNoticeBase = {
  to: z.email(),
  organizationName: z.string().trim().min(2).max(200),
  /** The Abonament tab in the SPA. */
  subscriptionUrl: z.url(),
};

/**
 * Tells an organization's owner that its trial is about to end without a plan, or that the
 * account became read-only and when its data is deleted (ADR 029).
 */
export const accessNoticeEmailSchema = z.discriminatedUnion('kind', [
  z.object({
    ...accessNoticeBase,
    kind: z.literal('trial_ending'),
    // Romanian calendar days until `endsOn`: 0 when the trial ends later today.
    daysLeft: z.int().min(0).max(7),
    endsOn: z.iso.date(),
    readOnlyDays: z.int().min(1),
  }),
  z.object({
    ...accessNoticeBase,
    kind: z.literal('read_only'),
    ended: z.enum(['trial', 'subscription']),
    endedOn: z.iso.date(),
    deletesOn: z.iso.date(),
  }),
]);

export type AccessNoticeEmail = z.infer<typeof accessNoticeEmailSchema>;

/**
 * Tells an organization's owner that the card its subscription is charged to is about to expire
 * (ADR 029).
 */
export const cardExpiringEmailSchema = z.object({
  to: z.email(),
  organizationName: z.string().trim().min(2).max(200),
  /** "Visa"; null for a brand the app has no name for. */
  cardBrand: z.string().trim().min(2).max(40).nullable(),
  last4: z.string().regex(/^\d{4}$/),
  // Romanian calendar days until `expiresOn`: 0 on the card's last valid day.
  daysLeft: z.int().min(0).max(30),
  /** The last day the card can still be charged. */
  expiresOn: z.iso.date(),
  /** The plan's next renewal, before or after the card expires. */
  renewsOn: z.iso.date(),
  subscriptionUrl: z.url(),
});

export type CardExpiringEmail = z.infer<typeof cardExpiringEmailSchema>;

const organizationExportNoticeBase = {
  to: z.email(),
  organizationName: z.string().trim().min(2).max(200),
  /** The „Export date” tab in the SPA; never a link to the archive file itself. */
  exportUrl: z.url(),
};

/**
 * Tells the owner who asked for an organization archive that it is ready or that it could not be
 * prepared (ADR 029, amendment of 2026-12-20).
 */
export const organizationExportNoticeEmailSchema = z.discriminatedUnion('kind', [
  z.object({
    ...organizationExportNoticeBase,
    kind: z.literal('ready'),
    kinds: z
      .array(organizationExportKindSchema)
      .min(1)
      .max(organizationExportKinds.length)
      .refine((kinds) => new Set(kinds).size === kinds.length, {
        message: 'Each kind is listed at most once.',
      }),
    includeArchived: z.boolean(),
    sizeBytes: z.int().nonnegative(),
    /** Romanian calendar day the archive expires (earlier of 7 days and scheduled deletion). */
    expiresOn: z.iso.date(),
  }),
  z.object({
    ...organizationExportNoticeBase,
    kind: z.literal('failed'),
  }),
]);

export type OrganizationExportNoticeEmail = z.infer<typeof organizationExportNoticeEmailSchema>;

/** `id` is the provider's message id, or null when the email was only logged. */
export type MailReceipt = { id: string | null };

/**
 * The RPC surface of the mail Worker. `apps/mail` implements it and callers type
 * their service binding with it, so neither application imports the other.
 * Every method rejects when the email could not be handed to the provider.
 */
export interface MailService {
  sendWaitlistConfirmation(input: WaitlistConfirmationEmail): Promise<MailReceipt>;
  sendOrganizationInvitation(input: OrganizationInvitationEmail): Promise<MailReceipt>;
  sendPasswordReset(input: PasswordResetEmail): Promise<MailReceipt>;
  sendPasswordChanged(input: PasswordChangedEmail): Promise<MailReceipt>;
  sendTwoFactorReset(input: TwoFactorResetEmail): Promise<MailReceipt>;
  sendSignupConfirmation(input: SignupConfirmationEmail): Promise<MailReceipt>;
  sendServiceContract(input: ServiceContractEmail): Promise<MailReceipt>;
  sendSignedCopyReceived(input: SignedCopyReceivedEmail): Promise<MailReceipt>;
  sendParticipantInvitation(input: ParticipantInvitationEmail): Promise<MailReceipt>;
  sendSignInCode(input: SignInCodeEmail): Promise<MailReceipt>;
  sendSigningCode(input: SigningCodeEmail): Promise<MailReceipt>;
  sendSignatureRequest(input: SignatureRequestEmail): Promise<MailReceipt>;
  sendStatementRequest(input: StatementRequestEmail): Promise<MailReceipt>;
  sendStatementCorrection(input: StatementCorrectionEmail): Promise<MailReceipt>;
  sendSmsUsageNotice(input: SmsUsageNoticeEmail): Promise<MailReceipt>;
  sendEmployeesOverStepNotice(input: EmployeesOverStepNoticeEmail): Promise<MailReceipt>;
  sendExtrasNotice(input: ExtrasNoticeEmail): Promise<MailReceipt>;
  sendBillingPaymentNotice(input: BillingPaymentNoticeEmail): Promise<MailReceipt>;
  sendAccessNotice(input: AccessNoticeEmail): Promise<MailReceipt>;
  sendCardExpiring(input: CardExpiringEmail): Promise<MailReceipt>;
  sendOrganizationExportNotice(input: OrganizationExportNoticeEmail): Promise<MailReceipt>;
}
