import type { RadarItem, RadarListResponse, RadarSettings } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  bodiesOf,
  installFetchMock,
  mockApi as mockRoutes,
  requestsTo,
  type Route,
} from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

const leadId = '0d6f3c1e-8a2b-4c5d-9e7f-1a2b3c4d5e6f';

const settings: RadarSettings = {
  countyCodes: ['SV'],
  office: { lat: 47.6514, lon: 26.2556 },
  disabledKinds: [],
};

const item = (overrides: Partial<RadarItem> = {}): RadarItem => ({
  cui: '41760933',
  name: 'BRUTĂRIA BUCOVINEI SRL',
  legalForm: 'SRL',
  locality: 'Rădăuți',
  countyCode: 'SV',
  addressLine: 'Str. Ștefan cel Mare 12',
  position: { lat: 47.8442, lon: 25.9192, precision: 'exact' },
  distanceKm: 31,
  contacts: {
    phone: '0230 512 345',
    phoneSource: 'anaf',
    phoneShared: false,
    email: 'office@brutaria-bucovinei.ro',
    emailSource: 'overture',
    website: null,
    websiteSource: null,
  },
  signals: [
    {
      kind: 'angajeaza',
      happenedOn: '2026-11-28',
      strength: 1,
      source: 'anofm',
      sourceUrl: 'https://mediere.anofm.ro/app/module/mediere/jobs/123',
      facts: {
        occupation: 'brutar',
        openPositions: 3,
        workLocality: 'Rădăuți',
        workCountyCode: 'SV',
        offerId: 123,
      },
    },
  ],
  latestSignalOn: '2026-11-28',
  isNew: true,
  existing: null,
  dismissedAt: null,
  ...overrides,
});

const quiet = item({
  cui: '50112233',
  name: 'TÂMPLĂRIA NORDULUI SRL',
  locality: 'Suceava',
  position: null,
  distanceKm: null,
  contacts: {
    phone: '0230 520 315',
    phoneSource: 'anaf',
    phoneShared: false,
    email: null,
    emailSource: null,
    website: null,
    websiteSource: null,
  },
  signals: [
    {
      kind: 'crestere',
      happenedOn: '2026-07-01',
      strength: 1,
      source: 'mf',
      sourceUrl: null,
      facts: { yearFrom: 2024, employeesFrom: 2, yearTo: 2025, employeesTo: 7 },
    },
  ],
  latestSignalOn: '2026-07-01',
  isNew: false,
});

const listOf = (
  items: RadarItem[],
  overrides: Partial<RadarListResponse> = {}
): RadarListResponse => ({
  items,
  page: 1,
  pageSize: 25,
  total: items.length,
  points: items.flatMap((each) =>
    each.position
      ? [
          {
            cui: each.cui,
            lat: each.position.lat,
            lon: each.position.lon,
            precision: each.position.precision,
            kind: each.signals[0]!.kind,
          },
        ]
      : []
  ),
  settings,
  newSince: '2026-11-20T08:00:00+00:00',
  ...overrides,
});

function mockApi({
  role = 'owner',
  radar = true,
  list = () => Response.json(listOf([item(), quiet])),
  routes = {},
}: {
  role?: 'owner' | 'specialist';
  radar?: boolean;
  list?: Route;
  routes?: Record<string, Route>;
} = {}) {
  const me = meRecord({
    membership: { ...meResponse.membership, role },
    features: { offers: true, radar },
  });
  mockRoutes(
    (init, url) => {
      const method = init?.method ?? 'GET';
      const own = routes[`${method} ${url.pathname}`];
      if (own) return own(init, url);
      if (url.pathname === '/radar' && method === 'GET') return list(init, url);
      if (url.pathname === '/radar/visit' && method === 'POST') {
        return new Response(null, { status: 204 });
      }
      if (url.pathname === '/radar/settings' && method === 'PUT') {
        return Response.json(JSON.parse(String(init?.body)));
      }
      if (url.pathname.endsWith('/dismiss')) return new Response(null, { status: 204 });
    },
    { me }
  );
}

