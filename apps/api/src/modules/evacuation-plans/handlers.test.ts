import {
  evacuationPlanListResponseSchema,
  evacuationPlanResponseSchema,
} from '@ssm-usor/contracts';
import { unzipSync } from 'fflate';
import { PageSizes, PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';

import { apiRequest } from '../../test/request';
import {
  callsTo,
  databaseError,
  membershipRow,
  mockUpstream,
  stubFetch,
  testOrganizationId as organizationId,
  upstreamCalls,
  type UpstreamRoutes,
} from '../../test/upstream';

const clientId = 'c1c1c1c1-0000-4000-8000-000000000001';
const workplaceId = 'a0a0a0a0-0000-4000-8000-000000000001';
const planId = 'e0e0e0e0-0000-4000-8000-000000000001';
const url = `/evacuation-plans/${planId}`;
const table = '/rest/v1/client_evacuation_plans';
const workplaces = '/rest/v1/client_workplaces';
const storage = '/storage/v1/object/documents';
const signed = '/storage/v1/object/sign/documents/';
const folder = `${organizationId}/${clientId}/evacuation-plans/${workplaceId}/${planId}/`;
const oldPath = folder + 'f0f0f0f0-0000-4000-8000-000000000001.pdf';
const client = { legal_name: 'Hotel SRL', stage: 'client', archived_at: null };
const workplace = {
  name: 'Corp A',
  locality: 'Brașov',
  office_has_activity: true,
  kind: 'fixed_space',
  archived_at: null,
};
const scene = { meta: { levelTitle: 'Parter', paperFormat: 'A4' } };
const row = {
  id: planId,
  organization_id: organizationId,
  client_id: clientId,
  workplace_id: workplaceId,
  clients: client,
  client_workplaces: workplace,
  level_title: 'Parter',
  paper_format: 'A4',
  posting_points: 0,
  version: 1,
  updated_at: '2026-12-01T10:00:00Z',
  pdf_path: oldPath,
};
let pdfBase64: string;
beforeAll(async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage(PageSizes.A4).drawText('Parter');
  pdfBase64 = await pdf.saveAsBase64();
});

stubFetch();
function upstream(overrides: UpstreamRoutes = {}) {
  mockUpstream(overrides, {
    [workplaces]: () => [{ ...workplace, clients: client }],
    [`GET ${table}`]: () => [row],
    [`POST ${storage}/*`]: () => ({ Key: 'saved' }),
    [`DELETE ${storage}`]: () => [],
    [`POST ${signed}*`]: ({ url }) => ({
      signedURL: url.pathname.slice('/storage/v1'.length) + '?token=test',
    }),
    [`GET ${signed}*`]: ({ url }) => new Response(url.pathname.slice(signed.length)),
    '/rest/v1/clients': () => [client],
    '/rest/v1/client_documents': () => [],
  });
}

const save = (expectedVersion: number, fields = {}) =>
  apiRequest(url, {
    method: 'PUT',
    body: {
      clientId,
      workplaceId,
      expectedVersion,
      scene: JSON.stringify(scene),
      pdfBase64,
      ...fields,
    },
  });
const remove = (version: number) => apiRequest(`${url}?version=${version}`, { method: 'DELETE' });
const objects = () => upstreamCalls().filter(({ url }) => url.pathname.startsWith('/storage/'));

