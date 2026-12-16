import { createRoute, z } from '@hono/zod-openapi';
import {
  billingCheckoutResponseSchema,
  billingChoiceSchema,
  billingInvoiceLinkSchema,
  billingOverviewSchema,
  billingPortalSessionSchema,
  billingPreviewSchema,
  cancelSubscriptionRequestSchema,
  changeSubscriptionRequestSchema,
  invoiceEmailSchema,
} from '@ssm-usor/contracts';

import { allowWhileReadOnly } from '../../lib/access';
import { requireAuth } from '../../lib/auth';
import { requireMembership, requireOwnerInPerson } from '../../lib/membership';
import { bearerSecurity, errorContent, membershipErrors, ownerErrors } from '../../lib/openapi';

// Every billing route stays open while the organization is read-only: each one pays, ends a
// subscription or reads what was paid, which is how a read-only organization gets back.
const ownerMiddleware = [requireAuth, allowWhileReadOnly, requireMembership, requireOwnerInPerson];

const ownerOnlyErrors = {
  ...ownerErrors,
  403: {
    description: 'The caller is not the owner, or is an admin impersonating one',
    content: errorContent,
  },
} as const;

const choiceBody = {
  required: true,
  content: {
    'application/json': { schema: billingChoiceSchema.meta({ id: 'BillingChoice' }) },
  },
};

const conflictResponse = {
  409: {
    description:
      'The choice does not fit the organization, or the subscription is not in a state for it; see `reason`',
    content: errorContent,
  },
} as const;

const checkoutResponse = {
  description: 'What the Payment Element needs, if anything',
  content: {
    'application/json': {
      schema: billingCheckoutResponseSchema.meta({ id: 'BillingCheckoutResponse' }),
    },
  },
};

export const getBillingRoute = createRoute({
  method: 'get',
  path: '/billing',
  operationId: 'getBilling',
  summary: "The organization's subscription, usage and, for the owner, its payments",
  description:
    'Every member reads the plan, its status, the usage against the limits and the list prices. `owner` carries the next payment, the card, the email for invoices, a change waiting for the renewal and the invoices, for the owner in person only.',
  security: bearerSecurity,
  middleware: [requireAuth, requireMembership] as const,
  responses: {
    200: {
      description: 'The subscription tab',
      content: {
        'application/json': { schema: billingOverviewSchema.meta({ id: 'BillingOverview' }) },
      },
    },
    ...membershipErrors,
  },
});

export const previewBillingRoute = createRoute({
  method: 'post',
  path: '/billing/preview',
  operationId: 'previewBilling',
  summary: 'What a plan choice costs today and at the renewal',
  description:
    "Changes nothing. Prices a new subscription from the catalogue and a change of the current one with Stripe's prorations, and lists what keeps the choice out.",
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: { body: choiceBody },
  responses: {
    200: {
      description: 'The price of the choice',
      content: {
        'application/json': { schema: billingPreviewSchema.meta({ id: 'BillingPreview' }) },
      },
    },
    400: { description: 'Invalid request body', content: errorContent },
    409: { description: 'An Enterprise subscription; see `reason`', content: errorContent },
    ...ownerOnlyErrors,
  },
});

