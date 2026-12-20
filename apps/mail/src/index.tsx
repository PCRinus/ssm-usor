import {
  type AccessNoticeEmail,
  accessNoticeEmailSchema,
  type BillingPaymentNoticeEmail,
  billingPaymentNoticeEmailSchema,
  type CardExpiringEmail,
  cardExpiringEmailSchema,
  type EmployeesOverStepNoticeEmail,
  employeesOverStepNoticeEmailSchema,
  type ExtrasNoticeEmail,
  extrasNoticeEmailSchema,
  type MailReceipt,
  type MailService,
  type OrganizationExportNoticeEmail,
  organizationExportNoticeEmailSchema,
  type OrganizationInvitationEmail,
  organizationInvitationEmailSchema,
  type ParticipantInvitationEmail,
  participantInvitationEmailSchema,
  type PasswordChangedEmail,
  passwordChangedEmailSchema,
  type PasswordResetEmail,
  passwordResetEmailSchema,
  type ServiceContractEmail,
  serviceContractEmailSchema,
  type SignatureRequestEmail,
  signatureRequestEmailSchema,
  type SignedCopyReceivedEmail,
  signedCopyReceivedEmailSchema,
  type SignInCodeEmail,
  signInCodeEmailSchema,
  type SigningCodeEmail,
  signingCodeEmailSchema,
  type SignupConfirmationEmail,
  signupConfirmationEmailSchema,
  type SmsUsageNoticeEmail,
  smsUsageNoticeEmailSchema,
  type StatementCorrectionEmail,
  statementCorrectionEmailSchema,
  type StatementRequestEmail,
  statementRequestEmailSchema,
  type TwoFactorResetEmail,
  twoFactorResetEmailSchema,
  type WaitlistConfirmationEmail,
  waitlistConfirmationEmailSchema,
} from '@ssm-usor/contracts/mail';
import { WorkerEntrypoint } from 'cloudflare:workers';

import AccessNotice, { subject as accessNoticeSubject } from './emails/access-notice';
import BillingPaymentNotice, {
  subject as billingPaymentNoticeSubject,
} from './emails/billing-payment-notice';
import CardExpiring, { subject as cardExpiringSubject } from './emails/card-expiring';
import EmployeesOverStepNotice, {
  subject as employeesOverStepNoticeSubject,
} from './emails/employees-over-step-notice';
import ExtrasNotice, { subject as extrasNoticeSubject } from './emails/extras-notice';
import OrganizationExportNotice, {
  subject as organizationExportNoticeSubject,
} from './emails/organization-export-notice';
import OrganizationInvitation, {
  subject as invitationSubject,
} from './emails/organization-invitation';
import ParticipantInvitation, {
  subject as participantInvitationSubject,
} from './emails/participant-invitation';
import PasswordChanged, { subject as passwordChangedSubject } from './emails/password-changed';
import PasswordReset, { subject as passwordResetSubject } from './emails/password-reset';
import ServiceContract, { subject as serviceContractSubject } from './emails/service-contract';
import SignInCode, { subject as signInCodeSubject } from './emails/sign-in-code';
import SignatureRequest, { subject as signatureRequestSubject } from './emails/signature-request';
import SignedCopyReceived, {
  subject as signedCopyReceivedSubject,
} from './emails/signed-copy-received';
import SigningCode, { subject as signingCodeSubject } from './emails/signing-code';
import SignupConfirmation, {
  subject as signupConfirmationSubject,
} from './emails/signup-confirmation';
import SmsUsageNotice, { subject as smsUsageNoticeSubject } from './emails/sms-usage-notice';
import StatementCorrection, {
  subject as statementCorrectionSubject,
} from './emails/statement-correction';
import StatementRequest, { subject as statementRequestSubject } from './emails/statement-request';
import TwoFactorReset, { subject as twoFactorResetSubject } from './emails/two-factor-reset';
import WaitlistConfirmation, { subject as waitlistSubject } from './emails/waitlist-confirmation';
import type { MailEnv } from './env';
import { sendEmail } from './send';

