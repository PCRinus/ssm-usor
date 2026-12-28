import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { bodiesOf, fetchMock, installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { meWithCredits } from '@/test/import-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, meRecord, workplaceListItem } from '@/test/records';

import { extinguisherHint } from './fire-means-schema';
import { droppedSentence, filledSentence, offeredSentence } from './substances-schema';

const sampleClient = clientRecord({ currentEmployeeCount: 12 });

const stamp = { createdAt: '2026-10-10T10:00:00.000Z', updatedAt: '2026-10-10T10:00:00.000Z' };

const office = workplaceListItem({
  ...stamp,
  activity: 'Birouri',
  floorAreaM2: 450,
  extinguisherNorm: 'administrative_300',
});

const shop = workplaceListItem({
  ...office,
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  name: 'Gelaterie Timișoara',
  isRegisteredOffice: false,
  officeHasActivity: true,
  countyCode: 'TM',
  locality: 'Timișoara',
  addressLine: 'Str. Goethe 2',
  activity: 'Gelaterie',
  kind: 'fixed_space',
  floorAreaM2: null,
  extinguisherNorm: null,
});

const unit = {
  ...stamp,
  clientId,
  kind: 'extinguisher',
  agent: 'powder' as string | null,
  capacity: 6 as number | null,
  wheeled: false,
  label: null as string | null,
  location: null as string | null,
  manufacturedYear: null as number | null,
  lastServiceOn: null as string | null,
  nextServiceOn: null as string | null,
  maintainer: null as string | null,
};

const officeP6 = {
  ...unit,
  id: '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  workplaceId: office.id,
  label: '1234',
  location: 'Lângă recepție',
  manufacturedYear: 2021,
  lastServiceOn: '2026-03-12',
  nextServiceOn: '2027-03-12',
  maintainer: 'Pyro Service SRL',
};
const officeG3 = {
  ...unit,
  id: '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  workplaceId: office.id,
  agent: 'co2',
  capacity: 3,
  nextServiceOn: '2020-01-01',
};
const shopSand = {
  ...unit,
  id: '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  workplaceId: shop.id,
  kind: 'sand_box',
  agent: null,
  capacity: null,
};

const alarm = {
  ...stamp,
  id: '3a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  clientId,
  workplaceId: office.id,
  kind: 'detection_alarm',
  description: 'Centrală în holul de la parter',
  maintainer: null,
  lastCheckOn: null,
  nextCheckOn: null,
};

const equipmentPath = `/clients/${clientId}/fire-equipment`;
const installationsPath = `/clients/${clientId}/fire-installations`;
const substancesPath = `/clients/${clientId}/fire-substances`;
const maintenancePath = `/clients/${clientId}/fire-maintenance-items`;
const buildingsPath = `/clients/${clientId}/fire-buildings`;

const officeBuilding = {
  ...stamp,
  clientId,
  workplaceId: office.id,
  yearBuilt: 1987 as number | null,
  builtAreaM2: 412.5 as number | null,
  levels: 'P+1E' as string | null,
  classification: 'mixed' as string | null,
  structure: null as string | null,
  heatingFuel: 'gaze naturale' as string | null,
  gasUse: null as string | null,
  electricalMaintainer: 'Electro Serv SRL' as string | null,
  electricalLastCheckOn: '2026-03-12' as string | null,
  waterReserveM3: 0 as number | null,
  notes: null as string | null,
};

const chimney = {
  ...stamp,
  id: '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  clientId,
  workplaceId: office.id,
  subject: 'Coșul de fum al centralei termice',
  intervalLabel: 'anual',
  checkedBy: 'Firmă autorizată de coșerit',
};

const propane = {
  ...stamp,
  id: '4a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  clientId,
  name: 'Propan',
  classification: 'Flam. Gas 1, H220' as string | null,
  quantity: '2 butelii de 11 kg' as string | null,
  physicalChemicalProperties: null as string | null,
  identificationCodes: 'CAS 74-98-6' as string | null,
  healthEnvironmentRisks: null as string | null,
  protectionMeans: null as string | null,
  interventionMeasures: null as string | null,
  extinguishingAgents: null as string | null,
  storagePlace: 'Cușca metalică din curte' as string | null,
  handling: null as string | null,
};

type Route = (init: RequestInit | undefined) => Response;

function mockFireMeansApi({
  client = sampleClient,
  workplaces = [office, shop] as unknown[],
  equipment = [officeP6, officeG3, shopSand] as unknown[],
  installations = [alarm] as unknown[],
  maintenanceItems = [chimney] as unknown[],
  buildings = [officeBuilding] as unknown[],
  saveBuilding = ((init) =>
    Response.json({ building: { ...officeBuilding, ...JSON.parse(String(init?.body)) } })) as Route,
  createEquipment = ((init) =>
    Response.json(
      { equipment: { ...unit, id: 'new', ...JSON.parse(String(init?.body)) } },
      { status: 201 }
    )) as Route,
  updateEquipment = ((init) =>
    Response.json({ equipment: { ...officeP6, ...JSON.parse(String(init?.body)) } })) as Route,
  deleteEquipment = (() => new Response(null, { status: 204 })) as Route,
  me = meRecord(),
  substancesState = 'none',
  substances = [] as unknown[],
  saveState = ((init) => Response.json(JSON.parse(String(init?.body)))) as Route,
  createSubstance = ((init) =>
    Response.json(
      { substance: { ...propane, id: 'new', ...JSON.parse(String(init?.body)) } },
      { status: 201 }
    )) as Route,
} = {}) {
  mockApi(
    (init, { pathname }) => {
      const method = init?.method ?? 'GET';
      if (pathname === `/clients/${clientId}`) return Response.json({ client });
      if (pathname === `/clients/${clientId}/workplaces`)
        return Response.json({ items: workplaces, unassignedEmployeeCount: 0 });
      if (pathname === equipmentPath) {
        return method === 'POST' ? createEquipment(init) : Response.json({ items: equipment });
      }
      if (pathname.startsWith(`${equipmentPath}/`)) {
        return method === 'DELETE' ? deleteEquipment(init) : updateEquipment(init);
      }
      if (pathname === installationsPath) {
        return method === 'POST'
          ? Response.json(
              { installation: { ...alarm, id: 'new', ...JSON.parse(String(init?.body)) } },
              { status: 201 }
            )
          : Response.json({ items: installations });
      }
      if (pathname.startsWith(`${installationsPath}/`)) {
        return method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ installation: { ...alarm, ...JSON.parse(String(init?.body)) } });
      }
      if (pathname === maintenancePath) {
        return method === 'POST'
          ? Response.json(
              { item: { ...chimney, id: 'new', ...JSON.parse(String(init?.body)) } },
              { status: 201 }
            )
          : Response.json({ items: maintenanceItems });
      }
      if (pathname.startsWith(`${maintenancePath}/`)) {
        return method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ item: { ...chimney, ...JSON.parse(String(init?.body)) } });
      }
      if (pathname === buildingsPath) return Response.json({ items: buildings });
      if (pathname.startsWith(`${buildingsPath}/`)) {
        return method === 'DELETE' ? new Response(null, { status: 204 }) : saveBuilding(init);
      }
      if (pathname === substancesPath) {
        return method === 'POST'
          ? createSubstance(init)
          : Response.json({ state: substancesState, items: substances });
      }
      if (pathname === `${substancesPath}/state`) return saveState(init);
      if (pathname.startsWith(`${substancesPath}/`)) {
        return method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ substance: { ...propane, ...JSON.parse(String(init?.body)) } });
      }
    },
    { me }
  );
}

