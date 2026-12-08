import { itmDirectory, type WorkAccidentCase } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  employeeId,
  employeeRecord,
  pageOf,
  workplaceListItem,
} from '@/test/records';
import {
  caseSideRequest,
  noCaseDocuments,
  workAccidentCaseRecord,
  workAccidentId,
  workAccidentVictimRecord,
} from '@/test/work-accident-fixture';

import { caseItms } from './case-itm';

installFetchMock();

const casePath = `/clients/${clientId}/work-accidents/${workAccidentId}`;
const casePage = `/clienti/${clientId}/accidente-de-munca/${workAccidentId}`;
const now = new Date('2026-12-08T09:00:00Z');
const version = '2026-12-07T09:00:00.123456+00:00';

type Answer = (body: unknown) => Response | undefined;

function mockCase(
  accident: WorkAccidentCase,
  answers: Record<string, Answer> = {},
  documents = noCaseDocuments()
) {
  const current = { ...accident, updatedAt: version };
  mockApi((init, url) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
    const answer = answers[`${method} ${url.pathname}`];
    if (answer) return answer(body);
    const side = caseSideRequest(url, method, documents);
    if (side) return side;
    if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
    if (url.pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: [workplaceListItem()] });
    }
    if (url.pathname === `/clients/${clientId}/employees`) {
      return Response.json(pageOf([employeeRecord()]));
    }
    if (url.pathname === casePath && method === 'GET') return Response.json({ case: current });
    if (url.pathname.startsWith(`${casePath}/evidence/`) && url.pathname.endsWith('/download')) {
      return Response.json({ url: 'https://files.example.test/rampa.jpg', expiresInSeconds: 60 });
    }
    if (method === 'PATCH' && url.pathname.startsWith(casePath)) {
      return Response.json({ case: current });
    }
  });
}

const changed = () =>
  Response.json(
    { error: 'conflict', message: 'Changed.', reason: 'work_accident_changed' },
    { status: 409 }
  );

const step = (key: string) =>
  screen.getAllByTestId('work-accident-step').find((item) => item.dataset.step === key)!;

async function openPage() {
  const user = userEvent.setup();
  mountApp(authFixture(makeSession()).client, casePage);
  await screen.findByTestId('work-accident-page');
  return user;
}

describe('the worker facts of a case', () => {
  it('saves to the worker through the facts alone, and only what changed', async () => {
    mockCase(workAccidentCaseRecord({}, { now }), {
      [`PATCH /clients/${clientId}/employees/${employeeId}/worker-facts`]: () =>
        Response.json({ employee: employeeRecord() }),
    });
    const user = await openPage();
    await user.click(screen.getByTestId('worker-facts-edit'));
    const dialog = await screen.findByTestId('worker-facts-dialog');
    await user.type(within(dialog).getByTestId('facts-childrenInCare'), '2');
    await user.click(within(dialog).getByTestId('worker-facts-save'));

    await waitFor(() => expect(screen.queryByTestId('worker-facts-dialog')).toBeNull());
    expect(bodiesOf(`/clients/${clientId}/employees/${employeeId}/worker-facts`, 'PATCH')).toEqual([
      { childrenInCare: 2 },
    ]);
    expect(requestsTo(casePath, 'PATCH')).toEqual([]);
  });

  it('keeps a change for the case only in the case, with the version it opened on', async () => {
    mockCase(workAccidentCaseRecord({}, { now }));
    const user = await openPage();
    await user.click(screen.getByTestId('worker-facts-edit'));
    const dialog = await screen.findByTestId('worker-facts-dialog');
    await user.type(within(dialog).getByTestId('facts-childrenInCare'), '2');
    await user.click(within(dialog).getByTestId('facts-target-case'));
    await user.click(within(dialog).getByTestId('worker-facts-save'));

    await waitFor(() => expect(screen.queryByTestId('worker-facts-dialog')).toBeNull());
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      expect.objectContaining({
        expectedUpdatedAt: version,
        victims: [expect.objectContaining({ workerFactsOverride: { childrenInCare: 2 } })],
      }),
    ]);
    expect(
      requestsTo(`/clients/${clientId}/employees/${employeeId}/worker-facts`, 'PATCH')
    ).toEqual([]);
  });

  it('asks to reopen the form when someone else changed the case meanwhile', async () => {
    mockCase(workAccidentCaseRecord({}, { now }), { [`PATCH ${casePath}`]: changed });
    const user = await openPage();
    await user.click(screen.getByTestId('worker-facts-edit'));
    const dialog = await screen.findByTestId('worker-facts-dialog');
    await user.click(within(dialog).getByTestId('facts-target-case'));
    await user.type(within(dialog).getByTestId('facts-childrenInCare'), '2');
    await user.click(within(dialog).getByTestId('worker-facts-save'));
    expect((await within(dialog).findByTestId('worker-facts-error')).textContent).toContain(
      'Altcineva a schimbat dosarul'
    );
  });
});

