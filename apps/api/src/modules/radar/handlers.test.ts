import {
  apiErrorResponseSchema,
  radarListResponseSchema,
  radarOfferResponseSchema,
  radarSettingsSchema,
} from '@ssm-usor/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ApiEnv } from '../../lib/env';
import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  testUser,
  type UpstreamCall,
  upstreamCalls,
} from '../../test/upstream';

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });

const clientRow = {
  id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  legal_name: 'BRUTĂRIA DE PE DEAL S.R.L.',
  cui: '14399840',
  vat_payer: false,
  caen_code: '1071',
  trade_register_number: null,
  county_code: 'SV',
  locality: 'Rădăuți',
  address_line: 'Str. Ștefan cel Mare nr. 12',
  legal_representative_name: null,
  declared_employee_count: null,
  current_employee_count: 0,
  stage: 'lead',
  contact_name: null,
  contact_email: 'comenzi@brutaria.example',
  contact_phone: '0230 561 204',
  promoted_at: null,
  created_at: '2026-12-06T10:00:00+00:00',
  updated_at: '2026-12-06T10:00:00+00:00',
  archived_at: null,
};

const radarOrganization = {
  cui: '14399840',
  name: 'BRUTĂRIA DE PE DEAL S.R.L.',
  caen_code: '1071',
  county_code: 'SV',
  locality: 'Rădăuți',
  address_line: 'Str. Ștefan cel Mare nr. 12',
  phone: '0230 561 204',
  email: 'comenzi@brutaria.example',
};

const resultItem = {
  cui: '14399840',
  name: 'BRUTĂRIA DE PE DEAL S.R.L.',
  legal_form: 'SRL',
  locality: 'Rădăuți',
  county_code: 'SV',
  address_line: null,
  lat: 47.8465,
  lon: 25.9132,
  position_precision: 'exact',
  phone: '0230 561 204',
  phone_source: 'overture',
  phone_shared: false,
  email: null,
  email_source: null,
  website: 'https://brutaria.example',
  website_source: 'onrc',
  latest_signal_on: '2026-12-03',
  newest_first_seen_at: '2026-12-04T08:00:00+00:00',
  distance_km: 34.56789,
  dismissed_at: null,
  existing: { client_id: clientRow.id, stage: 'lead' },
  updated_at: '2026-12-04T08:00:00+00:00',
  signals: [
    {
      kind: 'angajeaza',
      happened_on: '2026-12-03',
      strength: 2,
      facts: {
        occupation: 'brutar',
        openPositions: 2,
        workLocality: 'Rădăuți',
        workCountyCode: 'SV',
        offerId: 9100001,
        employees: 1,
        employeesYear: 2025,
        registeredOn: '2024-05-02',
        registeredCountyCode: 'BT',
      },
      source: 'anofm',
      source_url: 'https://mediere.anofm.ro/app/module/mediere/job/9100001',
    },
    {
      kind: 'crestere',
      happened_on: '2026-06-01',
      strength: 1,
      facts: { yearTo: 2025 },
      source: 'mf',
      source_url: null,
    },
  ],
};

const radarResult = {
  total: 1,
  points: [{ cui: '14399840', lat: 47.8465, lon: 25.9132, precision: 'exact', kind: 'angajeaza' }],
  items: [resultItem],
};

const settingsRow = {
  county_codes: ['SV', 'BT'],
  office_lat: 47.6514,
  office_lon: 26.2556,
  disabled_kinds: ['crestere'],
  last_visit_at: '2026-12-02T09:00:00+00:00',
};

type Handler = (call: UpstreamCall) => unknown;

