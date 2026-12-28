import {
  combineRiskSheetAnswers,
  emptyRiskSheetAnswers,
  type RiskSheetAnswers,
  riskSheetLongTextMaxLength,
  type RiskSheetResponse,
  riskSheetShortTextMaxLength,
  type RiskSheetSuggestion,
  riskSheetWorkKindAnswers,
  riskSheetWorkSources,
  unansweredRiskSheetQuestions,
} from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  employeeRecord,
  jobPositionRecord,
  workplaceListItem,
} from '@/test/records';
import { noRiskZones, riskZonesPath } from '@/test/risk-zones';

const sampleClient = clientRecord();

const seller = jobPositionRecord({
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  name: 'Vânzător',
  employeeCount: 3,
});
const baker = jobPositionRecord({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  name: 'Brutar',
  riskSheetUnansweredCount: 0,
});

const shop = workplaceListItem({
  id: '3f6c2a1e-8b4d-4c7e-9a2f-5d1e0b3c4a6f',
  name: 'Magazin',
  isRegisteredOffice: false,
  sanitaryFacilities: ['changing_room', 'washbasin', 'toilet'],
  sufficientLighting: true,
  lightingKind: 'mixed',
  roomSizeVaries: false,
  roomLengthM: 9,
  roomWidthM: 6,
  roomHeightM: 3,
  currentEmployeeCount: 3,
});

const positionsPath = `/clients/${clientId}/job-positions`;
const sellerPath = `${positionsPath}/${seller.id}`;
const sellerPage = `/clienti/${clientId}/posturi/${seller.id}`;
const sheetPath = `${sellerPath}/risk-factor-sheet`;

const officeAnswers = combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['office'] }));
const completeAnswers: RiskSheetAnswers = {
  ...emptyRiskSheetAnswers,
  ...officeAnswers,
  collectiveProtection: 'nu este cazul',
};

function sheetOf(
  answers: RiskSheetAnswers,
  { suggestions = [] as RiskSheetSuggestion[], started = true } = {}
): RiskSheetResponse {
  return {
    riskSheet: {
      jobPositionId: seller.id,
      answers,
      unanswered: unansweredRiskSheetQuestions(answers),
      updatedAt: started ? '2026-12-10T10:00:00.000Z' : null,
    },
    suggestions,
    dismissedSuggestions: [],
    workplaceIds: [shop.id],
  };
}

const answered = (partial: Partial<RiskSheetAnswers>): RiskSheetAnswers => ({
  ...emptyRiskSheetAnswers,
  ...partial,
});

const burn: RiskSheetSuggestion = {
  id: '0123456789abcdef',
  question: 'risks',
  basis: 'risk_factors',
  answers: { risks: ['electrocution', 'burn'] },
  evidence: ['Contact cu suprafețe fierbinți: tăvi, vitrină caldă'],
};

function mockSheetApi(
  sheet: RiskSheetResponse,
  {
    baker: bakerSheet,
    save,
    workplace = shop,
    workplaces = () => Response.json({ items: [workplace], unassignedEmployeeCount: 0 }),
  }: {
    baker?: RiskSheetResponse;
    save?: () => Response;
    workplace?: typeof shop;
    workplaces?: () => Response | Promise<Response>;
  } = {}
) {
  let current = sheet;
  mockApi((init, url) => {
    const { pathname } = url;
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
    if (pathname === positionsPath) {
      return Response.json({
        items: [
          {
            ...seller,
            riskSheetUnansweredCount: current.riskSheet.unanswered.length,
            riskSheetStarted: current.riskSheet.updatedAt !== null,
          },
          baker,
        ],
      });
    }
    if (pathname === `/clients/${clientId}/workplaces`) return workplaces();
    if (pathname === `/clients/${clientId}/workplaces/${workplace.id}` && method === 'PUT') {
      return Response.json({ workplace });
    }
    if (pathname === sellerPath && method === 'PUT') return Response.json({ jobPosition: seller });
    if (pathname.endsWith('/equipment')) {
      return Response.json({ items: [], needsProtectiveEquipment: null });
    }
    if (pathname.endsWith('/instructions')) return Response.json({ items: [] });
    if (pathname.endsWith('/risk-evaluation')) return Response.json({ evaluation: null });
    if (pathname === `${positionsPath}/${baker.id}/risk-factor-sheet` && bakerSheet) {
      return Response.json(bakerSheet);
    }
    if (pathname === sheetPath && method === 'GET') return Response.json(current);
    if (pathname === sheetPath && method === 'PATCH') {
      if (save) return save();
      const body = JSON.parse(String(init?.body)) as Partial<RiskSheetAnswers>;
      current = sheetOf(
        { ...current.riskSheet.answers, ...body },
        {
          suggestions: current.suggestions,
        }
      );
      return Response.json(current);
    }
    const suggestion = pathname.match(/\/suggestions\/([^/]+)\/(accept|dismiss)$/);
    if (suggestion && method === 'POST') {
      const [, id, action] = suggestion;
      const offered = current.suggestions.find((item) => item.id === id)!;
      current = sheetOf(
        action === 'accept'
          ? { ...current.riskSheet.answers, ...offered.answers }
          : current.riskSheet.answers,
        { suggestions: current.suggestions.filter((item) => item.id !== id) }
      );
      return Response.json(current);
    }
    if (pathname.startsWith('/clients/') && pathname.endsWith('/documents/readiness')) {
      return Response.json({ items: [] });
    }
  });
}

const byId = (id: string) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No element #${id}`);
  return element;
};

const mount = (path = sellerPage) => mountApp(authFixture(makeSession()).client, path);

installFetchMock();

const tickedRows = (changes: HTMLElement) =>
  Object.fromEntries(
    within(changes)
      .getAllByRole('checkbox')
      .map((box) => [
        box.getAttribute('aria-label')!.replace('Schimbă: ', ''),
        box.getAttribute('aria-checked') === 'true',
      ])
  );

