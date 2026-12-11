import { noPreview } from '@ssm-usor/discord';

import type { AdminClient } from '../../lib/admin-db';
import { type AlertMessage, alertSender } from '../../lib/alerts';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { errorMessage } from '../../lib/errors';
import { romanianDay } from '../../lib/romanian';

export type StripeObjectRef = { id: string; accountId: string; livemode: boolean };
export type StripeInvoiceRef = StripeObjectRef & { number: string | null };
export type OblioDocumentRef = { kind: 'invoice' | 'proforma'; series: string; number: string };

type Money = { cents: number; currency: string };

// Stripe never retries a payment that waits for the payer's confirmation.
export type PaymentNextStep = 'retry' | 'confirmation' | null;

// A failure's own text never reaches Discord: Oblio's and validation messages can quote a
// company's name, a PFA's CUI, an address or an email (ADR 037). It stays in the Worker's log.
export type FailureCause =
  | { kind: 'lines_total' }
  | { kind: 'company_details' }
  | { kind: 'oblio_refused'; status: number }
  | { kind: 'oblio_unavailable' }
  // Our own error class or code, such as ApiError/oblio_login_refused or StripeRateLimitError.
  | { kind: 'other'; code: string };

export type BillingAlert = { organizationId: string } & (
  | {
      kind: 'invoice_not_issued';
      invoice: StripeInvoiceRef;
      eventId: string;
      document: 'invoice' | 'proforma';
      charged: Money;
      // Set when the lines and their VAT did not make the amount charged.
      linesCents: number | null;
      cause: FailureCause;
    }
  | {
      kind: 'oblio_total_mismatch';
      invoice: StripeInvoiceRef;
      document: OblioDocumentRef;
      charged: Money;
      oblioCents: number;
    }
  | {
      kind: 'oblio_total_unchecked';
      invoice: StripeInvoiceRef;
      document: OblioDocumentRef;
      charged: Money;
      cause: FailureCause;
    }
  | {
      kind: 'payment_failed';
      invoice: StripeInvoiceRef;
      due: Money;
      // Null unless the subscription is past due, when its full access ends then.
      accessUntil: string | null;
      next: PaymentNextStep;
    }
  | { kind: 'canceled_unpaid'; subscription: StripeObjectRef; accessUntil: string | null }
);

export type StripeEventAlertCause =
  { kind: 'expired' } | { kind: 'missing' } | { kind: 'failed'; code: string };

export type StripeEventStuckAlert = {
  event: {
    id: string;
    type: string;
    accountId: string | null;
    livemode: boolean;
  };
  attempts: number;
  receivedAt: string;
  ageHours: number;
  cause: StripeEventAlertCause;
};

export interface BillingAlerts {
  // Returns at once: the post, and the reads an alert is made from, run after the response and
  // never fail billing. An alert made as null is not posted.
  notify(alert: BillingAlert | (() => Promise<BillingAlert | null>)): void;
}

const codePattern = /^[A-Za-z][A-Za-z0-9_./-]{0,59}$/;

export const ownCode = (code: string) => (codePattern.test(code) ? code : 'Error');

function paymentNextLines(next: PaymentNextStep, accessUntil: string | null) {
  const until = accessUntil ? `; acces complet până la ${day(accessUntil)}` : '';
  switch (next) {
    case 'retry':
      return [
        `Stripe reîncearcă plata${until}.`,
        'Ce faci: nimic deocamdată; dacă plata nu trece, ia legătura cu clientul.',
      ];
    case 'confirmation':
      return [
        `Banca cere ca clientul să confirme plata, iar Stripe nu o reîncearcă singur${until}.`,
        'Ce faci: dacă plata nu e confirmată în câteva zile, ia legătura cu clientul; linkul de plată e pe factura din Stripe.',
      ];
    case null:
      return [`Stripe nu reîncearcă plata${until}.`, 'Ce faci: ia legătura cu clientul.'];
  }
}

function causeLine(cause: FailureCause) {
  switch (cause.kind) {
    case 'lines_total':
      return 'Motiv: liniile cu TVA nu dau totalul plătit.';
    case 'company_details':
      return 'Motiv: lipsesc numele firmei, CUI-ul sau emailul pentru factură.';
    case 'oblio_refused':
      return `Motiv: Oblio a refuzat cererea (HTTP ${cause.status}).`;
    case 'oblio_unavailable':
      return 'Motiv: Oblio nu a putut fi contactat.';
    case 'other':
      return `Motiv: altă eroare (\`${ownCode(cause.code)}\`).`;
  }
}

function stripeLink(ref: StripeObjectRef, path: string) {
  return noPreview(
    `https://dashboard.stripe.com/${ref.accountId}${ref.livemode ? '' : '/test'}/${path}/${ref.id}`
  );
}

function stripeEventLink(event: StripeEventStuckAlert['event']) {
  const account = event.accountId ? `/${event.accountId}` : '';
  return noPreview(
    `https://dashboard.stripe.com${account}${event.livemode ? '' : '/test'}/events/${event.id}`
  );
}

