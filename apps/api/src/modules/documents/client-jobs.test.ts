import { zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminClient } from '../../lib/admin-db';
import type { RegenerationMessage } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import type { FileStore } from '../../lib/files';
import type { PdfConverter } from '../../lib/pdf';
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
import {
  type ClientDocumentJobConsumerDeps,
  scheduledClientDocumentJobWatchdog,
} from './client-jobs';
import { EditedDraftConflictError, type regenerateDraft, writeGeneratedDraft } from './generate';
import { consumeRegenerationBatch, type QueueMessage } from './regeneration-queue';
import { DraftChangedConflictError, issueQueuedDocument, saveDraftFile } from './revisions';
import type { DocumentRow } from './rows';

const env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey });

const requesterId = testUser.id;
const adminUserId = 'a0000000-0000-4000-8000-000000000099';
const jobId = '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const clientId = 'c0000000-0000-4000-8000-000000000001';
const doc1 = 'd0000000-0000-4000-8000-000000000001';
const doc2 = 'd0000000-0000-4000-8000-000000000002';
const rev1 = 'r0000000-0000-4000-8000-000000000001';
const rev2 = 'r0000000-0000-4000-8000-000000000002';
const gen1 = 'g0000000-0000-4000-8000-000000000001';
const gen2 = 'g0000000-0000-4000-8000-000000000002';

const cleanDocx = zipSync({
  'word/document.xml': new TextEncoder().encode(
    '<w:document><w:body><w:p><w:t>Text complet</w:t></w:p></w:body></w:document>'
  ),
});

const claimedJobRow = (
  overrides: {
    outcome?: 'claimed' | 'held' | 'done';
    action?: 'update' | 'issue';
    requestedBy?: string | null;
    createdBy?: string | null;
    set?: 'occupational_safety' | 'fire_safety';
    leaseUntil?: string | null;
  } = {}
) => [
  {
    outcome: overrides.outcome ?? 'claimed',
    id: overrides.outcome === 'done' ? null : jobId,
    organization_id: overrides.outcome === 'done' ? null : organizationId,
    client_id: overrides.outcome === 'done' ? null : clientId,
    document_set: overrides.outcome === 'done' ? null : (overrides.set ?? 'occupational_safety'),
    action: overrides.outcome === 'done' ? null : (overrides.action ?? 'update'),
    requested_by:
      overrides.outcome === 'done'
        ? null
        : overrides.requestedBy === undefined
          ? requesterId
          : overrides.requestedBy,
    created_by:
      overrides.outcome === 'done'
        ? null
        : overrides.createdBy === undefined
          ? requesterId
          : overrides.createdBy,
    lease_until: overrides.leaseUntil ?? null,
  },
];

const queuedItem = (
  overrides: {
    documentId?: string;
    position?: number;
    expectedRevisionId?: string | null;
    expectedEditedAt?: string | null;
    expectedGenerationId?: string | null;
  } = {}
) => ({
  document_id: overrides.documentId ?? doc1,
  position: overrides.position ?? 1,
  expected_revision_id: overrides.expectedRevisionId ?? null,
  expected_edited_at: overrides.expectedEditedAt ?? null,
  expected_generation_id: overrides.expectedGenerationId ?? null,
});

const documentRow = (
  overrides: {
    id?: string;
    typeKey?: string;
    draftId?: string | null;
    draftStatus?: 'draft' | 'issued';
    editedAt?: string | null;
    generationId?: string | null;
  } = {}
) => ({
  id: overrides.id ?? doc1,
  organization_id: organizationId,
  client_id: clientId,
  type_key: overrides.typeKey ?? 'decision_first_aid',
  title: 'Decizia privind responsabilii cu primul ajutor',
  document_group: overrides.typeKey?.startsWith('fire_') ? 'fire_safety_set' : 'documentation_set',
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
            status: overrides.draftStatus ?? 'draft',
            docx_path: `${organizationId}/${clientId}/${overrides.id ?? doc1}/1.docx`,
            pdf_path: null,
            edited_at: overrides.editedAt ?? null,
            issued_at: overrides.draftStatus === 'issued' ? '2026-12-21T12:00:00+00:00' : null,
            created_at: '2026-12-01T10:00:00+00:00',
            generation_id: overrides.generationId === undefined ? gen1 : overrides.generationId,
            data_snapshot: null,
            document_generations: null,
            document_template_versions: null,
            document_signed_copies: null,
          },
        ],
});

