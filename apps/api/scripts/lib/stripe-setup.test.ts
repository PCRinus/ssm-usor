import { cataloguePrices, catalogueProducts } from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import {
  applyPlan,
  assertKeyMatchesEnvironment,
  createStripe,
  planDomain,
  planMeters,
  planPaymentMethods,
  planPortal,
  planPrices,
  planProducts,
  planSetup,
  planTaxRate,
  planWebhook,
  type PortalState,
  type PriceState,
  productId,
  readStripeState,
  stripeApiVersion,
  webhookEvents,
  type WebhookState,
} from './stripe-setup';

const smsMeter = { id: 'mtr_1', eventName: 'sms_overage', status: 'active' };
const creditsMeter = { id: 'mtr_3', eventName: 'credits_extra_blocks', status: 'active' };
const meters = [smsMeter, creditsMeter];

function matchingPrices(): PriceState[] {
  return cataloguePrices.map((price, index) => ({
    id: `price_${index}`,
    lookupKey: price.lookupKey,
    productId: productId(price.product),
    currency: 'eur',
    unitAmount: price.unitAmount,
    interval: price.interval,
    usage: price.usage,
    meterId:
      price.product === 'sms_overage'
        ? smsMeter.id
        : price.product === 'credits_extra'
          ? creditsMeter.id
          : null,
    active: true,
  }));
}

const cardOnly = {
  paymentMethodUpdate: true,
  invoiceHistory: false,
  subscriptionCancel: false,
  subscriptionUpdate: false,
  customerUpdate: false,
};

const endpoint: WebhookState = {
  id: 'we_1',
  url: 'https://api.non-prod.ssmusor.ro/billing/stripe-webhook',
  enabledEvents: ['invoice.paid'],
  status: 'enabled',
  apiVersion: stripeApiVersion,
};

describe('the key guard', () => {
  it.each([
    ['sk_test_abc123', 'non-prod'],
    ['rk_test_abc123', 'non-prod'],
    ['sk_live_abc123', 'production'],
    ['rk_live_abc123', 'production'],
  ] as const)('accepts %s for %s', (key, environment) => {
    expect(() => assertKeyMatchesEnvironment(key, environment)).not.toThrow();
  });

  it.each([
    ['sk_live_secret123', 'non-prod'],
    ['rk_test_secret123', 'production'],
    ['pk_test_secret123', 'non-prod'],
    ['whsec_secret123', 'production'],
  ] as const)('refuses %s for %s without repeating the key', (key, environment) => {
    expect(() => assertKeyMatchesEnvironment(key, environment)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('secret123') })
    );
  });
});

