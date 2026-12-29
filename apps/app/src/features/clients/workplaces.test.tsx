import { readOnlyReason } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { ImportListResponse } from '@/api/generated/api';
import { readOnlyMessage } from '@/lib/api-errors';
import { bodiesOf as requests, installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, workplaceListItem } from '@/test/records';

const sampleClient = clientRecord();

const emptyDetails = {
  legalRepresentativeName: null,
  legalRepresentativeRole: null,
  periodicTrainingMinutes: null,
  administrativeTrainingIntervalMonths: null,
  workerTrainingIntervalMonths: null,
  trainingFirstMonth: null,
  trainingDayFrom: null,
  trainingDayTo: null,
};

const noFireData = {
  activity: null,
  kind: 'fixed_space',
  floorAreaM2: null,
  extinguisherNorm: null,
  assemblyPoint: null,
  combustibleMaterials: null,
  ignitionSources: null,
  fireRiskEquipment: null,
  specificMeasures: null,
};

const noSheetAnswers = {
  sanitaryFacilities: null,
  otherSanitaryFacilities: null,
  sufficientLighting: null,
  lightingKind: null,
  roomSizeVaries: false,
  roomLengthM: null,
  roomWidthM: null,
  roomHeightM: null,
};

const office = workplaceListItem({
  createdAt: '2026-09-18T10:00:00.000Z',
  updatedAt: '2026-09-18T10:00:00.000Z',
  currentEmployeeCount: 3,
});

const shop = {
  ...office,
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  name: 'Magazin Timișoara',
  isRegisteredOffice: false,
  officeHasActivity: true,
  countyCode: 'TM',
  locality: 'Timișoara',
  addressLine: 'Str. Goethe 2',
  currentEmployeeCount: 0,
};

const fireData = {
  activity: 'Gelaterie',
  kind: 'fixed_space',
  floorAreaM2: 60,
  extinguisherNorm: 'commercial_200',
  assemblyPoint: 'Parcarea din fața magazinului',
  combustibleMaterials: 'Ambalaje de carton',
  ignitionSources: 'De natură electrică',
  fireRiskEquipment: 'Vitrine frigorifice',
  specificMeasures: null,
};

const listPath = `/clients/${clientId}/workplaces`;

type Route = (init: RequestInit | undefined) => Response;

function mockApi({
  client = sampleClient,
  items = [office, shop] as unknown[],
  unassigned = 0,
  equipment = [] as unknown[],
  installations = [] as unknown[],
  create = ((init) =>
    Response.json(
      { workplace: { ...shop, ...JSON.parse(String(init?.body)) } },
      { status: 201 }
    )) as Route,
  update = ((init) =>
    Response.json({ workplace: { ...shop, ...JSON.parse(String(init?.body)) } })) as Route,
  archive = (() => new Response(null, { status: 204 })) as Route,
} = {}) {
  mockRoutes((init, { pathname, search }) => {
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client });
    if (`${pathname}${search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`) {
      return Response.json({ items: [] } satisfies ImportListResponse);
    }
    if (pathname === `/clients/${clientId}/owner-notes` && method === 'GET') {
      return Response.json({ notes: { body: '', updatedAt: null } });
    }
    if (pathname === `/clients/${clientId}/responsible-persons`)
      return Response.json({ items: [] });
    if (pathname === `/clients/${clientId}/document-details`) {
      return Response.json({ documentDetails: emptyDetails });
    }
    if (pathname === listPath) {
      return method === 'POST'
        ? create(init)
        : Response.json({ items, unassignedEmployeeCount: unassigned });
    }
    if (pathname === `/clients/${clientId}/fire-equipment`) {
      return Response.json({ items: equipment });
    }
    if (pathname === `/clients/${clientId}/fire-installations`) {
      return Response.json({ items: installations });
    }
    if (pathname === `${listPath}/${shop.id}` || pathname === `${listPath}/${office.id}`) {
      return method === 'DELETE' ? archive(init) : update(init);
    }
  });
}

