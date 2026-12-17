import type { EvacuationPlanScene } from '@ssm-usor/evacuation-plan/schema';
import type { Context } from 'hono';

import { createLastingAdminClient } from '../../lib/admin-db';
import { fromDatabaseError } from '../../lib/db';
import type { ApiEnv } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { backupProducer } from '../../lib/file-backups';
import { adminFileStore } from '../../lib/files';
import { sha256 } from '../../lib/hash';
import { removeReleasedFile } from '../documents/publication';
import { pdfFolder, type PlanRow } from './rows';

export const conflict = () =>
  new ApiError('conflict', 'The plan changed or the workplace is no longer editable.');

function writeError(error: { code: string }) {
  if (error.code === 'EVP01') return conflict();
  if (error.code === 'EVP02') return new ApiError('service_unavailable');
  return fromDatabaseError(error, 'write evacuation plan');
}

export function planWriter(c: Context<ApiEnv>) {
  return {
    db: createLastingAdminClient(c),
    storage: adminFileStore(c.env),
    enqueue: backupProducer(c),
    member: c.get('membership'),
  };
}

type Writer = ReturnType<typeof planWriter>;

export async function publishPlan(
  { db, storage, enqueue, member }: Writer,
  target: { planId: string; clientId: string; workplaceId: string; previous: PlanRow | null },
  scene: EvacuationPlanScene,
  bytes: Uint8Array
) {
  const { planId, clientId, workplaceId, previous } = target;
  const path =
    pdfFolder(member.organizationId, clientId, workplaceId, planId) + crypto.randomUUID() + '.pdf';
  const digest = await sha256(bytes);
  const id = await storage.writeRevisionFile(path, bytes);
  const { data, error, status } = await db
    .rpc('publish_evacuation_plan', {
      p_organization_id: member.organizationId,
      p_member_id: member.userId,
      p_client_id: clientId,
      p_workplace_id: workplaceId,
      p_plan_id: planId,
      p_expected_version: previous?.version ?? 0,
      p_expected_path: previous?.pdf_path,
      p_scene: scene,
      p_file: { path, id, sha256: digest, size: bytes.byteLength },
    })
    .single();
  // An uncertain response may hide a commit that a later save has already replaced.
  if (error) {
    if (status === 400 && error.code === 'EVP01') await removeReleasedFile(storage, path);
    throw writeError(error);
  }
  if (data.backup_version_id) enqueue(data.backup_version_id);
  await removeReleasedFile(storage, data.remove_path);
  return { version: data.version, updated_at: data.updated_at, pdf_path: path };
}

export async function removePlan({ db, storage, member }: Writer, row: PlanRow) {
  const { data, error } = await db
    .rpc('remove_evacuation_plan', {
      p_organization_id: member.organizationId,
      p_member_id: member.userId,
      p_client_id: row.client_id,
      p_workplace_id: row.workplace_id,
      p_plan_id: row.id,
      p_expected_version: row.version,
      p_expected_path: row.pdf_path,
    })
    .single();
  if (error) throw writeError(error);
  await removeReleasedFile(storage, data.remove_path);
}