describe('planning the catalogue', () => {
  it('creates every product and price in an empty account', () => {
    expect(planProducts([])).toHaveLength(catalogueProducts.length);
    expect(planPrices([], [])).toHaveLength(cataloguePrices.length);
  });

  it('changes nothing that already matches', () => {
    const products = catalogueProducts.map((product) => ({
      id: productId(product.key),
      name: product.name,
      active: true,
    }));
    expect(planProducts(products)).toEqual([]);
    expect(planPrices(matchingPrices(), meters)).toEqual([]);
  });

  it('renames a product whose name changed', () => {
    const products = catalogueProducts.map((product) => ({
      id: productId(product.key),
      name: product.key === 'start' ? 'Start' : product.name,
      active: true,
    }));
    expect(planProducts(products)).toEqual([
      { kind: 'update_product', id: 'ssm_usor_start', name: 'SSM Ușor Start' },
    ]);
  });

  it('stops when a lookup key holds a different amount, since a price never changes', () => {
    const prices = matchingPrices().map((price) =>
      price.lookupKey === 'start_250_monthly_v2' ? { ...price, unitAmount: 4900 } : price
    );
    expect(() => planPrices(prices, meters)).toThrow(
      /start_250_monthly_v2 \(price_0\) has amount 4900/
    );
  });

  it('stops when the SMS price counts another meter', () => {
    expect(() =>
      planPrices(matchingPrices(), [{ ...smsMeter, id: 'mtr_2' }, creditsMeter])
    ).toThrow(/sms_overage_monthly_v2 .* has meter mtr_1/);
  });

  it('gives the AI credits price a meter of its own, never the SMS one', () => {
    expect(planMeters([smsMeter])).toEqual([
      {
        kind: 'create_meter',
        eventName: 'credits_extra_blocks',
        name: 'Credite AI peste cele incluse în plan, câte 100',
      },
    ]);
    const onSmsMeter = matchingPrices().map((price) =>
      price.lookupKey === 'credits_extra_monthly_v2' ? { ...price, meterId: smsMeter.id } : price
    );
    expect(() => planPrices(onSmsMeter, meters)).toThrow(
      /credits_extra_monthly_v2 .* has meter mtr_1/
    );
  });

  it('reactivates an archived price that still matches', () => {
    const prices = matchingPrices().map((price) =>
      price.lookupKey === 'start_500_annual_v2' ? { ...price, active: false } : price
    );
    expect(planPrices(prices, meters)).toEqual([
      { kind: 'activate_price', id: expect.any(String), lookupKey: 'start_500_annual_v2' },
    ]);
  });

  it('creates the v2 prices beside the v1 ones and leaves those alone, archiving nothing', () => {
    const v1 = [
      'start_monthly_v1',
      'employees50_monthly_v1',
      'member_annual_v1',
      'sms_overage_monthly_v1',
    ].map((lookupKey, index) => ({
      id: `price_v1_${index}`,
      lookupKey,
      productId: 'ssm_usor_start',
      currency: 'eur',
      unitAmount: 3900,
      interval: 'month',
      usage: 'licensed',
      meterId: null,
      active: true,
    }));
    const actions = planPrices(v1, [smsMeter]);
    expect(actions).toHaveLength(cataloguePrices.length);
    expect(actions.every((action) => action.kind === 'create_price')).toBe(true);
  });
});

describe('planning the tax rate', () => {
  const vat = {
    id: 'txr_1',
    percentage: 21,
    inclusive: false,
    country: 'RO',
    active: true,
    marked: true,
  };

  it('creates it once', () => {
    expect(planTaxRate([{ ...vat, marked: false }])).toEqual([{ kind: 'create_tax_rate' }]);
    expect(planTaxRate([vat])).toEqual([]);
  });

  it('stops when the marked rate is not 21 % added on top', () => {
    expect(() => planTaxRate([{ ...vat, percentage: 19 }])).toThrow(/txr_1 is 19 %/);
    expect(() => planTaxRate([{ ...vat, inclusive: true }])).toThrow(/inclusive/);
  });
});

describe('planning the customer portal', () => {
  const portal: PortalState = { id: 'bpc_1', isDefault: true, marked: false, features: cardOnly };

  it('turns the default configuration to card updates only', () => {
    expect(
      planPortal([{ ...portal, features: { ...cardOnly, subscriptionCancel: true } }])
    ).toEqual({ actions: [{ kind: 'update_portal', id: 'bpc_1' }], warnings: [] });
    expect(planPortal([portal])).toEqual({ actions: [], warnings: [] });
  });

  it('keeps the marked configuration, which the API hands out, over the default', () => {
    const marked = { ...portal, id: 'bpc_2', isDefault: false, marked: true };
    expect(
      planPortal([portal, { ...marked, features: { ...cardOnly, invoiceHistory: true } }])
    ).toEqual({ actions: [{ kind: 'update_portal', id: 'bpc_2' }], warnings: [] });
  });

  it('creates one when there is no default, and says it cannot be made the default', () => {
    const { actions, warnings } = planPortal([]);
    expect(actions).toEqual([{ kind: 'create_portal' }]);
    expect(warnings).toEqual([expect.stringContaining('no default')]);
  });
});

describe('planning the payment method domain', () => {
  it('registers the app host once', () => {
    expect(planDomain([], 'https://app.non-prod.ssmusor.ro')).toEqual([
      { kind: 'create_domain', domainName: 'app.non-prod.ssmusor.ro' },
    ]);
    expect(
      planDomain(
        [{ id: 'pmd_1', domainName: 'app.non-prod.ssmusor.ro', enabled: true }],
        'https://app.non-prod.ssmusor.ro'
      )
    ).toEqual([]);
  });
});

