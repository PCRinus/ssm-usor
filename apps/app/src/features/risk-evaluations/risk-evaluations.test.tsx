import { evaluationGlobalRiskLevel, riskLevel } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiHttpError } from '@/api/http';
import { bodiesOf, fetchMock, installFetchMock, mockApi } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, jobPositionRecord } from '@/test/records';
import { riskSheetReads } from '@/test/risk-sheets';
import { noRiskZones, riskZonesPath } from '@/test/risk-zones';

import { evaluationFailure } from './evaluation-failure';
import {
  evaluationLevelLabel,
  evaluationStateLabel,
  factorCountLabel,
  type RiskEvaluation,
  type RiskFactor,
  sectionsOf,
} from './risk-evaluation-schema';

const sampleClient = clientRecord();

const welder = jobPositionRecord({
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  name: 'Sudor',
  workZone: 'Atelier',
  activities: 'Sudură electrică și autogenă.',
  employeeCount: 3,
  needsProtectiveEquipment: true,
  equipmentCount: 2,
  instructionCount: 1,
  createdAt: '2026-09-20T10:00:00.000Z',
  updatedAt: '2026-09-20T10:00:00.000Z',
});
const fitter = { ...welder, id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d', name: 'Lăcătuș mecanic' };
const cashier = { ...welder, id: '3f1d2c4b-5a6e-4f7a-8b9c-0d1e2f3a4b5c', name: 'Casier' };

const stamp = '2026-10-01T10:00:00.000Z';

const person = (fullName: string, jobTitle: string, roles: string[]) => ({
  id: `p-${fullName}`,
  clientId,
  employeeId: null,
  fullName,
  jobTitle,
  employeeJobTitle: null,
  roles,
  workplaceId: null,
  createdAt: stamp,
  updatedAt: stamp,
});
const firstAider = person('Ioana Marin', 'Contabil', ['first_aid']);
const workshopLead = person('Andrei Vasilescu', 'Șef de atelier', ['workplace_manager']);
let nextId = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`;

function makeFactor(
  fields: Partial<RiskFactor> & Pick<RiskFactor, 'gravityClass' | 'probabilityClass'>
) {
  return {
    id: uuid(),
    component: 'means_of_production',
    group: 'Factori de risc mecanic',
    description: 'Factor',
    measures: [],
    actions: null,
    deadline: null,
    responsiblePerson: null,
    observations: null,
    sourceProfile: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...fields,
    riskLevel: riskLevel(fields.gravityClass, fields.probabilityClass),
  } satisfies RiskFactor;
}

const careless = makeFactor({
  component: 'executant',
  group: 'Acțiuni greșite',
  description: 'Neutilizarea echipamentului de protecție',
  gravityClass: 3,
  probabilityClass: 4,
});
const movingParts = makeFactor({
  description: 'Lovire de piese în mișcare',
  gravityClass: 4,
  probabilityClass: 5,
  measures: [{ id: uuid(), kind: 'technical', description: 'Apărători la piesele în mișcare' }],
  deadline: 'Permanent',
  responsiblePerson: 'Șef atelier',
});
const electric = makeFactor({
  group: 'Factori de risc electric',
  description: 'Electrocutare prin atingere indirectă',
  gravityClass: 7,
  probabilityClass: 2,
});
const cuts = makeFactor({
  description: 'Tăiere cu scule de mână',
  gravityClass: 2,
  probabilityClass: 3,
});

function makeEvaluation(fields: Partial<RiskEvaluation>): RiskEvaluation {
  const factors = fields.factors ?? [];
  return {
    id: uuid(),
    clientId,
    kind: 'job_position',
    jobPosition: { id: welder.id, name: welder.name },
    name: null,
    meansOfProduction: 'Aparat de sudură, polizor unghiular.',
    workEnvironment: 'Atelier ventilat natural.',
    exposure: '8 h / schimb',
    workTask: null,
    exposedPersons: null,
    createdAt: stamp,
    updatedAt: stamp,
    ...fields,
    factors,
    globalRiskLevel: evaluationGlobalRiskLevel(factors),
  };
}

const welderEvaluation = makeEvaluation({ factors: [careless, movingParts, electric, cuts] });
const cashierEvaluation = makeEvaluation({
  jobPosition: { id: cashier.id, name: cashier.name },
  factors: [],
});
const visitors = makeEvaluation({
  kind: 'other',
  jobPosition: null,
  name: 'Vizitatori',
  workTask: 'Vizitează atelierul însoțiți.',
  exposedPersons: 'Min. 3 persoane',
  factors: [
    makeFactor({ description: 'Alunecare pe pardoseală', gravityClass: 2, probabilityClass: 2 }),
  ],
});

const summaryOf = ({ factors, ...evaluation }: RiskEvaluation) => ({
  ...evaluation,
  factorCount: factors.length,
  unacceptableFactorCount: factors.filter((factor) => factor.riskLevel > 3).length,
});

const positionsPath = `/clients/${clientId}/job-positions`;
const positionsPage = `/clienti/${clientId}/posturi`;
const evaluationsPath = `/clients/${clientId}/risk-evaluations`;
const welderPage = `${positionsPage}/${welder.id}`;
const welderEvaluationPage = `${welderPage}/fisa-de-evaluare`;

type Handler = (init: RequestInit | undefined, url: URL) => Response;

function mockEvaluationsApi({
  client = sampleClient,
  evaluations = [welderEvaluation, cashierEvaluation, visitors],
  sensitiveGroupsState = 'undecided',
  create,
  suggestions = (() =>
    Response.json({ items: ['Factori de risc mecanic', 'Permanent'] })) as Handler,
}: {
  client?: typeof sampleClient;
  evaluations?: RiskEvaluation[];
  sensitiveGroupsState?: 'undecided' | 'none' | 'evaluated';
  create?: Handler;
  suggestions?: Handler;
} = {}) {
  const store = new Map(evaluations.map((evaluation) => [evaluation.id, evaluation]));
  let groupsState = sensitiveGroupsState;
  const answer = (evaluation: RiskEvaluation, status = 200) => {
    const recomputed = makeEvaluation(evaluation);
    store.set(recomputed.id, recomputed);
    return Response.json({ evaluation: recomputed }, { status });
  };
  const created: Handler = (init) => {
    const body = JSON.parse(String(init?.body)) as { kind: RiskEvaluation['kind']; name?: string };
    return answer(
      makeEvaluation({
        kind: body.kind,
        jobPosition: body.kind === 'job_position' ? { id: fitter.id, name: fitter.name } : null,
        name: body.name ?? null,
      }),
      201
    );
  };
  const toFactor = (body: Record<string, unknown>, id = uuid()) =>
    makeFactor({
      ...(body as Partial<RiskFactor> & Pick<RiskFactor, 'gravityClass' | 'probabilityClass'>),
      id,
      measures: ((body.measures ?? []) as RiskFactor['measures']).map((measure) => ({
        ...measure,
        id: uuid(),
      })),
    });

  mockApi((init, url) => {
    const { pathname } = url;
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (pathname === `/clients/${clientId}`) return Response.json({ client });
    if (pathname === positionsPath) {
      return Response.json({ items: [welder, fitter, cashier] });
    }
    if (pathname.endsWith('/equipment')) {
      return Response.json({ items: [], needsProtectiveEquipment: true });
    }
    if (pathname.endsWith('/instructions')) {
      return Response.json({ items: [] });
    }
    if (pathname === '/risk-factor-suggestions') return suggestions(init, url);
    if (pathname === `/clients/${clientId}/document-details`) {
      return Response.json({
        documentDetails: {
          legalRepresentativeName: 'Maria Popescu',
          legalRepresentativeRole: 'Administrator',
          periodicTrainingMinutes: null,
          administrativeTrainingIntervalMonths: null,
          administrativeTrainingNotApplicable: false,
          workerTrainingIntervalMonths: null,
          workerTrainingNotApplicable: false,
          trainingFirstMonth: null,
          trainingDayFrom: null,
          trainingDayTo: null,
        },
      });
    }
    if (pathname === `/clients/${clientId}/responsible-persons`) {
      return Response.json({ items: [workshopLead, firstAider] });
    }
    const riskSheet = riskSheetReads(pathname, init?.method);
    if (riskSheet) return riskSheet;
    const byPosition = pathname.match(/\/job-positions\/([^/]+)\/risk-evaluation$/);
    if (byPosition) {
      const evaluation = [...store.values()].find(
        (candidate) => candidate.jobPosition?.id === byPosition[1]
      );
      return Response.json({ evaluation: evaluation ?? null });
    }
    if (pathname === `/clients/${clientId}/sensitive-groups-state`) {
      groupsState = body.state as typeof groupsState;
      return Response.json({ state: groupsState });
    }
    if (pathname === riskZonesPath(clientId)) return Response.json(noRiskZones);
    if (pathname === evaluationsPath) {
      if (method === 'POST') {
        const response = (create ?? created)(init, url);
        if (response.status === 201 && body.kind === 'sensitive_groups') groupsState = 'evaluated';
        return response;
      }
      return Response.json({
        items: [...store.values()].map(summaryOf),
        sensitiveGroupsState: groupsState,
      });
    }
    const match = pathname.match(
      /\/risk-evaluations\/([^/]+)(?:\/(factors|factor-order)(?:\/([^/]+))?)?$/
    );
    if (match) {
      const [, evaluationId, part, factorId] = match;
      const evaluation = store.get(evaluationId!);
      if (!evaluation) return Response.json({ error: 'not_found', message: 'no' }, { status: 404 });
      if (!part) {
        if (method === 'DELETE') {
          store.delete(evaluation.id);
          return new Response(null, { status: 204 });
        }
        if (method === 'PATCH') return answer({ ...evaluation, ...body });
        return Response.json({ evaluation });
      }
      if (factorId === 'copy') {
        const source = store.get(String(body.fromEvaluationId))!;
        return answer({
          ...evaluation,
          factors: [
            ...evaluation.factors,
            ...source.factors.map((factor) => ({ ...factor, id: uuid() })),
          ],
        });
      }
      if (factorId && method === 'DELETE') {
        return answer({
          ...evaluation,
          factors: evaluation.factors.filter((factor) => factor.id !== factorId),
        });
      }
      if (factorId) {
        return answer({
          ...evaluation,
          factors: evaluation.factors.map((factor) =>
            factor.id === factorId ? toFactor(body, factorId) : factor
          ),
        });
      }
      return answer({ ...evaluation, factors: [...evaluation.factors, toFactor(body)] }, 201);
    }
  });
}

async function typeResponsible(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByTestId('risk-factor-responsible'));
  await user.type(await screen.findByTestId('risk-factor-responsible-search'), name);
  await user.click(await screen.findByRole('option', { name: `Folosește „${name}”` }));
}

const mount = (path: string) => mountApp(authFixture(makeSession()).client, path);

installFetchMock();

describe('the positions table', () => {
  it("says where each position's risk evaluation stands, linking to it", async () => {
    mockEvaluationsApi();
    mount(positionsPage);
    const rows = await screen.findAllByTestId('job-position-row');
    await waitFor(() => expect(within(rows[0]!).getByTestId('job-position-risk')).toBeTruthy());
    expect(rows.map((row) => within(row).getByTestId('job-position-risk').textContent)).toEqual([
      'Fără factori',
      'Neevaluat',
      'Nivel global 3,86',
    ]);
    expect(within(rows[2]!).getByTestId('job-position-factors').textContent).toBe('4 factori');
    expect(within(rows[1]!).getByTestId('job-position-risk').getAttribute('href')).toBe(
      `${positionsPage}/${fitter.id}/fisa-de-evaluare`
    );
  });
});

describe("a position's risk evaluation card", () => {
  it('sums up the evaluation and opens it', async () => {
    mockEvaluationsApi();
    const runtime = mount(welderPage);
    const card = await screen.findByTestId('position-risk-card');
    await waitFor(() => expect(within(card).getByTestId('position-risk-state')).toBeTruthy());
    expect(within(card).getByTestId('position-risk-level').textContent).toBe(
      '3,86, peste limita acceptabilă de 3,50'
    );
    expect(within(card).getByTestId('position-risk-state').className).toContain('bg-warning');
    expect(within(card).getByTestId('position-risk-factors').textContent).toBe('4');
    expect(within(card).getByTestId('position-risk-unacceptable').textContent).toBe('2');

    await userEvent.setup().click(within(card).getByTestId('position-risk-open'));
    await screen.findByTestId('risk-evaluation-page');
    expect(runtime.router.state.location.pathname).toBe(welderEvaluationPage);
  });

  it('starts the evaluation of a position that has none, and opens it', async () => {
    mockEvaluationsApi();
    const runtime = mount(`${positionsPage}/${fitter.id}`);
    const user = userEvent.setup();
    const card = await screen.findByTestId('position-risk-card');
    expect((await within(card).findByTestId('position-risk-state')).textContent).toBe('Neevaluat');

    await user.click(
      within(within(card).getByTestId('position-risk-empty')).getByTestId('position-risk-start')
    );
    await waitFor(() =>
      expect(bodiesOf(evaluationsPath, 'POST')).toEqual([
        { kind: 'job_position', jobPositionId: fitter.id },
      ])
    );
    await screen.findByTestId('risk-factors-empty');
    expect(runtime.router.state.location.pathname).toBe(
      `${positionsPage}/${fitter.id}/fisa-de-evaluare`
    );
  });
});

describe('the way back from an evaluation', () => {
  it('unwinds the list, the position and its sheet one page at a time', async () => {
    mockEvaluationsApi();
    const runtime = mount(positionsPage);
    const user = userEvent.setup();
    const listIndex = runtime.router.history.location.state.__TSR_index;
    const row = (await screen.findAllByTestId('job-position-row')).find((item) =>
      item.textContent?.includes(welder.name)
    )!;
    await user.click(within(row).getByTestId('job-position-open'));
    const card = await screen.findByTestId('position-risk-card');
    await user.click(await within(card).findByTestId('position-risk-open'));
    await screen.findByTestId('risk-evaluation-page');
    expect(runtime.router.state.location.pathname).toBe(welderEvaluationPage);

    const sheetBack = screen.getByTestId('page-back');
    expect(sheetBack.getAttribute('aria-label')).toBe('Înapoi');
    expect(sheetBack.getAttribute('href')).toBe(welderPage);
    await user.click(sheetBack);
    await screen.findByTestId('job-position-page');
    expect(runtime.router.state.location.pathname).toBe(welderPage);

    await user.click(screen.getByTestId('page-back'));
    await screen.findAllByTestId('job-position-row');
    expect(runtime.router.history.location.state.__TSR_index).toBe(listIndex);
  });

  it('goes back to the positions from a sheet started on its own page', async () => {
    mockEvaluationsApi();
    const runtime = mount(positionsPage);
    const user = userEvent.setup();
    const listIndex = runtime.router.history.location.state.__TSR_index;
    const row = (await screen.findAllByTestId('job-position-row')).find((item) =>
      item.textContent?.includes(fitter.name)
    )!;
    await user.click(await within(row).findByTestId('job-position-risk'));
    const start = await screen.findByTestId('risk-evaluation-start');
    const sheetIndex = runtime.router.history.location.state.__TSR_index;
    await user.click(start);
    await screen.findByTestId('risk-factors-empty');
    expect(runtime.router.history.location.state.__TSR_index).toBe(sheetIndex);
    expect(runtime.router.state.location.pathname).toBe(
      `${positionsPage}/${fitter.id}/fisa-de-evaluare`
    );

    await user.click(screen.getByTestId('page-back'));
    await screen.findAllByTestId('job-position-row');
    expect(runtime.router.history.location.state.__TSR_index).toBe(listIndex);
  });

  it('goes back to the position a deleted sheet was opened from', async () => {
    mockEvaluationsApi();
    const runtime = mount(welderPage);
    const user = userEvent.setup();
    const positionIndex = runtime.router.history.location.state.__TSR_index;
    const card = await screen.findByTestId('position-risk-card');
    await user.click(await within(card).findByTestId('position-risk-open'));
    await user.click(await screen.findByTestId('risk-evaluation-remove'));
    await user.click(await screen.findByTestId('risk-evaluation-remove-confirm'));

    await waitFor(() => expect(runtime.router.state.location.pathname).toBe(welderPage));
    expect(runtime.router.history.location.state.__TSR_index).toBe(positionIndex);
    expect((await screen.findByTestId('position-risk-state')).textContent).toBe('Neevaluat');
  });

  it("returns from a client's sheet to the positions it was opened from", async () => {
    mockEvaluationsApi();
    const runtime = mount(positionsPage);
    const user = userEvent.setup();
    const listIndex = runtime.router.history.location.state.__TSR_index;
    const open = (await screen.findAllByTestId('client-risk-evaluation-open')).find(
      (link) => link.textContent === 'Vizitatori'
    )!;
    await user.click(open);
    await screen.findByTestId('risk-evaluation-page');
    expect(runtime.router.state.location.pathname).toBe(
      `${positionsPage}/fise-de-evaluare/${visitors.id}`
    );
    await user.click(screen.getByTestId('page-back'));
    await screen.findByTestId('client-risk-evaluations-card');
    expect(runtime.router.history.location.state.__TSR_index).toBe(listIndex);
  });
});

describe("a position's risk evaluation page", () => {
  it('lists the factors in the order of the sheet, each with its component and group', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    await screen.findByTestId('risk-evaluation-page');
    expect(screen.queryByTestId('client-page')).toBeNull();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Fișa de evaluare a riscurilor · Sudor' })
    ).toBeTruthy();
    expect(screen.getAllByTestId('page-back')).toHaveLength(1);
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent?.trim())
        .slice(0, 3)
    ).toEqual([
      'Rezultatul evaluării',
      expect.stringMatching(/^Sistemul de muncă/),
      expect.stringMatching(/^Factori de risc/),
    ]);
    expect(screen.getByRole('heading', { level: 3, name: 'Nivel de risc global' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Înapoi la post' }).getAttribute('href')).toBe(
      welderPage
    );
    expect(screen.getByTestId('risk-evaluation-header-position').getAttribute('href')).toBe(
      welderPage
    );
    expect(screen.getByTestId('client-fact').getAttribute('href')).toBe(`/clienti/${clientId}`);

    expect(screen.getAllByTestId('risk-factors-tab').map((tab) => tab.textContent)).toEqual([
      'Toți 4',
      'Mijloace de producție 3',
      'Executant 1',
    ]);
    const rows = screen.getAllByTestId('risk-factor-row');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Lovire de piese în mișcare',
      'Tăiere cu scule de mână',
      'Electrocutare prin atingere indirectă',
      'Neutilizarea echipamentului de protecție',
    ]);
    expect(rows.map((row) => within(row).getByTestId('risk-component').textContent)).toEqual([
      'Mijloace de producție',
      'Mijloace de producție',
      'Mijloace de producție',
      'Executant',
    ]);
    expect(rows.map((row) => within(row).getByTestId('risk-group').textContent)).toEqual([
      'factori de risc mecanic',
      'factori de risc mecanic',
      'factori de risc electric',
      'acțiuni greșite',
    ]);
  });

  it('switches the component tabs with the arrow keys', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const tablist = await screen.findByRole('tablist', { name: 'Componente' });
    const [all, equipment, worker] = within(tablist).getAllByRole('tab');
    expect(all!.getAttribute('aria-selected')).toBe('true');
    expect(all!.tabIndex).toBe(0);
    expect(equipment!.tabIndex).toBe(-1);

    const user = userEvent.setup();
    all!.focus();
    await user.keyboard('{ArrowRight}');
    expect(equipment!.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(equipment);
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(3);

    await user.keyboard('{End}');
    expect(worker!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(1);
  });

  it('shows the classes with their meaning, the level with the unacceptable ones marked, and the measures', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const rows = await screen.findAllByTestId('risk-factor-row');
    const [moving, cutsRow, electricRow, carelessRow] = rows;
    const gravity = within(moving!).getByTestId('risk-factor-gravity-class');
    expect(gravity.textContent).toBe('Gravitate 4Invaliditate gradul III');
    expect(gravity.title).toBe('Invaliditate gradul III');
    expect(within(moving!).getByTestId('risk-factor-probability-class').textContent).toBe(
      'Probabilitate 5o dată la 1 lună – 1 an'
    );
    expect(within(moving!).getByTestId('risk-level').textContent).toBe('Nivel 5, inacceptabil');
    expect(within(moving!).getByTestId('risk-factor-measures').textContent).toBe('o măsură');
    expect(within(moving!).queryByTestId('risk-factor-gap')).toBeNull();
    expect(within(cutsRow!).getByTestId('risk-factor-measures').textContent).toBe('Fără măsuri');
    expect(within(cutsRow!).queryByTestId('risk-factor-gap')).toBeNull();
    expect(within(electricRow!).getByTestId('risk-factor-measures').textContent).toBe(
      'Fără măsuri'
    );
    expect(within(electricRow!).getByTestId('risk-factor-gap').textContent).toBe(
      'Planul de prevenire nu are nicio măsură pentru acest factor, iar nivelul 4 cere una. Adaugă o măsură.'
    );
    expect(within(carelessRow!).getByTestId('risk-level').textContent).toBe('Nivel 3');
    expect(within(carelessRow!).getByTestId('risk-level').dataset.unacceptable).toBeUndefined();
  });

  it('sorts by a column: ascending, descending, then back to the order of the sheet', async () => {
    mockEvaluationsApi();
    const runtime = mount(welderEvaluationPage);
    const user = userEvent.setup();
    await screen.findAllByTestId('risk-factor-row');
    const order = () =>
      screen.getAllByTestId('risk-factor-row').map((row) => row.querySelector('p')?.textContent);
    const levelHeader = screen.getByTestId('risk-factors-sort-level');
    const sorted = () => levelHeader.closest('[role="columnheader"]')?.getAttribute('aria-sort');

    await user.click(levelHeader);
    expect(sorted()).toBe('ascending');
    expect(order()).toEqual([
      'Tăiere cu scule de mână',
      'Neutilizarea echipamentului de protecție',
      'Electrocutare prin atingere indirectă',
      'Lovire de piese în mișcare',
    ]);
    expect(runtime.router.state.location.search).toEqual({ sort: 'level', order: 'asc' });
    await user.click(levelHeader);
    expect(sorted()).toBe('descending');
    expect(order()).toEqual([
      'Lovire de piese în mișcare',
      'Electrocutare prin atingere indirectă',
      'Neutilizarea echipamentului de protecție',
      'Tăiere cu scule de mână',
    ]);
    await user.click(levelHeader);
    expect(sorted()).toBe('none');
    expect(runtime.router.state.location.search).toEqual({});
    expect(order()).toEqual([
      'Lovire de piese în mișcare',
      'Tăiere cu scule de mână',
      'Electrocutare prin atingere indirectă',
      'Neutilizarea echipamentului de protecție',
    ]);

    await user.selectOptions(screen.getByTestId('risk-factors-sort'), 'measures:asc');
    expect(order()).toEqual([
      'Tăiere cu scule de mână',
      'Electrocutare prin atingere indirectă',
      'Neutilizarea echipamentului de protecție',
      'Lovire de piese în mișcare',
    ]);
    expect(
      screen
        .getByTestId('risk-factors-sort-measures')
        .closest('[role="columnheader"]')
        ?.getAttribute('aria-sort')
    ).toBe('ascending');
    expect(screen.queryByTestId('risk-factors-sort-description')).toBeNull();
  });

  it('opens with the tab, the sort and the cell of its address', async () => {
    mockEvaluationsApi();
    mount(
      `${welderEvaluationPage}?tab=means_of_production&sort=gravity&order=desc&gravity=4&probability=5`
    );
    const rows = await screen.findAllByTestId('risk-factor-row');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Lovire de piese în mișcare',
    ]);
    expect(
      screen.getByRole('tab', { name: 'Mijloace de producție 3' }).getAttribute('aria-selected')
    ).toBe('true');
    expect(
      screen
        .getByTestId('risk-factors-sort-gravity')
        .closest('[role="columnheader"]')
        ?.getAttribute('aria-sort')
    ).toBe('descending');
    expect(
      screen
        .getByRole('button', { name: 'Gravitate 4, probabilitate 5: 1 factor' })
        .getAttribute('aria-pressed')
    ).toBe('true');
  });

  it('ignores an address that names a sort or a cell it does not know', async () => {
    mockEvaluationsApi();
    mount(
      `${welderEvaluationPage}?tab=work_task&sort=description&order=asc&gravity=1&probability=1`
    );
    expect(await screen.findAllByTestId('risk-factor-row')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: 'Toți 4' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByTestId('risk-factors-filter')).toBeNull();
  });

  it("shows one component's factors on its tab, with the group alone under each", async () => {
    mockEvaluationsApi();
    const runtime = mount(welderEvaluationPage);
    const user = userEvent.setup();
    await screen.findAllByTestId('risk-factor-row');
    const executant = screen.getByRole('tab', { name: 'Executant 1' });
    await user.click(executant);
    expect(executant.getAttribute('aria-selected')).toBe('true');
    expect(runtime.router.state.location.search).toEqual({ tab: 'executant' });
    const rows = screen.getAllByTestId('risk-factor-row');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Neutilizarea echipamentului de protecție',
    ]);
    expect(within(rows[0]!).queryByTestId('risk-component')).toBeNull();
    expect(within(rows[0]!).getByTestId('risk-group').textContent).toBe('Acțiuni greșite');

    await user.click(screen.getByRole('tab', { name: 'Toți 4' }));
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(4);
  });

  it("filters the factors by a cell of the result's grid until the cell is clicked again", async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await screen.findAllByTestId('risk-factor-row');
    expect(screen.getAllByTestId('risk-matrix-cell')).toHaveLength(4);
    const cell = screen.getByRole('button', { name: 'Gravitate 7, probabilitate 2: 1 factor' });
    expect(cell.textContent).toBe('1');

    await user.click(cell);
    expect(cell.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('risk-factors-filter').textContent).toContain(
      'Doar factorii cu gravitate 7 și probabilitate 2.'
    );
    expect(
      screen.getAllByTestId('risk-factor-row').map((row) => row.querySelector('p')?.textContent)
    ).toEqual(['Electrocutare prin atingere indirectă']);

    await user.click(screen.getByRole('tab', { name: 'Executant 1' }));
    expect(screen.queryAllByTestId('risk-factor-row')).toHaveLength(0);
    expect(screen.getByText('Niciun factor în această filă cu clasele alese.')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Toți 4' }));

    await user.click(cell);
    expect(cell.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('risk-factors-filter')).toBeNull();
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(4);

    await user.click(cell);
    await user.click(
      within(screen.getByTestId('risk-factors-filter')).getByRole('button', { name: 'Arată toți' })
    );
    expect(cell.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(4);
  });

  it('gives the global level, whether it is over the limit, and the shares per component', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    await screen.findByTestId('risk-result-card');
    expect(screen.getByTestId('risk-global-level').textContent).toBe('3,86');
    expect(screen.getByTestId('risk-global-verdict').textContent).toBe('Peste limita acceptabilă');
    expect(screen.getByTestId('risk-result-counts').textContent).toBe(
      '2 din 4 factori sunt inacceptabili.'
    );
    expect(screen.getAllByTestId('risk-share').map((share) => share.textContent)).toEqual([
      '75%',
      '0%',
      '25%',
      '0%',
    ]);
  });

  it('shows the shape of the result without figures until the first factor', async () => {
    mockEvaluationsApi();
    mount(`${positionsPage}/${cashier.id}/fisa-de-evaluare`);
    expect((await screen.findByTestId('risk-result-empty')).textContent).toContain(
      'apar după primul factor de risc'
    );
    const placeholder = screen.getByTestId('risk-result-placeholder');
    expect(placeholder.getAttribute('aria-hidden')).toBe('true');
    expect(placeholder.hasAttribute('inert')).toBe(true);
    expect(placeholder.textContent).not.toContain('%');
    expect(screen.queryByTestId('risk-global-level')).toBeNull();
    expect(screen.queryAllByTestId('risk-share')).toHaveLength(0);
    expect(screen.queryAllByTestId('risk-matrix-cell')).toHaveLength(0);
  });

  it('shows the work system, taking the task and the people from the position', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const card = await screen.findByTestId('work-system-card');
    expect(card.textContent).toContain('Sudură electrică și autogenă.');
    expect(card.textContent).toContain('3 lucrători');
    expect(within(card).getByTestId('work-system-means').textContent).toBe(
      'Aparat de sudură, polizor unghiular.'
    );

    const user = userEvent.setup();
    await user.click(within(card).getByTestId('work-system-edit'));
    expect(screen.queryByTestId('work-system-workTask')).toBeNull();
    const environment = screen.getByTestId('work-system-workEnvironment');
    await user.clear(environment);
    await user.click(screen.getByTestId('work-system-save'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}`, 'PATCH')).toEqual([
        {
          meansOfProduction: 'Aparat de sudură, polizor unghiular.',
          workEnvironment: null,
          exposure: '8 h / schimb',
        },
      ])
    );
    expect(await screen.findByText('Sistemul de muncă a fost salvat.')).toBeTruthy();
  });

  it('adds a factor with its measures, showing what the classes mean and the level they give', async () => {
    mockEvaluationsApi({
      suggestions: (_init, url) =>
        Response.json({
          items:
            url.searchParams.get('field') === 'group'
              ? ['Factori de risc mecanic', 'Alte riscuri', 'factori de risc FIZIC']
              : ['Permanent'],
        }),
    });
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    const dialog = await screen.findByTestId('risk-factor-dialog');
    expect(screen.getByTestId<HTMLSelectElement>('risk-factor-component').value).toBe(
      'means_of_production'
    );

    await user.click(screen.getByTestId('risk-factor-save'));
    expect(await within(dialog).findByText('Descrie forma concretă a factorului.')).toBeTruthy();
    expect(within(dialog).getByText('Alege clasa de gravitate.')).toBeTruthy();

    expect(
      [...screen.getByTestId<HTMLSelectElement>('risk-factor-gravity').options].map(
        (option) => option.textContent
      )
    ).toContain('7 – Deces');
    expect(
      [...screen.getByTestId<HTMLSelectElement>('risk-factor-probability').options].map(
        (option) => option.textContent
      )
    ).toContain('1 – Extrem de rare, o dată la peste 10 ani');

    await user.selectOptions(screen.getByTestId('risk-factor-component'), 'work_environment');
    await user.click(screen.getByTestId('risk-factor-group'));
    const own = await screen.findByRole('group', { name: 'Folosite de tine' });
    expect(
      within(own)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['Alte riscuri']);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Factori de risc fizic',
      'Factori de risc chimic',
      'Factori de risc biologic',
      'Caracterul special al mediului',
      'Alte riscuri',
    ]);
    await user.click(screen.getByRole('option', { name: 'Factori de risc fizic' }));
    await user.type(screen.getByTestId('risk-factor-description'), 'Zgomot peste limită');
    await user.selectOptions(screen.getByTestId('risk-factor-gravity'), '3');
    await user.selectOptions(screen.getByTestId('risk-factor-probability'), '6');
    expect(screen.getByTestId('risk-factor-level').textContent).toContain('Nivel 4');
    expect(screen.getByTestId('risk-factor-level').dataset.unacceptable).toBe('true');
    const deadlineLabel = () =>
      document.querySelector('label[for="risk-factor-deadline"]')?.textContent;
    expect(deadlineLabel()).toContain('(opțional)');
    expect(
      screen.getByRole('group', { name: /Măsuri de prevenire.*pentru documentația SSM/ })
    ).toBeTruthy();
    await user.click(screen.getByTestId('risk-factor-measure-add'));
    expect(deadlineLabel()).toContain('planul de prevenire și protecție');
    await user.click(screen.getByTestId('risk-factor-measure-add'));
    const [first, second] = screen.getAllByTestId('risk-factor-measure');
    await user.type(within(first!).getByTestId('risk-factor-measure-description'), 'Antifoane');
    await user.selectOptions(
      within(second!).getByTestId('risk-factor-measure-kind'),
      'organizational'
    );
    await user.type(
      within(second!).getByTestId('risk-factor-measure-description'),
      'Pauze în spațiu liniștit'
    );
    await user.type(screen.getByTestId('risk-factor-deadline'), 'Permanent');
    await typeResponsible(user, 'Șef atelier');
    await waitFor(() =>
      expect(bodiesOf('/risk-factor-suggestions', 'GET').length).toBeGreaterThan(0)
    );
    await user.click(screen.getByTestId('risk-factor-save'));

    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors`, 'POST')).toEqual([
        {
          component: 'work_environment',
          group: 'Factori de risc fizic',
          description: 'Zgomot peste limită',
          gravityClass: 3,
          probabilityClass: 6,
          measures: [
            { kind: 'technical', description: 'Antifoane' },
            { kind: 'organizational', description: 'Pauze în spațiu liniștit' },
          ],
          actions: null,
          deadline: 'Permanent',
          responsiblePerson: 'Șef atelier',
          observations: null,
        },
      ])
    );
    expect(await screen.findByText('Factorul a fost adăugat.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('risk-factor-dialog')).toBeNull());
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(5);
    expect(screen.getByTestId('risk-factors-count').textContent).toBe('5 factori');
  });

  it('keeps the factor panel open on Escape while it saves, so a failure shows', async () => {
    mockEvaluationsApi();
    const answer = fetchMock.getMockImplementation()!;
    let fail = () => {};
    fetchMock.mockImplementation((input, init) =>
      init?.method === 'PUT' && String(input).includes(`/factors/${movingParts.id}`)
        ? new Promise<Response>((resolve) => {
            fail = () => resolve(Response.json({ error: 'internal' }, { status: 500 }));
          })
        : answer(input, init)
    );
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('risk-factor-row');

    await user.click(within(rows[0]!).getByTestId('risk-factor-gravity-class'));
    const editor = await screen.findByTestId('risk-factor-dialog');
    await user.selectOptions(screen.getByTestId('risk-factor-probability'), '2');
    await user.click(screen.getByTestId('risk-factor-save'));
    await waitFor(() =>
      expect(screen.getByTestId('risk-factor-save').textContent).toBe('Se salvează…')
    );

    await user.keyboard('{Escape}');
    expect(screen.getByTestId('risk-factor-dialog')).toBe(editor);

    fail();
    expect((await within(editor).findByTestId('risk-factor-error')).textContent).toBe(
      'Nu am putut salva factorul. Verifică conexiunea și încearcă din nou.'
    );
  });

  it('edits a factor from its row and deletes another after asking', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('risk-factor-row');

    await user.click(within(rows[0]!).getByTestId('risk-factor-gravity-class'));
    await screen.findByTestId('risk-factor-dialog');
    expect(screen.getByTestId<HTMLSelectElement>('risk-factor-gravity').value).toBe('4');
    expect(
      screen.getAllByTestId<HTMLTextAreaElement>('risk-factor-measure-description')[0]!.value
    ).toBe('Apărători la piesele în mișcare');
    await user.selectOptions(screen.getByTestId('risk-factor-probability'), '2');
    await user.click(screen.getByTestId('risk-factor-save'));
    await waitFor(() =>
      expect(
        bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors/${movingParts.id}`, 'PUT')
      ).toHaveLength(1)
    );
    await waitFor(() =>
      expect(
        within(screen.getAllByTestId('risk-factor-row')[0]!).getByTestId('risk-level').textContent
      ).toBe('Nivel 3')
    );

    await user.click(
      within(screen.getAllByTestId('risk-factor-row')[1]!).getByTestId('risk-factor-actions')
    );
    await user.click(await screen.findByTestId('risk-factor-remove'));
    expect((await screen.findByTestId('risk-factor-remove-dialog')).textContent).toContain(
      'Tăiere cu scule de mână'
    );
    await user.click(screen.getByTestId('risk-factor-remove-confirm'));
    await waitFor(() => expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(3));
    expect(
      bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors/${cuts.id}`, 'DELETE')
    ).toHaveLength(1);
  });

  it("copies the factors of another of the client's evaluations", async () => {
    mockEvaluationsApi();
    mount(`${positionsPage}/${cashier.id}/fisa-de-evaluare`);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factors-copy'));
    const source = await screen.findByTestId<HTMLSelectElement>('risk-factors-copy-source');
    await waitFor(() => expect(source.options).toHaveLength(3));
    expect([...source.options].map((option) => option.textContent)).toEqual([
      'Alege o fișă…',
      'Sudor (4 factori)',
      'Vizitatori (un factor)',
    ]);
    await user.selectOptions(source, welderEvaluation.id);
    await user.click(screen.getByTestId('risk-factors-copy-confirm'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${cashierEvaluation.id}/factors/copy`, 'POST')).toEqual([
        { fromEvaluationId: welderEvaluation.id },
      ])
    );
    expect(await screen.findByText('Fișa are acum 4 factori.')).toBeTruthy();
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(4);
  });

  it('deletes the evaluation after asking, and goes back to the position', async () => {
    mockEvaluationsApi();
    const runtime = mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-evaluation-remove'));
    expect((await screen.findByTestId('risk-evaluation-remove-dialog')).textContent).toContain(
      '4 factori și măsurile lor se șterg odată cu ea.'
    );
    await user.click(screen.getByTestId('risk-evaluation-remove-confirm'));
    await waitFor(() => expect(runtime.router.state.location.pathname).toBe(welderPage));
    expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}`, 'DELETE')).toHaveLength(1);
    expect(runtime.router.state.location.hash).toBe('risk-evaluation');
    expect((await screen.findByTestId('position-risk-state')).textContent).toBe('Neevaluat');
  });

  it('forgets a failed deletion once the dialog is closed', async () => {
    mockEvaluationsApi();
    const own = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      init?.method === 'DELETE' &&
      new URL(String(input)).pathname === `${evaluationsPath}/${welderEvaluation.id}`
        ? Response.json({ error: 'internal', message: 'down' }, { status: 500 })
        : own(input, init)
    );
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-evaluation-remove'));
    await user.click(await screen.findByTestId('risk-evaluation-remove-confirm'));
    expect(await screen.findByTestId('risk-evaluation-remove-error')).toBeTruthy();
    await user.click(
      within(screen.getByTestId('risk-evaluation-remove-dialog')).getByText('Renunță')
    );
    await waitFor(() => expect(screen.queryByTestId('risk-evaluation-remove-dialog')).toBeNull());
    await user.click(screen.getByTestId('risk-evaluation-remove'));
    await screen.findByTestId('risk-evaluation-remove-dialog');
    expect(screen.queryByTestId('risk-evaluation-remove-error')).toBeNull();
  });

  it('is read-only for an archived client', async () => {
    mockEvaluationsApi({ client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' } });
    mount(welderEvaluationPage);
    expect(await screen.findAllByTestId('risk-factor-row')).toHaveLength(4);
    expect(screen.queryByTestId('risk-factor-add')).toBeNull();
    expect(screen.queryByTestId('risk-factors-copy')).toBeNull();
    expect(screen.queryByTestId('risk-factor-actions')).toBeNull();
    expect(screen.queryByTestId('work-system-edit')).toBeNull();
    expect(screen.queryByTestId('risk-evaluation-remove')).toBeNull();
    expect(screen.queryByTestId('risk-factor-gap')).toBeNull();
  });
});

describe('the factor editor', () => {
  const phoneScreen = () => {
    const media = window.matchMedia;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ ...media(query), matches: query === '(width < 40rem)' }))
    );
  };

  async function fillFactor(user: ReturnType<typeof userEvent.setup>, description: string) {
    await user.type(screen.getByTestId('risk-factor-description'), description);
    await user.selectOptions(screen.getByTestId('risk-factor-gravity'), '3');
    await user.selectOptions(screen.getByTestId('risk-factor-probability'), '6');
  }

  it('opens in a dialog on a wide screen, with the box to add another unticked', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    const editor = await screen.findByTestId('risk-factor-dialog');
    expect(editor.dataset.slot).toBe('dialog-content');
    expect(within(editor).getByRole('heading', { name: 'Factor nou' })).toBeTruthy();
    expect(within(editor).getByRole('button', { name: 'Renunță' })).toBeTruthy();
    expect(within(editor).getByTestId('risk-factor-add-another').getAttribute('aria-checked')).toBe(
      'false'
    );
    expect(within(editor).getByTestId('risk-factor-save').textContent).toBe('Adaugă');
  });

  it("suggests the client's administrator first for the person responsible, and saves the name", async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    await screen.findByTestId('risk-factor-dialog');
    expect(screen.getByTestId('risk-factor-deadline').getAttribute('placeholder')).toBe(
      'Permanent, 30.11.2026, trimestrial…'
    );
    expect(screen.getByText(/De obicei administratorul/).id).toBe('risk-factor-plan-note');

    await user.click(screen.getByTestId('risk-factor-responsible'));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(5));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Maria PopescuAdministrator',
      'Andrei VasilescuȘef de atelier',
      'Ioana MarinContabil',
      'Factori de risc mecanicFolosit anterior',
      'PermanentFolosit anterior',
    ]);
    await user.click(screen.getByRole('option', { name: /Maria Popescu/ }));
    expect(screen.getByTestId('risk-factor-responsible').textContent).toContain('Maria Popescu');

    await fillFactor(user, 'Zgomot peste limită');
    await user.click(screen.getByTestId('risk-factor-save'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors`, 'POST')).toEqual([
        expect.objectContaining({ responsiblePerson: 'Maria Popescu' }),
      ])
    );
  });

  it('opens as a drawer from the bottom on a phone, closed from its header', async () => {
    phoneScreen();
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    const editor = await screen.findByTestId('risk-factor-dialog');
    expect(editor.dataset.slot).toBe('drawer-content');
    expect(within(editor).getByRole('heading', { name: 'Factor nou' })).toBeTruthy();
    expect(within(editor).getByTestId('risk-factor-add-another')).toBeTruthy();
    expect(within(editor).getByTestId('risk-factor-save').textContent).toBe('Adaugă');

    await fillFactor(user, 'Zgomot peste limită');
    await user.click(within(editor).getByTestId('risk-factor-save'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors`, 'POST')).toHaveLength(1)
    );
    await waitFor(() => expect(screen.queryByTestId('risk-factor-dialog')).toBeNull());

    await user.click(screen.getByTestId('risk-factor-add'));
    await user.click(
      within(await screen.findByTestId('risk-factor-dialog')).getByRole('button', {
        name: 'Închide',
      })
    );
    await waitFor(() => expect(screen.queryByTestId('risk-factor-dialog')).toBeNull());
  });

  it('with the box ticked, stays open for the next factor, keeping the component and the group', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    const editor = await screen.findByTestId('risk-factor-dialog');
    await user.click(within(editor).getByTestId('risk-factor-add-another'));

    await user.selectOptions(screen.getByTestId('risk-factor-component'), 'work_environment');
    await user.click(screen.getByTestId('risk-factor-group'));
    await user.click(screen.getByTestId('risk-factor-group-search'));
    await user.paste('Fizici');
    await user.click(screen.getByRole('option', { name: 'Folosește „Fizici”' }));
    await fillFactor(user, 'Zgomot');
    await user.click(screen.getByTestId('risk-factor-measure-add'));
    await user.type(screen.getByTestId('risk-factor-measure-description'), 'Căști');
    await user.type(screen.getByTestId('risk-factor-deadline'), 'Zilnic');
    await typeResponsible(user, 'Șef');
    await user.click(screen.getByTestId('risk-factor-save'));

    expect(
      await screen.findByText('Factorul a fost adăugat. Completează-l pe următorul.')
    ).toBeTruthy();
    const description = screen.getByTestId<HTMLTextAreaElement>('risk-factor-description');
    await waitFor(() => expect(document.activeElement).toBe(description));
    expect(screen.getByTestId('risk-factor-dialog')).toBe(editor);
    expect(screen.getByTestId<HTMLSelectElement>('risk-factor-component').value).toBe(
      'work_environment'
    );
    expect(screen.getByTestId('risk-factor-group').textContent).toBe('Fizici');
    expect(description.value).toBe('');
    expect(screen.getByTestId<HTMLSelectElement>('risk-factor-gravity').value).toBe('');
    expect(screen.queryAllByTestId('risk-factor-measure')).toHaveLength(0);
    expect(screen.getByTestId<HTMLInputElement>('risk-factor-deadline').value).toBe('');
    expect(screen.queryByTestId('risk-factor-description-error')).toBeNull();
    expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(5);

    await fillFactor(user, 'Lumină');
    await user.click(screen.getByTestId('risk-factor-save'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors`, 'POST')).toHaveLength(2)
    );
    expect(bodiesOf(`${evaluationsPath}/${welderEvaluation.id}/factors`, 'POST')[1]).toMatchObject({
      component: 'work_environment',
      group: 'Fizici',
      description: 'Lumină',
      measures: [],
    });
    await waitFor(() => expect(screen.getAllByTestId('risk-factor-row')).toHaveLength(6));
    expect(screen.getByTestId('risk-factor-dialog')).toBe(editor);

    await user.click(within(editor).getByRole('button', { name: 'Renunță' }));
    await waitFor(() => expect(screen.queryByTestId('risk-factor-dialog')).toBeNull());
    await user.click(screen.getByTestId('risk-factor-add'));
    expect(
      (await screen.findByTestId('risk-factor-add-another')).getAttribute('aria-checked')
    ).toBe('true');
  });

  it('starts with the box unticked when the browser keeps no storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('risk-factor-add'));
    const box = await screen.findByTestId('risk-factor-add-another');
    expect(box.getAttribute('aria-checked')).toBe('false');
    await user.click(box);
    expect(box.getAttribute('aria-checked')).toBe('true');
    vi.restoreAllMocks();
  });

  it('edits a factor without the box to add another', async () => {
    mockEvaluationsApi();
    mount(welderEvaluationPage);
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('risk-factor-row');
    await user.click(within(rows[0]!).getByTestId('risk-factor-actions'));
    await user.click(await screen.findByTestId('risk-factor-edit'));
    const editor = await screen.findByTestId('risk-factor-dialog');
    expect(within(editor).getByRole('heading', { name: 'Modifică factorul' })).toBeTruthy();
    expect(within(editor).queryByTestId('risk-factor-add-another')).toBeNull();
    expect(within(editor).getByTestId('risk-factor-save').textContent).toBe('Salvează');
  });
});

