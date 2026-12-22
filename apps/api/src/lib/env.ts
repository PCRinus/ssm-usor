import type {
  CurrentUser,
  ExtractorService,
  FileBackupMessage,
  ImportLibraryPart,
  InstructionsPart,
  MailService,
  PdfService,
  SignerService,
  SmsService,
} from '@ssm-usor/contracts';
import { z } from 'zod';

import type { AuditActor } from './admin-db';
import { ApiError } from './errors';
import type { ImpersonationRow } from './impersonation';
import type { Membership } from './membership';
import type { Participation } from './participant';

export type RegenerationMessage =
  | { jobId: string; clientId: string }
  | { kind: 'client_bulk'; jobId: string }
  | {
      kind: 'signature_notice';
      accountId: string;
      place: 'portal' | 'app';
      requestIds: string[];
      actor: AuditActor;
    }
  | { kind: 'training_sheet_row'; recordId: string; actor: AuditActor };

// Not the Workers `Queue` type: the Node scripts that import this file do not know it.
export type RegenerationQueue = {
  sendBatch(
    messages: Iterable<{ body: RegenerationMessage; delaySeconds?: number }>
  ): Promise<unknown>;
};

// `deferred` counts the times a message was sent again while the extractor was unavailable;
// `owner`, the message that claimed a scan before it was deferred. A scan without `pages` sorts
// the file and sends its pages. `attempt` is the library part's reading the message is for. A
// message without `part` is about the import itself. `offset` is where a copy goes on, in its
// objects by name.
export type ImportMessage =
  | { type: 'prepare'; importId: string; fileId: string; deferred?: number }
  | { type: 'sort'; importId: string }
  | {
      type: 'scan';
      importId: string;
      fileId: string;
      pages?: number[];
      owner?: string;
      deferred?: number;
    }
  | { type: 'read'; importId: string; waits: number; progress?: number }
  | { type: 'check'; importId: string }
  | { type: 'copy'; importId: string }
  | { type: 'ended'; importId: string; part?: ImportLibraryPart }
  | { type: 'keep'; importId: string; part?: ImportLibraryPart; offset?: number }
  | {
      type: 'read-instructions';
      owner?: string;
      importId: string;
      part: InstructionsPart;
      attempt: number;
    }
  | { type: 'read-risks'; importId: string; attempt: number }
  | { type: 'locate'; importId: string; fileId: string; page: number };

export type ImportQueue = {
  send(body: ImportMessage, options?: { delaySeconds?: number }): Promise<unknown>;
  sendBatch(messages: Iterable<{ body: ImportMessage }>): Promise<unknown>;
};

export type OrganizationExportMessage =
  { type: 'slice'; exportId: string; partId: string } | { type: 'join'; exportId: string };

export type OrganizationExportQueue = {
  send(body: OrganizationExportMessage, options?: { delaySeconds?: number }): Promise<unknown>;
  sendBatch(messages: Iterable<{ body: OrganizationExportMessage }>): Promise<unknown>;
};