describe('evacuation plans', () => {
  it('lists every page of summaries in stable newest-first order without fetching scenes', async () => {
    upstream({
      [table]: ({ url }) =>
        url.searchParams.get('offset') === '0'
          ? Array(1000).fill(row)
          : [{ ...row, client_workplaces: { ...workplace, kind: 'mobile_site' } }],
    });
    const response = await apiRequest('/evacuation-plans');
    const { items } = evacuationPlanListResponseSchema.parse(await response.json());
    expect(items).toHaveLength(1001);
    expect(items[0]).toMatchObject({ editable: true, clientName: 'Hotel SRL', locality: 'Brașov' });
    expect(items.at(-1)?.editable).toBe(false);
    for (const { url } of callsTo(table)) {
      expect(url.searchParams.get('order')).toBe('updated_at.desc,id.asc');
      expect(url.searchParams.has('client_id')).toBe(false);
      expect(url.searchParams.get('select')).not.toContain('scene');
    }
  });

  it('reports the inventory already placed on each plan of a client', async () => {
    upstream({
      [table]: () => [{ ...row, symbols: [{ linkedInventoryId: 'eq1' }, { kind: 'hydrant' }] }],
    });
    const response = await apiRequest(`/evacuation-plans?clientId=${clientId}`);
    expect(
      evacuationPlanListResponseSchema.parse(await response.json()).items[0]?.linkedInventoryIds
    ).toEqual(['eq1']);
  });

  it('scopes the list and reports a read-only membership', async () => {
    upstream({ '/rest/v1/rpc/current_membership': () => [membershipRow({ access: 'read_only' })] });
    const response = await apiRequest(`/evacuation-plans?clientId=${clientId}`);
    expect(callsTo(table)[0]?.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    expect(evacuationPlanListResponseSchema.parse(await response.json()).items[0]?.editable).toBe(
      false
    );
  });

  it('opens and downloads archived drawings but refuses edits and deletion', async () => {
    upstream({
      [table]: () => [{ ...row, scene, clients: { ...client, archived_at: row.updated_at } }],
    });
    const { plan } = evacuationPlanResponseSchema.parse(await (await apiRequest(url)).json());
    expect(plan).toMatchObject({ archived: true, editable: false, scene: JSON.stringify(scene) });
    expect((await save(1)).status).toBe(409);
    expect((await remove(1)).status).toBe(409);
    expect(objects()).toHaveLength(0);
    const pdf = await apiRequest(url + '/pdf');
    expect(pdf.headers.get('Content-Type')).toBe('application/pdf');
    expect(pdf.headers.get('Content-Disposition')).toContain(
      'Plan de evacuare - Corp A - Parter.pdf'
    );
    expect(await pdf.text()).toBe(oldPath);
  });

  it('creates a scoped row from the parsed scene and uploads once without upsert', async () => {
    upstream({ [`POST ${table}`]: () => [row] });
    const response = await save(0, { scene: JSON.stringify({ ...scene, unknown: true }) });
    const { plan } = evacuationPlanResponseSchema.parse(await response.json());
    const parsed = JSON.parse(plan.scene);
    expect(parsed).toMatchObject({ version: 1, postingPoints: [], meta: scene.meta });
    expect(parsed).not.toHaveProperty('unknown');
    const [upload] = objects();
    expect(upload?.headers.get('x-upsert')).toBe('false');
    expect(upload?.headers.get('content-type')).toBe('application/pdf');
    const path = upload!.url.pathname.slice(storage.length + 1);
    expect(path.startsWith(folder)).toBe(true);
    expect(callsTo(table, 'POST')[0]?.body).toEqual({
      id: planId,
      client_id: clientId,
      organization_id: organizationId,
      workplace_id: workplaceId,
      scene: parsed,
      pdf_path: path,
    });
    const query = callsTo(workplaces)[0]!.url.searchParams;
    expect(query.get('client_id')).toBe(`eq.${clientId}`);
    expect(query.get('id')).toBe(`eq.${workplaceId}`);
  });

  it('refuses invalid JSON, invalid shapes, unreadable PDFs, wrong paper and missing pages before storage', async () => {
    upstream();
    const point = { id: 'pin', x: 0, y: 0, facing: 0, label: '' };
    for (const fields of [
      { scene: '{bad' },
      { scene: '{"meta":{},"rooms":[{}]}' },
      { pdfBase64: 'bad%%' },
      { pdfBase64: btoa('%PDF-fake%%EOF') },
      { scene: '{"meta":{"paperFormat":"A3"}}' },
      { scene: JSON.stringify({ ...scene, postingPoints: [point, { ...point, id: 'pin2' }] }) },
    ]) {
      expect((await save(0, fields)).status).toBe(400);
    }
    expect(objects()).toHaveLength(0);
  });

  it('rejects leads, archived, inactive, mobile and unrelated workplaces before uploading', async () => {
    for (const changes of [
      { clients: { ...client, stage: 'lead' } },
      { clients: { ...client, archived_at: row.updated_at } },
      { archived_at: row.updated_at },
      { office_has_activity: false },
      { kind: 'mobile_site' },
    ]) {
      upstream({ [workplaces]: () => [{ ...workplace, clients: client, ...changes }] });
      expect((await save(0)).status).toBe(409);
    }
    upstream({ [workplaces]: () => [] });
    expect((await save(0)).status).toBe(404);
    expect((await save(1, { clientId: crypto.randomUUID() })).status).toBe(409);
    expect((await save(1, { workplaceId: crypto.randomUUID() })).status).toBe(409);
    expect(objects()).toHaveLength(0);
  });

  it('does not follow a corrupt path to read or remove another document', async () => {
    upstream({ [table]: () => [{ ...row, pdf_path: folder + '../other.pdf' }] });
    expect((await apiRequest(url + '/pdf')).status).toBe(500);
    expect((await remove(1)).status).toBe(500);
    expect((await save(1)).status).toBe(500);
    expect(objects()).toHaveLength(0);
    expect(callsTo(table, 'DELETE')).toHaveLength(0);
  });

  it('replaces only the version opened and removes the old file after success', async () => {
    upstream({ [`PATCH ${table}`]: () => [{ ...row, version: 2 }] });
    expect((await save(1)).status).toBe(200);
    const patch = callsTo(table, 'PATCH')[0]!;
    expect(patch.url.searchParams.get('version')).toBe('eq.1');
    expect(patch.url.searchParams.get('pdf_path')).toBe(`eq.${oldPath}`);
    expect(patch.body).toMatchObject({
      pdf_path: objects()[0]!.url.pathname.slice(storage.length + 1),
      scene: { version: 1 },
    });
    expect(callsTo(storage, 'DELETE')[0]?.body).toEqual({ prefixes: [oldPath] });
  });

  it('keeps the previous pair if uploading fails and leaves a committed save intact if cleanup fails', async () => {
    const unavailable = () => Response.json({ message: 'Storage unavailable' }, { status: 503 });
    upstream({ [`POST ${storage}/*`]: unavailable });
    expect((await save(1)).status).toBe(503);
    expect(callsTo(table, 'PATCH')).toHaveLength(0);
    expect(callsTo(storage, 'DELETE')[0]?.body).toEqual({
      prefixes: [objects()[0]!.url.pathname.slice(storage.length + 1)],
    });

    upstream({
      [`PATCH ${table}`]: () => [{ ...row, version: 2 }],
      [`DELETE ${storage}`]: unavailable,
    });
    const response = await save(1);
    expect(evacuationPlanResponseSchema.parse(await response.json()).plan.version).toBe(2);
    expect(callsTo(storage, 'DELETE')[1]?.body).toEqual({ prefixes: [oldPath] });
  });

  it('discards only the attempted upload on a concurrent create or update', async () => {
    upstream({
      [`PATCH ${table}`]: () => [],
      [`POST ${table}`]: () => databaseError('23505', 'duplicate'),
    });
    expect((await save(0)).status).toBe(409);
    expect((await save(1)).status).toBe(409);
    const uploads = objects()
      .filter((o) => o.method === 'POST')
      .map((o) => o.url.pathname.slice(storage.length + 1));
    expect(new Set(uploads).size).toBe(2);
    expect(uploads).not.toContain(oldPath);
    expect(callsTo(storage, 'DELETE').map((o) => o.body)).toEqual(
      uploads.map((path) => ({ prefixes: [path] }))
    );
  });

  it('does not delete any file on a stale or lost delete and cleans up after a successful delete', async () => {
    upstream({ [`DELETE ${table}`]: () => [] });
    expect((await save(2)).status).toBe(409);
    expect((await remove(2)).status).toBe(409);
    expect(callsTo(table, 'DELETE')).toHaveLength(0);
    expect((await remove(1)).status).toBe(409);
    expect(objects()).toHaveLength(0);
    upstream({ [`DELETE ${table}`]: () => [{ id: planId }] });
    expect((await remove(1)).status).toBe(204);
    expect(callsTo(table, 'DELETE')[1]?.url.searchParams.get('version')).toBe('eq.1');
    expect(callsTo(storage, 'DELETE')[0]?.body).toEqual({ prefixes: [oldPath] });
  });
});

describe('SU archive', () => {
  const archive = `/clients/${clientId}/documents/archive`;
  it('keeps duplicate plan titles as distinct PDFs even before issuing any Word document', async () => {
    const id = crypto.randomUUID();
    const second = { ...row, id, pdf_path: oldPath.replace(planId, id) };
    upstream({ [table]: () => [row, second] });
    const response = await apiRequest(archive + '?set=fire_safety&format=pdf');
    expect(response.status).toBe(200);
    expect(callsTo(table)[0]?.url.searchParams.get('client_id')).toBe(`eq.${clientId}`);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(zip)).toEqual([
      'Plan de evacuare 1 - Corp A - Parter.pdf',
      'Plan de evacuare 2 - Corp A - Parter.pdf',
    ]);
    expect(Object.values(zip).map((bytes) => new TextDecoder().decode(bytes))).toEqual([
      oldPath,
      second.pdf_path,
    ]);
  });

  it('appends plans after the issued PDFs in binder order', async () => {
    upstream({
      '/rest/v1/client_documents': () => [
        {
          id: 'registers',
          type_key: 'fire_registers',
          title: 'Registre SU',
          period: null,
          document_revisions: [{ status: 'issued', revision: 2, pdf_path: 'registers.pdf' }],
        },
      ],
    });
    const response = await apiRequest(archive + '?set=fire_safety&format=pdf');
    expect(response.status).toBe(200);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(zip)).toEqual([
      '6.1 Registre SU - rev. 2.pdf',
      'Plan de evacuare 1 - Corp A - Parter.pdf',
    ]);
  });

  it('leaves Word and SSM archives alone', async () => {
    upstream();
    for (const query of ['?set=fire_safety', '?format=pdf', '']) {
      expect((await apiRequest(archive + query)).status).toBe(409);
    }
    expect(callsTo(table)).toHaveLength(0);
  });
});
