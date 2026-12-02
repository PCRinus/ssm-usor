import { toast } from '@ssm-usor/ui/lib/toast';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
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

const optionalText = z.string().optional().catch(undefined);

export const paymentReturnSearch = Object.fromEntries(
  stripeReturnKeys.map((key) => [key, optionalText])
) as Record<(typeof stripeReturnKeys)[number], typeof optionalText>;

const withoutStripeReturn = Object.fromEntries(
  stripeReturnKeys.map((key) => [key, undefined])
) as Record<(typeof stripeReturnKeys)[number], undefined>;

const route = getRouteApi('/_authenticated/organizatie/abonament/');

// The webhook that activates the subscription can land a little after the owner does.
const refreshAfterMs = [0, 3000, 8000, 15000];

export function usePaymentReturn() {
  const { redirect_status: status } = route.useSearch();
  const navigate = route.useNavigate();
  const { queryClient } = useApi();
  const handled = useRef(false);

  useEffect(() => {
    if (!status || handled.current) return;
    handled.current = true;
    void navigate({
      state: keepOpener,
      replace: true,
      resetScroll: false,
      search: (prev) => ({ ...prev, ...withoutStripeReturn }),
    });
    if (status === 'failed') {
      toast.error('Plata nu a fost confirmată. Poți încerca din nou.');
      void refreshBilling(queryClient);
      return;
    }
    toast.success('Plata a fost confirmată. Abonamentul se actualizează în câteva momente.');
    void (async () => {
      let waited = 0;
      for (const at of refreshAfterMs) {
        await new Promise((resolve) => setTimeout(resolve, at - waited));
        waited = at;
        await refreshBilling(queryClient);
      }
    })();
  }, [status, navigate, queryClient]);
}