function formatAge(ageHours: number) {
  const hours = Math.max(1, Math.floor(ageHours));
  if (hours < 24) {
    if (hours === 1) return '1 oră';
    return hours >= 20 ? `${hours} de ore` : `${hours} ore`;
  }
  const days = Math.floor(hours / 24);
  if (days === 1) return '1 zi';
  return days >= 20 ? `${days} de zile` : `${days} zile`;
}

function stuckEventTitle(cause: StripeEventAlertCause) {
  switch (cause.kind) {
    case 'expired':
      return 'Eveniment Stripe neprocesat a expirat în Stripe';
    case 'missing':
      return 'Eveniment Stripe neprocesat nu mai există în Stripe';
    case 'failed':
      return 'Eveniment Stripe neprocesat după reîncercare';
  }
}

function stuckEventCauseLine(cause: StripeEventAlertCause) {
  switch (cause.kind) {
    case 'expired':
      return 'Motiv: evenimentul are peste 30 de zile și nu mai poate fi citit din Stripe (`stripe_event_expired`).';
    case 'missing':
      return 'Motiv: Stripe nu mai găsește evenimentul (`resource_missing`).';
    case 'failed':
      return `Motiv: eroare la procesare (\`${ownCode(cause.code)}\`).`;
  }
}

export function stripeEventStuckAlertMessage(alert: StripeEventStuckAlert): AlertMessage {
  const unrecoverable = alert.cause.kind === 'expired' || alert.cause.kind === 'missing';
  return {
    severity: 'now',
    title: stuckEventTitle(alert.cause),
    lines: [
      `Eveniment Stripe: ${ownCode(alert.event.type)} · ${alert.event.id}`,
      stripeEventLink(alert.event),
      `Primit la ${day(alert.receivedAt)} (acum ${formatAge(alert.ageHours)}) · încercări: ${alert.attempts}`,
      stuckEventCauseLine(alert.cause),
      `Detalii în jurnalul Worker-ului, la evenimentul Stripe ${alert.event.id}.`,
      unrecoverable
        ? 'Ce faci: verifică starea abonamentului și a facturii în Stripe și în Oblio; cronul nu mai poate relua evenimentul.'
        : 'Ce faci: verifică jurnalul Worker-ului și corectează cauza; cronul reîncearcă evenimentul din oră în oră timp de 30 de zile.',
    ],
  };
}

const amount = ({ cents, currency }: Money) =>
  `${(cents / 100).toFixed(2).replace('.', ',')} ${currency.toUpperCase()}`;

const documentNames = { invoice: 'factura', proforma: 'proforma' } as const;
const bareDocumentNames = { invoice: 'factură', proforma: 'proformă' } as const;

const documentLine = (document: OblioDocumentRef) =>
  `Document Oblio: ${documentNames[document.kind]} ${document.series} ${document.number}`;

const invoiceLines = (invoice: StripeInvoiceRef) => [
  `Factura Stripe: ${invoice.number ?? 'fără număr'} · ${invoice.id}`,
  stripeLink(invoice, 'invoices'),
];

const day = (iso: string) => romanianDay(iso);

