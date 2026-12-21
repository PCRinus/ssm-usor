import type {
  ItmReport,
  ItmReportCells,
  ItmReportListResponse,
  ItmReportRow,
  ItmReportSigningProposal,
  ItmReportSigningSlot,
} from '@ssm-usor/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getGetDashboardSummaryQueryKey } from '@/api/generated/api';
import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { quietSummary } from '@/test/dashboard-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

const brutarie = '0b6d3a7e-1c2f-4a5b-8c9d-0e1f2a3b4c5d';
const logistic = '1c7e4b8f-2d3a-4b6c-9d0e-1f2a3b4c5d6e';
const cafenea = '2d8f5c9a-3e4b-4c7d-8e1f-2a3b4c5d6e7f';
const atelier = '3e9a6d0b-4f5c-4d8e-9f2a-3b4c5d6e7f8a';
const ferma = '4f0b7e1c-5a6d-4e9f-8a3b-4c5d6e7f8a9b';

const computed = <Value extends string | number | null>(
  value: Value,
  source: string | null = null
) => ({
  value,
  computed: value,
  source,
  overridden: false,
});

const typed = { value: null, computed: null, source: null, overridden: false };

function cells(name: string, overrides: Partial<ItmReportCells> = {}): ItmReportCells {
  return {
    activities: computed(
      'Art. 15 alin. (1) pct. 7 din H.G. 1425/2006',
      '2 instruiri'
    ) as ItmReportCells['activities'],
    beneficiary: computed(name),
    caen: computed('1071'),
    employees: computed(12, 'lucrători la 31 decembrie'),
    participants: computed(10, 'instruiți sau testați'),
    eventsYes: computed(0),
    eventsNo: computed(0),
    minorAccidents: computed(0),
    workAccidents: computed(0),
    commuteAccidents: computed(0),
    dangerousIncidents: computed(0),
    occupationalDiseases: typed,
    cause: computed(null),
    people: computed('Ioana Dragomir', 'instruiri'),
    hours: computed(6, '3 instruiri, 6 h'),
    controls: typed,
    remarks: typed,
    ...overrides,
  };
}

function row(clientId: string, name: string, overrides: Partial<ItmReportRow> = {}): ItmReportRow {
  return {
    clientId,
    included: true,
    includedComputed: true,
    inclusionSource: 'contract din 15.03.2025',
    cells: cells(name),
    ...overrides,
  };
}

const semester = { year: 2026, half: 2 } as const;
const reportPath = '/organization/itm-reports/2026/2';

function reportRecord(overrides: Partial<ItmReport> = {}): ItmReport {
  return {
    semester,
    format: 'timis',
    defaultFormat: 'timis',
    offeredFormats: ['timis', 'standard'],
    deadline: '2027-01-15',
    state: 'draft',
    sentOn: null,
    registrationNumber: null,
    frozenAt: null,
    signing: null,
    voidedSigning: null,
    reportNumber: '12',
    reportDate: '2027-01-08',
    header: {
      organizationName: 'Prevenția Vest S.R.L.',
      countyCode: 'TM',
      locality: 'Timișoara',
      addressLine: 'Str. Lalelelor nr. 14',
      postalCode: null,
      phone: '0256 214 380',
      email: 'birou@preventiavest.example',
      cui: 'RO41872305',
      tradeRegisterNumber: 'J35/1184/2019',
      tradeRegisterDate: null,
      authorizationCertificateNumber: '214',
      authorizationCertificateDate: '2020-03-12',
      legalRepresentativeName: 'Adrian Mureșan',
      legalRepresentativeRole: 'administrator',
      headOfServiceName: 'Ioana Dragomir',
      missing: ['postalCode', 'tradeRegisterDate'],
    },
    rows: [
      row(brutarie, 'Brutăria Dulce Banat S.R.L.', {
        cells: cells('Brutăria Dulce Banat S.R.L.', {
          eventsYes: computed(1, 'col. 8–12'),
          minorAccidents: computed(1, 'caz din 03.09'),
        }),
      }),
      row(logistic, 'Logistic Fructe Vest S.A.', {
        cells: cells('Logistic Fructe Vest S.A.', {
          hours: { value: 22, computed: 10, source: '5 instruiri, 10 h', overridden: true },
        }),
      }),
      row(cafenea, 'Cafeneaua Bega Lounge S.R.L.', {
        cells: cells('Cafeneaua Bega Lounge S.R.L.', {
          activities: computed(null, 'nicio lucrare în aplicație'),
          participants: computed(0, 'nicio instruire'),
          hours: computed(0, 'nicio instruire'),
        }),
      }),
      row(atelier, 'Atelier Croitorie Luminița S.R.L.', { included: false }),
      row(ferma, 'Agro Ferma Sânandrei S.R.L.', {
        included: false,
        includedComputed: false,
        inclusionSource: 'nicio activitate înregistrată',
      }),
    ],
    totals: {
      eventsYes: 1,
      eventsNo: 0,
      minorAccidents: 1,
      workAccidents: 0,
      commuteAccidents: 0,
      dangerousIncidents: 0,
      occupationalDiseases: 0,
      people: 1,
      hours: 28,
    },
    ...overrides,
  };
}

const list: ItmReportListResponse = {
  items: [{ semester, deadline: '2027-01-15', state: 'draft', sentOn: null }],
};

