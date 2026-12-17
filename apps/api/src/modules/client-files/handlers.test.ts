import {
  apiErrorResponseSchema,
  clientFileListResponseSchema,
  clientFileResponseSchema,
} from '@ssm-usor/contracts';
import PizZip from 'pizzip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, testAccessToken } from '../../test/request';
import {
  callsTo,
  membershipRow,
  mockUpstream as mockSignedInUpstream,
  stubFetch,
  testEnv,
  testOrganizationId as organizationId,
  testSecretKey,
  testUser as user,
  type UpstreamCall,
  upstreamCalls,
} from '../../test/upstream';

const objectId = 'be526230-f225-466a-8fd2-fb3282e5ad68';
const versionId = 'e83fb2ed-3f5d-4c48-b986-dc7cdbc96f0f';
const env = testEnv({
  SUPABASE_SECRET_KEY: testSecretKey,
  CORS_ORIGINS: 'http://localhost:5173, https://app.ssmusor.ro',
});

const colleagueId = '6f1e2d3c-4b5a-4968-8776-655443322110';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const ownFileId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const colleagueFileId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const employeeId = '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d';

const pathOf = (fileId: string, extension: string) =>
  `${organizationId}/${clientId}/${fileId}.${extension}`;

const ownFile = {
  id: ownFileId,
  name: 'Certificat de înregistrare',
  note: null as string | null,
  owners_only: false,
  original_file_name: 'Certificat de înregistrare.pdf',
  mime_type: 'application/pdf',
  size_bytes: 1234,
  sha256: 'a'.repeat(64),
  storage_path: pathOf(ownFileId, 'pdf'),
  uploaded_by: user.id as string | null,
  import_id: null as string | null,
  import_path: null as string | null,
  created_at: '2026-09-30T10:00:00+00:00',
  updated_at: '2026-09-30T10:00:00+00:00',
  employees: null as { id: string; last_name: string; first_name: string } | null,
  import_files: [] as { state: string; reason: string | null }[],
  imports: null as { kind: string } | null,
};
const colleagueFile = {
  ...ownFile,
  id: colleagueFileId,
  name: 'Anexă prețuri',
  original_file_name: 'Anexa preturi.xlsx',
  mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  storage_path: pathOf(colleagueFileId, 'xlsx'),
  uploaded_by: colleagueId,
  created_at: '2026-09-29T10:00:00+00:00',
};

const clientRow = { id: clientId, stage: 'client', archived_at: null as string | null };

type Handler = (call: UpstreamCall) => Response | undefined;

let role: 'owner' | 'specialist' = 'specialist';
let offers = true;

function mockUpstream(
  handlers: {
    clients?: Handler;
    employees?: Handler;
    files?: Handler;
    storage?: Handler;
    publish?: Handler;
    remove?: Handler;
  } = {}
) {
  let reserved: Record<string, unknown> | undefined;
  const storage = (call: UpstreamCall) =>
    handlers.storage?.(call) ??
    (call.method === 'DELETE'
      ? Response.json([])
      : Response.json({
          Id: objectId,
          Key: call.url.pathname.slice('/storage/v1/object/'.length),
        }));
  mockSignedInUpstream({
    '/rest/v1/rpc/current_membership': () => [membershipRow({ role })],
    '/rest/v1/clients': (call) => handlers.clients?.(call) ?? [clientRow],
    '/rest/v1/rpc/current_organization_has_offers': () => offers,
    '/rest/v1/employees': (call) => handlers.employees?.(call) ?? [{ id: employeeId }],
    '/rest/v1/profiles': () => [
      { user_id: user.id, full_name: 'Ana Popescu' },
      { user_id: colleagueId, full_name: 'Ion Ionescu' },
    ],
    '/rest/v1/client_files': (call) => {
      const custom = handlers.files?.(call);
      if (custom) return custom;
      const sentRow = call.body as Record<string, unknown>;
      if (call.method === 'POST') {
        reserved = sentRow;
        return new Response(null, { status: 201 });
      }
      if (reserved && call.method === 'GET') return [{ ...ownFile, ...reserved }];
      if (call.method === 'PATCH') return Response.json([{ ...ownFile, ...sentRow }]);
      if (call.method === 'DELETE') return [{ id: reserved?.id }];
      const id = call.url.searchParams.get('id');
      if (id === `eq.${ownFileId}`) return Response.json([ownFile]);
      if (id === `eq.${colleagueFileId}`) return Response.json([colleagueFile]);
      return Response.json([ownFile, colleagueFile]);
    },
    '/rest/v1/rpc/publish_client_file': (call) =>
      handlers.publish?.(call) ?? [{ backup_version_id: null }],
    '/rest/v1/rpc/delete_client_file': (call) =>
      handlers.remove?.(call) ?? [
        {
          remove_path:
            (call.body as { p_file_id: string }).p_file_id === ownFileId
              ? ownFile.storage_path
              : colleagueFile.storage_path,
        },
      ],
    '/storage/v1/object/sign/client-files': ({ body }) =>
      (body as { paths: string[] }).paths.map((path) => ({
        error: null,
        path,
        signedURL: `/object/sign/client-files/${path}?token=t`,
      })),
    '/storage/v1/object/client-files': storage,
    '/storage/v1/object/client-files/*': storage,
  });
}

