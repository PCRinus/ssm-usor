import type { ClientDocumentJob } from '@ssm-usor/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  ImportListResponse,
} from '@/api/generated/api';
import { installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, meRecord } from '@/test/records';

const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});

const revision = (overrides: Record<string, unknown> = {}) => ({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  revision: 1,
  status: 'draft',
  issueDate: '2026-01-19',
  dataChanged: false,
  editedAt: null,
  issuedAt: null,
  hasPdf: false,
  hasSignedCopy: false,
  receivedCopy: null,
  annexes: [] as unknown[],
  createdAt: '2026-09-19T10:00:00+00:00',
  ...overrides,
});

const doc1 = {
  id: '11111111-1111-4111-8111-111111111111',
  clientId,
  typeKey: 'decision_training',
  title: 'Decizia privind instruirea',
  decisionNumber: 1,
  period: null,
  editable: true,
  draft: revision({ id: 'a1111111-1111-4111-8111-111111111111', dataChanged: true }),
  issued: null,
};

const doc2Edited = {
  id: '22222222-2222-4222-8222-222222222222',
  clientId,
  typeKey: 'prevention_plan',
  title: 'Planul de prevenire și protecție',
  decisionNumber: null,
  period: null,
  editable: true,
  draft: revision({
    id: 'a2222222-2222-4222-8222-222222222222',
    dataChanged: true,
    editedAt: '2026-12-10T10:00:00+00:00',
  }),
  issued: null,
};

const doc3BehindIssued = {
  id: '33333333-3333-4333-8333-333333333333',
  clientId,
  typeKey: 'training_themes',
  title: 'Tematica și programul de instruire',
  decisionNumber: null,
  period: null,
  editable: true,
  draft: null,
  issued: revision({
    id: 'a3333333-3333-4333-8333-333333333333',
    status: 'issued',
    issuedAt: '2026-11-01T10:00:00+00:00',
    hasPdf: true,
  }),
};

const doc4ReadyDraft = {
  id: '44444444-4444-4444-8444-444444444444',
  clientId,
  typeKey: 'control_report',
  title: 'Referat de control',
  decisionNumber: null,
  period: null,
  editable: true,
  draft: revision({ id: 'a4444444-4444-4444-8444-444444444444' }),
  issued: null,
};

const doc5IssuedClean = {
  id: '55555555-5555-4555-8555-555555555555',
  clientId,
  typeKey: 'control_regulation',
  title: 'Regulament intern privind controlul propriu',
  decisionNumber: null,
  period: null,
  editable: true,
  draft: null,
  issued: revision({
    id: 'a5555555-5555-4555-8555-555555555555',
    status: 'issued',
    issuedAt: '2026-11-01T10:00:00+00:00',
    hasPdf: true,
  }),
};

const behindForDoc3 = [
  {
    typeKey: 'training_themes',
    title: 'Tematica și programul de instruire',
    set: 'occupational_safety',
    newestVersion: { version: 2, kind: 'legal', note: 'Actualizare' },
    pendingVersions: [{ version: 2, kind: 'legal', note: 'Actualizare', legalChanges: [] }],
    runningJobId: null,
    clients: [
      {
        documentId: doc3BehindIssued.id,
        clientId,
        clientName: sampleClient.legalName,
        version: 1,
        editedDraft: false,
        behindTemplate: true,
        instructionChanges: [],
        status: 'issued',
        issueDate: '2026-01-19',
      },
    ],
  },
];