function mockReport({ role = 'owner' as 'owner' | 'specialist', report = reportRecord() } = {}) {
  mockApi(
    (init, { pathname }) => {
      const method = init?.method ?? 'GET';
      if (pathname === '/organization/itm-reports') return Response.json(list);
      if (pathname === reportPath && method === 'GET') return Response.json({ report });
      if (pathname === reportPath && method === 'PATCH') return Response.json({ report });
      if (pathname === `${reportPath}/sent` && method === 'POST') {
        const { sentOn, registrationNumber } = JSON.parse(String(init?.body)) as {
          sentOn: string;
          registrationNumber: string | null;
        };
        return Response.json({
          report: {
            ...report,
            state: 'sent',
            sentOn,
            registrationNumber,
            frozenAt: `${sentOn}T09:00:00.000Z`,
          },
        });
      }
      if (pathname === `${reportPath}/sent` && method === 'DELETE') {
        return Response.json({ report: { ...report, state: 'draft', frozenAt: null } });
      }
      if (pathname === `${reportPath}/file`) {
        return new Response(new Blob(['%PDF-1.7']), {
          headers: { 'content-type': 'application/pdf' },
        });
      }
      if (pathname === '/me/invitations') return Response.json({ items: [] });
    },
    {
      me: meRecord({
        membership: { ...meResponse.membership, role },
      }),
    }
  );
}

const mount = (path = '/organizatie/raport-itm') =>
  mountApp(authFixture(makeSession()).client, path);

installFetchMock();

const rowOf = (name: string) =>
  screen.getAllByTestId('itm-report-row').find((element) => element.textContent?.includes(name))!;

