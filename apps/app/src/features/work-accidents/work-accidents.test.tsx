import { itmDirectory, suggestWorkAccidentRoute } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import {
  clientId,
  clientRecord,
  meRecord,
  meResponse,
  pageOf,
  workplaceListItem,
} from '@/test/records';
import { workAccidentCaseRecord, workAccidentVictimRecord } from '@/test/work-accident-fixture';
import {
  mockWorkAccidentCase,
  openWorkAccidentPage,
  workAccidentCasePath,
  workAccidentStep,
} from '@/test/work-accident-page';

import { routeLabels } from './work-accident-labels';

installFetchMock();

const casePath = workAccidentCasePath;
const now = new Date('2026-12-08T09:00:00Z');

const communicated = workAccidentCaseRecord(
  {
    sendings: [
      {
        id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
        step: 'communication',
        victimId: null,
        sentOn: '2026-12-07',
        recipient: 'ITM București',
        channel: 'online_form',
        registrationNumber: '4512',
        answer: null,
        answerNote: null,
        evidenceFileIds: [],
        documentRevisionIds: [],
        createdAt: '2026-12-07T10:00:00.000Z',
      },
    ],
  },
  {
    records: [
      {
        step: 'communication',
        victimId: null,
        completedAt: '2026-12-07T10:00:00.000Z',
        note: null,
        extendedDueOn: null,
      },
    ],
    now,
  }
);

function mockCase(
  accident = workAccidentCaseRecord({}, { now }),
  role: 'owner' | 'specialist' = 'owner',
  reopened = workAccidentCaseRecord({}, { now }),
  refuseEnding = false
) {
  let current = accident;
  const ending = (next: () => typeof current) => () => {
    if (refuseEnding) {
      return Response.json(
        { error: 'conflict', message: 'Changed.', reason: 'work_accident_changed' },
        { status: 409 }
      );
    }
    current = next();
    return Response.json({ case: current });
  };
  mockWorkAccidentCase(() => current, {
    answers: {
      [`DELETE ${casePath}/ending`]: ending(() => reopened),
      [`PUT ${casePath}/ending`]: ending(() =>
        workAccidentCaseRecord(
          { ...current, ending: 'declaration_archived', availableEndings: [] },
          { now }
        )
      ),
      [`PATCH ${casePath}`]: (body) => {
        current = workAccidentCaseRecord(
          { ...current, ...(body as { missingPersonCourtRuled: boolean }) },
          { now }
        );
        return Response.json({ case: current });
      },
      [`POST ${casePath}/sendings`]: () =>
        Response.json({ sending: current.sendings[0] ?? null }, { status: 201 }),
      [`PATCH ${casePath}/steps/communication`]: () => {
        current = communicated;
        return Response.json({ case: current });
      },
    },
    route: (_, url) =>
      url.pathname.startsWith(`${casePath}/evidence/`) && url.pathname.endsWith('/download')
        ? Response.json({ url: 'https://files.example.test/act.pdf', fileName: 'act.pdf' })
        : undefined,
    me: meRecord({ membership: { ...meResponse.membership, role } }),
  });
}