describe("a post's risk-factor sheet", () => {
  const refuseSave = () =>
    Response.json({ error: 'conflict', reason: 'client_archived' }, { status: 409 });

  it('shows a failed save outside the scrolling work preview', async () => {
    mockSheetApi(sheetOf(emptyRiskSheetAnswers, { started: false }), { save: refuseSave });
    mount();
    const user = userEvent.setup();
    await screen.findByTestId('risk-sheet-empty');
    await user.click(byId('risk-sheet-kind-office'));
    await user.click(screen.getByTestId('risk-sheet-see-answers'));
    const dialog = within(await screen.findByTestId('risk-sheet-work-dialog'));
    const body = dialog.getByTestId('risk-sheet-work-preview').closest('[data-slot=dialog-body]');
    expect(body).toBeTruthy();
    await user.click(dialog.getByTestId('risk-sheet-work-apply'));
    const error = await dialog.findByTestId('risk-sheet-work-error');
    expect(error.textContent).toContain('Clientul este arhivat');
    expect(body?.contains(error)).toBe(false);
  });

  it('shows a failed save outside the scrolling answers', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)), { save: refuseSave });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-sheet-edit-load'));
    const dialog = within(await screen.findByTestId('risk-sheet-dialog-load'));
    const preset = dialog.getByTestId('risk-sheet-load-preset');
    const body = preset.closest('[data-slot=dialog-body]');
    expect(body).toBeTruthy();
    await user.selectOptions(preset, 'warehouse');
    await user.click(dialog.getByTestId('risk-sheet-dialog-save'));
    const error = await dialog.findByTestId('risk-sheet-dialog-error');
    expect(error.textContent).toContain('Clientul este arhivat');
    expect(body?.contains(error)).toBe(false);
  });

  it('starts from the kinds of work ticked, shows the answers, and saves them with what the client is asked', async () => {
    mockSheetApi(sheetOf(emptyRiskSheetAnswers, { started: false }));
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('risk-sheet-card');
    await within(card).findByTestId('risk-sheet-state');
    expect(within(card).getByTestId('risk-sheet-state').textContent).toBe('De completat');
    expect(
      within(card).getByText(riskSheetWorkKindAnswers.office.answers.operations!)
    ).toBeTruthy();
    await user.click(byId('risk-sheet-kind-office'));
    await user.click(byId('risk-sheet-extra-company_vehicle'));
    await user.click(within(card).getByTestId('risk-sheet-see-answers'));

    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    expect(within(dialog).getByTestId('risk-sheet-work-preview').textContent).toContain(
      'Efort mic; poziție așezat'
    );
    expect(within(dialog).getByTestId('risk-sheet-work-client').textContent).toBe(
      'Îl întrebi pe client: categoria permisului și protecție colectivă'
    );
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    const combined = combineRiskSheetAnswers(
      riskSheetWorkSources({ kinds: ['office'], extras: ['company_vehicle'] })
    );
    expect(bodiesOf(sheetPath, 'PATCH')[0]).toEqual(
      Object.fromEntries(Object.entries(combined).filter(([, value]) => value !== null))
    );
    await waitFor(() =>
      expect(within(card).getByTestId('risk-sheet-state').textContent).toBe('2 răspunsuri lipsă')
    );
    expect(within(card).getByTestId('risk-sheet-todo').textContent).toContain(
      'Documentul 14 așteaptă 2 răspunsuri.'
    );
  });

  it("counts every question a kind of work leaves open, the client's among them, in one dialog", async () => {
    mockSheetApi(sheetOf(emptyRiskSheetAnswers, { started: false }));
    mount();
    const user = userEvent.setup();
    const retail = answered(combineRiskSheetAnswers(riskSheetWorkSources({ kinds: ['retail'] })));
    const open = unansweredRiskSheetQuestions(retail).length;

    await screen.findByTestId('risk-sheet-empty');
    await user.click(byId('risk-sheet-kind-retail'));
    await user.click(screen.getByTestId('risk-sheet-see-answers'));
    await user.click(
      within(await screen.findByTestId('risk-sheet-work-dialog')).getByTestId(
        'risk-sheet-work-apply'
      )
    );
    const card = await screen.findByTestId('risk-sheet-card');
    await waitFor(() =>
      expect(within(card).getByTestId('risk-sheet-state').textContent).toBe(
        `${open} răspunsuri lipsă`
      )
    );
    expect(within(card).getByTestId('risk-sheet-todo').textContent).toContain(
      `Documentul 14 așteaptă ${open} răspunsuri.`
    );
    await user.click(within(card).getByTestId('risk-sheet-answer-missing'));
    const dialog = await screen.findByTestId('risk-sheet-client-dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('Răspunsurile lipsă');
    expect(within(dialog).getByTestId('risk-sheet-foodSector-yes')).toBeTruthy();
  });

  it('says the workplace is missing once the post has every answer', async () => {
    mockSheetApi(sheetOf(completeAnswers), {
      workplace: { ...shop, sanitaryFacilities: null, sufficientLighting: null },
    });
    mount();

    const card = await screen.findByTestId('risk-sheet-card');
    expect((await within(card).findByTestId('risk-sheet-state')).textContent).toBe(
      'Lipsește punctul de lucru'
    );
    expect(within(card).queryByTestId('risk-sheet-todo')).toBeNull();
    expect((await screen.findByTestId('risk-sheet-workplace')).textContent).toContain(
      'De completat: anexele igienico-sanitare, iluminatul'
    );
  });

  it('adds a suggestion from the section through accept alone', async () => {
    mockSheetApi(
      sheetOf(answered({ ...completeAnswers, risks: ['electrocution'] }), { suggestions: [burn] })
    );
    mount();
    const user = userEvent.setup();

    const risks = await screen.findByTestId('risk-sheet-group-risks');
    await user.click(within(risks).getByTestId('risk-sheet-suggestion-accept'));

    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${burn.id}/accept`, 'POST')).toHaveLength(1)
    );
    expect(bodiesOf(sheetPath, 'PATCH')).toEqual([]);
    await waitFor(() => expect(risks.textContent).toContain('ardere'));
    expect(within(risks).queryByTestId('risk-sheet-suggestion')).toBeNull();
    expect(screen.getByTestId('risk-sheet-state').textContent).toBe('Completă');
  });

  it("copies another post's sheet as a whole", async () => {
    const bakerAnswers = answered({ ...officeAnswers, foodSector: true });
    mockSheetApi(sheetOf(emptyRiskSheetAnswers, { started: false }), {
      baker: {
        ...sheetOf(bakerAnswers),
        riskSheet: { ...sheetOf(bakerAnswers).riskSheet, jobPositionId: baker.id },
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-copy'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId(`risk-sheet-post-${baker.id}`));
    await waitFor(() =>
      expect(within(dialog).getByTestId('risk-sheet-work-preview').textContent).toContain(
        'sectorul alimentar'
      )
    );
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    expect(bodiesOf(sheetPath, 'PATCH')[0]).toMatchObject({ foodSector: true });
  });

  it('ticks the rows that only add, leaves those that replace unticked, and changes only those ticked', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId('risk-sheet-kind-office'));
    await user.click(byId('risk-sheet-kind-retail'));
    const changes = within(dialog).getByTestId('risk-sheet-work-changes');
    expect(changes.textContent).toContain('Sunt bifate cele care doar adaugă');
    expect(tickedRows(changes)).toMatchObject({
      'Operațiuni executate': true,
      'Poziția de lucru': false,
      'Efort fizic': false,
    });
    await user.click(
      within(changes).getByRole('checkbox', { name: 'Schimbă: Operațiuni executate' })
    );
    await user.click(within(changes).getByRole('checkbox', { name: 'Schimbă: Poziția de lucru' }));
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    const [body] = bodiesOf(sheetPath, 'PATCH') as Record<string, unknown>[];
    expect(body).not.toHaveProperty('physicalEffort');
    expect(body).not.toHaveProperty('operations');
    expect(body).toMatchObject({ posture: 'mixed' });
  });

  it('adds what an „În plus” item alone brings, ticking its own yes and what only adds', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId('risk-sheet-extra-company_vehicle'));
    const changes = within(dialog).getByTestId('risk-sheet-work-changes');
    expect(tickedRows(changes)).toEqual({
      'Alte riscuri': true,
      'Conduce mașina firmei': true,
      'Operațiuni executate': true,
      'Unde se lucrează': true,
      'Deplasări pe teren': false,
    });
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    expect(bodiesOf(sheetPath, 'PATCH')[0]).toMatchObject({
      drivesCompanyVehicle: true,
      operations: `${officeAnswers.operations}, deplasări cu mașina firmei`,
    });
    expect(bodiesOf(sheetPath, 'PATCH')[0]).not.toHaveProperty('fieldTrips');
    expect(bodiesOf(sheetPath, 'PATCH')[0]).not.toHaveProperty('fieldTripsDescription');
  });

  it('leaves unticked a „nu” that a kind of work would turn to „da”', async () => {
    mockSheetApi(
      sheetOf(
        answered({
          ...officeAnswers,
          teamWork: false,
          organizedBreaks: false,
        })
      )
    );
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId('risk-sheet-kind-office'));
    const changes = within(dialog).getByTestId('risk-sheet-work-changes');
    expect(tickedRows(changes)).toEqual({ 'Lucru în echipă': false, 'Pauze organizate': false });
    expect(within(dialog).getByTestId<HTMLButtonElement>('risk-sheet-work-apply').disabled).toBe(
      true
    );
  });

  it('fills a follow-up only while the answer that opens it is ticked', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId('risk-sheet-extra-field_work'));
    const changes = within(dialog).getByTestId('risk-sheet-work-changes');
    expect(tickedRows(changes)).toEqual({ 'Deplasări pe teren': true });
    const trips = within(changes).getByRole('checkbox', { name: /^Schimbă: Deplasări/ });
    const apply = within(dialog).getByTestId<HTMLButtonElement>('risk-sheet-work-apply');
    await user.click(trips);
    expect(apply.disabled).toBe(true);
    await user.click(trips);
    await user.click(apply);

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    expect(bodiesOf(sheetPath, 'PATCH')).toEqual([
      {
        fieldTrips: true,
        fieldTripsDescription: 'lucrări sau întâlniri la sediul clienților',
      },
    ]);
  });

  it('keeps an answer the addition would make too long, and says so', async () => {
    const operations = 'x'.repeat(riskSheetLongTextMaxLength - 5);
    mockSheetApi(sheetOf(answered({ ...officeAnswers, operations })));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId('risk-sheet-extra-company_vehicle'));
    expect(within(dialog).getByTestId('risk-sheet-work-too-long').textContent).toContain(
      'Nu încape: Operațiuni executate.'
    );
    expect(tickedRows(within(dialog).getByTestId('risk-sheet-work-changes'))).not.toHaveProperty(
      'Operațiuni executate'
    );
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    expect(bodiesOf(sheetPath, 'PATCH')[0]).not.toHaveProperty('operations');
  });

  const paperDust = { name: 'praf de hârtie', exposure: 'below_limit' as const };
  const quartzDust = { name: 'praf de cuarț', exposure: 'not_measured' as const };
  const chemical = (name: string, carcinogenic: boolean) => ({
    name,
    exposure: 'not_measured' as const,
    veryDangerous: false,
    carcinogenic,
    absorbedThroughSkin: false,
  });
  it.each([
    {
      name: 'a copied carcinogenic dust',
      post: { dusts: [paperDust] },
      copied: { dusts: [paperDust, quartzDust], carcinogens: 'praf de cuarț' },
      row: 'Pulberi',
      saved: { dusts: [paperDust, quartzDust], carcinogens: 'praf de cuarț' },
    },
    {
      name: 'a copied carcinogenic agent',
      post: { chemicalAgents: [chemical('toner', false)] },
      copied: {
        chemicalAgents: [chemical('toner', false), chemical('benzen', true)],
        carcinogens: 'benzen',
      },
      row: 'Agenți chimici',
      saved: {
        chemicalAgents: [chemical('toner', false), chemical('benzen', true)],
        carcinogens: 'benzen',
      },
    },
    {
      name: 'a carcinogenic dust filling an empty answer',
      post: { dusts: null },
      copied: { dusts: [quartzDust], carcinogens: null },
      row: 'Pulberi',
      saved: { dusts: [quartzDust], carcinogens: null },
    },
  ])(
    'keeps „nu este cazul” for carcinogens beside $name until both rows are ticked',
    async ({ post, copied, row, saved }) => {
      const mine = answered({ ...officeAnswers, carcinogens: 'nu este cazul', ...post });
      const bakers = answered({ ...officeAnswers, ...copied });
      mockSheetApi(sheetOf(mine), {
        baker: {
          ...sheetOf(bakers),
          riskSheet: { ...sheetOf(bakers).riskSheet, jobPositionId: baker.id },
        },
      });
      mount();
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('risk-sheet-refill'));
      const dialog = await screen.findByTestId('risk-sheet-work-dialog');
      await user.click(byId(`risk-sheet-post-${baker.id}`));
      const changes = await within(dialog).findByTestId('risk-sheet-work-changes');
      expect(tickedRows(changes)).toMatchObject({ [row]: false, 'Noxe cancerigene': false });
      expect(
        within(changes)
          .getAllByTestId('risk-sheet-work-together')
          .map((note) => note.textContent)
          .sort()
      ).toEqual(
        [`se schimbă împreună cu ${row}`, 'se schimbă împreună cu Noxe cancerigene'].sort()
      );

      const box = (label: string) =>
        within(changes).getByRole('checkbox', { name: `Schimbă: ${label}` });
      await user.click(box(row));
      expect(tickedRows(changes)).toMatchObject({ [row]: true, 'Noxe cancerigene': true });
      await user.click(box('Noxe cancerigene'));
      expect(tickedRows(changes)).toMatchObject({ [row]: false, 'Noxe cancerigene': false });
      await user.click(box('Noxe cancerigene'));
      expect(tickedRows(changes)).toMatchObject({ [row]: true, 'Noxe cancerigene': true });
      await user.click(box(row));
      expect(tickedRows(changes)).toMatchObject({ [row]: false, 'Noxe cancerigene': false });
      await user.click(box(row));
      await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

      await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
      expect(bodiesOf(sheetPath, 'PATCH')[0]).toMatchObject(saved);
    }
  );

  it('ticks a carcinogenic dust and agent together with the carcinogens', async () => {
    const mine = answered({
      ...officeAnswers,
      carcinogens: 'nu este cazul',
      dusts: [paperDust],
      chemicalAgents: [chemical('toner', false)],
    });
    const bakers = answered({
      ...officeAnswers,
      dusts: [paperDust, quartzDust],
      chemicalAgents: [chemical('toner', false), chemical('benzen', true)],
      carcinogens: 'praf de cuarț; benzen',
    });
    mockSheetApi(sheetOf(mine), {
      baker: {
        ...sheetOf(bakers),
        riskSheet: { ...sheetOf(bakers).riskSheet, jobPositionId: baker.id },
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId(`risk-sheet-post-${baker.id}`));
    const changes = await within(dialog).findByTestId('risk-sheet-work-changes');
    const group = { Pulberi: false, 'Agenți chimici': false, 'Noxe cancerigene': false };
    expect(tickedRows(changes)).toMatchObject(group);
    expect(
      within(changes)
        .getAllByTestId('risk-sheet-work-together')
        .map((note) => note.textContent)
    ).toContain('se schimbă împreună cu Agenți chimici și Pulberi');

    const box = (label: string) =>
      within(changes).getByRole('checkbox', { name: `Schimbă: ${label}` });
    await user.click(box('Pulberi'));
    expect(tickedRows(changes)).toMatchObject({
      Pulberi: true,
      'Agenți chimici': true,
      'Noxe cancerigene': true,
    });
    await user.click(box('Agenți chimici'));
    expect(tickedRows(changes)).toMatchObject(group);
    await user.click(box('Noxe cancerigene'));
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    expect(bodiesOf(sheetPath, 'PATCH')[0]).toMatchObject({
      dusts: [paperDust, quartzDust],
      chemicalAgents: [chemical('toner', false), chemical('benzen', true)],
    });
  });

  it('saves neither the dust nor the carcinogens while their rows stay unticked', async () => {
    const mine = answered({ ...officeAnswers, carcinogens: 'nu este cazul', dusts: null });
    const bakers = answered({
      ...officeAnswers,
      dusts: [quartzDust],
      carcinogens: null,
      hoursPerDay: 6,
    });
    mockSheetApi(sheetOf(mine), {
      baker: {
        ...sheetOf(bakers),
        riskSheet: { ...sheetOf(bakers).riskSheet, jobPositionId: baker.id },
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-refill'));
    const dialog = await screen.findByTestId('risk-sheet-work-dialog');
    await user.click(byId(`risk-sheet-post-${baker.id}`));
    const changes = await within(dialog).findByTestId('risk-sheet-work-changes');
    await user.click(within(changes).getByRole('checkbox', { name: 'Schimbă: Ore pe zi' }));
    await user.click(within(dialog).getByTestId('risk-sheet-work-apply'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    const [body] = bodiesOf(sheetPath, 'PATCH') as Record<string, unknown>[];
    expect(body).not.toHaveProperty('dusts');
    expect(body).not.toHaveProperty('carcinogens');
  });

  it('refreshes the suggestions once the post itself is saved', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    await screen.findByTestId('risk-sheet-card');
    await waitFor(() => expect(requestsTo(sheetPath, 'GET')).toHaveLength(1));
    await user.click(screen.getByTestId('job-position-edit'));
    await user.click(
      within(await screen.findByTestId('job-position-dialog')).getByTestId('job-position-save')
    );

    await waitFor(() => expect(requestsTo(sheetPath, 'GET')).toHaveLength(2));
  });

  it('names no state while the workplaces it describes are unknown, and offers to load them again', async () => {
    mockSheetApi(sheetOf(completeAnswers), {
      workplaces: () => Response.json({ error: 'internal' }, { status: 500 }),
    });
    mount();

    const status = await screen.findByTestId('risk-sheet-workplace-status');
    expect(
      await within(status).findByText(
        'Nu am putut încărca punctele de lucru pe care le descrie fișa.'
      )
    ).toBeTruthy();
    expect(within(status).getByRole('button', { name: /Încearcă din nou/ })).toBeTruthy();
    expect(screen.queryByTestId('risk-sheet-state')).toBeNull();
  });

  it('names no state while the workplaces it describes load', async () => {
    mockSheetApi(sheetOf(completeAnswers), { workplaces: () => new Promise<Response>(() => {}) });
    mount();

    expect(await screen.findByTestId('risk-sheet-workplace-status')).toBeTruthy();
    expect(screen.queryByTestId('risk-sheet-state')).toBeNull();
  });

  it("answers the client's questions in one dialog, sending only those, and adds a suggestion by itself", async () => {
    const answers = answered({
      ...officeAnswers,
      licenceCategory: null,
      collectiveProtection: null,
    });
    const shield: RiskSheetSuggestion = {
      id: 'fedcba9876543210',
      question: 'collectiveProtection',
      basis: 'technical_measures',
      answers: { collectiveProtection: 'geam de protecție la vitrina caldă' },
      evidence: ['Montarea unui geam de protecție la vitrina caldă'],
    };
    mockSheetApi(sheetOf(answers, { suggestions: [shield] }));
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('risk-sheet-card');
    await within(card).findByTestId('risk-sheet-state');
    expect(within(card).getByTestId('risk-sheet-state').textContent).toBe('1 răspuns lipsă');
    await user.click(within(card).getByTestId('risk-sheet-answer-missing'));
    const dialog = await screen.findByTestId('risk-sheet-client-dialog');
    expect(within(dialog).getByText(/Măsură tehnică din fișa de evaluare/)).toBeTruthy();
    await user.click(within(dialog).getByTestId('risk-sheet-suggestion-accept'));

    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${shield.id}/accept`, 'POST')).toHaveLength(1)
    );
    expect(bodiesOf(sheetPath, 'PATCH')).toEqual([]);
    await waitFor(() =>
      expect(
        within(dialog).getByTestId<HTMLTextAreaElement>('risk-sheet-collectiveProtection').value
      ).toBe('geam de protecție la vitrina caldă')
    );
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));
    await waitFor(() => expect(screen.queryByTestId('risk-sheet-client-dialog')).toBeNull());
    expect(bodiesOf(sheetPath, 'PATCH')).toEqual([]);
  });

  it('keeps what was typed when a suggestion is set aside, and joins an accepted one to it', async () => {
    const shield: RiskSheetSuggestion = {
      id: 'fedcba9876543210',
      question: 'collectiveProtection',
      basis: 'technical_measures',
      answers: { collectiveProtection: 'geam de protecție' },
      evidence: ['Montarea unui geam de protecție'],
    };
    const screenGuard: RiskSheetSuggestion = {
      ...shield,
      id: '0fedcba987654321',
      answers: { collectiveProtection: 'paravan' },
    };
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, collectiveProtection: null }), {
        suggestions: [shield, screenGuard],
      })
    );
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-answer-missing'));
    const dialog = await screen.findByTestId('risk-sheet-client-dialog');
    const field = within(dialog).getByTestId<HTMLTextAreaElement>(
      'risk-sheet-collectiveProtection'
    );
    await user.type(field, 'hotă');
    await user.click(within(dialog).getAllByTestId('risk-sheet-suggestion-dismiss')[1]!);
    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${screenGuard.id}/dismiss`, 'POST')).toHaveLength(
        1
      )
    );
    expect(field.value).toBe('hotă');
    await user.click(within(dialog).getByTestId('risk-sheet-suggestion-accept'));
    await waitFor(() => expect(field.value).toBe('hotă, geam de protecție'));
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() =>
      expect(bodiesOf(sheetPath, 'PATCH')).toEqual([
        { collectiveProtection: 'hotă, geam de protecție' },
      ])
    );
  });

  const offer = (
    id: string,
    question: RiskSheetSuggestion['question'],
    answers: RiskSheetSuggestion['answers']
  ): RiskSheetSuggestion => ({
    id,
    question,
    basis: 'risk_factors',
    answers,
    evidence: ['Din fișa de evaluare'],
  });
  const agent = (name: string) => ({
    name,
    exposure: 'not_measured' as const,
    veryDangerous: false,
    carcinogenic: false,
    absorbedThroughSkin: false,
  });

  const openClientDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByTestId('risk-sheet-answer-missing'));
    return screen.findByTestId('risk-sheet-client-dialog');
  };
  const acceptIn = async (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    word: string
  ) => {
    const line = within(dialog)
      .getAllByTestId('risk-sheet-suggestion')
      .find((item) => item.textContent?.includes(word))!;
    const button = within(line).getByTestId<HTMLButtonElement>('risk-sheet-suggestion-accept');
    await waitFor(() => expect(button.disabled).toBe(false));
    await user.click(button);
  };

  it('adds only its own agent to a list being edited, every edit kept', async () => {
    const petrol = agent('benzină');
    const glue = agent('adezivi');
    const first = offer('1111111111111111', 'chemicalAgents', { chemicalAgents: [petrol] });
    const second = offer('2222222222222222', 'chemicalAgents', {
      chemicalAgents: [petrol, glue],
    });
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, chemicalAgents: null }), {
        suggestions: [first, second],
      })
    );
    mount();
    const user = userEvent.setup();
    const dialog = await openClientDialog(user);

    await acceptIn(user, dialog, 'benzinăDin');
    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${first.id}/accept`, 'POST')).toHaveLength(1)
    );
    await user.selectOptions(
      await within(dialog).findByTestId('risk-sheet-chemicalAgents-exposure'),
      'below_limit'
    );
    await acceptIn(user, dialog, 'adezivi');
    await waitFor(() =>
      expect(
        within(dialog)
          .getAllByTestId<HTMLInputElement>('risk-sheet-chemicalAgents-name')
          .map((input) => input.value)
      ).toEqual(['benzină', 'adezivi'])
    );
    expect(
      within(dialog).getAllByTestId<HTMLSelectElement>('risk-sheet-chemicalAgents-exposure')[0]!
        .value
    ).toBe('below_limit');
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() =>
      expect(bodiesOf(sheetPath, 'PATCH')).toEqual([
        expect.objectContaining({
          chemicalAgents: [{ ...petrol, exposure: 'below_limit' }, glue],
        }),
      ])
    );
  });

  it('keeps an agent row not named yet, with its exposure and ticks, when a suggestion is added', async () => {
    const glue = agent('adezivi');
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, chemicalAgents: null }), {
        suggestions: [offer('9999999999999999', 'chemicalAgents', { chemicalAgents: [glue] })],
      })
    );
    mount();
    const user = userEvent.setup();
    const dialog = await openClientDialog(user);

    await user.click(within(dialog).getByTestId('risk-sheet-chemicalAgents-add'));
    await user.selectOptions(
      within(dialog).getByTestId('risk-sheet-chemicalAgents-exposure'),
      'above_limit'
    );
    await user.click(within(dialog).getByTestId('risk-sheet-chemicalAgents-carcinogenic'));
    await acceptIn(user, dialog, 'adezivi');

    await waitFor(() =>
      expect(
        within(dialog)
          .getAllByTestId<HTMLInputElement>('risk-sheet-chemicalAgents-name')
          .map((input) => input.value)
      ).toEqual(['', 'adezivi'])
    );
    expect(
      within(dialog)
        .getAllByTestId<HTMLSelectElement>('risk-sheet-chemicalAgents-exposure')
        .map((select) => select.value)
    ).toEqual(['above_limit', 'not_measured']);
    expect(
      within(dialog)
        .getAllByTestId('risk-sheet-chemicalAgents-carcinogenic')
        .map((box) => box.getAttribute('aria-checked') ?? String((box as HTMLInputElement).checked))
    ).toEqual(['true', 'false']);
  });

  it('adds only its own box and its own part, leaving what was unticked or deleted out', async () => {
    const shock = offer('3333333333333333', 'risks', { risks: ['electrocution', 'burn'] });
    const cut = offer('4444444444444444', 'risks', { risks: ['cut'] });
    const hits = offer('5555555555555555', 'otherRisks', { otherRisks: 'lovire, tăiere' });
    const burns = offer('6666666666666666', 'otherRisks', { otherRisks: 'arsuri' });
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, risks: null, otherRisks: null }), {
        suggestions: [shock, cut, hits, burns],
      })
    );
    mount();
    const user = userEvent.setup();
    const dialog = await openClientDialog(user);

    await acceptIn(user, dialog, 'electrocutare');
    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${shock.id}/accept`, 'POST')).toHaveLength(1)
    );
    await user.click(await within(dialog).findByTestId('risk-sheet-risks-electrocution'));
    await acceptIn(user, dialog, 'lovire');
    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${hits.id}/accept`, 'POST')).toHaveLength(1)
    );
    const text = within(dialog).getByTestId<HTMLTextAreaElement>('risk-sheet-otherRisks');
    await user.clear(text);
    await user.type(text, 'lovire');
    await acceptIn(user, dialog, 'risc de tăiereDin');
    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${cut.id}/accept`, 'POST')).toHaveLength(1)
    );
    await acceptIn(user, dialog, 'arsuri');
    await waitFor(() => expect(text.value).toBe('lovire, arsuri'));
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() =>
      expect(bodiesOf(sheetPath, 'PATCH')).toEqual([
        expect.objectContaining({ risks: ['cut', 'burn'], otherRisks: 'lovire, arsuri' }),
      ])
    );
  });

  it('refuses a suggestion that would make the text too long, keeping the text', async () => {
    const burns = offer('7777777777777777', 'otherRisks', { otherRisks: 'arsuri, tăiere' });
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, otherRisks: null }), { suggestions: [burns] })
    );
    mount();
    const user = userEvent.setup();
    const dialog = await openClientDialog(user);

    const text = within(dialog).getByTestId<HTMLTextAreaElement>('risk-sheet-otherRisks');
    const long = 'a'.repeat(riskSheetShortTextMaxLength - 5);
    await user.click(text);
    await user.paste(long);
    await acceptIn(user, dialog, 'arsuri');

    expect(within(dialog).getByTestId('risk-sheet-suggestion-refused').textContent).toBe(
      `Sugestia nu încape: răspunsul ar depăși ${riskSheetShortTextMaxLength} de caractere. Scurtează-l întâi, apoi adaug-o.`
    );
    expect(text.value).toBe(long);
    expect(requestsTo(`${sheetPath}/suggestions/${burns.id}/accept`, 'POST')).toEqual([]);
    expect(within(dialog).getByTestId('risk-sheet-suggestion-accept')).toBeTruthy();
  });

  it('refuses a suggestion for a choice already made otherwise', async () => {
    const heat = offer('8888888888888888', 'microclimate', { microclimate: 'heat' });
    mockSheetApi(
      sheetOf(answered({ ...officeAnswers, microclimate: null }), { suggestions: [heat] })
    );
    mount();
    const user = userEvent.setup();
    const dialog = await openClientDialog(user);

    await user.click(within(dialog).getByTestId('risk-sheet-microclimate-cold'));
    await user.click(within(dialog).getByTestId('risk-sheet-suggestion-accept'));

    expect(within(dialog).getByTestId('risk-sheet-suggestion-refused').textContent).toBe(
      'Ai ales deja alt răspuns. Schimbă-l tu dacă sugestia e cea potrivită.'
    );
    expect(
      within(dialog).getByTestId<HTMLInputElement>('risk-sheet-microclimate-cold').checked
    ).toBe(true);
    expect(requestsTo(`${sheetPath}/suggestions/${heat.id}/accept`, 'POST')).toEqual([]);
  });

  it('opens a follow-up in the dialog once its question is answered yes', async () => {
    mockSheetApi(sheetOf(answered({ ...officeAnswers, drivesCompanyVehicle: null })));
    mount();
    const user = userEvent.setup();

    expect((await screen.findByTestId('risk-sheet-todo')).textContent).toContain(
      'Documentul 14 așteaptă 2 răspunsuri.'
    );
    await user.click(screen.getByTestId('risk-sheet-answer-missing'));
    const dialog = await screen.findByTestId('risk-sheet-client-dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('Răspunsurile lipsă');
    expect(within(dialog).queryByTestId('risk-sheet-licenceCategory')).toBeNull();
    await user.click(within(dialog).getByTestId('risk-sheet-drivesCompanyVehicle-yes'));
    await user.type(within(dialog).getByTestId('risk-sheet-licenceCategory'), 'B');
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() =>
      expect(bodiesOf(sheetPath, 'PATCH')).toEqual([
        { drivesCompanyVehicle: true, licenceCategory: 'B' },
      ])
    );
  });

  it('changes one group in its own dialog, naming the answer it had before', async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-edit-organization'));
    const dialog = await screen.findByTestId('risk-sheet-dialog-organization');
    const hours = within(dialog).getByTestId<HTMLInputElement>('risk-sheet-hoursPerDay');
    expect(hours.value).toBe('8');
    await user.clear(hours);
    await user.type(hours, '6');
    expect(within(dialog).getByText('înainte: 8 ore')).toBeTruthy();
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toEqual([{ hoursPerDay: 6 }]));
  });

  it('fills the load group as for a kind of work, keeping what only the client knows', async () => {
    mockSheetApi(sheetOf(answered({ ...officeAnswers, heaviestLoadKg: null })));
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('risk-sheet-edit-load'));
    const dialog = await screen.findByTestId('risk-sheet-dialog-load');
    await user.selectOptions(within(dialog).getByTestId('risk-sheet-load-preset'), 'warehouse');
    await user.click(within(dialog).getByTestId('risk-sheet-dialog-save'));

    await waitFor(() => expect(bodiesOf(sheetPath, 'PATCH')).toHaveLength(1));
    const [body] = bodiesOf(sheetPath, 'PATCH') as Record<string, unknown>[];
    expect(body).toMatchObject({ physicalEffort: 'high' });
    expect(body).not.toHaveProperty('heaviestLoadKg');
  });

  it('adds or sets aside a suggestion from the section, without touching the answers', async () => {
    mockSheetApi(
      sheetOf(answered({ ...completeAnswers, risks: ['electrocution'] }), { suggestions: [burn] })
    );
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('risk-sheet-card');
    await within(card).findByTestId('risk-sheet-state');
    expect(within(card).getByTestId('risk-sheet-state').textContent).toBe('1 sugestie');
    const risks = within(card).getByTestId('risk-sheet-group-risks');
    expect(within(risks).getByText('Sugestie: risc de ardere')).toBeTruthy();
    await user.click(within(risks).getByTestId('risk-sheet-suggestion-dismiss'));

    await waitFor(() =>
      expect(requestsTo(`${sheetPath}/suggestions/${burn.id}/dismiss`, 'POST')).toHaveLength(1)
    );
    expect(bodiesOf(sheetPath, 'PATCH')).toEqual([]);
    await waitFor(() =>
      expect(within(card).getByTestId('risk-sheet-state').textContent).toBe('Completă')
    );
  });

  it('asks for a workplace when the client has none where activity takes place', async () => {
    mockSheetApi({ ...sheetOf(completeAnswers), workplaceIds: [] });
    mount();

    const card = await screen.findByTestId('risk-sheet-card');
    const row = await within(card).findByTestId('risk-sheet-workplace-none');
    expect(row.textContent).toContain('clientul nu are niciun punct de lucru');
    expect(
      within(row).getByRole('link', { name: 'Adaugă punctul de lucru' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/detalii?focus=workplace-risk-sheet`);
    expect(within(card).getByTestId('risk-sheet-state').textContent).toBe(
      'Lipsește punctul de lucru'
    );
  });

  it("describes the post's workplace, and opens its dialog at the sheet's fields", async () => {
    mockSheetApi(sheetOf(answered(officeAnswers)));
    mount();
    const user = userEvent.setup();

    const row = await screen.findByTestId('risk-sheet-workplace');
    expect(row.textContent).toContain(
      'Magazin: 9 × 6 × 3 m; iluminat suficient, mixt; vestiar, chiuvetă, WC'
    );
    await user.click(within(row).getByTestId('risk-sheet-edit-workplace'));
    const dialog = await screen.findByTestId('workplace-dialog');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog).getByTestId('workplace-sanitary-changing_room')
      )
    );

    const before = requestsTo(sheetPath, 'GET').length;
    await user.click(within(dialog).getByTestId('workplace-save'));
    await waitFor(() => expect(requestsTo(sheetPath, 'GET').length).toBeGreaterThan(before));
  });
});

