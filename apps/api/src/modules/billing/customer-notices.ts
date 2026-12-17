import type { Json } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import { type NoticeRecipient, noticeRecipient } from './usage-notices';

export type CustomerNoticeClaim = {
  organizationId: string;
  source: 'cron' | 'stripe';
  // The key is unique across organizations, so it has to name something of the organization's own.
  details: { notice: string; notice_key: string; [key: string]: Json | undefined };
};

/** Null when the notice was already claimed. */
export async function claimCustomerNotice(db: AdminClient, claim: CustomerNoticeClaim) {
  const { data, error } = await db
    .from('subscription_changes')
    .insert({
      organization_id: claim.organizationId,
      source: claim.source,
      change: 'customer_notified',
      details: claim.details,
    })
    .select('id')
    .single();
  if (error?.code === '23505') return null;
  if (error) throw fromDatabaseError(error, 'billing customer notice claim');
  return data.id;
}

export async function releaseCustomerNotice(db: AdminClient, claimId: number) {
  const { error } = await db.from('subscription_changes').delete().eq('id', claimId);
  if (error) throw fromDatabaseError(error, 'billing customer notice release');
}

export async function sendOwnerNoticeOnce(
  db: AdminClient,
  claim: CustomerNoticeClaim,
  send: (recipient: NoticeRecipient) => Promise<unknown>
): Promise<'sent' | 'duplicate'> {
  const claimId = await claimCustomerNotice(db, claim);
  if (claimId === null) return 'duplicate';
  try {
    const recipient = await noticeRecipient(db, claim.organizationId);
    if (!recipient) throw new Error('no owner to tell');
    await send(recipient);
    return 'sent';
  } catch (error) {
    await releaseCustomerNotice(db, claimId).catch(() => {
      console.error(
        `Notice ${claim.details.notice} for ${claim.organizationId} stays claimed, unsent.`
      );
    });
    throw error;
  }
}

// Two emails can tell of one ended subscription, the unpaid cancellation's and the read-only one's:
// they share this key, so whichever claims it first is the only one sent.
export const subscriptionEndedKey = (subscriptionId: string) =>
  `subscription_ended:${subscriptionId}`;