describe('the semi-annual report to the ITM', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-13T10:00:00') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('shows an owner the draft with its deadline, header, sources and overrides', async () => {
    mockReport();
    mount();

    const state = await screen.findByTestId('itm-report-state');
    expect(screen.getAllByTestId('organization-section').map((tab) => tab.textContent)).toContain(
      'Raport ITM'
    );
    expect(state.textContent).toContain('Ciornă');
    expect(state.textContent).toContain('de trimis la ITM Timiș până pe 15 ianuarie 2027');
    expect((screen.getByTestId('itm-report-semester') as HTMLSelectElement).value).toBe('2026-2');
    expect(screen.getByText(/Ales după sediul tău, din județul Timiș/)).toBeTruthy();
    expect(screen.getByTestId('itm-report-download-pdf').textContent).toBe(
      'Descarcă PDF pentru hârtie'
    );
    expect(screen.getByTestId('itm-report-download-file').textContent).toBe('Descarcă Excel');

    const postalCode = screen.getByTestId('itm-report-header-postal-code');
    expect(postalCode.textContent).toContain('Lipsește');
    expect(within(postalCode).getByRole('link').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=postal-code'
    );
    expect(screen.getByTestId('itm-report-header-trade-register').textContent).toContain(
      'Lipsește data înregistrării'
    );
    expect(screen.getByTestId('itm-report-number-value').textContent).toBe('nr. 12 din 08.01.2027');

    expect(screen.getAllByTestId('itm-report-row')).toHaveLength(3);
    expect(screen.getByTestId('itm-report-head-hours').textContent).toBe('15Ore alocate');
    const overridden = within(rowOf('Logistic')).getAllByTestId('itm-report-cell-hours')[0]!;
    expect(overridden.textContent).toBe('22Modificat de tinecalculat: 10 h');
    expect(within(rowOf('Cafeneaua')).getByTestId('itm-report-cell-activities').textContent).toBe(
      'De completatnicio lucrare în aplicație'
    );
    expect(screen.getByTestId('itm-report-total-hours').textContent).toBe('28');
    expect(screen.getByTestId('itm-report-total-people').textContent).toBe('1 persoană');

    const outside = screen.getByTestId('itm-report-outside');
    expect(outside.textContent).toContain('Scos din raport de tine:');
    expect(within(outside).getByTestId('itm-report-excluded').textContent).toContain(
      'Atelier Croitorie Luminița S.R.L.'
    );
  });

  it('links the tab, its parts and its dialogs to the help article', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();
    const topicsIn = (element: HTMLElement) =>
      [...element.querySelectorAll('[data-help-topic]')].map((link) =>
        link.getAttribute('data-help-topic')
      );

    const stateBlock = await screen.findByTestId('itm-report-state-block');
    expect(topicsIn(stateBlock)).toEqual([
      'organizatie.raport-itm',
      'organizatie.raport-itm-model',
      'organizatie.raport-itm-termen',
    ]);
    expect(
      within(stateBlock).getByRole('link', { name: 'Ajutor: Raportul semestrial pentru ITM' })
    ).toBeTruthy();
    expect(topicsIn(screen.getByTestId('itm-report-header'))).toEqual([
      'organizatie.raport-itm-antet',
    ]);
    expect(topicsIn(screen.getByTestId('itm-report-clients'))[0]).toBe(
      'organizatie.raport-itm-clienti'
    );

    await user.click(
      screen.getByRole('button', { name: 'Ore alocate, Brutăria Dulce Banat S.R.L.' })
    );
    expect(topicsIn(await screen.findByTestId('itm-report-cell-dialog'))).toEqual([
      'organizatie.raport-itm-coloane',
    ]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('itm-report-cell-dialog')).toBeNull());

    await user.click(screen.getByTestId('itm-report-mark-sent'));
    expect(topicsIn(await screen.findByTestId('itm-report-sent-dialog'))).toEqual([
      'organizatie.raport-itm-trimis',
    ]);
  });

  it('keeps the tab and the report from a specialist', async () => {
    mockReport({ role: 'specialist' });
    mount();

    await screen.findByTestId('itm-report-owners-only');
    const tabs = screen.getAllByTestId('organization-section');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Echipă',
      'Date firmă',
      'Abilitări',
      'Abonament',
    ]);
    expect(requestsTo('/organization/itm-reports')).toHaveLength(0);
  });

  it('overrides a cell, reads a decimal comma and returns it to the computed value', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Ore alocate, Brutăria Dulce Banat S.R.L.' })
    );
    const dialog = await screen.findByTestId('itm-report-cell-dialog');
    expect(within(dialog).getByTestId('itm-report-cell-computed').textContent).toBe(
      'Calculat de aplicație: 6 h3 instruiri, 6 h'
    );
    const input = within(dialog).getByTestId('itm-report-cell-value');
    await user.clear(input);
    await user.type(input, '4,55');
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));
    expect(within(dialog).getByText(/cel mult o zecimală/)).toBeTruthy();
    expect(requestsTo(reportPath, 'PATCH')).toHaveLength(0);

    await user.clear(input);
    await user.type(input, '4,5');
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));
    await waitFor(() => expect(screen.queryByTestId('itm-report-cell-dialog')).toBeNull());

    await user.click(
      screen.getByRole('button', { name: 'Ore alocate, Logistic Fructe Vest S.A.' })
    );
    await user.click(await screen.findByTestId('itm-report-cell-reset'));
    await waitFor(() => expect(requestsTo(reportPath, 'PATCH')).toHaveLength(2));

    expect(bodiesOf(reportPath, 'PATCH')).toEqual([
      { cells: [{ action: 'set', clientId: brutarie, column: 'hours', value: 4.5 }] },
      { cells: [{ action: 'reset', clientId: logistic, column: 'hours' }] },
    ]);
  });

  it('starts the editor from hours without a thousands dot, and reads one typed', async () => {
    const report = reportRecord();
    report.rows[1]!.cells.hours = {
      value: 1000,
      computed: 10,
      source: '5 instruiri, 10 h',
      overridden: true,
    };
    mockReport({ report });
    mount();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Ore alocate, Logistic Fructe Vest S.A.' })
    );
    const dialog = await screen.findByTestId('itm-report-cell-dialog');
    const input = within(dialog).getByTestId<HTMLInputElement>('itm-report-cell-value');
    expect(input.value).toBe('1000');
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));
    await waitFor(() => expect(screen.queryByTestId('itm-report-cell-dialog')).toBeNull());
    expect(requestsTo(reportPath, 'PATCH')).toHaveLength(0);

    await user.click(
      screen.getByRole('button', { name: 'Ore alocate, Logistic Fructe Vest S.A.' })
    );
    const again = await screen.findByTestId('itm-report-cell-dialog');
    const typed = within(again).getByTestId('itm-report-cell-value');
    await user.clear(typed);
    await user.type(typed, '1.200,5');
    await user.click(within(again).getByTestId('itm-report-cell-save'));

    await waitFor(() =>
      expect(bodiesOf(reportPath, 'PATCH')).toEqual([
        { cells: [{ action: 'set', clientId: logistic, column: 'hours', value: 1200.5 }] },
      ])
    );
  });

  it('starts the editor from hours with a decimal as a comma and no thousands dot', async () => {
    const report = reportRecord();
    report.rows[1]!.cells.hours = {
      value: 1200.5,
      computed: 10,
      source: '5 instruiri, 10 h',
      overridden: true,
    };
    mockReport({ report });
    mount();
    const user = userEvent.setup();

    await screen.findByTestId('itm-report-state');
    expect(within(rowOf('Logistic')).getByTestId('itm-report-cell-hours').textContent).toContain(
      '1.200,5'
    );
    await user.click(
      screen.getByRole('button', { name: 'Ore alocate, Logistic Fructe Vest S.A.' })
    );
    const dialog = await screen.findByTestId('itm-report-cell-dialog');
    expect(within(dialog).getByTestId<HTMLInputElement>('itm-report-cell-value').value).toBe(
      '1200,5'
    );
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));
    await waitFor(() => expect(screen.queryByTestId('itm-report-cell-dialog')).toBeNull());
    expect(requestsTo(reportPath, 'PATCH')).toHaveLength(0);
  });

  it('reads the report again each time it is shown, since other screens change what it counts', async () => {
    mockReport();
    const runtime = mount();

    await screen.findByTestId('itm-report-state');

    const reports = runtime.queryClient
      .getQueryCache()
      .findAll()
      .filter(
        (query) =>
          query.state.data !== undefined &&
          JSON.stringify(query.queryKey).includes('/organization/itm-reports')
      );
    expect(reports).toHaveLength(2);
    for (const query of reports) expect(query.isStale()).toBe(true);
  });

  it('offers the control types of ITM Timiș for col. 16', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Controale ITM, Logistic Fructe Vest S.A.' })
    );
    const dialog = await screen.findByTestId('itm-report-cell-dialog');
    expect(within(dialog).getByTestId('itm-report-cell-rule').textContent).toBe(
      'ITM Timiș cere aici tipul controlului din semestru:'
    );
    await user.click(within(dialog).getByRole('button', { name: 'tematic' }));
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));

    await waitFor(() =>
      expect(bodiesOf(reportPath, 'PATCH')).toEqual([
        { cells: [{ action: 'set', clientId: logistic, column: 'controls', value: 'tematic' }] },
      ])
    );
  });

  it('closes the cell dialog without a change when the value is the same', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Ore alocate, Brutăria Dulce Banat S.R.L.' })
    );
    const dialog = await screen.findByTestId('itm-report-cell-dialog');
    await user.click(within(dialog).getByTestId('itm-report-cell-save'));

    await waitFor(() => expect(screen.queryByTestId('itm-report-cell-dialog')).toBeNull());
    expect(requestsTo(reportPath, 'PATCH')).toHaveLength(0);
  });

  it('fills a column only where it is empty', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-fill-open'));
    const dialog = await screen.findByTestId('itm-report-fill-dialog');
    await user.selectOptions(within(dialog).getByTestId('itm-report-fill-column'), 'hours');
    expect(within(dialog).getByTestId('itm-report-fill-count').textContent).toBe(
      'Goală pe 1 din 3 rânduri.'
    );
    await user.type(within(dialog).getByTestId('itm-report-fill-value'), '2');
    await user.click(within(dialog).getByTestId('itm-report-fill-save'));

    await waitFor(() =>
      expect(bodiesOf(reportPath, 'PATCH')).toEqual([
        { cells: [{ action: 'set', clientId: cafenea, column: 'hours', value: 2 }] },
      ])
    );
  });

  it('takes a client out of the report and puts another back', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(
      within(await screen.findByTestId('itm-report-outside')).getByTestId('itm-report-put-back')
    );
    await user.click(within(rowOf('Logistic')).getByTestId('itm-report-client'));
    const dialog = await screen.findByTestId('itm-report-row-dialog');
    expect(within(dialog).getByTestId('itm-report-row-overrides').textContent).toContain(
      'Ore alocate: 22 în loc de 10, calculat'
    );
    await user.click(within(dialog).getByTestId('itm-report-row-exclude'));

    await waitFor(() =>
      expect(bodiesOf(reportPath, 'PATCH')).toEqual([
        { rows: [{ clientId: atelier, inclusion: 'computed' }] },
        { rows: [{ clientId: logistic, inclusion: 'exclude' }] },
      ])
    );
  });

  it('marks the report sent, freezes it and lets the owner undo it', async () => {
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-mark-sent'));
    const dialog = await screen.findByTestId('itm-report-sent-dialog');
    const day = within(dialog).getByTestId('itm-report-sent-on');
    await user.clear(day);
    await user.type(day, '14.01.2027');
    await user.click(within(dialog).getByTestId('itm-report-sent-save'));
    expect(within(dialog).getByText('Alege o zi între 01.01.2027 și azi.')).toBeTruthy();
    await user.clear(day);
    await user.type(day, '31.12.2026');
    await user.click(within(dialog).getByTestId('itm-report-sent-save'));
    expect(within(dialog).getByText('Alege o zi între 01.01.2027 și azi.')).toBeTruthy();
    expect(requestsTo(`${reportPath}/sent`, 'POST')).toHaveLength(0);

    await user.clear(day);
    await user.type(day, '12.01.2027');
    await user.type(within(dialog).getByTestId('itm-report-registration-number'), '4127');
    await user.click(within(dialog).getByTestId('itm-report-sent-save'));

    await waitFor(() =>
      expect(screen.getByTestId('itm-report-state').textContent).toContain(
        'Trimis · pe 12 ianuarie 2027, înregistrat la ITM Timiș cu nr. 4127'
      )
    );
    expect(bodiesOf(`${reportPath}/sent`, 'POST')).toEqual([
      { sentOn: '2027-01-12', registrationNumber: '4127' },
    ]);
    expect(screen.getByTestId('itm-report-download-pdf').textContent).toBe('Descarcă PDF');
    expect(screen.queryByTestId('itm-report-mark-sent')).toBeNull();
    expect(screen.queryByTestId('itm-report-fill-open')).toBeNull();
    expect(screen.queryByTestId('itm-report-client')).toBeNull();
    expect(screen.getByTestId('itm-report-format-fixed').textContent).toBe('ITM Timiș (Excel)');
    expect(screen.queryByText('3 instruiri, 6 h')).toBeNull();

    await user.click(screen.getByTestId('itm-report-unsend'));
    await user.click(await screen.findByTestId('itm-report-unsend-confirm'));
    await waitFor(() => expect(requestsTo(`${reportPath}/sent`, 'DELETE')).toHaveLength(1));
    await screen.findByTestId('itm-report-mark-sent');
  });

  it('takes the reminder off the dashboard once the report is marked sent and brings it back on undo', async () => {
    let sentOn: string | null = null;
    mockApi((init, { pathname }) => {
      const method = init?.method ?? 'GET';
      const report = () =>
        Response.json({
          report: reportRecord(
            sentOn
              ? { state: 'sent', sentOn, frozenAt: `${sentOn}T09:00:00.000Z` }
              : { state: 'draft' }
          ),
        });
      if (pathname === '/dashboard/summary') {
        const itmReport = sentOn ? null : { semester, deadline: '2027-01-15', overdue: false };
        return Response.json({ ...quietSummary, todo: { ...quietSummary.todo, itmReport } });
      }
      if (pathname === '/releases') return Response.json({ items: [] });
      if (pathname === '/documents/behind/summary') {
        return Response.json({ counts: { occupational_safety: 0, fire_safety: 0 }, running: [] });
      }
      if (pathname === '/organization/itm-reports') return Response.json(list);
      if (pathname === reportPath && method === 'GET') return report();
      if (pathname === `${reportPath}/sent`) {
        sentOn = method === 'POST' ? '2027-01-12' : null;
        return report();
      }
      if (pathname === '/me/invitations') return Response.json({ items: [] });
    });
    const runtime = mount('/dashboard');
    const user = userEvent.setup();
    const cachedSummaries = () =>
      runtime.queryClient.getQueriesData({ queryKey: getGetDashboardSummaryQueryKey() });

    await user.click(await screen.findByTestId('dashboard-todo-itm-report'));
    await user.click(await screen.findByTestId('itm-report-mark-sent'));
    const dialog = await screen.findByTestId('itm-report-sent-dialog');
    const day = within(dialog).getByTestId('itm-report-sent-on');
    await user.clear(day);
    await user.type(day, '12.01.2027');
    await user.click(within(dialog).getByTestId('itm-report-sent-save'));
    await screen.findByTestId('itm-report-unsend');
    expect(cachedSummaries()).toEqual([]);

    await act(() => runtime.router.navigate({ to: '/dashboard' }));
    await screen.findByTestId('dashboard-todo-done');
    expect(screen.queryByTestId('dashboard-todo-itm-report')).toBeNull();

    await act(() => runtime.router.navigate({ to: '/organizatie/raport-itm' }));
    await user.click(await screen.findByTestId('itm-report-unsend'));
    await user.click(await screen.findByTestId('itm-report-unsend-confirm'));
    await screen.findByTestId('itm-report-mark-sent');
    expect(cachedSummaries()).toEqual([]);

    await act(() => runtime.router.navigate({ to: '/dashboard' }));
    await screen.findByTestId('dashboard-todo-itm-report');
  });

  it('marks the events under Da or Nu in the standard format and saves the format', async () => {
    const report = reportRecord({
      format: 'standard',
      totals: { ...reportRecord().totals, eventsYes: null, eventsNo: null },
    });
    mockReport({ report });
    mount();
    const user = userEvent.setup();

    await screen.findByTestId('itm-report-state');
    expect(screen.getByTestId('itm-report-download-file').textContent).toBe('Descarcă Word');
    const brutarieRow = rowOf('Brutăria');
    expect(within(brutarieRow).getByTestId('itm-report-cell-eventsYes').textContent).toBe(
      'Xcol. 8–12'
    );
    expect(within(brutarieRow).getByTestId('itm-report-cell-eventsNo').textContent).toBe('—');
    const cafeneaRow = rowOf('Cafeneaua');
    expect(within(cafeneaRow).getByTestId('itm-report-cell-eventsYes').textContent).toBe('—');
    expect(within(cafeneaRow).getByTestId('itm-report-cell-eventsNo').textContent).toBe('X');
    expect(
      screen.queryByRole('button', { name: 'Evenimente: Nu, Cafeneaua Bega Lounge S.R.L.' })
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Evenimente: Da, Cafeneaua Bega Lounge S.R.L.' })
    ).toBeTruthy();
    expect(screen.getByTestId('itm-report-total-eventsYes').textContent).toBe('');
    expect(screen.getByTestId('itm-report-total-eventsNo').textContent).toBe('');

    await user.selectOptions(screen.getByTestId('itm-report-format'), 'timis');
    await waitFor(() => expect(bodiesOf(reportPath, 'PATCH')).toEqual([{ format: null }]));
  });

  it('takes today as the Romanian day, wherever the browser is', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    vi.setSystemTime(new Date('2027-01-15T22:30:00Z'));
    mockReport();
    mount();
    const user = userEvent.setup();

    const state = await screen.findByTestId('itm-report-state');
    expect(state.textContent).toContain('termenul a trecut pe 15 ianuarie 2027');
    await user.click(screen.getByTestId('itm-report-mark-sent'));
    const dialog = await screen.findByTestId('itm-report-sent-dialog');
    await user.click(within(dialog).getByTestId('itm-report-sent-save'));

    await waitFor(() =>
      expect(bodiesOf(`${reportPath}/sent`, 'POST')).toEqual([
        { sentOn: '2027-01-16', registrationNumber: null },
      ])
    );
  });

  it('downloads the PDF for signing', async () => {
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:itm-report';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    mockReport();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-download-pdf'));

    await waitFor(() => expect(created).toHaveLength(1));
    expect(requestsTo(`${reportPath}/file`, 'GET')).toHaveLength(1);
    const [input] = requestsTo(`${reportPath}/file`, 'GET')[0]!;
    expect(new URL(String(input)).searchParams.get('output')).toBe('pdf');
  });

  it('turns the deadline red once it has passed', async () => {
    mockReport({ report: reportRecord({ deadline: '2026-07-15' }) });
    mount();

    const state = await screen.findByTestId('itm-report-state');
    expect(state.textContent).toContain('termenul a trecut pe 15 iulie 2026');
    expect(state.querySelector('.text-destructive')).toBeTruthy();
  });

  it('shows a semester without clients as a report “pe 0”', async () => {
    mockReport({
      report: reportRecord({
        rows: [
          row(ferma, 'Agro Ferma Sânandrei S.R.L.', {
            included: false,
            includedComputed: false,
            inclusionSource: 'nicio activitate înregistrată',
          }),
        ],
      }),
    });
    mount();
    const user = userEvent.setup();

    const empty = await screen.findByTestId('itm-report-empty');
    expect(empty.textContent).toContain('Niciun client în semestrul II 2026');
    expect(empty.textContent).toContain('„pe 0”');
    expect(screen.getByTestId('itm-report-state').textContent).toContain(
      'Fără clienți, raportul pleacă „pe 0”.'
    );
    await user.click(within(empty).getByRole('button', { name: 'Adaugă un client' }));
    const dialog = await screen.findByTestId('itm-report-add-dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Adaugă' }));
    await waitFor(() =>
      expect(bodiesOf(reportPath, 'PATCH')).toEqual([
        { rows: [{ clientId: ferma, inclusion: 'include' }] },
      ])
    );
  });
});