function mockUpstream(
  handlers: Partial<
    Record<
      | 'membership'
      | 'offers'
      | 'settings'
      | 'saveSettings'
      | 'organization'
      | 'localities'
      | 'results'
      | 'dismissals'
      | 'radarOrganization'
      | 'holder'
      | 'insertClient',
      Handler
    >
  > = {}
) {
  mockSignedInUpstream({
    '/rest/v1/rpc/current_membership': (call) =>
      handlers.membership?.(call) ?? [membershipRow({ role: 'owner' })],
    '/rest/v1/rpc/current_organization_has_offers': (call) => handlers.offers?.(call) ?? true,
    'GET /rest/v1/radar_settings': (call) => handlers.settings?.(call) ?? [],
    'POST /rest/v1/radar_settings': (call) => handlers.saveSettings?.(call) ?? [],
    '/rest/v1/organizations': (call) =>
      handlers.organization?.(call) ?? [{ county_code: 'SV', locality: 'Mun. Suceava' }],
    '/rest/v1/radar_localities': (call) =>
      handlers.localities?.(call) ?? [{ name_key: 'suceava', lat: 47.6514, lon: 26.2556 }],
    '/rest/v1/rpc/radar_results': (call) => handlers.results?.(call) ?? radarResult,
    '/rest/v1/radar_dismissals': (call) =>
      handlers.dismissals?.(call) ?? new Response(null, { status: 204 }),
    '/rest/v1/radar_organizations': (call) =>
      handlers.radarOrganization?.(call) ?? [radarOrganization],
    'GET /rest/v1/clients': (call) => handlers.holder?.(call) ?? [],
    'POST /rest/v1/clients': (call) =>
      handlers.insertClient?.(call) ?? Response.json(clientRow, { status: 201 }),
  });
}

const request = (
  path: string,
  init: RequestInit = {},
  bindings: ApiEnv['Bindings'] = env,
  token: string | null = testAccessToken
) =>
  apiRequest(
    path,
    { ...init, token, headers: { 'Content-Type': 'application/json', ...init.headers } },
    bindings
  );

const put = (body: unknown) =>
  request('/radar/settings', { method: 'PUT', body: JSON.stringify(body) });

stubFetch();

afterEach(() => {
  vi.restoreAllMocks();
});

const routes: [string, string][] = [
  ['GET', '/radar'],
  ['GET', '/radar/settings'],
  ['PUT', '/radar/settings'],
  ['POST', '/radar/visit'],
  ['POST', '/radar/14399840/dismiss'],
  ['DELETE', '/radar/14399840/dismiss'],
  ['POST', '/radar/14399840/offer'],
];

describe('who reaches Radar', () => {
  it.each(routes)(
    'answers %s %s with 404 where the switch is off, before anything else',
    async (method, path) => {
      mockUpstream();
      for (const bindings of [
        { ...env, ENVIRONMENT: 'production' },
        { ...env, ENVIRONMENT: 'non-prod', RADAR_ENABLED: 'false' },
      ]) {
        const response = await request(path, { method }, bindings, null);
        expect(response.status).toBe(404);
      }
      expect(upstreamCalls()).toHaveLength(0);
    }
  );

  it('is on where the switch says so', async () => {
    mockUpstream();
    const response = await request(
      '/radar/settings',
      {},
      {
        ...env,
        ENVIRONMENT: 'non-prod',
        RADAR_ENABLED: 'true',
      }
    );
    expect(response.status).toBe(200);
  });

  it.each(routes)('refuses %s %s to a specialist', async (method, path) => {
    mockUpstream({ membership: () => [membershipRow({ role: 'specialist' })] });
    const response = await request(path, { method });
    expect(response.status).toBe(403);
    expect(callsTo('/rest/v1/rpc/radar_results')).toHaveLength(0);
  });

  it.each(routes)('refuses %s %s on a plan without offers', async (method, path) => {
    mockUpstream({ offers: () => false });
    const response = await request(path, { method });
    expect(response.status).toBe(403);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('radar_not_in_plan');
    expect(upstreamCalls().some((call) => call.secret)).toBe(false);
  });

  it.each(routes.filter(([method]) => method !== 'GET'))(
    'refuses %s %s to a read-only organization, except recording the visit',
    async (method, path) => {
      mockUpstream({ membership: () => [membershipRow({ role: 'owner', access: 'read_only' })] });
      const response = await request(path, { method });
      if (path === '/radar/visit') {
        expect(response.status).toBe(204);
        return;
      }
      expect(response.status).toBe(403);
      expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('read_only');
    }
  );

  it('lets a read-only organization read Radar', async () => {
    mockUpstream({ membership: () => [membershipRow({ role: 'owner', access: 'read_only' })] });
    expect((await request('/radar')).status).toBe(200);
  });
});

