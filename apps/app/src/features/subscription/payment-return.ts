import { toast } from '@ssm-usor/ui/lib/toast';
import { getRouteApi } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';

import { useApi } from '@/api/use-api';
import { keepOpener } from '@/app/opener';

import { refreshBilling } from './use-billing';

// Revolut Pay confirms in Revolut's app or page and sends the owner back here, so the checkout
// that started the payment is gone and cannot say how it ended. Stripe appends the outcome, and
// the intent's id and client secret, which come out of the address at once.
const stripeReturnKeys = [
  'redirect_status',
  'payment_intent',
  'payment_intent_client_secret',
  'setup_intent',
  'setup_intent_client_secret',
] as const;

// `metoda` is our own, on the address Stripe's portal returns to once a payment method is saved.
const returnKeys = [...stripeReturnKeys, 'metoda'] as const;

const optionalText = z.string().optional().catch(undefined);

export const paymentReturnSearch = Object.fromEntries(
  returnKeys.map((key) => [key, optionalText])
) as Record<(typeof returnKeys)[number], typeof optionalText>;

const withoutReturn = Object.fromEntries(returnKeys.map((key) => [key, undefined])) as Record<
  (typeof returnKeys)[number],
  undefined
>;

const route = getRouteApi('/_authenticated/organizatie/abonament/');

// Stripe's webhook, which moves the subscription, can land a little after the payment's outcome.
const refreshAfterMs = [0, 3000, 8000, 15000];

export function usePaymentOutcome() {
  const { redirect_status: status, metoda } = route.useSearch();
  const navigate = route.useNavigate();
  const { queryClient } = useApi();
  const handled = useRef(false);
  const [settling, setSettling] = useState(status !== undefined && status !== 'failed');

  const refreshAWhile = useCallback(async () => {
    let waited = 0;
    for (const at of refreshAfterMs) {
      await new Promise((resolve) => setTimeout(resolve, at - waited));
      waited = at;
      await refreshBilling(queryClient);
    }
  }, [queryClient]);

  const followPaid = useCallback(() => {
    toast.success('Plata a fost confirmată. Abonamentul se actualizează în câteva momente.');
    void refreshAWhile().finally(() => setSettling(false));
  }, [refreshAWhile]);
  const paid = () => {
    setSettling(true);
    followPaid();
  };

  // A payment turned down in Revolut, or a confirmation that fails late, makes Stripe cancel the
  // subscription, so a failure is followed as long as a payment is.
  const failed = useCallback(() => void refreshAWhile(), [refreshAWhile]);

  useEffect(() => {
    if ((!status && !metoda) || handled.current) return;
    handled.current = true;
    void navigate({
      state: keepOpener,
      replace: true,
      resetScroll: false,
      search: (prev) => ({ ...prev, ...withoutReturn }),
    });
    if (!status) {
      toast.success('Metoda de plată a fost salvată.');
      // An overdue payment is charged to it only when the webhook arrives, after the return.
      void refreshAWhile();
      return;
    }
    if (status === 'failed') {
      toast.error('Plata nu a fost confirmată. Poți încerca din nou.');
      failed();
      return;
    }
    followPaid();
  }, [status, metoda, navigate, followPaid, failed, refreshAWhile]);

  return { settling, paid, failed };
}
export type PaymentOutcome = ReturnType<typeof usePaymentOutcome>;
