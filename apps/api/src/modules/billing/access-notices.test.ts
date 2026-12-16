import type { AccessNoticeEmail, MailService } from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubFetch } from '../../test/upstream';
import { accessNoticeDue, scheduledAccessNotices, sendAccessNotices } from './access-notices';
import {
  createFake,
  env,
  type Fake,
  organizationId,
  owner,
  paidRow,
  subscriptionRow,
} from './upstream.fixture';

const otherOrganizationId = '22222222-0000-4000-8000-000000000002';
const start = { plan: 'start', step: 250, interval: 'month' } as const;
const morning = new Date('2026-12-16T07:03:00.000Z');

const trialRow = (end: string, overrides: Record<string, unknown> = {}) =>
  subscriptionRow({ trial_ends_at: end, access_until: end, ...overrides });

const canceledRow = (end: string, overrides: Record<string, unknown> = {}) =>
  paidRow(start, { status: 'canceled', access_until: end, ...overrides });

const due = (row: Record<string, unknown>, now: Date | string) =>
  accessNoticeDue(row as Parameters<typeof accessNoticeDue>[0], new Date(now));

function withMail() {
  const sent: AccessNoticeEmail[] = [];
  const sendAccessNotice = vi.fn(async (input: AccessNoticeEmail) => {
    sent.push(input);
    return { id: `msg_${sent.length}` };
  });
  const mail = { sendAccessNotice } as unknown as MailService;
  const bindings = { ...env, MAIL: mail };
  const run = (now: Date | string = morning) =>
    sendAccessNotices(bindings, { now: () => new Date(now) });
  return { run, sent, sendAccessNotice };
}

function addOtherOrganization(fake: Fake) {
  fake.tables.organizations!.push({ id: otherOrganizationId, name: 'Alt Serviciu SRL' });
  fake.tables.organization_members!.push({
    organization_id: otherOrganizationId,
    user_id: 'b7a1f5c2-0000-4000-8000-000000000002',
    role: 'owner',
  });
}

stubFetch();

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('accessNoticeDue for a trial still running', () => {
  it.each([
    { end: '2026-12-24T10:00:00Z', name: null, daysLeft: null },
    { end: '2026-12-23T10:00:00Z', name: 'trial_ending_7', daysLeft: 7 },
    { end: '2026-12-21T10:00:00Z', name: 'trial_ending_7', daysLeft: 5 },
    { end: '2026-12-18T10:00:00Z', name: 'trial_ending_7', daysLeft: 2 },
    { end: '2026-12-17T10:00:00Z', name: 'trial_ending_1', daysLeft: 1 },
    { end: '2026-12-16T10:00:00Z', name: 'trial_ending_1', daysLeft: 0 },
  ])('gives $name for a trial ending at $end', ({ end, name, daysLeft }) => {
    const notice = due(trialRow(end), morning);
    expect(notice?.name ?? null).toBe(name);
    if (name) {
      expect(notice!.content).toEqual({
        kind: 'trial_ending',
        daysLeft,
        endsOn: end.slice(0, 10),
        readOnlyDays: 30,
      });
    }
  });

  it('counts days by the Romanian calendar on both sides of midnight', () => {
    const lastMinute = trialRow('2026-12-23T21:59:00Z');
    const firstMinute = trialRow('2026-12-23T22:01:00Z');
    expect(due(lastMinute, morning)).toMatchObject({ day: '2026-12-23', name: 'trial_ending_7' });
    expect(due(firstMinute, morning)).toBeNull();

    expect(due(firstMinute, '2026-12-22T21:59:00Z')).toMatchObject({
      name: 'trial_ending_7',
      content: { daysLeft: 2, endsOn: '2026-12-24' },
    });
    expect(due(firstMinute, '2026-12-22T22:01:00Z')).toMatchObject({
      name: 'trial_ending_1',
      content: { daysLeft: 1, endsOn: '2026-12-24' },
    });
  });

  it.each([
    { change: 'forward', now: '2027-03-25T07:03:00Z', end: '2027-04-01T20:30:00Z' },
    { change: 'back', now: '2026-10-21T22:05:00Z', end: '2026-10-29T21:30:00Z' },
  ])('counts seven days when the clock goes $change between', ({ now, end }) => {
    expect(due(trialRow(end), now)).toMatchObject({
      name: 'trial_ending_7',
      content: { daysLeft: 7 },
    });
  });

  it.each([
    { what: 'a plan chosen', row: { stripe_subscription_id: 'sub_1Test' } },
    { what: 'a paid plan', row: { status: 'active' } },
    { what: 'a failed payment', row: { status: 'past_due' } },
    { what: 'a subscription cancelled ahead', row: { status: 'canceled' } },
  ])('gives nothing for $what', ({ row }) => {
    expect(due(trialRow('2026-12-17T10:00:00Z', row), morning)).toBeNull();
  });
});

