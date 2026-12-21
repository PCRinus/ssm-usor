// The API for browser flow tests: the real application served by Node, pointed at the local
// Supabase stack, with a mailer that keeps emails in memory instead of sending them. It
// never touches the mail Worker, so a flow test cannot send a real email, even on a machine
// whose mail Worker holds a provider key.
//
//   SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY   from `supabase status`
//   APP_ORIGIN, CORS_ORIGINS                                      where the SPA under test is served
//   PORTAL_ORIGIN                                                 where the portal under test is served
//   API_ORIGIN, MARKETING_ORIGIN                                  for the waitlist; without them it answers 503
//   SUPABASE_AUTH_HOOK_SECRET                                     the local placeholder from supabase/config.toml
//   SUPABASE_AUTH_SMS_HOOK_SECRET                                 the same for the Send SMS hook
//   PORT                                                          defaults to 8797
//   HOST                                                          defaults to 127.0.0.1; 0.0.0.0 on Linux, where the
//                                                                 Supabase containers reach the host over the Docker bridge
//
// The local stack's Send Email and Send SMS hooks point here, so signing up, asking for a
// password reset or for a code through Supabase lands in the same in-memory mailbox, which
// keeps a text message under its phone number.
import { createServer } from 'node:http';

import type { MailService, SmsService } from '@ssm-usor/contracts';

import { createApp } from '../src/app';
import type {
  ApiEnv,
  OrganizationExportMessage,
  OrganizationExportQueue,
  RegenerationQueue,
} from '../src/lib/env';
import {
  consumeRegenerationBatch,
  lastDelivery,
} from '../src/modules/documents/regeneration-queue';
import {
  consumeOrganizationExportBatch,
  consumeOrganizationExportDeadLetters,
  lastDelivery as exportLastDelivery,
} from '../src/modules/organization-exports/queue';

const supabaseUrl = process.env.SUPABASE_URL ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(supabaseUrl)) {
  throw new Error('The e2e server only runs against a local Supabase stack.');
}

// `url` is what the person would click; an email without a link says what it carried instead.
const sent: { to: string; kind: string; url: string }[] = [];
const record = (kind: string, to: string, url: string) => {
  sent.push({ to, kind, url });
  return Promise.resolve({ id: null });
};
const mail: MailService = {
  sendWaitlistConfirmation: ({ to, confirmUrl }) => record('waitlist', to, confirmUrl),
  sendOrganizationInvitation: ({ to, acceptUrl }) => record('invitation', to, acceptUrl),
  sendPasswordReset: ({ to, resetUrl }) => record('password-reset', to, resetUrl),
  sendSignupConfirmation: ({ to, confirmUrl }) => record('signup-confirmation', to, confirmUrl),
  sendPasswordChanged: ({ to, forgotPasswordUrl }) =>
    record('password-changed', to, forgotPasswordUrl),
  sendTwoFactorReset: ({ to, reason, securityUrl }) =>
    record('two-factor-reset', to, `${securityUrl} reason=${reason}`),
  sendServiceContract: ({ to, senderEmail, attachment, returnUrl }) =>
    record(
      'service-contract',
      to,
      `${returnUrl} cc=${senderEmail}; ${attachment.fileName}; ${attachment.contentBase64.slice(0, 8)}`
    ),
  sendSignedCopyReceived: ({ to, leadUrl }) => record('signed-copy-received', to, leadUrl),
  sendParticipantInvitation: ({ to, portalUrl }) => record('participant-invitation', to, portalUrl),
  sendSignInCode: ({ to, code }) => record('sign-in-code', to, `code=${code}`),
  sendSigningCode: ({ to, code }) => record('signing-code', to, `code=${code}`),
  sendSignatureRequest: ({ to, signUrl, count }) =>
    record('signature-request', to, `${signUrl} count=${count}`),
  sendSmsUsageNotice: ({ to, kind, subscriptionUrl, used }) =>
    record('sms-usage-notice', to, `${subscriptionUrl} kind=${kind} used=${used}`),
  sendEmployeesOverStepNotice: ({ to, kind, subscriptionUrl, lastDay }) =>
    record('employees-over-step-notice', to, `${subscriptionUrl} kind=${kind} lastDay=${lastDay}`),
  sendExtrasNotice: ({ to, kind, level, subscriptionUrl }) =>
    record('extras-notice', to, `${subscriptionUrl} kind=${kind} level=${level}`),
  sendBillingPaymentNotice: ({ to, kind, subscriptionUrl, accessUntil }) =>
    record(
      'billing-payment-notice',
      to,
      `${subscriptionUrl} kind=${kind} accessUntil=${accessUntil ?? 'none'}`
    ),
  sendAccessNotice: ({ to, kind, subscriptionUrl }) =>
    record('access-notice', to, `${subscriptionUrl} kind=${kind}`),
  sendCardExpiring: ({ to, subscriptionUrl, expiresOn }) =>
    record('card-expiring', to, `${subscriptionUrl} expiresOn=${expiresOn}`),
  sendOrganizationExportNotice: ({ to, kind, exportUrl }) =>
    record('organization-export-notice', to, `${exportUrl} kind=${kind}`),
  sendStatementRequest: ({ to, portalUrl }) => record('statement-request', to, portalUrl),
  sendStatementCorrection: ({ to, caseUrl }) => record('statement-correction', to, caseUrl),
};
const sms: SmsService = {
  sendParticipantInvitation: ({ to, portalUrl }) =>
    record('participant-invitation-sms', to, portalUrl),
  sendSignInCode: ({ to, code }) => record('sign-in-code-sms', to, `code=${code}`),
  sendSigningCode: ({ to, code }) => record('signing-code-sms', to, `code=${code}`),
  sendSignatureRequest: ({ to, signUrl, count }) =>
    record('signature-request-sms', to, `${signUrl} count=${count}`),
  sendStatementRequest: ({ to, portalUrl }) => record('statement-request-sms', to, portalUrl),
};

