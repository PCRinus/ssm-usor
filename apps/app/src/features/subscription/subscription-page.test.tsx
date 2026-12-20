import type { BillingChoice, BillingOverview } from '@ssm-usor/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installFetchMock, mockApi as mockRoutes, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import {
  activeSubscription,
  creditsUsage,
  inDays,
  meFor,
  overviewWith,
  ownerPart,
  previewFor,
  smsUsage,
  summaryOf,
  trialChosenSubscription,
  trialSubscription,
} from '@/test/billing-fixture';
import { disposeRuntimes, mountApp } from '@/test/mount';

import { confirmSavedPayment } from './checkout/stripe';
import { leaveFor } from './leave';
import { roDate } from './subscription-copy';

vi.mock('./leave', () => ({ leaveFor: vi.fn() }));
vi.mock('./checkout/stripe', () => ({ confirmSavedPayment: vi.fn() }));

type Route = (init: RequestInit | undefined) => Response | Promise<Response>;
type Owner = NonNullable<BillingOverview['owner']>;

function mockApi({
  overview,
  role = 'owner',
  impersonating = false,
  routes = {},
  me = {},
}: {
  me?: Partial<Parameters<typeof meFor>[0]>;
  overview: BillingOverview;
  role?: 'owner' | 'specialist';
  impersonating?: boolean;
  routes?: Record<string, Route>;
}) {
  mockRoutes(
    (init, { pathname }) => {
      const method = init?.method ?? 'GET';
      const route = routes[`${method} ${pathname}`];
      if (route) return route(init);
      if (pathname === '/billing' && method === 'GET') return Response.json(overview);
    },
    {
      me: meFor({ role, impersonating, subscription: summaryOf(overview.subscription), ...me }),
    }
  );
}

const bodyOf = (pathname: string, method: string) =>
  JSON.parse(String(requestsTo(pathname, method).at(-1)?.[1]?.body)) as unknown;

const mount = () => mountApp(authFixture(makeSession()).client, '/organizatie/abonament');

afterEach(() => {
  vi.mocked(leaveFor).mockClear();
  vi.mocked(confirmSavedPayment).mockReset();
});

installFetchMock();