const regenerate = vi.fn<typeof regenerateDraft>();
const issueQueued = vi.fn<typeof issueQueuedDocument>();
const sentMessages: Array<{ body: RegenerationMessage; delaySeconds?: number }> = [];
const queue = {
  sendBatch: vi.fn(
    async (messages: Iterable<{ body: RegenerationMessage; delaySeconds?: number }>) => {
      for (const msg of messages) sentMessages.push(msg);
    }
  ),
};

const makeMessage = (attempts = 1): QueueMessage => ({
  body: { kind: 'client_bulk', jobId },
  attempts,
  ack: vi.fn(),
  retry: vi.fn(),
});

const consume = (message: QueueMessage, overrides: Partial<ClientDocumentJobConsumerDeps> = {}) =>
  consumeRegenerationBatch({ messages: [message] }, env, regenerate, {
    regenerate,
    issueQueued,
    pdf: null,
    queue,
    holder: () => 'worker-1',
    ...overrides,
  });

const records = () =>
  callsTo('/rest/v1/rpc/record_client_document_job_item').map(
    (call) => call.body as Record<string, unknown>
  );

stubFetch();

beforeEach(() => {
  regenerate.mockReset();
  regenerate.mockResolvedValue({} as Awaited<ReturnType<typeof regenerateDraft>>);
  issueQueued.mockReset();
  issueQueued.mockResolvedValue(undefined);
  sentMessages.length = 0;
  queue.sendBatch.mockClear();
  queue.sendBatch.mockImplementation(async (messages) => {
    for (const msg of messages) sentMessages.push(msg);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const clientFixtureRow = {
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
};

function routeConsumer(
  handlers: {
    claim?: () => Response;
    items?: () => Response;
    document?: (url: string) => Response;
    behind?: () => Response;
    record?: () => Response;
    bumpAttempt?: () => Response;
    issueRpc?: () => Response;
    docxBytes?: Uint8Array;
  } = {}
) {
  routeUpstream({
    '/rest/v1/rpc/claim_client_document_job': () =>
      handlers.claim?.() ?? Response.json(claimedJobRow()),
    '/rest/v1/rpc/release_client_document_job': () => Response.json(null),
    '/rest/v1/rpc/bump_client_document_job_item_attempt': () =>
      handlers.bumpAttempt?.() ?? Response.json(1),
    '/rest/v1/rpc/record_client_document_job_item': () =>
      handlers.record?.() ?? Response.json(true),
    '/rest/v1/rpc/issue_client_document_revision': () =>
      handlers.issueRpc?.() ?? Response.json(null),
    '/rest/v1/client_document_job_items': () => handlers.items?.() ?? Response.json([queuedItem()]),
    '/rest/v1/client_documents': (call) =>
      handlers.document?.(call.url.toString()) ?? Response.json(documentRow()),
    '/rest/v1/documents_behind': () => handlers.behind?.() ?? Response.json([]),
    '/storage/v1/object/sign/documents/*': (call) =>
      call.method === 'POST'
        ? Response.json({ signedURL: '/object/sign/documents/test.docx?token=t' })
        : new Response(Buffer.from(handlers.docxBytes ?? cleanDocx), { status: 200 }),
    '/rest/v1/clients': () => Response.json(clientFixtureRow),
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
  it('claims a lease, updates multiple queued items with skipIfEdited, and releases the lease', async () => {
    routeConsumer({
      items: () =>
        Response.json([
          queuedItem({ documentId: doc1, position: 1 }),
          queuedItem({ documentId: doc2, position: 2 }),
        ]),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(regenerate).toHaveBeenCalledTimes(2);
    const [, , actor, firstDocId, req, options] = regenerate.mock.calls[0]!;
    expect(actor).toEqual({ userId: requesterId, organizationId, createdBy: requesterId });
    expect(firstDocId).toBe(doc1);
    expect(req).toEqual({});
    expect(options).toEqual({ skipIfEdited: true });
    expect(records()).toEqual([
      { p_job_id: jobId, p_document_id: doc1, p_status: 'done', p_reason: null, p_detail: null },
      { p_job_id: jobId, p_document_id: doc2, p_status: 'done', p_reason: null, p_detail: null },
    ]);
    expect(callsTo('/rest/v1/rpc/release_client_document_job')).toHaveLength(1);
    expect(sentMessages).toEqual([]);
    expect(delivered.ack).toHaveBeenCalledOnce();
    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${testSecretKey}`);
    }
  });

  it('stops after the budget expires, releases the lease, and re-enqueues the job', async () => {
    routeConsumer({
      items: () =>
        Response.json([
          queuedItem({ documentId: doc1, position: 1 }),
          queuedItem({ documentId: doc2, position: 2 }),
        ]),
    });
    const delivered = makeMessage();
    await consume(delivered, { budgetMs: 0 });

    expect(regenerate).toHaveBeenCalledTimes(1);
    expect(records()).toHaveLength(1);
    expect(callsTo('/rest/v1/rpc/release_client_document_job')).toHaveLength(1);
    expect(sentMessages).toEqual([{ body: { kind: 'client_bulk', jobId } }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('retries with remaining lease delay when held, and re-enqueues a fresh delayed message on delivery 4', async () => {
    const leaseUntil = new Date(Date.now() + 60_000).toISOString();
    routeConsumer({ claim: () => Response.json(claimedJobRow({ outcome: 'held', leaseUntil })) });
    const first = makeMessage(1);
    await consume(first);

    expect(regenerate).not.toHaveBeenCalled();
    expect(first.retry).toHaveBeenCalledOnce();
    const retryOpts = (first.retry as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
      delaySeconds?: number;
    };
    expect(retryOpts.delaySeconds).toBeGreaterThanOrEqual(55);
    expect(first.ack).not.toHaveBeenCalled();

    const fourth = makeMessage(4);
    await consume(fourth);
    expect(fourth.ack).toHaveBeenCalledOnce();
    expect(fourth.retry).not.toHaveBeenCalled();
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]).toMatchObject({ body: { kind: 'client_bulk', jobId } });
    expect(sentMessages[0]!.delaySeconds).toBeGreaterThanOrEqual(55);
  });

  it('acks quietly when claim reports done (finished or expired)', async () => {
    routeConsumer({ claim: () => Response.json(claimedJobRow({ outcome: 'done' })) });
    const delivered = makeMessage();
    await consume(delivered);

    expect(regenerate).not.toHaveBeenCalled();
    expect(callsTo('/rest/v1/rpc/release_client_document_job')).toHaveLength(0);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('skips a draft edited concurrently when regenerateDraft throws EditedDraftConflictError', async () => {
    routeConsumer({
      items: () =>
        Response.json([
          queuedItem({ documentId: doc1, position: 1 }),
          queuedItem({ documentId: doc2, position: 2 }),
        ]),
    });
    regenerate.mockRejectedValueOnce(new EditedDraftConflictError());
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'edited_draft' },
      { p_document_id: doc2, p_status: 'done', p_reason: null },
    ]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('fails an update item on missing_document_data with missing codes and continues', async () => {
    routeConsumer({
      items: () =>
        Response.json([
          queuedItem({ documentId: doc1, position: 1 }),
          queuedItem({ documentId: doc2, position: 2 }),
        ]),
    });
    regenerate.mockRejectedValueOnce(
      new ApiError('conflict', 'Missing data', undefined, 'missing_document_data', [
        'client.trainingSchedule',
      ])
    );
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toMatchObject([
      {
        p_document_id: doc1,
        p_status: 'failed',
        p_reason: 'missing_data',
        p_missing: ['client.trainingSchedule'],
      },
      { p_document_id: doc2, p_status: 'done', p_reason: null },
    ]);
  });

  it('issues through real issueQueuedDocument with service-role RPC and impersonation audit attribution', async () => {
    routeConsumer({
      claim: () =>
        Response.json(
          claimedJobRow({ action: 'issue', requestedBy: requesterId, createdBy: adminUserId })
        ),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
    });
    const delivered = makeMessage();
    await consume(delivered, { issueQueued: issueQueuedDocument });

    const issueCalls = callsTo('/rest/v1/rpc/issue_client_document_revision');
    expect(issueCalls).toHaveLength(1);
    expect(issueCalls[0]!.body).toMatchObject({
      p_organization_id: organizationId,
      p_revision_id: rev1,
      p_issued_by: adminUserId,
      p_expected_edited_at: null,
      p_expected_generation_id: gen1,
      p_check_expected: true,
    });
    const issueCallRaw = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('/rest/v1/rpc/issue_client_document_revision')
    );
    const issueHeaders = new Headers(issueCallRaw?.[1]?.headers);
    expect(issueHeaders.get('x-audit-actor')).toBe(adminUserId);
    expect(issueHeaders.get('x-audit-aal')).toBe('aal2');
    expect(records()).toMatchObject([{ p_document_id: doc1, p_status: 'done', p_reason: null }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('skips when issue_client_document_revision raises DOC03 after an in-place edit', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
      issueRpc: () => Response.json({ code: 'DOC03', message: 'changed' }, { status: 400 }),
    });
    const delivered = makeMessage();
    await consume(delivered, { issueQueued: issueQueuedDocument });

    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('writes queued PDF to a unique path and cleans it up if DOC02 is returned on a losing race', async () => {
    const writtenPaths: string[] = [];
    const removedPaths: string[] = [];
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
      issueRpc: () => Response.json({ code: 'DOC02', message: 'already issued' }, { status: 400 }),
    });
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (
        url.pathname.startsWith('/storage/v1/object/documents/') &&
        (init?.method === 'POST' || init?.method === 'PUT')
      ) {
        writtenPaths.push(url.pathname.replace('/storage/v1/object/documents/', ''));
        return Response.json({ Key: url.pathname });
      }
      if (url.pathname === '/storage/v1/object/documents' && init?.method === 'DELETE') {
        const body = JSON.parse(String(init.body)) as { prefixes?: string[] };
        removedPaths.push(...(body.prefixes ?? []));
        return Response.json([]);
      }
      return baseImpl(input, init);
    });
    const fakePdf = {
      convertDocuments: vi.fn(async () => new Uint8Array([37, 80, 68, 70, 45])),
    } as unknown as PdfConverter;
    const delivered = makeMessage();
    await consume(delivered, { issueQueued: issueQueuedDocument, pdf: fakePdf });

    expect(writtenPaths).toHaveLength(1);
    expect(writtenPaths[0]).not.toBe(`${organizationId}/${clientId}/${doc1}/1.pdf`);
    expect(writtenPaths[0]).toMatch(
      new RegExp(`^${organizationId}/${clientId}/${doc1}/1-.+\\.pdf$`)
    );
    expect(removedPaths).toEqual(writtenPaths);
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
  });

  it('keeps staged PDF intact when issue_client_document_revision fails with an ambiguous transport error', async () => {
    const writtenPaths: string[] = [];
    const removedPaths: string[] = [];
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
    });
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/rest/v1/rpc/issue_client_document_revision') {
        throw new TypeError('network reset after commit');
      }
      if (
        url.pathname.startsWith('/storage/v1/object/documents/') &&
        (init?.method === 'POST' || init?.method === 'PUT')
      ) {
        writtenPaths.push(url.pathname.replace('/storage/v1/object/documents/', ''));
        return Response.json({ Key: url.pathname });
      }
      if (url.pathname === '/storage/v1/object/documents' && init?.method === 'DELETE') {
        const body = JSON.parse(String(init.body)) as { prefixes?: string[] };
        removedPaths.push(...(body.prefixes ?? []));
        return Response.json([]);
      }
      return baseImpl(input, init);
    });
    const fakePdf = {
      convertDocuments: vi.fn(async () => new Uint8Array([37, 80, 68, 70, 45])),
    } as unknown as PdfConverter;
    const delivered = makeMessage(1);
    await consume(delivered, { issueQueued: issueQueuedDocument, pdf: fakePdf });

    expect(writtenPaths).toHaveLength(1);
    expect(removedPaths).toEqual([]);
    expect(delivered.retry).toHaveBeenCalledOnce();
  });

  it('never issues a replacement draft when expected_revision_id is null', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () => Response.json([queuedItem({ documentId: doc1, expectedRevisionId: null })]),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(issueQueued).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
  });

  it('skips before issuing when generation_id changed in place', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
      document: () => Response.json(documentRow({ draftId: rev1, generationId: gen2 })),
    });
    const delivered = makeMessage();
    await consume(delivered);

    expect(issueQueued).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
  });

  it('records done on retry when expected_revision_id was already issued before recording', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            expectedRevisionId: rev1,
            expectedEditedAt: null,
            expectedGenerationId: gen1,
          }),
        ]),
      document: () => Response.json(documentRow({ draftId: rev1, draftStatus: 'issued' })),
    });
    const delivered = makeMessage(2);
    await consume(delivered);

    expect(issueQueued).not.toHaveBeenCalled();
    expect(records()).toMatchObject([{ p_document_id: doc1, p_status: 'done', p_reason: null }]);
    expect(delivered.ack).toHaveBeenCalledOnce();
  });

  it('skips unfilled_text and maps annex_not_in_library to failed/stale_draft', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            position: 1,
            expectedRevisionId: rev1,
            expectedGenerationId: gen1,
          }),
          queuedItem({
            documentId: doc2,
            position: 2,
            expectedRevisionId: rev2,
            expectedGenerationId: gen1,
          }),
        ]),
      document: (url) =>
        Response.json(
          url.includes(doc2)
            ? documentRow({ id: doc2, draftId: rev2 })
            : documentRow({ id: doc1, draftId: rev1 })
        ),
    });
    issueQueued
      .mockRejectedValueOnce(ApiError.conflict('unfilled_text', 'DE COMPLETAT'))
      .mockRejectedValueOnce(ApiError.conflict('annex_not_in_library', 'Missing annex'));
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'unfilled_text' },
      { p_document_id: doc2, p_status: 'failed', p_reason: 'stale_draft' },
    ]);
  });

  it('skips when DraftChangedConflictError is thrown during issuance', async () => {
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({ documentId: doc1, expectedRevisionId: rev1, expectedGenerationId: gen1 }),
        ]),
    });
    issueQueued.mockRejectedValueOnce(new DraftChangedConflictError());
    const delivered = makeMessage();
    await consume(delivered);

    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'skipped', p_reason: 'no_draft' },
    ]);
  });

  it('retries transient pdf_unavailable until attempt 4 and then records failure and continues', async () => {
    let attempts = 0;
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            position: 1,
            expectedRevisionId: rev1,
            expectedGenerationId: gen1,
          }),
          queuedItem({
            documentId: doc2,
            position: 2,
            expectedRevisionId: rev2,
            expectedGenerationId: gen1,
          }),
        ]),
      document: (url) =>
        Response.json(
          url.includes(doc2)
            ? documentRow({ id: doc2, draftId: rev2 })
            : documentRow({ id: doc1, draftId: rev1 })
        ),
      bumpAttempt: () => {
        attempts += 1;
        return Response.json(attempts);
      },
    });
    issueQueued.mockRejectedValueOnce(
      new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
    );
    const first = makeMessage(1);
    await consume(first);
    expect(first.retry).toHaveBeenCalledOnce();
    expect(records()).toEqual([]);

    attempts = 3;
    issueQueued
      .mockRejectedValueOnce(
        new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
      )
      .mockResolvedValueOnce(undefined);
    const fourth = makeMessage(4);
    await consume(fourth);
    expect(fourth.ack).toHaveBeenCalledOnce();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'failed', p_reason: 'pdf_unavailable' },
      { p_document_id: doc2, p_status: 'done', p_reason: null },
    ]);
  });

  it('re-enqueues a fresh delayed message when item 2 hits a transient error on delivery 4 after item 1 exhausts retries', async () => {
    let doc1Attempts = 3;
    let doc2Attempts = 0;
    routeConsumer({
      claim: () => Response.json(claimedJobRow({ action: 'issue' })),
      items: () =>
        Response.json([
          queuedItem({
            documentId: doc1,
            position: 1,
            expectedRevisionId: rev1,
            expectedGenerationId: gen1,
          }),
          queuedItem({
            documentId: doc2,
            position: 2,
            expectedRevisionId: rev2,
            expectedGenerationId: gen1,
          }),
        ]),
      document: (url) =>
        Response.json(
          url.includes(doc2)
            ? documentRow({ id: doc2, draftId: rev2 })
            : documentRow({ id: doc1, draftId: rev1 })
        ),
      bumpAttempt: () => {
        if (doc1Attempts < 4) {
          doc1Attempts += 1;
          return Response.json(doc1Attempts);
        }
        doc2Attempts += 1;
        return Response.json(doc2Attempts);
      },
    });
    issueQueued
      .mockRejectedValueOnce(
        new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
      )
      .mockRejectedValueOnce(
        new ApiError('service_unavailable', 'PDF failed', undefined, 'pdf_unavailable')
      );
    const fourth = makeMessage(4);
    await consume(fourth);

    expect(fourth.ack).toHaveBeenCalledOnce();
    expect(fourth.retry).not.toHaveBeenCalled();
    expect(records()).toMatchObject([
      { p_document_id: doc1, p_status: 'failed', p_reason: 'pdf_unavailable' },
    ]);
    expect(sentMessages).toEqual([{ body: { kind: 'client_bulk', jobId }, delaySeconds: 30 }]);
  });

  it('watchdog expires stale jobs and re-enqueues unfinished jobs with lapsed leases', async () => {
    routeUpstream({
      '/rest/v1/rpc/expire_stale_client_document_jobs': () => Response.json(1),
      '/rest/v1/client_document_jobs': () =>
        Response.json([{ id: jobId, lease_until: '2026-12-21T10:00:00Z' }]),
    });
    await scheduledClientDocumentJobWatchdog(
      testEnv({ SUPABASE_SECRET_KEY: testSecretKey, REGENERATION_QUEUE: queue })
    );

    expect(callsTo('/rest/v1/rpc/expire_stale_client_document_jobs')).toHaveLength(1);
    expect(sentMessages).toEqual([{ body: { kind: 'client_bulk', jobId } }]);
  });
});

describe('writeGeneratedDraft with skipIfEdited', () => {
  const actor = { userId: requesterId, organizationId, createdBy: requesterId };
  const doc = documentRow({ id: doc1, draftId: rev1 }) as unknown as DocumentRow;
  const generated = {
    templateVersionId: 't0000000-0000-4000-8000-000000000001',
    generationId: gen2,
    bytes: cleanDocx,
    snapshot: { a: 'NEW' },
  };

  it('leaves document_revisions untouched if uploading the new draft file fails', async () => {
    routeUpstream({
      '/rest/v1/document_revisions': () =>
        Response.json({
          edited_at: null,
          docx_path: `${organizationId}/${clientId}/${doc1}/1.docx`,
        }),
    });
    const files = {
      writeDocument: vi.fn(async () => {
        throw new ApiError('service_unavailable', 'Storage down');
      }),
      removeDocument: vi.fn(async () => undefined),
    } as unknown as FileStore;

    await expect(
      writeGeneratedDraft(adminClient(env), files, actor, doc, generated, { skipIfEdited: true })
    ).rejects.toThrow('Storage down');
    expect(callsTo('/rest/v1/document_revisions', 'PATCH')).toHaveLength(0);
  });

  it('deletes the staged file and throws EditedDraftConflictError if an edit wins before the conditional update', async () => {
    routeUpstream({
      '/rest/v1/document_revisions': (call) => {
        if (call.method === 'PATCH') return Response.json(null);
        return Response.json({
          edited_at: null,
          docx_path: `${organizationId}/${clientId}/${doc1}/1.docx`,
        });
      },
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await expect(
      writeGeneratedDraft(adminClient(env), files, actor, doc, generated, { skipIfEdited: true })
    ).rejects.toBeInstanceOf(EditedDraftConflictError);
    expect(written).toHaveLength(1);
    expect(written[0]).not.toBe(`${organizationId}/${clientId}/${doc1}/1.docx`);
    expect(removed).toEqual(written);
  });

  it('atomically swaps docx_path to the fresh upload and removes the replaced file', async () => {
    const oldPath = `${organizationId}/${clientId}/${doc1}/1.docx`;
    routeUpstream({
      '/rest/v1/document_revisions': (call) => {
        if (call.method === 'PATCH') return Response.json({ id: rev1 });
        return Response.json({ edited_at: null, docx_path: oldPath });
      },
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await writeGeneratedDraft(adminClient(env), files, actor, doc, generated, {
      skipIfEdited: true,
    });

    expect(written).toHaveLength(1);
    const patch = callsTo('/rest/v1/document_revisions', 'PATCH')[0]!;
    expect(patch.body).toMatchObject({ docx_path: written[0], data_snapshot: { a: 'NEW' } });
    expect(removed).toEqual([oldPath]);
  });

  it('keeps staged file intact when document_revisions PATCH fails with an ambiguous transport error', async () => {
    const oldPath = `${organizationId}/${clientId}/${doc1}/1.docx`;
    routeUpstream({
      '/rest/v1/document_revisions': (call) => {
        if (call.method === 'PATCH') throw new TypeError('connection dropped');
        return Response.json({ edited_at: null, docx_path: oldPath });
      },
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await expect(
      writeGeneratedDraft(adminClient(env), files, actor, doc, generated, { skipIfEdited: true })
    ).rejects.toThrow();
    expect(written).toHaveLength(1);
    expect(removed).toEqual([]);
  });

  it('saveDraftFile stages edits to a unique path without overwriting the live draft path on conflict', async () => {
    const oldPath = `${organizationId}/${clientId}/${doc1}/1.docx`;
    routeConsumer({
      document: () => Response.json(documentRow({ id: doc1, draftId: rev1 })),
    });
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/rest/v1/document_revisions' && init?.method === 'PATCH') {
        return Response.json(null);
      }
      return baseImpl(input, init);
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await expect(saveDraftFile(adminClient(env), files, actor, doc1, cleanDocx)).rejects.toThrow(
      'Ciorna a fost actualizată între timp'
    );
    expect(written).toHaveLength(1);
    expect(written[0]).not.toBe(oldPath);
    expect(removed).toEqual(written);
  });

  it('saveDraftFile keeps staged file intact on an ambiguous transport error', async () => {
    routeConsumer({
      document: () => Response.json(documentRow({ id: doc1, draftId: rev1 })),
    });
    const baseImpl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/rest/v1/document_revisions' && init?.method === 'PATCH') {
        throw new TypeError('connection dropped after commit');
      }
      return baseImpl(input, init);
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await expect(saveDraftFile(adminClient(env), files, actor, doc1, cleanDocx)).rejects.toThrow();
    expect(written).toHaveLength(1);
    expect(removed).toEqual([]);
  });

  it('writeGeneratedDraft without skipIfEdited removes only newPath and never deletes oldPath when update matches 0 rows', async () => {
    const oldPath = `${organizationId}/${clientId}/${doc1}/1.docx`;
    routeUpstream({
      '/rest/v1/document_revisions': () => Response.json(null),
    });
    const written: string[] = [];
    const removed: string[] = [];
    const files = {
      writeDocument: vi.fn(async (path: string) => {
        written.push(path);
      }),
      removeDocument: vi.fn(async (path: string) => {
        removed.push(path);
      }),
    } as unknown as FileStore;

    await expect(
      writeGeneratedDraft(adminClient(env), files, actor, doc, generated)
    ).rejects.toThrow('Ciorna s-a schimbat între timp');
    expect(written).toHaveLength(1);
    expect(removed).toEqual(written);
    expect(removed).not.toContain(oldPath);
  });
});

describe('client bulk document HTTP routes', () => {
  const docThemes = 'd0000000-0000-4000-8000-000000000010';
  const docInstructions = 'd0000000-0000-4000-8000-000000000011';
  const docEdited = 'd0000000-0000-4000-8000-000000000012';
  const docFireAnnual = 'd0000000-0000-4000-8000-000000000013';
  const docFireDecision = 'd0000000-0000-4000-8000-000000000014';

  const authedRequest = (path: string, init: RequestInit = {}) =>
    apiRequest(
      path,
      {
        ...init,
        headers: {
          Authorization: `Bearer ${testAccessToken}`,
          'Content-Type': 'application/json',
          ...(init.headers as Record<string, string> | undefined),
        },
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
        created_by: requesterId,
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
      '/rest/v1/clients': () => Response.json(clientFixtureRow),
      '/rest/v1/organizations': () => Response.json(clientFixtureRow.organizations),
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
      '/rest/v1/client_fire_safety': () => Response.json(null),
      '/rest/v1/fire_equipment': () => Response.json([]),
      '/rest/v1/fire_installations': () => Response.json([]),
      '/rest/v1/fire_substances': () => Response.json([]),
      '/rest/v1/fire_maintenance_items': () => Response.json([]),
      '/rest/v1/fire_buildings': () => Response.json([]),
      '/rest/v1/training_records': () => Response.json([]),
      '/rest/v1/test_results': () => Response.json([]),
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

  it('orders own_instructions before training_themes, pulls clean themes in, excludes edited drafts, and queues jobId', async () => {
    routeStart({
      documents: [
        documentRow({ id: docThemes, typeKey: 'training_themes', draftId: rev2 }),
        documentRow({ id: docInstructions, typeKey: 'own_instructions', draftId: rev1 }),
        documentRow({
          id: docEdited,
          typeKey: 'prevention_plan',
          draftId: rev2,
          editedAt: '2026-12-20T09:00:00+00:00',
        }),
      ],
      behind: [
        { document_id: docInstructions, behind_template: true, instruction_changes: [] },
        { document_id: docEdited, behind_template: true, instruction_changes: [] },
      ],
    });

    const response = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'occupational_safety', action: 'update' }),
    });

    expect(response.status).toBe(201);
    const rpcCall = callsTo('/rest/v1/rpc/start_client_document_job')[0]!.body as Record<
      string,
      unknown
    >;
    expect(rpcCall.p_document_ids).toEqual([docInstructions, docThemes]);
    expect(rpcCall.p_created_by).toBe(requesterId);
    expect(sentMessages).toEqual([{ body: { kind: 'client_bulk', jobId } }]);
  });

  it('defers fire_annual_report when other SU drafts are issued and allows it once it is alone', async () => {
    routeStart({
      documents: [
        {
          ...documentRow({ id: docFireAnnual, typeKey: 'fire_annual_report', draftId: rev1 }),
          period: 20262,
        },
        documentRow({ id: docFireDecision, typeKey: 'fire_decision_organization', draftId: rev2 }),
      ],
    });

    const first = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'fire_safety', action: 'issue' }),
    });
    expect(first.status).toBe(201);
    expect(
      (callsTo('/rest/v1/rpc/start_client_document_job')[0]!.body as Record<string, unknown>)
        .p_document_ids
    ).toEqual([docFireDecision]);

    routeStart({
      documents: [
        {
          ...documentRow({ id: docFireAnnual, typeKey: 'fire_annual_report', draftId: rev1 }),
          period: 20262,
        },
      ],
    });
    const alone = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'fire_safety', action: 'issue' }),
    });
    expect(alone.status).toBe(201);
    expect(
      (callsTo('/rest/v1/rpc/start_client_document_job').at(-1)!.body as Record<string, unknown>)
        .p_document_ids
    ).toEqual([docFireAnnual]);
  });

  it('returns 409 nothing_to_update, nothing_to_issue, and document_job_running', async () => {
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
    const noUpdate = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'occupational_safety', action: 'update' }),
    });
    expect(noUpdate.status).toBe(409);
    expect(await noUpdate.json()).toMatchObject({ reason: 'nothing_to_update' });

    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
      behind: [{ document_id: doc1, behind_template: true, instruction_changes: [] }],
    });
    const noIssue = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'occupational_safety', action: 'issue' }),
    });
    expect(noIssue.status).toBe(409);
    expect(await noIssue.json()).toMatchObject({ reason: 'nothing_to_issue' });

    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
      rpcStart: () => Response.json({ code: '23505', message: 'duplicate' }, { status: 409 }),
    });
    const running = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'occupational_safety', action: 'issue' }),
    });
    expect(running.status).toBe(409);
    expect(await running.json()).toMatchObject({ reason: 'document_job_running' });
  });

  it('deletes the job row and returns 503 if queuing fails', async () => {
    routeStart({
      documents: [documentRow({ id: doc1, typeKey: 'decision_first_aid', draftId: rev1 })],
    });
    queue.sendBatch.mockRejectedValueOnce(new Error('queue down'));

    const response = await authedRequest(`/clients/${clientId}/documents/jobs`, {
      method: 'POST',
      body: JSON.stringify({ set: 'occupational_safety', action: 'issue' }),
    });

    expect(response.status).toBe(503);
    expect(callsTo('/rest/v1/client_document_jobs').some((call) => call.method === 'DELETE')).toBe(
      true
    );
  });

  it('synthesizes expiry when reading an unfinished job older than one hour', async () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    routeStart({
      documents: [],
      jobRow: {
        id: jobId,
        client_id: clientId,
        document_set: 'occupational_safety',
        action: 'issue',
        section_id: null,
        requested_by: requesterId,
        requested_at: twoHoursAgo,
        finished_at: null,
        total_count: 2,
        done_count: 1,
        skipped_count: 0,
        failed_count: 0,
        client_document_job_items: [
          {
            document_id: doc1,
            position: 1,
            type_key: 'decision_first_aid',
            title: 'Decizia 1',
            status: 'done',
            reason: null,
            detail: null,
            missing: null,
          },
          {
            document_id: doc2,
            position: 2,
            type_key: 'prevention_plan',
            title: 'Planul de prevenire',
            status: 'queued',
            reason: null,
            detail: null,
            missing: null,
          },
        ],
      },
    });

    const response = await authedRequest(`/clients/${clientId}/documents/jobs/${jobId}`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      job: { finishedAt: string | null; failed: number; items: Array<{ status: string }> };
    };
    expect(body.job.finishedAt).not.toBeNull();
    expect(body.job.failed).toBe(1);
    expect(body.job.items[1]?.status).toBe('failed');
  });
});