describe('GET /radar', () => {
  it('lists the zone saved, without the kinds turned off, with the secret key', async () => {
    mockUpstream({ settings: () => [settingsRow] });
    const response = await request(
      '/radar?q=Brut%C4%83ria%20RO14399840&maxKm=50&page=2&pageSize=10'
    );
    expect(response.status).toBe(200);
    const [call] = callsTo('/rest/v1/rpc/radar_results');
    expect(call!.secret).toBe(true);
    expect(call!.body).toEqual({
      p_organization_id: testOrganizationId,
      p_county_codes: ['SV', 'BT'],
      p_kinds: ['angajeaza', 'firma_noua', 'achizitie'],
      p_terms: ['brutaria', '14399840'],
      p_dismissed: false,
      p_offset: 10,
      p_limit: 10,
      p_office_lat: 47.6514,
      p_office_lon: 26.2556,
      p_max_km: 50,
    });
  });

  it('answers the page, the points, the zone and what is new since the last visit', async () => {
    mockUpstream({ settings: () => [settingsRow] });
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(body).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 25,
      points: radarResult.points,
      settings: {
        countyCodes: ['SV', 'BT'],
        office: { lat: 47.6514, lon: 26.2556 },
        disabledKinds: ['crestere'],
      },
      newSince: '2026-12-02T09:00:00.000Z',
    });
    expect(body.items[0]).toEqual({
      cui: '14399840',
      name: 'BRUTĂRIA DE PE DEAL S.R.L.',
      legalForm: 'SRL',
      locality: 'Rădăuți',
      countyCode: 'SV',
      addressLine: null,
      position: { lat: 47.8465, lon: 25.9132, precision: 'exact' },
      distanceKm: 34.6,
      contacts: {
        phone: '0230 561 204',
        phoneSource: 'overture',
        phoneShared: false,
        email: null,
        emailSource: null,
        website: 'https://brutaria.example',
        websiteSource: 'onrc',
      },
      signals: [
        {
          kind: 'angajeaza',
          happenedOn: '2026-12-03',
          strength: 2,
          facts: {
            occupation: 'brutar',
            openPositions: 2,
            workLocality: 'Rădăuți',
            workCountyCode: 'SV',
            offerId: 9100001,
            employees: 1,
            employeesYear: 2025,
            registeredOn: '2024-05-02',
            registeredCountyCode: 'BT',
          },
          source: 'anofm',
          sourceUrl: 'https://mediere.anofm.ro/app/module/mediere/job/9100001',
        },
      ],
      latestSignalOn: '2026-12-03',
      isNew: true,
      existing: { stage: 'lead', clientId: clientRow.id },
      dismissedAt: null,
    });
  });

  it('counts what is new from the `since` the page sends instead of the last visit', async () => {
    mockUpstream({ settings: () => [{ ...settingsRow, last_visit_at: '2026-12-06T09:00:00Z' }] });
    const body = radarListResponseSchema.parse(
      await (await request('/radar?since=2026-12-01T08:00:00%2B02:00&page=2')).json()
    );
    expect(body.newSince).toBe('2026-12-01T06:00:00.000Z');
    expect(body.items[0]!.isNew).toBe(true);
  });

  it('reads a job offer without what the import looks up about the employer', async () => {
    const [hiring] = resultItem.signals;
    const facts = {
      occupation: 'brutar',
      openPositions: 2,
      workLocality: 'Rădăuți',
      workCountyCode: 'SV',
      offerId: 9100001,
    };
    mockUpstream({
      results: () => ({
        ...radarResult,
        items: [{ ...resultItem, signals: [{ ...hiring, strength: 1, facts }] }],
      }),
    });
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(body.items[0]!.signals[0]).toMatchObject({ strength: 1, facts });
  });

  it('links only web addresses', async () => {
    mockUpstream({
      results: () => ({
        ...radarResult,
        items: [
          {
            ...resultItem,
            website: 'javascript:alert(1)',
            signals: [{ ...resultItem.signals[0], source_url: 'data:text/html,x' }],
          },
          { ...resultItem, cui: '22', website: 'www.brutaria.example' },
        ],
      }),
    });
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    for (const item of body.items) {
      expect(item.contacts).toMatchObject({ website: null, websiteSource: null });
    }
    expect(body.items[0]!.signals[0]!.sourceUrl).toBeNull();
  });

  it('leaves out a signal whose facts it cannot read, and marks nothing new on the first visit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockUpstream();
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(body.items[0]!.signals.map((signal) => signal.kind)).toEqual(['angajeaza']);
    expect(body.items[0]!.isNew).toBe(false);
    expect(body.newSince).toBeNull();
  });

  it("takes the organization's county and its locality's centre until a zone is saved", async () => {
    mockUpstream();
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(body.settings).toEqual({
      countyCodes: ['SV'],
      office: { lat: 47.6514, lon: 26.2556 },
      disabledKinds: [],
    });
    const [localities] = callsTo('/rest/v1/radar_localities');
    expect(localities!.secret).toBe(true);
    expect(localities!.url.searchParams.get('county_code')).toBe('eq.SV');
    expect(localities!.url.searchParams.get('name_key')).toBe('in.(mun suceava,suceava)');
  });

  it.each([
    ['B', 'Sector 3 Mun. București', 'bucuresti'],
    ['SV', 'Sat Ilișești Com. Ilișești', 'ilisesti'],
    ['SV', 'Sat Ilișești, Comuna Ilișești', 'ilisesti'],
  ])('finds an office in %s written as %s', async (county, locality, name) => {
    mockUpstream({
      organization: () => [{ county_code: county, locality }],
      localities: (call) =>
        call.url.searchParams.get('name_key')?.includes(name)
          ? [{ name_key: name, lat: 47, lon: 26 }]
          : [],
    });
    const body = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(body.settings.office).toEqual({ lat: 47, lon: 26 });
  });

  it('measures no distance without an office', async () => {
    mockUpstream({ settings: () => [{ ...settingsRow, office_lat: null, office_lon: null }] });
    await request('/radar?maxKm=20&kinds=angajeaza,crestere&dismissed=true');
    expect(callsTo('/rest/v1/rpc/radar_results')[0]!.body).toMatchObject({
      p_kinds: ['angajeaza'],
      p_dismissed: true,
    });
    expect(callsTo('/rest/v1/rpc/radar_results')[0]!.body).not.toHaveProperty('p_max_km');
    expect(callsTo('/rest/v1/rpc/radar_results')[0]!.body).not.toHaveProperty('p_office_lat');
  });

  it('lists nothing for an organization without a county or with every kind asked for off', async () => {
    mockUpstream({ organization: () => [{ county_code: null, locality: null }] });
    const empty = radarListResponseSchema.parse(await (await request('/radar')).json());
    expect(empty).toMatchObject({ items: [], total: 0, points: [] });
    expect(empty.settings.countyCodes).toEqual([]);

    mockUpstream({ settings: () => [settingsRow] });
    const off = radarListResponseSchema.parse(
      await (await request('/radar?kinds=crestere')).json()
    );
    expect(off.total).toBe(0);
    expect(callsTo('/rest/v1/rpc/radar_results')).toHaveLength(0);
  });

  it.each([
    '?kinds=licitatie',
    '?maxKm=5',
    '?maxKm=101',
    '?dismissed=yes',
    '?pageSize=101',
    '?page=10001',
    '?since=2026-12-01',
  ])('rejects %s', async (query) => {
    mockUpstream();
    expect((await request(`/radar${query}`)).status).toBe(400);
  });
});