describe('a date step', () => {
  const commission = workAccidentCaseRecord(
    {},
    {
      now,
      records: [
        {
          step: 'communication',
          victimId: null,
          completedAt: '2026-12-07T10:00:00.000Z',
          note: null,
          extendedDueOn: null,
        },
      ],
    }
  );

  it('records the end of the investigation and completes the step', async () => {
    mockCase(commission);
    const user = await openPage();
    const investigation = step('investigation');
    await user.click(within(investigation).getByTestId('work-accident-step-toggle'));
    await user.click(within(investigation).getByTestId('work-accident-investigation-ended'));
    const dialog = await screen.findByTestId('work-accident-investigation-dialog');
    const date = within(dialog).getByTestId('date-dialog-date');
    await user.clear(date);
    await user.type(date, '01.12.2026');
    await user.click(within(dialog).getByTestId('date-dialog-save'));
    expect((await within(dialog).findByTestId('date-dialog-date-error')).textContent).toContain(
      'ziua evenimentului'
    );
    expect(date.getAttribute('aria-describedby')).toBe('date-dialog-date-error');

    await user.clear(date);
    await user.type(date, '08.12.2026');
    await user.click(within(dialog).getByTestId('date-dialog-save'));
    await waitFor(() =>
      expect(screen.queryByTestId('work-accident-investigation-dialog')).toBeNull()
    );
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      { investigationEndedOn: '2026-12-08', expectedUpdatedAt: version },
    ]);
    expect(bodiesOf(`${casePath}/steps/investigation`, 'PATCH')).toEqual([{ completed: true }]);
  });

  it('retries a date save with the version the first save returned', async () => {
    const saved = '2026-12-08T09:00:00.654321+00:00';
    let stepFailures = 1;
    mockCase(commission, {
      [`PATCH ${casePath}`]: () => Response.json({ case: { ...commission, updatedAt: saved } }),
      [`PATCH ${casePath}/steps/investigation`]: () =>
        stepFailures-- > 0
          ? Response.json({ error: 'internal_error', message: 'Down.' }, { status: 500 })
          : Response.json({ case: { ...commission, updatedAt: saved } }),
    });
    const user = await openPage();
    const investigation = step('investigation');
    await user.click(within(investigation).getByTestId('work-accident-step-toggle'));
    await user.click(within(investigation).getByTestId('work-accident-investigation-ended'));
    const dialog = await screen.findByTestId('work-accident-investigation-dialog');
    const date = within(dialog).getByTestId('date-dialog-date');
    await user.clear(date);
    await user.type(date, '08.12.2026');
    await user.click(within(dialog).getByTestId('date-dialog-save'));
    await within(dialog).findByTestId('date-dialog-error');
    await user.click(within(dialog).getByTestId('date-dialog-save'));
    await waitFor(() =>
      expect(screen.queryByTestId('work-accident-investigation-dialog')).toBeNull()
    );
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      { investigationEndedOn: '2026-12-08', expectedUpdatedAt: version },
      { investigationEndedOn: '2026-12-08', expectedUpdatedAt: saved },
    ]);
  });

  it('clears a recorded date', async () => {
    mockCase(
      workAccidentCaseRecord(
        { triggers: { ...commission.triggers, investigationEndedOn: '2026-12-08' } },
        { now }
      )
    );
    const user = await openPage();
    const investigation = step('investigation');
    await user.click(within(investigation).getByTestId('work-accident-step-toggle'));
    await user.click(within(investigation).getByTestId('work-accident-date-clear'));
    await waitFor(() =>
      expect(bodiesOf(casePath, 'PATCH')).toEqual([
        { investigationEndedOn: null, expectedUpdatedAt: version },
      ])
    );
  });
});