export class Mail extends WorkerEntrypoint<MailEnv> implements MailService {
  async sendWaitlistConfirmation(input: WaitlistConfirmationEmail): Promise<MailReceipt> {
    const { to, confirmUrl } = waitlistConfirmationEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: waitlistSubject,
      body: <WaitlistConfirmation confirmUrl={confirmUrl} />,
    });
  }

  async sendOrganizationInvitation(input: OrganizationInvitationEmail): Promise<MailReceipt> {
    const { to, ...invitation } = organizationInvitationEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: invitationSubject(invitation.organizationName),
      body: <OrganizationInvitation {...invitation} />,
    });
  }

  async sendPasswordReset(input: PasswordResetEmail): Promise<MailReceipt> {
    const { to, ...reset } = passwordResetEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: passwordResetSubject,
      body: <PasswordReset {...reset} />,
    });
  }

  async sendPasswordChanged(input: PasswordChangedEmail): Promise<MailReceipt> {
    const { to, ...notice } = passwordChangedEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: passwordChangedSubject,
      body: <PasswordChanged {...notice} />,
    });
  }

  async sendTwoFactorReset(input: TwoFactorResetEmail): Promise<MailReceipt> {
    const { to, ...notice } = twoFactorResetEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: twoFactorResetSubject,
      body: <TwoFactorReset {...notice} />,
    });
  }

  async sendSignupConfirmation(input: SignupConfirmationEmail): Promise<MailReceipt> {
    const { to, ...confirmation } = signupConfirmationEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: signupConfirmationSubject,
      body: <SignupConfirmation {...confirmation} />,
    });
  }

  async sendServiceContract(input: ServiceContractEmail): Promise<MailReceipt> {
    const { to, attachment, ...contract } = serviceContractEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: serviceContractSubject(contract.organizationName),
      body: <ServiceContract {...contract} />,
      sender: { name: contract.senderName, email: contract.senderEmail },
      from: this.env.MAIL_FROM_CONTRACTS,
      attachments: [attachment],
    });
  }

  async sendSignedCopyReceived(input: SignedCopyReceivedEmail): Promise<MailReceipt> {
    const { to, ...received } = signedCopyReceivedEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: signedCopyReceivedSubject(received.clientName),
      body: <SignedCopyReceived {...received} />,
    });
  }

  async sendParticipantInvitation(input: ParticipantInvitationEmail): Promise<MailReceipt> {
    const { to, ...invitation } = participantInvitationEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: participantInvitationSubject(invitation.clientName),
      body: <ParticipantInvitation {...invitation} />,
    });
  }

  async sendSignInCode(input: SignInCodeEmail): Promise<MailReceipt> {
    const { to, ...code } = signInCodeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: signInCodeSubject(code.code),
      body: <SignInCode {...code} />,
    });
  }

  async sendSigningCode(input: SigningCodeEmail): Promise<MailReceipt> {
    const { to, ...code } = signingCodeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: signingCodeSubject(code.code),
      body: <SigningCode {...code} />,
    });
  }

  async sendSignatureRequest(input: SignatureRequestEmail): Promise<MailReceipt> {
    const { to, ...request } = signatureRequestEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: signatureRequestSubject(request.count),
      body: <SignatureRequest {...request} />,
    });
  }

  async sendStatementRequest(input: StatementRequestEmail): Promise<MailReceipt> {
    const { to, ...request } = statementRequestEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: statementRequestSubject,
      body: <StatementRequest {...request} />,
    });
  }

  async sendStatementCorrection(input: StatementCorrectionEmail): Promise<MailReceipt> {
    const { to, ...correction } = statementCorrectionEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: statementCorrectionSubject(correction.clientName),
      body: <StatementCorrection {...correction} />,
    });
  }

  async sendSmsUsageNotice(input: SmsUsageNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = smsUsageNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: smsUsageNoticeSubject(notice),
      body: <SmsUsageNotice {...notice} />,
    });
  }

  async sendEmployeesOverStepNotice(input: EmployeesOverStepNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = employeesOverStepNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: employeesOverStepNoticeSubject(notice),
      body: <EmployeesOverStepNotice {...notice} />,
    });
  }

  async sendExtrasNotice(input: ExtrasNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = extrasNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: extrasNoticeSubject(notice),
      body: <ExtrasNotice {...notice} />,
    });
  }

  async sendBillingPaymentNotice(input: BillingPaymentNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = billingPaymentNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: billingPaymentNoticeSubject(notice),
      body: <BillingPaymentNotice {...notice} />,
    });
  }

  async sendAccessNotice(input: AccessNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = accessNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: accessNoticeSubject(notice),
      body: <AccessNotice {...notice} />,
    });
  }

  async sendCardExpiring(input: CardExpiringEmail): Promise<MailReceipt> {
    const { to, ...notice } = cardExpiringEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: cardExpiringSubject(notice),
      body: <CardExpiring {...notice} />,
    });
  }

  async sendOrganizationExportNotice(input: OrganizationExportNoticeEmail): Promise<MailReceipt> {
    const { to, ...notice } = organizationExportNoticeEmailSchema.parse(input);

    return sendEmail(this.env, {
      to,
      subject: organizationExportNoticeSubject(notice),
      body: <OrganizationExportNotice {...notice} />,
    });
  }
}

// The Worker has no routes; this only answers if one is ever attached by mistake.
export default {
  fetch: () => new Response('Not found', { status: 404 }),
};