describe('the zone', () => {
  it('answers the saved zone', async () => {
    mockUpstream({ settings: () => [settingsRow] });
    const response = await request('/radar/settings');
    expect(radarSettingsSchema.parse(await response.json())).toEqual({
      countyCodes: ['SV', 'BT'],
      office: { lat: 47.6514, lon: 26.2556 },
      disabledKinds: ['crestere'],
    });
  });

  it("keeps following the organization's county and locality after a visit", async () => {
    mockUpstream({
      settings: () => [{ ...settingsRow, county_codes: null, office_lat: null, office_lon: null }],
    });
    const response = await request('/radar/settings');
    expect(radarSettingsSchema.parse(await response.json())).toEqual({
      countyCodes: ['SV'],
      office: { lat: 47.6514, lon: 26.2556 },
      disabledKinds: ['crestere'],
    });
  });

  it('leaves the office out where Radar does not know the locality', async () => {
    mockUpstream({ localities: () => [] });
    const response = await request('/radar/settings');
    expect(radarSettingsSchema.parse(await response.json()).office).toBeNull();
  });

  it('saves a zone with who saved it', async () => {
    mockUpstream({
      saveSettings: () => [{ ...settingsRow, county_codes: ['SV'], disabled_kinds: [] }],
    });
    const response = await put({
      countyCodes: ['SV'],
      office: { lat: 47.6514, lon: 26.2556 },
      disabledKinds: [],
    });
    expect(response.status).toBe(200);
    expect(radarSettingsSchema.parse(await response.json()).countyCodes).toEqual(['SV']);
    expect(callsTo('/rest/v1/radar_settings', 'POST')[0]!.body).toEqual({
      organization_id: testOrganizationId,
      county_codes: ['SV'],
      office_lat: 47.6514,
      office_lon: 26.2556,
      disabled_kinds: [],
      updated_by: testUser.id,
    });
  });

  it('saves a zone without an office', async () => {
    mockUpstream({ saveSettings: () => [{ ...settingsRow, office_lat: null, office_lon: null }] });
    const response = await put({ countyCodes: ['SV'], office: null, disabledKinds: ['crestere'] });
    expect(radarSettingsSchema.parse(await response.json()).office).toBeNull();
    expect(callsTo('/rest/v1/radar_settings', 'POST')[0]!.body).toMatchObject({
      office_lat: null,
      office_lon: null,
    });
  });

  it.each([
    { countyCodes: [], office: null, disabledKinds: [] },
    { countyCodes: ['SV', 'SV'], office: null, disabledKinds: [] },
    { countyCodes: ['XX'], office: null, disabledKinds: [] },
    { countyCodes: ['SV'], office: { lat: 95, lon: 26 }, disabledKinds: [] },
    { countyCodes: ['SV'], office: null, disabledKinds: ['licitatie'] },
  ])('rejects %j', async (body) => {
    mockUpstream();
    expect((await put(body)).status).toBe(400);
    expect(callsTo('/rest/v1/radar_settings', 'POST')).toHaveLength(0);
  });
});