const storageCalls = (method: string) =>
  upstreamCalls().filter(
    (call) =>
      call.method === method && call.url.pathname.startsWith('/storage/v1/object/client-files')
  );

const request = (path: string, method = 'GET', body?: unknown) =>
  apiRequest(path, { method, body }, env);

const upload = (query: Record<string, string>, bytes: Uint8Array, bindings = env) =>
  apiRequest(
    `/clients/${clientId}/files?${new URLSearchParams(query).toString()}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob([bytes as BlobPart]),
    },
    bindings
  );

const reasonOf = async (response: Response) =>
  apiErrorResponseSchema.parse(await response.json()).reason;

const pdf = new TextEncoder().encode('%PDF-1.7\n%âãÏÓ\n');
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const compoundFile = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);

function zipWith(part: string) {
  const zip = new PizZip();
  zip.file(part, '<x/>');
  return zip.generate({ type: 'uint8array' });
}

stubFetch();

beforeEach(() => {
  role = 'specialist';
});

describe('GET /clients/{clientId}/files', () => {
  it("lists the client's own files the caller sees, newest first, with who uploaded each and who may change it", async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/files`);
    expect(response.status).toBe(200);
    const { items } = clientFileListResponseSchema.parse(await response.json());
    expect(items.map((item) => [item.name, item.uploadedBy?.fullName, item.canChange])).toEqual([
      ['Certificat de înregistrare', 'Ana Popescu', true],
      ['Anexă prețuri', 'Ion Ionescu', false],
    ]);
    const listed = callsTo('/rest/v1/client_files', 'GET')[0]!.url;
    expect(listed.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(listed.searchParams.get('order')).toBe('created_at.desc,id.asc');
    expect(listed.searchParams.get('employee_id')).toBe('is.null');
    expect(items.every((item) => item.employee === null)).toBe(true);
  });

  it('signs a ten-minute link for every file in one request, as the caller, naming how it opens', async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/files`);
    const { items } = clientFileListResponseSchema.parse(await response.json());
    expect(items.map((item) => item.link)).toEqual([
      {
        url: expect.stringContaining(`/client-files/${pathOf(ownFileId, 'pdf')}`),
        fileName: 'Certificat de înregistrare.pdf',
        disposition: 'inline',
        expiresInSeconds: 600,
      },
      {
        url: expect.stringContaining(`/client-files/${pathOf(colleagueFileId, 'xlsx')}`),
        fileName: 'Anexa preturi.xlsx',
        disposition: 'attachment',
        expiresInSeconds: 600,
      },
    ]);
    const [signing] = callsTo('/storage/v1/object/sign/client-files', 'POST');
    expect(signing).toBeDefined();
    expect(signing!.headers.get('Authorization')).toBe(`Bearer ${testAccessToken}`);
    expect(signing!.body).toEqual({
      expiresIn: 600,
      paths: [pathOf(ownFileId, 'pdf'), pathOf(colleagueFileId, 'xlsx')],
    });
  });

  it('shortens a long name to what the download route takes, keeping the extension', async () => {
    mockUpstream({
      files: ({ method }) =>
        method === 'GET'
          ? Response.json([{ ...ownFile, original_file_name: `${'a'.repeat(250)}.pdf` }])
          : undefined,
    });
    const { items } = clientFileListResponseSchema.parse(
      await (await request(`/clients/${clientId}/files`)).json()
    );
    expect(items[0]!.link.fileName).toHaveLength(200);
    expect(items[0]!.link.fileName.endsWith('.pdf')).toBe(true);
  });

  it("keeps only an employee's files when asked, and names the employee of each", async () => {
    mockUpstream({
      files: () =>
        Response.json([
          {
            ...ownFile,
            employees: { id: employeeId, last_name: 'Popescu', first_name: 'Ion' },
          },
        ]),
    });
    const response = await request(`/clients/${clientId}/files?employeeId=${employeeId}`);
    expect(response.status).toBe(200);
    const { items } = clientFileListResponseSchema.parse(await response.json());
    expect(items.map((item) => item.employee)).toEqual([
      { id: employeeId, lastName: 'Popescu', firstName: 'Ion' },
    ]);
    const listed = callsTo('/rest/v1/client_files', 'GET')[0]!.url;
    expect(listed.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(listed.searchParams.get('employee_id')).toBe(`eq.${employeeId}`);
    expect(listed.searchParams.get('select')).toContain('employees(id,last_name,first_name)');
  });

  it('names the import folder a file came with, its kind, and whether the import read it', async () => {
    const importId = '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    const sheetsImportId = '7a1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    mockUpstream({
      files: () =>
        Response.json([
          {
            ...ownFile,
            import_id: importId,
            import_path: 'dosar.zip/SSM',
            import_files: [{ state: 'read', reason: null }],
            imports: { kind: 'client' },
          },
          {
            ...colleagueFile,
            import_id: importId,
            import_path: null,
            import_files: [{ state: 'set_aside', reason: 'Formular sau registru necompletat.' }],
            imports: { kind: 'client' },
          },
          {
            ...ownFile,
            import_id: sheetsImportId,
            import_path: 'Fise',
            imports: { kind: 'employees' },
          },
          ownFile,
        ]),
    });
    const response = await request(`/clients/${clientId}/files`);
    const { items } = clientFileListResponseSchema.parse(await response.json());
    expect(
      items.map((item) => [
        item.importId,
        item.importKind,
        item.importPath,
        item.importRead,
        item.importReason,
      ])
    ).toEqual([
      [importId, 'client', 'dosar.zip/SSM', true, null],
      [importId, 'client', null, false, 'Formular sau registru necompletat.'],
      [sheetsImportId, 'employees', 'Fise', true, null],
      [null, null, null, null, null],
    ]);
    const listed = callsTo('/rest/v1/client_files', 'GET')[0]!.url;
    expect(listed.searchParams.get('select')).toContain(
      'import_files!import_files_client_file_id_fkey(state,reason),imports!client_files_import_in_organization(kind)'
    );
  });

  it('refuses an employee filter that is not an id', async () => {
    mockUpstream();
    expect((await request(`/clients/${clientId}/files?employeeId=popescu`)).status).toBe(400);
    expect(callsTo('/rest/v1/client_files', 'GET')).toHaveLength(0);
  });

  it('lets an owner change every file', async () => {
    role = 'owner';
    mockUpstream();
    const { items } = clientFileListResponseSchema.parse(
      await (await request(`/clients/${clientId}/files`)).json()
    );
    expect(items.every((item) => item.canChange)).toBe(true);
  });

  it('answers 404 for a client the caller cannot see', async () => {
    mockUpstream({ clients: () => Response.json([]) });
    expect((await request(`/clients/${clientId}/files`)).status).toBe(404);
  });
});

describe('POST /clients/{clientId}/files', () => {
  it('records the row, then stores the file under the path the row names', async () => {
    mockUpstream();
    const response = await upload({ fileName: 'Certificat de înregistrare.PDF' }, pdf);
    expect(response.status).toBe(201);
    const { file } = clientFileResponseSchema.parse(await response.json());
    expect(file.canChange).toBe(true);
    const row = callsTo('/rest/v1/client_files', 'POST')[0]!.body as Record<string, unknown>;
    expect(row).toMatchObject({
      organization_id: organizationId,
      client_id: clientId,
      name: 'Certificat de înregistrare',
      note: null,
      owners_only: false,
      original_file_name: 'Certificat de înregistrare.PDF',
      mime_type: 'application/pdf',
      size_bytes: pdf.length,
      uploaded_by: user.id,
      employee_id: null,
    });
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    const path = pathOf(file.id, 'pdf');
    expect(row.id).toBe(file.id);
    expect(callsTo('/rest/v1/client_files', 'POST')[0]!.secret).toBe(false);
    const [stored] = callsTo(`/storage/v1/object/client-files/${path}`, 'POST');
    expect(stored!.secret).toBe(true);
    expect(stored!.headers.get('x-upsert')).toBe('false');
    expect(stored!.init?.body).toEqual(pdf);
    const [published] = callsTo('/rest/v1/rpc/publish_client_file');
    expect(published!.headers.get('x-audit-actor')).toBe(user.id);
    expect(published!.headers.get('apikey')).toBe(testSecretKey);
    expect(published!.body).toEqual({
      p_organization_id: organizationId,
      p_client_id: clientId,
      p_file_id: file.id,
      p_member_id: user.id,
      p_object_id: objectId,
      p_path: path,
      p_sha256: row.sha256,
      p_size_bytes: pdf.length,
      p_mime_type: row.mime_type,
    });
    const order = upstreamCalls().map(({ method, url }) => `${method} ${url.pathname}`);
    expect(order.indexOf(`POST ${stored!.url.pathname}`)).toBeGreaterThan(
      order.indexOf('POST /rest/v1/client_files')
    );
    expect(order.indexOf('POST /rest/v1/rpc/publish_client_file')).toBeGreaterThan(
      order.indexOf(`POST ${stored!.url.pathname}`)
    );
    const [read] = callsTo('/rest/v1/client_files', 'GET');
    expect(read!.secret).toBe(false);
    expect(read!.url.searchParams.get('id')).toBe(`eq.${file.id}`);
  });

  it('takes the name and the note given with the upload', async () => {
    mockUpstream();
    await upload(
      { fileName: 'scan0001.png', name: 'Fișă de aptitudine', note: 'Expiră în mai' },
      png
    );
    expect(callsTo('/rest/v1/client_files', 'POST')[0]!.body).toMatchObject({
      name: 'Fișă de aptitudine',
      note: 'Expiră în mai',
      mime_type: 'image/png',
    });
  });

  it('gives the file to an employee of the client', async () => {
    mockUpstream();
    const response = await upload({ fileName: 'fisa instruire.png', employeeId }, png);
    expect(response.status).toBe(201);
    expect(callsTo('/rest/v1/client_files', 'POST')[0]!.body).toMatchObject({
      client_id: clientId,
      employee_id: employeeId,
    });
    const checked = callsTo('/rest/v1/employees', 'GET')[0]!.url;
    expect(checked.searchParams.get('id')).toBe(`eq.${employeeId}`);
    expect(checked.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(checked.searchParams.get('archived_at')).toBe('is.null');
  });

  it('refuses an employee the client does not have', async () => {
    mockUpstream({ employees: () => Response.json([]) });
    const response = await upload({ fileName: 'fisa instruire.pdf', employeeId }, pdf);
    expect(response.status).toBe(400);
    const body = apiErrorResponseSchema.parse(await response.json());
    expect(body.issues?.map((issue) => issue.path)).toEqual(['employeeId']);
    expect(callsTo('/rest/v1/client_files', 'POST')).toHaveLength(0);
    expect(storageCalls('POST')).toHaveLength(0);
  });

  it.each([
    [
      'Oferta.xlsx',
      zipWith('xl/workbook.xml'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    [
      'Oferta.docx',
      zipWith('word/document.xml'),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    [
      'Oferta protejata.xlsx',
      compoundFile,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    ['Oferta.doc', compoundFile, 'application/msword'],
    ['Oferta.xls', compoundFile, 'application/vnd.ms-excel'],
  ])('keeps %s', async (fileName, bytes, type) => {
    mockUpstream();
    expect((await upload({ fileName }, bytes)).status).toBe(201);
    expect(
      (callsTo('/rest/v1/client_files', 'POST')[0]!.body as Record<string, unknown>).mime_type
    ).toBe(type);
  });

  it.each([
    ['setup.exe', new Uint8Array([0x4d, 0x5a]), 'client_file_type_not_allowed'],
    ['pagina.html', new TextEncoder().encode('<html>'), 'client_file_type_not_allowed'],
    ['desen.svg', new TextEncoder().encode('<svg/>'), 'client_file_type_not_allowed'],
    ['fara extensie', pdf, 'client_file_type_not_allowed'],
    ['poza.pdf', png, 'client_file_content_mismatch'],
    ['tabel.docx', zipWith('xl/workbook.xml'), 'client_file_content_mismatch'],
    ['gol.pdf', new Uint8Array(), 'client_file_empty'],
  ])('refuses %s', async (fileName, bytes, reason) => {
    mockUpstream();
    const response = await upload({ fileName }, bytes);
    expect(response.status).toBe(400);
    expect(await reasonOf(response)).toBe(reason);
    expect(callsTo('/rest/v1/client_files', 'POST')).toHaveLength(0);
  });

  it('refuses a file larger than 25 MiB and takes one of 25 MiB', async () => {
    mockUpstream();
    const bytes = new Uint8Array(25 * 1024 * 1024 + 1);
    bytes.set(pdf);
    const response = await upload({ fileName: 'mare.pdf' }, bytes);
    expect(response.status).toBe(400);
    expect(await reasonOf(response)).toBe('client_file_too_large');
    expect((await upload({ fileName: 'mare.pdf' }, bytes.subarray(0, -1))).status).toBe(201);
  });

  it('refuses a body past 25 MiB before reading it, by its length or as it streams in', async () => {
    mockUpstream();
    const tooLarge = 25 * 1024 * 1024 + 1;
    const declared = await apiRequest(
      `/clients/${clientId}/files?fileName=mare.pdf`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': `${tooLarge}` },
        body: pdf,
      },
      env
    );
    const chunk = new Uint8Array(1024 * 1024);
    chunk.set(pdf);
    let sent = 0;
    let readPastLimit = false;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (sent > tooLarge) {
            readPastLimit = true;
            controller.error(new Error('The body was read past the limit.'));
            return;
          }
          sent += chunk.byteLength;
          controller.enqueue(chunk);
        },
      },
      { highWaterMark: 0 }
    );
    const streamed = await apiRequest(
      `/clients/${clientId}/files?fileName=mare.pdf`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body,
        duplex: 'half',
      } as RequestInit,
      env
    );
    expect(readPastLimit).toBe(false);
    for (const response of [declared, streamed]) {
      expect(response.status).toBe(400);
      expect(await reasonOf(response)).toBe('client_file_too_large');
    }
    expect(callsTo('/rest/v1/clients', 'GET')).toHaveLength(0);
  });

  it('keeps a file for owners only only when an owner asks', async () => {
    mockUpstream();
    expect((await upload({ fileName: 'oferta.pdf', ownersOnly: 'true' }, pdf)).status).toBe(403);
    expect(callsTo('/rest/v1/client_files', 'POST')).toHaveLength(0);

    role = 'owner';
    expect((await upload({ fileName: 'oferta.pdf', ownersOnly: 'true' }, pdf)).status).toBe(201);
    expect(
      (callsTo('/rest/v1/client_files', 'POST')[0]!.body as Record<string, unknown>).owners_only
    ).toBe(true);
  });

  it("keeps a lead's file for owners only", async () => {
    role = 'owner';
    mockUpstream({ clients: () => Response.json([{ ...clientRow, stage: 'lead' }]) });
    expect((await upload({ fileName: 'oferta.pdf' }, pdf)).status).toBe(201);
    expect(
      (callsTo('/rest/v1/client_files', 'POST')[0]!.body as Record<string, unknown>).owners_only
    ).toBe(true);
  });

  it('adds nothing to an archived client', async () => {
    mockUpstream({
      clients: () => Response.json([{ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }]),
    });
    const response = await upload({ fileName: 'oferta.pdf' }, pdf);
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('client_archived');
    expect(callsTo('/rest/v1/client_files', 'POST')).toHaveLength(0);
  });

  it('removes the row again when the file cannot be stored', async () => {
    mockUpstream({
      storage: ({ method }) =>
        method === 'POST' ? Response.json({ message: 'down' }, { status: 500 }) : undefined,
    });
    expect((await upload({ fileName: 'oferta.pdf' }, pdf)).status).toBe(503);
    const [removed] = callsTo('/rest/v1/client_files', 'DELETE');
    const row = callsTo('/rest/v1/client_files', 'POST')[0]!.body as { id: string };
    expect(removed!.url.searchParams.get('storage_path')).toBe(`eq.${pathOf(row.id, 'pdf')}`);
    expect(removed!.url.searchParams.get('ready_at')).toBe('is.null');
    expect(removed!.url.searchParams.get('import_id')).toBe('is.null');
    expect(callsTo('/rest/v1/rpc/publish_client_file')).toHaveLength(0);
    expect(storageCalls('DELETE')).toHaveLength(0);
  });

  it.each(['production', 'non-prod'] as const)(
    'enqueues only a committed version in production (%s)',
    async (environment) => {
      const send = vi.fn(async () => {});
      mockUpstream({
        publish: () => {
          expect(send).not.toHaveBeenCalled();
          return Response.json({ backup_version_id: versionId });
        },
      });
      const response = await upload({ fileName: 'scan.png', employeeId }, png, {
        ...env,
        ENVIRONMENT: environment,
        FILE_BACKUPS: { send },
      });
      expect(response.status).toBe(201);
      expect(await response.text()).not.toContain(versionId);
      expect(send.mock.calls).toEqual(environment === 'production' ? [[{ versionId }]] : []);
    }
  );

  it.each([true, false])(
    'discards bytes only after winning deletion of the pending row (won %s)',
    async (won) => {
      const send = vi.fn(async () => {});
      mockUpstream({
        publish: () => {
          throw new Error('no response');
        },
        files: ({ method }) =>
          method === 'DELETE' ? Response.json(won ? [{ id: ownFileId }] : []) : undefined,
      });
      const response = await upload({ fileName: 'scan.pdf' }, pdf, {
        ...env,
        ENVIRONMENT: 'production',
        FILE_BACKUPS: { send },
      });
      expect(response.status).toBe(503);
      expect(send).not.toHaveBeenCalled();
      const [cleanup] = callsTo('/rest/v1/client_files', 'DELETE');
      expect(cleanup!.url.searchParams.get('ready_at')).toBe('is.null');
      expect(cleanup!.headers.get('x-audit-actor')).toBe(user.id);
      expect(storageCalls('DELETE')).toHaveLength(won ? 1 : 0);
    }
  );
});

describe('PATCH /clients/{clientId}/files/{fileId}', () => {
  it('renames and annotates the caller’s own file; an empty note clears it', async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/files/${ownFileId}`, 'PATCH', {
      name: 'Certificat ONRC',
      note: '',
    });
    expect(response.status).toBe(200);
    expect(callsTo('/rest/v1/client_files', 'PATCH')[0]!.body).toEqual({
      name: 'Certificat ONRC',
      note: null,
    });
  });

  it("refuses a specialist a colleague's file", async () => {
    mockUpstream();
    const response = await request(`/clients/${clientId}/files/${colleagueFileId}`, 'PATCH', {
      name: 'Altceva',
    });
    expect(response.status).toBe(403);
    expect(callsTo('/rest/v1/client_files', 'PATCH')).toHaveLength(0);
  });

  it('answers the archived client', async () => {
    mockUpstream({
      files: ({ method }) =>
        method === 'PATCH'
          ? Response.json({ code: 'CLA01', message: 'archived' }, { status: 400 })
          : undefined,
    });
    const response = await request(`/clients/${clientId}/files/${ownFileId}`, 'PATCH', {
      name: 'Certificat ONRC',
    });
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('client_archived');
  });

  it('answers 404 for a file the caller cannot see', async () => {
    mockUpstream({
      files: ({ method }) => (method === 'GET' ? Response.json([]) : undefined),
    });
    expect(
      (await request(`/clients/${clientId}/files/${ownFileId}`, 'PATCH', { name: 'X' })).status
    ).toBe(404);
  });
});