describe('the Abonament tab', () => {
  it('sits after Abilitări and shows a trial without a plan', async () => {
    mockApi({
      overview: overviewWith({ subscription: trialSubscription(12), owner: ownerPart() }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    const tabs = screen.getAllByTestId('organization-section').map((tab) => tab.textContent);
    expect(tabs).toEqual([
      'Echipă',
      'Date firmă',
      'Abilitări',
      'Abonament',
      'Raport ITM',
      'Export date',
    ]);
    expect(card.closest('[data-slot="tab-content"]')).not.toBeNull();
    expect(card.closest('[data-slot="tab-block"]')).toBeNull();
    expect(within(card).getByRole('heading', { name: 'Perioada de probă' })).toBeTruthy();
    expect(within(card).getByTestId('plan-amount').textContent).toContain('12 zile');
    expect(within(card).getByRole('link', { name: 'Alege un plan' }).getAttribute('href')).toBe(
      '/organizatie/abonament/alege'
    );
    expect(screen.getByTestId('meter-sms').textContent).toContain(
      'SMS-urile pornesc când alegi un plan'
    );
    expect(screen.getByTestId('meter-employees').textContent).toContain(
      'Pentru 312 lucrători, treapta potrivită e de 500 pe Start sau de 500 pe Profesional.'
    );
    expect(screen.getByTestId('payment-card').textContent).toContain(
      'Nu ai salvat o metodă de plată'
    );
    const invoices = screen.getByTestId('invoices-card');
    expect(within(invoices).getByTestId('invoices-empty').textContent).toBe(
      'Nicio factură încăPrima factură apare aici după prima plată.'
    );
    expect(invoices.textContent).not.toContain('pe email');
    expect(within(invoices).queryByTestId('invoices-count')).toBeNull();
    expect(screen.getByTestId('subscription-page').textContent).not.toContain(
      'Scrie-ne pentru o ofertă'
    );
  });

  it('shows a specialist the plan and the usage, without amounts, card or invoices', async () => {
    mockApi({
      role: 'specialist',
      overview: overviewWith({
        subscription: activeSubscription(),
        employees: 1740,
        members: 10,
        limits: { employees: 1500, members: 10, sms: 300 },
      }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(within(card).getByRole('heading', { name: 'Profesional' })).toBeTruthy();
    expect(within(card).queryByTestId('plan-amount')).toBeNull();
    expect(within(card).queryByRole('button')).toBeNull();
    expect(screen.getByTestId('member-note').textContent).toContain(
      'Adminul organizației se ocupă de abonament.'
    );
    expect(screen.getByTestId('price-list').textContent).toContain(
      'de la 39 € pe lună, pentru 250 de lucrători'
    );
    expect(screen.getByTestId('meter-employees').textContent).toContain('1.740 din 1.500');
    expect(screen.getByTestId('meter-employees').textContent).toContain('Cu 240 peste treaptă.');
    expect(screen.getByTestId('meter-members').textContent).toContain(
      'Profesional are 10 utilizatori. Pentru mai mulți, scrie-ne pentru o ofertă.'
    );
    expect(screen.queryByTestId('payment-card')).toBeNull();
    expect(screen.queryByTestId('invoices-card')).toBeNull();
  });

  it('says a plan chosen in the trial before 2026-11-14 costs nothing today, and lets the owner drop it', async () => {
    const subscription = trialChosenSubscription();
    mockApi({
      overview: overviewWith({
        subscription,
        limits: { employees: 5000, members: 10, sms: null },
        owner: ownerPart({
          paymentMethod: { type: 'card', brand: 'visa', last4: '4242', expMonth: 8, expYear: 2028 },
          nextPayment: {
            at: subscription.trialEndsAt!,
            subtotalCents: 5900,
            vatCents: 1239,
            totalCents: 7139,
          },
        }),
      }),
      routes: {
        'POST /billing/subscription/cancel': () => new Response(null, { status: 204 }),
      },
    });
    mount();

    expect((await screen.findByTestId('subscription-notice')).textContent).toContain(
      'Ai ales Start. Azi nu ai plătit nimic.'
    );
    const card = screen.getByTestId('plan-card');
    expect(within(card).getByTestId('plan-amount').textContent).toContain('71,39 €');
    expect(card.textContent).toContain('Start, până la 500 de lucrători, lunar');
    expect(screen.getByTestId('meter-employees').textContent).toContain('312 din 5.000');
    expect(screen.getByTestId('meter-members').textContent).toContain('1 din 10');
    expect(screen.getByTestId('meter-sms').textContent).toContain(
      'În perioada de probă nu trimitem SMS'
    );
    expect(screen.getByTestId('payment-card-number').textContent).toBe('Visa •••• 4242');

    const user = userEvent.setup();
    await user.click(within(card).getByTestId('subscription-cancel'));
    const dialog = await screen.findByTestId('cancel-dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('Renunți la planul ales?');
    await user.selectOptions(within(dialog).getByTestId('cancel-reason'), 'too_expensive');
    await user.type(within(dialog).getByTestId('cancel-note'), 'Revin în ianuarie.');
    await user.click(within(dialog).getByTestId('cancel-confirm'));

    await waitFor(() => expect(requestsTo('/billing/subscription/cancel', 'POST')).toHaveLength(1));
    expect(bodyOf('/billing/subscription/cancel', 'POST')).toEqual({
      reason: 'too_expensive',
      note: 'Revin în ianuarie.',
    });
    expect(
      await screen.findByText('Ai renunțat la plan. Perioada de probă continuă.')
    ).toBeTruthy();
  });

  it('keeps the cancel dialog open while the cancellation runs, and shows its refusal', async () => {
    let refuse: (response: Response) => void = () => undefined;
    mockApi({
      overview: overviewWith({ subscription: trialChosenSubscription(), owner: ownerPart() }),
      routes: {
        'POST /billing/subscription/cancel': () =>
          new Promise<Response>((resolve) => {
            refuse = resolve;
          }),
      },
    });
    mount();

    const user = userEvent.setup();
    await user.click(await screen.findByTestId('subscription-cancel'));
    const dialog = await screen.findByTestId('cancel-dialog');
    await user.click(within(dialog).getByTestId('cancel-confirm'));
    await waitFor(() => expect(requestsTo('/billing/subscription/cancel', 'POST')).toHaveLength(1));
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('cancel-dialog')).toBe(dialog);
    refuse(Response.json({ error: 'forbidden', message: 'Owner only' }, { status: 403 }));
    expect(
      await within(dialog).findByText('Doar adminul organizației schimbă abonamentul.')
    ).toBeTruthy();
  });

  it('says when a plan chosen in the trial before 2026-11-14 has no confirmed card, and leads to the card form', async () => {
    mockApi({
      overview: overviewWith({ subscription: trialChosenSubscription(), owner: ownerPart() }),
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('Metoda de plată nu a fost confirmată.');
    expect(notice.textContent).not.toContain('Cardul e salvat');
    expect(
      within(notice).getByRole('link', { name: 'Adaugă metoda de plată' }).getAttribute('href')
    ).toBe('/organizatie/abonament/alege');
  });

  it('shows an annual Profesional with its step, renewal and invoices, and no SMS extras', async () => {
    const subscription = activeSubscription();
    mockApi({
      overview: overviewWith({
        subscription,
        employees: 1400,
        members: 4,
        limits: { employees: 1500, members: 10, sms: 300 },
        owner: ownerPart({
          paymentMethod: {
            type: 'card',
            brand: 'mastercard',
            last4: '8817',
            expMonth: 11,
            expYear: 2027,
          },
          smsOverageCents: 0,
          nextPayment: { at: inDays(6), subtotalCents: 0, vatCents: 0, totalCents: 0 },
          choices: {
            start: {
              minimumStep: null,
              problems: [{ reason: 'employees_over_plan', maximum: 750 }],
            },
            profesional: { minimumStep: 1500, problems: [] },
          },
          invoices: [
            {
              stripeInvoiceId: 'in_1',
              kind: 'invoice',
              number: 'SSMUSOR-0011',
              issuedAt: '2026-03-03T10:00:00.000Z',
              amountCents: 246840,
              subtotalCents: 204000,
              currency: 'eur',
              stornoOf: null,
              hasPdf: true,
            },
            {
              stripeInvoiceId: 'in_2',
              kind: 'invoice',
              number: null,
              issuedAt: null,
              amountCents: 315,
              subtotalCents: null,
              currency: 'eur',
              stornoOf: null,
              hasPdf: false,
            },
          ],
        }),
      }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(within(card).getByTestId('plan-amount').textContent).toContain('1.800,48 €');
    expect(card.textContent).toContain('Profesional, până la 1.500 de lucrători, anual1.488 €');
    expect(card.textContent).toContain('Total pe an1.800,48 €');
    expect(within(card).queryByTestId('plan-note')).toBeNull();
    expect(card.textContent).not.toContain('SMS-urile peste plan');
    expect(card.textContent).toContain(
      'Start nu este disponibil: acoperă cel mult 750 de lucrători, iar tu ai 1.400.'
    );
    expect(within(card).getByRole('link', { name: 'Schimbă planul sau treapta' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Treci la plata lunară' })).toBeTruthy();

    const invoices = screen.getByTestId('invoices-card');
    expect(invoices.textContent).not.toContain('pe email');
    expect(within(invoices).getByTestId('invoices-count').textContent).toBe('2 facturi');
    const [issuing, issued] = within(invoices).getAllByTestId('invoice-row');
    expect(issuing!.textContent).toBe('Se emite—3,15 €PDF în curând');
    expect(within(issuing!).queryByTestId('invoice-download')).toBeNull();
    expect(issued!.textContent).toContain('SSMUSOR-0011');
    expect(issued!.textContent).toContain('2.468,40 €');
    const download = within(issued!).getByTestId('invoice-download') as HTMLButtonElement;
    expect(download.disabled).toBe(false);
    expect(download.getAttribute('aria-label')).toBe('Descarcă PDF-ul facturii SSMUSOR-0011');
  });

  it('names the anchor day of a monthly plan, not the period end a short month moved', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          interval: 'month',
          step: 500,
          billingAnchorAt: new Date(2027, 0, 31, 12).toISOString(),
          currentPeriodEnd: new Date(2027, 1, 28, 12).toISOString(),
        }),
        owner: ownerPart(),
      }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(card.textContent).toContain(
      'Activ. Se reînnoiește în fiecare lună, pe 31, iar în lunile fără această zi, în ultima zi a lunii.'
    );
  });

  it("offers the plan's own next step when over the step, with its price plus VAT", async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({ interval: 'month', step: 500 }),
        employees: 600,
        limits: { employees: 500, members: 10, sms: 100 },
        owner: ownerPart(),
      }),
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain(
      'Treapta de 1.000 de lucrători costă 119 € + TVA pe lună.'
    );
    expect(
      within(notice).getByRole('link', { name: 'Treci pe treapta următoare' }).getAttribute('href')
    ).toBe('/organizatie/abonament/alege?plan=profesional&step=1000');
  });

  it('says until when new employees can be added while over the step, and when that has passed', async () => {
    const over = (blocked: boolean) => {
      const overview = overviewWith({
        subscription: activeSubscription({ interval: 'month', step: 500 }),
        employees: 600,
        limits: { employees: 500, members: 10, sms: 100 },
        owner: ownerPart(),
      });
      overview.usage.employeesOverStep = {
        since: '2026-11-02T10:00:00.000Z',
        lastDay: '2026-12-02',
        blocked,
      };
      return overview;
    };
    mockApi({ overview: over(false) });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('Poți adăuga lucrători noi până pe 02.12.2026 inclusiv.');
    expect(notice.textContent).toContain(
      'nu mai poți adăuga lucrători noi până nu treci pe o treaptă mai mare sau arhivezi clienții cu care nu mai lucrezi'
    );
    cleanup();

    mockApi({ overview: over(true) });
    mount();
    const blocked = await screen.findByTestId('subscription-notice');
    expect(blocked.textContent).toContain('Nu mai poți adăuga lucrători noi.');
    expect(blocked.textContent).toContain(
      'De mai bine de o lună ai mai mulți lucrători decât treapta ta. Acum ai 600 de lucrători'
    );
  });

  it('counts the open invitations among the users, and offers Profesional once Start is full', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({ plan: 'start', interval: 'month', step: 500 }),
        members: 2,
        invitations: 1,
        limits: { employees: 500, members: 3, sms: 100 },
        owner: ownerPart(),
      }),
    });
    mount();

    const meter = await screen.findByTestId('meter-members');
    expect(meter.textContent).toContain('3 din 3');
    expect(within(meter).getByRole('meter').getAttribute('aria-valuenow')).toBe('3');
    expect(within(meter).getByTestId('meter-members-hint').textContent).toBe(
      'O invitație în așteptare ține un loc. Start are 3 utilizatori. Pentru un coleg nou, treci pe Profesional, care are 10.'
    );
    expect(within(meter).getByRole('link', { name: 'Treci pe Profesional' })).toBeTruthy();
  });

  it('offers no Profesional to a trial at ten users with Start chosen, which it would not add to', async () => {
    mockApi({
      overview: overviewWith({
        subscription: trialChosenSubscription(),
        members: 9,
        invitations: 1,
        limits: { employees: 5000, members: 10, sms: null },
        owner: ownerPart(),
      }),
    });
    mount();

    const meter = await screen.findByTestId('meter-members');
    expect(meter.textContent).toContain('10 din 10');
    expect(within(meter).queryByRole('link', { name: 'Treci pe Profesional' })).toBeNull();
  });

  it('opens an invoice PDF through a signed link', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() };
    vi.stubGlobal(
      'open',
      vi.fn(() => tab)
    );
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription(),
        owner: ownerPart({
          invoices: [
            {
              stripeInvoiceId: 'in_1',
              kind: 'invoice',
              number: 'SSMUSOR-0011',
              issuedAt: '2026-03-03T10:00:00.000Z',
              amountCents: 246840,
              subtotalCents: 204000,
              currency: 'eur',
              stornoOf: null,
              hasPdf: true,
            },
          ],
        }),
      }),
      routes: {
        'GET /billing/invoices/in_1/pdf': () =>
          Response.json({
            url: 'https://storage.example.test/SSMUSOR-0011.pdf?token=t',
            fileName: 'SSMUSOR-0011.pdf',
            expiresAt: inDays(1),
          }),
      },
    });
    mount();

    const [download] = await screen.findAllByTestId('invoice-download');
    await userEvent.click(download!);
    await waitFor(() =>
      expect(tab.location.href).toBe('https://storage.example.test/SSMUSOR-0011.pdf?token=t')
    );
    expect(tab.opener).toBeNull();
  });

  it('confirms a move to monthly billing from the preview, then applies it', async () => {
    const subscription = activeSubscription();
    const target = { plan: 'profesional', step: 1500, interval: 'month' } as const;
    mockApi({
      overview: overviewWith({ subscription, owner: ownerPart() }),
      routes: {
        'POST /billing/preview': () =>
          Response.json(previewFor(target, { appliesAt: subscription.currentPeriodEnd! })),
        'PATCH /billing/subscription': () => Response.json({ clientSecret: null, intent: null }),
      },
    });
    mount();

    const user = userEvent.setup();
    await user.click(await screen.findByTestId('subscription-switch-interval'));
    const dialog = await screen.findByTestId('change-dialog');
    const when = roDate(subscription.currentPeriodEnd!);
    expect(
      (await within(dialog).findByRole('heading', { name: `Treci la plata lunară de pe ${when}?` }))
        .textContent
    ).toBeTruthy();
    expect(dialog.textContent).toContain('180,29 €');
    const previewsBefore = requestsTo('/billing/preview', 'POST').length;
    await user.click(within(dialog).getByTestId('change-confirm'));

    await waitFor(() => expect(requestsTo('/billing/subscription', 'PATCH')).toHaveLength(1));
    expect(bodyOf('/billing/subscription', 'PATCH')).toEqual(target);
    expect(
      await screen.findByText(/De pe .* treci la Profesional, până la 1\.500 de lucrători, lunar/)
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('change-dialog')).toBeNull());

    await user.click(screen.getByTestId('subscription-switch-interval'));
    await waitFor(() =>
      expect(requestsTo('/billing/preview', 'POST').length).toBeGreaterThan(previewsBefore)
    );
  });

  it('shows what a change charges before the renewal, and sends the moment it was priced at', async () => {
    const subscription = activeSubscription({ interval: 'month' });
    const shownAt = new Date(Date.now() - 60_000).toISOString();
    mockApi({
      overview: overviewWith({ subscription, owner: ownerPart() }),
      routes: {
        'POST /billing/preview': (init) =>
          Response.json(
            previewFor(JSON.parse(String(init?.body)) as BillingChoice, {
              appliesAt: subscription.currentPeriodEnd!,
              proration: { subtotalCents: 2250, chargedNow: false },
              prorationDate: shownAt,
            })
          ),
        'PATCH /billing/subscription': () => Response.json({ clientSecret: null, intent: null }),
      },
    });
    mount();

    const user = userEvent.setup();
    await user.click(await screen.findByTestId('subscription-switch-interval'));
    const dialog = await screen.findByTestId('change-dialog');
    await within(dialog).findByRole('heading', { name: 'Treci la plata anuală?' });
    await user.click(within(dialog).getByTestId('change-confirm'));

    await waitFor(() => expect(requestsTo('/billing/subscription', 'PATCH')).toHaveLength(1));
    expect(bodyOf('/billing/subscription', 'PATCH')).toMatchObject({ prorationDate: shownAt });
  });

  it('refuses a change for the renewal while an annual payment is still confirming, and says why', async () => {
    const subscription = activeSubscription();
    mockApi({
      overview: overviewWith({ subscription, owner: ownerPart() }),
      routes: {
        'POST /billing/preview': (init) =>
          Response.json(
            previewFor(JSON.parse(String(init?.body)) as BillingChoice, {
              problems: [{ reason: 'split_change' }],
            })
          ),
      },
    });
    mount();

    const user = userEvent.setup();
    await user.click(await screen.findByTestId('subscription-switch-interval'));
    const dialog = await screen.findByTestId('change-dialog');
    expect(await within(dialog).findByText(/încă se confirmă/)).toBeTruthy();
    expect((within(dialog).getByTestId('change-confirm') as HTMLButtonElement).disabled).toBe(true);
  });

  it('asks for a new card after a failed payment, through the card portal', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          status: 'past_due',
          interval: 'month',
          accessUntil: inDays(14),
        }),
        owner: ownerPart({
          paymentMethod: {
            type: 'card',
            brand: 'visa',
            last4: '0341',
            expMonth: 10,
            expYear: 2026,
          },
        }),
      }),
      routes: {
        'POST /billing/portal-session': () =>
          Response.json({ url: 'https://billing.stripe.com/p/session/test' }),
      },
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('Banca a refuzat cardul Visa •••• 0341.');
    expect(screen.getByTestId('payment-card').textContent).toContain('Refuzat');
    await userEvent.click(within(notice).getByTestId('notice-card'));
    await waitFor(() =>
      expect(leaveFor).toHaveBeenCalledWith('https://billing.stripe.com/p/session/test')
    );
  });

  it('reactivates a cancelled plan before it ends', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          plan: 'start',
          interval: 'month',
          step: 500,
          accessUntil: inDays(15),
          cancelsAt: inDays(15),
        }),
        owner: ownerPart(),
      }),
      routes: { 'POST /billing/subscription/resume': () => new Response(null, { status: 204 }) },
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain(`Abonamentul se încheie pe ${roDate(inDays(15))}.`);
    expect(
      within(screen.getByTestId('plan-card')).getByTestId('plan-amount').textContent
    ).toContain('Niciuna');
    await userEvent.click(within(notice).getByTestId('notice-resume'));
    await waitFor(() => expect(requestsTo('/billing/subscription/resume', 'POST')).toHaveLength(1));
    expect(await screen.findByText('Abonamentul se reînnoiește din nou.')).toBeTruthy();
  });

  describe('with a cancellation pending', () => {
    const used = {
      sms: { enabled: true, ceilingCents: 200, limit: 20, used: 20, spentCents: 200 },
      credits: { enabled: true, ceilingCents: 300, limit: 200, used: 200, spentCents: 300 },
    };
    const unused = {
      sms: { enabled: true, ceilingCents: 200, limit: 20, used: 0, spentCents: 0 },
      credits: { enabled: false, ceilingCents: null, limit: null, used: null, spentCents: null },
    };
    const canceling = (
      extras: Pick<BillingOverview['extras'], 'sms' | 'credits'>,
      subscription = activeSubscription({
        plan: 'start',
        interval: 'month',
        step: 250,
        accessUntil: inDays(15),
        cancelsAt: inDays(15),
      }),
      monthEnd = inDays(15),
      owner: Owner | null = ownerPart()
    ): BillingOverview => {
      const overview = overviewWith({ subscription, owner, sms: { periodEnd: monthEnd } });
      return { ...overview, extras: { ...overview.extras, unavailable: null, ...extras } };
    };

    it('says the plan is not paid again and the extras used come on a last invoice', async () => {
      mockApi({ overview: canceling(used) });
      mount();

      const card = await screen.findByTestId('plan-card');
      const amount = within(card).getByTestId('plan-amount').textContent;
      expect(amount).toContain('6,05 €');
      expect(amount).toContain(`pe ${roDate(inDays(15))}, cu TVA, doar extra`);
      expect(card.textContent).toContain(
        'Start, până la 250 de lucrători, lunarNu se mai plătește'
      );
      const extras = within(card).getByTestId('plan-extras').textContent;
      expect(extras).toContain('20 de coduri SMS extra, până azi2 €');
      expect(extras).toContain('200 de credite AI extra, până azi3 €');
      expect(extras).toContain(`Extra cu TVA, pe factura din ${roDate(inDays(15))}6,05 €`);
      expect(within(card).getByTestId('plan-note').textContent).toBe(
        `Extra rămâne pornit până pe ${roDate(inDays(15))}. Ce folosești până atunci vine pe o factură din ${roDate(inDays(15))}.`
      );
    });

    it('bills an annual plan’s extras at the end of the month, until the end', async () => {
      const subscription = activeSubscription({
        plan: 'profesional',
        interval: 'year',
        accessUntil: inDays(126),
        cancelsAt: inDays(126),
      });
      mockApi({ overview: canceling(used, subscription, inDays(14)) });
      mount();

      const card = await screen.findByTestId('plan-card');
      expect(within(card).getByTestId('plan-amount').textContent).toContain(
        `pe ${roDate(inDays(14))}, cu TVA, doar extra`
      );
      expect(within(card).getByTestId('plan-extras').textContent).toContain(
        `Extra cu TVA, pe factura din ${roDate(inDays(14))}6,05 €`
      );
      expect(within(card).getByTestId('plan-note').textContent).toBe(
        `Extra rămâne pornit până pe ${roDate(inDays(126))} și se facturează lunar. Ce folosești în ultima lună vine pe o factură din ${roDate(inDays(126))}.`
      );
    });

    it('says there is no further payment while no extra was used', async () => {
      mockApi({ overview: canceling(unused) });
      mount();

      const card = await screen.findByTestId('plan-card');
      const amount = within(card).getByTestId('plan-amount').textContent;
      expect(amount).toContain('Niciuna');
      expect(amount).toContain(`ai plătit până pe ${roDate(inDays(15))}`);
      expect(within(card).queryByTestId('plan-extras')).toBeNull();
      expect(within(card).getByTestId('plan-note').textContent).toContain(
        `Extra rămâne pornit până pe ${roDate(inDays(15))}.`
      );
    });

    it('promises no invoice for extras while a payment is overdue, since they stop', async () => {
      const subscription = activeSubscription({
        status: 'past_due',
        interval: 'month',
        accessUntil: inDays(9),
        cancelsAt: inDays(9),
      });
      mockApi({ overview: canceling(used, subscription) });
      mount();

      const card = await screen.findByTestId('plan-card');
      expect(within(card).getByTestId('plan-amount').textContent).toContain('Niciuna');
      expect(card.textContent).not.toContain('Nu se mai plătește');
      expect(within(card).queryByTestId('plan-extras')).toBeNull();
      expect(within(card).queryByTestId('plan-note')).toBeNull();
    });

    it('still shows the extras used after they were turned off', async () => {
      mockApi({
        overview: canceling({
          sms: { enabled: false, ceilingCents: null, limit: null, used: 12, spentCents: 120 },
          credits: unused.credits,
        }),
      });
      mount();

      const card = await screen.findByTestId('plan-card');
      expect(within(card).getByTestId('plan-amount').textContent).toContain('1,45 €');
      expect(within(card).getByTestId('plan-extras').textContent).toContain(
        '12 coduri SMS extra, până azi1,20 €'
      );
      expect(within(card).queryByTestId('plan-note')).toBeNull();
    });

    it('shows a specialist no amounts', async () => {
      mockApi({
        overview: canceling(
          {
            sms: { enabled: true, ceilingCents: null, limit: null, used: null, spentCents: null },
            credits: unused.credits,
          },
          undefined,
          undefined,
          null
        ),
        role: 'specialist',
      });
      mount();

      const card = await screen.findByTestId('plan-card');
      expect(within(card).queryByTestId('plan-amount')).toBeNull();
      expect(within(card).queryByTestId('plan-extras')).toBeNull();
      expect(card.textContent).not.toContain('€');
    });
  });

  it('dates a cancellation while a payment is overdue by the end of the retries', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          status: 'past_due',
          interval: 'month',
          accessUntil: inDays(9),
          currentPeriodEnd: inDays(30),
        }),
        owner: ownerPart(),
      }),
    });
    mount();

    await userEvent.click(
      within(await screen.findByTestId('plan-card')).getByTestId('subscription-cancel')
    );
    const timeline = await screen.findByTestId('cancel-timeline');
    expect(timeline.textContent).toContain(`Până pe ${roDate(inDays(9))}`);
    expect(timeline.textContent).not.toContain(roDate(inDays(30)));
    expect(screen.getByTestId('cancel-export-link').getAttribute('href')).toBe(
      '/organizatie/export-date'
    );
  });

  it('shows a plan cancelled while a payment is overdue as cancelled, with the way back', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          status: 'past_due',
          interval: 'month',
          accessUntil: inDays(9),
          cancelsAt: inDays(9),
        }),
        owner: ownerPart(),
      }),
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain(
      `Abonamentul e anulat și se încheie pe ${roDate(inDays(9))}.`
    );
    expect(within(notice).getByTestId('notice-resume')).toBeTruthy();
    expect(within(screen.getByTestId('plan-card')).getByTestId('subscription-resume')).toBeTruthy();
  });

  it('shows an annual renewal at the choice a change set for it, headline and breakdown alike', async () => {
    const subscription = activeSubscription({ plan: 'profesional', interval: 'year' });
    mockApi({
      overview: overviewWith({
        subscription,
        owner: ownerPart({
          scheduledChange: {
            plan: 'start',
            step: 500,
            interval: 'year',
            at: subscription.currentPeriodEnd!,
          },
        }),
      }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(within(card).getByTestId('plan-amount').textContent).toContain('711,48 €');
    const breakdown = card.textContent!.split('De pe')[0]!;
    expect(breakdown).toContain('Start, până la 500 de lucrători, anual');
    expect(breakdown).toContain('Total pe an711,48 €');
    expect(breakdown).not.toContain('Profesional, până la');
    expect(within(card).getByTestId('plan-note').textContent).toContain(
      'treci la Start, până la 500 de lucrători, anual'
    );
  });

  it('shows a monthly renewal at the choice a change set for it, headline and breakdown alike', async () => {
    const subscription = activeSubscription({ plan: 'profesional', interval: 'month' });
    mockApi({
      overview: overviewWith({
        subscription,
        owner: ownerPart({
          scheduledChange: {
            plan: 'start',
            step: 500,
            interval: 'month',
            at: subscription.currentPeriodEnd!,
          },
          nextPayment: {
            at: subscription.currentPeriodEnd!,
            subtotalCents: 5900,
            vatCents: 1239,
            totalCents: 7139,
          },
          extrasInPreviewCents: 0,
        }),
      }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(within(card).getByTestId('plan-amount').textContent).toContain('71,39 €');
    const breakdown = card.textContent!.split('De pe')[0]!;
    expect(breakdown).toContain('Start, până la 500 de lucrători, lunar59 €');
    expect(breakdown).toContain('Total pe lună71,39 €');
    expect(breakdown).not.toContain('Profesional, până la');
    expect(breakdown).not.toContain('Diferența pentru schimbarea de plan');
  });

  it('says cancelling drops a change set for the renewal', async () => {
    const subscription = activeSubscription();
    mockApi({
      overview: overviewWith({
        subscription,
        owner: ownerPart({
          scheduledChange: {
            plan: 'start',
            step: 500,
            interval: 'year',
            at: subscription.currentPeriodEnd!,
          },
        }),
      }),
    });
    mount();

    await userEvent.click(
      within(await screen.findByTestId('plan-card')).getByTestId('subscription-cancel')
    );
    expect((await screen.findByTestId('cancel-drops-scheduled')).textContent).toContain(
      `Schimbarea programată pentru ${roDate(subscription.currentPeriodEnd!)}`
    );
  });

  it('keeps the tab working while read-only, with the way back', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({
          plan: 'start',
          status: 'canceled',
          interval: 'month',
          step: 500,
          accessUntil: inDays(-7),
          access: 'read_only',
          deletesAt: inDays(23),
        }),
        owner: ownerPart(),
      }),
    });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain(
      `Contul e doar pentru citire până pe ${roDate(inDays(23))}.`
    );
    expect(
      within(notice).getByRole('link', { name: 'Reactivează abonamentul' }).getAttribute('href')
    ).toBe('/organizatie/abonament/alege');
    expect(
      within(screen.getByTestId('plan-card')).getByTestId('plan-amount').textContent
    ).toContain(roDate(inDays(23)));
    expect(screen.getByTestId('meter-sms').textContent).toContain('nu se mai trimit SMS-uri');
  });

  it('shows support acting as the owner the page with every action off', async () => {
    mockApi({
      impersonating: true,
      overview: overviewWith({ subscription: activeSubscription(), owner: null }),
    });
    mount();

    const card = await screen.findByTestId('plan-card');
    expect(screen.getByText(/Doar el îl poate schimba/)).toBeTruthy();
    const buttons = within(card).getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('member-note')).toBeNull();
  });

  it('saves the email for invoices, and clears it back to the owner', async () => {
    mockApi({
      overview: overviewWith({ subscription: activeSubscription(), owner: ownerPart() }),
      routes: {
        'PUT /billing/invoice-email': (init) => Response.json(JSON.parse(String(init?.body))),
      },
    });
    mount();

    const user = userEvent.setup();
    const input = await screen.findByTestId('invoice-email');
    await user.type(input, 'nu-e-email');
    await user.click(screen.getByTestId('invoice-email-save'));
    expect(await screen.findByText(/Scrie o adresă de email validă/)).toBeTruthy();
    expect(requestsTo('/billing/invoice-email', 'PUT')).toHaveLength(0);

    await user.clear(input);
    await user.type(input, 'contabilitate@protectconsult.ro');
    await user.click(screen.getByTestId('invoice-email-save'));
    await waitFor(() => expect(requestsTo('/billing/invoice-email', 'PUT')).toHaveLength(1));
    expect(bodyOf('/billing/invoice-email', 'PUT')).toEqual({
      email: 'contabilitate@protectconsult.ro',
    });
  });
});