describe('the steps that follow the report', () => {
  it('gives the FIAM, its annex and the registers their actions', async () => {
    mockCase(
      workAccidentCaseRecord(
        {
          routeOverride: 'itm',
          triggers: {
            investigationEndedOn: null,
            dossierReturnedOn: null,
            itmApprovalReceivedOn: null,
            itmReportReceivedOn: '2026-12-08',
          },
        },
        { now }
      )
    );
    const user = await openPage();
    for (const key of ['fiam', 'fiam_annex']) {
      await user.click(within(step(key)).getByTestId('work-accident-step-toggle'));
      expect(within(step(key)).getByTestId('work-accident-step-send')).toBeTruthy();
      expect(within(step(key)).getByTestId('work-accident-step-done')).toBeTruthy();
    }
    await user.click(within(step('registers')).getByTestId('work-accident-step-toggle'));
    await user.click(within(step('registers')).getByTestId('work-accident-step-done'));
    await waitFor(() =>
      expect(bodiesOf(`${casePath}/steps/registers`, 'PATCH')).toEqual([{ completed: true }])
    );
  });
});

describe('reopening a step done with a date', () => {
  it('clears the date when asked, then reopens the step', async () => {
    mockCase(
      workAccidentCaseRecord(
        {
          triggers: {
            investigationEndedOn: '2026-12-08',
            dossierReturnedOn: null,
            itmApprovalReceivedOn: null,
            itmReportReceivedOn: null,
          },
        },
        {
          now,
          records: [
            {
              step: 'investigation',
              victimId: null,
              completedAt: '2026-12-08T08:00:00.000Z',
              note: null,
              extendedDueOn: null,
            },
          ],
        }
      )
    );
    const user = await openPage();
    const investigation = step('investigation');
    await user.click(within(investigation).getByTestId('work-accident-step-toggle'));
    await user.click(within(investigation).getByTestId('work-accident-step-reopen'));
    const dialog = await screen.findByTestId('work-accident-reopen-dialog');
    await user.click(within(dialog).getByTestId('work-accident-reopen-clear'));
    await user.click(within(dialog).getByTestId('work-accident-reopen-confirm'));

    await waitFor(() =>
      expect(bodiesOf(`${casePath}/steps/investigation`, 'PATCH')).toEqual([{ completed: false }])
    );
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      { investigationEndedOn: null, expectedUpdatedAt: version },
    ]);
  });

  it('changes a recorded date without touching the step', async () => {
    mockCase(
      workAccidentCaseRecord(
        {
          triggers: {
            investigationEndedOn: '2026-12-08',
            dossierReturnedOn: null,
            itmApprovalReceivedOn: null,
            itmReportReceivedOn: null,
          },
        },
        { now }
      )
    );
    const user = await openPage();
    const investigation = step('investigation');
    await user.click(within(investigation).getByTestId('work-accident-step-toggle'));
    await user.click(within(investigation).getByTestId('work-accident-date-change'));
    const dialog = await screen.findByTestId('work-accident-investigation-dialog');
    const date = within(dialog).getByTestId('date-dialog-date');
    await user.clear(date);
    await user.type(date, '07.12.2026');
    await user.click(within(dialog).getByTestId('date-dialog-save'));
    await waitFor(() =>
      expect(bodiesOf(casePath, 'PATCH')).toEqual([
        { investigationEndedOn: '2026-12-07', expectedUpdatedAt: version },
      ])
    );
    expect(requestsTo(`${casePath}/steps/investigation`, 'PATCH')).toEqual([]);
  });
});