// Every message arrives as its last delivery: an error fails its item instead of waiting for a
// retry this queue never makes.
const regenerationQueue: RegenerationQueue = {
  sendBatch(messages) {
    const batch = {
      messages: [...messages].map(({ body }) => ({
        body,
        attempts: lastDelivery,
        ack() {},
        retry() {},
      })),
    };
    setTimeout(() => void consumeRegenerationBatch(batch, env), 200);
    return Promise.resolve();
  },
};

let exportMessageSeq = 0;
let activeExportDeliveries = 0;
const maxExportConcurrency = 2;
const readyExportDeliveries: (() => void)[] = [];

function runExportDelivery(task: () => Promise<void>) {
  const start = () => {
    activeExportDeliveries += 1;
    void task().finally(() => {
      activeExportDeliveries -= 1;
      const next = readyExportDeliveries.shift();
      if (next) next();
    });
  };
  if (activeExportDeliveries < maxExportConcurrency) {
    start();
  } else {
    readyExportDeliveries.push(start);
  }
}

function scheduleExportMessage(
  body: OrganizationExportMessage,
  attempts: number,
  delayMs: number,
  id = `e2e-export-${++exportMessageSeq}`
) {
  setTimeout(() => {
    runExportDelivery(async () => {
      let acked = false;
      let retryRequested: { delaySeconds?: number } | null = null;
      const message = {
        id,
        body,
        attempts,
        ack() {
          acked = true;
        },
        retry(options?: { delaySeconds?: number }) {
          retryRequested = options ?? {};
        },
      };
      try {
        await consumeOrganizationExportBatch({ messages: [message] }, env);
      } catch (error) {
        console.error('In-process organization export consumer threw:', error);
        if (!acked && !retryRequested) retryRequested = {};
      }
      if (acked) return;
      if (retryRequested && attempts < exportLastDelivery) {
        const retryDelayMs = Math.max(50, (retryRequested.delaySeconds ?? 1) * 1000);
        scheduleExportMessage(body, attempts + 1, retryDelayMs, id);
        return;
      }
      await consumeOrganizationExportDeadLetters(
        {
          messages: [
            {
              id,
              body,
              attempts: exportLastDelivery,
              ack() {},
              retry() {},
            },
          ],
        },
        env
      );
    });
  }, delayMs);
}

const exportQueue: OrganizationExportQueue = {
  send(body, options) {
    const delayMs = options?.delaySeconds ? options.delaySeconds * 1000 : 50;
    scheduleExportMessage(body, 1, delayMs);
    return Promise.resolve();
  },
  sendBatch(messages) {
    for (const entry of messages) {
      scheduleExportMessage(entry.body, 1, 50);
    }
    return Promise.resolve();
  },
};

const port = Number(process.env.PORT ?? 8797);
const stubStatementIdModel = process.env.E2E_STUB_STATEMENT_ID_MODEL === '1';

const env: ApiEnv['Bindings'] = {
  SUPABASE_URL: supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  SUPABASE_AUTH_HOOK_SECRET: process.env.SUPABASE_AUTH_HOOK_SECRET,
  SUPABASE_AUTH_SMS_HOOK_SECRET: process.env.SUPABASE_AUTH_SMS_HOOK_SECRET,
  CORS_ORIGINS: process.env.CORS_ORIGINS,
  APP_ORIGIN: process.env.APP_ORIGIN,
  PORTAL_ORIGIN: process.env.PORTAL_ORIGIN,
  API_ORIGIN: process.env.API_ORIGIN,
  MARKETING_ORIGIN: process.env.MARKETING_ORIGIN,
  AI_GATEWAY_URL: stubStatementIdModel ? `http://127.0.0.1:${port}/__e2e/model` : undefined,
  AI_GATEWAY_TOKEN: stubStatementIdModel ? 'e2e-statement-id-model' : undefined,
  GOTENBERG_URL: process.env.GOTENBERG_URL || undefined,
  SIGNER_URL: process.env.SIGNER_URL || undefined,
  SIGNING_CA_KEY: process.env.SIGNING_CA_KEY || undefined,
  SIGNING_CA_CERT: process.env.SIGNING_CA_CERT || undefined,
  SIGNING_KEY_ENCRYPTION_KEY: process.env.SIGNING_KEY_ENCRYPTION_KEY || undefined,
  MAIL: mail,
  SMS: sms,
  REGENERATION_QUEUE: regenerationQueue,
  EXPORT_QUEUE: exportQueue,
};

const app = createApp();

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url ?? '/', `http://localhost:${port}`);

  if (stubStatementIdModel && url.pathname === '/__e2e/model/compat/chat/completions') {
    incoming.resume();
    const answer = {
      format: 'old',
      series: 'ZZ',
      number: '000321',
      issuer: 'SPCLEP Cluj-Napoca',
      issuedOn: '2021-08-07',
      expiresOn: '2031-08-07',
    };
    outgoing.setHeader('Content-Type', 'application/json');
    outgoing.end(
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer) } }],
      })
    );
    return;
  }

  if (url.pathname === '/__e2e/emails') {
    const to = url.searchParams.get('to');
    outgoing.setHeader('Content-Type', 'application/json');
    outgoing.end(JSON.stringify(sent.filter((email) => email.to === to)));
    return;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD';
  const response = await app.fetch(
    new Request(url, {
      method: incoming.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    }),
    env
  );

  outgoing.statusCode = response.status;
  response.headers.forEach((value, name) => outgoing.setHeader(name, value));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`e2e API on port ${port} against ${supabaseUrl}`);
});