describe('planning the payment methods', () => {
  const configuration = {
    id: 'pmc_1',
    isDefault: true,
    methods: [
      { type: 'card', on: true, available: true },
      { type: 'apple_pay', on: true, available: true },
      { type: 'google_pay', on: true, available: true },
      { type: 'revolut_pay', on: false, available: false },
      { type: 'klarna', on: true, available: true },
      { type: 'satispay', on: false, available: false },
    ],
  };

  it('turns Revolut Pay on and what Stripe turned on unasked off, in the default configuration', () => {
    expect(planPaymentMethods([configuration])).toEqual({
      actions: [
        { kind: 'set_payment_methods', id: 'pmc_1', turnOn: ['revolut_pay'], turnOff: ['klarna'] },
      ],
      warnings: [],
    });
  });

  it('leaves a matching configuration alone', () => {
    const matching = {
      ...configuration,
      methods: configuration.methods.map((method) => ({
        ...method,
        on: method.type !== 'klarna' && method.type !== 'satispay',
        available: method.type !== 'satispay',
      })),
    };
    expect(planPaymentMethods([matching])).toEqual({ actions: [], warnings: [] });
  });

  it('warns when a method is on but Stripe has not activated it', () => {
    const waiting = {
      ...configuration,
      methods: [
        { type: 'card', on: true, available: true },
        { type: 'apple_pay', on: true, available: true },
        { type: 'google_pay', on: true, available: true },
        { type: 'revolut_pay', on: true, available: false },
      ],
    };
    const plan = planPaymentMethods([waiting]);
    expect(plan.actions).toEqual([]);
    expect(plan.warnings).toEqual([expect.stringContaining('revolut_pay is on but')]);
  });

  it('leaves out a method the configuration does not list, which Stripe would refuse', () => {
    const withoutRevolut = {
      ...configuration,
      methods: configuration.methods.filter((method) => method.type !== 'revolut_pay'),
    };
    const plan = planPaymentMethods([withoutRevolut]);
    expect(plan.actions).toEqual([
      { kind: 'set_payment_methods', id: 'pmc_1', turnOn: [], turnOff: ['klarna'] },
    ]);
    expect(plan.warnings).toEqual([expect.stringContaining('revolut_pay is not offered')]);
  });

  it('changes no configuration but the default', () => {
    const plan = planPaymentMethods([{ ...configuration, isDefault: false }]);
    expect(plan.actions).toEqual([]);
    expect(plan.warnings).toEqual([expect.stringContaining('no default payment method')]);
  });
});

describe('planning the webhook endpoint', () => {
  it('never creates the endpoint, and says how to', () => {
    const plan = planWebhook([], 'https://api.non-prod.ssmusor.ro', 'non-prod');
    expect(plan.actions).toEqual([]);
    expect(plan.blockers).toEqual([
      expect.stringContaining('gh secret set STRIPE_WEBHOOK_SECRET --env non-prod'),
    ]);
  });

  it('sets the events of the endpoint at the API URL', () => {
    expect(planWebhook([endpoint], 'https://api.non-prod.ssmusor.ro/', 'non-prod')).toEqual({
      actions: [{ kind: 'update_webhook', id: 'we_1', url: endpoint.url }],
      warnings: [],
      blockers: [],
    });
    const done = { ...endpoint, enabledEvents: [...webhookEvents].reverse() };
    expect(planWebhook([done], 'https://api.non-prod.ssmusor.ro', 'non-prod').actions).toEqual([]);
  });

  it('warns when the endpoint sends events in another API version', () => {
    const old = { ...endpoint, apiVersion: '2025-03-31.basil' };
    expect(planWebhook([old], 'https://api.non-prod.ssmusor.ro', 'non-prod').warnings).toEqual([
      expect.stringContaining('2025-03-31.basil'),
    ]);
  });
});

type Stored = Record<string, unknown> & { id: string };