describe('a renewal that waits for the owner to confirm it', () => {
  const visa = { type: 'card', brand: 'visa', last4: '3184', expMonth: 10, expYear: 2028 } as const;
  const waiting = (
    overrides: Parameters<typeof activeSubscription>[0] = {},
    owner: Partial<Owner> = {}
  ) =>
    overviewWith({
      subscription: activeSubscription({
        status: 'past_due',
        interval: 'month',
        accessUntil: inDays(14),
        ...overrides,
      }),
      owner: ownerPart({
        paymentMethod: visa,
        paymentToConfirm: { totalCents: 18029 },
        ...owner,
      }),
    });
  const secret = () => Response.json({ clientSecret: 'pi_1_secret_2', intent: 'payment' });
  const confirmRoute = 'POST /billing/payment-confirmation';
  const changeMethod = () =>
    within(screen.getByTestId('payment-card')).getByRole<HTMLButtonElement>('button', {
      name: 'Schimbă metoda de plată',
    });

  it('says so instead of a refusal, and turns into a paid plan once confirmed', async () => {
    let overview = waiting();
    let webhookArrived = false;
    mockRoutes(
      (init, { pathname }) => {
        if (pathname === '/billing/payment-confirmation') return secret();
        if (pathname === '/billing') {
          if (webhookArrived) overview = overviewWith({ subscription: activeSubscription() });
          return Response.json(overview);
        }
        return undefined;
      },
      { me: meFor({ role: 'owner', subscription: summaryOf(overview.subscription) }) }
    );
    vi.mocked(confirmSavedPayment).mockResolvedValue({ ok: true });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('Plata abonamentului așteaptă confirmarea ta.');
    expect(notice.textContent).toContain('Banca cere să confirmi plata de 180,29 €, cu TVA.');
    expect(screen.getByTestId('subscription-page').textContent).not.toContain('a refuzat');
    expect(screen.getByTestId('subscription-page').textContent).not.toContain('Reîncercăm');
    expect(screen.getByTestId('payment-card').textContent).toContain('De confirmat');
    expect(screen.getByTestId('subscription-change-card')).toBeTruthy();

    expect(changeMethod().disabled).toBe(false);

    await userEvent.click(within(notice).getByTestId('notice-confirm'));

    expect(await screen.findByText('Plata a fost confirmată.')).toBeTruthy();
    expect(confirmSavedPayment).toHaveBeenCalledWith('pi_1_secret_2');
    expect((screen.getByTestId('subscription-confirm-payment') as HTMLButtonElement).disabled).toBe(
      true
    );
    expect(changeMethod().disabled).toBe(true);
    webhookArrived = true;
    await waitFor(
      () => expect(screen.getByTestId('subscription-page').dataset.view).toBe('active'),
      { timeout: 5000 }
    );
    expect(screen.queryByTestId('subscription-notice')).toBeNull();
  });

  it('names Revolut as the one that asks', async () => {
    mockApi({ overview: waiting({}, { paymentMethod: { type: 'revolut_pay' } }) });
    mount();

    expect((await screen.findByTestId('subscription-notice')).textContent).toContain(
      'Revolut cere să confirmi plata'
    );
  });

  it('keeps the way forward after a confirmation that failed, and says why', async () => {
    mockApi({ overview: waiting(), routes: { [confirmRoute]: secret } });
    vi.mocked(confirmSavedPayment).mockResolvedValue({
      ok: false,
      message: 'Nu vă putem autentifica metoda de plată.',
    });
    mount();

    await userEvent.click(await screen.findByTestId('notice-confirm'));

    expect(await screen.findByText('Nu vă putem autentifica metoda de plată.')).toBeTruthy();
    expect((screen.getByTestId('notice-confirm') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText('Plata a fost confirmată.')).toBeNull();
  });

  it('asks nothing of the browser when the payment goes through without a confirmation', async () => {
    mockApi({
      overview: waiting(),
      routes: { [confirmRoute]: () => Response.json({ clientSecret: null, intent: null }) },
    });
    mount();

    await userEvent.click(await screen.findByTestId('notice-confirm'));

    expect(await screen.findByText('Plata a fost confirmată.')).toBeTruthy();
    expect(confirmSavedPayment).not.toHaveBeenCalled();
  });

  it('reads the subscription again when nothing is left to confirm', async () => {
    mockApi({
      overview: waiting(),
      routes: {
        [confirmRoute]: () =>
          Response.json(
            { error: 'conflict', reason: 'no_payment_to_confirm', message: 'None' },
            { status: 409 }
          ),
      },
    });
    mount();
    const button = await screen.findByTestId('notice-confirm');
    const reads = requestsTo('/billing', 'GET').length;

    await userEvent.click(button);

    expect(await screen.findByText(/Nu mai e nicio plată de confirmat/)).toBeTruthy();
    await waitFor(() => expect(requestsTo('/billing', 'GET').length).toBeGreaterThan(reads));
  });

  it('can still be confirmed while read-only', async () => {
    mockApi({
      overview: waiting({
        accessUntil: inDays(-1),
        access: 'read_only',
        deletesAt: inDays(29),
      }),
      routes: { [confirmRoute]: secret },
    });
    vi.mocked(confirmSavedPayment).mockResolvedValue({ ok: true });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('După ce o confirmi, continui de unde ai rămas.');
    await userEvent.click(within(notice).getByTestId('notice-confirm'));
    await waitFor(() => expect(confirmSavedPayment).toHaveBeenCalled());
  });

  it('can still be confirmed on a cancelled plan', async () => {
    mockApi({ overview: waiting({ cancelsAt: inDays(14) }) });
    mount();

    expect((await screen.findByTestId('subscription-notice')).textContent).toContain(
      'Ultima plată așteaptă confirmarea ta.'
    );
    expect(screen.getByTestId('subscription-resume')).toBeTruthy();
    expect(screen.getByTestId('subscription-confirm-payment')).toBeTruthy();
  });

  it('leads to a new plan when Stripe ended the subscription over it, though full access still runs', async () => {
    mockApi({ overview: waiting({ status: 'canceled' }, { paymentToConfirm: null }) });
    mount();

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain(
      'Abonamentul s-a încheiat, fiindcă ultima plată nu a fost încasată.'
    );
    expect(
      within(notice).getByRole('link', { name: 'Reactivează abonamentul' }).getAttribute('href')
    ).toBe('/organizatie/abonament/alege');
    expect(screen.queryByTestId('subscription-resume')).toBeNull();
    expect(screen.getByTestId('plan-amount').textContent).not.toContain('ai plătit până');
  });
});

describe('the signing codes by SMS on the Abonament tab', () => {
  const monthly = () => activeSubscription({ interval: 'month' });
  const paidWith = (sms: Parameters<typeof smsUsage>[0], owner: Owner | null = ownerPart()) =>
    overviewWith({ subscription: monthly(), owner, sms: smsUsage(sms) });

  it('stops the codes at the allowance, sends them by email, and bills nothing', async () => {
    const sms = { used: 300, state: 'stopped' as const };
    mockApi({ overview: paidWith(sms) });
    mount();
    const meter = await screen.findByTestId('meter-sms');
    expect(meter.textContent).toContain('300 din 300');
    const hint = within(meter).getByTestId('meter-sms-hint').textContent;
    expect(hint).toContain('codurile pleacă pe email');
    expect(hint).not.toContain('€');
    expect(within(meter).getByRole('meter').dataset.tone).toBe('danger');
    expect(screen.queryByText('Ridică limita')).toBeNull();
  });

  it('turns amber from 80 %', async () => {
    mockApi({ overview: paidWith({ used: 252, state: 'near' }) });
    mount();
    const meter = await screen.findByTestId('meter-sms');
    expect(meter.dataset.tone).toBe('warning');
    expect(within(meter).getByRole('meter').dataset.tone).toBe('warning');
  });

  it('shows a trial without SMS', async () => {
    mockApi({ overview: overviewWith({ subscription: trialSubscription(), owner: ownerPart() }) });
    mount();
    const meter = await screen.findByTestId('meter-sms');
    expect(within(meter).queryByRole('meter')).toBeNull();
    expect(meter.textContent).toContain('În perioada de probă nu trimitem SMS');
  });
});

describe('the AI credits on the Abonament tab', () => {
  const monthly = () => activeSubscription({ interval: 'month' });

  it("shows the month's credits, the welcome gift left and what a credit is", async () => {
    mockApi({
      overview: overviewWith({
        subscription: monthly(),
        owner: ownerPart(),
        credits: creditsUsage(),
      }),
    });
    mount();
    const meter = await screen.findByTestId('meter-credits');
    expect(meter.textContent).toContain('Credite AI');
    expect(meter.textContent).toContain('640 din 3.250');
    const gift = screen.getByTestId('credits-gift');
    expect(gift.dataset.look).toBe('balance');
    expect(gift.textContent).toContain('8.640');
    expect(gift.textContent).toContain('Rămase din cele primite la prima plată. Nu expiră');
    expect(screen.getByTestId('usage-card').textContent).toContain(
      'Cu creditele AI, inteligența artificială citește documentele și fișele pe care le încarci.'
    );
  });

  it('shows a balance below zero short beside the label, with the sentence in the hint', async () => {
    mockApi({
      overview: overviewWith({
        subscription: monthly(),
        owner: ownerPart(),
        credits: creditsUsage({ used: 3254, left: -4, giftLeft: 0, state: 'negative' }),
      }),
    });
    mount();
    const meter = await screen.findByTestId('meter-credits');
    expect(within(meter).getByText('−4').className).toContain('sm:hidden');
    expect(within(meter).getByText('−4 · se scad din luna viitoare').className).toContain(
      'hidden sm:inline'
    );
    expect(within(meter).getByRole('meter').dataset.tone).toBe('over');
    expect(screen.getByTestId('credits-gift').dataset.look).toBe('spent');
  });

  it('turns red when used up, and promises no welcome credits during the trial', async () => {
    mockApi({
      overview: overviewWith({
        subscription: monthly(),
        owner: ownerPart(),
        credits: creditsUsage({ used: 3250, left: 0, giftLeft: 0, state: 'out' }),
      }),
    });
    mount();
    const meter = await screen.findByTestId('meter-credits');
    expect(within(meter).getByRole('meter').dataset.tone).toBe('danger');
    expect(within(meter).getByTestId('meter-credits-hint').textContent).toMatch(
      /^Nu poți porni un import nou până pe .*, când primești alte 3\.250 de credite AI\. Până atunci poți porni Extra pentru creditele AI\.$/
    );
    expect(within(meter).getByTestId('meter-credits-extra').getAttribute('href')).toBe('#extra');
    cleanup();
    disposeRuntimes();

    mockApi({
      overview: overviewWith({
        subscription: trialSubscription(),
        owner: ownerPart(),
        credits: { used: 85, left: 215 },
      }),
    });
    mount();
    expect((await screen.findByTestId('meter-credits-hint')).textContent).toContain(
      'Pentru toată perioada de probă'
    );
    expect(screen.queryByTestId('credits-gift')).toBeNull();
  });
});

describe('the Extra card', () => {
  const monthly = () => activeSubscription({ interval: 'month' });
  const off = { enabled: false, ceilingCents: null, limit: null, used: null, spentCents: null };
  const withExtras = (
    extras: Partial<BillingOverview['extras']>,
    rest: Partial<Parameters<typeof overviewWith>[0]> = {}
  ): BillingOverview => {
    const overview = overviewWith({ subscription: monthly(), owner: ownerPart(), ...rest });
    return { ...overview, extras: { ...overview.extras, unavailable: null, ...extras } };
  };

  it('turns SMS extras on with the ceiling typed in the card, and says so', async () => {
    let saved: unknown = null;
    mockApi({
      overview: withExtras({}),
      routes: {
        'PUT /billing/extras/sms': (init) => {
          saved = JSON.parse(String(init?.body));
          return Response.json({
            unavailable: null,
            sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 0, spentCents: 0 },
            credits: off,
          });
        },
      },
    });
    mount();
    const card = await screen.findByTestId('extras-card');
    await userEvent.click(within(card).getByTestId('extra-sms-switch'));
    const field = within(card).getByTestId('extra-sms-ceiling');
    await userEvent.type(field, '10');
    expect(within(card).getByText('Până la 100 de coduri extra pe lună.')).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'Pornește' }));

    await waitFor(() => expect(saved).toEqual({ ceilingEuros: 10 }));
    expect(
      await screen.findByText('Extra pornit pentru codurile SMS: până la 10 € pe lună.')
    ).toBeTruthy();
  });

  it('says what is wrong with a ceiling and sends nothing', async () => {
    mockApi({ overview: withExtras({}) });
    mount();
    const card = await screen.findByTestId('extras-card');
    await userEvent.click(within(card).getByTestId('extra-credits-switch'));
    await userEvent.type(within(card).getByTestId('extra-credits-ceiling'), '0');
    await userEvent.click(within(card).getByRole('button', { name: 'Pornește' }));

    expect(within(card).getByRole('alert').textContent).toBe(
      'Plafonul e de cel puțin 1 €. Ca să nu plătești nimic, lasă Extra oprit.'
    );
    expect(requestsTo('/billing/extras/credits', 'PUT')).toHaveLength(0);
  });

  it('turns an extra off at once, without asking again', async () => {
    mockApi({
      overview: withExtras({
        sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 37, spentCents: 370 },
      }),
      routes: {
        'PUT /billing/extras/sms': () =>
          Response.json({ unavailable: null, sms: off, credits: off }),
      },
    });
    mount();
    const card = await screen.findByTestId('extras-card');
    expect(within(card).getByTestId('extra-sms-line').textContent).toBe(
      '37 de coduri extra până azi: 3,70 € din 10 €.'
    );
    await userEvent.click(within(card).getByTestId('extra-sms-switch'));

    await waitFor(() =>
      expect(bodyOf('/billing/extras/sms', 'PUT')).toEqual({ ceilingEuros: null })
    );
  });

  it('offers a higher ceiling once it is reached', async () => {
    mockApi({
      overview: withExtras({
        sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 100, spentCents: 1000 },
      }),
    });
    mount();
    const row = await screen.findByTestId('extra-sms');
    expect(row.dataset.state).toBe('reached');
    expect(within(row).getByRole('button', { name: 'Mărește plafonul' })).toBeTruthy();
  });

  it('adds the extras so far to the next monthly payment', async () => {
    mockApi({
      overview: withExtras({
        sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 37, spentCents: 370 },
      }),
    });
    mount();
    const plan = await screen.findByTestId('plan-card');
    expect(within(plan).getByText('37 de coduri SMS extra, până azi')).toBeTruthy();
    expect(within(plan).getByText('3,70 €')).toBeTruthy();
  });

  it('shows the other members on or off, without amounts or switches', async () => {
    mockApi({
      role: 'specialist',
      overview: {
        ...overviewWith({ subscription: monthly() }),
        extras: {
          unavailable: null,
          sms: { enabled: true, ceilingCents: null, limit: null, used: null, spentCents: null },
          credits: off,
        },
      },
    });
    mount();
    const card = await screen.findByTestId('extras-card');
    expect(within(card).queryByRole('switch')).toBeNull();
    expect(within(card).getByTestId('extra-sms').textContent).toContain('Pornit');
    expect(within(card).getByTestId('extra-credits').textContent).toContain('Oprit');
    expect(card.textContent).not.toMatch(/\d+ €(?! \/)/);
  });

  it('lowers a ceiling below what is already used, which stays owed', async () => {
    mockApi({
      overview: withExtras({
        sms: { enabled: true, ceilingCents: 2000, limit: 200, used: 150, spentCents: 1500 },
      }),
      routes: {
        'PUT /billing/extras/sms': () =>
          Response.json({
            unavailable: null,
            sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 150, spentCents: 1500 },
            credits: off,
          }),
      },
    });
    mount();
    const card = await screen.findByTestId('extras-card');
    await userEvent.click(within(card).getByTestId('extra-sms-edit'));
    const field = within(card).getByTestId('extra-sms-ceiling');
    await userEvent.clear(field);
    await userEvent.type(field, '10');
    await userEvent.click(within(card).getByRole('button', { name: 'Salvează' }));

    await waitFor(() => expect(bodyOf('/billing/extras/sms', 'PUT')).toEqual({ ceilingEuros: 10 }));
    expect(
      await screen.findByText('Extra pornit pentru codurile SMS: până la 10 € pe lună.')
    ).toBeTruthy();
  });

  it('keeps the form open and says why when the save fails', async () => {
    mockApi({
      overview: withExtras({}),
      routes: {
        'PUT /billing/extras/sms': () =>
          Response.json(
            { error: 'conflict', message: 'x', reason: 'extras_pending_payment' },
            { status: 409 }
          ),
      },
    });
    mount();
    const card = await screen.findByTestId('extras-card');
    await userEvent.click(within(card).getByTestId('extra-sms-switch'));
    await userEvent.type(within(card).getByTestId('extra-sms-ceiling'), '10');
    await userEvent.click(within(card).getByRole('button', { name: 'Pornește' }));

    expect((await within(card).findByRole('alert')).textContent).toContain(
      'o plată pentru o schimbare de plan'
    );
    expect(within(card).getByTestId('extra-sms-form')).toBeTruthy();
    expect(within(card).getByRole('switch', { name: 'Coduri SMS extra' })).toBeTruthy();
  });

  it('shows extras paused while a payment is overdue, and lets the owner turn them off', async () => {
    mockApi({
      overview: {
        ...overviewWith({
          subscription: activeSubscription({ interval: 'month', status: 'past_due' }),
          owner: ownerPart(),
        }),
        extras: {
          unavailable: 'past_due',
          sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 0, spentCents: 0 },
          credits: off,
        },
      },
    });
    mount();
    const row = await screen.findByTestId('extra-sms');
    expect(row.dataset.state).toBe('suspended');
    expect(within(row).getByTestId('extra-sms-line').textContent).toBe(
      'Oprit până la plată. Plafon 10 € pe lună.'
    );
    expect(
      (within(row).getByRole('switch', { name: 'Coduri SMS extra' }) as HTMLButtonElement).disabled
    ).toBe(false);
    expect(
      (
        within(screen.getByTestId('extra-credits')).getByRole('switch', {
          name: 'Credite AI extra',
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true);
  });

  it('shows a member extras paused while a payment is overdue', async () => {
    mockApi({
      role: 'specialist',
      overview: {
        ...overviewWith({
          subscription: activeSubscription({ interval: 'month', status: 'past_due' }),
        }),
        extras: {
          unavailable: 'past_due',
          sms: { ...off, enabled: true },
          credits: off,
        },
      },
    });
    mount();
    expect((await screen.findByTestId('extra-sms')).textContent).toContain('Oprit până la plată');
  });

  it('builds the next monthly payment on Stripe’s preview, with a proration and the extras it lacks', async () => {
    mockApi({
      overview: withExtras(
        { sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 37, spentCents: 370 } },
        {
          owner: ownerPart({
            nextPayment: { at: inDays(10), subtotalCents: 15000 + 300, vatCents: 0, totalCents: 0 },
            extrasInPreviewCents: 300,
          }),
        }
      ),
    });
    mount();
    const plan = await screen.findByTestId('plan-card');
    expect(within(plan).getByText('Diferența pentru schimbarea de plan')).toBeTruthy();
    expect(within(plan).getByText('37 de coduri SMS extra, până azi')).toBeTruthy();
    expect(within(plan).getByTestId('plan-amount').textContent).toContain(roDate(inDays(10)));
  });

  it('never shows less than the extras Stripe’s preview already holds', async () => {
    mockApi({
      overview: withExtras(
        { sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 0, spentCents: 0 } },
        {
          owner: ownerPart({
            nextPayment: { at: inDays(10), subtotalCents: 14900 + 200, vatCents: 0, totalCents: 0 },
            extrasInPreviewCents: 200,
          }),
        }
      ),
    });
    mount();
    const plan = await screen.findByTestId('plan-card');
    expect(plan.textContent).toContain('Extra2 €');
    expect(within(plan).queryByText('Diferența pentru schimbarea de plan')).toBeNull();
    expect(within(plan).getByTestId('plan-amount').textContent).toContain('182,71 €');
  });

  it('prices the next payment at the plan a change sets for the renewal', async () => {
    mockApi({
      overview: withExtras(
        { sms: { enabled: true, ceilingCents: 1000, limit: 100, used: 10, spentCents: 100 } },
        {
          owner: ownerPart({
            scheduledChange: { plan: 'profesional', step: 500, interval: 'month', at: inDays(10) },
            nextPayment: { at: inDays(10), subtotalCents: 8900 + 100, vatCents: 0, totalCents: 0 },
            extrasInPreviewCents: 100,
          }),
        }
      ),
    });
    mount();
    const plan = await screen.findByTestId('plan-card');
    expect(within(plan).queryByText('Diferența pentru schimbarea de plan')).toBeNull();
    expect(within(plan).getByTestId('plan-amount').textContent).toContain('108,90 €');
  });

  it('says a plan chosen in the trial gets extras after its first payment, with the date', async () => {
    mockApi({
      overview: overviewWith({ subscription: trialChosenSubscription(), owner: ownerPart() }),
    });
    mount();
    const note = await screen.findByTestId('extras-note');
    expect(note.textContent).toContain('Se poate porni după prima plată, pe');
    expect(within(note).queryByRole('link', { name: 'Alege un plan' })).toBeNull();
  });

  it('says during a trial that extras come with a plan', async () => {
    mockApi({ overview: overviewWith({ subscription: trialSubscription(), owner: ownerPart() }) });
    mount();
    const card = await screen.findByTestId('extras-card');
    expect(within(card).getByTestId('extras-note').textContent).toContain(
      'Se poate porni după ce alegi un plan.'
    );
    expect(within(card).queryByRole('switch')).toBeNull();
  });
});