describe('accessNoticeDue once access ended', () => {
  it('names the end and the deletion day the app shows, for a trial and for a subscription', () => {
    expect(due(trialRow('2026-12-15T10:00:00Z'), morning)).toEqual({
      name: 'read_only',
      day: '2026-12-15',
      content: {
        kind: 'read_only',
        ended: 'trial',
        endedOn: '2026-12-15',
        deletesOn: '2027-01-14',
      },
    });
    expect(due(canceledRow('2026-12-15T10:00:00Z'), morning)?.content).toMatchObject({
      ended: 'subscription',
    });
  });

  it('is due from the moment access ends, for seven days', () => {
    expect(due(trialRow(morning.toISOString()), morning)?.name).toBe('read_only');
    expect(due(trialRow('2026-12-09T07:03:00Z'), morning)?.name).toBe('read_only');
    expect(due(trialRow('2026-12-09T07:02:00Z'), morning)).toBeNull();
  });

  it.each([
    { what: 'past_due', row: paidRow(start, { status: 'past_due' }) },
    { what: 'active, its cancellation not heard of yet', row: paidRow(start) },
    {
      what: 'trialing with a plan chosen',
      row: paidRow(start, { status: 'trialing' }),
    },
  ])('gives nothing for a row $what', ({ row }) => {
    expect(due({ ...row, access_until: '2026-12-15T10:00:00Z' }, morning)).toBeNull();
  });
});

