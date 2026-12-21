import { WorkerEntrypoint } from 'cloudflare:workers';

import { createAdminApp } from './admin-app';
import { createApp } from './app';
import type { ApiEnv } from './lib/env';
import { scheduledAccessNotices } from './modules/billing/access-notices';
import { scheduledCardExpiryNotices } from './modules/billing/card-expiry-notices';
import { scheduledEmployeesOverStep } from './modules/billing/employees-over-step-notices';
import { scheduledStripeEventRetries } from './modules/billing/event-retries';
import { scheduledPaymentFailedReminders } from './modules/billing/payment-notices';
import { scheduledClientDocumentJobWatchdog } from './modules/documents/client-jobs';
import { consumeRegenerationBatch } from './modules/documents/regeneration-queue';
import { scheduledBlockReports } from './modules/extras/reporting';
import { scheduledImportCleanUp } from './modules/imports/cleanup';
import { consumeImportBatch, consumeImportDeadLetters } from './modules/imports/queue';
import {
  scheduledOrganizationExportCleanUp,
  scheduledOrganizationExportWatchdog,
} from './modules/organization-exports/jobs';
import {
  consumeOrganizationExportBatch,
  consumeOrganizationExportDeadLetters,
} from './modules/organization-exports/queue';
import { scheduledOverageReports } from './modules/sms-usage/overage';
import { scheduledIdPhotoDeletion } from './modules/work-accidents/id-photo-deletion';

const app = createApp();
const adminApp = createAdminApp();

// Matches apps/api/wrangler.jsonc (production and non-prod).
const hourlyCrons = new Set(['17 * * * *', '47 * * * *']);
const dailyCrons = new Set(['41 2 * * *', '11 3 * * *']);
const morningCrons = new Set(['3 7 * * *', '33 7 * * *']);

// Reached only by the admin Worker's service binding, never from the internet (ADR 038).
export class Admin extends WorkerEntrypoint<ApiEnv['Bindings']> {
  override fetch(request: Request) {
    return adminApp.fetch(request, this.env, this.ctx);
  }
}

export default {
  fetch: app.fetch,
  // One Worker consumes every queue; production's and non-production's names share a prefix.
  queue: (batch, env) => {
    if (batch.queue.startsWith('ssm-usor-import-dead-letter')) {
      return consumeImportDeadLetters(batch, env);
    }
    if (batch.queue.startsWith('ssm-usor-import')) return consumeImportBatch(batch, env);
    if (batch.queue.startsWith('ssm-usor-export-dead-letter')) {
      return consumeOrganizationExportDeadLetters(batch, env);
    }
    if (batch.queue.startsWith('ssm-usor-export')) {
      return consumeOrganizationExportBatch(batch, env);
    }
    return consumeRegenerationBatch(batch, env);
  },
  scheduled: (controller, env, context) => {
    if (hourlyCrons.has(controller.cron)) {
      context.waitUntil(
        Promise.allSettled([
          scheduledStripeEventRetries(env),
          scheduledOrganizationExportWatchdog(env),
          scheduledClientDocumentJobWatchdog(env),
        ])
      );
      return;
    }
    if (dailyCrons.has(controller.cron)) {
      context.waitUntil(
        Promise.allSettled([
          scheduledImportCleanUp(env),
          scheduledOrganizationExportCleanUp(env),
          scheduledOverageReports(env),
          scheduledEmployeesOverStep(env),
          scheduledBlockReports(env),
          scheduledIdPhotoDeletion(env),
        ])
      );
      return;
    }
    if (morningCrons.has(controller.cron)) {
      context.waitUntil(
        Promise.allSettled([
          scheduledPaymentFailedReminders(env),
          scheduledAccessNotices(env),
          scheduledCardExpiryNotices(env),
        ])
      );
      return;
    }
    console.warn(`Unknown scheduled cron expression: ${controller.cron}`);
  },
} satisfies ExportedHandler<ApiEnv['Bindings']>;