describe("a client's evaluations outside its positions", () => {
  const sensitiveGroupsPath = `/clients/${clientId}/sensitive-groups-state`;

  it('asks about the sensitive groups until they are evaluated or declared absent, and takes the declaration back', async () => {
    mockEvaluationsApi();
    mount(positionsPage);
    const user = userEvent.setup();
    const card = await screen.findByTestId('client-risk-evaluations-card');
    const rows = await within(card).findAllByTestId('client-risk-evaluation-row');
    expect(
      rows.map((row) => within(row).getByTestId('client-risk-evaluation-title').textContent)
    ).toEqual(['Grupuri sensibile', 'Vizitatori']);
    const groups = rows[0]!;
    expect(within(groups).getByTestId('sensitive-groups-state').textContent).toBe('Neevaluat');
    expect(within(groups).getByTestId('client-risk-evaluation-note').textContent).toBe(
      'Femei gravide, lăuze sau care alăptează, tineri sub 18 ani, persoane cu dizabilități.'
    );
    expect(within(groups).getByTestId('sensitive-groups-start').textContent).toBe('Evaluează');
    expect(within(groups).getByTestId('sensitive-groups-none').textContent).toBe(
      'Nu există grupuri sensibile'
    );
    expect(within(rows[1]!).getByTestId('client-risk-evaluation-state').getAttribute('href')).toBe(
      `${positionsPage}/fise-de-evaluare/${visitors.id}`
    );

    await user.click(within(groups).getByTestId('sensitive-groups-none'));
    await waitFor(() => expect(bodiesOf(sensitiveGroupsPath, 'PUT')).toEqual([{ state: 'none' }]));
    expect(
      await screen.findByText('Am notat că clientul nu are lucrători din grupurile sensibile.')
    ).toBeTruthy();
    await waitFor(() =>
      expect(within(card).getByTestId('sensitive-groups-state').textContent).toBe(
        'Declarat fără grupuri sensibile'
      )
    );
    expect(within(card).getByTestId('client-risk-evaluation-note').textContent).toContain(
      'Clientul a declarat că nu are astfel de lucrători'
    );
    expect(within(card).getByTestId('sensitive-groups-start').textContent).toBe('Evaluează totuși');
    expect(within(card).queryByTestId('sensitive-groups-none')).toBeNull();

    await user.click(within(card).getByTestId('sensitive-groups-undo'));
    await waitFor(() =>
      expect(bodiesOf(sensitiveGroupsPath, 'PUT')).toEqual([
        { state: 'none' },
        { state: 'undecided' },
      ])
    );
    await waitFor(() =>
      expect(within(card).getByTestId('sensitive-groups-state').textContent).toBe('Neevaluat')
    );
    expect(within(card).getByTestId('sensitive-groups-none')).toBeTruthy();
  });

  it('shows what the server refused, in its words', async () => {
    mockEvaluationsApi();
    mount(positionsPage);
    const card = await screen.findByTestId('client-risk-evaluations-card');
    const answers = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === sensitiveGroupsPath
        ? Response.json(
            { error: 'conflict', message: 'taken', reason: 'sensitive_groups_evaluated' },
            { status: 409 }
          )
        : answers(input, init)
    );
    await userEvent.setup().click(await within(card).findByTestId('sensitive-groups-none'));
    expect((await within(card).findByTestId('client-risk-evaluations-error')).textContent).toBe(
      'Grupurile sensibile au deja o fișă de evaluare a riscurilor; reîncarcă pagina ca s-o vezi.'
    );
  });

  it('starts the sensitive groups evaluation and opens it, also over a declaration', async () => {
    mockEvaluationsApi({ sensitiveGroupsState: 'none' });
    const runtime = mount(positionsPage);
    const card = await screen.findByTestId('client-risk-evaluations-card');
    const start = await within(card).findByTestId('sensitive-groups-start');
    expect(start.textContent).toBe('Evaluează totuși');

    await userEvent.setup().click(start);
    await waitFor(() =>
      expect(bodiesOf(evaluationsPath, 'POST')).toEqual([{ kind: 'sensitive_groups' }])
    );
    await screen.findByTestId('risk-evaluation-page');
    expect(runtime.router.state.location.pathname).toMatch(
      new RegExp(`^${positionsPage}/fise-de-evaluare/[0-9a-f-]+$`)
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Fișa de evaluare a riscurilor · Grupuri sensibile',
      })
    ).toBeTruthy();
    expect(screen.getByTestId('page-back').getAttribute('aria-label')).toBe('Înapoi');
  });

  it('adds one by name, and puts a name the client already uses on the field', async () => {
    mockEvaluationsApi({
      create: () =>
        Response.json(
          { error: 'conflict', message: 'taken', reason: 'risk_evaluation_name_taken' },
          { status: 409 }
        ),
    });
    mount(positionsPage);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('client-risk-evaluation-add'));
    await user.type(await screen.findByTestId('client-risk-evaluation-name'), 'Vizitatori');
    await user.click(screen.getByTestId('client-risk-evaluation-save'));
    await waitFor(() =>
      expect(bodiesOf(evaluationsPath, 'POST')).toEqual([{ kind: 'other', name: 'Vizitatori' }])
    );
    expect((await screen.findByTestId('client-risk-evaluation-name-error')).textContent).toBe(
      'Clientul are deja o fișă de evaluare a riscurilor cu această denumire.'
    );
    expect(screen.getByTestId('client-risk-evaluation-dialog')).toBeTruthy();
  });

  it('records the work task, the people exposed and the name of its own', async () => {
    mockEvaluationsApi();
    mount(`${positionsPage}/fise-de-evaluare/${visitors.id}`);
    const card = await screen.findByTestId('work-system-card');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Fișa de evaluare a riscurilor · Vizitatori' })
    ).toBeTruthy();
    expect(within(card).getByTestId('work-system-exposed-persons').textContent).toBe(
      'Min. 3 persoane'
    );
    expect(screen.queryByTestId('client-section')).toBeNull();
    expect(screen.getByTestId('client-fact').textContent).toBe(sampleClient.legalName);
    const back = screen.getByTestId('page-back');
    expect(back.getAttribute('aria-label')).toBe('Înapoi la posturile de lucru');
    expect(back.getAttribute('href')).toBe(positionsPage);

    const user = userEvent.setup();
    await user.click(within(card).getByTestId('work-system-edit'));
    const name = screen.getByTestId('work-system-name-input');
    await user.clear(name);
    await user.type(name, 'Vizitatori și curieri');
    await user.click(screen.getByTestId('work-system-save'));
    await waitFor(() =>
      expect(bodiesOf(`${evaluationsPath}/${visitors.id}`, 'PATCH')).toEqual([
        {
          meansOfProduction: 'Aparat de sudură, polizor unghiular.',
          workEnvironment: 'Atelier ventilat natural.',
          exposure: '8 h / schimb',
          workTask: 'Vizitează atelierul însoțiți.',
          exposedPersons: 'Min. 3 persoane',
          name: 'Vizitatori și curieri',
        },
      ])
    );
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Fișa de evaluare a riscurilor · Vizitatori și curieri',
      })
    ).toBeTruthy();
  });

  it("sends a position's evaluation to its address under the position", async () => {
    mockEvaluationsApi();
    const runtime = mount(`${positionsPage}/fise-de-evaluare/${welderEvaluation.id}`);
    await screen.findByTestId('risk-evaluation-page');
    expect(runtime.router.state.location.pathname).toBe(welderEvaluationPage);
  });

  it('is not found for an evaluation the client does not have', async () => {
    mockEvaluationsApi();
    mount(`${positionsPage}/fise-de-evaluare/${uuid()}`);
    expect(await screen.findByTestId('risk-evaluation-not-found')).toBeTruthy();
  });
});

