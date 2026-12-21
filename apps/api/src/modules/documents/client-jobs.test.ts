import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RegenerationMessage } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  fetchMock,
  mockUpstream as mockSignedInUpstream,
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  testUser,
} from '../../test/upstream';
import type { regenerateDraft } from './generate';
import { consumeRegenerationBatch, lastDelivery, type QueueMessage } from './regeneration-queue';
import type { issueDocument } from './revisions';

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });

const requesterId = testUser.id;
const jobId = '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const clientId = 'c0000000-0000-4000-8000-000000000001';
const doc1 = 'd0000000-0000-4000-8000-000000000001';
const doc2 = 'd0000000-0000-4000-8000-000000000002';
const rev1 = 'r0000000-0000-4000-8000-000000000001';
const rev2 = 'r0000000-0000-4000-8000-000000000002';

const jobItemRow = (
  overrides: {
    action?: 'update' | 'issue';
    status?: string;
    position?: number;
    expectedRevisionId?: string | null;
    nextEnqueuedAt?: string | null;
    requestedBy?: string | null;
    set?: 'occupational_safety' | 'fire_safety';
  } = {}
) => ({
  status: overrides.status ?? 'queued',
  position: overrides.position ?? 1,
  expected_revision_id: overrides.expectedRevisionId ?? null,
  next_enqueued_at: overrides.nextEnqueuedAt ?? null,
  client_document_jobs: {
    organization_id: organizationId,
    client_id: clientId,
    document_set: overrides.set ?? 'occupational_safety',
    action: overrides.action ?? 'update',
    requested_by: overrides.requestedBy === undefined ? requesterId : overrides.requestedBy,
  },
});

const documentRow = (
  overrides: {
    id?: string;
    typeKey?: string;
    draftId?: string | null;
    editedAt?: string | null;
  } = {}
) => ({
  id: overrides.id ?? doc1,
  organization_id: organizationId,
  client_id: clientId,
  type_key: overrides.typeKey ?? 'decision_first_aid',
  title: 'Decizia privind responsabilii cu primul ajutor',
  document_group: 'occupational_safety',
  decision_number: 3,
  period: null,
  work_accident_case_id: null,
  document_revisions:
    overrides.draftId === null
      ? []
      : [
          {
            id: overrides.draftId ?? rev1,
            revision: 1,
            status: 'draft',
            docx_path: `${organizationId}/${clientId}/${doc1}/1.docx`,
            pdf_path: null,
            edited_at: overrides.editedAt ?? null,
            issued_at: null,
            created_at: '2026-12-01T10:00:00+00:00',
            data_snapshot: null,
            document_generations: null,
            document_template_versions: null,
            document_signed_copies: null,
          },
        ],
});

const regenerate = vi.fn<typeof regenerateDraft>();
const issue = vi.fn<typeof issueDocument>();
const sentMessages: RegenerationMessage[] = [];
const queue = {
  sendBatch: vi.fn(async (messages: Iterable<{ body: RegenerationMessage }>) => {
    for (const msg of messages) sentMessages.push(msg.body);
  }),
};

const makeMessage = (documentId = doc1, attempts = 1): QueueMessage => ({
  body: { kind: 'client_bulk', jobId, documentId },
  attempts,
  ack: vi.fn(),
  retry: vi.fn(),
});

const consume = (...messages: QueueMessage[]) =>
  consumeRegenerationBatch({ messages }, env, regenerate, {
    regenerate,
    issue,
    pdf: null,
    queue,
  });

const records = () =>
  callsTo('/rest/v1/rpc/record_client_document_job_item').map(
    (call) => call.body as Record<string, unknown>
  );

stubFetch();