describe('recording a sending', () => {
  it('keeps the sending and says so when marking the step fails', async () => {
    mockCase(workAccidentCaseRecord({}, { now }), {
      [`POST ${casePath}/sendings`]: () => Response.json({ sending: null }, { status: 201 }),
      [`PATCH ${casePath}/steps/communication`]: () =>
        Response.json({ error: 'internal', message: 'Failed.' }, { status: 500 }),
    });
    const user = await openPage();
    await user.click(within(step('communication')).getByTestId('work-accident-step-send'));
    const dialog = await screen.findByTestId('work-accident-sending');
    await user.click(within(dialog).getByTestId('sending-save'));

    await waitFor(() => expect(screen.queryByTestId('work-accident-sending')).toBeNull());
    expect(bodiesOf(`${casePath}/sendings`, 'POST')).toHaveLength(1);
    expect(bodiesOf(`${casePath}/steps/communication`, 'PATCH')).toEqual([{ completed: true }]);
    expect(await screen.findByText(/Trimiterea a fost salvată, dar pasul/)).toBeTruthy();
  });

  it('offers only the current, finished files', async () => {
    const file = {
      replacesId: null,
      explanation: 'Fotografia rampei',
      dossierSection: null,
      mimeType: 'image/jpeg',
      sizeBytes: 1000,
      uploadedBy: null,
      lockedAt: null,
      createdAt: '2026-12-07T11:00:00.000Z',
    };
    mockCase(
      workAccidentCaseRecord(
        {
          files: [
            {
              ...file,
              id: '11111111-1111-4111-8111-111111111111',
              fileName: 'rampa-1.jpg',
              state: 'ready',
              lockedAt: '2026-12-07T12:00:00.000Z',
            },
            {
              ...file,
              id: '22222222-2222-4222-8222-222222222222',
              fileName: 'rampa-2.jpg',
              state: 'ready',
              replacesId: '11111111-1111-4111-8111-111111111111',
            },
            {
              ...file,
              id: '33333333-3333-4333-8333-333333333333',
              fileName: 'schita.pdf',
              state: 'pending',
            },
          ],
        },
        { now }
      )
    );
    const user = await openPage();
    await user.click(within(step('communication')).getByTestId('work-accident-step-send'));
    const dialog = await screen.findByTestId('work-accident-sending');
    expect(
      within(dialog)
        .getAllByTestId('sending-file')
        .map((box) => box.id)
    ).toEqual(['sending-file-22222222-2222-4222-8222-222222222222']);
  });
});