describe('a page still loading or failing to load', () => {
  it.each([
    ['a position', positionsPath, welderPage, positionsPage],
    [
      "a position's sheet",
      `${positionsPath}/${welder.id}/risk-evaluation`,
      welderEvaluationPage,
      welderPage,
    ],
    [
      "a client's sheet",
      `${evaluationsPath}/${visitors.id}`,
      `${positionsPage}/fise-de-evaluare/${visitors.id}`,
      positionsPage,
    ],
    ["a position's sheet, before its position", positionsPath, welderEvaluationPage, welderPage],
  ])('shows the way back while %s loads', async (_, slowPath, path, parent) => {
    mockEvaluationsApi();
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) =>
      new URL(String(input)).pathname === slowPath
        ? new Promise<Response>(() => {})
        : answer(input, init)
    );
    mount(path);
    const back = await screen.findByTestId('page-back', {}, { timeout: 3000 });
    expect(back.getAttribute('href')).toBe(parent);
    expect(screen.queryByTestId('client-page')).toBeNull();
  });

  function failing(path: string) {
    mockEvaluationsApi();
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === path
        ? Response.json({ error: 'internal', message: 'Eroare' }, { status: 500 })
        : answer(input, init)
    );
  }

  it.each([
    ['a position', positionsPath, welderPage, 'job-position-error', positionsPage],
    [
      "a position's sheet",
      `${positionsPath}/${welder.id}/risk-evaluation`,
      welderEvaluationPage,
      'risk-evaluation-error',
      welderPage,
    ],
    [
      "a client's sheet",
      `${evaluationsPath}/${visitors.id}`,
      `${positionsPage}/fise-de-evaluare/${visitors.id}`,
      'risk-evaluation-error',
      positionsPage,
    ],
  ])('keeps the way back on %s', async (_, failingPath, path, errorTestId, parent) => {
    failing(failingPath);
    mount(path);
    expect(await screen.findByTestId(errorTestId)).toBeTruthy();
    expect(screen.queryByTestId('client-page')).toBeNull();
    expect(screen.getByTestId('page-back').getAttribute('href')).toBe(parent);
  });
});