describe('sendAccessNotices', () => {
  it('skips quietly when MAIL is not configured', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(trialRow('2026-12-17T10:00:00Z'));

    expect(await sendAccessNotices(env)).toEqual({ sent: 0, skipped: 0, failed: 0 });
    await expect(scheduledAccessNotices(env)).resolves.toBeUndefined();
    expect(fake.calls).toEqual([]);
  });

  it('writes to the owner only, never to the invoice address, and once for repeated runs', async () => {
    const fake = createFake();
    fake.tables.organization_members!.push({
      organization_id: organizationId,
      user_id: 'b7a1f5c2-0000-4000-8000-000000000003',
      role: 'specialist',
    });
    fake.tables.subscriptions!.push(
      trialRow('2026-12-23T10:00:00Z', { invoice_email: 'contabilitate@example.ro' })
    );
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(await run()).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(await run('2026-12-17T07:03:00Z')).toEqual({ sent: 0, skipped: 1, failed: 0 });

    expect(sent).toEqual([
      {
        kind: 'trial_ending',
        to: owner.email,
        organizationName: 'Prevenție Activă SRL',
        daysLeft: 7,
        endsOn: '2026-12-23',
        readOnlyDays: 30,
        subscriptionUrl: 'https://app.example.ro/organizatie/abonament',
      },
    ]);
    expect(fake.tables.subscription_changes).toEqual([
      expect.objectContaining({
        organization_id: organizationId,
        source: 'cron',
        change: 'customer_notified',
        details: {
          notice: 'trial_ending_7',
          access_until_day: '2026-12-23',
          notice_key: `trial_ending_7:${organizationId}:2026-12-23`,
        },
      }),
    ]);
  });

  it('sends two runs at once a single email', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(trialRow('2026-12-23T10:00:00Z'));
    const { run, sent } = withMail();

    await Promise.all([run(), run()]);

    expect(sent).toHaveLength(1);
  });

  it('follows a trial to its end, one email a stage', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(trialRow('2026-12-23T10:00:00Z'));
    const { run, sent } = withMail();

    for (let day = 10; day <= 31; day += 1) await run(`2026-12-${day}T07:03:00Z`);

    expect(sent.map((email) => (email.kind === 'trial_ending' ? email.daysLeft : 'ended'))).toEqual(
      [7, 1, 'ended']
    );
  });

  it('sends only the last reminder when the runs of the week were missed', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(trialRow('2026-12-16T20:00:00Z'));
    const { run, sent } = withMail();

    await run();
    await run('2026-12-16T08:00:00Z');

    expect(sent).toEqual([expect.objectContaining({ kind: 'trial_ending', daysLeft: 0 })]);
  });

  it('reminds again for the new end of an extended trial', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(trialRow('2026-12-17T10:00:00Z'));
    const { run, sent } = withMail();
    await run();

    Object.assign(fake.tables.subscriptions![0]!, trialRow('2027-01-17T10:00:00Z'));
    await run('2026-12-17T07:03:00Z');
    expect(sent).toHaveLength(1);
    await run('2027-01-10T07:03:00Z');
    await run('2027-01-16T07:03:00Z');
    await run('2027-01-18T07:03:00Z');

    expect(sent.slice(1)).toEqual([
      expect.objectContaining({ kind: 'trial_ending', daysLeft: 7, endsOn: '2027-01-17' }),
      expect.objectContaining({ kind: 'trial_ending', daysLeft: 1, endsOn: '2027-01-17' }),
      expect.objectContaining({ kind: 'read_only', ended: 'trial', endedOn: '2027-01-17' }),
    ]);
  });

  it('leaves an unpaid cancellation already told of, and covers one that was not', async () => {
    const fake = createFake();
    fake.tables.subscriptions!.push(canceledRow('2026-12-15T10:00:00Z'));
    fake.tables.subscription_changes!.push({
      id: 900,
      organization_id: organizationId,
      source: 'stripe',
      change: 'customer_notified',
      details: {
        notice: 'subscription_canceled_unpaid',
        notice_key: 'subscription_ended:sub_1Test',
      },
    });
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 0, skipped: 1, failed: 0 });

    const details = fake.tables.subscription_changes![0]!.details as Record<string, unknown>;
    details.notice_key = 'subscription_ended:sub_earlier';
    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sent).toEqual([expect.objectContaining({ kind: 'read_only', ended: 'subscription' })]);
    expect(fake.tables.subscription_changes![1]!.details).toMatchObject({
      notice: 'read_only',
      notice_key: 'subscription_ended:sub_1Test',
    });
  });

  it('gives nothing to an organization without a subscription or one that lapsed long ago', async () => {
    const fake = createFake();
    addOtherOrganization(fake);
    fake.tables.subscriptions!.push(
      trialRow('2026-11-20T10:00:00Z', { organization_id: otherOrganizationId })
    );
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(sent).toEqual([]);
  });

  it('goes on past a failed send, releases its claim and sends it on the next run', async () => {
    const fake = createFake();
    addOtherOrganization(fake);
    fake.tables.subscriptions!.push(
      trialRow('2026-12-17T10:00:00Z'),
      trialRow('2026-12-17T10:00:00Z', { organization_id: otherOrganizationId })
    );
    const { run, sent, sendAccessNotice } = withMail();
    sendAccessNotice.mockRejectedValueOnce(new Error('mail down'));

    expect(await run()).toEqual({ sent: 1, skipped: 0, failed: 1 });
    expect(sent.map((email) => email.organizationName)).toEqual(['Alt Serviciu SRL']);
    expect(fake.tables.subscription_changes).toHaveLength(1);

    expect(await run()).toEqual({ sent: 1, skipped: 1, failed: 0 });
    expect(sent.map((email) => email.organizationName)).toEqual([
      'Alt Serviciu SRL',
      'Prevenție Activă SRL',
    ]);
  });

  it('releases the claim of an organization without an owner', async () => {
    const fake = createFake();
    fake.tables.organization_members = [];
    fake.tables.subscriptions!.push(trialRow('2026-12-17T10:00:00Z'));
    const { run, sent } = withMail();

    expect(await run()).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(sent).toEqual([]);
    expect(fake.tables.subscription_changes).toEqual([]);
  });
});