beforeEach(() => {
  regenerate.mockReset();
  regenerate.mockResolvedValue({} as Awaited<ReturnType<typeof regenerateDraft>>);
  issue.mockReset();
  issue.mockResolvedValue({} as Awaited<ReturnType<typeof issueDocument>>);
  sentMessages.length = 0;
  queue.sendBatch.mockClear();
  queue.sendBatch.mockImplementation(async (messages) => {
    for (const msg of messages) sentMessages.push(msg.body);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function routeStep(
  handlers: {
    item?: () => Response;
    document?: () => Response;
    behind?: () => Response;
    record?: () => Response;
    nextQueued?: () => Response;
  } = {}
) {
  let itemSelectCount = 0;
  routeUpstream({
    '/rest/v1/client_document_job_items': (init) => {
      if ((init?.method ?? 'GET') === 'PATCH') return new Response(null, { status: 204 });
      itemSelectCount += 1;
      if (itemSelectCount > 1 && handlers.nextQueued) return handlers.nextQueued();
      return handlers.item?.() ?? Response.json(jobItemRow());
    },
    '/rest/v1/client_documents': () => handlers.document?.() ?? Response.json(documentRow()),
    '/rest/v1/documents_behind': () => handlers.behind?.() ?? Response.json([]),
    '/rest/v1/rpc/record_client_document_job_item': () =>
      handlers.record?.() ?? Response.json([{ recorded: true, next_document_id: doc2 }]),
    // loadDocumentFacts reads when `issue` re-checks staleness (no snapshot => dataChanged false):
    '/rest/v1/clients': () =>
      Response.json({
        id: clientId,
        organization_id: organizationId,
        archived_at: null,
        stage: 'client',
        legal_name: 'S.C. Exemplu S.R.L.',
        cui: 'RO123456',
        trade_register_number: 'J40/1/2020',
        address_line: 'Str. Exemplu 1',
        locality: 'București',
        county: 'București',
        postal_code: '010001',
        caen_code: '6201',
        caen_name: 'Software',
        caen_version: 'rev2',
        legal_representative_name: 'Ion Popescu',
        legal_representative_role: 'Administrator',
        legal_representative_employee_id: null,
        contact_phone: '0700000000',
        contact_email: 'contact@exemplu.ro',
        periodic_training_minutes: 60,
        administrative_training_interval_months: 6,
        administrative_training_not_applicable: false,
        worker_training_interval_months: 3,
        worker_training_not_applicable: false,
        training_first_month: 1,
        training_day_from: 1,
        training_day_to: 5,
        has_risk_zones: false,
        has_sensitive_groups: false,
        sensitive_groups_pregnant: false,
        sensitive_groups_young: false,
        sensitive_groups_disabled: false,
        organizations: {
          id: organizationId,
          legal_name: 'Prevent S.R.L.',
          cui: 'RO999999',
          trade_register_number: 'J40/9/2019',
          address_line: 'Str. Provider 1',
          locality: 'București',
          county: 'București',
          postal_code: '010002',
          phone: '0711111111',
          email: 'office@prevent.ro',
          legal_representative_name: 'Ana Ionescu',
          legal_representative_role: 'Administrator',
          fire_safety_technician_name: null,
          fire_safety_technician_certificate: null,
          ssm_qualification_number: 'SSM-1',
          logo_path: null,
        },
      }),
    '/rest/v1/profiles': () =>
      Response.json({ full_name: 'Ana Popescu', professional_title: 'Inspector SSM' }),
    '/rest/v1/client_workplaces': () => Response.json([]),
    '/rest/v1/job_positions': () => Response.json([]),
    '/rest/v1/employees': () => Response.json([]),
    '/rest/v1/client_responsible_persons': () => Response.json([]),
    '/rest/v1/risk_evaluations': () => Response.json([]),
    '/rest/v1/risk_zones': () => Response.json([]),
    '/rest/v1/client_participants': () => Response.json([]),
    '/rest/v1/document_revisions': () => Response.json([]),
  });
}

describe('client bulk document queue consumer', () => {
  it('regenerates an item in an update job and chains the next queued document', async () => {
    routeStep();
    const delivered = makeMessage();
    await consume(delivered);

    expect(regenerate).toHaveBeenCalledOnce();
    const [, , actor, regeneratedId, req] = regenerate.mock.calls[0]!;
    expect(actor).toEqual({ userId: requesterId, organizationId, createdBy: requesterId });
    expect(regeneratedId).toBe(doc1);
    expect(req).toEqual({});
    expect(records()).toEqual([
      {
        p_job_id: jobId,
        p_document_id: doc1,
        p_status: 'done',
        p_reason: null,
        p_detail: null,
      },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${testSecretKey}`);
    }
  });

  it('skips a draft edited by hand during update and still chains the next document', async () => {
    routeStep({
      document: () => Response.json(documentRow({ editedAt: '2026-12-20T12:00:00Z' })),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(regenerate).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'edited_draft' },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('fails an update item immediately on missing_document_data with missing codes and continues', async () => {
    routeStep();
    regenerate.mockRejectedValueOnce(
      new ApiError('conflict', 'Missing data', undefined, 'missing_document_data', [
        'client.trainingSchedule',
      ])
    );
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toEqual([
      {
        p_job_id: jobId,
        p_document_id: doc1,
        p_status: 'failed',
        p_reason: 'missing_data',
        p_detail: 'Lipsesc date necesare pentru document.',
        p_missing: ['client.trainingSchedule'],
      },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('issues a clean draft with acceptUnfilled false and pinned revision id, then chains next', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ action: 'issue', expectedRevisionId: rev1 })),
      record: () => Response.json([{ recorded: true, next_document_id: null }]),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(issue).toHaveBeenCalledOnce();
    const [, , , issuedDocId, input, , expectedRev] = issue.mock.calls[0]!;
    expect(issuedDocId).toBe(doc1);
    expect(input).toEqual({ acceptUnfilled: false });
    expect(expectedRev).toBe(rev1);
    expect(records()).toMatchObject([{ p_document_id: doc1, p_status: 'done', p_reason: null }]);
    expect(sentMessages).toEqual([]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('skips an issue item that contains DE COMPLETAT (unfilled_text) and chains next', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ action: 'issue', expectedRevisionId: rev1 })),
    });
    issue.mockRejectedValueOnce(
      ApiError.conflict('unfilled_text', 'The draft still reads "DE COMPLETAT".')
    );
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toMatchObject([
      {
        p_document_id: doc1,
        p_status: 'skipped',
        p_reason: 'unfilled_text',
        p_detail: 'Conține „DE COMPLETAT”.',
      },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('skips an issue item whose draft revision changed before its turn', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ action: 'issue', expectedRevisionId: rev1 })),
      document: () => Response.json(documentRow({ draftId: rev2 })),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(issue).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
  });

  it('skips an issue item that became behind its template before its turn', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ action: 'issue', expectedRevisionId: rev1 })),
      behind: () =>
        Response.json([{ document_id: doc1, behind_template: true, instruction_changes: [] }]),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(issue).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'stale_draft' },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
  });

  it('retries transient pdf_unavailable before lastDelivery and records failure on lastDelivery', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ action: 'issue', expectedRevisionId: rev1 })),
    });
    issue.mockRejectedValueOnce(
      new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
    );
    const first = makeMessage(doc1, 1);
    await consume(first);
    expect(first.retry).toHaveBeenCalledOnce();
    expect(first.ack).not.toHaveBeenCalled();
    expect(records()).toEqual([]);

    issue.mockRejectedValueOnce(
      new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
    );
    const last = makeMessage(doc1, lastDelivery);
    await consume(last);
    expect(last.ack).toHaveBeenCalledOnce();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'failed', p_reason: 'pdf_unavailable' },
    ]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
  });

  it('resumes chaining next item on retry when item was recorded before enqueueing failed', async () => {
    routeStep({
      item: () => Response.json(jobItemRow({ status: 'done', nextEnqueuedAt: null })),
      nextQueued: () => Response.json({ document_id: doc2 }),
    });
    const retry = makeMessage(doc1, 2);
    await consume(retry);

    expect(regenerate).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: doc2 }]);
    expect(retry.ack).toHaveBeenCalledOnce();
  });

  it('does nothing on duplicate delivery after next_enqueued_at is already stamped', async () => {
    routeStep({
      item: () =>
        Response.json(jobItemRow({ status: 'done', nextEnqueuedAt: '2026-12-21T12:00:00Z' })),
    });
    const dup = makeMessage(doc1, 2);
    await consume(dup);

    expect(regenerate).not.toHaveBeenCalled();
    expect(sentMessages).toEqual([]);
    expect(dup.ack).toHaveBeenCalledOnce();
  });
});

describe('client bulk document HTTP routes', () => {
  const docThemes = 'd0000000-0000-4000-8000-000000000010';
  const docInstructions = 'd0000000-0000-4000-8000-000000000011';
  const docEdited = 'd0000000-0000-4000-8000-000000000012';
  const postStart = (body: Record<string, unknown>) =>
    apiRequest(
      `/clients/${clientId}/documents/jobs`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${testAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      testEnv({ SUPABASE_SECRET_KEY: testSecretKey, REGENERATION_QUEUE: queue })
    );

  function routeStart({
    documents,
    behind = [],
    rpcStart = () =>
      Response.json({
        id: jobId,
        organization_id: organizationId,
        client_id: clientId,
        document_set: 'occupational_safety',
        action: 'update',
        section_id: null,
        requested_by: requesterId,
        requested_at: '2026-12-21T12:00:00+00:00',
        total_count: 2,
        done_count: 0,
        skipped_count: 0,
        failed_count: 0,
        finished_at: null,
      }),
    jobRow = {
      id: jobId,
      client_id: clientId,
      document_set: 'occupational_safety',
      action: 'update',
      section_id: null,
      requested_by: requesterId,
      requested_at: '2026-12-21T12:00:00+00:00',
      finished_at: null,
      total_count: 2,
      done_count: 0,
      skipped_count: 0,
      failed_count: 0,
      client_document_job_items: [
        {
          document_id: docInstructions,
          position: 1,
          type_key: 'own_instructions',
          title: 'Instrucțiuni proprii SSM',
          status: 'queued',
          reason: null,
          detail: null,
          missing: null,
        },
        {
          document_id: docThemes,
          position: 2,
          type_key: 'training_themes',
          title: 'Tematica de instruire',
          status: 'queued',
          reason: null,
          detail: null,
          missing: null,
        },
      ],
    },
  }: {
    documents: unknown[];
    behind?: unknown[];
    rpcStart?: () => Response;
    jobRow?: unknown;
  }) {
    mockSignedInUpstream({
      '/rest/v1/clients': () =>
        Response.json({
          id: clientId,
          organization_id: organizationId,
          archived_at: null,
          stage: 'client',
          legal_name: 'S.C. Exemplu S.R.L.',
          cui: 'RO123456',
          trade_register_number: 'J40/1/2020',
          address_line: 'Str. Exemplu 1',
          locality: 'București',
          county: 'București',
          postal_code: '010001',
          caen_code: '6201',
          caen_name: 'Software',
          caen_version: 'rev2',
          legal_representative_name: 'Ion Popescu',
          legal_representative_role: 'Administrator',
          legal_representative_employee_id: null,
          contact_phone: '0700000000',
          contact_email: 'contact@exemplu.ro',
          periodic_training_minutes: 60,
          administrative_training_interval_months: 6,
          administrative_training_not_applicable: false,
          worker_training_interval_months: 3,
          worker_training_not_applicable: false,
          training_first_month: 1,
          training_day_from: 1,
          training_day_to: 5,
          has_risk_zones: false,
          has_sensitive_groups: false,
          sensitive_groups_pregnant: false,
          sensitive_groups_young: false,
          sensitive_groups_disabled: false,
          organizations: {
            id: organizationId,
            legal_name: 'Prevent S.R.L.',
            cui: 'RO999999',
            trade_register_number: 'J40/9/2019',
            address_line: 'Str. Provider 1',
            locality: 'București',
            county: 'București',
            postal_code: '010002',
            phone: '0711111111',
            email: 'office@prevent.ro',
            legal_representative_name: 'Ana Ionescu',
            legal_representative_role: 'Administrator',
            fire_safety_technician_name: null,
            fire_safety_technician_certificate: null,
            ssm_qualification_number: 'SSM-1',
            logo_path: null,
          },
        }),
      '/rest/v1/organizations': () =>
        Response.json({
          id: organizationId,
          legal_name: 'Prevent S.R.L.',
          cui: 'RO999999',
          trade_register_number: 'J40/9/2019',
          address_line: 'Str. Provider 1',
          locality: 'București',
          county: 'București',
          postal_code: '010002',
          phone: '0711111111',
          email: 'office@prevent.ro',
          legal_representative_name: 'Ana Ionescu',
          legal_representative_role: 'Administrator',
          fire_safety_technician_name: null,
          fire_safety_technician_certificate: null,
          ssm_qualification_number: 'SSM-1',
          logo_path: null,
        }),
      '/rest/v1/organization_members': () =>
        Response.json({ role: 'owner', created_at: '2026-01-01T00:00:00Z' }),
      '/rest/v1/profiles': () =>
        Response.json({ full_name: 'Ana Popescu', professional_title: 'Inspector SSM' }),
      '/rest/v1/client_workplaces': () => Response.json([]),
      '/rest/v1/job_positions': () => Response.json([]),
      '/rest/v1/job_position_risk_sheets': () => Response.json([]),
      '/rest/v1/employees': () => Response.json([]),
      '/rest/v1/client_responsible_persons': () => Response.json([]),
      '/rest/v1/risk_evaluations': () => Response.json([]),
      '/rest/v1/risk_zones': () => Response.json([]),
      '/rest/v1/client_participants': () => Response.json([]),
      '/rest/v1/participant_invitations': () => Response.json([]),
      '/rest/v1/document_generations': () => Response.json(null),
      '/rest/v1/document_revisions': () => Response.json([]),
      '/rest/v1/instruction_module_versions': () => Response.json([]),
      '/rest/v1/rpc/active_test_questions': () => Response.json([]),
      '/rest/v1/client_documents': () => Response.json(documents),
      '/rest/v1/documents_behind': () => Response.json(behind),
      '/rest/v1/rpc/start_client_document_job': rpcStart,
      '/rest/v1/client_document_jobs': (init) => {
        if ((init?.method ?? 'GET') === 'DELETE') return new Response(null, { status: 204 });
        return Response.json(jobRow);
      },
    });
  }

  it('orders own_instructions before training_themes, excludes hand-edited drafts, and queues only the first item', async () => {
    routeStart({
      documents: [
        // Deliberately reverse order from DB to verify pack-order sorting:
        documentRow({ id: docThemes, typeKey: 'training_themes', draftId: null }),
        documentRow({ id: docInstructions, typeKey: 'own_instructions', draftId: rev1 }),
        documentRow({
          id: docEdited,
          typeKey: 'prevention_plan',
          draftId: rev2,
          editedAt: '2026-12-20T09:00:00+00:00',
        }),
      ],
      behind: [
        { document_id: docThemes, behind_template: true, instruction_changes: [] },
        { document_id: docInstructions, behind_template: true, instruction_changes: [] },
        { document_id: docEdited, behind_template: true, instruction_changes: [] },
      ],
    });

    const response = await postStart({ set: 'occupational_safety', action: 'update' });

    expect(response.status).toBe(201);
    const rpcCall = callsTo('/rest/v1/rpc/start_client_document_job')[0]!.body as Record<
      string,
      unknown
    >;
    // own_instructions (3.1) MUST come before training_themes (4.1); edited draft excluded.
    expect(rpcCall.p_document_ids).toEqual([docInstructions, docThemes]);
    expect(sentMessages).toEqual([{ kind: 'client_bulk', jobId, documentId: docInstructions }]);
  });

  it('returns 409 nothing_to_update when only hand-edited drafts are behind', async () => {
    routeStart({
      documents: [
        documentRow({
          id: docEdited,
          typeKey: 'prevention_plan',
          draftId: rev2,
          editedAt: '2026-12-20T09:00:00+00:00',
        }),
      ],
      behind: [{ document_id: docEdited, behind_template: true, instruction_changes: [] }],
    });

    const response = await postStart({ set: 'occupational_safety', action: 'update' });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'nothing_to_update' });
  });

  it('returns 409 nothing_to_issue when all drafts are behind their template', async () => {
    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
      behind: [{ document_id: doc1, behind_template: true, instruction_changes: [] }],
    });

    const response = await postStart({ set: 'occupational_safety', action: 'issue' });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'nothing_to_issue' });
  });

  it('returns 409 document_job_running when another job is active (23505)', async () => {
    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
      rpcStart: () => Response.json({ code: '23505', message: 'duplicate' }, { status: 409 }),
    });

    const response = await postStart({ set: 'occupational_safety', action: 'issue' });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'document_job_running' });
  });

  it('deletes the job row and returns 503 if queuing the first item fails', async () => {
    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
    });
    queue.sendBatch.mockRejectedValueOnce(new Error('queue down'));

    const response = await postStart({ set: 'occupational_safety', action: 'issue' });

    expect(response.status).toBe(503);
    expect(callsTo('/rest/v1/client_document_jobs').some((call) => call.method === 'DELETE')).toBe(
      true
    );
  });
});
