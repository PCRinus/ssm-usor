import type { InstructionBody, InstructionDomain } from '@ssm-usor/contracts';
import { appendAnnexes, renderAnnex, TemplateError } from '@ssm-usor/document-engine';

import type { Json } from '../../database.types';
import { type DataClient, fromDatabaseError } from '../../lib/db';
import { ApiError } from '../../lib/errors';
import { printedNames } from '../../lib/printed-names';
import { annexDomainOf, annexesData } from './snapshot';

export function renderInstructionAnnex(
  domain: InstructionDomain,
  body: InstructionBody,
  data: Record<string, unknown>
) {
  try {
    return renderAnnex(domain, body, printedNames(data));
  } catch (error) {
    if (error instanceof TemplateError) {
      console.error(`The ${domain} annex could not be merged: ${error.message}`);
      throw new ApiError('internal_error', 'An annex could not be filled in.');
    }
    throw error;
  }
}

async function annexedBodies(db: DataClient, versionIds: string[], organizationId?: string) {
  let query = db.from('instruction_module_versions').select('id, body').in('id', versionIds);
  if (organizationId) {
    query = query.or(`organization_id.eq.${organizationId},organization_id.is.null`);
  }
  const { data, error } = await query;
  if (error) throw fromDatabaseError(error, 'read annexed module versions');
  return new Map(data.map((row) => [row.id, row.body as InstructionBody]));
}

export type MissingAnnexInfo = {
  versionId: string;
  number: number | null;
  title: string | null;
};

// A version that is gone was a test module deleted with the move to bodies (ADR 034): a draft
// that annexed one is generated again before it is issued.
export async function renderSnapshotAnnexes(
  db: DataClient,
  typeKey: string,
  snapshot: Json | null,
  options?: {
    number?: number;
    organizationId?: string;
    onMissingAnnex?: (annex: MissingAnnexInfo) => void;
  }
): Promise<Uint8Array[]> {
  const domain = annexDomainOf(typeKey);
  const annexes = (domain ? annexesData(snapshot) : []).filter(
    (annex) => options?.number === undefined || annex.data.number === options.number
  );
  if (!domain || annexes.length === 0) return [];
  const bodies = await annexedBodies(
    db,
    annexes.map((annex) => annex.versionId),
    options?.organizationId
  );
  const rendered: Uint8Array[] = [];
  for (const annex of annexes) {
    const body = bodies.get(annex.versionId);
    if (!body) {
      if (options?.onMissingAnnex) {
        options.onMissingAnnex({
          versionId: annex.versionId,
          number: typeof annex.data.number === 'number' ? annex.data.number : null,
          title: typeof annex.data.title === 'string' ? annex.data.title : null,
        });
        continue;
      }
      throw ApiError.conflict(
        'annex_not_in_library',
        'An annexed instruction is no longer in the library; generate the document again.'
      );
    }
    rendered.push(renderInstructionAnnex(domain, body, annex.data));
  }
  return rendered;
}

// Only for what is downloaded: the draft in the editor stays the common part alone, or a
// client's edit would change a module's text for one binder (ADR 034).
export async function withAnnexes(
  db: DataClient,
  typeKey: string,
  snapshot: Json | null,
  common: Uint8Array,
  options?: {
    organizationId?: string;
    onMissingAnnex?: (annex: MissingAnnexInfo) => void;
  }
) {
  const annexes = await renderSnapshotAnnexes(db, typeKey, snapshot, options);
  return annexes.length > 0 ? appendAnnexes(common, annexes) : common;
}