describe('the Facturi list', () => {
  type Invoice = Owner['invoices'][number];
  const invoice = (overrides: Partial<Invoice>): Invoice => ({
    stripeInvoiceId: 'in_1',
    kind: 'invoice',
    number: 'SSMUSOR-0001',
    issuedAt: '2026-05-16T09:00:00.000Z',
    amountCents: 14399,
    subtotalCents: 11900,
    currency: 'eur',
    stornoOf: null,
    hasPdf: true,
    ...overrides,
  });
  const invoices = [
    invoice({
      stripeInvoiceId: 'in_4',
      number: null,
      issuedAt: null,
      subtotalCents: null,
      hasPdf: false,
    }),
    invoice({
      stripeInvoiceId: 'in_3',
      number: 'SSMUSOR-0214',
      issuedAt: '2026-10-16T09:00:00.000Z',
      amountCents: 15609,
      subtotalCents: 12900,
    }),
    invoice({
      stripeInvoiceId: 're_2',
      number: 'SSMUSOR-0112',
      issuedAt: '2026-07-22T09:00:00.000Z',
      amountCents: -14399,
      subtotalCents: -11900,
      stornoOf: 'in_2',
    }),
    invoice({
      stripeInvoiceId: 'in_2',
      number: 'SSMUSOR-0098',
      issuedAt: '2026-07-16T09:00:00.000Z',
    }),
    invoice({ stripeInvoiceId: 'in_1', subtotalCents: null }),
  ];

  const mountWith = (owner: Partial<Owner>, path?: string) => {
    mockApi({
      overview: overviewWith({ subscription: activeSubscription(), owner: ownerPart(owner) }),
    });
    return path ? mountApp(authFixture(makeSession()).client, path) : mount();
  };

  const rowTexts = async () =>
    (await screen.findAllByTestId('invoice-row')).map((row) => row.textContent);

  it('shows a VAT payer each total with its amount without VAT under it, newest first', async () => {
    mountWith({ invoices, vatPayer: true });

    expect(await rowTexts()).toEqual([
      'Se emite—143,99 €PDF în curând',
      'SSMUSOR-021416.10.2026156,09 €fără TVA 129 €',
      'SSMUSOR-0112Stornare a facturii SSMUSOR-009822.07.2026-143,99 €fără TVA -119 €',
      'SSMUSOR-009816.07.2026143,99 €fără TVA 119 €',
      'SSMUSOR-000116.05.2026143,99 €',
    ]);
    expect(screen.getByTestId('invoices-count').textContent).toBe('5 facturi');
    expect(screen.getAllByTestId('invoice-download')).toHaveLength(4);
    expect(screen.getByTestId('sort-issuedAt').closest('th')!.getAttribute('aria-sort')).toBe(
      'descending'
    );
  });

  it('shows an organization that pays no VAT only the totals', async () => {
    mountWith({ invoices, vatPayer: false });

    expect((await rowTexts())[1]).toBe('SSMUSOR-021416.10.2026156,09 €');
    expect(screen.queryByTestId('invoice-net')).toBeNull();
  });

  it('names a storno whose original is not in the list only as a storno', async () => {
    mountWith({ invoices: [invoices[2]!] });

    expect(await rowTexts()).toEqual(['SSMUSOR-0112Stornare22.07.2026-143,99 €fără TVA -119 €']);
  });

  it('sorts by amount and by date, and keeps the choice in the address', async () => {
    const runtime = mountWith({ invoices });
    const user = userEvent.setup();
    const numbers = async () =>
      (await rowTexts()).map((text) => /^(SSMUSOR-\d{4}|Se emite)/.exec(text ?? '')?.[1]);

    await user.click(await screen.findByTestId('sort-amount'));
    await waitFor(async () =>
      expect(await numbers()).toEqual([
        'SSMUSOR-0112',
        'Se emite',
        'SSMUSOR-0098',
        'SSMUSOR-0001',
        'SSMUSOR-0214',
      ])
    );
    expect(runtime.router.state.location.search).toEqual({ sort: 'amount', order: 'asc' });

    await user.click(screen.getByTestId('sort-issuedAt'));
    await waitFor(async () =>
      expect(await numbers()).toEqual([
        'SSMUSOR-0001',
        'SSMUSOR-0098',
        'SSMUSOR-0112',
        'SSMUSOR-0214',
        'Se emite',
      ])
    );
    expect(runtime.router.state.location.search).toEqual({ order: 'asc' });
  });

  it('opens on the sort the address holds', async () => {
    mountWith({ invoices }, '/organizatie/abonament?sort=amount&order=desc');

    expect((await rowTexts())[0]).toContain('SSMUSOR-0214');
  });

  it('falls back to the newest first when the address holds a sort it does not know', async () => {
    mountWith({ invoices }, '/organizatie/abonament?sort=number&order=sideways');

    expect((await rowTexts())[0]).toContain('Se emite');
    expect(screen.getByTestId('sort-issuedAt').closest('th')!.getAttribute('aria-sort')).toBe(
      'descending'
    );
  });
});

