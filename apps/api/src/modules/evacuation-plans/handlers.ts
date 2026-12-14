import type { RouteHandler } from '@hono/zod-openapi';
import { type EvacuationPlanScene, parseEvacuationPlan } from '@ssm-usor/evacuation-plan/schema';
import { PageSizes, PDFDocument, PDFName } from 'pdf-lib';

import { contentDisposition } from '../../lib/content-disposition';
import {
  archivedClientError,
  clientIsLeadError,
  createDataClient,
  type DataClient,
  fromDatabaseError,
} from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError, failureLabel } from '../../lib/errors';
import { createFileStore, type FileStore } from '../../lib/files';
import { isPdf } from '../../lib/pdf';
import type {
  deleteEvacuationPlanRoute,
  getEvacuationPlanPdfRoute,
  getEvacuationPlanRoute,
  listEvacuationPlansRoute,
  saveEvacuationPlanRoute,
} from './routes';
import {
  activeFixedSpace,
  clientPlanInventory,
  listPlans,
  pdfFolder,
  pdfName,
  pdfPath,
  planColumns,
  type PlanRow,
  readPlan,
  summary,
} from './rows';

export const listEvacuationPlans: RouteHandler<typeof listEvacuationPlansRoute, ApiEnv> = async (
  c
) => {
  const db = createDataClient(c);
  const { clientId } = c.req.valid('query');
  const writable = c.get('membership').access !== 'read_only';
  if (!clientId) {
    const rows = await listPlans(db);
    return c.json({ items: rows.map((row) => summary(row, writable)) }, 200);
  }
  const rows = await clientPlanInventory(db, clientId);
  return c.json(
    {
      items: rows.map((row) => ({
        ...summary(row, writable),
        linkedInventoryIds: Array.isArray(row.symbols)
          ? row.symbols.flatMap((symbol) =>
              symbol &&
              typeof symbol === 'object' &&
              !Array.isArray(symbol) &&
              typeof symbol.linkedInventoryId === 'string'
                ? [symbol.linkedInventoryId]
                : []
            )
          : [],
      })),
    },
    200
  );
};

export const getEvacuationPlan: RouteHandler<typeof getEvacuationPlanRoute, ApiEnv> = async (c) => {
  const { data, error } = await createDataClient(c)
    .from('client_evacuation_plans')
    .select(`${planColumns}, scene`)
    .eq('id', c.req.valid('param').planId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'open evacuation plan');
  if (!data) throw new ApiError('not_found');
  const plan = summary(data, c.get('membership').access !== 'read_only');
  return c.json({ plan: { ...plan, scene: JSON.stringify(data.scene) } }, 200);
};

export const getEvacuationPlanPdf: RouteHandler<typeof getEvacuationPlanPdfRoute, ApiEnv> = async (
  c
) => {
  const row = await readPlan(createDataClient(c), c.req.valid('param').planId);
  const bytes = await createFileStore(c).readDocument(pdfPath(row));
  return c.body(new Uint8Array(bytes), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': contentDisposition('attachment', pdfName(row)),
  });
};

const pageSizes = {
  A3: [PageSizes.A3[1], PageSizes.A3[0]],
  A4: PageSizes.A4,
  A4_landscape: [PageSizes.A4[1], PageSizes.A4[0]],
} as const;

async function posterPdf(base64: string, scene: EvacuationPlanScene) {
  const invalid = new ApiError(
    'validation_error',
    'A printable PDF of all posting points is required.'
  );
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  if (!isPdf(bytes) || !new TextDecoder().decode(bytes.subarray(-32)).trimEnd().endsWith('%%EOF')) {
    throw invalid;
  }
  try {
    const pdf = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    if (['OpenAction', 'AA', 'Names', 'AcroForm'].some((key) => pdf.catalog.has(PDFName.of(key)))) {
      throw invalid;
    }
    const pages = pdf.getPages();
    if (pages.length !== Math.max(1, scene.postingPoints.length)) throw invalid;
    const [width, height] = pageSizes[scene.meta.paperFormat];
    for (const page of pages) {
      if (
        page.node.Annots()?.size() ||
        page.node.has(PDFName.of('AA')) ||
        Math.abs(page.getWidth() - width) > 1 ||
        Math.abs(page.getHeight() - height) > 1
      ) {
        throw invalid;
      }
    }
  } catch {
    throw invalid;
  }
  return bytes;
}

const conflict = () =>
  new ApiError('conflict', 'The plan changed or the workplace is no longer editable.');