const holder = { accountId: 'user-holder', name: 'Adrian Mureșan' };
const head = { accountId: 'user-one', name: 'Ioana Dragomir' };

const proposed: ItmReportSigningProposal[] = [
  {
    slot: 'legal_representative',
    printedName: holder.name,
    signer: { ...holder, email: 'adrian@preventiavest.example' },
    unmatched: null,
  },
  {
    slot: 'head_of_service',
    printedName: head.name,
    signer: { ...head, email: 'ioana@preventiavest.example' },
    unmatched: null,
  },
];

const signedSlot = (
  slot: ItmReportSigningSlot['slot'],
  signer: typeof holder,
  signedAt = '2027-01-12T12:32:00.000Z'
): ItmReportSigningSlot => ({ slot, state: 'signed', signer, signedAt });
const pendingSlot = (
  slot: ItmReportSigningSlot['slot'],
  signer: typeof holder
): ItmReportSigningSlot => ({ slot, state: 'pending', signer, signedAt: null });
const paperSlot = (slot: ItmReportSigningSlot['slot']): ItmReportSigningSlot => ({
  slot,
  state: 'paper',
  signer: null,
  signedAt: null,
});

function inSigning(slots: ItmReportSigningSlot[]) {
  return reportRecord({
    frozenAt: '2027-01-12T12:05:00.000Z',
    signing: {
      round: 1,
      startedAt: '2027-01-12T12:05:00.000Z',
      complete: slots.every((slot) => slot.state !== 'pending'),
      slots,
    },
  });
}