describe('paying with Revolut Pay', () => {
  it('shows Revolut Pay as the saved payment method', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription(),
        owner: ownerPart({ paymentMethod: { type: 'revolut_pay' } }),
      }),
    });
    mount();

    expect((await screen.findByTestId('payment-card-number')).textContent).toBe('Revolut Pay');
    expect(screen.getByTestId('payment-card').textContent).toContain('Plătești din contul Revolut');
    expect(screen.getByTestId('revolut-pay-mark')).toBeTruthy();
  });

  it('says the payment went through when Revolut sends the owner back, and drops what Stripe added to the address', async () => {
    mockApi({ overview: overviewWith({ subscription: activeSubscription(), owner: ownerPart() }) });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/organizatie/abonament?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_2&redirect_status=succeeded'
    );

    expect(
      await screen.findByText(
        'Plata a fost confirmată. Abonamentul se actualizează în câteva momente.'
      )
    ).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.searchStr).toBe(''));
  });

  it('shows no refusal while a renewal confirmed in Revolut waits for the subscription to follow', async () => {
    mockApi({
      overview: overviewWith({
        subscription: activeSubscription({ status: 'past_due', accessUntil: inDays(9) }),
        owner: ownerPart({ paymentMethod: { type: 'revolut_pay' } }),
      }),
    });
    mountApp(
      authFixture(makeSession()).client,
      '/organizatie/abonament?payment_intent=pi_1&redirect_status=succeeded'
    );

    const notice = await screen.findByTestId('subscription-notice');
    expect(notice.textContent).toContain('Plata a fost confirmată.');
    expect(screen.getByTestId('payment-card').textContent).not.toContain('Refuzat');
  });

  it('follows an overdue payment that a method saved in the portal pays after the return', async () => {
    let overview = overviewWith({
      subscription: activeSubscription({ status: 'past_due', accessUntil: inDays(9) }),
      owner: ownerPart(),
    });
    let reads = 0;
    mockRoutes(
      (_init, { pathname }) => {
        if (pathname !== '/billing') return undefined;
        reads += 1;
        if (reads > 2) overview = overviewWith({ subscription: activeSubscription() });
        return Response.json(overview);
      },
      { me: meFor({ role: 'owner', subscription: summaryOf(overview.subscription) }) }
    );
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/organizatie/abonament?metoda=salvata'
    );

    expect(await screen.findByText('Metoda de plată a fost salvată.')).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.searchStr).toBe(''));
    await waitFor(
      () => expect(screen.getByTestId('subscription-page').dataset.view).toBe('active'),
      { timeout: 6000 }
    );
  });

  it('says so when the owner turned the payment down in Revolut', async () => {
    mockApi({ overview: overviewWith({ subscription: activeSubscription(), owner: ownerPart() }) });
    const runtime = mountApp(
      authFixture(makeSession()).client,
      '/organizatie/abonament?setup_intent=seti_1&setup_intent_client_secret=seti_1_secret_2&redirect_status=failed'
    );

    expect(
      await screen.findByText('Plata nu a fost confirmată. Poți încerca din nou.')
    ).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.searchStr).toBe(''));
  });
});