describe('POST /radar/visit', () => {
  it('records only when the visit was, leaving the zone as it is', async () => {
    mockUpstream();
    expect((await request('/radar/visit', { method: 'POST' })).status).toBe(204);
    const [call] = callsTo('/rest/v1/radar_settings', 'POST');
    expect(call!.body).toEqual({
      organization_id: testOrganizationId,
      last_visit_at: expect.any(String),
    });
    expect(call!.headers.get('Prefer')).toContain('resolution=merge-duplicates');
    expect(callsTo('/rest/v1/organizations')).toHaveLength(0);
  });
});

describe('ignoring an organisation', () => {
  it('ignores it once, with who did', async () => {
    mockUpstream();
    expect((await request('/radar/14399840/dismiss', { method: 'POST' })).status).toBe(204);
    const [call] = callsTo('/rest/v1/radar_dismissals', 'POST');
    expect(call!.secret).toBe(false);
    expect(call!.body).toEqual({
      organization_id: testOrganizationId,
      cui: '14399840',
      dismissed_by: testUser.id,
    });
    expect(call!.headers.get('Prefer')).toContain('resolution=ignore-duplicates');
  });

  it('lists it again', async () => {
    mockUpstream();
    expect((await request('/radar/14399840/dismiss', { method: 'DELETE' })).status).toBe(204);
    const [call] = callsTo('/rest/v1/radar_dismissals', 'DELETE');
    expect(call!.url.searchParams.get('organization_id')).toBe(`eq.${testOrganizationId}`);
    expect(call!.url.searchParams.get('cui')).toBe('eq.14399840');
  });

  it('rejects a CUI that is not one', async () => {
    mockUpstream();
    expect((await request('/radar/RO1/dismiss', { method: 'POST' })).status).toBe(400);
  });
});