describe('the evidence of a case', () => {
  const file = {
    explanation: 'Fotografia rampei',
    dossierSection: null,
    mimeType: 'image/jpeg',
    sizeBytes: 1000,
    uploadedBy: null,
    createdAt: '2026-12-07T11:00:00.000Z',
  };
  const sent = {
    ...file,
    id: '11111111-1111-4111-8111-111111111111',
    replacesId: null,
    fileName: 'rampa-1.jpg',
    state: 'ready' as const,
    lockedAt: '2026-12-07T12:00:00.000Z',
  };

  it('keeps a sent file and lets it be replaced, then replaced no more', async () => {
    mockCase(
      workAccidentCaseRecord(
        {
          files: [
            sent,
            {
              ...file,
              id: '22222222-2222-4222-8222-222222222222',
              replacesId: sent.id,
              fileName: 'rampa-2.jpg',
              state: 'ready',
              lockedAt: null,
            },
            {
              ...file,
              id: '33333333-3333-4333-8333-333333333333',
              replacesId: null,
              fileName: 'schita.pdf',
              state: 'pending',
              lockedAt: null,
            },
          ],
        },
        { now }
      )
    );
    const user = await openPage();
    const rows = screen.getAllByTestId('work-accident-evidence-row');
    const [first, second, pending] = rows as [HTMLElement, HTMLElement, HTMLElement];

    expect(within(first).getByTestId('work-accident-evidence-state').textContent).toContain(
      'Trimis'
    );
    expect(within(first).queryByTestId('work-accident-evidence-actions')).toBeNull();

    await user.click(within(second).getByTestId('work-accident-evidence-actions'));
    expect(await screen.findByTestId('work-accident-evidence-replace')).toBeTruthy();
    await user.keyboard('{Escape}');

    expect(pending.dataset.state).toBe('pending');
    expect(within(pending).queryByTestId('work-accident-evidence-download')).toBeNull();
    await user.click(within(pending).getByTestId('work-accident-evidence-actions'));
    expect(screen.queryByTestId('work-accident-evidence-replace')).toBeNull();
    expect(
      screen.getByTestId('work-accident-evidence-delete').getAttribute('aria-disabled')
    ).not.toBe('true');
  });

  it('keeps a sent file from deletion but offers a new version of it', async () => {
    mockCase(workAccidentCaseRecord({ files: [sent] }, { now }));
    const user = await openPage();
    const row = screen.getByTestId('work-accident-evidence-row');
    await user.click(within(row).getByTestId('work-accident-evidence-actions'));
    expect(await screen.findByTestId('work-accident-evidence-replace')).toBeTruthy();
    expect(screen.getByTestId('work-accident-evidence-delete').getAttribute('aria-disabled')).toBe(
      'true'
    );
  });

  it('ties the upload errors to their fields', async () => {
    mockCase(workAccidentCaseRecord({}, { now }));
    const user = await openPage();
    await user.click(screen.getByTestId('work-accident-evidence-upload'));
    const dialog = await screen.findByTestId('work-accident-evidence-dialog');
    await user.click(within(dialog).getByTestId('work-accident-evidence-save'));
    expect(
      within(dialog).getByTestId('work-accident-evidence-file').getAttribute('aria-describedby')
    ).toBe('evidence-file-error');
    expect(
      within(dialog)
        .getByTestId('work-accident-evidence-explanation')
        .getAttribute('aria-describedby')
    ).toBe('evidence-explanation-error');
  });
});

describe('the people in a case', () => {
  it('saves the consequence and an incapacity period from the event day on', async () => {
    mockCase(workAccidentCaseRecord({}, { now }));
    const user = await openPage();
    await user.click(screen.getByTestId('work-accident-victim-edit'));
    const dialog = await screen.findByTestId('work-accident-victim-dialog');
    await user.selectOptions(within(dialog).getByTestId('victim-consequence'), 'minor');
    await user.click(within(dialog).getByTestId('victim-period-add'));
    await user.type(within(dialog).getByTestId('victim-period-start'), '07.12.2026');
    expect(within(dialog).getByTestId('victim-period-remove').getAttribute('aria-label')).toBe(
      'Scoate perioada care începe pe 07.12.2026'
    );
    await user.click(within(dialog).getByTestId('victim-save'));

    await waitFor(() => expect(screen.queryByTestId('work-accident-victim-dialog')).toBeNull());
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      {
        expectedUpdatedAt: version,
        victims: [
          expect.objectContaining({
            consequence: 'minor',
            incapacityPeriods: [{ startedOn: '2026-12-07', endedOn: null, outcome: null }],
          }),
        ],
      },
    ]);
  });

  it('adds a person from outside to the ones already in the case', async () => {
    mockCase(workAccidentCaseRecord({}, { now }));
    const user = await openPage();
    await user.click(screen.getByTestId('work-accident-victim-add'));
    const dialog = await screen.findByTestId('work-accident-add-victim');
    await user.click(within(dialog).getByTestId('add-victim-save'));
    expect(within(dialog).getByTestId('intake-victims').getAttribute('aria-describedby')).toBe(
      'intake-victims-error'
    );

    await user.click(within(dialog).getByTestId('intake-add-outside'));
    await user.type(within(dialog).getByTestId('intake-victim-name'), 'Ion Vasilescu');
    await user.type(within(dialog).getByTestId('intake-victim-employer'), 'Imobiliara Nord S.R.L.');
    await user.click(within(dialog).getByTestId('add-victim-save'));

    await waitFor(() => expect(screen.queryByTestId('work-accident-add-victim')).toBeNull());
    const [body] = bodiesOf(casePath, 'PATCH') as [{ victims: unknown[] }];
    expect(body).toMatchObject({ expectedUpdatedAt: version });
    expect(body.victims).toEqual([
      expect.objectContaining({ id: workAccidentVictimRecord().id }),
      expect.objectContaining({
        person: { type: 'outside', name: 'Ion Vasilescu', employerName: 'Imobiliara Nord S.R.L.' },
        registration: { type: 'other_employer', employerName: 'Imobiliara Nord S.R.L.' },
      }),
    ]);
  });
});

