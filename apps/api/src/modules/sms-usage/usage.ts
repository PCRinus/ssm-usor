import type { BillingSmsUsage } from '@ssm-usor/contracts';

import type { EntitlementRow } from '../billing/entitlements';
import { smsPolicy, smsState } from './policy';
import type { SmsUsageStore } from './store';

export async function smsUsageOf(
  store: Pick<SmsUsageStore, 'periodUsage'>,
  organizationId: string,
  row: EntitlementRow | null,
  now: Date,
  smsCeilingCents: number | null
): Promise<BillingSmsUsage> {
  const policy = smsPolicy(row, now);
  if (!policy.sends) {
    return {
      used: 0,
      included: 0,
      allowance: 0,
      granted: 0,
      overage: 0,
      extrasOn: false,
      periodStart: null,
      periodEnd: null,
      state: 'none',
    };
  }
  const counts = await store.periodUsage(organizationId, policy.period);
  const ceilingCents = policy.extraCents === null ? null : smsCeilingCents;
  const included = policy.allowance === null ? null : policy.allowance + counts.granted;
  return {
    used: counts.used,
    included,
    allowance: policy.allowance,
    granted: counts.granted,
    overage: counts.overage,
    extrasOn: ceilingCents !== null,
    periodStart: policy.period.start.toISOString(),
    periodEnd: policy.period.end.toISOString(),
    state: smsState(policy, {
      used: counts.used,
      included,
      overage: counts.overage,
      ceilingCents,
    }),
  };
}