describe('a work accident case', () => {
  it('opens on the communication, with its deadline, the worker facts and the county ITM', async () => {
    mockCase();
    await openWorkAccidentPage();
    const page = screen.getByTestId('work-accident-page');
    expect(within(page).getByRole('heading', { level: 1 }).textContent).toContain(
      'Andrei Mihăilescu'
    );
    expect(screen.getByTestId('work-accident-header-route').textContent).toBe(
      routeLabels.commission
    );

    const communication = workAccidentStep('communication');
    expect(communication.dataset.current).toBe('true');
    expect(
      within(communication).getByTestId('work-accident-step-toggle').getAttribute('aria-expanded')
    ).toBe('true');
    expect(within(communication).getByTestId('work-accident-step-deadline').textContent).toMatch(
      /^(până pe|termen depășit)/
    );
    expect(within(communication).getByTestId('worker-facts-missing').textContent).toContain('6');
    const itm = within(communication).getByTestId('work-accident-itm');
    expect(itm.textContent).toContain(itmDirectory.B.name);
    expect(within(communication).getByTestId('work-accident-step-send')).toBeTruthy();
    const help = within(communication).getByRole('link', {
      name: 'Ajutor: Comunicarea evenimentului',
    });
    expect(help.getAttribute('href')).toMatch(
      /\/clienti\/accidente-de-munca\/#comunicarea-evenimentului$/
    );
    expect(help.closest('button')).toBeNull();

    expect(await screen.findByTestId('work-accident-delete')).toBeTruthy();
  });

  it('asks for statements on their step, which keeps its own action to mark it done', async () => {
    mockCase();
    const user = await openWorkAccidentPage();
    const statements = workAccidentStep('statements');
    await user.click(within(statements).getByTestId('work-accident-step-toggle'));
    expect(await within(statements).findByTestId('statements-empty')).toBeTruthy();
    expect(within(statements).getByTestId('statements-request')).toBeTruthy();
    expect(within(statements).getByTestId('work-accident-step-done')).toBeTruthy();
  });

  it.each([
    ['pending', 'Rândurile devin disponibile după ce înregistrezi avizarea FIAM de către ITM.'],
    ['ready', 'Rândurile dosarului vor apărea la următoarea generare a documentului 7.1.'],
    ['included', 'Documentul 7.1 include rândurile dosarului.'],
    [
      'outdated',
      'Documentul 7.1 are date anterioare. Regenerează-l pentru a actualiza registrele.',
    ],
  ] as const)(
    'shows the %s state and links to the register row in the set',
    async (registerState, text) => {
      mockCase(workAccidentCaseRecord({ registerState }, { now }));
      const user = await openWorkAccidentPage();
      const registers = within(workAccidentStep('registers'));
      await user.click(registers.getByTestId('work-accident-step-toggle'));
      expect(registers.getByText(text)).toBeTruthy();
      expect(
        registers.getByRole('link', { name: 'Deschide documentul 7.1' }).getAttribute('href')
      ).toBe(`/clienti/${clientId}/documente-ssm?section=event-registers&focus=event_registers`);
    }
  );

  it('records the sending of the communication and moves on to the commission', async () => {
    mockCase();
    const user = await openWorkAccidentPage();
    await user.click(
      within(workAccidentStep('communication')).getByTestId('work-accident-step-send')
    );
    const dialog = await screen.findByTestId('work-accident-sending');
    await user.type(within(dialog).getByTestId('sending-number'), '4512');
    await user.click(within(dialog).getByTestId('sending-save'));

    await waitFor(() =>
      expect(workAccidentStep('commission_decision').dataset.current).toBe('true')
    );
    expect(bodiesOf(`${casePath}/sendings`, 'POST')).toEqual([
      expect.objectContaining({
        step: 'communication',
        channel: 'online_form',
        recipient: itmDirectory.B.name,
        registrationNumber: '4512',
      }),
    ]);
    expect(bodiesOf(`${casePath}/steps/communication`, 'PATCH')).toEqual([{ completed: true }]);
    expect(workAccidentStep('communication').dataset.state).toBe('done');
    expect(screen.queryByTestId('work-accident-delete')).toBeNull();
  });

  it('keeps the delete from a specialist', async () => {
    mockCase(undefined, 'specialist');
    await openWorkAccidentPage();
    expect(screen.queryByTestId('work-accident-delete')).toBeNull();
  });
});