describe('the facts of a case', () => {
  it('keeps an archived workplace and moves the event to another place with its county', async () => {
    const accident = workAccidentCaseRecord({}, { now });
    mockCase({
      ...accident,
      place: {
        type: 'client_workplace',
        workplaceId: '77777777-7777-4777-8777-777777777777',
        name: 'Depozitul vechi',
        countyCode: 'B',
        archived: true,
      },
    });
    const user = await openPage();
    expect(screen.getByTestId('work-accident-place').textContent).toContain('Depozitul vechi');
    await user.click(screen.getByTestId('work-accident-facts-edit'));
    const dialog = await screen.findByTestId('work-accident-facts-dialog');
    const place = within(dialog).getByTestId<HTMLSelectElement>('facts-place');
    expect(place.selectedOptions[0]?.textContent).toBe('Depozitul vechi (arhivat)');

    await user.selectOptions(place, 'other');
    await user.type(within(dialog).getByTestId('facts-other-address'), 'Str. Fabricii 4');
    await user.type(within(dialog).getByTestId('facts-other-company'), 'Imobiliara Nord S.R.L.');
    await user.click(within(dialog).getByTestId('facts-other-county'));
    await user.click(await screen.findByRole('option', { name: /Cluj/ }));
    await user.click(within(dialog).getByTestId('work-accident-facts-save'));

    await waitFor(() => expect(screen.queryByTestId('work-accident-facts-dialog')).toBeNull());
    expect(bodiesOf(casePath, 'PATCH')).toEqual([
      expect.objectContaining({
        expectedUpdatedAt: version,
        place: {
          type: 'other',
          companyName: 'Imobiliara Nord S.R.L.',
          address: 'Str. Fabricii 4',
          countyCode: 'CJ',
        },
      }),
    ]);
  });
});

describe('the ITM of a case', () => {
  it('follows the county of the place, and names the seat’s when it differs', () => {
    expect(caseItms({ countyCode: 'CJ' }, 'B')).toMatchObject({
      itm: { name: itmDirectory.CJ.name },
      seatItm: { name: itmDirectory.B.name },
      fromSeat: false,
    });
    expect(caseItms({ countyCode: 'B' }, 'B')).toMatchObject({ seatItm: null });
    expect(caseItms({ countyCode: null }, 'B')).toMatchObject({
      itm: { name: itmDirectory.B.name },
      fromSeat: true,
    });
    expect(caseItms({ countyCode: null }, null)).toEqual({
      itm: null,
      seatItm: null,
      fromSeat: false,
    });
  });

  it('sends the communication to the ITM of the place', async () => {
    const accident = workAccidentCaseRecord({}, { now });
    mockCase({
      ...accident,
      place: {
        type: 'other',
        companyName: 'Imobiliara Nord S.R.L.',
        address: 'Str. Fabricii 4',
        countyCode: 'CJ',
      },
    });
    await openPage();
    const communication = step('communication');
    expect(within(communication).getByTestId('work-accident-itm').textContent).toContain(
      itmDirectory.CJ.name
    );
    expect(within(communication).getByTestId('work-accident-seat-itm').textContent).toBe(
      `ITM-ul sediului: ${itmDirectory.B.name}`
    );
  });
});