function mockSigning({
  report = reportRecord(),
  proposals = proposed,
  started = inSigning([
    pendingSlot('legal_representative', holder),
    pendingSlot('head_of_service', head),
  ]),
  refused,
}: {
  report?: ItmReport;
  proposals?: ItmReportSigningProposal[];
  started?: ItmReport;
  refused?: string;
} = {}) {
  mockApi((init, { pathname }) => {
    const method = init?.method ?? 'GET';
    if (pathname === '/organization/itm-reports') return Response.json(list);
    if (pathname === reportPath && method === 'GET') return Response.json({ report });
    if (pathname === `${reportPath}/signing/proposals`) return Response.json({ proposals });
    if (pathname === `${reportPath}/signing` && method === 'POST') {
      return refused
        ? Response.json({ code: 'conflict', message: 'Refused.', reason: refused }, { status: 409 })
        : Response.json({ report: started });
    }
    if (pathname === `${reportPath}/file` || pathname === `${reportPath}/signing/file`) {
      return new Response(new Blob(['%PDF-1.7']), {
        headers: { 'content-type': 'application/pdf' },
      });
    }
    if (pathname === '/me/invitations') return Response.json({ items: [] });
  });
}

const signerRow = (slot: ItmReportSigningSlot['slot']) =>
  screen.getAllByTestId('itm-report-signer').find((row) => row.dataset.slot === slot)!;

