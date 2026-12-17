import {
  apiErrorResponseSchema,
  contractReturnResponseSchema,
  documentDownloadResponseSchema,
  type MailService,
} from '@ssm-usor/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sha256 } from '../../lib/hash';
import { hashToken } from '../../lib/tokens';
import { apiRequest } from '../../test/request';
import {
  callsTo,
  fetchMock,
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  upstreamCalls,
} from '../../test/upstream';

const sendSignedCopyReceived = vi.fn<MailService['sendSignedCopyReceived']>();
const mail = { sendSignedCopyReceived } as unknown as MailService;

const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  APP_ORIGIN: 'https://app.ssmusor.ro',
  MAIL: mail,
});

const token = 'a-token-of-a-reasonable-length-1234567890';
const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const documentId = 'c2a5b1d0-2b7e-4d3f-9a1c-5e6f7a8b9c0d';
const revisionId = 'e7d6c5b4-a3f2-4e1d-8c9b-0a1b2c3d4e5f';
const ownerId = '0f7c8d96-479c-47b3-b49e-01f4555a0221';
const docxPath = `${organizationId}/${clientId}/${documentId}/1.docx`;

const publication = '/rest/v1/rpc/publish_document_signed_copy';
const sendRow = {
  id: 'f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b',
  document_id: documentId,
  revision_id: revisionId,
  organization_id: organizationId,
  sent_by: ownerId,
  return_expires_at: '2099-01-01T00:00:00+00:00',
  return_uploads: 0,
};
const revisionRow = {
  id: revisionId,
  revision: 1,
  status: 'issued',
  docx_path: docxPath,
  pdf_path: docxPath.replace(/\.docx$/, '.pdf'),
  document_signed_copies: null as null | Record<string, unknown>,
};

type Handler = (init: RequestInit | undefined, url: URL) => Response | undefined;
type Upstream = 'sends' | 'revision' | 'copies' | 'upload' | 'sign';

function mockUpstream(
  handlers: Partial<Record<Upstream, Handler>> & { stage?: 'lead' | 'client' } = {}
) {
  routeUpstream({
    '/storage/v1/object/sign/documents/*': ({ init, url }) =>
      handlers.sign?.(init, url) ??
      Response.json({ signedURL: `${url.pathname.slice('/storage/v1'.length)}?token=t` }),
    '/storage/v1/object/documents*': ({ init, url }) =>
      handlers.upload?.(init, url) ?? Response.json({ Id: 'object-id', Key: 'documents/x' }),
    '/auth/v1/admin/users/*': () => Response.json({ id: ownerId, email: 'olga@safety.example' }),
    '/rest/v1/service_contract_sends': ({ init, url, method }) =>
      handlers.sends?.(init, url) ??
      (method === 'PATCH' ? Response.json({ return_uploads: 1 }) : Response.json(sendRow)),
    '/rest/v1/document_revisions': ({ init, url }) =>
      handlers.revision?.(init, url) ?? Response.json(revisionRow),
    '/rest/v1/client_documents': () =>
      Response.json({ id: documentId, client_id: clientId, title: 'Contract' }),
    '/rest/v1/organizations': () =>
      Response.json({ name: 'Safety', legal_name: 'S.C. SAFETY S.R.L.' }),
    '/rest/v1/clients': () =>
      Response.json({
        id: clientId,
        legal_name: 'S.C. VELOCITA URBANA S.R.L.',
        stage: handlers.stage ?? 'lead',
        archived_at: null,
      }),
    '/rest/v1/service_contracts': () =>
      Response.json({ contract_number: 51, contract_date: '2026-02-15' }),
    [publication]: ({ init, url }) =>
      handlers.copies?.(init, url) ??
      Response.json({
        backup_version_id: null,
        remove_path: null,
        uploaded_at: '2026-09-22T09:00:00+00:00',
      }),
  });
}

const storedFiles = () =>
  upstreamCalls().filter(
    ({ method, url }) =>
      method === 'POST' && url.pathname.startsWith('/storage/v1/object/documents')
  );

const post = (path: string, body: unknown) =>
  apiRequest(path, { method: 'POST', body, token: null }, env);

const pdf = new Uint8Array([...new TextEncoder().encode('%PDF-1.7 semnat'), 1, 2, 3]);
const upload = (bytes: Uint8Array = pdf, withToken = token, bindings = env) => {
  const form = new FormData();
  form.append('token', withToken);
  form.append(
    'file',
    new File([new Uint8Array(bytes)], 'contract semnat.pdf', { type: 'application/pdf' })
  );
  return apiRequest(
    '/contract-returns/upload',
    { method: 'POST', body: form, token: null },
    bindings
  );
};

stubFetch();