describe('PUT /clients/{clientId}/files/{fileId}/owners-only', () => {
  const setFlag = (ownersOnly: boolean) =>
    request(`/clients/${clientId}/files/${colleagueFileId}/owners-only`, 'PUT', { ownersOnly });

  it('is for owners', async () => {
    mockUpstream();
    expect((await setFlag(true)).status).toBe(403);
    expect(callsTo('/rest/v1/client_files', 'PATCH')).toHaveLength(0);
  });

  it('lets an owner hide a file from the team', async () => {
    role = 'owner';
    mockUpstream();
    expect((await setFlag(true)).status).toBe(200);
    expect(callsTo('/rest/v1/client_files', 'PATCH')[0]!.body).toEqual({ owners_only: true });
  });

  it("keeps a lead's file for owners only", async () => {
    role = 'owner';
    mockUpstream({
      files: ({ method }) =>
        method === 'PATCH'
          ? Response.json({ code: 'CFL01', message: 'lead' }, { status: 400 })
          : undefined,
    });
    const response = await setFlag(false);
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('client_file_lead_owners_only');
  });
});

describe('DELETE /clients/{clientId}/files/{fileId}', () => {
  const remove = (fileId: string) => request(`/clients/${clientId}/files/${fileId}`, 'DELETE');

  it('deletes as the member before removing the released object with the service key', async () => {
    mockUpstream();
    expect((await remove(ownFileId)).status).toBe(204);
    const [object] = callsTo('/storage/v1/object/client-files', 'DELETE');
    expect(object!.body).toEqual({ prefixes: [pathOf(ownFileId, 'pdf')] });
    const order = upstreamCalls().map(({ method, url }) => `${method} ${url.pathname}`);
    const [deleted] = callsTo('/rest/v1/rpc/delete_client_file');
    expect(deleted!.secret).toBe(false);
    expect(deleted!.body).toEqual({ p_client_id: clientId, p_file_id: ownFileId });
    expect(object!.secret).toBe(true);
    expect(order.indexOf('DELETE /storage/v1/object/client-files')).toBeGreaterThan(
      order.indexOf('POST /rest/v1/rpc/delete_client_file')
    );
  });

  it('leaves a held source to the copier', async () => {
    mockUpstream({ remove: () => Response.json([{ remove_path: null }]) });
    expect((await remove(ownFileId)).status).toBe(204);
    expect(storageCalls('DELETE')).toHaveLength(0);
  });

  it('does not remove any bytes after losing a deletion race', async () => {
    mockUpstream({ remove: () => Response.json([]) });
    expect((await remove(ownFileId)).status).toBe(404);
    expect(storageCalls('DELETE')).toHaveLength(0);
  });

  it("refuses a specialist a colleague's file", async () => {
    mockUpstream();
    expect((await remove(colleagueFileId)).status).toBe(403);
    expect(storageCalls('DELETE')).toHaveLength(0);
  });

  it("lets an owner delete a colleague's file", async () => {
    role = 'owner';
    mockUpstream();
    expect((await remove(colleagueFileId)).status).toBe(204);
  });

  it('keeps the files of an archived client', async () => {
    mockUpstream({
      clients: () => Response.json([{ ...clientRow, archived_at: '2026-09-01T00:00:00+00:00' }]),
    });
    const response = await remove(ownFileId);
    expect(response.status).toBe(409);
    expect(await reasonOf(response)).toBe('client_archived');
    expect(storageCalls('DELETE')).toHaveLength(0);
    expect(callsTo('/rest/v1/rpc/delete_client_file')).toHaveLength(0);
  });
});

describe('the files of a lead on a plan without offers', () => {
  beforeEach(() => {
    role = 'owner';
    offers = false;
  });
  afterEach(() => {
    offers = true;
  });

  it('takes no new file', async () => {
    mockUpstream({ clients: () => Response.json([{ ...clientRow, stage: 'lead' }]) });
    const response = await upload({ fileName: 'oferta.pdf' }, pdf);
    expect(response.status).toBe(403);
    expect(await reasonOf(response)).toBe('offers_not_in_plan');
    expect(callsTo('/rest/v1/client_files', 'POST')).toHaveLength(0);
  });

  it('removes no file, from the storage or the database', async () => {
    mockUpstream({ clients: () => Response.json([{ ...clientRow, stage: 'lead' }]) });
    const response = await request(`/clients/${clientId}/files/${ownFileId}`, 'DELETE');
    expect(response.status).toBe(403);
    expect(storageCalls('DELETE')).toHaveLength(0);
    expect(callsTo('/rest/v1/rpc/delete_client_file')).toHaveLength(0);
  });

  it('keeps every file of a client open', async () => {
    mockUpstream();
    expect((await request(`/clients/${clientId}/files/${ownFileId}`, 'DELETE')).status).toBe(204);
  });
});