export type ApiEnv = {
  Bindings: {
    // "production" or "non-prod", set by the deploy workflow; absent under `wrangler dev`.
    ENVIRONMENT?: string;
    // Radar (ADR 049): "true" where it is on. Unset, it is on only outside a deployment.
    RADAR_ENABLED?: string;
    SUPABASE_URL?: string;
    SUPABASE_PUBLISHABLE_KEY?: string;
    CORS_ORIGINS?: string;
    // Bypasses row-level security. Read it only through createAdminClient.
    SUPABASE_SECRET_KEY?: string;
    TURNSTILE_SECRET_KEY?: string;
    // Signs Supabase Auth's hook calls: "v1,whsec_<base64>", the same value Supabase holds.
    SUPABASE_AUTH_HOOK_SECRET?: string;
    // The same for its Send SMS hook, a secret of its own.
    SUPABASE_AUTH_SMS_HOOK_SECRET?: string;
    // Used only by the API to sign verified PostHog Support identities.
    POSTHOG_SUPPORT_SECRET_KEY?: string;
    MARKETING_ORIGIN?: string;
    // Where the SPA lives, for links in emails.
    APP_ORIGIN?: string;
    // Where the participants' portal lives, for the invitation messages.
    PORTAL_ORIGIN?: string;
    // Where this API is reachable from an email; the request URL is not reliable under wrangler dev.
    API_ORIGIN?: string;
    MAIL?: MailService;
    SMS?: SmsService;
    PDF?: PdfService;
    // "service" where apps/pdf is deployed and the binding above is to be used.
    PDF_CONVERSION?: string;
    // A Gotenberg reached by URL instead, for local development and the flow tests.
    GOTENBERG_URL?: string;
    // apps/pdf again, typed for signing (ADR 023); used under the same PDF_CONVERSION switch.
    SIGNER?: SignerService;
    // A signer container reached by URL instead, for local development.
    SIGNER_URL?: string;
    // apps/pdf again, typed for reading an import's files (ADR 030); the same switch.
    EXTRACTOR?: ExtractorService;
    // An extractor container reached by URL instead, for local development.
    EXTRACTOR_URL?: string;
    // The app's certificate authority (ADR 023): its P-256 key as PKCS#8 PEM, its certificate
    // as PEM, and the AES-256 key, base64, under which signers' private keys are stored.
    // `pnpm --filter @ssm-usor/api signing:ca` makes all three.
    SIGNING_CA_KEY?: string;
    SIGNING_CA_CERT?: string;
    SIGNING_KEY_ENCRYPTION_KEY?: string;
    // Bulk regeneration (ADR 017) and what follows a saved training (ADR 023), consumed by this
    // same Worker.
    REGENERATION_QUEUE?: RegenerationQueue;
    // Billing (ADR 029): a Stripe sandbox key on non-prod, a live restricted key in production.
    STRIPE_SECRET_KEY?: string;
    // "whsec_…", shown by Stripe only when the webhook endpoint is created.
    STRIPE_WEBHOOK_SECRET?: string;
    // Oblio's API login: the account's email, and the API secret that changes with its password.
    OBLIO_CLIENT_ID?: string;
    OBLIO_CLIENT_SECRET?: string;
    // Anything but "invoice" issues proformas, since Oblio has no test mode (ADR 029).
    OBLIO_DOCUMENTS?: string;
    // Imports from documents (ADR 030), consumed by this same Worker.
    IMPORT_QUEUE?: ImportQueue;
    // Organization data archives (ADR 029), consumed by this same Worker.
    EXPORT_QUEUE?: OrganizationExportQueue;
    FILE_BACKUPS?: { send(message: FileBackupMessage): Promise<unknown> };
    // Cloudflare AI Gateway, through which an import's files reach the models (ADR 030):
    // https://gateway.ai.cloudflare.com/v1/<account>/<gateway>, and a token with AI Gateway Run.
    AI_GATEWAY_URL?: string;
    AI_GATEWAY_TOKEN?: string;
    // A Discord webhook, one per environment, for the imports' alerts (ADR 037) and the Supabase
    // Auth limit alerts (#517); without it they are skipped.
    DISCORD_ALERTS_WEBHOOK?: string;
    // A Discord webhook, one channel per environment, for invoicing problems (ADR 029); without
    // it they are skipped.
    DISCORD_BILLING_WEBHOOK?: string;
    // The admin area (ADR 038), which the imports' alerts link to; unset locally, where they
    // carry no link.
    ADMIN_ORIGIN?: string;
  };
  Variables: {
    user: CurrentUser;
    aal2: boolean;
    adminClaim: boolean;
    // The admin claim on a session that passed its second factor (ADR 038).
    platformAdmin: boolean;
    // A session that effective_user_id() may act on as someone else.
    mayImpersonate: boolean;
    accessToken: string;
    membership: Membership;
    // Unset until read; see currentImpersonation.
    impersonation: ImpersonationRow | null | undefined;
    participations: Participation[];
    readOnlyAllowed: boolean;
  };
};

export const supabaseConfigSchema = z.object({
  SUPABASE_URL: z.url().pipe(
    z.string().refine((value) => {
      const url = new URL(value);
      return (
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
      );
    })
  ),
  SUPABASE_PUBLISHABLE_KEY: z.string().startsWith('sb_publishable_').min(16),
});

type OriginName =
  'CORS_ORIGINS' | 'MARKETING_ORIGIN' | 'APP_ORIGIN' | 'PORTAL_ORIGIN' | 'API_ORIGIN';

// No default: a production address would send a non-production user to production (ADR 025).
function requiredOrigin(env: ApiEnv['Bindings'], name: OriginName) {
  const value = env[name]?.trim();
  if (value) return value;
  console.error(`${name} is not set.`);
  throw new ApiError('service_unavailable');
}

export function allowedOrigins(env: ApiEnv['Bindings']) {
  return requiredOrigin(env, 'CORS_ORIGINS')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function marketingOrigin(env: ApiEnv['Bindings']) {
  return requiredOrigin(env, 'MARKETING_ORIGIN');
}

export function appOrigin(env: ApiEnv['Bindings']) {
  return requiredOrigin(env, 'APP_ORIGIN');
}

export function subscriptionUrl(env: ApiEnv['Bindings']) {
  return new URL('/organizatie/abonament', appOrigin(env)).href;
}

export function organizationExportsUrl(env: ApiEnv['Bindings']) {
  return new URL('/organizatie/export-date', appOrigin(env)).href;
}

export function portalOrigin(env: ApiEnv['Bindings']) {
  return requiredOrigin(env, 'PORTAL_ORIGIN');
}

export function apiOrigin(env: ApiEnv['Bindings']) {
  return requiredOrigin(env, 'API_ORIGIN');
}

export const isProduction = (env: ApiEnv['Bindings']) => env.ENVIRONMENT === 'production';

// Every deployment sets ENVIRONMENT, so an unset switch can mean on only under `wrangler dev` and
// the tests.
export const radarEnabled = (env: ApiEnv['Bindings']) =>
  env.RADAR_ENABLED === undefined ? !env.ENVIRONMENT : env.RADAR_ENABLED === 'true';
