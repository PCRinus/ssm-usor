import { createHash } from 'node:crypto';

import { type TemplateVersionKind, templateVersionKindSchema } from '@ssm-usor/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import type { Database } from '../../src/database.types';

// Safe to run again: a file already in Storage stays, and a hash already registered is the
// version it was; only a changed file becomes a new version.

export const templatesBucket = 'document-templates';
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const resolvedChangeSchema = z.object({
  act: z.string().min(1),
  consolidatedOn: z.iso.date(),
});

export const manifestEntrySchema = z.object({
  // Absent on a per-employee sheet (ADR 021) and on a document of an accident case (ADR 050),
  // which are registered but never part of a set.
  number: z.string().optional(),
  perEmployee: z.literal(true).optional(),
  perCase: z.literal(true).optional(),
  typeKey: z.string().regex(/^[a-z][a-z0-9_]{1,59}$/),
  title: z.string().min(2).max(200),
  file: z.string().endsWith('.docx'),
  change: z.object({
    kind: templateVersionKindSchema,
    note: z.string().trim().min(2).max(500),
    resolves: z.array(resolvedChangeSchema).min(1).optional(),
  }),
});

export type TemplateFile = {
  typeKey: string;
  title: string;
  bytes: Uint8Array;
  kind: TemplateVersionKind;
  note: string;
  resolves?: ResolvedChange[];
};

export type ResolvedChange = z.infer<typeof resolvedChangeSchema>;

export function builtInTemplatePath(typeKey: string, sha256: string) {
  return `built-in/${typeKey}/${sha256}.docx`;
}

const REGISTER_CONCURRENCY = 8;

async function registerOneTemplate(db: SupabaseClient<Database>, template: TemplateFile) {
  const sha256 = createHash('sha256').update(template.bytes).digest('hex');
  const path = builtInTemplatePath(template.typeKey, sha256);
  // The file first, so a registered version always has one. The path holds the hash, so a
  // file that is already there is this file, and is not sent again.
  const existing = await db.storage.from(templatesBucket).exists(path);
  if (!existing.data) {
    const upload = await db.storage
      .from(templatesBucket)
      .upload(path, template.bytes, { contentType: docxType, upsert: false });
    // Another run got there first.
    if (upload.error && !isAlreadyThere(upload.error)) {
      throw new Error(`Could not upload ${template.typeKey}: ${upload.error.message}`);
    }
  }
  const registered = await db.rpc('register_built_in_template_version', {
    p_type_key: template.typeKey,
    p_title: template.title,
    p_storage_path: path,
    p_sha256: sha256,
    p_kind: template.kind,
    p_note: template.note,
    ...(template.resolves?.length ? { p_resolves: template.resolves } : {}),
  });
  const row = registered.data?.[0];
  if (registered.error || !row) {
    throw new Error(
      `Could not register ${template.typeKey}: ${registered.error?.message ?? 'no version returned'}`
    );
  }
  return { typeKey: template.typeKey, version: row.version, created: row.created };
}

export async function registerTemplates(
  db: SupabaseClient<Database>,
  templates: TemplateFile[],
  concurrency = REGISTER_CONCURRENCY
) {
  const results = new Array<{ typeKey: string; version: number; created: boolean }>(
    templates.length
  );
  let nextIndex = 0;
  let failed = false;

  const workerCount = Math.min(Math.max(1, concurrency), templates.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (!failed) {
        const index = nextIndex;
        if (index >= templates.length) return;
        nextIndex += 1;
        try {
          results[index] = await registerOneTemplate(db, templates[index]!);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    })
  );
  return results;
}

function isAlreadyThere(error: { message: string; statusCode?: string }) {
  return error.statusCode === '409' || /already exists/i.test(error.message);
}