const mount = (search = '') =>
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/mijloace-de-aparare${search}`);

async function cardOf(name: string) {
  const cards = await screen.findAllByTestId('fire-means-card');
  return cards.find((card) => card.querySelector('h2')?.textContent?.includes(name))!;
}

installFetchMock();

describe('the minimum-extinguisher hint', () => {
  const fixed = 'fixed_space' as const;

  it('rounds the area up by the norm, and counts dwellings by level', () => {
    expect(
      extinguisherHint(2, { kind: fixed, floorAreaM2: 450, extinguisherNorm: 'administrative_300' })
    ).toBe(
      '2 stingătoare · minim orientativ 2 după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(
      extinguisherHint(1, { kind: fixed, floorAreaM2: 60, extinguisherNorm: 'commercial_200' })
    ).toBe(
      '1 stingător · minim orientativ 1 după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(
      extinguisherHint(0, { kind: fixed, floorAreaM2: 90, extinguisherNorm: 'residential_level' })
    ).toBe(
      'Niciun stingător · cel puțin unul pe nivel după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(
      extinguisherHint(3, { kind: fixed, floorAreaM2: null, extinguisherNorm: 'other_150' })
    ).toBeNull();
    expect(
      extinguisherHint(3, { kind: fixed, floorAreaM2: 100, extinguisherNorm: null })
    ).toBeNull();
  });

  it('gives no minimum for a space with no norm or a mobile site, whatever it kept', () => {
    expect(extinguisherHint(1, { kind: fixed, floorAreaM2: 80, extinguisherNorm: 'none' })).toBe(
      '1 stingător · fără normă după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(
      extinguisherHint(2, {
        kind: 'mobile_site',
        floorAreaM2: 450,
        extinguisherNorm: 'commercial_200',
      })
    ).toBe(
      '2 stingătoare · fără normă după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(
      extinguisherHint(0, { kind: 'mobile_site', floorAreaM2: null, extinguisherNorm: null })
    ).toBe(
      'Niciun stingător · fără normă după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
  });
});

describe('client fire-safety means', () => {
  it('is a page of the client between its workplaces and its job positions', async () => {
    mockFireMeansApi();
    mount();

    await screen.findByTestId('fire-means-page');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mijloace de apărare');
    const steps = screen.getByTestId('client-section-steps');
    expect(within(steps).getByTestId('client-section-previous').textContent).toBe(
      'Puncte de lucru'
    );
    expect(within(steps).getByTestId('client-section-previous').getAttribute('href')).toBe(
      `/clienti/${clientId}/detalii#puncte-de-lucru`
    );
    expect(within(steps).getByTestId('client-section-next').textContent).toBe('Posturi și riscuri');
  });

  it('groups the equipment and installations by workplace, with the annex 6 hint', async () => {
    mockFireMeansApi();
    mount();

    const officeCard = await cardOf('Sediu social');
    expect(officeCard.textContent).toContain('Birouri · Calea Victoriei 122A, București');
    const rows = within(officeCard).getAllByTestId('fire-equipment-row');
    expect(rows.map((row) => within(row).getByTestId('extinguisher-code').textContent)).toEqual([
      'P6',
      'G3',
    ]);
    expect(rows[0]!.textContent).toContain('Pulbere, 6 kg');
    expect(rows[0]!.textContent).toContain('Nr. 1234');
    expect(rows[0]!.textContent).toContain('Lângă recepție, fabricat în 2021');
    expect(rows[0]!.textContent).toContain('Următorul: 12.03.2027');
    expect(within(rows[1]!).getByTestId('fire-service-overdue').textContent).toContain('depășit');
    expect(within(officeCard).getByTestId('fire-equipment-hint').textContent).toBe(
      '2 stingătoare · minim orientativ 2 după anexa 6 la Normele generale de apărare împotriva incendiilor (OMAI 163/2007)'
    );
    expect(within(officeCard).getByTestId('fire-installation-row').textContent).toContain(
      'Centrală în holul de la parter'
    );

    const shopCard = await cardOf('Gelaterie Timișoara');
    expect(within(shopCard).getByTestId('fire-equipment-row').textContent).toContain(
      'Ladă cu nisip'
    );
    expect(within(shopCard).queryByTestId('fire-equipment-hint')).toBeNull();
    expect(within(shopCard).getByTestId('fire-installations-empty')).toBeTruthy();
  });

  it('adds an extinguisher to the workplace whose card asked, showing its code as it is typed', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    const shopCard = await cardOf('Gelaterie Timișoara');
    await user.click(within(shopCard).getByTestId('fire-equipment-add'));
    const dialog = await screen.findByTestId('fire-equipment-dialog');
    expect(within(dialog).getByTestId<HTMLSelectElement>('fire-equipment-workplace').value).toBe(
      shop.id
    );
    await user.selectOptions(within(dialog).getByTestId('fire-equipment-agent'), 'foam');
    await user.type(within(dialog).getByTestId('fire-equipment-capacity'), '9');
    expect(within(dialog).getByTestId('extinguisher-code').textContent).toBe('SM9');
    expect(within(dialog).getByText('l')).toBeTruthy();
    await user.click(within(dialog).getByTestId('fire-equipment-wheeled'));
    await user.type(within(dialog).getByTestId('fire-equipment-location'), 'Lângă ușă');
    await user.type(within(dialog).getByTestId('fire-equipment-next-service'), '01.04.2027');
    await user.click(within(dialog).getByTestId('fire-equipment-save'));

    await waitFor(() =>
      expect(bodiesOf(equipmentPath, 'POST')).toEqual([
        {
          workplaceId: shop.id,
          kind: 'extinguisher',
          agent: 'foam',
          capacity: 9,
          wheeled: true,
          label: null,
          location: 'Lângă ușă',
          manufacturedYear: null,
          lastServiceOn: null,
          nextServiceOn: '2027-04-01',
          maintainer: null,
        },
      ])
    );
    expect(await screen.findByText('Echipamentul a fost adăugat.')).toBeTruthy();
    expect(bodiesOf(equipmentPath, 'GET').length).toBeGreaterThan(1);
  });

  it('asks an extinguisher for its agent and capacity, and nothing else for other kinds', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.click(await screen.findByTestId('fire-equipment-save'));
    expect((await screen.findByTestId('fire-equipment-agent-error')).textContent).toContain(
      'agentul'
    );
    expect(screen.getByTestId('fire-equipment-capacity-error').textContent).toContain(
      'capacitatea'
    );

    await user.selectOptions(screen.getByTestId('fire-equipment-kind'), 'fire_blanket');
    expect(screen.queryByTestId('fire-equipment-extinguisher')).toBeNull();
    await user.click(screen.getByTestId('fire-equipment-save'));
    await waitFor(() =>
      expect(bodiesOf(equipmentPath, 'POST')).toEqual([
        expect.objectContaining({
          workplaceId: office.id,
          kind: 'fire_blanket',
          agent: null,
          capacity: null,
          wheeled: false,
        }),
      ])
    );
  });

  it('adds several identical units at once, none with an inventory number', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.selectOptions(await screen.findByTestId('fire-equipment-agent'), 'powder');
    await user.type(screen.getByTestId('fire-equipment-capacity'), '6');
    await user.type(screen.getByTestId('fire-equipment-label'), 'A-1');
    await user.clear(screen.getByTestId('fire-equipment-count'));
    await user.type(screen.getByTestId('fire-equipment-count'), '3');
    expect(screen.getByTestId<HTMLInputElement>('fire-equipment-label').disabled).toBe(true);
    expect(screen.getByTestId('fire-equipment-save').textContent).toBe('Adaugă 3 bucăți');
    await user.click(screen.getByTestId('fire-equipment-save'));

    expect(await screen.findByText('Am adăugat 3 echipamente.')).toBeTruthy();
    const added = bodiesOf(equipmentPath, 'POST');
    expect(added).toHaveLength(3);
    for (const body of added) {
      expect(body).toMatchObject({ agent: 'powder', capacity: 6, label: null });
    }
  });

  it('after a failure part of the way, asks only for the units still missing', async () => {
    let calls = 0;
    mockFireMeansApi({
      createEquipment: () => {
        calls += 1;
        return calls === 3
          ? Response.json({ code: 'error', message: 'Broken.' }, { status: 500 })
          : Response.json({ equipment: { ...officeP6, id: `new-${calls}` } }, { status: 201 });
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.selectOptions(await screen.findByTestId('fire-equipment-kind'), 'fire_blanket');
    await user.clear(screen.getByTestId('fire-equipment-count'));
    await user.type(screen.getByTestId('fire-equipment-count'), '5');
    await user.click(screen.getByTestId('fire-equipment-save'));

    expect((await screen.findByTestId('fire-equipment-error')).textContent).toContain(
      'Am adăugat 2 din 5.'
    );
    expect(screen.getByTestId<HTMLInputElement>('fire-equipment-count').value).toBe('3');
  });

  it('names no quantity on the button that is not a whole number', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.clear(await screen.findByTestId('fire-equipment-count'));
    await user.type(screen.getByTestId('fire-equipment-count'), '1.5');

    expect(screen.getByTestId('fire-equipment-save').textContent).toBe('Adaugă');
  });

  it('refuses more than twenty units', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.selectOptions(await screen.findByTestId('fire-equipment-kind'), 'fire_blanket');
    await user.clear(screen.getByTestId('fire-equipment-count'));
    await user.type(screen.getByTestId('fire-equipment-count'), '21');
    await user.click(screen.getByTestId('fire-equipment-save'));

    expect((await screen.findByTestId('fire-equipment-count-error')).textContent).toContain(
      'de la 1 la 20'
    );
    expect(bodiesOf(equipmentPath, 'POST')).toEqual([]);
  });

  it('duplicates a unit into a new one, without its inventory number and spot', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    const [row] = within(await cardOf('Sediu social')).getAllByTestId('fire-equipment-row');
    await user.click(within(row!).getByTestId('fire-equipment-actions'));
    await user.click(await screen.findByTestId('fire-equipment-duplicate'));
    expect((await screen.findByTestId<HTMLInputElement>('fire-equipment-label')).value).toBe('');
    expect(screen.getByTestId<HTMLInputElement>('fire-equipment-location').value).toBe('');
    await user.click(screen.getByTestId('fire-equipment-save'));

    await waitFor(() =>
      expect(bodiesOf(equipmentPath, 'POST')).toEqual([
        {
          workplaceId: office.id,
          kind: 'extinguisher',
          agent: 'powder',
          capacity: 6,
          wheeled: false,
          label: null,
          location: null,
          manufacturedYear: 2021,
          lastServiceOn: '2026-03-12',
          nextServiceOn: '2027-03-12',
          maintainer: 'Pyro Service SRL',
        },
      ])
    );
  });

  it('edits a unit from its row', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Lângă recepție, fabricat în 2021'));
    const dialog = await screen.findByTestId('fire-equipment-dialog');
    const label = within(dialog).getByTestId<HTMLInputElement>('fire-equipment-label');
    expect(label.value).toBe('1234');
    await user.clear(label);
    await user.type(label, 'A-17');
    await user.click(within(dialog).getByTestId('fire-equipment-save'));

    await waitFor(() =>
      expect(bodiesOf(`${equipmentPath}/${officeP6.id}`, 'PUT')).toEqual([
        {
          workplaceId: office.id,
          kind: 'extinguisher',
          agent: 'powder',
          capacity: 6,
          wheeled: false,
          label: 'A-17',
          location: 'Lângă recepție',
          manufacturedYear: 2021,
          lastServiceOn: '2026-03-12',
          nextServiceOn: '2027-03-12',
          maintainer: 'Pyro Service SRL',
        },
      ])
    );
  });

  it('flags an unfinished service date instead of saving it as no date', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Lângă recepție, fabricat în 2021'));
    const dialog = await screen.findByTestId('fire-equipment-dialog');
    const last = within(dialog).getByTestId('fire-equipment-last-service');
    await user.clear(last);
    await user.type(last, '12.03.20');
    await user.click(within(dialog).getByTestId('fire-equipment-save'));

    expect(
      (await within(dialog).findByTestId('fire-equipment-last-service-error')).textContent
    ).toBe('Alege o dată validă.');
    expect(within(dialog).queryByTestId('fire-equipment-next-service-error')).toBeNull();
    expect(bodiesOf(`${equipmentPath}/${officeP6.id}`, 'PUT')).toEqual([]);
  });

  it('deletes only after a confirmation that names the last extinguisher', async () => {
    mockFireMeansApi({ equipment: [officeP6] });
    mount();
    const user = userEvent.setup();

    const officeCard = await cardOf('Sediu social');
    await user.click(within(officeCard).getByTestId('fire-equipment-actions'));
    await user.click(await screen.findByTestId('fire-equipment-delete'));
    const dialog = await screen.findByTestId('fire-means-delete-dialog');
    expect(dialog.textContent).toContain('Stingător P6 de la Sediu social');
    expect(dialog.textContent).toContain('singurul stingător');
    expect(bodiesOf(`${equipmentPath}/${officeP6.id}`, 'DELETE')).toEqual([]);

    await user.click(within(dialog).getByTestId('fire-means-delete-confirm'));
    await waitFor(() =>
      expect(bodiesOf(`${equipmentPath}/${officeP6.id}`, 'DELETE')).toHaveLength(1)
    );
    expect(await screen.findByText('Echipamentul a fost șters.')).toBeTruthy();
  });

  it('adds an installation, asking a description only of another kind', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    const shopCard = await cardOf('Gelaterie Timișoara');
    await user.click(within(shopCard).getByTestId('fire-installation-add'));
    const dialog = await screen.findByTestId('fire-installation-dialog');
    await user.selectOptions(within(dialog).getByTestId('fire-installation-kind'), 'other');
    await user.click(within(dialog).getByTestId('fire-installation-save'));
    expect(
      (await within(dialog).findByTestId('fire-installation-description-error')).textContent
    ).toBe('Descrie instalația.');

    await user.selectOptions(
      within(dialog).getByTestId('fire-installation-kind'),
      'interior_hydrants'
    );
    await user.type(within(dialog).getByTestId('fire-installation-maintainer'), 'Hidro SRL');
    await user.click(within(dialog).getByTestId('fire-installation-save'));
    await waitFor(() =>
      expect(bodiesOf(installationsPath, 'POST')).toEqual([
        {
          workplaceId: shop.id,
          kind: 'interior_hydrants',
          description: null,
          maintainer: 'Hidro SRL',
          lastCheckOn: null,
          nextCheckOn: null,
        },
      ])
    );
  });

  it('flags an unfinished check date of an installation instead of saving it as no date', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    const shopCard = await cardOf('Gelaterie Timișoara');
    await user.click(within(shopCard).getByTestId('fire-installation-add'));
    const dialog = await screen.findByTestId('fire-installation-dialog');
    await user.selectOptions(
      within(dialog).getByTestId('fire-installation-kind'),
      'interior_hydrants'
    );
    await user.type(within(dialog).getByTestId('fire-installation-next-check'), '1.3');
    await user.click(within(dialog).getByTestId('fire-installation-save'));

    expect(
      (await within(dialog).findByTestId('fire-installation-next-check-error')).textContent
    ).toBe('Alege o dată validă.');
    expect(bodiesOf(installationsPath, 'POST')).toEqual([]);
  });

  it('lists the other periodic checks of each workplace, optional and empty by default', async () => {
    mockFireMeansApi();
    mount();

    const officeCard = await cardOf('Sediu social');
    const [row] = within(officeCard).getAllByTestId('fire-maintenance-row');
    expect(row!.textContent).toBe(
      'Coșul de fum al centralei termiceanualFirmă autorizată de coșerit'
    );
    const shopCard = await cardOf('Gelaterie Timișoara');
    expect(within(shopCard).getByTestId('fire-maintenance-empty').textContent).toContain(
      'Apar în graficele de întreținere și verificare.'
    );
  });

  it('leaves out the building under a client of fewer than ten employees, except where it already holds data, but not the other periodic checks', async () => {
    mockFireMeansApi({
      client: { ...sampleClient, currentEmployeeCount: 1 },
      workplaces: [office, shop, { ...shop, id: 'site', name: 'Șantier', kind: 'mobile_site' }],
    });
    mount();

    const officeCard = await cardOf('Sediu social');
    expect(within(officeCard).getByTestId('fire-maintenance-row')).toBeTruthy();
    expect(within(officeCard).getByTestId('fire-building-facts')).toBeTruthy();
    expect(within(officeCard).getAllByTestId('fire-equipment-row')).toHaveLength(2);

    const shopCard = await cardOf('Gelaterie Timișoara');
    expect(within(shopCard).getByTestId('fire-maintenance-empty')).toBeTruthy();
    expect(within(shopCard).getByTestId('fire-maintenance-add')).toBeTruthy();
    expect(within(shopCard).queryByTestId('fire-building-empty')).toBeNull();
    expect(within(shopCard).queryByTestId('fire-building-edit')).toBeNull();

    const siteCard = await cardOf('Șantier');
    expect(within(siteCard).getByTestId('fire-maintenance-empty')).toBeTruthy();
    expect(within(siteCard).queryByTestId('fire-building-edit')).toBeNull();
  });

  it('shows the other periodic checks and the building from ten employees, filled or not', async () => {
    mockFireMeansApi({ client: { ...sampleClient, currentEmployeeCount: 10 } });
    mount();

    const officeCard = await cardOf('Sediu social');
    expect(within(officeCard).getByTestId('fire-maintenance-row')).toBeTruthy();
    expect(within(officeCard).getByTestId('fire-building-facts')).toBeTruthy();

    const shopCard = await cardOf('Gelaterie Timișoara');
    expect(within(shopCard).getByTestId('fire-maintenance-empty')).toBeTruthy();
    expect(within(shopCard).getByTestId('fire-building-empty')).toBeTruthy();
  });

  it('adds a periodic check to the workplace whose card asked, asking all three texts', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(
      within(await cardOf('Gelaterie Timișoara')).getByTestId('fire-maintenance-add')
    );
    const dialog = await screen.findByTestId('fire-maintenance-dialog');
    expect(within(dialog).getByTestId<HTMLSelectElement>('fire-maintenance-workplace').value).toBe(
      shop.id
    );
    await user.click(within(dialog).getByTestId('fire-maintenance-save'));
    expect((await within(dialog).findByTestId('fire-maintenance-interval-error')).textContent).toBe(
      'Scrie cât de des se verifică.'
    );
    expect(bodiesOf(maintenancePath, 'POST')).toEqual([]);

    await user.type(
      within(dialog).getByTestId('fire-maintenance-subject'),
      ' Instalația de gaze naturale '
    );
    await user.type(within(dialog).getByTestId('fire-maintenance-interval'), 'anual');
    await user.type(
      within(dialog).getByTestId('fire-maintenance-checked-by'),
      'Operatorul de distribuție'
    );
    await user.click(within(dialog).getByTestId('fire-maintenance-save'));
    await waitFor(() =>
      expect(bodiesOf(maintenancePath, 'POST')).toEqual([
        {
          workplaceId: shop.id,
          subject: 'Instalația de gaze naturale',
          intervalLabel: 'anual',
          checkedBy: 'Operatorul de distribuție',
        },
      ])
    );
    expect(await screen.findByText('Verificarea a fost adăugată.')).toBeTruthy();
  });

  it('stays held while the list is read again after a save', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Coșul de fum al centralei termice'));
    const dialog = await screen.findByTestId('fire-maintenance-dialog');
    await user.type(within(dialog).getByTestId('fire-maintenance-interval'), ' și la nevoie');

    const answer = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let refetching = false;
    fetchMock.mockImplementation(async (input, init) => {
      const { pathname } = new URL(String(input));
      if (pathname === maintenancePath && (init?.method ?? 'GET') === 'GET') {
        refetching = true;
        await held;
      }
      return answer(input, init);
    });

    const submit = within(dialog).getByTestId<HTMLButtonElement>('fire-maintenance-save');
    await user.click(submit);
    await waitFor(() => expect(refetching).toBe(true));
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('discard-changes-dialog')).toBeNull();
    expect(screen.getByTestId('fire-maintenance-dialog')).toBeTruthy();
    expect(submit.disabled).toBe(true);

    release();
    await waitFor(() => expect(screen.queryByTestId('fire-maintenance-dialog')).toBeNull());
    expect(screen.queryByTestId('discard-changes-dialog')).toBeNull();
  });

  it('edits a periodic check from its row and deletes one after a confirmation', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Coșul de fum al centralei termice'));
    const dialog = await screen.findByTestId('fire-maintenance-dialog');
    const interval = within(dialog).getByTestId<HTMLInputElement>('fire-maintenance-interval');
    expect(interval.value).toBe('anual');
    await user.clear(interval);
    await user.type(interval, 'de două ori pe an');
    await user.click(within(dialog).getByTestId('fire-maintenance-save'));
    await waitFor(() =>
      expect(bodiesOf(`${maintenancePath}/${chimney.id}`, 'PUT')).toEqual([
        {
          workplaceId: office.id,
          subject: 'Coșul de fum al centralei termice',
          intervalLabel: 'de două ori pe an',
          checkedBy: 'Firmă autorizată de coșerit',
        },
      ])
    );
    await waitFor(() => expect(screen.queryByTestId('fire-maintenance-dialog')).toBeNull());

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-maintenance-actions'));
    await user.click(await screen.findByTestId('fire-maintenance-delete'));
    const confirm = await screen.findByTestId('fire-means-delete-dialog');
    expect(confirm.textContent).toContain('Ștergi verificarea?');
    expect(confirm.textContent).toContain('Coșul de fum al centralei termice de la Sediu social');
    await user.click(within(confirm).getByTestId('fire-means-delete-confirm'));
    await waitFor(() =>
      expect(bodiesOf(`${maintenancePath}/${chimney.id}`, 'DELETE')).toHaveLength(1)
    );
    expect(await screen.findByText('Verificarea a fost ștearsă.')).toBeTruthy();
  });

  it("shows the facts of a fixed space's building, and invites to fill them in where there are none", async () => {
    mockFireMeansApi({
      workplaces: [office, shop, { ...shop, id: 'site', name: 'Șantier', kind: 'mobile_site' }],
    });
    mount();

    const officeCard = await cardOf('Sediu social');
    const facts = within(officeCard).getByTestId('fire-building-facts');
    expect(
      within(facts)
        .getAllByRole('definition')
        .map((fact) => fact.textContent)
    ).toEqual([
      '1987',
      '412,5 m²',
      'P+1E',
      'cu funcțiuni mixte',
      'gaze naturale',
      'întreținută de Electro Serv SRL, verificată la 12.03.2026',
      '0 m³',
    ]);
    expect(within(officeCard).getByTestId('fire-building-edit').textContent).toBe('Modifică');
    const shopCard = await cardOf('Gelaterie Timișoara');
    expect(within(shopCard).getByTestId('fire-building-empty').textContent).toContain(
      'Apar în fișa obiectivului; ce lipsește apare acolo ca de completat.'
    );
    expect(within(shopCard).getByTestId('fire-building-edit').textContent).toBe('Completează');
    expect(within(await cardOf('Șantier')).queryByTestId('fire-building-edit')).toBeNull();
  });

  it("saves a building's facts, every one optional, with the decimal comma", async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Gelaterie Timișoara')).getByTestId('fire-building-edit'));
    const dialog = await screen.findByTestId('fire-building-dialog');
    expect(within(dialog).getByRole('heading', { name: 'Construcția' })).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Utilități' })).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Apa pentru stingere' })).toBeTruthy();
    expect(within(dialog).getByRole('heading', { name: 'Observații' })).toBeTruthy();
    await user.type(within(dialog).getByTestId('fire-building-year'), '3000');
    await user.click(within(dialog).getByTestId('fire-building-save'));
    expect((await within(dialog).findByTestId('fire-building-year-error')).textContent).toContain(
      'Introdu un an între 1800 și'
    );
    await user.clear(within(dialog).getByTestId('fire-building-year'));
    await user.type(within(dialog).getByTestId('fire-building-year'), '1998');
    await user.type(within(dialog).getByTestId('fire-building-area'), '85,5');
    await user.selectOptions(within(dialog).getByTestId('fire-building-classification'), 'civil');
    await user.type(within(dialog).getByTestId('fire-building-water-reserve'), '0');
    await user.click(within(dialog).getByTestId('fire-building-save'));
    await waitFor(() =>
      expect(bodiesOf(`${buildingsPath}/${shop.id}`, 'PUT')).toEqual([
        {
          yearBuilt: 1998,
          builtAreaM2: 85.5,
          levels: null,
          classification: 'civil',
          structure: null,
          heatingFuel: null,
          gasUse: null,
          electricalMaintainer: null,
          electricalLastCheckOn: null,
          waterReserveM3: 0,
          notes: null,
        },
      ])
    );
    expect(await screen.findByText('Datele clădirii au fost salvate.')).toBeTruthy();
  });

  it('clears a building when every field is emptied, and saves nothing for a building never filled in', async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-building-edit'));
    let dialog = await screen.findByTestId('fire-building-dialog');
    expect(within(dialog).getByTestId<HTMLInputElement>('fire-building-area').value).toBe('412,5');
    for (const id of [
      'fire-building-year',
      'fire-building-area',
      'fire-building-levels',
      'fire-building-heating-fuel',
      'fire-building-electrical-maintainer',
      'fire-building-water-reserve',
      'fire-building-electrical-check',
    ]) {
      await user.clear(within(dialog).getByTestId(id));
    }
    await user.selectOptions(within(dialog).getByTestId('fire-building-classification'), '');
    await user.click(within(dialog).getByTestId('fire-building-save'));
    await waitFor(() =>
      expect(bodiesOf(`${buildingsPath}/${office.id}`, 'DELETE')).toHaveLength(1)
    );
    expect(bodiesOf(`${buildingsPath}/${office.id}`, 'PUT')).toEqual([]);

    await user.click(within(await cardOf('Gelaterie Timișoara')).getByTestId('fire-building-edit'));
    dialog = await screen.findByTestId('fire-building-dialog');
    await user.click(within(dialog).getByTestId('fire-building-save'));
    await waitFor(() => expect(screen.queryByTestId('fire-building-dialog')).toBeNull());
    expect(bodiesOf(`${buildingsPath}/${shop.id}`, 'PUT')).toEqual([]);
    expect(bodiesOf(`${buildingsPath}/${shop.id}`, 'DELETE')).toEqual([]);
  });

  it("flags an unfinished date of the building's electrical check instead of clearing it", async () => {
    mockFireMeansApi();
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-building-edit'));
    const dialog = await screen.findByTestId('fire-building-dialog');
    const check = within(dialog).getByTestId('fire-building-electrical-check');
    await user.clear(check);
    await user.type(check, '12.03');
    await user.click(within(dialog).getByTestId('fire-building-save'));

    expect(
      (await within(dialog).findByTestId('fire-building-electrical-check-error')).textContent
    ).toBe('Alege o dată validă.');
    expect(bodiesOf(`${buildingsPath}/${office.id}`, 'PUT')).toEqual([]);
    expect(bodiesOf(`${buildingsPath}/${office.id}`, 'DELETE')).toEqual([]);
  });

  it('says so when the workplace became a mobile site meanwhile', async () => {
    mockFireMeansApi({
      saveBuilding: () => Response.json({ error: 'conflict', message: 'x' }, { status: 409 }),
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-building-edit'));
    const dialog = await screen.findByTestId('fire-building-dialog');
    await user.click(within(dialog).getByTestId('fire-building-save'));
    expect((await within(dialog).findByTestId('fire-building-error')).textContent).toBe(
      'Punctul de lucru a devenit un șantier temporar sau mobil, care nu are clădire.'
    );
  });

  it('reports a workplace archived meanwhile on the workplace field', async () => {
    mockFireMeansApi({
      createEquipment: () =>
        Response.json(
          {
            error: 'validation_error',
            message: 'x',
            issues: [{ path: 'workplaceId', message: 'x' }],
          },
          { status: 400 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await cardOf('Sediu social')).getByTestId('fire-equipment-add'));
    await user.selectOptions(await screen.findByTestId('fire-equipment-agent'), 'powder');
    await user.type(screen.getByTestId('fire-equipment-capacity'), '6');
    await user.click(screen.getByTestId('fire-equipment-save'));

    expect((await screen.findByTestId('fire-equipment-workplace-error')).textContent).toContain(
      'arhivat'
    );
  });

  it('lands on the first workplace without an extinguisher for ?focus=fire-equipment', async () => {
    mockFireMeansApi();
    const runtime = mount('?focus=fire-equipment');

    const dialog = await screen.findByTestId('fire-equipment-dialog');
    expect(within(dialog).getByTestId<HTMLSelectElement>('fire-equipment-workplace').value).toBe(
      shop.id
    );
    await waitFor(() => expect(document.activeElement?.id).toBe('fire-equipment-agent'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('gives a registered office where no activity takes place no card, and says why', async () => {
    mockFireMeansApi({
      workplaces: [{ ...office, officeHasActivity: false }, shop],
      equipment: [shopSand],
      installations: [],
      maintenanceItems: [],
      buildings: [],
    });
    const runtime = mount('?focus=fire-equipment');

    const notice = await screen.findByTestId('fire-means-office-without-activity');
    expect(notice.textContent).toContain(
      'La sediul social (Sediu social) nu se desfășoară activitate'
    );
    expect(notice.querySelector('a')?.textContent).toBe('Deschide punctele de lucru');
    expect(notice.querySelector('a')?.getAttribute('href')).toBe(
      `/clienti/${clientId}/detalii#puncte-de-lucru`
    );
    const cards = screen.getAllByTestId('fire-means-card');
    expect(cards).toHaveLength(1);
    expect(cards[0]!.textContent).toContain('Gelaterie Timișoara');

    const dialog = await screen.findByTestId('fire-equipment-dialog');
    expect(within(dialog).queryByTestId('fire-equipment-workplace')).toBeNull();
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('points to the details when the client has no workplace', async () => {
    mockFireMeansApi({
      workplaces: [],
      equipment: [],
      installations: [],
      maintenanceItems: [],
      buildings: [],
    });
    mount();

    const empty = await screen.findByTestId('fire-means-no-workplace');
    expect(
      within(empty).getByRole('link', { name: 'Adaugă un punct de lucru' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/detalii?focus=add-workplace`);
  });

  it('shows an archived client the means without add or row actions', async () => {
    mockFireMeansApi({ client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' } });
    mount();

    expect(await screen.findAllByTestId('fire-equipment-row')).toHaveLength(3);
    expect(screen.queryByTestId('fire-equipment-add')).toBeNull();
    expect(screen.queryByTestId('fire-installation-add')).toBeNull();
    expect(screen.queryByTestId('fire-equipment-actions')).toBeNull();
    expect(screen.queryByTestId('fire-building-edit')).toBeNull();
    expect(screen.getByTestId('fire-building-facts')).toBeTruthy();
  });
});

describe('client dangerous substances', () => {
  const card = async () => {
    await screen.findByTestId('fire-substances-state');
    return screen.getByTestId('fire-substances-card');
  };

  it('asks whether the client uses dangerous substances until a member says so', async () => {
    mockFireMeansApi({ substancesState: 'undecided' });
    mount();
    const user = userEvent.setup();

    const substances = await card();
    expect(within(substances).getByTestId('fire-substances-state').textContent).toBe('Nedecis');
    expect(within(substances).getByTestId('fire-substances-undecided')).toBeTruthy();
    expect(within(substances).queryByTestId('fire-substance-add')).toBeNull();

    await user.click(within(substances).getByText('Nu se utilizează substanțe periculoase'));
    await waitFor(() =>
      expect(bodiesOf(`${substancesPath}/state`, 'PUT')).toEqual([{ state: 'none' }])
    );
    expect(
      await screen.findByText('Am notat că clientul nu utilizează substanțe periculoase.')
    ).toBeTruthy();
  });

  it('cites the articles that ask for the list and opens the order on the Portal Legislativ', async () => {
    mockFireMeansApi({ substancesState: 'undecided' });
    mount();

    const substances = await card();
    expect(substances.textContent).toContain(
      'art.\u00a018\u00a0lit.\u00a0p) și art.\u00a020\u00a0alin.\u00a0(3)\u00a0lit.\u00a0g)'
    );
    const law = within(substances).getByTestId('fire-substances-law');
    expect(law.textContent).toBe('OMAI 163/2007');
    expect(law.getAttribute('href')).toBe(
      'https://legislatie.just.ro/Public/DetaliiDocument/80731#id_artA18'
    );
    expect(law.getAttribute('target')).toBe('_blank');
  });

  it('declares none without a list', async () => {
    mockFireMeansApi({ substancesState: 'none' });
    mount();

    const substances = await card();
    expect(within(substances).getByTestId('fire-substances-state').textContent).toBe(
      'Nu se utilizează'
    );
    expect(within(substances).getByTestId('fire-substances-none').textContent).toContain(
      'nu utilizează substanțe periculoase'
    );
    expect(within(substances).queryByTestId('fire-substance-add')).toBeNull();
  });

  it('lists the substances with the texts of their data sheet still to fill in', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [propane] });
    mount();

    const substances = await card();
    expect(within(substances).getByTestId('fire-substances-state').textContent).toBe('1 substanță');
    const row = within(substances).getByTestId('fire-substance-row');
    expect(row.textContent).toContain('Propan');
    expect(row.textContent).toContain('Flam. Gas 1, H220');
    expect(row.textContent).toContain('2 butelii de 11 kg');
    expect(within(row).getByTestId('fire-substance-details').textContent).toBe(
      '6 câmpuri de completat în document'
    );
    expect(
      within(substances)
        .getByTestId<HTMLInputElement>('fire-substances-choice-none')
        .querySelector('input')!.disabled
    ).toBe(true);
  });

  it('adds a substance with its fields and the data sheet texts typed', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    const substances = await card();
    expect(within(substances).getByTestId('fire-substances-empty')).toBeTruthy();
    await user.click(within(substances).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    expect(dialog.textContent).toContain('fișa cu date de securitate, secțiunea 9');
    expect(dialog.textContent).toContain('fișa cu date de securitate, secțiunile 4, 5 și 6');
    await user.click(within(dialog).getByTestId('fire-substance-save'));
    expect((await within(dialog).findByTestId('fire-substance-name-error')).textContent).toBe(
      'Scrie denumirea substanței.'
    );
    expect(within(dialog).queryByTestId('fire-substance-classification-error')).toBeNull();
    expect(within(dialog).queryByTestId('fire-substance-quantity-error')).toBeNull();

    await user.type(within(dialog).getByTestId('fire-substance-name'), 'Diluant');
    await user.type(
      within(dialog).getByTestId('fire-substance-classification'),
      'Flam. Liq. 2, H225'
    );
    await user.type(within(dialog).getByTestId('fire-substance-quantity'), '5 l');
    await user.type(within(dialog).getByTestId('fire-substance-storage'), 'Dulapul metalic');
    await user.click(within(dialog).getByTestId('fire-substance-save'));

    await waitFor(() =>
      expect(bodiesOf(substancesPath, 'POST')).toEqual([
        {
          name: 'Diluant',
          classification: 'Flam. Liq. 2, H225',
          quantity: '5 l',
          physicalChemicalProperties: null,
          identificationCodes: null,
          healthEnvironmentRisks: null,
          protectionMeans: null,
          interventionMeasures: null,
          extinguishingAgents: null,
          storagePlace: 'Dulapul metalic',
          handling: null,
        },
      ])
    );
    expect(await screen.findByText('Substanța a fost adăugată.')).toBeTruthy();
  });

  it('saves a substance by its name alone, its classification and quantity marked as what the documents need', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    expect(dialog.textContent).toContain(
      'Documentele SU cer câmpurile fără „opțional”. Poți salva și fără ele.'
    );
    const labelOf = (id: string) => dialog.querySelector(`label[for="${id}"]`)!.textContent;
    expect(labelOf('fire-substance-name')).toContain('(obligatoriu)');
    for (const id of ['fire-substance-classification', 'fire-substance-quantity']) {
      expect(labelOf(id)).not.toMatch(/obligatoriu|opțional/);
    }
    expect(labelOf('fire-substance-storage')).toContain('opțional');

    await user.type(within(dialog).getByTestId('fire-substance-name'), 'Diluant');
    await user.click(within(dialog).getByTestId('fire-substance-save'));
    await waitFor(() =>
      expect(bodiesOf(substancesPath, 'POST')).toEqual([
        expect.objectContaining({ name: 'Diluant', classification: null, quantity: null }),
      ])
    );
  });

  it('marks an entry incomplete while its classification or quantity is missing', async () => {
    mockFireMeansApi({
      substancesState: 'listed',
      substances: [
        propane,
        {
          ...propane,
          id: '5b2c3d4e-0000-4a6b-8c7d-9e0f1a2b3c4d',
          name: 'Diluant',
          classification: null,
          quantity: null,
        },
        {
          ...propane,
          id: '6c3d4e5f-0000-4a6b-8c7d-9e0f1a2b3c4d',
          name: 'Motorină',
          quantity: null,
        },
      ],
    });
    mount();

    const substances = await card();
    const [complete, unread, uncounted] = within(substances).getAllByTestId('fire-substance-row');
    expect(within(complete!).queryByTestId('fire-substance-incomplete')).toBeNull();
    expect(within(unread!).getByTestId('fire-substance-incomplete').textContent).toBe('Incompletă');
    expect(within(unread!).getByTestId('fire-substance-missing').textContent).toBe(
      'Lipsesc clasificarea și cantitatea'
    );
    expect(unread!.textContent).toContain('—');
    expect(within(uncounted!).getByTestId('fire-substance-missing').textContent).toBe(
      'Lipsește cantitatea'
    );
    expect(within(substances).getByTestId('fire-substances-incomplete').textContent).toContain(
      'Documentele SU nu se pot genera'
    );
  });

  it('opens the first incomplete entry at its first missing field for ?focus=fire-substances', async () => {
    mockFireMeansApi({
      substancesState: 'listed',
      substances: [propane, { ...propane, name: 'Diluant', quantity: null }],
    });
    const runtime = mount('?focus=fire-substances');

    const dialog = await screen.findByTestId('fire-substance-dialog');
    expect(within(dialog).getByTestId<HTMLInputElement>('fire-substance-name').value).toBe(
      'Diluant'
    );
    await waitFor(() => expect(document.activeElement?.id).toBe('fire-substance-quantity'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('edits a substance from its row, clearing a text', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [propane] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('2 butelii de 11 kg'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.clear(within(dialog).getByTestId('fire-substance-storage'));
    await user.click(within(dialog).getByTestId('fire-substance-save'));
    await waitFor(() =>
      expect(bodiesOf(`${substancesPath}/${propane.id}`, 'PUT')).toEqual([
        expect.objectContaining({
          name: 'Propan',
          identificationCodes: 'CAS 74-98-6',
          storagePlace: null,
        }),
      ])
    );
  });

  it('deletes after a confirmation that says the list then blocks the documents', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [propane] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('fire-substance-actions'));
    await user.click(await screen.findByTestId('fire-substance-delete'));
    const dialog = await screen.findByTestId('fire-substance-delete-dialog');
    expect(dialog.textContent).toContain('Este singura din listă');
    await user.click(within(dialog).getByTestId('fire-substance-delete-confirm'));
    await waitFor(() =>
      expect(bodiesOf(`${substancesPath}/${propane.id}`, 'DELETE')).toHaveLength(1)
    );
    expect(await screen.findByText('Substanța „Propan” a fost ștearsă.')).toBeTruthy();
  });

  it('says why none is refused while substances are listed', async () => {
    mockFireMeansApi({
      substancesState: 'undecided',
      saveState: () =>
        Response.json(
          { error: 'conflict', message: 'x', reason: 'substances_listed' },
          { status: 409 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByText('Nu se utilizează substanțe periculoase'));
    expect((await screen.findByTestId('fire-substances-error')).textContent).toContain('șterge-le');
  });

  it('says the choice was not saved when the answer carries no body', async () => {
    mockFireMeansApi({
      substancesState: 'undecided',
      saveState: () => new Response(null, { status: 502 }),
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByText('Nu se utilizează substanțe periculoase'));
    expect((await screen.findByTestId('fire-substances-error')).textContent).toContain(
      'Nu am putut salva alegerea'
    );
  });

  it('opens the dialog for ?focus=fire-substances when the list is chosen but empty', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    const runtime = mount('?focus=fire-substances');

    await screen.findByTestId('fire-substance-dialog');
    await waitFor(() => expect(document.activeElement?.id).toBe('fire-substance-name'));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
  });

  it('points at the choice for ?focus=fire-substances while undecided', async () => {
    mockFireMeansApi({ substancesState: 'undecided' });
    mount('?focus=fire-substances');

    await waitFor(() => expect(document.activeElement?.id).toBe('fire-substances-choice-none'));
    expect(screen.queryByTestId('fire-substance-dialog')).toBeNull();
  });

  it('is asked also of a client without workplaces', async () => {
    mockFireMeansApi({
      workplaces: [],
      equipment: [],
      installations: [],
      maintenanceItems: [],
      substancesState: 'undecided',
    });
    mount();

    await screen.findByTestId('fire-means-no-workplace');
    expect(await card()).toBeTruthy();
  });

  it('shows an archived client its substances without the choice or the actions', async () => {
    mockFireMeansApi({
      client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' },
      substancesState: 'listed',
      substances: [propane],
    });
    mount();

    const substances = await card();
    expect(within(substances).getByTestId('fire-substance-row')).toBeTruthy();
    expect(within(substances).queryByTestId('fire-substance-add')).toBeNull();
    expect(within(substances).queryByTestId('fire-substance-actions')).toBeNull();
    for (const input of within(substances).getAllByRole('radio')) {
      expect(input.matches(':disabled')).toBe(true);
    }
  });
});

describe('a substance filled in from its safety data sheet', () => {
  type Sent = { url: URL; body: Blob };
  const uploads: Sent[] = [];
  let answerUpload: () => { status: number; body: unknown };

  class FakeXhr {
    upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    status = 0;
    responseText = '';
    responseURL = '';
    private url = '';

    open(_method: string, url: URL | string) {
      this.url = String(url);
    }
    setRequestHeader() {}
    getResponseHeader() {
      return null;
    }
    abort() {}
    send(body: Blob) {
      uploads.push({ url: new URL(this.url), body });
      setTimeout(() => {
        const answer = answerUpload();
        this.status = answer.status;
        this.responseText = JSON.stringify(answer.body);
        this.responseURL = this.url;
        this.onload?.();
      }, 0);
    }
  }

  const draft = {
    name: 'Degresant Rapid DX-40',
    classification: 'Flam. Liq. 2, H225; Eye Irrit. 2, H319',
    physicalChemicalProperties: 'Lichid incolor; punct de inflamabilitate 13 °C.',
    identificationCodes: 'CAS 64-17-5, CE 200-578-6; UN 1993',
    healthEnvironmentRisks: 'Lichid și vapori foarte inflamabili; iritare gravă a ochilor.',
    protectionMeans: 'Ochelari de protecție; mănuși din cauciuc nitrilic.',
    interventionMeasures: null,
    extinguishingAgents: 'Spumă rezistentă la alcool, pulbere, CO2.',
    handling: 'Departe de surse de aprindere; în recipientul original închis.',
  };
  const read =
    (overrides: Record<string, unknown> = {}) =>
    () => ({ status: 200, body: { draft, droppedCodes: 0, credits: 3, ...overrides } });
  const sheet = new File(['%PDF-1.7'], 'FDS Degresant DX-40.pdf', { type: 'application/pdf' });

  beforeEach(() => {
    uploads.length = 0;
    answerUpload = read();
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
  });

  const card = async () => {
    await screen.findByTestId('fire-substances-state');
    return screen.getByTestId('fire-substances-card');
  };
  const value = (dialog: HTMLElement, id: string) =>
    within(dialog).getByTestId<HTMLInputElement | HTMLTextAreaElement>(id).value;

  it('fills the empty fields of a new substance from the sheet and marks them until edited', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    expect(within(dialog).getByTestId('fire-substance-sheet-offer').textContent).toContain(
      'Citirea folosește 3 credite AI.'
    );
    await user.type(within(dialog).getByTestId('fire-substance-quantity'), '2 bidoane de 5 l');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);

    const done = await within(dialog).findByTestId('fire-substance-sheet-done');
    expect(done.textContent).toContain('Am completat 8 câmpuri');
    expect(uploads[0]!.url.pathname).toBe(`/clients/${clientId}/fire-substances/read-safety-sheet`);
    expect(value(dialog, 'fire-substance-name')).toBe('Degresant Rapid DX-40');
    expect(value(dialog, 'fire-substance-classification')).toBe(draft.classification);
    expect(value(dialog, 'fire-substance-codes')).toBe(draft.identificationCodes);
    expect(value(dialog, 'fire-substance-quantity')).toBe('2 bidoane de 5 l');
    expect(value(dialog, 'fire-substance-storage')).toBe('');
    expect(value(dialog, 'fire-substance-intervention')).toBe('');
    expect(within(dialog).getByTestId('fire-substance-classification-from-sheet')).toBeTruthy();
    expect(within(dialog).queryByTestId('fire-substance-quantity-from-sheet')).toBeNull();
    expect(within(dialog).queryByTestId('fire-substance-intervention-from-sheet')).toBeNull();
    expect(within(dialog).queryByTestId('fire-substance-sheet-dropped')).toBeNull();

    await user.type(within(dialog).getByTestId('fire-substance-protection'), ' Mască.');
    expect(within(dialog).queryByTestId('fire-substance-protection-from-sheet')).toBeNull();

    await user.click(within(dialog).getByTestId('fire-substance-save'));
    await waitFor(() =>
      expect(bodiesOf(substancesPath, 'POST')).toEqual([
        expect.objectContaining({
          name: 'Degresant Rapid DX-40',
          classification: draft.classification,
          quantity: '2 bidoane de 5 l',
          protectionMeans: 'Ochelari de protecție; mănuși din cauciuc nitrilic. Mască.',
          storagePlace: null,
          interventionMeasures: null,
        }),
      ])
    );
  });

  it("keeps what the member wrote on an imported entry and offers the sheet's text beside it", async () => {
    const imported = {
      ...propane,
      name: 'Detergenți',
      classification: null,
      quantity: null,
      identificationCodes: null,
      storagePlace: null,
      protectionMeans: 'Ochelari de protecție; mănuși din cauciuc nitrilic.',
    };
    mockFireMeansApi({ substancesState: 'listed', substances: [imported] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Detergenți'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);

    const done = await within(dialog).findByTestId('fire-substance-sheet-done');
    expect(done.textContent).toContain(
      'La 1 câmp completat deja, fișa spune altceva: vezi sub el.'
    );
    expect(value(dialog, 'fire-substance-name')).toBe('Detergenți');
    expect(value(dialog, 'fire-substance-classification')).toBe(draft.classification);
    expect(within(dialog).queryByTestId('fire-substance-protection-sheet-offer')).toBeNull();
    const offer = within(dialog).getByTestId('fire-substance-name-sheet-offer');
    expect(offer.textContent).toContain('În fișă: Degresant Rapid DX-40');

    await user.click(within(dialog).getByTestId('fire-substance-name-take-sheet'));
    expect(value(dialog, 'fire-substance-name')).toBe('Degresant Rapid DX-40');
    expect(within(dialog).getByTestId('fire-substance-name-from-sheet')).toBeTruthy();
    expect(within(dialog).queryByTestId('fire-substance-name-sheet-offer')).toBeNull();
  });

  it('tells the member to check the codes the reading left out', async () => {
    answerUpload = read({ droppedCodes: 2 });
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);

    const dropped = await within(dialog).findByTestId('fire-substance-sheet-dropped');
    expect(dropped.textContent).toContain('Am lăsat deoparte 2 coduri');
  });

  it('says a scanned sheet is not read yet and that its credits came back', async () => {
    answerUpload = () => ({
      status: 422,
      body: {
        error: 'unprocessable',
        message: 'x',
        reason: 'safety_sheet_scanned',
        creditsRefunded: true,
      },
    });
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);

    const error = await within(dialog).findByTestId('fire-substance-sheet-error');
    expect(error.textContent).toContain('scanată sau fotografiată');
    expect(error.textContent).toContain('Creditele AI ți-au fost returnate.');
    expect(value(dialog, 'fire-substance-name')).toBe('');
  });

  it('refuses a file that is not a PDF without sending it', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup({ applyAccept: false });

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(
      within(dialog).getByTestId('fire-substance-sheet-input'),
      new File(['PK'], 'fisa.docx', { type: 'application/msword' })
    );

    const error = await within(dialog).findByTestId('fire-substance-sheet-error');
    expect(error.textContent).toContain('Fișa trebuie să fie un PDF');
    expect(uploads).toHaveLength(0);
  });

  it('never says the credits came back for a refusal that charged nothing', async () => {
    answerUpload = () => ({
      status: 503,
      body: { error: 'service_unavailable', message: 'x', reason: 'safety_sheet_unavailable' },
    });
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);

    const error = await within(dialog).findByTestId('fire-substance-sheet-error');
    expect(error.textContent).toContain('Nu am putut citi fișa acum.');
    expect(error.textContent).not.toContain('returnate');
  });

  it('asks for the balance again after a reading', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();
    const meRequests = () =>
      fetchMock.mock.calls.filter(([input]) => new URL(String(input)).pathname === '/me').length;

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    const before = meRequests();
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);
    await within(dialog).findByTestId('fire-substance-sheet-done');

    await waitFor(() => expect(meRequests()).toBeGreaterThan(before));
  });

  it('says the reading needs more credits than are left and keeps the button off', async () => {
    mockFireMeansApi({
      substancesState: 'listed',
      substances: [],
      me: meWithCredits({ left: 2, giftLeft: 0, used: 1498, state: 'near' }),
    });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    const offer = within(dialog).getByTestId('fire-substance-sheet-offer');
    await waitFor(() =>
      expect(within(offer).getByTestId('import-credits-line').dataset.short).toBe('true')
    );
    expect(within(offer).getByTestId('import-credits-line').textContent).toContain(
      'Citirea folosește 3 credite AI. Îți mai rămân 2'
    );
    expect(within(dialog).getByTestId('fire-substance-sheet-choose')).toHaveProperty(
      'disabled',
      true
    );
  });

  it('cannot be closed while a sheet is read, and says why', async () => {
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    answerUpload = read();
    vi.stubGlobal(
      'XMLHttpRequest',
      class extends FakeXhr {
        send(body: Blob) {
          void answered.then(() => super.send(body));
        }
      }
    );
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);
    const reading = await within(dialog).findByTestId('fire-substance-sheet-reading');
    expect(reading.textContent).toContain('Fereastra rămâne deschisă până se termină citirea');
    expect(within(dialog).getByTestId('fire-substance-cancel')).toHaveProperty('disabled', true);
    expect(within(dialog).queryByRole('button', { name: 'Închide' })).toBeNull();

    await user.keyboard('{Escape}');
    expect(screen.getByTestId('fire-substance-dialog')).toBeTruthy();

    answer();
    await within(dialog).findByTestId('fire-substance-sheet-done');
    expect(within(dialog).getByTestId('fire-substance-cancel')).toHaveProperty('disabled', false);
  });

  it('reads a second sheet over the first, keeping the marks of what only the first filled and leaving what the member wrote', async () => {
    mockFireMeansApi({ substancesState: 'listed', substances: [] });
    mount();
    const user = userEvent.setup();

    await user.click(within(await card()).getByTestId('fire-substance-add'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);
    await within(dialog).findByTestId('fire-substance-sheet-done');
    await user.clear(within(dialog).getByTestId('fire-substance-protection'));
    await user.type(within(dialog).getByTestId('fire-substance-protection'), 'Mănuși.');

    const choose = within(dialog).getByTestId('fire-substance-sheet-choose');
    await user.click(choose);
    expect(choose.textContent).toBe('Citește altă fișă');
    answerUpload = read({
      draft: {
        ...draft,
        name: 'Degresant Rapid DX-40 Plus',
        classification: null,
        protectionMeans: 'Ochelari de protecție.',
      },
    });
    // As the browser's picker does: the file arrives while the button keeps the focus.
    fireEvent.change(within(dialog).getByTestId('fire-substance-sheet-input'), {
      target: { files: [sheet] },
    });
    expect(document.activeElement).toBe(choose);
    await waitFor(() => expect(uploads).toHaveLength(2));
    await within(dialog).findByTestId('fire-substance-sheet-done');

    expect(document.activeElement).toBe(within(dialog).getByTestId('fire-substance-sheet-choose'));
    expect(value(dialog, 'fire-substance-name')).toBe('Degresant Rapid DX-40 Plus');
    expect(value(dialog, 'fire-substance-classification')).toBe(draft.classification);
    expect(within(dialog).getByTestId('fire-substance-classification-from-sheet')).toBeTruthy();
    expect(value(dialog, 'fire-substance-protection')).toBe('Mănuși.');
    expect(within(dialog).queryByTestId('fire-substance-protection-from-sheet')).toBeNull();
    expect(
      within(dialog).getByTestId('fire-substance-protection-sheet-offer').textContent
    ).toContain('În fișă: Ochelari de protecție.');
  });

  it('ties the mark and the offer to their field, and drops the offer once the field is edited', async () => {
    const imported = { ...propane, name: 'Detergenți', classification: null, quantity: null };
    mockFireMeansApi({ substancesState: 'listed', substances: [imported] });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByText('Detergenți'));
    const dialog = await screen.findByTestId('fire-substance-dialog');
    await user.upload(within(dialog).getByTestId('fire-substance-sheet-input'), sheet);
    await within(dialog).findByTestId('fire-substance-sheet-done');

    const describedBy = (id: string) =>
      within(dialog).getByTestId(id).getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(describedBy('fire-substance-classification')).toContain(
      'fire-substance-classification-from-sheet'
    );
    expect(describedBy('fire-substance-name')).toContain('fire-substance-name-sheet-offer');
    expect(document.getElementById('fire-substance-name-sheet-offer')?.textContent).toContain(
      'Degresant Rapid DX-40'
    );

    await user.clear(within(dialog).getByTestId('fire-substance-name'));
    expect(within(dialog).queryByTestId('fire-substance-name-sheet-offer')).toBeNull();
    expect(describedBy('fire-substance-name')).not.toContain('fire-substance-name-sheet-offer');
  });
});

describe('the sentences of a reading', () => {
  it('agree with one, a few and twenty', () => {
    expect(filledSentence(1)).toBe(
      'Am completat 1 câmp, marcat „Din fișă”. Verifică-l înainte să salvezi.'
    );
    expect(filledSentence(2)).toContain('Am completat 2 câmpuri, marcate „Din fișă”');
    expect(filledSentence(20)).toContain('Am completat 20 de câmpuri, marcate');
    expect(offeredSentence(1)).toBe('La 1 câmp completat deja, fișa spune altceva: vezi sub el.');
    expect(offeredSentence(2)).toContain('La 2 câmpuri completate deja');
    expect(offeredSentence(20)).toContain('La 20 de câmpuri completate deja');
    expect(droppedSentence(1)).toContain(
      'un cod (o frază H sau un număr CAS, CE sau ONU) pe care nu l-am găsit'
    );
    expect(droppedSentence(2)).toContain(
      '2 coduri (fraze H, numere CAS, CE sau ONU) pe care nu le-am găsit'
    );
    expect(droppedSentence(20)).toContain('20 de coduri');
  });
});