const mount = (path = '/radar') => mountApp(authFixture(makeSession()).client, path);

const rowOf = async (name: string) => {
  const rows = await screen.findAllByTestId('radar-row');
  const row = rows.find((each) =>
    within(each)
      .getByTestId('radar-row-name')
      .textContent?.toLocaleUpperCase('ro')
      .includes(name.toLocaleUpperCase('ro'))
  );
  if (!row) throw new Error(`No row for ${name}`);
  return row;
};

afterEach(() => {
  vi.restoreAllMocks();
});

installFetchMock();

describe('Radar', () => {
  it('filters for new firms in one click and keeps the distance when toggled', async () => {
    const user = userEvent.setup();
    mockApi();
    mount('/radar?km=30&page=2');
    const toggle = await screen.findByRole('button', { name: 'Firme noi' });
    await user.click(toggle);
    await waitFor(() => expect(toggle.getAttribute('aria-pressed')).toBe('true'));
    const params = () => new URL(String(requestsTo('/radar').at(-1)![0])).searchParams;
    await waitFor(() => expect(params().get('kinds')).toBe('firma_noua'));
    expect(params().get('maxKm')).toBe('30');
    expect(params().get('page')).toBe('1');
    await user.click(toggle);
    await waitFor(() => expect(params().has('kinds')).toBe(false));
    expect(params().get('maxKm')).toBe('30');
  });

  it('keeps the registration first and offers a company search when contacts are missing', async () => {
    const firm = item({
      name: 'NORD & SUD SRL',
      position: { lat: 47.6514, lon: 26.2556, precision: 'locality' },
      distanceKm: 0,
      contacts: { ...quiet.contacts, phone: null, phoneSource: null },
      signals: [
        {
          kind: 'firma_noua',
          strength: 1,
          source: 'onrc',
          sourceUrl: null,
          happenedOn: '2026-11-03',
          facts: { registeredOn: '2026-11-03', caenCode: '1071' },
        },
        { ...item().signals[0]!, strength: 2 },
      ],
    });
    mockApi({ list: () => Response.json(listOf([firm])) });
    mount();
    const row = await rowOf(firm.name);
    expect(within(row).getByTestId('radar-row-sentence').textContent).toMatch(/^Fabricarea pâinii/);
    expect(row.textContent).toContain('Înregistrată pe 3 nov. 2026 la ONRC');
    expect(row.textContent?.match(/3 nov. 2026/g)).toHaveLength(1);
    expect(row.textContent).toContain('Încă un semnal');
    expect(within(row).getByTestId('radar-row-locate').textContent).toBe('Rădăuți');
    expect(row.textContent).toContain('Poziție aproximativă');
    expect(row.textContent).toContain('Nu am găsit telefon sau e-mail');
    const search = within(row).getByRole('link', { name: 'Caută firma pe Google' });
    expect(new URL(search.getAttribute('href')!).searchParams.get('q')).toBe(
      'NORD & SUD SRL 41760933 Rădăuți contact'
    );
    expect(within(row).queryByTestId('radar-row-phone')).toBeNull();
  });

  it('keeps the registration date when the activity is unknown', async () => {
    const firm = item({
      signals: [
        {
          kind: 'firma_noua',
          strength: 1,
          source: 'onrc',
          sourceUrl: null,
          happenedOn: '2026-11-03',
          facts: { registeredOn: '2026-11-03', caenCode: null },
        },
      ],
    });
    mockApi({ list: () => Response.json(listOf([firm])) });
    mount();
    const row = await rowOf(firm.name);
    expect(within(row).queryByTestId('radar-row-sentence')).toBeNull();
    expect(row.textContent).toContain('Înregistrată pe 3 nov. 2026 la ONRC');
  });

  it('shows only available contacts and keeps search beside an email and a website', async () => {
    const firm = item({
      contacts: {
        ...item().contacts,
        phone: null,
        phoneSource: null,
        website: 'https://brutaria.example',
        websiteSource: 'onrc',
      },
    });
    mockApi({ list: () => Response.json(listOf([firm])) });
    mount();
    const row = await rowOf(firm.name);
    expect(within(row).getByTestId('radar-row-website').getAttribute('href')).toBe(
      'https://brutaria.example/'
    );
    expect(within(row).getByTestId('radar-row-email').hasAttribute('data-replay-mask')).toBe(true);
    expect(within(row).queryByTestId('radar-row-phone')).toBeNull();
    expect(row.textContent).not.toContain('Telefon —');
    expect(row.textContent).not.toContain('Nu am găsit');
    expect(within(row).getByRole('link', { name: 'Caută firma pe Google' })).toBeTruthy();
  });

  it('attributes the mobile to ANAF and keeps the full number in the call link', async () => {
    const firm = item({ contacts: { ...quiet.contacts, phone: '+40721000000' } });
    mockApi({ list: () => Response.json(listOf([firm])) });
    mount();
    const row = await rowOf(firm.name);
    expect(row.textContent).toContain('Telefon declarat la ANAF');
    expect(row.textContent).toContain('0721 000 000');
    expect(within(row).getByTestId('radar-row-phone').getAttribute('href')).toBe(
      'tel:+40721000000'
    );
    expect(row.textContent).not.toContain('Mai multe firme folosesc numărul');
  });

  it('flags a shared number without removing its call link', async () => {
    const firm = item({
      contacts: { ...quiet.contacts, phoneSource: 'overture', phoneShared: true },
    });
    mockApi({ list: () => Response.json(listOf([firm])) });
    mount();
    const row = await rowOf(firm.name);
    expect(row.textContent).toContain('Mai multe firme folosesc numărul');
    expect(row.textContent).not.toContain('Telefon declarat la ANAF');
    expect(within(row).getByTestId('radar-row-phone').getAttribute('href')).toBe('tel:0230520315');
  });

  it('lists each organization with its signal, where it comes from and its contacts', async () => {
    mockApi();
    mount();

    const row = await rowOf('BRUTĂRIA BUCOVINEI SRL');
    expect(within(row).getByTestId('radar-row-sentence').textContent).toBe(
      'Are 3 locuri de muncă libere pentru brutar, în Rădăuți.'
    );
    expect(within(row).getByTestId('radar-row-new').textContent).toBe('Nou de la ultima vizită');
    expect(within(row).getByTestId('radar-row-name').textContent).toBe('Brutăria Bucovinei SRL');
    const google = within(row).getByRole('link', { name: 'Caută firma pe Google' });
    expect(new URL(google.getAttribute('href')!).searchParams.get('q')).toBe(
      'BRUTĂRIA BUCOVINEI SRL 41760933 Rădăuți contact'
    );
    expect(google.getAttribute('rel')).toBe('noopener noreferrer');
    expect(google.getAttribute('target')).toBe('_blank');
    expect(within(row).getByTestId('radar-row-locate').textContent).toBe('Rădăuți, 31 km');
    expect(within(row).getByTestId('radar-row-phone').hasAttribute('data-replay-mask')).toBe(true);
    expect(row.textContent).toContain('Angajează');
    expect(row.textContent).toContain('31 km');
    expect(within(row).getByRole('link', { name: /ANOFM/ }).getAttribute('href')).toBe(
      'https://mediere.anofm.ro/app/module/mediere/jobs/123'
    );
    expect(within(row).getByTestId('radar-row-phone').getAttribute('href')).toBe('tel:0230512345');
    expect(within(row).getByTestId('radar-row-email').getAttribute('href')).toBe(
      'mailto:office@brutaria-bucovinei.ro'
    );
    expect(within(row).queryByTestId('radar-row-website-missing')).toBeNull();
    expect(within(row).queryByTestId('radar-row-website')).toBeNull();

    const other = await rowOf('TÂMPLĂRIA NORDULUI SRL');
    expect(within(other).queryByTestId('radar-row-new')).toBeNull();
    expect(within(other).getByTestId('radar-row-phone').getAttribute('href')).toBe(
      'tel:0230520315'
    );
    expect(within(other).queryByTestId('radar-row-email')).toBeNull();
    expect(other.textContent).not.toContain('E-mail —');
    expect(within(other).getByRole('link', { name: 'Caută firma pe Google' })).toBeTruthy();
    expect(other.textContent).toContain('Suceava, distanță necunoscută');
    expect(within(other).queryByTestId('radar-row-locate')).toBeNull();

    const consent = screen.getByTestId('radar-consent');
    expect(consent.textContent).toBe(
      'Ofertele prin e-mail sau SMS cer acordul prealabil al organizației (Legea 506/2004, art. 12).'
    );
    expect(screen.getAllByTestId('radar-consent')).toHaveLength(1);
    expect(screen.getByTestId('radar-count').textContent).toBe('2 organizații');
    expect(await screen.findByTestId('nav-radar')).toBeTruthy();
  });

  it('is not there for a specialist', async () => {
    mockApi({ role: 'specialist' });
    mount();
    await screen.findByTestId('not-found-page');
    expect(screen.queryByTestId('nav-radar')).toBeNull();
    expect(requestsTo('/radar')).toHaveLength(0);
  });

  it('is not there for an owner without the Radar switch', async () => {
    mockApi({ radar: false });
    mount();
    await screen.findByTestId('not-found-page');
    expect(screen.queryByTestId('nav-radar')).toBeNull();
    expect(requestsTo('/radar')).toHaveLength(0);
  });

  it('adds an organization to Oferte and links to the new offer', async () => {
    mockApi({
      routes: {
        'POST /radar/41760933/offer': () => Response.json({ clientId: leadId }, { status: 201 }),
      },
    });
    mount();
    const user = userEvent.setup();

    const row = await rowOf('BRUTĂRIA BUCOVINEI SRL');
    await user.click(within(row).getByTestId('radar-row-add'));

    await waitFor(() => expect(requestsTo('/radar/41760933/offer', 'POST')).toHaveLength(1));
    const added = await rowOf('BRUTĂRIA BUCOVINEI SRL');
    expect((await within(added).findByTestId('radar-row-existing')).textContent).toContain(
      'În Oferte'
    );
    expect(within(added).getByTestId('radar-row-open').getAttribute('href')).toBe(
      `/oferte/${leadId}`
    );
    expect(within(added).queryByTestId('radar-row-add')).toBeNull();
  });

  it('shows the offer another owner already made, and says when the organization is archived', async () => {
    mockApi({
      routes: {
        'POST /radar/41760933/offer': () =>
          Response.json(
            {
              error: 'conflict',
              message: 'Taken.',
              reason: 'cui_taken_by_lead',
              clientId: leadId,
            },
            { status: 409 }
          ),
        'POST /radar/50112233/offer': () =>
          Response.json(
            {
              error: 'conflict',
              message: 'Archived.',
              reason: 'cui_taken_by_archived',
              clientId: leadId,
            },
            { status: 409 }
          ),
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await rowOf('BRUTĂRIA')).getByTestId('radar-row-add'));
    expect(
      within(await rowOf('BRUTĂRIA'))
        .getByTestId('radar-row-open')
        .getAttribute('href')
    ).toBe(`/oferte/${leadId}`);

    await user.click(within(await rowOf('TÂMPLĂRIA')).getByTestId('radar-row-add'));
    expect(
      await within(await rowOf('TÂMPLĂRIA')).findByText(
        'Organizația este deja la tine, arhivată. O găsești printre clienții sau ofertele arhivate.'
      )
    ).toBeTruthy();
  });

  it('says when an organization cannot become an offer as Radar holds it, and lets the row be tried again', async () => {
    mockApi({
      routes: {
        'POST /radar/41760933/offer': () =>
          Response.json(
            { error: 'unprocessable', message: 'Does not fit an offer.' },
            { status: 422 }
          ),
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await rowOf('BRUTĂRIA')).getByTestId('radar-row-add'));
    expect(
      await screen.findByText(
        'Numele sau CUI-ul organizației, așa cum apar în sursele publice, nu se pot folosi pentru o ofertă. Adaug-o din Oferte, cu datele ei corecte.'
      )
    ).toBeTruthy();
    const add = within(await rowOf('BRUTĂRIA')).getByTestId('radar-row-add');
    expect(add.textContent).toBe('Adaugă la Oferte');
    expect((add as HTMLButtonElement).disabled).toBe(false);
    expect(within(await rowOf('BRUTĂRIA')).queryByRole('alert')).toBeNull();
  });

  it('keeps what is new fixed for the visit, and starts again after leaving', async () => {
    const newSince = '2026-11-20T08:00:00+00:00';
    mockApi({
      list: (_init, url) =>
        Response.json(
          listOf([item(), quiet], {
            total: 60,
            newSince: url.searchParams.get('since') ?? newSince,
          })
        ),
    });
    mount();
    const user = userEvent.setup();
    const sinceOf = (index: number) =>
      new URL(String(requestsTo('/radar').at(index)![0])).searchParams.get('since');

    await rowOf('BRUTĂRIA');
    expect(sinceOf(0)).toBeNull();
    expect(requestsTo('/radar')).toHaveLength(1);

    await user.click(await screen.findByTestId('pager-next'));
    await waitFor(() => expect(requestsTo('/radar').length).toBeGreaterThan(1));
    expect(sinceOf(-1)).toBe(newSince);

    const read = requestsTo('/radar').length;
    await user.click(within(await rowOf('BRUTĂRIA')).getByTestId('radar-row-ignore'));
    await waitFor(() => expect(requestsTo('/radar').length).toBeGreaterThan(read));
    for (const index of [...Array(requestsTo('/radar').length).keys()].slice(1)) {
      expect(sinceOf(index)).toBe(newSince);
    }

    await user.click(await screen.findByTestId('nav-dashboard'));
    await waitFor(() => expect(requestsTo('/radar/visit', 'POST')).toHaveLength(1));
    const left = requestsTo('/radar').length;
    await user.click(await screen.findByTestId('nav-radar'));
    await rowOf('BRUTĂRIA');
    expect(sinceOf(left)).toBeNull();
  });

  it('shows an organization that is already a client with a link to it', async () => {
    mockApi({
      list: () =>
        Response.json(listOf([item({ existing: { stage: 'client', clientId: leadId } })])),
    });
    mount();

    const row = await rowOf('BRUTĂRIA');
    expect(within(row).getByTestId('radar-row-existing').textContent).toContain(
      'Este clientul tău'
    );
    expect(within(row).getByTestId('radar-row-open').getAttribute('href')).toBe(
      `/clienti/${leadId}`
    );
  });

  it('ignores an organization and brings it back from the toast', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    const row = await rowOf('BRUTĂRIA');
    const read = requestsTo('/radar').length;
    await user.click(within(row).getByTestId('radar-row-ignore'));
    await waitFor(() => expect(requestsTo('/radar/41760933/dismiss', 'POST')).toHaveLength(1));
    expect(await screen.findByText('Organizația a fost ignorată.')).toBeTruthy();
    expect(requestsTo('/radar').length).toBeGreaterThan(read);

    const ignored = requestsTo('/radar').length;
    await user.click(screen.getByRole('button', { name: 'Anulează' }));
    await waitFor(() => expect(requestsTo('/radar/41760933/dismiss', 'DELETE')).toHaveLength(1));
    await waitFor(() => expect(requestsTo('/radar').length).toBeGreaterThan(ignored));
  });

  it('lists the ignored organizations and brings one back', async () => {
    mockApi({
      list: (_init, url) =>
        Response.json(
          url.searchParams.get('dismissed') === 'true'
            ? listOf([item({ dismissedAt: '2026-12-01T09:00:00+00:00', isNew: false })])
            : listOf([quiet])
        ),
    });
    mount('/radar?tab=ignorate');
    const user = userEvent.setup();

    const row = await rowOf('BRUTĂRIA');
    expect(row.textContent).toContain('Ignorată la');
    expect(within(row).getByRole('link', { name: 'Caută firma pe Google' })).toBeTruthy();
    expect(within(row).queryByTestId('radar-row-add')).toBeNull();
    expect(screen.queryByTestId('radar-consent')).toBeNull();
    expect(screen.queryByTestId('radar-filters')).toBeNull();

    const read = requestsTo('/radar').length;
    await user.click(within(row).getByTestId('radar-row-restore'));
    await waitFor(() => expect(requestsTo('/radar/41760933/dismiss', 'DELETE')).toHaveLength(1));
    expect(await screen.findByText('Organizația este din nou în De văzut.')).toBeTruthy();
    expect(requestsTo('/radar').length).toBeGreaterThan(read);
  });

  it('records the visit when the page is left, not when it loads', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await rowOf('BRUTĂRIA');
    await user.click(screen.getByTestId('radar-tab-ignored'));
    await waitFor(() =>
      expect(
        requestsTo('/radar').some(
          ([input]) => new URL(String(input)).searchParams.get('dismissed') === 'true'
        )
      ).toBe(true)
    );
    await user.click(screen.getByTestId('radar-tab-seen'));
    await rowOf('BRUTĂRIA');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requestsTo('/radar/visit', 'POST')).toHaveLength(0);

    await user.click(await screen.findByTestId('nav-dashboard'));
    await waitFor(() => expect(requestsTo('/radar/visit', 'POST')).toHaveLength(1));

    const read = requestsTo('/radar').length;
    await user.click(await screen.findByTestId('nav-radar'));
    await rowOf('BRUTĂRIA');
    expect(requestsTo('/radar').length).toBeGreaterThan(read);
  });

  it('asks for the distance and kinds chosen in the address, and offers to clear filters that match nothing', async () => {
    mockApi({ list: () => Response.json(listOf([])) });
    mount('/radar?kinds=firma_noua&km=20');
    const user = userEvent.setup();

    expect((await screen.findByTestId('radar-empty-filtered')).textContent).toContain(
      'Nicio organizație nu se potrivește'
    );
    const asked = new URL(String(requestsTo('/radar')[0]![0]));
    expect(asked.searchParams.get('kinds')).toBe('firma_noua');
    expect(asked.searchParams.get('maxKm')).toBe('20');

    await user.click(screen.getByTestId('radar-empty-clear'));
    await waitFor(() => {
      const last = new URL(String(requestsTo('/radar').at(-1)![0]));
      expect(last.searchParams.has('kinds')).toBe(false);
      expect(last.searchParams.has('maxKm')).toBe(false);
    });
  });

  it('asks for a zone first, and saves it with the office kept', async () => {
    mockApi({
      list: () => Response.json(listOf([], { settings: { ...settings, countyCodes: [] } })),
    });
    mount();
    const user = userEvent.setup();

    const noZone = await screen.findByTestId('radar-no-zone');
    expect(noZone.textContent).toContain('Alege zona în care lucrezi.');
    expect(screen.queryByTestId('radar-table')).toBeNull();

    await user.click(within(noZone).getByTestId('radar-set-zone'));
    const dialog = await screen.findByTestId('radar-zone-dialog');
    await user.click(within(dialog).getByTestId('radar-zone-save'));
    expect(within(dialog).getByTestId('radar-zone-error').textContent).toBe(
      'Alege cel puțin un județ.'
    );

    await user.click(within(dialog).getByTestId('radar-zone-county'));
    await user.click(screen.getByTestId('radar-zone-county-search'));
    await user.paste('sucea');
    await user.click(await screen.findByRole('option', { name: /Suceava/ }));
    await user.click(within(dialog).getByTestId('radar-zone-kind-achizitie'));
    const read = requestsTo('/radar').length;
    await user.click(within(dialog).getByTestId('radar-zone-save'));

    await waitFor(() =>
      expect(bodiesOf('/radar/settings', 'PUT')).toEqual([
        { countyCodes: ['SV'], office: settings.office, disabledKinds: ['achizitie'] },
      ])
    );
    await waitFor(() => expect(screen.queryByTestId('radar-zone-dialog')).toBeNull());
    expect(requestsTo('/radar').length).toBeGreaterThan(read);
  });
});