const proposalRow = (dialog: HTMLElement, slot: ItmReportSigningSlot['slot']) =>
  within(dialog)
    .getAllByTestId('itm-report-proposal')
    .find((row) => row.dataset.slot === slot)!;

function catchDownloads() {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:itm-report');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
}

describe('signing the report in the app', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-13T10:00:00') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('makes starting the signing the one main action of a draft', async () => {
    mockSigning();
    mount();

    const start = await screen.findByTestId('itm-report-start-open');
    expect(start.textContent).toBe('Pornește semnarea');
    expect(start.dataset.variant).toBe('default');
    expect(screen.getByTestId('itm-report-download-pdf').dataset.variant).toBe('secondary');
    expect(screen.getByTestId('itm-report-state-note').textContent).toBe(
      'Îl poți semna în aplicație sau poți descărca PDF-ul ca să-l semnezi pe hârtie.'
    );
    expect(screen.queryByTestId('itm-report-signers')).toBeNull();
  });

  it('starts it with the signers the owner keeps in the app, the others left to paper', async () => {
    mockSigning();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    expect(
      (await within(dialog).findByText('Adrian Mureșan')).hasAttribute('data-replay-mask')
    ).toBe(true);
    const holderRow = await waitFor(() => proposalRow(dialog, 'legal_representative'));
    expect(holderRow.textContent).toContain('Titularul certificatului');
    expect(holderRow.textContent).toContain('Adrian Mureșan');
    expect(holderRow.textContent).toContain('adrian@preventiavest.example');
    expect(
      (
        within(holderRow).getByTestId(
          'itm-report-place-legal_representative-app'
        ) as HTMLInputElement
      ).checked
    ).toBe(true);

    await user.click(within(holderRow).getByTestId('itm-report-place-legal_representative-paper'));
    await user.click(within(dialog).getByTestId('itm-report-start-confirm'));

    await waitFor(() =>
      expect(bodiesOf(`${reportPath}/signing`, 'POST')).toEqual([
        { confirmed: ['head_of_service'], replacingRound: null },
      ])
    );
    await waitFor(() => expect(screen.queryByTestId('itm-report-start-signing')).toBeNull());
    expect((await screen.findByTestId('itm-report-state')).textContent).toContain('În semnare');
  });

  it('locks a signer without a member to paper and says where to fix it', async () => {
    mockSigning({
      proposals: [
        {
          slot: 'legal_representative',
          printedName: holder.name,
          signer: null,
          unmatched: 'several_members',
        },
        { slot: 'head_of_service', printedName: head.name, signer: null, unmatched: 'no_member' },
      ],
    });
    catchDownloads();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    const holderRow = await waitFor(() => proposalRow(dialog, 'legal_representative'));
    expect(holderRow.textContent).toContain(
      'În echipă sunt mai mulți membri cu numele Adrian Mureșan și nu știm care dintre ei e titularul, așa că va semna pe hârtie.'
    );
    const paper = within(holderRow).getByTestId(
      'itm-report-place-legal_representative-paper'
    ) as HTMLInputElement;
    expect(paper.checked).toBe(true);
    expect(paper.disabled).toBe(true);
    expect(within(holderRow).getByRole('link').getAttribute('href')).toBe(
      '/organizatie/date-firma?focus=representative-name'
    );
    const headRow = proposalRow(dialog, 'head_of_service');
    expect(headRow.textContent).toContain('Ioana Dragomir');
    expect(headRow.textContent).toContain(
      'Conducătorul serviciului nu e ales dintre membrii echipei în Abilitări'
    );
    expect(within(headRow).getByRole('link').getAttribute('href')).toBe(
      '/organizatie/abilitari?focus=head-of-service'
    );
    expect(within(dialog).getByTestId('itm-report-start-paper-only').textContent).toBe(
      'Niciun semnatar nu poate semna în aplicație, așa că raportul se semnează pe hârtie, ca până acum. Descarcă PDF-ul și tipărește-l.'
    );
    expect(within(dialog).queryByTestId('itm-report-start-confirm')).toBeNull();

    await user.click(within(dialog).getByTestId('itm-report-start-paper'));

    await waitFor(() => expect(requestsTo(`${reportPath}/file`, 'GET')).toHaveLength(1));
    expect(bodiesOf(`${reportPath}/signing`, 'POST')).toEqual([]);
  });

  it('asks for the legal representative when Date firmă has none', async () => {
    mockSigning({
      report: reportRecord({
        header: { ...reportRecord().header, legalRepresentativeName: null },
      }),
      proposals: [
        { slot: 'legal_representative', printedName: null, signer: null, unmatched: 'no_name' },
        proposed[1]!,
      ],
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    const holderRow = await waitFor(() => proposalRow(dialog, 'legal_representative'));
    expect(holderRow.textContent).toContain('Fără nume');
    expect(holderRow.textContent).toContain(
      'Reprezentantul legal nu e completat în Date firmă, așa că raportul nu are încă un titular.'
    );
    expect(within(holderRow).getByRole('link').textContent).toBe('Completează în Date firmă');
    expect(within(dialog).getByTestId('itm-report-start-confirm')).toBeTruthy();
  });

  it('shows who signed and who is waiting while the report is being signed', async () => {
    mockSigning({
      report: inSigning([
        signedSlot('legal_representative', holder),
        pendingSlot('head_of_service', head),
      ]),
    });
    mount();

    const state = await screen.findByTestId('itm-report-state');
    expect(state.textContent).toContain('În semnare');
    expect(screen.getByTestId('itm-report-state-note').textContent).toBe(
      'Se semnează raportul așa cum arăta pe 12 ianuarie 2027, când ai pornit semnarea. Dacă îl modifici, semnăturile se anulează.'
    );
    expect(screen.getByTestId('itm-report-format-fixed').parentElement!.textContent).toContain(
      'Nu se poate schimba cât timp raportul e în semnare.'
    );
    expect(signerRow('legal_representative').textContent).toMatch(
      /Adrian MureșanTitularul certificatuluiSemnatpe 12 ianuarie 2027, la \d\d:32/
    );
    const mine = signerRow('head_of_service');
    expect(mine.textContent).toContain('Ioana Dragomir (tu)');
    expect(mine.textContent).toContain('Așteaptă semnătura ta');
    expect(within(mine).getByTestId('itm-report-sign-mine').getAttribute('href')).toBe(
      '/semnaturi'
    );
    expect(screen.getByTestId('itm-report-download-signed').textContent).toBe(
      'Descarcă PDF cu semnăturile date'
    );
    expect(
      within(screen.getByTestId('itm-report-actions'))
        .getAllByRole('button')
        .filter((button) => button.dataset.variant === 'default')
    ).toEqual([]);
    expect(screen.queryByTestId('itm-report-start-open')).toBeNull();
  });

  it('makes the signed PDF the main action once both have signed', async () => {
    mockSigning({
      report: inSigning([
        signedSlot('legal_representative', holder),
        signedSlot('head_of_service', head),
      ]),
    });
    catchDownloads();
    mount();
    const user = userEvent.setup();

    const state = await screen.findByTestId('itm-report-state');
    expect(state.textContent).toContain('Semnat');
    expect(screen.getByTestId('itm-report-state-note').textContent).toBe(
      'Trimite PDF-ul semnat la ITM Timiș, apoi marchează raportul ca trimis.'
    );
    const signed = screen.getByTestId('itm-report-download-signed');
    expect(signed.textContent).toBe('Descarcă PDF semnat');
    expect(signed.dataset.variant).toBe('default');

    await user.click(signed);

    await waitFor(() => expect(requestsTo(`${reportPath}/signing/file`, 'GET')).toHaveLength(1));
  });

  it('does not call the report signed while a signature on paper is still due', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), signedSlot('head_of_service', head)]),
    });
    mount();

    const state = await screen.findByTestId('itm-report-state');
    expect(state.textContent).toContain('Semnat în aplicație, mai lipsește semnătura pe hârtie');
    expect(screen.getByTestId('itm-report-state-note').textContent).toBe(
      'Mai lipsește semnătura de mână a titularului certificatului, Adrian Mureșan. Tipărește PDF-ul cu semnăturile date în aplicație, semnează-l, apoi trimite-l la ITM Timiș și marchează raportul ca trimis.'
    );
    expect(signerRow('legal_representative').textContent).toContain(
      'Pe hârtiesemnează pe raportul tipărit'
    );
    expect(screen.getByTestId('itm-report-download-signed').textContent).toBe(
      'Descarcă PDF de tipărit'
    );
    const restart = screen.getByTestId('itm-report-start-open');
    expect(restart.textContent).toBe('Pornește din nou semnarea');
    expect(restart.dataset.variant).toBe('secondary');
  });

  it('warns that starting over voids the signature already given in the app', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), signedSlot('head_of_service', head)]),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    expect(
      (await within(dialog).findByTestId('itm-report-start-loses-signatures')).textContent
    ).toBe(
      'Semnătura dată în aplicație de Ioana Dragomir se anulează. Cine semnează în aplicație primește o cerere nouă și semnează din nou.'
    );

    for (const slot of ['legal_representative', 'head_of_service'] as const) {
      await user.click(
        within(proposalRow(dialog, slot)).getByTestId(`itm-report-place-${slot}-paper`)
      );
    }
    expect(within(dialog).getByTestId('itm-report-start-paper-only')).toBeTruthy();
    expect(within(dialog).queryByTestId('itm-report-start-loses-signatures')).toBeNull();
  });

  it('says when both signed in the app while the owner was starting over', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), signedSlot('head_of_service', head)]),
      refused: 'itm_report_signed',
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    await waitFor(() => proposalRow(dialog, 'head_of_service'));
    await user.click(within(dialog).getByTestId('itm-report-start-confirm'));

    expect((await within(dialog).findByTestId('itm-report-start-error')).textContent).toBe(
      'Între timp au semnat amândoi semnatarii, așa că semnarea nu mai pornește din nou. Reîncarcă pagina.'
    );
  });

  it('starts over in place of the round it saw, naming the signers the organization has now', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), paperSlot('head_of_service')]),
      proposals: [
        proposed[0]!,
        { slot: 'head_of_service', printedName: 'Radu Pop', signer: null, unmatched: 'no_member' },
      ],
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-start-open'));
    const dialog = await screen.findByTestId('itm-report-start-signing');
    const headRow = await waitFor(() => proposalRow(dialog, 'head_of_service'));
    expect(headRow.textContent).toContain('Radu Pop');
    expect(headRow.textContent).not.toContain('Ioana Dragomir');
    await user.click(within(dialog).getByTestId('itm-report-start-confirm'));

    await waitFor(() =>
      expect(bodiesOf(`${reportPath}/signing`, 'POST')).toEqual([
        { confirmed: ['legal_representative'], replacingRound: 1 },
      ])
    );
  });

  it('says a report sent while in signing stays in signing when “trimis” is undone', async () => {
    mockSigning({
      report: {
        ...inSigning([
          signedSlot('head_of_service', head),
          pendingSlot('legal_representative', holder),
        ]),
        state: 'sent',
        sentOn: '2027-01-14',
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('itm-report-unsend'));
    const confirm = await screen.findByTestId('itm-report-unsend-confirm');
    expect(confirm.closest('[role="alertdialog"], [role="dialog"]')!.textContent).toContain(
      'Raportul nu mai e marcat ca trimis și rămâne în semnare, cu valorile care se semnează.'
    );
  });

  it('says a signer on paper signs after the signing in the app ends', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), pendingSlot('head_of_service', head)]),
    });
    mount();

    await screen.findByTestId('itm-report-state');
    expect(signerRow('legal_representative').textContent).toContain(
      'semnează pe raportul tipărit, după ce se termină semnarea în aplicație'
    );
  });

  it('offers to start over when nobody is left to sign in the app', async () => {
    mockSigning({
      report: inSigning([paperSlot('legal_representative'), paperSlot('head_of_service')]),
    });
    mount();

    const restart = await screen.findByTestId('itm-report-start-open');
    expect(restart.textContent).toBe('Pornește din nou semnarea');
    expect(restart.dataset.variant).toBe('default');
    expect(screen.getByTestId('itm-report-state').textContent).toContain('De semnat pe hârtie');
    expect(screen.getByTestId('itm-report-state').textContent).not.toContain('Ciornă');
    expect(screen.getByTestId('itm-report-state-note').textContent).toContain(
      'Niciun semnatar nu mai așteaptă să semneze în aplicație.'
    );
  });

  it('says the signatures were voided by a change, and offers to start again', async () => {
    mockSigning({
      report: reportRecord({
        voidedSigning: {
          round: 1,
          startedAt: '2027-01-12T12:05:00.000Z',
          voidedAt: '2027-01-13T08:15:00.000Z',
          slots: [signedSlot('legal_representative', holder), pendingSlot('head_of_service', head)],
        },
      }),
    });
    mount();

    const notice = await screen.findByTestId('itm-report-voided');
    expect(notice.textContent).toContain('Semnăturile au fost anulate');
    expect(notice.textContent).toMatch(
      /Raportul a fost modificat pe 13 ianuarie 2027, la \d\d:15, în timpul semnării, așa că semnătura dată de Adrian Mureșan și cererea trimisă către Ioana Dragomir nu mai sunt valabile\. Pornește din nou semnarea când raportul e gata\./
    );
    const restart = screen.getByTestId('itm-report-start-open');
    expect(restart.textContent).toBe('Pornește din nou semnarea');
    expect(restart.dataset.variant).toBe('default');
    expect(screen.getByTestId('itm-report-format')).toBeTruthy();
  });

  it.each([
    [
      'a signature is still awaited',
      [signedSlot('legal_representative', holder), pendingSlot('head_of_service', head)],
      'Descarcă PDF cu semnăturile date',
    ],
    [
      'every signer in the app has signed',
      [signedSlot('legal_representative', holder), signedSlot('head_of_service', head)],
      'Descarcă PDF semnat',
    ],
  ])('names the PDF of a report marked sent while %s by what it holds', async (_, slots, label) => {
    mockSigning({
      report: { ...inSigning(slots), state: 'sent', sentOn: '2027-01-13' },
    });
    mount();

    await screen.findByTestId('itm-report-state');
    expect(screen.getByTestId('itm-report-download-signed').textContent).toBe(label);
  });

  it('keeps the report editable while it is being signed', async () => {
    mockSigning({
      report: inSigning([
        pendingSlot('legal_representative', holder),
        pendingSlot('head_of_service', head),
      ]),
    });
    mount();

    await screen.findByTestId('itm-report-state');
    expect(screen.getByTestId('itm-report-fill-open')).toBeTruthy();
  });
});