const employee = employeeRecord({
  jobPosition: { id: seller.id, name: seller.name, archived: false },
});
const employeePath = `/clients/${clientId}/employees/${employee.id}`;
const documentsPage = `/clienti/${clientId}/angajati/${employee.id}/documente`;

const saved: { name: string }[] = [];

function mockCopyApi({
  reasons = [] as string[],
  requestReasons = [] as string[],
  ionizingRadiation = false,
  update = (() => Response.json({ employee: { ...employee, cnp: '1900101400127' } })) as (
    init: RequestInit | undefined
  ) => Response,
} = {}) {
  mockApi((init, url) => {
    const { pathname } = url;
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
    if (pathname === employeePath && method === 'PUT') return update(init);
    if (pathname === employeePath) return Response.json({ employee });
    if (pathname === `${employeePath}/participant`) {
      return Response.json({ participant: null, invitation: null });
    }
    if (pathname === `${employeePath}/signing-agreement/state`) {
      return Response.json({ agreement: null, unavailable: null });
    }
    if (pathname === `/clients/${clientId}/files`) return Response.json({ items: [] });
    if (pathname === `/clients/${clientId}/service-contract`)
      return Response.json({}, { status: 500 });
    if (pathname === `/clients/${clientId}/owner-notes`) {
      return Response.json({ notes: { body: '', updatedAt: null } });
    }
    if (pathname === `${employeePath}/risk-factor-sheet`) {
      return Response.json({
        ready: reasons.length === 0,
        reasons,
        requestReasons,
        issueDate: '2026-12-03',
        ionizingRadiation,
      });
    }
    if (pathname === `${employeePath}/risk-factor-sheet/pdf`) {
      return new Response(new Uint8Array([37, 80, 68, 70]), {
        headers: { 'Content-Type': 'application/pdf' },
      });
    }
    if (pathname.startsWith(`/clients/${clientId}/`)) return Response.json({ items: [] });
  });
}