describe('POST /radar/{cui}/offer', () => {
  const offer = (cui = '14399840') => request(`/radar/${cui}/offer`, { method: 'POST' });

  it('creates a lead as POST /clients does, filled from Radar', async () => {
    mockUpstream();
    const response = await offer();
    expect(response.status).toBe(201);
    expect(radarOfferResponseSchema.parse(await response.json())).toEqual({
      clientId: clientRow.id,
    });
    expect(callsTo('/rest/v1/radar_organizations')[0]!.secret).toBe(true);
    const [insert] = callsTo('/rest/v1/clients', 'POST');
    expect(insert!.secret).toBe(false);
    expect(insert!.body).toEqual({
      organization_id: testOrganizationId,
      legal_name: 'BRUTĂRIA DE PE DEAL S.R.L.',
      cui: '14399840',
      vat_payer: false,
      caen_code: '1071',
      trade_register_number: null,
      county_code: 'SV',
      locality: 'Rădăuți',
      address_line: 'Str. Ștefan cel Mare nr. 12',
      legal_representative_name: null,
      legal_representative_role: null,
      declared_employee_count: null,
      contact_name: null,
      contact_email: 'comenzi@brutaria.example',
      contact_phone: '0230 561 204',
      stage: 'lead',
      created_by: testUser.id,
    });
  });

  it('copies a company mobile to an offer without assigning it to a person', async () => {
    mockUpstream({ radarOrganization: () => [{ ...radarOrganization, phone: '+40721000000' }] });
    expect((await offer()).status).toBe(201);
    expect(callsTo('/rest/v1/clients', 'POST')[0]!.body).toMatchObject({
      contact_name: null,
      contact_phone: '+40721000000',
    });
  });

  it('leaves empty a detail a lead does not take as it is', async () => {
    mockUpstream({
      radarOrganization: () => [
        {
          ...radarOrganization,
          name: `${'A'.repeat(210)} S.R.L.`,
          caen_code: null,
          phone: '+40 230 561 204 int. 1234',
          email: 'not an email',
          address_line: 'x'.repeat(300),
        },
      ],
    });
    expect((await offer()).status).toBe(201);
    expect(callsTo('/rest/v1/clients', 'POST')[0]!.body).toMatchObject({
      legal_name: 'A'.repeat(200),
      caen_code: null,
      contact_phone: null,
      contact_email: null,
      address_line: null,
    });
  });

  it.each([
    [{ stage: 'lead', archived_at: null }, 'cui_taken_by_lead'],
    [{ stage: 'client', archived_at: null }, 'cui_taken'],
    [{ stage: 'client', archived_at: '2026-11-01T10:00:00+00:00' }, 'cui_taken_by_archived'],
  ])('names the client or offer that already holds the CUI: %j', async (holder, reason) => {
    mockUpstream({ holder: () => [{ id: clientRow.id, ...holder }] });
    const response = await offer();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      reason,
      clientId: clientRow.id,
    });
    expect(callsTo('/rest/v1/clients', 'POST')).toHaveLength(0);
  });

  it('names it too when it was added meanwhile', async () => {
    let holders: unknown[] = [];
    mockUpstream({
      holder: () => holders,
      insertClient: () => {
        holders = [{ id: clientRow.id, stage: 'lead', archived_at: null }];
        return databaseError('23505', 'duplicate key value violates unique constraint', 409);
      },
    });
    const response = await offer();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json())).toMatchObject({
      reason: 'cui_taken_by_lead',
      clientId: clientRow.id,
    });
  });

  it('answers 404 for an organisation Radar does not know', async () => {
    mockUpstream({ radarOrganization: () => [] });
    expect((await offer('1590082')).status).toBe(404);
    expect(callsTo('/rest/v1/clients', 'POST')).toHaveLength(0);
  });
});
