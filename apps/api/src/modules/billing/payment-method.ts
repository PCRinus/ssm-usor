import type { BillingOverview } from '@ssm-usor/contracts';
import type Stripe from 'stripe';

export type PaymentMethodView = NonNullable<BillingOverview['owner']>['paymentMethod'];

export function paymentMethodOf(
  method: string | Stripe.PaymentMethod | null | undefined
): PaymentMethodView {
  if (!method || typeof method === 'string') return null;
  if (method.type === 'revolut_pay') return { type: 'revolut_pay' };
  if (!method.card) return null;
  const { brand, last4, exp_month, exp_year } = method.card;
  return { type: 'card', brand, last4, expMonth: exp_month, expYear: exp_year };
}
