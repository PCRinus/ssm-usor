import { type AccessNoticeEmail, type MailService, readOnlyDays } from '@ssm-usor/contracts';

import { type AdminClient, adminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { type ApiEnv, subscriptionUrl } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { romanianDay } from '../../lib/romanian';
import { canceledUnpaidKey, claimCustomerNotice, releaseCustomerNotice } from './customer-notices';
import { deletesAtOf } from './rules';
import type { SubscriptionRow } from './store';
import { noticeRecipient } from './usage-notices';

const dayMs = 86_400_000;

// Long enough for a few missed runs, and short enough that an account that lapsed long before
// this notice existed is not told of it.
const endedWithinMs = 7 * dayMs;

type AccessRow = Pick<
  SubscriptionRow,
  'organization_id' | 'status' | 'stripe_subscription_id' | 'access_until'
>;

type Content<Email> = Email extends unknown
  ? Omit<Email, 'to' | 'organizationName' | 'subscriptionUrl'>
  : never;

export type AccessNotice = {
  name: 'trial_ending_7' | 'trial_ending_1' | 'read_only';
  // The Romanian day full access ends or ended: part of the key, so an extended trial and a later
  // subscription get their own notices.
  day: string;
  content: Content<AccessNoticeEmail>;
};

const calendarDaysBetween = (from: string, to: string) =>
  (Date.parse(to) - Date.parse(from)) / dayMs;

export function accessNoticeDue(row: AccessRow, now: Date): AccessNotice | null {
  if (!row.access_until) return null;
  const accessUntil = new Date(row.access_until);
  const day = romanianDay(accessUntil);
  const plainTrial = row.status === 'trialing' && row.stripe_subscription_id === null;

  if (accessUntil > now) {
    if (!plainTrial) return null;
    const daysLeft = calendarDaysBetween(romanianDay(now), day);
    if (daysLeft > 7) return null;
    return {
      name: daysLeft <= 1 ? 'trial_ending_1' : 'trial_ending_7',
      day,
      content: { kind: 'trial_ending', daysLeft, endsOn: day, readOnlyDays },
    };
  }

  // past_due is left out: Stripe cancels it within days, and that has an email of its own.
  if (!plainTrial && row.status !== 'canceled') return null;
  if (now.getTime() - accessUntil.getTime() > endedWithinMs) return null;
  return {
    name: 'read_only',
    day,
    content: {
      kind: 'read_only',
      ended: plainTrial ? 'trial' : 'subscription',
      endedOn: day,
      deletesOn: romanianDay(deletesAtOf(row.access_until, 'read_only')!),
    },
  };
}

async function toldOfUnpaidCancellation(db: AdminClient, row: AccessRow) {
  if (row.status !== 'canceled' || !row.stripe_subscription_id) return false;
  const { data, error } = await db
    .from('subscription_changes')
    .select('id')
    .eq('organization_id', row.organization_id)
    .eq('change', 'customer_notified')
    .contains('details', { notice_key: canceledUnpaidKey(row.stripe_subscription_id) })
    .limit(1);
  if (error) throw fromDatabaseError(error, 'unpaid cancellation notice');
  return data.length > 0;
}

async function deliver(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  mail: MailService,
  organizationId: string,
  notice: AccessNotice
): Promise<'sent' | 'duplicate'> {
  const claimId = await claimCustomerNotice(db, {
    organizationId,
    source: 'cron',
    details: {
      notice: notice.name,
      access_until_day: notice.day,
      notice_key: `${notice.name}:${organizationId}:${notice.day}`,
    },
  });
  if (claimId === null) return 'duplicate';
  try {
    const recipient = await noticeRecipient(db, organizationId);
    if (!recipient) throw new Error('no owner to tell');
    await mail.sendAccessNotice({
      ...notice.content,
      ...recipient,
      subscriptionUrl: subscriptionUrl(env),
    });
    return 'sent';
  } catch (error) {
    await releaseCustomerNotice(db, claimId).catch(() => {
      console.error(`Access notice ${notice.name} for ${organizationId} stays claimed, unsent.`);
    });
    throw error;
  }
}

export type AccessNoticesResult = { sent: number; skipped: number; failed: number };

export async function sendAccessNotices(
  env: ApiEnv['Bindings'],
  options: { db?: AdminClient; now?: () => Date } = {}
): Promise<AccessNoticesResult> {
  const result: AccessNoticesResult = { sent: 0, skipped: 0, failed: 0 };
  const mail = env.MAIL;
  if (!mail) return result;

  const db = options.db ?? adminClient(env);
  const now = (options.now ?? (() => new Date()))();

  // Nine days ahead, because seven calendar days can be over eight times 24 hours where the clock
  // goes back.
  const { data, error } = await db
    .from('subscriptions')
    .select('organization_id, status, stripe_subscription_id, access_until')
    .in('status', ['trialing', 'canceled'])
    .gte('access_until', new Date(now.getTime() - endedWithinMs).toISOString())
    .lte('access_until', new Date(now.getTime() + 9 * dayMs).toISOString());
  if (error) throw fromDatabaseError(error, 'subscriptions for access notices');

  for (const row of data) {
    const notice = accessNoticeDue(row, now);
    if (!notice) continue;
    try {
      if (notice.name === 'read_only' && (await toldOfUnpaidCancellation(db, row))) {
        result.skipped += 1;
        continue;
      }
      const outcome = await deliver(env, db, mail, row.organization_id, notice);
      if (outcome === 'sent') result.sent += 1;
      else result.skipped += 1;
    } catch (failure) {
      result.failed += 1;
      console.error(
        `Access notice ${notice.name} for ${row.organization_id} failed: ${errorMessage(failure)}`
      );
    }
  }
  return result;
}

export async function scheduledAccessNotices(env: ApiEnv['Bindings']) {
  try {
    const result = await sendAccessNotices(env);
    if (result.sent > 0) console.log(`Access notices sent: ${result.sent}.`);
  } catch (error) {
    console.error(`Access notice run failed: ${errorMessage(error)}`);
  }
}
