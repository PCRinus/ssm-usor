import { createStarterPlan, type EvacuationPlanScene } from '@ssm-usor/evacuation-plan';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { EvacuationPlanResponsePlan, SaveEvacuationPlanRequest } from '@/api/generated/api';
import { formatRoDate, romanianTodayIso } from '@/lib/dates';
import { installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, workplaceId, workplaceListItem } from '@/test/records';

import { planSaves } from './plan-saves';
import { confirmPlanSave, saveWithConfirmation } from './plans-api';

vi.mock('@ssm-usor/evacuation-plan', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ssm-usor/evacuation-plan')>()),
  exportEvacuationPlanPdf: async () => new TextEncoder().encode('%PDF-1.7'),
}));
installFetchMock();
const path = '/planuri-de-evacuare';
const drawing = createStarterPlan('birou_parter');
const client = clientRecord();
const plan: EvacuationPlanResponsePlan = {
  id: crypto.randomUUID(),
  clientId,
  clientName: client.legalName,
  workplaceId,
  workplaceName: 'Sediu social',
  locality: 'București',
  archived: false,
  editable: true,
  levelTitle: 'Parter',
  paperFormat: 'A3',
  postingPoints: 2,
  version: 1,
  updatedAt: '2026-12-10T09:00:00Z',
  scene: JSON.stringify(drawing),
};
function setup(items = [plan], initialPath = path, listResponse?: Promise<Response>) {
  const writes: SaveEvacuationPlanRequest[] = [];
  mockApi((init, { pathname }) => {
    if (pathname === '/evacuation-plans') return listResponse ?? Response.json({ items });
    if (pathname.startsWith('/evacuation-plans/')) {
      const id = pathname.split('/').pop();
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as SaveEvacuationPlanRequest;
        writes.push(body);
        return Response.json({
          plan: { ...plan, id, scene: body.scene, version: body.expectedVersion + 1 },
        });
      }
      return Response.json({
        plan: items.find((p) => p.id === id) ?? { ...plan, id, scene: writes.at(-1)?.scene },
      });
    }
    if (pathname === '/clients') return Response.json({ items: [client], total: 1 });
    if (pathname === `/clients/${clientId}`) return Response.json({ client });
    if (pathname.endsWith('/workplaces'))
      return Response.json({
        items: [
          workplaceListItem({ assemblyPoint: 'În curte' }),
          workplaceListItem({
            name: 'Sediu fără activitate',
            officeHasActivity: false,
            id: crypto.randomUUID(),
          }),
        ],
      });
    if (pathname.endsWith('/document-details'))
      return Response.json({ documentDetails: { legalRepresentativeName: 'Ana Marin' } });
    if (pathname.endsWith('/fire-safety'))
      return Response.json({ fireSafety: { smokingPolicy: 'forbidden_everywhere' } });
    if (
      ['/fire-buildings', '/fire-equipment', '/fire-installations'].some((s) =>
        pathname.endsWith(s)
      )
    )
      return Response.json({ items: [] });
  });
  const runtime = mountApp(authFixture(makeSession()).client, initialPath);
  return { writes, runtime };
}
describe('evacuation plan directory', () => {
  it('limits row actions to editing and PDF download and searches across clients', async () => {
    const user = userEvent.setup();
    setup([
      plan,
      {
        ...plan,
        id: crypto.randomUUID(),
        clientId: crypto.randomUUID(),
        clientName: 'Școala de dans',
        levelTitle: 'Sala mare',
        archived: true,
        editable: false,
      },
    ]);
    const table = within(await screen.findByRole('table'));
    expect(table.getAllByRole('link', { name: 'Editează' })).toHaveLength(1);
    expect(table.getAllByRole('button', { name: /Descarcă PDF/ })).toHaveLength(2);
    expect(table.queryByRole('button', { name: /Duplică|Copiază/ })).toBeNull();
    await user.type(screen.getByTestId('plans-search'), 'scoala{Enter}');
    await waitFor(() => expect(table.queryByText('Parter')).toBeNull());
    expect(table.getByText('Sala mare')).toBeTruthy();
  });
  const otherClient = crypto.randomUUID();
  const north = { ...plan, workplaceName: 'Atelier Nord', locality: 'Bistrița' };
  const south = {
    ...plan,
    id: crypto.randomUUID(),
    workplaceId: crypto.randomUUID(),
    workplaceName: 'Atelier Sud',
    locality: 'Brașov',
    levelTitle: 'Mezanin',
  };
  const depot = {
    ...plan,
    id: crypto.randomUUID(),
    clientId: otherClient,
    clientName: 'Livada SRL',
    workplaceId: crypto.randomUUID(),
    workplaceName: 'Depozit',
    locality: 'Arad',
    levelTitle: 'Birouri',
  };

  it('requires a client for workplace and locality search, even on a bookmarked workplace URL', async () => {
    const user = userEvent.setup();
    const { runtime } = setup([north, south, depot], path + '?workplace=' + workplaceId);
    const table = within(await screen.findByRole('table'));
    expect(table.getByText('Birouri')).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.search.workplace).toBeUndefined());
    await user.click(screen.getByTestId('plans-filters'));
    const panel = within(await screen.findByTestId('plans-filters-panel'));
    expect(panel.getByText('Alege mai întâi un client.')).toBeTruthy();
    expect(panel.queryByText(/Atelier Nord/)).toBeNull();
    await user.keyboard('{Escape}');
    await user.type(screen.getByTestId('plans-search'), 'bistrita{Enter}');
    await screen.findByText('Niciun plan găsit');
    await user.click(screen.getByTestId('plans-filters'));
    await user.click(await screen.findByTestId('plans-filters-client-' + clientId));
    await screen.findByRole('table');
    expect(screen.getByTestId('plans-filters-workplace-' + workplaceId)).toBeTruthy();
    expect(screen.queryByTestId('plans-filters-workplace-' + depot.workplaceId)).toBeNull();
  });

  it('scopes workplaces to selected clients and prunes incompatible selections', async () => {
    const user = userEvent.setup();
    const { runtime } = setup([north, south, depot]);
    await user.click(await screen.findByTestId('plans-filters'));
    await user.click(await screen.findByTestId('plans-filters-client-' + clientId));
    await user.click(await screen.findByTestId('plans-filters-workplace-' + workplaceId));
    await waitFor(() => expect(runtime.router.state.location.search.workplace).toBe(workplaceId));
    await user.click(screen.getByTestId('plans-filters-client-' + otherClient));
    await screen.findByTestId('plans-filters-workplace-' + depot.workplaceId);
    await user.click(screen.getByTestId('plans-filters-client-' + clientId));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ client: otherClient })
    );
    expect(screen.queryByTestId('plans-filters-workplace-' + depot.workplaceId)).toBeNull();
    expect(screen.queryByTestId('plans-filters-workplace-' + workplaceId)).toBeNull();
    await user.keyboard('{Escape}');
    expect(within(await screen.findByRole('table')).getByText('Birouri')).toBeTruthy();
  });

  it('removes a stale workplace from a client link and retains the format filter', async () => {
    const { runtime } = setup(
      [north, south, depot],
      path + '?client=' + clientId + '&workplace=' + depot.workplaceId + '&format=A3'
    );
    const table = within(await screen.findByRole('table'));
    expect(table.getByText('Mezanin')).toBeTruthy();
    expect(table.queryByText('Birouri')).toBeNull();
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ client: clientId, format: 'A3' })
    );
  });

  it('uses the pending client on mobile and discards draft changes when closed', async () => {
    const media = window.matchMedia;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ ...media(query), matches: query === '(max-width: 767px)' }))
    );
    try {
      const user = userEvent.setup();
      const { runtime } = setup([north, south, depot]);
      await user.click(await screen.findByTestId('plans-filters'));
      const sheet = within(await screen.findByTestId('plans-filters-sheet'));
      expect(sheet.getByText('Alege mai întâi un client.')).toBeTruthy();
      await user.click(sheet.getByTestId('plans-filters-group-client'));
      await user.click(sheet.getByTestId('plans-filters-client-' + clientId));
      await user.click(sheet.getByTestId('plans-filters-group-workplace'));
      expect(sheet.queryByTestId('plans-filters-workplace-' + depot.workplaceId)).toBeNull();
      await user.click(sheet.getByTestId('plans-filters-workplace-' + workplaceId));
      expect(sheet.getByTestId('plans-filters-apply').textContent).toContain('Arată 1 plan');
      expect(runtime.router.state.location.search).toEqual({});
      await user.click(sheet.getByRole('button', { name: 'Închide' }));
      await waitFor(() => expect(screen.queryByTestId('plans-filters-sheet')).toBeNull());
      expect(runtime.router.state.location.search).toEqual({});
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('offers a short searchable client list and only the selected client’s workplaces at scale', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 69 }, (_, i) => ({
      ...depot,
      id: crypto.randomUUID(),
      clientId: crypto.randomUUID(),
      clientName: 'Firma ' + i,
      workplaceId: crypto.randomUUID(),
    }));
    const sites = Array.from({ length: 8 }, (_, i) => ({
      ...north,
      id: crypto.randomUUID(),
      clientName: 'Școala Centrală',
      workplaceName: 'Corp ' + i,
      workplaceId: crypto.randomUUID(),
    }));
    setup([...many, ...sites]);
    await user.click(await screen.findByTestId('plans-filters'));
    expect(screen.queryByTestId('plans-filters-workplace-add')).toBeNull();
    await user.click(await screen.findByTestId('plans-filters-client-add'));
    expect(
      within(await screen.findByRole('list', { name: 'Client' })).getAllByRole('checkbox')
    ).toHaveLength(6);
    await user.click(screen.getByRole('button', { name: 'Arată toate opțiunile (70)' }));
    expect(
      within(screen.getByRole('list', { name: 'Client' })).getAllByRole('checkbox')
    ).toHaveLength(70);
    await user.type(screen.getByTestId('plans-filters-client-search'), 'scoala');
    await user.click(screen.getByTestId('plans-filters-client-' + clientId));
    await user.keyboard('{Escape}');
    await user.click(await screen.findByTestId('plans-filters-workplace-add'));
    await user.type(await screen.findByTestId('plans-filters-workplace-search'), 'Corp 7');
    await user.click(screen.getByTestId('plans-filters-workplace-' + sites[7]!.workplaceId));
    await waitFor(() =>
      expect(screen.getByTestId('plans-total').textContent).toContain('1 plan · 1 client')
    );
  });
  it('defers thumbnail scene fetches until visible, renders PosterPreviewSvg, and caches revisits', async () => {
    const observers: Array<{
      node: Element;
      report: IntersectionObserverCallback;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        constructor(private report: IntersectionObserverCallback) {}
        observe(node: Element) {
          observers.push({ node, report: this.report, disconnect: this.disconnect });
        }
        unobserve() {}
      }
    );
    try {
      const other = {
        ...plan,
        id: crypto.randomUUID(),
        levelTitle: 'Etaj 1',
        paperFormat: 'A4' as const,
      };
      const user = userEvent.setup();
      setup([plan, other]);
      const table = within(await screen.findByRole('table'));
      const thumbs = table.getAllByTestId('plan-thumbnail');
      expect(thumbs).toHaveLength(2);
      expect(requestsTo(`/evacuation-plans/${plan.id}`, 'GET')).toHaveLength(0);
      expect(requestsTo(`/evacuation-plans/${other.id}`, 'GET')).toHaveLength(0);

      const first = observers[0]!;
      act(() => {
        first.report(
          [{ isIntersecting: true, target: first.node } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      });

      await waitFor(() =>
        expect(requestsTo(`/evacuation-plans/${plan.id}`, 'GET')).toHaveLength(1)
      );
      await waitFor(() =>
        expect(
          thumbs[0]!.querySelector('svg[aria-label^="Previzualizare plan de evacuare"]')
        ).not.toBeNull()
      );
      expect(
        thumbs[1]!.querySelector('svg[aria-label^="Previzualizare plan de evacuare"]')
      ).toBeNull();
      expect(first.disconnect).toHaveBeenCalled();
      expect(requestsTo(`/evacuation-plans/${other.id}`, 'GET')).toHaveLength(0);

      await user.click(table.getAllByRole('link', { name: 'Editează' })[0]!);
      await screen.findByTestId('evacuation-topbar');
      expect(requestsTo(`/evacuation-plans/${plan.id}`, 'GET')).toHaveLength(2);

      await user.click(screen.getByTestId('page-back'));
      const refreshedTable = within(await screen.findByRole('table'));
      const revisitedThumbs = refreshedTable.getAllByTestId('plan-thumbnail');
      const revisitedFirst = observers.find((entry) => entry.node === revisitedThumbs[0])!;
      act(() => {
        revisitedFirst.report(
          [{ isIntersecting: true, target: revisitedFirst.node } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      });

      await waitFor(() =>
        expect(
          revisitedThumbs[0]!.querySelector('svg[aria-label^="Previzualizare plan de evacuare"]')
        ).not.toBeNull()
      );
      expect(requestsTo(`/evacuation-plans/${plan.id}`, 'GET')).toHaveLength(2);
      expect(requestsTo(`/evacuation-plans/${other.id}`, 'GET')).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fetches a fresh drawing before editing a cached plan', async () => {
    const user = userEvent.setup();
    const items = [plan];
    setup(items);
    const table = within(await screen.findByRole('table'));
    await user.click(table.getByRole('link', { name: 'Editează' }));
    await screen.findByTestId('evacuation-topbar');
    expect((screen.getByLabelText('Nivel / încăpere') as HTMLInputElement).value).toBe('PARTER');

    const changed = createStarterPlan('birou_parter');
    changed.meta.levelTitle = 'Etaj 4';
    items[0] = { ...plan, scene: JSON.stringify(changed), version: 2 };

    await user.click(screen.getByTestId('page-back'));
    const refreshedTable = within(await screen.findByRole('table'));
    await user.click(refreshedTable.getByRole('link', { name: 'Editează' }));
    await screen.findByTestId('evacuation-topbar');
    expect((screen.getByLabelText('Nivel / încăpere') as HTMLInputElement).value).toBe('Etaj 4');
  });

  it('clears a client with no plans when the first-plan wizard is dismissed', async () => {
    const user = userEvent.setup();
    const { runtime } = setup(
      [{ ...plan, clientId: crypto.randomUUID() }],
      path + '?client=' + clientId + '&add=true'
    );
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(runtime.router.state.location.search.client).toBeUndefined());
    expect(await screen.findByRole('table')).toBeTruthy();
  });

  it('preserves the client filter when the wizard closes before plans load', async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    const loading = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const { runtime } = setup([plan], path + '?client=' + clientId + '&add=true', loading);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    finish(Response.json({ items: [plan] }));
    await screen.findByRole('table');
    expect(runtime.router.state.location.search.client).toBe(clientId);
  });

  it('copies only through the wizard, preserving the original drawing and replacing example data', async () => {
    const user = userEvent.setup();
    const { writes, runtime } = setup();
    await user.click(await screen.findByRole('button', { name: 'Adaugă plan' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(await dialog.findByText(client.legalName));
    await user.click(await dialog.findByRole('button', { name: 'După un plan' }));
    expect(dialog.queryByText('Sediu fără activitate')).toBeNull();
    await user.type(dialog.getByLabelText(/Nivel sau încăpere.*obligatoriu/), 'Etaj 2');
    await user.click(dialog.getByRole('button', { name: 'Deschide editorul' }));
    await screen.findByTestId('evacuation-topbar');
    expect(runtime.router.state.location.pathname).not.toContain(plan.id);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      clientId,
      workplaceId,
      expectedVersion: 0,
      pdfBase64: btoa('%PDF-1.7'),
    });
    const scene = JSON.parse(writes[0]!.scene) as EvacuationPlanScene;
    expect(scene.rooms).toEqual(drawing.rooms);
    expect(scene.meta).toMatchObject({
      companyName: client.legalName,
      levelTitle: 'Etaj 2',
      workplaceAddress: 'Calea Victoriei 122A, București',
      approvedBy: 'Ana Marin',
      date: formatRoDate(romanianTodayIso()),
      draftedBy: '',
      maxOccupancy: null,
      assemblyPoint: 'În curte',
      smokingRule: 'forbidden_everywhere',
    });
  });
});
describe('saving posters', () => {
  const request = { baseUrl: 'https://api.example.test' };
  const body: SaveEvacuationPlanRequest = {
    clientId,
    workplaceId,
    expectedVersion: plan.version,
    scene: plan.scene,
    pdfBase64: btoa('%PDF-1.7'),
  };
  it.each([409, 503])(
    'recognizes a previously committed save after a %i response',
    async (status) => {
      const scene = JSON.stringify(Object.fromEntries(Object.entries(drawing).reverse()));
      const next = { ...plan, version: plan.version + 1, scene };
      mockApi((init) =>
        init?.method === 'PUT'
          ? Response.json({ error: 'conflict' }, { status })
          : Response.json({ plan: next })
      );
      expect(await saveWithConfirmation(plan.id, body, request)).toEqual({ plan: next });
    }
  );
  it('keeps a genuine concurrent edit as a conflict', async () => {
    const changed = {
      ...plan,
      version: plan.version + 1,
      scene: JSON.stringify(createStarterPlan('cafenea_comercial')),
    };
    mockApi((init) =>
      init?.method === 'PUT'
        ? Response.json({ error: 'conflict' }, { status: 409 })
        : Response.json({ plan: changed })
    );
    await expect(saveWithConfirmation(plan.id, body, request)).rejects.toMatchObject({
      status: 409,
    });
  });
  function createQueue() {
    const attempt = (record: EvacuationPlanResponsePlan, scene: EvacuationPlanScene) => ({
      ...body,
      expectedVersion: record.version,
      scene: JSON.stringify(scene),
    });
    return planSaves(
      plan,
      async (record, scene) =>
        (await saveWithConfirmation(record.id, attempt(record, scene), request)).plan,
      vi.fn(),
      (record, scene) => confirmPlanSave(record.id, attempt(record, scene), request)
    );
  }
  it('resumes queued edits at the confirmed version after the first response is lost', async () => {
    let stored = plan;
    const versions: number[] = [];
    mockApi((init) => {
      if (init?.method !== 'PUT') return Response.json({ plan: stored });
      const sent = JSON.parse(String(init.body)) as SaveEvacuationPlanRequest;
      versions.push(sent.expectedVersion);
      stored = { ...stored, version: stored.version + 1, scene: sent.scene };
      if (versions.length === 1) throw new TypeError('Connection lost');
      return Response.json({ plan: stored });
    });
    const saves = createQueue();
    saves.change(drawing);
    const first = saves.flush();
    saves.change(createStarterPlan('pensiune_camera'));
    expect(await first).toBe(true);
    expect(versions).toEqual([1, 2]);
    expect(saves.version()).toBe(3);
  });
  it.each(['committed', 'rejected', 'competing'])(
    'recovers after a %s write and a lost confirmation without overwriting another version',
    async (outcome) => {
      let stored = plan;
      let offline = true;
      const versions: number[] = [];
      const first = createStarterPlan('cafenea_comercial');
      const latest = createStarterPlan('pensiune_camera');
      mockApi((init) => {
        if (init?.method !== 'PUT') {
          if (offline) throw new TypeError('Still offline');
          return Response.json({ plan: stored });
        }
        const sent = JSON.parse(String(init.body)) as SaveEvacuationPlanRequest;
        versions.push(sent.expectedVersion);
        if (stored.version !== sent.expectedVersion)
          return Response.json({ error: 'conflict' }, { status: 409 });
        if (!offline || outcome !== 'rejected') {
          stored = {
            ...stored,
            version: stored.version + 1,
            scene: offline && outcome === 'competing' ? plan.scene : sent.scene,
          };
        }
        if (offline) throw new TypeError('Save response lost');
        return Response.json({ plan: stored });
      });
      const saves = createQueue();
      saves.change(first);
      expect(await saves.flush()).toBe(false);
      saves.change(latest);
      expect(await saves.flush()).toBe(false);
      offline = false;
      expect(await saves.flush()).toBe(outcome !== 'competing');
      expect(saves.dirty()).toBe(outcome === 'competing');
      expect(stored.scene).toBe(outcome === 'competing' ? plan.scene : JSON.stringify(latest));
      expect(versions.at(-1)).toBe(outcome === 'committed' ? 2 : 1);
    }
  );

  it('finishes an older render before writing the last edit with its new version', async () => {
    let resolve!: (plan: EvacuationPlanResponsePlan) => void;
    const first = new Promise<EvacuationPlanResponsePlan>((done) => {
      resolve = done;
    });
    const save = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce({ ...plan, version: 3 });
    const saves = planSaves(plan, save, vi.fn(), vi.fn());
    saves.change(drawing);
    const done = saves.flush();
    saves.change(createStarterPlan('plan_gol'));
    const latest = createStarterPlan('pensiune_camera');
    saves.change(latest);
    expect(save).toHaveBeenCalledTimes(1);
    resolve({ ...plan, version: 2 });
    expect(await done).toBe(true);
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ version: 2 }), latest);
    expect(saves.dirty()).toBe(false);
  });
  it('keeps unsaved work on a failed upload for retry', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({ ...plan, version: 2 });
    const saves = planSaves(plan, save, vi.fn(), vi.fn());
    saves.change(drawing);
    expect(await saves.flush()).toBe(false);
    expect(saves.dirty()).toBe(true);
    expect(await saves.flush()).toBe(true);
    expect(save).toHaveBeenLastCalledWith(plan, drawing);
  });
});