describe('announcing an event', () => {
  it('shows the route the kind and the people suggest, and offers ITM', async () => {
    mockApi((init, url) => {
      if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
      if (url.pathname === `/clients/${clientId}/work-accidents`)
        return Response.json({ items: [] });
      if (url.pathname === `/clients/${clientId}/employees`) return Response.json(pageOf([]));
      if (url.pathname === `/clients/${clientId}/workplaces`) {
        return Response.json({ items: [workplaceListItem()] });
      }
    });
    const user = userEvent.setup();
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/accidente-de-munca`);
    await user.click(await screen.findByTestId('work-accidents-announce'));
    const dialog = await screen.findByTestId('work-accident-intake');
    expect(within(dialog).queryByTestId('intake-outlook')).toBeNull();

    await user.selectOptions(within(dialog).getByTestId('intake-kind'), 'accident');
    expect(within(dialog).getByTestId('intake-route').textContent).toContain(
      routeLabels[suggestWorkAccidentRoute('accident', [])]
    );
    expect(within(dialog).getByTestId('intake-itm')).toBeTruthy();

    await user.selectOptions(within(dialog).getByTestId('intake-kind'), 'dangerous_incident');
    expect(within(dialog).getByTestId('intake-route').textContent).toContain(routeLabels.itm);
    expect(within(dialog).queryByTestId('intake-itm')).toBeNull();

    await user.selectOptions(within(dialog).getByTestId('intake-start'), 'medical_certificate');
    expect(within(dialog).getByTestId('intake-certificate')).toBeTruthy();
    expect(within(dialog).getByTestId('intake-save').textContent).toBe('Deschide dosarul');
  });
});

it('shows ITM evidence, receipt details, and FIAM with no commission report', async () => {
  const itm = workAccidentCaseRecord(
    {
      victims: [workAccidentVictimRecord({ consequence: 'death' })],
      sceneChanged: true,
    },
    { now }
  );
  mockCase(itm);
  const user = await openWorkAccidentPage();
  const getSteps = () =>
    screen.getAllByTestId('work-accident-step').map(({ dataset }) => dataset.step);
  expect(getSteps()).toEqual([
    'communication',
    'scene_changes',
    'inspector_documents',
    'itm_report',
    'fiam',
    'registers',
  ]);

  await user.click(within(workAccidentStep('itm_report')).getByTestId('work-accident-step-toggle'));
  await user.click(within(workAccidentStep('itm_report')).getByTestId('work-accident-step-upload'));
  const dialog = await screen.findByTestId('work-accident-evidence-dialog');
  expect(within(dialog).getByTestId('work-accident-report-number')).toBeTruthy();
  expect(within(dialog).getByTestId('work-accident-report-date')).toBeTruthy();
});

it('shows the conditional minor-accident steps and its register', async () => {
  mockCase(
    workAccidentCaseRecord(
      {
        victims: [workAccidentVictimRecord({ consequence: 'minor' })],
        minorStatementsTaken: true,
        minorDossierRequested: true,
      },
      { now }
    )
  );
  const user = await openWorkAccidentPage();
  expect(screen.getAllByTestId('work-accident-step').map(({ dataset }) => dataset.step)).toEqual([
    'communication',
    'statements',
    'minor_report',
    'dossier_to_itm',
    'registers',
  ]);
  expect(within(workAccidentStep('registers')).getByRole('button').textContent).toContain(
    'anexa 17'
  );
  await user.click(
    within(workAccidentStep('minor_report')).getByTestId('work-accident-step-toggle')
  );
  expect(
    within(workAccidentStep('minor_report')).getByTestId('work-accident-step-upload').textContent
  ).toContain('Încarcă procesul-verbal');
  await user.click(
    within(workAccidentStep('dossier_to_itm')).getByTestId('work-accident-step-toggle')
  );
  expect(
    within(workAccidentStep('dossier_to_itm')).queryByTestId('work-accident-dossier')
  ).toBeNull();
  expect(
    within(workAccidentStep('dossier_to_itm')).getByTestId('work-accident-step-send')
  ).toBeTruthy();
});

it('archives a medical declaration, then reopens the case after confirmation', async () => {
  const start = 'medical_certificate' as const;
  mockCase(
    workAccidentCaseRecord(
      {
        start,
        availableEndings: ['declaration_archived'],
      },
      { now }
    ),
    'owner',
    workAccidentCaseRecord({ start }, { now })
  );
  const user = await openWorkAccidentPage();
  expect(
    await within(workAccidentStep('medical_declaration')).findByTestId('medical-declaration-paper')
  ).toBeTruthy();
  expect(screen.getByTestId('work-accident-case-close').textContent).toBe('Arhivează declarația…');
  await user.click(screen.getByTestId('work-accident-case-close'));
  await user.click(await screen.findByTestId('work-accident-ending-confirm'));
  await waitFor(() =>
    expect(bodiesOf(`${casePath}/ending`, 'PUT')).toEqual([
      { ending: 'declaration_archived', expectedUpdatedAt: '2026-12-07T09:00:00.000Z' },
    ])
  );
  expect((await screen.findByTestId('work-accident-header-ending')).textContent).toBe(
    'Declarație arhivată'
  );
  expect(screen.queryByTestId('work-accident-facts-edit')).toBeNull();
  expect(screen.queryByTestId('work-accident-delete')).toBeNull();
  expect(screen.getAllByTestId('work-accident-step').map(({ dataset }) => dataset.step)).toEqual([
    'medical_declaration',
  ]);

  await user.click(screen.getByTestId('work-accident-case-reopen'));
  await user.click(await screen.findByTestId('work-accident-ending-confirm'));
  expect(await screen.findByTestId('work-accident-facts-edit')).toBeTruthy();
  expect(workAccidentStep('communication')).toBeTruthy();
  const reopen = requestsTo(`${casePath}/ending`, 'DELETE')[0]?.[0];
  expect(new URL(String(reopen)).searchParams.get('expectedUpdatedAt')).toBeTruthy();
});

it('records the final ruling for a missing person and shows the registration steps', async () => {
  mockCase(
    workAccidentCaseRecord(
      { kind: 'missing_person', victims: [workAccidentVictimRecord({ consequence: 'death' })] },
      { now }
    )
  );
  const user = await openWorkAccidentPage();
  await user.click(await screen.findByTestId('work-accident-facts-edit'));
  expect(workAccidentStep('fiam')).toBeUndefined();
  const label = 'Hotărârea judecătorească de declarare a decesului este definitivă';
  const ruling = screen.getByRole('checkbox', { name: label });
  expect(ruling.getAttribute('aria-checked')).toBe('false');
  await user.click(ruling);
  await user.click(screen.getByTestId('work-accident-facts-save'));
  await waitFor(() => expect(workAccidentStep('fiam')).toBeTruthy());
  expect(workAccidentStep('registers')).toBeTruthy();
  expect(bodiesOf(casePath, 'PATCH')).toEqual([
    expect.objectContaining({ missingPersonCourtRuled: true }),
  ]);
  await user.click(screen.getByTestId('work-accident-facts-edit'));
  expect(screen.getByRole('checkbox', { name: label }).getAttribute('aria-checked')).toBe('true');
  await user.selectOptions(screen.getByTestId('facts-kind'), 'accident');
  expect(screen.queryByRole('checkbox', { name: label })).toBeNull();
});

it('names the only ending on its button and shows a conflict when the case changed', async () => {
  mockCase(
    workAccidentCaseRecord({ availableEndings: ['not_work_accident'] }, { now }),
    'owner',
    undefined,
    true
  );
  const user = await openWorkAccidentPage();
  const close = screen.getByTestId('work-accident-case-close');
  expect(close.textContent).toBe('Nu este accident de muncă…');
  await user.click(close);
  const dialog = await screen.findByTestId('work-accident-ending-dialog');
  expect(within(dialog).getByRole('heading').textContent).toBe(
    'Închei dosarul ca „Nu este accident de muncă”?'
  );
  await user.click(within(dialog).getByTestId('work-accident-ending-confirm'));
  expect((await screen.findByTestId('work-accident-ending-error')).textContent).toContain(
    'Dosarul s-a schimbat între timp'
  );
});

it('uploads a new version of a minor report once the step is done', async () => {
  const report = {
    id: '6c5d4e3f-2a1b-4c0d-9e8f-7a6b5c4d3e2f',
    replacesId: null,
    fileName: 'proces-verbal.pdf',
    explanation: 'Procesul-verbal al accidentului ușor',
    dossierSection: null,
    purpose: 'minor_report' as const,
    reportNumber: null,
    reportReceivedOn: null,
    mimeType: 'application/pdf',
    sizeBytes: 1000,
    uploadedBy: null,
    state: 'ready' as const,
    lockedAt: null,
    createdAt: '2026-12-07T11:00:00.000Z',
  };
  mockCase(
    workAccidentCaseRecord(
      { victims: [workAccidentVictimRecord({ consequence: 'minor' })], files: [report] },
      {
        now,
        records: [
          {
            step: 'minor_report',
            victimId: null,
            completedAt: report.createdAt,
            note: null,
            extendedDueOn: null,
          },
        ],
      }
    )
  );
  const user = await openWorkAccidentPage();
  await user.click(
    within(workAccidentStep('minor_report')).getByTestId('work-accident-step-toggle')
  );
  const upload = within(workAccidentStep('minor_report')).getByTestId('work-accident-step-upload');
  expect(upload.textContent).toBe('Încarcă o versiune nouă');
  await user.click(upload);
  const dialog = await screen.findByTestId('work-accident-evidence-dialog');
  expect(within(dialog).getByRole('heading').textContent).toBe('Încarcă o versiune nouă');
  expect(within(dialog).getByText(report.fileName)).toBeTruthy();
});