beforeEach(() => {
  sendSignedCopyReceived.mockResolvedValue({ id: 'msg_1' });
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('the return link', () => {
  it('describes the contract behind a token, by the hash of the token', async () => {
    mockUpstream();
    const response = await post('/contract-returns/lookup', { token });
    expect(response.status).toBe(200);
    expect(contractReturnResponseSchema.parse(await response.json())).toEqual({
      status: 'open',
      organizationName: 'S.C. SAFETY S.R.L.',
      clientName: 'S.C. VELOCITA URBANA S.R.L.',
      contractNumber: 51,
      contractDate: '2026-02-15',
      revision: 1,
      contactEmail: 'olga@safety.example',
      receivedAt: null,
    });
    const [lookup] = callsTo('/rest/v1/service_contract_sends', 'GET');
    expect(lookup!.url.searchParams.get('token_hash')).toBe(`eq.${await hashToken(token)}`);
    expect(String(lookup!.url)).not.toContain(token);
    expect(
      callsTo('/rest/v1/client_documents')[0]!.url.searchParams.get('work_accident_case_id')
    ).toBe('is.null');
  });

  it('is unknown for a token no send has', async () => {
    mockUpstream({ sends: () => Response.json(null) });
    expect((await post('/contract-returns/lookup', { token })).status).toBe(404);
  });

  it('says when the copy is received, confirmed, superseded or the link expired', async () => {
    const statusFor = async (
      copy: Record<string, unknown> | null,
      revision: Partial<typeof revisionRow> = {},
      send: Partial<typeof sendRow> = {}
    ) => {
      mockUpstream({
        revision: () =>
          Response.json({ ...revisionRow, ...revision, document_signed_copies: copy }),
        sends: (init) =>
          init?.method === 'PATCH'
            ? new Response(null, { status: 204 })
            : Response.json({ ...sendRow, ...send }),
      });
      const response = await post('/contract-returns/lookup', { token });
      return contractReturnResponseSchema.parse(await response.json());
    };
    const received = {
      source: 'client',
      confirmed_at: null,
      uploaded_at: '2026-09-22T09:00:00+00:00',
    };
    expect(await statusFor(received)).toMatchObject({
      status: 'received',
      receivedAt: '2026-09-22T09:00:00+00:00',
    });
    expect(
      await statusFor({ ...received, confirmed_at: '2026-09-23T09:00:00+00:00' })
    ).toMatchObject({ status: 'confirmed', receivedAt: null });
    expect(await statusFor(null, { status: 'superseded' })).toMatchObject({ status: 'superseded' });
    expect(
      await statusFor(null, {}, { return_expires_at: '2020-01-01T00:00:00+00:00' })
    ).toMatchObject({ status: 'expired' });
  });

  it('links to the PDF that was sent while the link is open', async () => {
    mockUpstream();
    const response = await post('/contract-returns/download', { token });
    expect(response.status).toBe(200);
    const link = documentDownloadResponseSchema.parse(await response.json());
    expect(link.fileName).toBe('Contract nr. 51 din 15.02.2026.pdf');
    expect(link.url).toContain(`/object/sign/documents/${revisionRow.pdf_path}`);
  });

  it('refuses the PDF and the upload once a copy is confirmed', async () => {
    mockUpstream({
      revision: () =>
        Response.json({
          ...revisionRow,
          document_signed_copies: { source: 'owner', confirmed_at: 'x', uploaded_at: 'x' },
        }),
    });
    const download = await post('/contract-returns/download', { token });
    expect(download.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await download.json()).reason).toBe('return_link_closed');
    const uploaded = await upload();
    expect(uploaded.status).toBe(409);
    expect(callsTo(publication, 'POST')).toHaveLength(0);
    expect(storedFiles()).toHaveLength(0);
  });

  it('keeps what comes back as a received copy, stores the file, and tells the owner', async () => {
    mockUpstream();
    const response = await upload();
    expect(response.status).toBe(200);
    expect(contractReturnResponseSchema.parse(await response.json())).toMatchObject({
      status: 'received',
      receivedAt: expect.any(String),
    });

    const [stored] = storedFiles();
    const path = stored!.url.pathname.split('/documents/')[1];
    expect(path).toMatch(/\/1-[0-9a-f]{32}\.signed\.pdf$/);
    expect(stored!.headers.get('x-upsert')).toBe('false');
    expect(stored!.secret).toBe(true);
    expect(callsTo(publication)[0]!.body).toEqual({
      p_revision_id: revisionId,
      p_send_id: sendRow.id,
      p_token_hash: await hashToken(token),
      p_attempt: 1,
      p_expected_count: 0,
      p_expected_confirmed: false,
      p_file: { path, id: 'object-id', size: pdf.length, sha256: await sha256(pdf) },
    });
    const [counted] = callsTo('/rest/v1/service_contract_sends', 'PATCH');
    expect(counted!.body).toEqual({ return_uploads: 1 });
    expect(counted!.url.searchParams.get('token_hash')).toBe(`eq.${await hashToken(token)}`);
    expect(counted!.url.searchParams.get('return_uploads')).toBe('eq.0');
    expect(new Uint8Array(await new Response(stored!.init?.body).arrayBuffer())).toEqual(pdf);
    expect(sendSignedCopyReceived).toHaveBeenCalledWith({
      to: 'olga@safety.example',
      clientName: 'S.C. VELOCITA URBANA S.R.L.',
      contractNumber: 51,
      contractDate: '2026-02-15',
      leadUrl: `https://app.ssmusor.ro/oferte/${clientId}`,
    });
  });

  it('queues just the returned version ID, and no work with recording off', async () => {
    const send = vi.fn(async () => {});
    const bindings = { ...env, ENVIRONMENT: 'production' as const, FILE_BACKUPS: { send } };
    mockUpstream();
    expect((await upload(pdf, token, bindings)).status).toBe(200);
    expect(send).not.toHaveBeenCalled();
    const versionId = crypto.randomUUID();
    mockUpstream({
      copies: () => {
        expect(send).not.toHaveBeenCalled();
        return Response.json({
          backup_version_id: versionId,
          remove_path: null,
          uploaded_at: '2026-09-22T09:00:00+00:00',
        });
      },
    });
    expect((await upload(pdf, token, bindings)).status).toBe(200);
    expect(send.mock.calls).toEqual([[{ versionId }]]);
  });

  it('points the owner of a client, not a lead, to the Contract tab', async () => {
    mockUpstream({ stage: 'client' });
    expect((await upload()).status).toBe(200);
    expect(sendSignedCopyReceived).toHaveBeenCalledWith(
      expect.objectContaining({
        leadUrl: `https://app.ssmusor.ro/clienti/${clientId}/contract`,
      })
    );
  });

  it('counts an upload failure without touching the received copy or notifying the owner', async () => {
    mockUpstream({ upload: () => Response.json({ message: 'down' }, { status: 500 }) });
    expect((await upload()).status).toBeGreaterThanOrEqual(500);
    expect(callsTo(publication)).toHaveLength(0);
    expect(callsTo('/rest/v1/service_contract_sends', 'PATCH')).toHaveLength(1);
    expect(sendSignedCopyReceived).not.toHaveBeenCalled();
  });

  it('stops before uploading if the send changed, and rejects a return closed during upload', async () => {
    mockUpstream({
      sends: (init) => (init?.method === 'PATCH' ? Response.json(null) : Response.json(sendRow)),
    });
    expect((await upload()).status).toBe(409);
    expect(storedFiles()).toHaveLength(0);
    mockUpstream({
      copies: () => Response.json({ code: 'DOC02', message: 'changed' }, { status: 400 }),
    });
    const response = await upload();
    expect(response.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await response.json()).reason).toBe('return_link_closed');
    expect(storedFiles()).toHaveLength(1);
    expect(callsTo('/storage/v1/object/documents', 'DELETE').map((call) => call.body)).toEqual([
      { prefixes: [storedFiles()[0]!.url.pathname.split('/documents/')[1]] },
    ]);
    expect(sendSignedCopyReceived).not.toHaveBeenCalled();
  });

  it('keeps the previous and candidate files when publication has no response', async () => {
    mockUpstream({
      revision: () =>
        Response.json({
          ...revisionRow,
          document_signed_copy_counts: { attachments: 2 },
          document_signed_copies: {
            source: 'client',
            confirmed_at: null,
            uploaded_at: '2026-09-22T09:00:00+00:00',
            storage_path: 'received.signed.pdf',
          },
        }),
      copies: () => {
        throw new TypeError('lost response');
      },
    });
    expect((await upload()).status).toBeGreaterThanOrEqual(500);
    expect(callsTo(publication)[0]!.body).toMatchObject({
      p_expected_count: 2,
      p_expected_path: 'received.signed.pdf',
    });
    expect(upstreamCalls().some(({ method }) => method === 'DELETE')).toBe(false);
    expect(sendSignedCopyReceived).not.toHaveBeenCalled();
  });

  it('refuses a form past the 15 MB file before reading it or the link, and takes 15 MB', async () => {
    mockUpstream();
    const tooLarge = new Uint8Array(16 * 1024 * 1024);
    tooLarge.set(pdf);
    const response = await upload(tooLarge);
    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.parse(await response.json()).message).toBe(
      'The file is larger than 15 MB.'
    );
    expect(fetchMock).not.toHaveBeenCalled();

    expect((await upload(tooLarge.subarray(0, 15 * 1024 * 1024))).status).toBe(200);
  });

  it('takes only a PDF, and only so many times', async () => {
    mockUpstream();
    const notPdf = await upload(new TextEncoder().encode('hello'));
    expect(notPdf.status).toBe(400);
    expect(callsTo(publication, 'POST')).toHaveLength(0);

    mockUpstream({
      sends: (init) =>
        init?.method === 'PATCH'
          ? new Response(null, { status: 204 })
          : Response.json({ ...sendRow, return_uploads: 20 }),
    });
    const tooMany = await upload();
    expect(tooMany.status).toBe(409);
    expect(apiErrorResponseSchema.parse(await tooMany.json()).reason).toBe(
      'return_link_too_many_uploads'
    );
  });
});