function checkWritable(client: PlanRow['clients'], workplace: PlanRow['client_workplaces']) {
  if (client.archived_at) throw archivedClientError();
  if (client.stage === 'lead') throw clientIsLeadError();
  if (!activeFixedSpace(workplace)) throw conflict();
}

async function checkWorkplace(db: DataClient, clientId: string, workplaceId: string) {
  const { data, error } = await db
    .from('client_workplaces')
    .select(
      'name, locality, archived_at, kind, office_has_activity, clients!client_workplaces_client_in_organization(legal_name, stage, archived_at)'
    )
    .eq('client_id', clientId)
    .eq('id', workplaceId)
    .maybeSingle();
  if (error) throw fromDatabaseError(error, 'find evacuation plan workplace');
  if (!data) throw new ApiError('not_found');
  checkWritable(data.clients, data);
}

async function currentPlan(db: DataClient, planId: string, version: number) {
  const row = await readPlan(db, planId);
  if (row.version !== version) throw conflict();
  checkWritable(row.clients, row.client_workplaces);
  pdfPath(row);
  return row;
}

async function discard(files: FileStore, path: string) {
  try {
    await files.removeDocument(path);
  } catch (error) {
    console.error('Evacuation plan PDF cleanup failed', failureLabel(error));
  }
}

function writeError(error: { code: string }) {
  if (error.code === 'EVP01' || error.code === '23505') return conflict();
  if (error.code === 'EVP02') return new ApiError('service_unavailable');
  return fromDatabaseError(error, 'write evacuation plan');
}

export const saveEvacuationPlan: RouteHandler<typeof saveEvacuationPlanRoute, ApiEnv> = async (
  c
) => {
  const db = createDataClient(c, { detached: true });
  const files = createFileStore(c, { detached: true });
  const { organizationId } = c.get('membership');
  const planId = c.req.valid('param').planId.toLowerCase();
  const body = c.req.valid('json');
  const clientId = body.clientId.toLowerCase();
  const workplaceId = body.workplaceId.toLowerCase();
  const parsed = parseEvacuationPlan(body.scene);
  if (!parsed.ok) throw new ApiError('validation_error', 'Invalid evacuation plan scene.');
  const scene = parsed.data;
  const bytes = await posterPdf(body.pdfBase64, scene);
  const previous = body.expectedVersion
    ? await currentPlan(db, planId, body.expectedVersion)
    : null;
  if (!previous) await checkWorkplace(db, clientId, workplaceId);
  else if (previous.client_id !== clientId || previous.workplace_id !== workplaceId) {
    throw conflict();
  }

  const path =
    pdfFolder(organizationId, clientId, workplaceId, planId) + crypto.randomUUID() + '.pdf';
  const values = { scene, pdf_path: path };
  const table = db.from('client_evacuation_plans');
  let saved: PlanRow;
  try {
    await files.writeDocument(path, bytes, { replace: false });
    const mutation = previous
      ? table
          .update(values)
          .eq('id', planId)
          .eq('version', previous.version)
          .eq('pdf_path', previous.pdf_path)
      : table.insert({
          id: planId,
          organization_id: organizationId,
          client_id: clientId,
          workplace_id: workplaceId,
          ...values,
        });
    const { data, error } = await mutation.select(planColumns).maybeSingle();
    if (error) throw writeError(error);
    if (!data) throw conflict();
    saved = data;
  } catch (error) {
    // A lost database response may mean a committed save. Storage refuses to delete a referenced PDF.
    await discard(files, path);
    throw error;
  }
  if (previous) await discard(files, previous.pdf_path);
  return c.json({ plan: { ...summary(saved, true), scene: JSON.stringify(scene) } }, 200);
};

export const deleteEvacuationPlan: RouteHandler<typeof deleteEvacuationPlanRoute, ApiEnv> = async (
  c
) => {
  const db = createDataClient(c, { detached: true });
  const { planId } = c.req.valid('param');
  const { version } = c.req.valid('query');
  const row = await currentPlan(db, planId, version);
  const { data, error } = await db
    .from('client_evacuation_plans')
    .delete()
    .eq('id', planId)
    .eq('version', version)
    .eq('pdf_path', row.pdf_path)
    .select('id')
    .maybeSingle();
  if (error) throw writeError(error);
  if (!data) throw conflict();
  await discard(createFileStore(c, { detached: true }), row.pdf_path);
  return c.body(null, 204);
};
