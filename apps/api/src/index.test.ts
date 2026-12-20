import { readFileSync } from 'node:fs';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from './lib/env';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {},
}));

const mocks = vi.hoisted(() => ({
  scheduledImportCleanUp: vi.fn(() => Promise.resolve()),
  scheduledOrganizationExportCleanUp: vi.fn(() => Promise.resolve()),
  scheduledOrganizationExportWatchdog: vi.fn(() => Promise.resolve()),
  scheduledOverageReports: vi.fn(() => Promise.resolve()),
  scheduledEmployeesOverStep: vi.fn(() => Promise.resolve()),
  scheduledPaymentFailedReminders: vi.fn(() => Promise.resolve()),
  scheduledAccessNotices: vi.fn(() => Promise.resolve()),
  scheduledCardExpiryNotices: vi.fn(() => Promise.resolve()),
  scheduledBlockReports: vi.fn(() => Promise.resolve()),
  scheduledIdPhotoDeletion: vi.fn(() => Promise.resolve()),
  scheduledStripeEventRetries: vi.fn(() => Promise.resolve()),
  consumeImportBatch: vi.fn(() => Promise.resolve()),
  consumeImportDeadLetters: vi.fn(() => Promise.resolve()),
  consumeOrganizationExportBatch: vi.fn(() => Promise.resolve()),
  consumeOrganizationExportDeadLetters: vi.fn(() => Promise.resolve()),
  consumeRegenerationBatch: vi.fn(() => Promise.resolve()),
}));

vi.mock('./modules/imports/cleanup', () => ({
  scheduledImportCleanUp: mocks.scheduledImportCleanUp,
}));
vi.mock('./modules/imports/queue', () => ({
  consumeImportBatch: mocks.consumeImportBatch,
  consumeImportDeadLetters: mocks.consumeImportDeadLetters,
}));
vi.mock('./modules/organization-exports/jobs', () => ({
  scheduledOrganizationExportCleanUp: mocks.scheduledOrganizationExportCleanUp,
  scheduledOrganizationExportWatchdog: mocks.scheduledOrganizationExportWatchdog,
}));
vi.mock('./modules/organization-exports/queue', () => ({
  consumeOrganizationExportBatch: mocks.consumeOrganizationExportBatch,
  consumeOrganizationExportDeadLetters: mocks.consumeOrganizationExportDeadLetters,
}));
vi.mock('./modules/documents/regeneration-queue', () => ({
  consumeRegenerationBatch: mocks.consumeRegenerationBatch,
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
vi.mock('./modules/billing/access-notices', () => ({
  scheduledAccessNotices: mocks.scheduledAccessNotices,
}));
vi.mock('./modules/billing/card-expiry-notices', () => ({
  scheduledCardExpiryNotices: mocks.scheduledCardExpiryNotices,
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
  return [...raw.matchAll(/"crons":\s*\[([^\]]+)\]/g)].map((match) =>
    [...match[1]!.matchAll(/"([^"]+)"/g)].map((entry) => entry[1]!)
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

type Job = Exclude<
  keyof typeof mocks,
  | 'consumeImportBatch'
  | 'consumeImportDeadLetters'
  | 'consumeOrganizationExportBatch'
  | 'consumeOrganizationExportDeadLetters'
  | 'consumeRegenerationBatch'
>;

const cronJobs: Job[] = [
  'scheduledImportCleanUp',
  'scheduledOrganizationExportCleanUp',
  'scheduledOrganizationExportWatchdog',
  'scheduledOverageReports',
  'scheduledEmployeesOverStep',
  'scheduledPaymentFailedReminders',
  'scheduledAccessNotices',
  'scheduledCardExpiryNotices',
  'scheduledBlockReports',
  'scheduledIdPhotoDeletion',
  'scheduledStripeEventRetries',
];

const nightlyJobs: Job[] = [
  'scheduledImportCleanUp',
  'scheduledOrganizationExportCleanUp',
  'scheduledOverageReports',
  'scheduledEmployeesOverStep',
  'scheduledBlockReports',
  'scheduledIdPhotoDeletion',
];

describe('Worker scheduled cron dispatch', () => {
  it('has the same three crons in production and non-prod, at other minutes', () => {
    expect(readConfiguredCrons()).toEqual([
      ['41 2 * * *', '3 7 * * *', '17 * * * *'],
      ['11 3 * * *', '33 7 * * *', '47 * * * *'],
    ]);
  });

  it.each<{ name: string; position: number; jobs: Job[] }>([
    { name: 'nightly', position: 0, jobs: nightlyJobs },
    {
      name: 'morning',
      position: 1,
      jobs: [
        'scheduledPaymentFailedReminders',
        'scheduledAccessNotices',
        'scheduledCardExpiryNotices',
      ],
    },
    {
      name: 'hourly',
      position: 2,
      jobs: ['scheduledStripeEventRetries', 'scheduledOrganizationExportWatchdog'],
    },
  ])(
    'runs only the $name jobs on the $name crons of wrangler.jsonc',
    async ({ position, jobs }) => {
      for (const crons of readConfiguredCrons()) {
        vi.clearAllMocks();
        await runCron(crons[position]!);

        const ran = cronJobs.filter((job) => mocks[job].mock.calls.length > 0);
        expect(ran.sort()).toEqual([...jobs].sort());
        for (const job of jobs) expect(mocks[job]).toHaveBeenCalledTimes(1);
      }
    }
  );

  it('warns and runs nothing for an unknown cron expression', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await runCron('0 0 1 1 *');

    expect(warned).toHaveBeenCalledWith('Unknown scheduled cron expression: 0 0 1 1 *');
    expect(mocks.scheduledStripeEventRetries).not.toHaveBeenCalled();
    expect(mocks.scheduledImportCleanUp).not.toHaveBeenCalled();
    warned.mockRestore();
  });
});

describe('Worker queue dispatch', () => {
  it.each([
    ['ssm-usor-import', 'consumeImportBatch'],
    ['ssm-usor-import-non-prod', 'consumeImportBatch'],
    ['ssm-usor-import-dead-letter', 'consumeImportDeadLetters'],
    ['ssm-usor-import-dead-letter-non-prod', 'consumeImportDeadLetters'],
    ['ssm-usor-export', 'consumeOrganizationExportBatch'],
    ['ssm-usor-export-non-prod', 'consumeOrganizationExportBatch'],
    ['ssm-usor-export-dead-letter', 'consumeOrganizationExportDeadLetters'],
    ['ssm-usor-export-dead-letter-non-prod', 'consumeOrganizationExportDeadLetters'],
    ['ssm-usor-regeneration', 'consumeRegenerationBatch'],
    ['ssm-usor-regeneration-non-prod', 'consumeRegenerationBatch'],
  ] as const)('routes %s to %s', async (queue, target) => {
    const batch = { queue, messages: [] } as unknown as MessageBatch;
    await worker.queue(batch, {} as ApiEnv['Bindings']);
    expect(mocks[target]).toHaveBeenCalledTimes(1);
  });
});