function fakeStripe(
  options: {
    livemode?: boolean;
    webhooks?: Stored[];
    prices?: Stored[];
    products?: Stored[];
    portals?: Stored[];
    paymentMethodConfigurations?: Stored[];
  } = {}
) {
  const livemode = options.livemode ?? false;
  const collections: Record<string, Stored[]> = {
    '/v1/products': options.products ?? [],
    '/v1/prices': options.prices ?? [],
    '/v1/billing/meters': [],
    '/v1/tax_rates': [],
    '/v1/billing_portal/configurations': options.portals ?? [],
    '/v1/payment_method_domains': [],
    '/v1/payment_method_configurations': options.paymentMethodConfigurations ?? [],
    '/v1/webhook_endpoints': options.webhooks ?? [],
  };
  const writes: { method: string; path: string; body: URLSearchParams }[] = [];
  let next = 1;

  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    if (method === 'GET') {
      const activeOnly = url.pathname === '/v1/prices' || url.pathname === '/v1/products';
      const active = url.searchParams.get('active') ?? (activeOnly ? 'true' : null);
      const data = (collections[url.pathname] ?? []).filter(
        (item) =>
          active === null ||
          String((item as { active?: boolean | string }).active ?? true) === active
      );
      return json({ object: 'list', url: url.pathname, has_more: false, data });
    }
    const body = new URLSearchParams(String(init?.body ?? ''));
    writes.push({ method, path: url.pathname, body });
    const collection = collections[url.pathname];
    const created = {
      id: body.get('id') ?? `obj_${next++}`,
      livemode,
      ...Object.fromEntries(body),
    };
    collection?.push(created);
    return json(created);
  }) as typeof fetch;

  return { stripe: createStripe('sk_test_fake', fetchFn), writes, collections };
}

