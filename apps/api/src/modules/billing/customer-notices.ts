import type { Json } from '../../database.types';
import type { AdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';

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

export const canceledUnpaidKey = (subscriptionId: string) => `canceled_unpaid:${subscriptionId}`;