export function billingAlertMessage(alert: BillingAlert): AlertMessage {
  const organization = `Organizația: ${alert.organizationId}`;
  switch (alert.kind) {
    case 'invoice_not_issued': {
      const linesMismatch = alert.linesCents !== null;
      const document = bareDocumentNames[alert.document];
      return {
        severity: 'now',
        title: linesMismatch
          ? `Plată fără ${document}: liniile nu dau totalul plătit`
          : `Plată fără ${document}: documentul nu a putut fi emis`,
        lines: [
          organization,
          ...invoiceLines(alert.invoice),
          linesMismatch
            ? `Total Stripe: ${amount(alert.charged)} · liniile cu TVA: ${amount({ ...alert.charged, cents: alert.linesCents! })}`
            : `Total Stripe: ${amount(alert.charged)}`,
          causeLine(alert.cause),
          `Detalii în jurnalul Worker-ului, la evenimentul Stripe ${alert.eventId}.`,
          linesMismatch
            ? `Clientul a plătit și nu are ${document}; reîncercările lui Stripe și ale cronului (din oră în oră, 30 de zile) vor eșua la fel.`
            : `Clientul a plătit și nu are ${document}; Stripe reîncearcă evenimentul timp de trei zile, iar cronul din oră în oră timp de 30 de zile — dacă o reîncercare reușește, documentul se emite singur.`,
          linesMismatch
            ? `Ce faci: corectează cauza și lasă cronul să reîncerce, sau emite-o manual în Oblio după ce oprești reîncercările (setează \`given_up_at\` în \`stripe_events\` pentru ${alert.eventId}).`
            : `Ce faci: corectează cauza, dacă nu trece singură; cronul va reîncerca singur. Nu o emite manual cât timp Stripe sau cronul reîncearcă, ca să nu iasă două — dacă trebuie emisă manual, verifică întâi în Oblio și oprește reîncercările (\`given_up_at\` în \`stripe_events\` pentru ${alert.eventId}).`,
        ],
      };
    }
    case 'oblio_total_mismatch':
      return {
        severity: 'now',
        title: 'Documentul emis are alt total decât plata',
        lines: [
          organization,
          ...invoiceLines(alert.invoice),
          documentLine(alert.document),
          `Total Stripe: ${amount(alert.charged)} · total Oblio: ${amount({ ...alert.charged, cents: alert.oblioCents })}`,
          'Documentul a plecat deja la client și, dacă e factură, în SPV.',
          'Ce faci: stornează-l în Oblio și emite unul cu totalul plătit.',
        ],
      };
    case 'oblio_total_unchecked':
      return {
        severity: 'now',
        title: 'Totalul documentului emis nu a putut fi verificat',
        lines: [
          organization,
          ...invoiceLines(alert.invoice),
          documentLine(alert.document),
          `Total Stripe: ${amount(alert.charged)}`,
          causeLine(alert.cause),
          `Detalii în jurnalul Worker-ului, la factura Stripe ${alert.invoice.id}.`,
          'Ce faci: compară totalul din Oblio cu cel din Stripe; dacă diferă, stornează documentul și emite unul cu totalul plătit.',
        ],
      };
    case 'payment_failed':
      return {
        severity: 'week',
        title: 'Plata unei reînnoiri sau modificări a eșuat',
        lines: [
          organization,
          ...invoiceLines(alert.invoice),
          `De plată: ${amount(alert.due)}`,
          ...paymentNextLines(alert.next, alert.accessUntil),
        ],
      };
    case 'canceled_unpaid':
      return {
        severity: 'week',
        title: 'Abonament anulat de Stripe după plăți eșuate',
        lines: [
          organization,
          `Abonament Stripe: ${alert.subscription.id}`,
          stripeLink(alert.subscription, 'subscriptions'),
          alert.accessUntil
            ? `Organizația trece pe doar citire la ${day(alert.accessUntil)}.`
            : 'Organizația trece pe doar citire.',
          'Ce faci: ia legătura cu clientul, dacă vrei să-l păstrezi.',
        ],
      };
  }
}

// A later failure of another kind for the same invoice is a new problem, posted once more.
function claimDetails(alert: BillingAlert) {
  switch (alert.kind) {
    case 'canceled_unpaid':
      return {
        alert: alert.kind,
        stripe_subscription: alert.subscription.id,
        alert_key: `${alert.kind}:${alert.subscription.id}`,
      };
    case 'invoice_not_issued':
      return {
        alert: alert.kind,
        stripe_invoice: alert.invoice.id,
        cause: alert.cause.kind,
        alert_key: `${alert.kind}:${alert.invoice.id}:${alert.cause.kind}`,
      };
    default:
      return {
        alert: alert.kind,
        stripe_invoice: alert.invoice.id,
        alert_key: `${alert.kind}:${alert.invoice.id}`,
      };
  }
}

// The unique index on alert_key makes the insert the claim, so two deliveries at once post once.
async function claim(db: AdminClient, alert: BillingAlert) {
  const { data, error } = await db
    .from('subscription_changes')
    .insert({
      organization_id: alert.organizationId,
      source: 'stripe',
      change: 'operator_alerted',
      details: claimDetails(alert),
    })
    .select('id')
    .single();
  if (error?.code === '23505') return null;
  if (error) throw fromDatabaseError(error, 'billing alert claim');
  return data.id;
}

async function release(db: AdminClient, claimId: number) {
  const { error } = await db.from('subscription_changes').delete().eq('id', claimId);
  if (error) throw fromDatabaseError(error, 'billing alert release');
}

// A claim Discord did not take is released, so the next delivery of the same problem posts it.
async function post(db: AdminClient, sender: ReturnType<typeof alertSender>, alert: BillingAlert) {
  const claimId = await claim(db, alert);
  if (claimId === null) return;
  if (!(await sender.send(billingAlertMessage(alert)))) await release(db, claimId);
}

export function billingAlerts(
  env: ApiEnv['Bindings'],
  db: AdminClient,
  later: (work: Promise<unknown>) => void,
  fetcher?: typeof fetch
): BillingAlerts {
  const sender = alertSender(env, fetcher, env.DISCORD_BILLING_WEBHOOK);
  return {
    notify(alert) {
      if (!sender.enabled) return;
      const made = typeof alert === 'function' ? alert() : Promise.resolve(alert);
      later(
        made
          .then((ready) => (ready ? post(db, sender, ready) : undefined))
          .catch((error: unknown) => {
            const kind = typeof alert === 'function' ? '' : ` (${alert.kind})`;
            console.error(`A billing alert${kind} was not posted: ${errorMessage(error)}`);
          })
      );
    },
  };
}