installFetchMock();

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function setupRoutes({
  items = [doc1, doc2Edited, doc3BehindIssued, doc4ReadyDraft, doc5IssuedClean] as unknown[],
  behind = behindForDoc3 as unknown[],
  currentJob = null as ClientDocumentJob | null,
  onStart = undefined as ((body: Record<string, unknown>) => Response) | undefined,
  onGetJob = undefined as ((jobId: string) => Response) | undefined,
  set = 'occupational_safety' as 'occupational_safety' | 'fire_safety',
} = {}) {
  mockRoutes((init, url) => {
    const { pathname } = url;
    const method = init?.method ?? 'GET';
    if (pathname === '/me') return Response.json(meRecord());
    if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
    if (pathname === `/clients/${clientId}/fire-equipment`) {
      return Response.json({ items: [] } satisfies FireEquipmentListResponse);
    }
    if (pathname === `/clients/${clientId}/fire-installations`) {
      return Response.json({ items: [] } satisfies FireInstallationListResponse);
    }
    if (pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: [] });
    }
    if (pathname === '/evacuation-plans') {
      return Response.json({ items: [] });
    }
    if (
      `${pathname}${url.search}` === `/imports?clientId=${clientId}&kind=client&status=confirmed`
    ) {
      return Response.json({ items: [] } satisfies ImportListResponse);
    }
    if (pathname === '/documents/behind') return Response.json({ items: behind });
    if (pathname === '/documents/behind/summary') {
      return Response.json({
        counts: { occupational_safety: 0, fire_safety: 0 },
        running: [],
      });
    }
    if (pathname === `/clients/${clientId}/documents`) {
      return Response.json({
        items,
        lastGeneration: { issueDate: '2026-01-19', firstDecisionNumber: 1 },
        notApplicable: [],
        currentEmployeeCount: 12,
      });
    }
    if (pathname === `/clients/${clientId}/documents/readiness`) {
      return Response.json({
        ready: true,
        missing: [],
        hints: [],
        currentEmployeeCount: 12,
        workersRepresentativeClash: null,
        undecidedJobPositions: [],
        incompleteRiskEvaluations: [],
        waitingDocuments: [],
        unansweredRiskSheets: { positions: [], workplaces: [] },
        incompleteFireSubstances: [],
        workplacesWithoutExtinguisher: [],
      });
    }
    if (pathname === `/clients/${clientId}/documents/jobs/current`) {
      return Response.json({ job: currentJob });
    }
    if (pathname === `/clients/${clientId}/documents/jobs` && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return onStart
        ? onStart(body)
        : Response.json(
            {
              job: {
                id: 'job-0000-4000-8000-000000000001',
                clientId,
                set,
                action: body.action,
                sectionId: null,
                requestedBy: 'user-1',
                requestedAt: new Date().toISOString(),
                finishedAt: null,
                total: 2,
                done: 0,
                skipped: 0,
                failed: 0,
                items: [],
              },
            },
            { status: 201 }
          );
    }
    if (pathname.startsWith(`/clients/${clientId}/documents/jobs/`) && method === 'GET') {
      const id = pathname.split('/').pop()!;
      return onGetJob ? onGetJob(id) : Response.json({ job: currentJob });
    }
    return undefined;
  });
}