describe("a worker's copy of their post's sheet", () => {
  beforeEach(() => {
    saved.length = 0;
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:sheet', revokeObjectURL: () => {} })
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      saved.push({ name: this.download });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('downloads it from the Documente tab for the exam chosen, with the request when asked', async () => {
    mockCopyApi();
    mount(documentsPage);
    const user = userEvent.setup();

    const block = await screen.findByTestId('employee-risk-sheet-copy');
    expect((await within(block).findByTestId('employee-risk-sheet-copy-source')).textContent).toBe(
      'Din documentul 14, emis la 3 dec. 2026'
    );
    await user.click(within(block).getByTestId('employee-risk-sheet-copy-open'));
    const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
    expect(within(dialog).queryByTestId('risk-sheet-copy-cnp')).toBeNull();
    await user.click(within(dialog).getByTestId('risk-sheet-copy-request'));
    await user.click(within(dialog).getByTestId('employee-risk-sheet-copy-download'));

    await waitFor(() => expect(saved).toHaveLength(1));
    const [pdf] = requestsTo(`${employeePath}/risk-factor-sheet/pdf`)[0]!;
    expect(Object.fromEntries(new URL(String(pdf)).searchParams)).toEqual({
      exam: 'periodic',
      withRequest: 'true',
    });
  });

  it('asks for a missing CNP, saves it to the worker, then downloads; a hiring exam always carries the request', async () => {
    mockCopyApi({ reasons: ['employee_cnp_missing'] });
    mount(documentsPage);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('employee-risk-sheet-copy-open'));
    const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
    await user.click(within(dialog).getByTestId('risk-sheet-copy-exam-hiring'));
    expect(within(dialog).queryByTestId('risk-sheet-copy-request')).toBeNull();
    expect(within(dialog).getByTestId('risk-sheet-copy-request-forced')).toBeTruthy();
    await user.click(within(dialog).getByTestId('employee-risk-sheet-copy-download'));
    expect(
      within(dialog).getByText('Scrie CNP-ul lucrătorului: fișa nu se eliberează fără el.')
    ).toBeTruthy();
    await user.type(within(dialog).getByTestId('risk-sheet-copy-cnp'), '1900101400127');
    await user.click(within(dialog).getByTestId('employee-risk-sheet-copy-download'));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(bodiesOf(employeePath, 'PUT')).toEqual([
      expect.objectContaining({ cnp: '1900101400127', birthDate: '1990-01-01' }),
    ]);
    const [pdf] = requestsTo(`${employeePath}/risk-factor-sheet/pdf`)[0]!;
    expect(Object.fromEntries(new URL(String(pdf)).searchParams)).toEqual({
      exam: 'hiring',
      withRequest: 'true',
    });
  });

  it.each([
    { answer: 'risk-sheet-copy-commute-no', minutes: null, saved: 0 },
    { answer: 'risk-sheet-copy-commute-yes', minutes: '25', saved: 25 },
  ])(
    'asks whether the worker commutes, and saves $saved minutes before downloading',
    async ({ answer, minutes, saved: commuteMinutes }) => {
      mockCopyApi({ reasons: ['employee_commute_missing'] });
      mount(documentsPage);
      const user = userEvent.setup();

      await user.click(await screen.findByTestId('employee-risk-sheet-copy-open'));
      const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
      const download = within(dialog).getByTestId('employee-risk-sheet-copy-download');
      await user.click(download);
      expect(within(dialog).getByTestId('risk-sheet-copy-commute-error').textContent).toBe(
        'Alege dacă lucrătorul face navetă: fișa are rubrica „NAVETĂ”.'
      );
      await user.click(within(dialog).getByTestId(answer));
      if (minutes) {
        await user.click(download);
        expect(within(dialog).getByTestId('risk-sheet-copy-commute-error').textContent).toBe(
          'Scrie cât durează drumul, în minute, într-un singur sens.'
        );
        const typed = within(dialog).getByTestId('risk-sheet-copy-commute-minutes');
        await user.type(typed, '0');
        await user.click(download);
        expect(within(dialog).getByTestId('risk-sheet-copy-commute-error').textContent).toBe(
          'Scrie între 1 și 600 de minute. Dacă lucrătorul nu face navetă, alege „Nu face navetă”.'
        );
        expect(bodiesOf(employeePath, 'PUT')).toEqual([]);
        await user.clear(typed);
        await user.type(typed, minutes);
      }
      await user.click(download);

      await waitFor(() => expect(saved).toHaveLength(1));
      expect(bodiesOf(employeePath, 'PUT')).toEqual([expect.objectContaining({ commuteMinutes })]);
    }
  );

  it('says the special part of ionizing radiation is filled in by hand', async () => {
    mockCopyApi({ ionizingRadiation: true });
    mount(documentsPage);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('employee-risk-sheet-copy-open'));
    const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
    expect(within(dialog).getByTestId('employee-risk-sheet-copy-ionizing').textContent).toContain(
      'din evidența dozimetrică individuală a lucrătorului, înainte de semnare'
    );
  });

  it("offers nothing to fill in for a worker who has left, even when the client's data lacks", async () => {
    mockCopyApi({ reasons: ['client_phone_missing', 'employee_terminated'] });
    mount(documentsPage);

    const block = await screen.findByTestId('employee-risk-sheet-copy');
    expect(
      (await within(block).findByTestId('employee-risk-sheet-copy-reason')).textContent
    ).toContain('Lucrătorul nu mai lucrează la client.');
    expect(within(block).queryByRole('link', { name: 'Completează datele firmei' })).toBeNull();
    expect(within(block).queryByTestId('employee-risk-sheet-copy-open')).toBeNull();
  });

  it('shows a CNP another worker has on the field, and downloads nothing', async () => {
    mockCopyApi({
      reasons: ['employee_cnp_missing'],
      update: () =>
        Response.json(
          { error: 'conflict', message: 'Duplicate.', reason: 'employee_cnp_taken' },
          { status: 409 }
        ),
    });
    mount(documentsPage);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('employee-risk-sheet-copy-open'));
    const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
    await user.type(within(dialog).getByTestId('risk-sheet-copy-cnp'), '1900101400127');
    await user.click(within(dialog).getByTestId('employee-risk-sheet-copy-download'));

    expect(
      await within(dialog).findByText('Un lucrător actual al clientului are deja acest CNP.')
    ).toBeTruthy();
    expect(requestsTo(`${employeePath}/risk-factor-sheet/pdf`)).toEqual([]);
    expect(saved).toEqual([]);
  });

  it("sends to the client's details for the phone the copy prints", async () => {
    mockCopyApi({ reasons: ['client_phone_missing', 'employee_cnp_missing'] });
    mount(documentsPage);

    const block = await screen.findByTestId('employee-risk-sheet-copy');
    expect((await within(block).findByTestId('employee-risk-sheet-copy-reason')).textContent).toBe(
      'Fișa tipărește telefonul persoanei de contact a clientului, care lipsește.'
    );
    expect(within(block).queryByTestId('employee-risk-sheet-copy-open')).toBeNull();
    expect(
      within(block).getByRole('link', { name: 'Completează datele firmei' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/detalii?focus=contact-phone`);
  });

  it("downloads a periodic copy without the client's CAEN code, and waits for it once the exam request is added", async () => {
    mockCopyApi({ requestReasons: ['client_caen_missing'] });
    mount(documentsPage);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('employee-risk-sheet-copy-open'));
    const dialog = await screen.findByTestId('employee-risk-sheet-copy-dialog');
    const download = within(dialog).getByTestId<HTMLButtonElement>(
      'employee-risk-sheet-copy-download'
    );
    expect(within(dialog).queryByTestId('risk-sheet-copy-request-blocked')).toBeNull();
    expect(download.disabled).toBe(false);

    await user.click(within(dialog).getByTestId('risk-sheet-copy-request'));
    const blocked = within(dialog).getByTestId('risk-sheet-copy-request-blocked');
    expect(blocked.textContent).toContain(
      'Fișa de solicitare a examenului medical tipărește codul CAEN al clientului, care lipsește.'
    );
    expect(
      within(blocked).getByRole('link', { name: 'Completează datele firmei' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/detalii?focus=company-caen`);
    expect(download.disabled).toBe(true);

    await user.click(within(dialog).getByTestId('risk-sheet-copy-request'));
    await user.click(within(dialog).getByTestId('risk-sheet-copy-exam-hiring'));
    expect(within(dialog).getByTestId('risk-sheet-copy-request-blocked')).toBeTruthy();
    expect(download.disabled).toBe(true);

    await user.click(within(dialog).getByTestId('risk-sheet-copy-exam-periodic'));
    await user.click(download);
    await waitFor(() => expect(saved).toHaveLength(1));
    const [pdf] = requestsTo(`${employeePath}/risk-factor-sheet/pdf`)[0]!;
    expect(Object.fromEntries(new URL(String(pdf)).searchParams)).toEqual({
      exam: 'periodic',
      withRequest: 'false',
    });
  });

  it('sends a worker at an archived workplace to their edit page', async () => {
    mockCopyApi({ reasons: ['employee_workplace_archived'] });
    mount(documentsPage);

    const block = await screen.findByTestId('employee-risk-sheet-copy');
    expect(
      (await within(block).findByRole('link', { name: 'Schimbă punctul de lucru' })).getAttribute(
        'href'
      )
    ).toBe(`/clienti/${clientId}/angajati/${employee.id}/editare`);
  });

  it("downloads every worker's copy for the periodic exam from the Posturi list, naming who is left out", async () => {
    const copiesPath = `/clients/${clientId}/risk-factor-sheet-copies`;
    mockApi((init, { pathname }) => {
      const method = init?.method ?? 'GET';
      if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
      if (pathname === positionsPath) return Response.json({ items: [seller, baker] });
      if (pathname === riskZonesPath(clientId)) return Response.json(noRiskZones);
      if (pathname === `/clients/${clientId}/risk-evaluations`) return Response.json({ items: [] });
      if (pathname === copiesPath) {
        return Response.json({
          reasons: [],
          requestReasons: [],
          issueDate: '2026-12-03',
          readyCount: 2,
          ionizingRadiation: true,
          leftOut: [
            {
              employee: { id: employee.id, lastName: 'Vasile', firstName: 'Ion' },
              jobPosition: { id: seller.id, name: seller.name },
              reasons: ['employee_cnp_missing'],
            },
            {
              employee: { id: 'e2', lastName: 'Vasile', firstName: 'Ana' },
              jobPosition: { id: seller.id, name: seller.name },
              reasons: ['employee_commute_missing'],
            },
            {
              employee: { id: 'e3', lastName: 'Vasile', firstName: 'Dan' },
              jobPosition: { id: seller.id, name: seller.name },
              reasons: ['risk_sheet_workplace_not_issued'],
            },
          ],
        });
      }
      if (pathname === `${copiesPath}/pdf` && method === 'GET') {
        return new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { 'Content-Type': 'application/pdf' },
        });
      }
    });
    mount(`/clienti/${clientId}/posturi`);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('job-positions-risk-sheet-copies'));
    const dialog = await screen.findByTestId('client-risk-sheet-copies-dialog');
    const leftOut = await within(dialog).findByTestId('client-risk-sheet-copies-left-out');
    expect(leftOut.textContent).toContain('Fără fișă acum: 3 lucrători');
    expect(within(leftOut).getByRole('link', { name: 'Adaugă CNP-ul' }).getAttribute('href')).toBe(
      `/clienti/${clientId}/angajati/${employee.id}/editare`
    );
    expect(
      within(leftOut).getByRole('link', { name: 'Completează naveta' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/angajati/e2/editare`);
    expect(
      within(leftOut).getByRole('link', { name: 'Deschide Documentație SSM' }).getAttribute('href')
    ).toBe(`/clienti/${clientId}/documente-ssm`);
    expect(within(dialog).getByTestId('client-risk-sheet-copies-ionizing')).toBeTruthy();
    const download = within(dialog).getByTestId('client-risk-sheet-copies-download');
    expect(download.textContent).toBe('Descarcă 2 fișe');
    await user.click(download);

    await waitFor(() => expect(saved).toEqual([{ name: 'Fise-medicina-muncii.pdf' }]));
    const [pdf] = requestsTo(`${copiesPath}/pdf`)[0]!;
    expect(Object.fromEntries(new URL(String(pdf)).searchParams)).toEqual({
      exam: 'periodic',
      withRequest: 'false',
    });
  });

  it("downloads every worker's copy without the client's CAEN code, and waits for it once the requests are added", async () => {
    const copiesPath = `/clients/${clientId}/risk-factor-sheet-copies`;
    mockApi((_init, { pathname }) => {
      if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
      if (pathname === positionsPath) return Response.json({ items: [seller, baker] });
      if (pathname === riskZonesPath(clientId)) return Response.json(noRiskZones);
      if (pathname === `/clients/${clientId}/risk-evaluations`) return Response.json({ items: [] });
      if (pathname === copiesPath) {
        return Response.json({
          reasons: [],
          requestReasons: ['client_caen_missing'],
          issueDate: '2026-12-03',
          readyCount: 2,
          leftOut: [],
        });
      }
      if (pathname === `${copiesPath}/pdf`) {
        return new Response(new Uint8Array([37, 80, 68, 70]), {
          headers: { 'Content-Type': 'application/pdf' },
        });
      }
    });
    mount(`/clienti/${clientId}/posturi`);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('job-positions-risk-sheet-copies'));
    const dialog = await screen.findByTestId('client-risk-sheet-copies-dialog');
    const download = await within(dialog).findByTestId<HTMLButtonElement>(
      'client-risk-sheet-copies-download'
    );
    await waitFor(() => expect(download.disabled).toBe(false));
    await user.click(within(dialog).getByTestId('risk-sheet-copy-request'));
    expect(
      within(within(dialog).getByTestId('risk-sheet-copy-request-blocked'))
        .getByRole('link', { name: 'Completează datele firmei' })
        .getAttribute('href')
    ).toBe(`/clienti/${clientId}/detalii?focus=company-caen`);
    expect(download.disabled).toBe(true);

    await user.click(within(dialog).getByTestId('risk-sheet-copy-request'));
    await user.click(download);
    await waitFor(() => expect(saved).toEqual([{ name: 'Fise-medicina-muncii.pdf' }]));
    const [pdf] = requestsTo(`${copiesPath}/pdf`)[0]!;
    expect(new URL(String(pdf)).searchParams.get('withRequest')).toBe('false');
  });

  it.each([
    {
      name: 'says a client without current workers has nothing to download',
      copies: {
        reasons: [],
        requestReasons: [],
        issueDate: '2026-12-03',
        readyCount: 0,
        leftOut: [],
      },
      check: (dialog: HTMLElement) =>
        expect(within(dialog).getByTestId('client-risk-sheet-copies-empty').textContent).toBe(
          'Clientul nu are lucrători actuali, așa că nu este nicio fișă de descărcat.'
        ),
    },
    {
      name: "sends to the client's address when the copies wait for it",
      copies: {
        reasons: ['client_address_missing'],
        requestReasons: [],
        issueDate: '2026-12-03',
        readyCount: 0,
        leftOut: [],
      },
      check: (dialog: HTMLElement) =>
        expect(
          within(within(dialog).getByTestId('client-risk-sheet-copies-blocked'))
            .getByRole('link', { name: 'Completează datele firmei' })
            .getAttribute('href')
        ).toBe(`/clienti/${clientId}/detalii?focus=company-address`),
    },
  ])('$name', async ({ copies, check }) => {
    mockApi((_init, { pathname }) => {
      if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
      if (pathname === positionsPath) return Response.json({ items: [seller, baker] });
      if (pathname === riskZonesPath(clientId)) return Response.json(noRiskZones);
      if (pathname === `/clients/${clientId}/risk-evaluations`) return Response.json({ items: [] });
      if (pathname === `/clients/${clientId}/risk-factor-sheet-copies`) {
        return Response.json(copies);
      }
    });
    mount(`/clienti/${clientId}/posturi`);
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('job-positions-risk-sheet-copies'));
    const dialog = await screen.findByTestId('client-risk-sheet-copies-dialog');
    await waitFor(() => check(dialog));
    expect(
      within(dialog).getByTestId<HTMLButtonElement>('client-risk-sheet-copies-download').disabled
    ).toBe(true);
  });
});