describe('the factor list', () => {
  it('puts the components in the order of the sheet and keeps the order inside them', () => {
    const overtime = { ...careless, id: 'f-overtime', component: 'work_task' as const };
    const sections = sectionsOf([overtime, careless, movingParts, electric, cuts]);
    expect(sections.map((section) => [section.component, section.count])).toEqual([
      ['means_of_production', 3],
      ['executant', 1],
      ['work_task', 1],
    ]);
    expect(sections[0]!.groups.map((group) => group.factors.map((factor) => factor.id))).toEqual([
      [movingParts.id, cuts.id],
      [electric.id],
    ]);
  });

  it('counts factors the Romanian way and words the state of an evaluation', () => {
    expect([0, 1, 2, 20, 101].map(factorCountLabel)).toEqual([
      'Niciun factor',
      'Un factor',
      '2 factori',
      '20 de factori',
      '101 factori',
    ]);
    expect(evaluationStateLabel(null)).toBe('Neevaluat');
    expect(evaluationStateLabel({ factorCount: 0, globalRiskLevel: null })).toBe('Fără factori');
    expect(evaluationStateLabel({ factorCount: 1, globalRiskLevel: 2 })).toBe(
      'Nivel global 2,00 · 1 factor'
    );
    expect(evaluationLevelLabel({ factorCount: 5, globalRiskLevel: 3.919 })).toBe(
      'Nivel global 3,92'
    );
  });
});

describe('a failed change', () => {
  it('is put down to an archived client only when the API says so', () => {
    expect(evaluationFailure(new ApiHttpError(409, { reason: 'client_archived' }), 'Eroare.')).toBe(
      'Clientul este arhivat; fișele lui de evaluare a riscurilor nu se mai schimbă.'
    );
    expect(evaluationFailure(new ApiHttpError(409, { reason: 'other' }), 'Eroare.')).toBe(
      'Eroare.'
    );
  });
});