describe('per-client bulk document actions (Proposal B)', () => {
  it('shows Proposal B update & issue steps, confirms Option A update with hand-edited safeguard, and runs progress', async () => {
    const user = userEvent.setup();
    const jobId = '77777777-7777-4777-8777-777777777777';
    let polls = 0;
    const startedBodies: Record<string, unknown>[] = [];
    const runningJob: ClientDocumentJob = {
      id: jobId,
      clientId,
      set: 'occupational_safety',
      action: 'update',
      sectionId: null,
      requestedBy: 'user-1',
      requestedAt: new Date().toISOString(),
      finishedAt: null,
      total: 2,
      done: 1,
      skipped: 0,
      failed: 0,
      items: [
        {
          documentId: doc1.id,
          typeKey: doc1.typeKey,
          title: doc1.title,
          status: 'done',
          reason: null,
          detail: null,
          missing: [],
        },
        {
          documentId: doc3BehindIssued.id,
          typeKey: doc3BehindIssued.typeKey,
          title: doc3BehindIssued.title,
          status: 'queued',
          reason: null,
          detail: null,
          missing: [],
        },
      ],
    };
    const finishedJob: ClientDocumentJob = {
      ...runningJob,
      done: 2,
      finishedAt: '2026-12-21T12:00:05+00:00',
      items: runningJob.items.map((item) => ({ ...item, status: 'done' })),
    };

    setupRoutes({
      onStart: (body) => {
        startedBodies.push(body);
        return Response.json({ job: runningJob }, { status: 201 });
      },
      onGetJob: () => {
        polls += 1;
        return Response.json({ job: polls >= 2 ? finishedJob : runningJob });
      },
    });

    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);

    const updateStep = await screen.findByTestId('pack-bulk-step-update');
    expect(updateStep.textContent).toContain('3 documente de actualizat');
    expect(updateStep.textContent).toContain('O ciornă modificată de mână rămâne neatinsă.');
    expect(screen.getByTestId('pack-bulk-update').textContent).toContain(
      'Actualizează documentele (2)'
    );

    const issueStep = screen.getByTestId('pack-bulk-step-issue');
    expect(issueStep.textContent).toContain('1 ciornă de emis');
    expect(issueStep.textContent).not.toContain('DE COMPLETAT');
    expect(screen.getByTestId('pack-bulk-issue').textContent).toContain('Emite ciorna (1)');

    await user.click(screen.getByTestId('pack-bulk-update'));
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('Actualizezi 2 documente SSM?');
    expect(dialog.textContent).toContain('1 document emis pe șablon sau instrucțiuni vechi');
    expect(dialog.textContent).toContain('Ciorna nouă pornește de la șablon.');
    expect(dialog.textContent).toContain('1 ciornă editată de mână');
    expect(dialog.textContent).toContain('Planul de prevenire și protecție');

    await user.click(within(dialog).getByTestId('pack-bulk-confirm'));
    expect(startedBodies).toEqual([
      {
        set: 'occupational_safety',
        action: 'update',
        documentIds: [doc1.id, doc3BehindIssued.id],
      },
    ]);

    const progress = await screen.findByTestId('pack-bulk-progress');
    expect(progress.textContent).toContain('Se actualizează documentele SSM… 1 din 2');
    expect(progress.textContent).toContain('Poți părăsi pagina');
    expect((screen.getByTestId('documents-archive') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('documents-generate') as HTMLButtonElement).disabled).toBe(true);

    await waitFor(
      () => {
        expect(screen.getByTestId('pack-bulk-result-success').textContent).toContain(
          '2 documente SSM au fost actualizate.'
        );
      },
      { timeout: 4000 }
    );

    await user.click(screen.getByTestId('pack-bulk-result-dismiss'));
    expect(screen.queryByTestId('pack-bulk-result-success')).toBeNull();
  });

  it('hides bulk steps completely when every document is issued', async () => {
    setupRoutes({ items: [doc5IssuedClean], behind: [] });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);

    await screen.findByTestId('pack-header');
    expect(screen.queryByTestId('pack-bulk-steps')).toBeNull();
  });

  it('shows Open Section action when only hand-edited drafts remain to update', async () => {
    setupRoutes({ items: [doc2Edited, doc4ReadyDraft], behind: [] });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm`);

    const updateStep = await screen.findByTestId('pack-bulk-step-update');
    expect(updateStep.textContent).toContain('1 document de actualizat');
    expect(screen.queryByTestId('pack-bulk-update')).toBeNull();
    expect(screen.getByTestId('pack-bulk-open-edited-section').textContent).toContain(
      'Deschide secțiunea'
    );
  });

  it('mentions DE COMPLETAT on SU bulk issue and lists skipped drafts with Open links in the result', async () => {
    const user = userEvent.setup();
    const fireSiteSheet = {
      id: '66666666-6666-4666-8666-666666666666',
      clientId,
      typeKey: 'fire_site_sheet',
      title: 'Fișa obiectivului',
      decisionNumber: null,
      period: null,
      editable: true,
      draft: revision({ id: 'a6666666-6666-4666-8666-666666666666' }),
      issued: null,
    };
    const finishedSuJob: ClientDocumentJob = {
      id: '88888888-8888-4888-8888-888888888888',
      clientId,
      set: 'fire_safety',
      action: 'issue',
      sectionId: null,
      requestedBy: 'user-1',
      requestedAt: new Date().toISOString(),
      finishedAt: '2026-12-21T12:00:03+00:00',
      total: 2,
      done: 1,
      skipped: 1,
      failed: 0,
      items: [
        {
          documentId: '99999999-9999-4999-8999-999999999999',
          typeKey: 'fire_registers',
          title: 'Registre SU',
          status: 'done',
          reason: null,
          detail: null,
          missing: [],
        },
        {
          documentId: fireSiteSheet.id,
          typeKey: 'fire_site_sheet',
          title: 'Fișa obiectivului',
          status: 'skipped',
          reason: 'unfilled_text',
          detail: 'Conține „DE COMPLETAT”.',
          missing: [],
        },
      ],
    };

    setupRoutes({
      set: 'fire_safety',
      items: [fireSiteSheet],
      behind: [],
      onStart: () => Response.json({ job: finishedSuJob }, { status: 201 }),
      onGetJob: () => Response.json({ job: finishedSuJob }),
    });

    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-su`);

    const issueStep = await screen.findByTestId('pack-bulk-step-issue');
    expect(issueStep.textContent).toContain('DE COMPLETAT');

    await user.click(screen.getByTestId('pack-bulk-issue'));
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('Ciornele cu „DE COMPLETAT”');
    await user.click(within(dialog).getByTestId('pack-bulk-confirm'));

    const partial = await screen.findByTestId('pack-bulk-result-partial');
    expect(partial.textContent).toContain('1 ciornă emisă · 1 sărită pentru verificare');
    expect(partial.textContent).toContain('7.1 Fișa obiectivului – conține „DE COMPLETAT”');
    expect(within(partial).getByTestId('pack-bulk-open-document').textContent).toContain(
      'Deschide'
    );
  });

  it('keeps a recent finished job visible from /current across reloads until dismissed and distinguishes failed items', async () => {
    const user = userEvent.setup();
    const recentFinished: ClientDocumentJob = {
      id: '99999999-9999-4999-8999-999999999991',
      clientId,
      set: 'fire_safety',
      action: 'issue',
      sectionId: null,
      requestedBy: 'user-2',
      requestedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      total: 3,
      done: 1,
      skipped: 1,
      failed: 1,
      items: [
        {
          documentId: '99999999-9999-4999-8999-999999999992',
          typeKey: 'fire_registers',
          title: 'Registre SU',
          status: 'done',
          reason: null,
          detail: null,
          missing: [],
        },
        {
          documentId: '99999999-9999-4999-8999-999999999993',
          typeKey: 'fire_site_sheet',
          title: 'Fișa obiectivului',
          status: 'skipped',
          reason: 'unfilled_text',
          detail: 'Conține „DE COMPLETAT”.',
          missing: [],
        },
        {
          documentId: '99999999-9999-4999-8999-999999999994',
          typeKey: 'fire_drills',
          title: 'Exerciții de evacuare',
          status: 'failed',
          reason: 'pdf_unavailable',
          detail: 'Nu s-a putut genera PDF-ul.',
          missing: [],
        },
      ],
    };

    setupRoutes({
      set: 'fire_safety',
      items: [doc5IssuedClean],
      behind: [],
      currentJob: recentFinished,
    });
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-su`);

    const partial = await screen.findByTestId('pack-bulk-result-partial');
    expect(partial.textContent).toContain(
      '1 ciornă emisă · 1 sărită pentru verificare · 1 nu s-a putut emite'
    );

    await user.click(screen.getByTestId('pack-bulk-result-dismiss'));
    expect(screen.queryByTestId('pack-bulk-result-partial')).toBeNull();

    cleanup();
    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-su`);
    await screen.findByTestId('pack-header');
    expect(screen.queryByTestId('pack-bulk-result-partial')).toBeNull();
  });

  it('defers SU 7.2 in confirm dialog when other SU drafts are ready and stops polling on expired job', async () => {
    const user = userEvent.setup();
    const fireDecision = {
      id: '66666666-6666-4666-8666-666666666661',
      clientId,
      typeKey: 'fire_decision_organization',
      title: 'Decizia privind organizarea apărării împotriva incendiilor',
      decisionNumber: 1,
      period: null,
      editable: true,
      draft: revision({ id: 'a6666666-6666-4666-8666-666666666661' }),
      issued: null,
    };
    const fireAnnual = {
      id: '66666666-6666-4666-8666-666666666662',
      clientId,
      typeKey: 'fire_annual_report',
      title: 'Raport de evaluare',
      decisionNumber: null,
      period: '20262',
      editable: true,
      draft: revision({ id: 'a6666666-6666-4666-8666-666666666662' }),
      issued: null,
    };
    const stalledJob: ClientDocumentJob = {
      id: '88888888-8888-4888-8888-888888888881',
      clientId,
      set: 'fire_safety',
      action: 'issue',
      sectionId: null,
      requestedBy: 'user-1',
      requestedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      finishedAt: null,
      total: 1,
      done: 0,
      skipped: 0,
      failed: 0,
      items: [],
    };
    const startedBodies: Record<string, unknown>[] = [];

    setupRoutes({
      set: 'fire_safety',
      items: [fireDecision, fireAnnual],
      behind: [],
      currentJob: stalledJob,
      onStart: (body) => {
        startedBodies.push(body);
        return Response.json(
          {
            job: {
              ...stalledJob,
              id: '88888888-8888-4888-8888-888888888882',
              requestedAt: new Date().toISOString(),
              finishedAt: new Date().toISOString(),
              done: 1,
            },
          },
          { status: 201 }
        );
      },
    });

    mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-su`);

    const issueButton = await screen.findByTestId('pack-bulk-issue');
    expect(issueButton.textContent).toContain('Emite ciorna (1)');

    await user.click(issueButton);
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('rămâne pentru la final');
    await user.click(within(dialog).getByTestId('pack-bulk-confirm'));
    expect(startedBodies).toEqual([
      { set: 'fire_safety', action: 'issue', documentIds: [fireDecision.id] },
    ]);
  });

  it('switches to a colleague’s newer running job from /current even when sessionStorage holds an older finished job', async () => {
    const oldFinishedId = '88888888-8888-4888-8888-888888888890';
    const newRunningId = '88888888-8888-4888-8888-888888888891';
    const newRunningJob: ClientDocumentJob = {
      id: newRunningId,
      clientId,
      set: 'occupational_safety',
      action: 'issue',
      sectionId: null,
      requestedBy: 'colleague-1',
      requestedAt: new Date().toISOString(),
      finishedAt: null,
      total: 4,
      done: 2,
      skipped: 0,
      failed: 0,
      items: [],
    };
    const oldFinishedJob: ClientDocumentJob = {
      ...newRunningJob,
      id: oldFinishedId,
      finishedAt: new Date().toISOString(),
      done: 4,
    };

    const session = makeSession();
    const { client } = authFixture(session);
    sessionStorage.setItem(
      `ssm-usor:client-doc-job:${session.user.id}:${clientId}:occupational_safety`,
      oldFinishedId
    );
    setupRoutes({
      items: [doc4ReadyDraft],
      behind: [],
      currentJob: newRunningJob,
      onGetJob: (id) =>
        Response.json({ job: id === newRunningId ? newRunningJob : oldFinishedJob }),
    });

    mountApp(client, `/clienti/${clientId}/documente-ssm`);

    const progress = await screen.findByTestId('pack-bulk-progress');
    expect(progress.textContent).toContain('Se emit ciornele SSM… 2 din 4');
    expect(screen.queryByTestId('pack-bulk-result-success')).toBeNull();
  });

  it('shows section-scoped update and issue buttons inside an opened section and sends only that section’s documents', async () => {
    const user = userEvent.setup();
    const coverDecisions = {
      id: '11111111-1111-4111-8111-111111111110',
      clientId,
      typeKey: 'cover_decisions',
      title: 'Copertă – Decizii interne',
      decisionNumber: null,
      period: null,
      editable: true,
      draft: revision({ id: 'a1111111-1111-4111-8111-111111111110' }),
      issued: null,
    };
    const startedBodies: Record<string, unknown>[] = [];
    setupRoutes({
      items: [coverDecisions, doc1, doc4ReadyDraft, doc5IssuedClean],
      behind: [],
      onStart: (body) => {
        startedBodies.push(body);
        return Response.json(
          {
            job: {
              id: '88888888-8888-4888-8888-888888888895',
              clientId,
              set: 'occupational_safety',
              action: body.action,
              sectionId: body.sectionId ?? null,
              requestedBy: 'user-1',
              requestedAt: new Date().toISOString(),
              finishedAt: null,
              total: 1,
              done: 0,
              skipped: 0,
              failed: 0,
              items: [],
            },
          },
          { status: 201 }
        );
      },
    });

    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions`
    );

    const actions = await screen.findByTestId('section-bulk-actions');
    expect(within(actions).getByTestId('section-bulk-update').textContent).toContain(
      'Actualizează documentul (1)'
    );
    expect(within(actions).getByTestId('section-bulk-issue').textContent).toContain(
      'Emite ciorna (1)'
    );

    await user.click(within(actions).getByTestId('section-bulk-update'));
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('Actualizezi 1 document din „Decizii interne”?');
    await user.click(within(dialog).getByTestId('pack-bulk-confirm'));

    expect(startedBodies).toEqual([
      {
        set: 'occupational_safety',
        action: 'update',
        documentIds: [doc1.id],
        sectionId: 'decisions',
      },
    ]);
    await screen.findByTestId('pack-bulk-progress');
    expect(screen.queryByTestId('section-bulk-actions')).toBeNull();
  });

  it('hides section bulk actions when nothing is actionable in the opened section', async () => {
    setupRoutes({ items: [doc1, doc5IssuedClean], behind: [] });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=control-regulation`
    );

    await screen.findByTestId('pack-section');
    expect(screen.queryByTestId('section-bulk-actions')).toBeNull();
  });

  it('mentions dependent training_themes in section 3 confirm dialog when own_instructions is updated', async () => {
    const user = userEvent.setup();
    const ownInstructions = {
      id: '11111111-1111-4111-8111-111111111131',
      clientId,
      typeKey: 'own_instructions',
      title: 'Instrucțiuni proprii SSM',
      decisionNumber: null,
      period: null,
      editable: true,
      draft: revision({ id: 'a1111111-1111-4111-8111-111111111131', dataChanged: true }),
      issued: null,
    };
    const themesDraft = {
      id: '11111111-1111-4111-8111-111111111141',
      clientId,
      typeKey: 'training_themes',
      title: 'Tematica de instruire',
      decisionNumber: null,
      period: null,
      editable: true,
      draft: revision({ id: 'a1111111-1111-4111-8111-111111111141' }),
      issued: null,
    };
    setupRoutes({ items: [ownInstructions, themesDraft], behind: [] });

    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=own-instructions`
    );

    await user.click(await screen.findByTestId('section-bulk-update'));
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('se actualizează odată cu instrucțiunile proprii');
  });

  it('defers SU 7.2 in section 7 while another SU section has drafts and allows issuing 7.2 once it is the only SU draft', async () => {
    const user = userEvent.setup();
    const fireDecision = {
      id: '66666666-6666-4666-8666-666666666671',
      clientId,
      typeKey: 'fire_decision_organization',
      title: 'Decizia privind organizarea apărării împotriva incendiilor',
      decisionNumber: 1,
      period: null,
      editable: true,
      draft: revision({ id: 'a6666666-6666-4666-8666-666666666671' }),
      issued: null,
    };
    const fireAnnual = {
      id: '66666666-6666-4666-8666-666666666672',
      clientId,
      typeKey: 'fire_annual_report',
      title: 'Raport de evaluare',
      decisionNumber: null,
      period: '20262',
      editable: true,
      draft: revision({ id: 'a6666666-6666-4666-8666-666666666672' }),
      issued: null,
    };

    setupRoutes({
      set: 'fire_safety',
      items: [fireDecision, fireAnnual],
      behind: [],
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-su?section=inspectorate`
    );

    await screen.findByTestId('pack-section');
    expect(screen.queryByTestId('section-bulk-actions')).toBeNull();

    cleanup();
    const startedBodies: Record<string, unknown>[] = [];
    setupRoutes({
      set: 'fire_safety',
      items: [fireAnnual],
      behind: [],
      onStart: (body) => {
        startedBodies.push(body);
        return Response.json(
          {
            job: {
              id: '88888888-8888-4888-8888-888888888896',
              clientId,
              set: 'fire_safety',
              action: 'issue',
              sectionId: 'inspectorate',
              requestedBy: 'user-1',
              requestedAt: new Date().toISOString(),
              finishedAt: new Date().toISOString(),
              total: 1,
              done: 1,
              skipped: 0,
              failed: 0,
              items: [],
            },
          },
          { status: 201 }
        );
      },
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-su?section=inspectorate`
    );

    await user.click(await screen.findByTestId('section-bulk-issue'));
    const dialog = await screen.findByTestId('pack-bulk-confirm-dialog');
    expect(dialog.textContent).toContain('Emiți 1 ciornă din „Documente pentru inspectorat”?');
    await user.click(within(dialog).getByTestId('pack-bulk-confirm'));
    expect(startedBodies).toEqual([
      {
        set: 'fire_safety',
        action: 'issue',
        documentIds: [fireAnnual.id],
        sectionId: 'inspectorate',
      },
    ]);
  });

  it('clears section confirm dialog on navigation and hides section actions for archived clients and hand-edited-only sections', async () => {
    const user = userEvent.setup();
    setupRoutes({ items: [doc1, doc2Edited, doc4ReadyDraft], behind: [] });
    const { router } = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions`
    );

    await user.click(await screen.findByTestId('section-bulk-update'));
    await screen.findByTestId('pack-bulk-confirm-dialog');

    await router.navigate({
      to: '/clienti/$clientId/documente-ssm',
      params: { clientId },
      search: { section: 'control-report' },
    });
    await waitFor(() => {
      expect(screen.queryByTestId('pack-bulk-confirm-dialog')).toBeNull();
    });
    await router.navigate({
      to: '/clienti/$clientId/documente-ssm',
      params: { clientId },
      search: { section: 'decisions' },
    });
    await screen.findByTestId('section-bulk-update');
    expect(screen.queryByTestId('pack-bulk-confirm-dialog')).toBeNull();

    cleanup();
    setupRoutes({ items: [doc2Edited], behind: [] });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=prevention-plan`
    );
    await screen.findByTestId('pack-section');
    expect(screen.queryByTestId('section-bulk-actions')).toBeNull();

    cleanup();
    mockRoutes((init, url) => {
      const { pathname } = url;
      if (pathname === '/me') return Response.json(meRecord());
      if (pathname === `/clients/${clientId}`) {
        return Response.json({
          client: { ...sampleClient, archivedAt: '2026-12-01T10:00:00+00:00' },
        });
      }
      if (pathname === `/clients/${clientId}/documents`) {
        return Response.json({
          items: [doc1],
          lastGeneration: { issueDate: '2026-01-19', firstDecisionNumber: 1 },
          notApplicable: [],
          currentEmployeeCount: 12,
        });
      }
      if (pathname === '/documents/behind') return Response.json({ items: [] });
      if (pathname === '/documents/behind/summary') {
        return Response.json({ counts: { occupational_safety: 0, fire_safety: 0 }, running: [] });
      }
      if (pathname === `/clients/${clientId}/documents/readiness`) {
        return Response.json({
          ready: true,
          missing: [],
          hints: [],
          currentEmployeeCount: 12,
          workersRepresentativeClash: null,
          undecidedJobPositions: [],
          incompleteRiskEvaluations: [],
          waitingDocuments: [],
          unansweredRiskSheets: { positions: [], workplaces: [] },
          incompleteFireSubstances: [],
          workplacesWithoutExtinguisher: [],
        });
      }
      if (pathname === `/clients/${clientId}/documents/jobs/current`) {
        return Response.json({ job: null });
      }
      if (pathname === `/clients/${clientId}/workplaces`) return Response.json({ items: [] });
      if (pathname === '/evacuation-plans') return Response.json({ items: [] });
      if (pathname === '/imports') return Response.json({ items: [] });
      return undefined;
    });
    mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions`
    );
    await screen.findByTestId('pack-section');
    expect(screen.queryByTestId('section-bulk-actions')).toBeNull();
  });

  it('closes confirmation without starting a whole-pack job if eligible documents disappear before confirm', async () => {
    const user = userEvent.setup();
    let currentItems: unknown[] = [doc1, doc4ReadyDraft];
    const startedBodies: Record<string, unknown>[] = [];
    mockRoutes((init, url) => {
      const { pathname } = url;
      const method = init?.method ?? 'GET';
      if (pathname === '/me') return Response.json(meRecord());
      if (pathname === `/clients/${clientId}`) return Response.json({ client: sampleClient });
      if (pathname === `/clients/${clientId}/documents`) {
        return Response.json({
          items: currentItems,
          lastGeneration: { issueDate: '2026-01-19', firstDecisionNumber: 1 },
          notApplicable: [],
          currentEmployeeCount: 12,
        });
      }
      if (pathname === '/documents/behind') return Response.json({ items: [] });
      if (pathname === '/documents/behind/summary') {
        return Response.json({ counts: { occupational_safety: 0, fire_safety: 0 }, running: [] });
      }
      if (pathname === `/clients/${clientId}/documents/readiness`) {
        return Response.json({
          ready: true,
          missing: [],
          hints: [],
          currentEmployeeCount: 12,
          workersRepresentativeClash: null,
          undecidedJobPositions: [],
          incompleteRiskEvaluations: [],
          waitingDocuments: [],
          unansweredRiskSheets: { positions: [], workplaces: [] },
          incompleteFireSubstances: [],
          workplacesWithoutExtinguisher: [],
        });
      }
      if (pathname === `/clients/${clientId}/documents/jobs/current`) {
        return Response.json({ job: null });
      }
      if (pathname === `/clients/${clientId}/documents/jobs` && method === 'POST') {
        startedBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        return Response.json({ job: null }, { status: 201 });
      }
      if (pathname === `/clients/${clientId}/workplaces`) return Response.json({ items: [] });
      if (pathname === '/evacuation-plans') return Response.json({ items: [] });
      if (pathname === '/imports') return Response.json({ items: [] });
      return undefined;
    });

    const { queryClient } = mountApp(
      authFixture(makeSession()).client,
      `/clienti/${clientId}/documente-ssm?section=decisions`
    );

    await user.click(await screen.findByTestId('section-bulk-update'));
    await screen.findByTestId('pack-bulk-confirm-dialog');

    currentItems = [doc4ReadyDraft];
    await queryClient.invalidateQueries();

    await waitFor(() => {
      expect(screen.queryByTestId('pack-bulk-confirm-dialog')).toBeNull();
    });
    expect(startedBodies).toEqual([]);
  });
});