export const createSubscriptionRoute = createRoute({
  method: 'post',
  path: '/billing/subscription',
  operationId: 'createSubscription',
  summary: 'Choose a plan',
  description:
    "Creates the Stripe customer and subscription, charged now: the answer carries the first payment's secret for the browser to confirm. During a trial, the trial ends when that payment succeeds and its days left are not kept; until then, and if it fails or is never confirmed, the organization stays in its trial and nothing changes. Also how a read-only organization subscribes again.",
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: { body: choiceBody },
  responses: {
    201: checkoutResponse,
    400: { description: 'Invalid request body', content: errorContent },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const changeSubscriptionRoute = createRoute({
  method: 'patch',
  path: '/billing/subscription',
  operationId: 'changeSubscription',
  summary: 'Change the plan, the step or the interval',
  description:
    'A change to a higher monthly price, a higher step or Profesional, and monthly to annual apply at once: on a monthly plan the difference goes on the next invoice, on an annual one it is charged now and may need the payment secret confirmed. A lower step, Profesional to Start and annual to monthly wait for the renewal. During a trial everything applies at once. A change that waits for the renewal while an annual payment for an earlier one is still pending is refused with `split_change`. `prorationDate`, from the preview, makes Stripe prorate as it showed.',
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: changeSubscriptionRequestSchema.meta({ id: 'ChangeSubscriptionRequest' }),
        },
      },
    },
  },
  responses: {
    200: checkoutResponse,
    400: { description: 'Invalid request body', content: errorContent },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const cancelSubscriptionRoute = createRoute({
  method: 'post',
  path: '/billing/subscription/cancel',
  operationId: 'cancelSubscription',
  summary: 'Cancel the subscription',
  description:
    "The plan runs to the end of the period paid, then the organization is read-only for 30 days. A plan chosen during a trial before 2026-11-14, still unpaid until the trial's end, goes at once and the trial carries on.",
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: cancelSubscriptionRequestSchema.meta({ id: 'CancelSubscriptionRequest' }),
        },
      },
    },
  },
  responses: {
    204: { description: 'Cancelled' },
    400: { description: 'Invalid request body', content: errorContent },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const resumeSubscriptionRoute = createRoute({
  method: 'post',
  path: '/billing/subscription/resume',
  operationId: 'resumeSubscription',
  summary: 'Withdraw a cancellation that waits for the end of the period',
  security: bearerSecurity,
  middleware: ownerMiddleware,
  responses: {
    204: { description: 'The subscription renews again' },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const confirmPaymentRoute = createRoute({
  method: 'post',
  path: '/billing/payment-confirmation',
  operationId: 'confirmBillingPayment',
  summary: "Confirm a renewal that waits for the payer's bank or Revolut",
  description:
    'The answer carries the payment secret for the browser to confirm; no secret means the payment went through without a confirmation. After a confirmation that failed, the payment is asked for again first, with the saved payment method. Refused with `no_payment_to_confirm` when no overdue renewal waits for one.',
  security: bearerSecurity,
  middleware: ownerMiddleware,
  responses: {
    200: checkoutResponse,
    422: {
      description: 'The payment was declined instead of asking for a confirmation; see `reason`',
      content: errorContent,
    },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const createPortalSessionRoute = createRoute({
  method: 'post',
  path: '/billing/portal-session',
  operationId: 'createBillingPortalSession',
  summary: "A link to Stripe's page for changing the card",
  description:
    'The page offers the card alone and returns to the subscription tab. A card saved there pays an invoice left open by a failed renewal.',
  security: bearerSecurity,
  middleware: ownerMiddleware,
  responses: {
    201: {
      description: 'The link, valid for a few minutes',
      content: {
        'application/json': {
          schema: billingPortalSessionSchema.meta({ id: 'BillingPortalSession' }),
        },
      },
    },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const updateInvoiceEmailRoute = createRoute({
  method: 'put',
  path: '/billing/invoice-email',
  operationId: 'updateInvoiceEmail',
  summary: 'Where the invoices are emailed',
  description: "Null sends them to the owner's email.",
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: invoiceEmailSchema.meta({ id: 'InvoiceEmail' }) } },
    },
  },
  responses: {
    200: {
      description: 'The saved address',
      content: { 'application/json': { schema: invoiceEmailSchema } },
    },
    400: { description: 'Invalid request body', content: errorContent },
    ...conflictResponse,
    ...ownerOnlyErrors,
  },
});

export const getInvoicePdfRoute = createRoute({
  method: 'get',
  path: '/billing/invoices/{stripeInvoiceId}/pdf',
  operationId: 'getBillingInvoicePdf',
  summary: "A short-lived link to our copy of an invoice's PDF",
  security: bearerSecurity,
  middleware: ownerMiddleware,
  request: {
    params: z.object({ stripeInvoiceId: z.string().regex(/^[a-z]+_[A-Za-z0-9]+$/) }),
  },
  responses: {
    200: {
      description: 'The link, valid for a minute',
      content: {
        'application/json': { schema: billingInvoiceLinkSchema.meta({ id: 'BillingInvoiceLink' }) },
      },
    },
    400: { description: 'Invalid path', content: errorContent },
    404: { description: 'No such invoice in the organization', content: errorContent },
    409: { description: 'The PDF is not stored yet; see `reason`', content: errorContent },
    ...ownerOnlyErrors,
  },
});