describe('a run against Stripe', () => {
  const webhook = {
    id: 'we_1',
    object: 'webhook_endpoint',
    livemode: false,
    url: 'https://api.non-prod.ssmusor.ro/billing/stripe-webhook',
    enabled_events: ['*'],
    status: 'enabled',
    api_version: stripeApiVersion,
  };
  const options = {
    apiUrl: 'https://api.non-prod.ssmusor.ro',
    appUrl: 'https://app.non-prod.ssmusor.ro',
    environment: 'non-prod' as const,
  };

  it('sets up an empty sandbox with the metered price on the new meter', async () => {
    const { stripe, writes, collections } = fakeStripe({ webhooks: [webhook] });
    const state = await readStripeState(stripe, 'non-prod');
    const plan = planSetup(state, options);
    await applyPlan(stripe, plan, state, () => {});

    const posted = (path: string) => writes.filter((write) => write.path === path);
    expect(posted('/v1/products')).toHaveLength(catalogueProducts.length);
    const meter = posted('/v1/billing/meters');
    expect(meter.map((write) => write.body.get('event_name'))).toEqual([
      'sms_overage',
      'credits_extra_blocks',
    ]);

    const prices = posted('/v1/prices');
    expect(prices).toHaveLength(cataloguePrices.length);
    const sms = prices.find((write) => write.body.get('lookup_key') === 'sms_overage_monthly_v2');
    expect(Object.fromEntries(sms!.body)).toMatchObject({
      product: 'ssm_usor_sms_overage',
      unit_amount: '10',
      'recurring[interval]': 'month',
      'recurring[usage_type]': 'metered',
      'recurring[meter]': collections['/v1/billing/meters']![0]!.id,
      tax_behavior: 'exclusive',
    });
    const credits = prices.find(
      (write) => write.body.get('lookup_key') === 'credits_extra_monthly_v2'
    );
    expect(Object.fromEntries(credits!.body)).toMatchObject({
      product: 'ssm_usor_credits_extra',
      unit_amount: '150',
      'recurring[interval]': 'month',
      'recurring[usage_type]': 'metered',
      'recurring[meter]': collections['/v1/billing/meters']![1]!.id,
    });
    const annual = prices.find(
      (write) => write.body.get('lookup_key') === 'profesional_1500_annual_v2'
    );
    expect(annual!.body.get('unit_amount')).toBe('148800');
    const start = prices.find((write) => write.body.get('lookup_key') === 'start_250_annual_v2');
    expect(start!.body.get('unit_amount')).toBe('38400');
    expect(start!.body.get('product')).toBe('ssm_usor_start');

    expect(Object.fromEntries(posted('/v1/tax_rates')[0]!.body)).toMatchObject({
      percentage: '21',
      inclusive: 'false',
      country: 'RO',
      display_name: 'TVA',
    });
    expect(Object.fromEntries(posted('/v1/billing_portal/configurations')[0]!.body)).toMatchObject({
      'features[payment_method_update][enabled]': 'true',
      'features[invoice_history][enabled]': 'false',
      'features[subscription_cancel][enabled]': 'false',
      'features[subscription_update][enabled]': 'false',
      'features[customer_update][enabled]': 'false',
    });
    expect(posted('/v1/payment_method_domains')[0]!.body.get('domain_name')).toBe(
      'app.non-prod.ssmusor.ro'
    );
    expect(
      [...posted('/v1/webhook_endpoints/we_1')[0]!.body.entries()]
        .filter(([key]) => key.startsWith('enabled_events'))
        .map(([, value]) => value)
    ).toEqual([...webhookEvents]);
  });

  it('reads archived prices too, so a lookup key held by one is not created again', async () => {
    const archived = {
      id: 'price_archived',
      object: 'price',
      livemode: false,
      active: false,
      lookup_key: 'member_annual_v1',
      product: 'ssm_usor_member',
      currency: 'eur',
      unit_amount: 15000,
      recurring: { interval: 'year', usage_type: 'licensed', meter: null },
    };
    const { stripe } = fakeStripe({ webhooks: [webhook], prices: [archived] });
    const state = await readStripeState(stripe, 'non-prod');

    expect(state.prices.map((price) => price.id)).toEqual(['price_archived']);
  });

  it('reads archived products too, so one is reactivated rather than created again', async () => {
    const archived = {
      id: 'ssm_usor_start',
      object: 'product',
      livemode: false,
      active: false,
      name: 'Start',
    };
    const { stripe } = fakeStripe({ webhooks: [webhook], products: [archived] });
    const state = await readStripeState(stripe, 'non-prod');

    expect(state.products).toEqual([{ id: 'ssm_usor_start', name: 'Start', active: false }]);
  });

  it('leaves out an inactive portal configuration, which the API ignores', async () => {
    const inactive = {
      id: 'bpc_old',
      object: 'billing_portal.configuration',
      livemode: false,
      active: false,
      is_default: false,
      metadata: { ssm_usor: 'portal' },
      features: {},
    };
    const { stripe } = fakeStripe({ webhooks: [webhook], portals: [inactive] });
    const state = await readStripeState(stripe, 'non-prod');

    expect(state.portals).toEqual([]);
  });

  it('turns the default payment methods to the offered ones', async () => {
    const setting = (value: 'on' | 'off', available = value === 'on') => ({
      available,
      display_preference: { overridable: null, preference: value, value },
    });
    const configuration = {
      id: 'pmc_1',
      object: 'payment_method_configuration',
      livemode: false,
      active: true,
      is_default: true,
      parent: null,
      name: 'Default',
      card: setting('on'),
      apple_pay: setting('on'),
      google_pay: setting('on'),
      revolut_pay: setting('off'),
      satispay: setting('on'),
    };
    const { stripe, writes } = fakeStripe({
      webhooks: [webhook],
      paymentMethodConfigurations: [configuration],
    });
    const state = await readStripeState(stripe, 'non-prod');
    await applyPlan(stripe, planSetup(state, options), state, () => {});

    const update = writes.find((write) => write.path === '/v1/payment_method_configurations/pmc_1');
    expect(Object.fromEntries(update!.body)).toEqual({
      'revolut_pay[display_preference][preference]': 'on',
      'satispay[display_preference][preference]': 'off',
    });
  });

  it('refuses live data on non-prod', async () => {
    const { stripe } = fakeStripe({ webhooks: [{ ...webhook, livemode: true }] });
    await expect(readStripeState(stripe, 'non-prod')).rejects.toThrow(/live data/);
  });
});
