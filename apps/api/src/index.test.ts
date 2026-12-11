import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from './lib/env';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {},
}));

const mocks = vi.hoisted(() => ({
  scheduledImportCleanUp: vi.fn(() => Promise.resolve()),
  scheduledOverageReports: vi.fn(() => Promise.resolve()),
  scheduledEmployeesOverStep: vi.fn(() => Promise.resolve()),
  scheduledPaymentFailedReminders: vi.fn(() => Promise.resolve()),
  scheduledBlockReports: vi.fn(() => Promise.resolve()),
  scheduledIdPhotoDeletion: vi.fn(() => Promise.resolve()),
  scheduledStripeEventRetries: vi.fn(() => Promise.resolve()),
}));

vi.mock('./modules/imports/cleanup', () => ({
  scheduledImportCleanUp: mocks.scheduledImportCleanUp,
}));
vi.mock('./modules/sms-usage/overage', () => ({
  scheduledOverageReports: mocks.scheduledOverageReports,
}));
vi.mock('./modules/billing/employees-over-step-notices', () => ({
  scheduledEmployeesOverStep: mocks.scheduledEmployeesOverStep,
}));
vi.mock('./modules/billing/payment-notices', () => ({
  scheduledPaymentFailedReminders: mocks.scheduledPaymentFailedReminders,
}));
vi.mock('./modules/extras/reporting', () => ({
  scheduledBlockReports: mocks.scheduledBlockReports,
}));
vi.mock('./modules/work-accidents/id-photo-deletion', () => ({
  scheduledIdPhotoDeletion: mocks.scheduledIdPhotoDeletion,
}));
vi.mock('./modules/billing/event-retries', () => ({
  scheduledStripeEventRetries: mocks.scheduledStripeEventRetries,
}));

import worker from './index';

function runCron(cron: string) {
  const pending: Promise<unknown>[] = [];
  const context = {
    waitUntil: (work: Promise<unknown>) => void pending.push(work),
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
  const controller = { cron, scheduledTime: Date.now(), noRetry: () => {} } as ScheduledController;
  worker.scheduled(controller, {} as ApiEnv['Bindings'], context);
  return Promise.all(pending);
}

function readConfiguredCrons() {
  const raw = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  return [...raw.matchAll(/"crons":\s*\[([^\]]+)\]/g)].flatMap((match) =>
    [...match[1]!.matchAll(/"([^"]+)"/g)].map((entry) => entry[1]!)
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('Worker scheduled cron dispatch', () => {
  it('runs only Stripe event retries on the hourly crons configured in wrangler.jsonc', async () => {
    const crons = readConfiguredCrons();
    const hourly = crons.filter((cron) => cron.endsWith(' * * * *'));
    expect(hourly).toEqual(['17 * * * *', '47 * * * *']);

    for (const cron of hourly) {
      vi.clearAllMocks();
      await runCron(cron);

      expect(mocks.scheduledStripeEventRetries).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledImportCleanUp).not.toHaveBeenCalled();
      expect(mocks.scheduledOverageReports).not.toHaveBeenCalled();
      expect(mocks.scheduledEmployeesOverStep).not.toHaveBeenCalled();
      expect(mocks.scheduledPaymentFailedReminders).not.toHaveBeenCalled();
      expect(mocks.scheduledBlockReports).not.toHaveBeenCalled();
      expect(mocks.scheduledIdPhotoDeletion).not.toHaveBeenCalled();
    }
  });

  it('runs only the daily jobs on the daily crons configured in wrangler.jsonc', async () => {
    const crons = readConfiguredCrons();
    const daily = crons.filter((cron) => !cron.endsWith(' * * * *'));
    expect(daily).toEqual(['41 2 * * *', '11 3 * * *']);

    for (const cron of daily) {
      vi.clearAllMocks();
      await runCron(cron);

      expect(mocks.scheduledStripeEventRetries).not.toHaveBeenCalled();
      expect(mocks.scheduledImportCleanUp).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledOverageReports).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledEmployeesOverStep).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledPaymentFailedReminders).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledBlockReports).toHaveBeenCalledTimes(1);
      expect(mocks.scheduledIdPhotoDeletion).toHaveBeenCalledTimes(1);
    }
  });

  it('warns and runs nothing for an unknown cron expression', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await runCron('0 0 1 1 *');

    expect(warned).toHaveBeenCalledWith('Unknown scheduled cron expression: 0 0 1 1 *');
    expect(mocks.scheduledStripeEventRetries).not.toHaveBeenCalled();
    expect(mocks.scheduledImportCleanUp).not.toHaveBeenCalled();
    warned.mockRestore();
  });
});