const mount = () => mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii`);

async function openRowMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  const rows = await screen.findAllByTestId('workplace-row');
  const row = rows.find((item) => item.textContent?.includes(name))!;
  await user.click(within(row).getByTestId('workplace-actions'));
}

installFetchMock();

describe('client workplaces', () => {
  it('says when the client moved its registered office, and adopts the address in one click', async () => {
    mockApi({
      client: { ...sampleClient, countyCode: 'CJ', locality: 'Cluj-Napoca', addressLine: null },
    });
    mount();
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('workplace-row');
    expect(within(rows[0]!).getByTestId('workplace-address-drift').textContent).toContain(
      'În datele firmei: Calea Victoriei 122A, Cluj-Napoca, Cluj.'
    );
    expect(within(rows[1]!).queryByTestId('workplace-address-drift')).toBeNull();
    await user.click(within(rows[0]!).getByTestId('workplace-address-adopt'));
    await waitFor(() =>
      expect(requests(`${listPath}/${office.id}`, 'PUT')).toEqual([
        {
          name: 'Sediu social',
          isRegisteredOffice: true,
          officeHasActivity: true,
          countyCode: 'CJ',
          locality: 'Cluj-Napoca',
          addressLine: 'Calea Victoriei 122A',
          ...noFireData,
        },
      ])
    );
    expect(screen.queryByTestId('workplace-dialog')).toBeNull();
  });

  it('says the client is archived when a stale page adopts the address or archives a row', async () => {
    const archived = () =>
      Response.json(
        { error: 'conflict', message: 'Archived', reason: 'client_archived' },
        { status: 409 }
      );
    mockApi({
      client: { ...sampleClient, countyCode: 'CJ', locality: 'Cluj-Napoca', addressLine: null },
      update: archived,
      archive: archived,
    });
    mount();
    const user = userEvent.setup();

    const rows = await screen.findAllByTestId('workplace-row');
    await user.click(within(rows[0]!).getByTestId('workplace-address-adopt'));
    expect((await screen.findByTestId('workplaces-error')).textContent).toContain('arhivat');

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-archive'));
    await user.click(await screen.findByTestId('workplace-archive-confirm'));
    await waitFor(() => expect(requests(`${listPath}/${shop.id}`, 'DELETE')).toHaveLength(1));
    expect((await screen.findByTestId('workplaces-error')).textContent).toContain('arhivat');
  });

  it('lists the workplaces with their address and marks the registered office', async () => {
    mockApi();
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('Sediu social');
    expect(within(rows[0]!).getByText('Calea Victoriei 122A, București')).toBeTruthy();
    expect(rows[1]!.textContent).toContain('Str. Goethe 2, Timișoara, Timiș');
    expect(within(rows[1]!).queryByText('Sediu social')).toBeNull();
  });

  it('counts the current workers of each workplace and of none, each linked to the filtered list', async () => {
    mockApi({ unassigned: 2 });
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    const office = within(rows[0]!).getByTestId('workplace-employees');
    expect(office.textContent).toBe('3');
    expect(office.getAttribute('aria-label')).toBe('3 lucrători la Sediu social');
    expect(office.getAttribute('href')).toBe(
      `/clienti/${clientId}/angajati?workplace=7c9e6679-7425-40de-944b-e07fc1f90ae7`
    );
    expect(within(rows[1]!).getByTestId('workplace-employees').tagName).toBe('SPAN');
    const unassigned = screen.getByTestId('workplace-unassigned-row');
    expect(unassigned.textContent).toContain('Fără punct de lucru');
    expect(within(unassigned).queryByTestId('workplace-actions')).toBeNull();
    const link = within(unassigned).getByTestId('workplace-unassigned-link');
    expect(link.textContent).toBe('2');
    expect(link.getAttribute('aria-label')).toBe('2 lucrători fără punct de lucru');
    expect(link.getAttribute('href')).toBe(`/clienti/${clientId}/angajati?workplace=none`);
  });

  it('leaves out the row of workers without a workplace while there are none', async () => {
    mockApi();
    mount();

    await screen.findAllByTestId('workplace-row');
    expect(screen.queryByTestId('workplace-unassigned-row')).toBeNull();
  });

  it("sums up each workplace's fire-fighting means and their checks", async () => {
    const day = (offset: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    const unit = (workplaceId: string, nextServiceOn: string | null, kind = 'extinguisher') => ({
      workplaceId,
      kind,
      nextServiceOn,
    });
    const depot = { ...shop, id: '9f6d1c2b-3a4e-4f5a-8b6c-7d8e9f0a1b2c', name: 'Depozit' };
    const yard = { ...shop, id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', name: 'Curte' };
    mockApi({
      items: [office, shop, depot, yard],
      equipment: [
        unit(office.id, day(40)),
        unit(office.id, day(10)),
        unit(shop.id, day(-3)),
        unit(shop.id, day(30)),
        unit(depot.id, null, 'sand_box'),
      ],
      installations: [{ workplaceId: office.id, nextCheckOn: day(20) }],
    });
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    const [first, second, third, fourth] = rows.map((row) => within(row));
    expect(first!.getByTestId('workplace-means').textContent).toBe('3 mijloace');
    expect(first!.getByTestId('workplace-means-next').textContent).toBe(
      `verificare până la ${day(10).split('-').reverse().join('.')}`
    );
    expect(second!.getByTestId('workplace-means').textContent).toBe('2 mijloace');
    expect(second!.getByTestId('workplace-means-overdue').textContent).toBe(
      '1 cu verificarea depășită'
    );
    expect(third!.getByTestId('workplace-means').textContent).toBe('1 mijloc');
    expect(third!.getByTestId('workplace-no-extinguisher').textContent).toBe('Niciun stingător');
    expect(fourth!.queryByTestId('workplace-means')).toBeNull();
    expect(fourth!.getByTestId('workplace-no-extinguisher').textContent).toBe('Niciun stingător');
  });

  it('says when there are none', async () => {
    mockApi({ items: [] });
    mount();

    expect((await screen.findByTestId('workplaces-empty')).textContent).toBe(
      'Niciun punct de lucru încă.'
    );
  });

  it('keeps unsaved workplace details until discarded and reopens with a fresh draft', async () => {
    mockApi({ items: [] });
    mount();
    const user = userEvent.setup();
    const add = await screen.findByTestId('workplace-add');
    await user.click(add);
    const dialog = await screen.findByTestId('workplace-dialog');
    const address = within(dialog).getByTestId<HTMLInputElement>('workplace-address');
    await user.type(address, 'Strada Florilor');
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));
    await user.click(await screen.findByRole('button', { name: 'Rămâi' }));
    expect(address.value).toBe('Strada Florilor');
    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('discard-changes-confirm'));
    await user.click(add);
    expect((await screen.findByTestId<HTMLInputElement>('workplace-address')).value).toBe('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('workplace-dialog')).toBeNull());
    expect(requests(listPath, 'POST')).toEqual([]);
  });

  it('adds a workplace, confirms with a toast, and refreshes the list', async () => {
    mockApi({ items: [] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    const dialog = await screen.findByTestId('workplace-dialog');
    await user.type(within(dialog).getByTestId('workplace-name'), ' Sediu social ');
    await user.click(within(dialog).getByTestId('workplace-registered-office'));
    expect(within(dialog).getByTestId<HTMLButtonElement>('workplace-locality').disabled).toBe(true);
    // București has six localities: a county of seven hundred makes every query here slow.
    await user.click(within(dialog).getByTestId('workplace-county'));
    await user.click(screen.getByTestId('workplace-county-search'));
    await user.paste('bucu');
    await user.click(await screen.findByRole('option', { name: /București/ }));
    await user.click(within(dialog).getByTestId('workplace-locality'));
    await user.click(screen.getByTestId('workplace-locality-search'));
    await user.paste('sector 3');
    await user.click(await screen.findByRole('option', { name: /Sectorul 3/ }));
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(listPath, 'POST')).toEqual([
        {
          name: 'Sediu social',
          isRegisteredOffice: true,
          officeHasActivity: true,
          countyCode: 'B',
          locality: 'Sectorul 3',
          addressLine: null,
          ...noFireData,
          ...noSheetAnswers,
        },
      ])
    );
    expect(await screen.findByText('Punctul de lucru a fost adăugat.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('workplace-dialog')).toBeNull());
    expect(requests(listPath, 'GET').length).toBeGreaterThan(1);
  });

  it('keeps a locality the register does not list, and drops it when the county changes', async () => {
    mockApi({ items: [] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    const dialog = await screen.findByTestId('workplace-dialog');
    await user.click(within(dialog).getByTestId('workplace-county'));
    await user.click(screen.getByTestId('workplace-county-search'));
    await user.paste('bucu');
    await user.click(await screen.findByRole('option', { name: /București/ }));
    await user.click(within(dialog).getByTestId('workplace-locality'));
    await user.click(screen.getByTestId('workplace-locality-search'));
    await user.paste('București');
    await user.click(await screen.findByTestId('workplace-locality-other'));
    expect(within(dialog).getByTestId('workplace-locality').textContent).toContain('București');

    await user.click(within(dialog).getByTestId('workplace-county'));
    await user.click(screen.getByTestId('workplace-county-search'));
    await user.paste('cluj');
    await user.click(await screen.findByRole('option', { name: /Cluj/ }));
    await waitFor(() =>
      expect(within(dialog).getByTestId('workplace-locality').textContent).toContain(
        'Alege localitatea'
      )
    );
  });

  it('needs a name before calling the API', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    await user.click(await screen.findByTestId('workplace-save'));

    expect((await screen.findByTestId('workplace-name-error')).textContent).toContain(
      'Introdu denumirea'
    );
    expect(requests(listPath, 'POST')).toEqual([]);
  });

  it('reports a second registered office on the checkbox and keeps the dialog open', async () => {
    mockApi({
      create: () => Response.json({ error: 'conflict', message: 'Conflict' }, { status: 409 }),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    await user.type(await screen.findByTestId('workplace-name'), 'Alt sediu');
    await user.click(screen.getByTestId('workplace-registered-office'));
    await user.click(screen.getByTestId('workplace-save'));

    expect((await screen.findByTestId('workplace-registered-office-error')).textContent).toContain(
      'are deja un sediu social'
    );
    expect(screen.getByTestId('workplace-dialog')).toBeTruthy();
  });

  it('says the client is archived, not that the office is taken, when a stale page adds to it', async () => {
    mockApi({
      create: () =>
        Response.json(
          { error: 'conflict', message: 'Archived', reason: 'client_archived' },
          { status: 409 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    await user.type(await screen.findByTestId('workplace-name'), 'Alt sediu');
    await user.click(screen.getByTestId('workplace-registered-office'));
    await user.click(screen.getByTestId('workplace-save'));

    expect((await screen.findByTestId('workplace-error')).textContent).toContain('arhivat');
    expect(screen.queryByTestId('workplace-registered-office-error')).toBeNull();
    expect(screen.getByTestId('workplace-dialog')).toBeTruthy();
  });

  it('says the account is read-only, not that the connection failed, when the save is refused for it', async () => {
    mockApi({
      create: () =>
        Response.json(
          { error: 'forbidden', message: 'Read-only', reason: readOnlyReason },
          { status: 403 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('workplace-add'));
    await user.type(await screen.findByTestId('workplace-name'), 'Depozit');
    await user.click(screen.getByTestId('workplace-save'));

    expect((await screen.findByTestId('workplace-error')).textContent).toBe(readOnlyMessage);
  });

  it('edits a workplace starting from what is saved', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const name = await screen.findByTestId<HTMLInputElement>('workplace-name');
    expect(name.value).toBe('Magazin Timișoara');
    await user.clear(name);
    await user.type(name, 'Gelaterie Timișoara');
    await user.click(screen.getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([
        {
          name: 'Gelaterie Timișoara',
          isRegisteredOffice: false,
          officeHasActivity: true,
          countyCode: 'TM',
          locality: 'Timișoara',
          addressLine: 'Str. Goethe 2',
          ...noFireData,
          ...noSheetAnswers,
        },
      ])
    );
    expect(await screen.findByText('Punctul de lucru a fost salvat.')).toBeTruthy();
  });

  it('opens the edit dialog from anywhere on the row, but not from the row menu', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-archive'));
    await screen.findByTestId('workplace-archive-dialog');
    expect(screen.queryByTestId('workplace-dialog')).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(await screen.findByText('Str. Goethe 2', { exact: false }));
    const name = await screen.findByTestId<HTMLInputElement>('workplace-name');
    expect(name.value).toBe('Magazin Timișoara');
  });

  it('archives only after confirmation', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-archive'));
    const dialog = await screen.findByTestId('workplace-archive-dialog');
    expect(dialog.textContent).toContain('Magazin Timișoara');
    expect(requests(`${listPath}/${shop.id}`, 'DELETE')).toEqual([]);

    await user.click(within(dialog).getByTestId('workplace-archive-confirm'));
    await waitFor(() => expect(requests(`${listPath}/${shop.id}`, 'DELETE')).toHaveLength(1));
    expect(await screen.findByText('Magazin Timișoara a fost arhivat.')).toBeTruthy();
  });

  it('reports a workplace that is already gone and refreshes the list', async () => {
    mockApi({
      archive: () => Response.json({ error: 'not_found', message: 'x' }, { status: 404 }),
    });
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-archive'));
    await user.click(await screen.findByTestId('workplace-archive-confirm'));

    expect((await screen.findByTestId('workplaces-error')).textContent).toContain(
      'nu mai există la acest client'
    );
    expect(requests(listPath, 'GET').length).toBeGreaterThan(1);
  });

  it('marks the workplaces whose fire-safety data is incomplete', async () => {
    mockApi({ items: [office, { ...shop, ...fireData }] });
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    expect(within(rows[0]!).getByTestId('workplace-fire-incomplete').textContent).toBe(
      'Date SU incomplete'
    );
    expect(within(rows[1]!).queryByTestId('workplace-fire-incomplete')).toBeNull();
  });

  it("shows each workplace's activity, and names a mobile site under its name", async () => {
    mockApi({
      items: [
        { ...office, ...fireData },
        { ...shop, ...fireData, activity: 'Construcții', kind: 'mobile_site' },
        { ...shop, id: '9f6d1c2b-3a4e-4f5a-8b6c-7d8e9f0a1b2c', name: 'Depozit', activity: null },
      ],
    });
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Denumire',
      'Adresă',
      'Activitate',
      'Lucrători',
      'Mijloace de apărare',
      'Acțiuni',
    ]);
    expect(
      rows.map((row) => within(row).getByTestId('workplace-activity-cell').textContent)
    ).toEqual(['Gelaterie', 'Construcții', '—']);
    expect(within(rows[0]!).queryByTestId('workplace-kind')).toBeNull();
    expect(within(rows[1]!).getByTestId('workplace-kind').textContent).toBe(
      'Șantier temporar sau mobil'
    );
    expect(within(rows[2]!).queryByTestId('workplace-kind')).toBeNull();
  });

  it('notes "Sediu social" under a registered office with a different name', async () => {
    mockApi({ items: [{ ...office, ...fireData, name: 'Birou central' }] });
    mount();

    const row = await screen.findByTestId('workplace-row');
    expect(within(row).getByTestId('workplace-kind').textContent).toBe('Sediu social');
  });

  it('asks a mobile site for neither an area nor a norm', async () => {
    mockApi({
      items: [
        office,
        { ...shop, ...fireData, kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null },
      ],
    });
    mount();

    const rows = await screen.findAllByTestId('workplace-row');
    expect(within(rows[0]!).getByTestId('workplace-fire-incomplete')).toBeTruthy();
    expect(within(rows[1]!).queryByTestId('workplace-fire-incomplete')).toBeNull();
  });

  it('hides the area and the norm of a mobile site, and keeps what was saved for them', async () => {
    mockApi({ items: [office, { ...shop, ...fireData }] });
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const dialog = await screen.findByTestId('workplace-dialog');
    const section = within(
      within(dialog).getByRole('region', { name: 'Apărare împotriva incendiilor' })
    );
    expect(section.getByText(/Pentru a genera documentația SU/)).toBeTruthy();
    expect(section.getByLabelText(/Suprafața utilă/)).toHaveProperty('required', false);
    expect(section.getByRole('combobox', { name: /Norma de dotare/ })).toHaveProperty(
      'required',
      false
    );
    expect(section.getByRole('textbox', { name: /Măsuri.*opțional/ })).toBeTruthy();
    await user.selectOptions(within(dialog).getByTestId('workplace-kind'), 'mobile_site');
    expect(within(dialog).queryByTestId('workplace-floor-area')).toBeNull();
    expect(within(dialog).queryByTestId('workplace-norm')).toBeNull();
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([
        expect.objectContaining({
          kind: 'mobile_site',
          floorAreaM2: 60,
          extinguisherNorm: 'commercial_200',
        }),
      ])
    );
  });

  it('offers no norm from annex 6 beside its rows, and saves a bad area hidden by a mobile site as none', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const dialog = await screen.findByTestId('workplace-dialog');
    await user.selectOptions(within(dialog).getByTestId('workplace-norm'), 'none');
    expect(within(dialog).getByText(/de exemplu un atelier/)).toBeTruthy();
    await user.type(within(dialog).getByTestId('workplace-floor-area'), '60,5');
    await user.selectOptions(within(dialog).getByTestId('workplace-kind'), 'mobile_site');
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([
        expect.objectContaining({
          kind: 'mobile_site',
          floorAreaM2: null,
          extinguisherNorm: 'none',
        }),
      ])
    );
  });

  it('saves the fire-safety data with the rest of the workplace', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const dialog = await screen.findByTestId('workplace-dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Apărare împotriva incendiilor' })
    ).toBeTruthy();
    expect(
      within(dialog).getByTestId<HTMLTextAreaElement>('workplace-ignition-sources').placeholder
    ).toBe('de natură electrică, termică, autoaprindere');
    await user.type(within(dialog).getByTestId('workplace-activity'), 'Gelaterie');
    await user.type(within(dialog).getByTestId('workplace-floor-area'), '60');
    await user.selectOptions(within(dialog).getByTestId('workplace-norm'), 'commercial_200');
    expect(within(dialog).getByText(/Comerț alimentar și nealimentar/)).toBeTruthy();
    await user.type(
      within(dialog).getByTestId('workplace-assembly-point'),
      'Parcarea din fața magazinului'
    );
    await user.type(
      within(dialog).getByTestId('workplace-combustible-materials'),
      'Ambalaje de carton'
    );
    await user.type(
      within(dialog).getByTestId('workplace-ignition-sources'),
      'De natură electrică'
    );
    await user.type(
      within(dialog).getByTestId('workplace-fire-risk-equipment'),
      'Vitrine frigorifice'
    );
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([
        {
          name: 'Magazin Timișoara',
          isRegisteredOffice: false,
          officeHasActivity: true,
          countyCode: 'TM',
          locality: 'Timișoara',
          addressLine: 'Str. Goethe 2',
          ...fireData,
          ...noSheetAnswers,
        },
      ])
    );
  });

  it('saves the answers the risk-factor sheets of its posts print, and asks no room of a mobile site', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const dialog = await screen.findByTestId('workplace-dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Fișa pentru medicina muncii' })
    ).toBeTruthy();
    await user.click(within(dialog).getByTestId('workplace-sanitary-toilet'));
    await user.click(within(dialog).getByTestId('workplace-sanitary-washbasin'));
    await user.click(within(dialog).getByTestId('workplace-lighting-yes'));
    await user.click(within(dialog).getByTestId('workplace-lighting-kind-mixed'));
    await user.type(within(dialog).getByTestId('workplace-room-length'), '9');
    await user.type(within(dialog).getByTestId('workplace-room-width'), '6,5');
    await user.type(within(dialog).getByTestId('workplace-room-height'), '3');
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() =>
      expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([
        expect.objectContaining({
          sanitaryFacilities: ['washbasin', 'toilet'],
          otherSanitaryFacilities: null,
          sufficientLighting: true,
          lightingKind: 'mixed',
          roomSizeVaries: false,
          roomLengthM: 9,
          roomWidthM: 6.5,
          roomHeightM: 3,
        }),
      ])
    );
  });

  it("refuses a room size that is no length, and keeps a mobile site's room as saved", async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    const dialog = await screen.findByTestId('workplace-dialog');
    await user.type(within(dialog).getByTestId('workplace-room-length'), 'nouă');
    await user.click(within(dialog).getByTestId('workplace-save'));
    expect((await within(dialog).findByTestId('workplace-room-error')).textContent).toContain(
      'de la 0,5 la 1000'
    );
    await user.selectOptions(within(dialog).getByTestId('workplace-kind'), 'mobile_site');
    expect(within(dialog).queryByTestId('workplace-room-length')).toBeNull();
    await user.click(within(dialog).getByTestId('workplace-sanitary-none'));
    await user.click(within(dialog).getByTestId('workplace-save'));

    await waitFor(() => expect(requests(`${listPath}/${shop.id}`, 'PUT')).toHaveLength(1));
    const [sent] = requests(`${listPath}/${shop.id}`, 'PUT') as Record<string, unknown>[];
    expect(sent).toMatchObject({ kind: 'mobile_site', sanitaryFacilities: [] });
    expect(sent).not.toHaveProperty('roomLengthM');
  });
  it('refuses a floor area that is not a whole number of square metres', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await openRowMenu(user, 'Magazin Timișoara');
    await user.click(await screen.findByTestId('workplace-edit'));
    await user.type(await screen.findByTestId('workplace-floor-area'), '60,5');
    await user.click(screen.getByTestId('workplace-save'));

    expect((await screen.findByTestId('workplace-floor-area-error')).textContent).toContain(
      'metri pătrați'
    );
    expect(requests(`${listPath}/${shop.id}`, 'PUT')).toEqual([]);
  });

  it('opens the first workplace with incomplete fire-safety data at its first empty field', async () => {
    mockApi({
      items: [
        { ...office, ...fireData },
        { ...shop, ...fireData, assemblyPoint: null },
      ],
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/detalii?focus=workplace-fire-data`
    );

    const name = await screen.findByTestId<HTMLInputElement>('workplace-name');
    expect(name.value).toBe('Magazin Timișoara');
    await waitFor(() => expect(document.activeElement?.id).toBe('workplace-assembly-point'));
  });

  it("opens the first workplace whose conditions the posts' sheets still miss", async () => {
    const conditions = {
      sanitaryFacilities: ['toilet'],
      sufficientLighting: true,
      lightingKind: 'mixed',
      roomSizeVaries: true,
    } as const;
    mockApi({
      items: [
        { ...office, officeHasActivity: false },
        { ...shop, ...conditions, id: crypto.randomUUID(), name: 'Magazin Arad' },
        { ...shop, id: crypto.randomUUID(), name: 'Arhivă', currentEmployeeCount: 0 },
        { ...shop, currentEmployeeCount: 2 },
      ],
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/detalii?focus=workplace-risk-sheet`
    );

    const name = await screen.findByTestId<HTMLInputElement>('workplace-name');
    expect(name.value).toBe('Magazin Timișoara');
  });

  it('opens the new workplace dialog for ?focus=add-workplace', async () => {
    mockApi({ items: [] });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/detalii?focus=add-workplace`);

    const dialog = await screen.findByTestId('workplace-dialog');
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe(
      'Adaugă un punct de lucru'
    );
    await waitFor(() => expect(document.activeElement?.id).toBe('workplace-name'));
  });

  it('shows an archived client the list without add or row actions', async () => {
    mockApi({ client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' } });
    mount();

    expect(await screen.findAllByTestId('workplace-row')).toHaveLength(2);
    expect(screen.queryByTestId('workplace-add')).toBeNull();
    expect(screen.queryByTestId('workplace-actions')).toBeNull();
  });

  describe('a registered office with no activity (ADR 041)', () => {
    const conflict = (reason: string, extra: Record<string, unknown> = {}) =>
      Response.json({ error: 'conflict', message: 'x', reason, ...extra }, { status: 409 });

    async function openOffice(user: ReturnType<typeof userEvent.setup>) {
      await openRowMenu(user, 'Sediu social');
      await user.click(await screen.findByTestId('workplace-edit'));
      return screen.findByTestId<HTMLButtonElement>('workplace-office-activity');
    }

    it('asks only the registered office, yes by default, and hides its SU data with "no"', async () => {
      mockApi({
        items: [{ ...office, ...fireData }, shop],
        update: (init) =>
          Response.json({ workplace: { ...office, ...JSON.parse(String(init?.body)) } }),
      });
      mount();
      const user = userEvent.setup();

      const answer = await openOffice(user);
      expect(answer.getAttribute('aria-checked')).toBe('true');
      expect(screen.getByTestId('workplace-activity')).toBeTruthy();
      await user.click(answer);
      expect(screen.queryByTestId('workplace-activity')).toBeNull();
      expect(screen.queryByTestId('workplace-assembly-point')).toBeNull();
      await user.click(screen.getByTestId('workplace-save'));

      await waitFor(() =>
        expect(requests(`${listPath}/${office.id}`, 'PUT')).toEqual([
          {
            name: 'Sediu social',
            isRegisteredOffice: true,
            officeHasActivity: false,
            countyCode: 'B',
            locality: 'București',
            addressLine: 'Calea Victoriei 122A',
            ...fireData,
          },
        ])
      );
      await user.keyboard('{Escape}');

      await openRowMenu(user, 'Magazin Timișoara');
      await user.click(await screen.findByTestId('workplace-edit'));
      await screen.findByTestId('workplace-name');
      expect(screen.queryByTestId('workplace-office-activity')).toBeNull();
    });

    it('says "yes" for any workplace that stops being the registered office', async () => {
      mockApi({
        items: [{ ...office, officeHasActivity: false }, shop],
        update: (init) =>
          Response.json({ workplace: { ...office, ...JSON.parse(String(init?.body)) } }),
      });
      mount();
      const user = userEvent.setup();

      expect((await openOffice(user)).getAttribute('aria-checked')).toBe('false');
      await user.click(screen.getByTestId('workplace-registered-office'));
      expect(screen.queryByTestId('workplace-office-activity')).toBeNull();
      expect(screen.getByTestId('workplace-activity')).toBeTruthy();
      await user.click(screen.getByTestId('workplace-save'));
      await waitFor(() =>
        expect(requests(`${listPath}/${office.id}`, 'PUT')).toMatchObject([
          { isRegisteredOffice: false, officeHasActivity: true },
        ])
      );
    });

    it('marks the office in the list, which asks it for no SU data', async () => {
      mockApi({
        items: [
          { ...office, officeHasActivity: false },
          { ...shop, ...fireData },
        ],
      });
      mount();

      const rows = await screen.findAllByTestId('workplace-row');
      expect(within(rows[0]!).getByTestId('workplace-kind').textContent).toBe(
        'Sediu social, fără activitate'
      );
      expect(within(rows[0]!).queryByTestId('workplace-fire-incomplete')).toBeNull();
      expect(within(rows[1]!).queryByTestId('workplace-kind')).toBeNull();
    });

    it('says why "no" is refused while the office is the only workplace', async () => {
      mockApi({ update: () => conflict('office_needs_workplace') });
      mount();
      const user = userEvent.setup();

      await user.click(await openOffice(user));
      await user.click(screen.getByTestId('workplace-save'));

      expect((await screen.findByTestId('workplace-office-activity-error')).textContent).toBe(
        'Clientul nu are alt punct de lucru activ. Adaugă întâi punctul de lucru în care se desfășoară activitatea.'
      );
      expect(screen.getByTestId('workplace-dialog')).toBeTruthy();
    });

    it('says how many employees work at the office when "no" is refused for them', async () => {
      mockApi({ update: () => conflict('office_has_employees', { employeeCount: 3 }) });
      mount();
      const user = userEvent.setup();

      await user.click(await openOffice(user));
      await user.click(screen.getByTestId('workplace-save'));

      expect((await screen.findByTestId('workplace-office-activity-error')).textContent).toBe(
        'La sediul social lucrează 3 lucrători actuali. Mută-i întâi, din pagina lucrătorului, la punctul de lucru unde lucrează.'
      );
    });

    it('says why the last point of work beside it is not archived', async () => {
      mockApi({
        items: [{ ...office, officeHasActivity: false }, shop],
        archive: () => conflict('office_needs_workplace'),
      });
      mount();
      const user = userEvent.setup();

      await openRowMenu(user, 'Magazin Timișoara');
      await user.click(await screen.findByTestId('workplace-archive'));
      await user.click(await screen.findByTestId('workplace-archive-confirm'));

      expect((await screen.findByTestId('workplaces-error')).textContent).toContain(
        'Magazin Timișoara este singurul punct de lucru activ, iar la sediul social nu se desfășoară activitate.'
      );
    });
  });
});
