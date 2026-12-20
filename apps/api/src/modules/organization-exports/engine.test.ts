import type {
  MailService,
  OrganizationExportKind,
  OrganizationExportNoticeEmail,
} from '@ssm-usor/contracts';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';

import { adminClient } from '../../lib/admin-db';
import type { AlertMessage, AlertSender } from '../../lib/alerts';
import type { ApiEnv, OrganizationExportMessage, OrganizationExportQueue } from '../../lib/env';
import { ApiError } from '../../lib/errors';
import { adminFileStore } from '../../lib/files';
import {
  routeUpstream,
  stubFetch,
  testEnv,
  testOrganizationId,
  testSecretKey,
  testUser,
  type UpstreamCall,
} from '../../test/upstream';
import { createOrganizationExportDispatcher } from './engine';
import { retentionExpiresAt } from './expiry';
import { joinLiveLeaseRetryDelaySeconds, maxArchiveSizeBytes } from './join';
import { consumeOrganizationExportBatch, type OrganizationExportQueueDeps } from './queue';
import type {
  ArchiveFileSource,
  ListSliceFiles,
  SliceListing,
  SliceListingContext,
} from './slice-source';

stubFetch();

const exportId = '11111111-1111-4111-8111-111111111111';
const priorExportId = '11111111-1111-4111-8111-111111111110';
const part1Id = '22222222-2222-4222-8222-222222222221';
const part2Id = '22222222-2222-4222-8222-222222222222';
const client1Id = '44444444-4444-4444-8444-444444444441';
const client2Id = '44444444-4444-4444-8444-444444444442';

const utf8 = (text: string) => new TextEncoder().encode(text);

type FakeExportRow = {
  id: string;
  organization_id: string;
  kinds: OrganizationExportKind[];
  include_archived: boolean;
  requested_by: string | null;
  requested_at: string;
  state: 'preparing' | 'ready' | 'failed' | 'expired';
  join_started_at: string | null;
  join_lease_holder: string | null;
  join_lease_heartbeat_at: string | null;
  cuprins_bytes: string | null;
  cuprins_modified_at: string | null;
  upload_url: string | null;
  ready_at: string | null;
  expires_at: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  first_slice_taken_at: string | null;
  last_progressed_at: string | null;
  watchdog_resent_at: string | null;
  file_deleted_at: string | null;
  parts_cleaned_at: string | null;
  failed_at: string | null;
};

type FakePartRow = {
  id: string;
  export_id: string;
  organization_id: string;
  slice_kind: 'client' | 'library' | 'itm_reports' | 'invoices' | 'offers';
  client_id: string | null;
  folder_name: string | null;
  part_order: number;
  continuation: number;
  cursor: unknown;
  taken_at: string | null;
  state: 'pending' | 'done';
  attempt_id: string | null;
  chunks: unknown;
  entries: unknown;
  omissions: unknown;
  completed_at: string | null;
  created_at: string;
};

type TusSession = {
  id: string;
  bucketName: string;
  objectName: string;
  contentType: string;
  totalLength: number;
  offset: number;
  buffer: Uint8Array;
  upsert: string | null;
};

function decodeBase64Utf8(encoded: string): string {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function parseUploadMetadata(header: string | null): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const entry of header.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const space = trimmed.indexOf(' ');
    if (space === -1) {
      result[trimmed] = '';
    } else {
      result[trimmed.slice(0, space)] = decodeBase64Utf8(trimmed.slice(space + 1).trim());
    }
  }
  return result;
}

async function readUploadBytes(body: BodyInit | null | undefined): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return new Uint8Array(body);
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (body instanceof FormData) {
    for (const value of body.values()) {
      if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
    }
  }
  if (body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  throw new Error('Unsupported upload body type in fake Storage');
}

function matchesFilter(row: Record<string, unknown>, key: string, expr: string): boolean {
  if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset') return true;
  if (key === 'or') {
    const inner = expr.startsWith('(') && expr.endsWith(')') ? expr.slice(1, -1) : expr;
    const clauses = inner.split(',');
    return clauses.some((clause) => {
      const firstDot = clause.indexOf('.');
      const secondDot = clause.indexOf('.', firstDot + 1);
      const col = clause.slice(0, firstDot);
      const op = clause.slice(firstDot + 1, secondDot);
      let rawVal = clause.slice(secondDot + 1);
      if (rawVal.startsWith('"') && rawVal.endsWith('"')) {
        rawVal = rawVal.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
      return matchesFilter(row, col, `${op}.${rawVal}`);
    });
  }
  const value = row[key];
  if (expr === 'is.null') return value === null || value === undefined;
  if (expr === 'not.is.null') return value !== null && value !== undefined;
  if (expr.startsWith('eq.')) {
    const expected = expr.slice(3);
    return String(value) === expected;
  }
  if (expr.startsWith('lt.')) {
    if (typeof value === 'number') return value < Number(expr.slice(3));
    if (typeof value !== 'string') return false;
    return Date.parse(value) < Date.parse(expr.slice(3));
  }
  if (expr.startsWith('in.(') && expr.endsWith(')')) {
    const set = expr.slice(4, -1).split(',');
    return set.includes(String(value));
  }
  throw new Error(`Unsupported filter ${key}=${expr} in fake PostgREST`);
}

function filterRows<T extends Record<string, unknown>>(rows: T[], url: URL): T[] {
  let matched = rows.filter((row) => {
    for (const [key, expr] of url.searchParams.entries()) {
      if (!matchesFilter(row, key, expr)) return false;
    }
    return true;
  });

  const orders = url.searchParams.getAll('order');
  if (orders.length > 0) {
    const specs = orders.flatMap((o) =>
      o.split(',').map((part) => {
        const [col, dir] = part.split('.');
        return { col: col!, desc: dir === 'desc' };
      })
    );
    matched = [...matched].sort((a, b) => {
      for (const spec of specs) {
        const av = a[spec.col];
        const bv = b[spec.col];
        if (av === bv) continue;
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''));
        return spec.desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  return matched;
}

function createFakeBackend(options?: {
  organizationName?: string;
  requesterName?: string | null;
  now?: () => Date;
  onTusPatch?: (
    session: TusSession,
    call: UpstreamCall,
    bytes: Uint8Array,
    patchIndex: number
  ) => Response | void;
  onStorageDelete?: (prefixes: string[]) => Response | void;
  onCompletePartRpc?: (
    args: {
      p_part_id: string;
      p_chunks: unknown;
      p_entries: unknown;
      p_omissions?: unknown;
      p_next_cursor?: unknown;
      p_attempt_id?: string | null;
    },
    commit: () => unknown
  ) => Response | unknown | undefined;
  onFinalizeRpc?: () => void;
  onSendEmail?: (input: OrganizationExportNoticeEmail) => void;
  onQueueSend?: (
    body: OrganizationExportMessage,
    options?: { delaySeconds?: number }
  ) => Promise<void> | void;
}) {
  const organizationName = options?.organizationName ?? 'Prevenire Plus SRL';
  const requesterName =
    options?.requesterName === undefined ? 'Ana Popescu' : options.requesterName;
  const now = options?.now ?? (() => new Date('2026-12-20T12:00:00.000Z'));

  const exportsTable: FakeExportRow[] = [];
  const partsTable: FakePartRow[] = [];
  const storageObjects = new Map<string, Uint8Array>();
  const deletedStoragePaths: string[] = [];
  const finalizedLeaseHolders: string[] = [];
  const tusSessions = new Map<string, TusSession>();
  const tusCreates: {
    headers: Headers;
    metadata: Record<string, string>;
    totalLength: number;
    uploadUrl: string;
  }[] = [];
  const tusHeads: { url: string; offset: number | null }[] = [];
  const tusPatches: { url: string; offset: number; length: number; status: number }[] = [];
  let nextPartSeq = 1;
  let nextTusSeq = 1;

  function makePartUuid(seq: number) {
    return `33333333-3333-4333-8333-${String(seq).padStart(12, '0')}`;
  }

  routeUpstream({
    'GET /rest/v1/organization_exports': (call) => filterRows(exportsTable, call.url),
    'PATCH /rest/v1/organization_exports': (call) => {
      const matched = filterRows(exportsTable, call.url);
      const patch = call.body as Partial<FakeExportRow>;
      for (const row of matched) Object.assign(row, patch);
      return matched;
    },
    'GET /rest/v1/organization_export_parts': (call) => {
      const matched = filterRows(partsTable, call.url);
      const range = call.headers.get('Range');
      if (range) {
        const [fromStr, toStr] = range.split('-');
        return matched.slice(Number(fromStr), Number(toStr) + 1);
      }
      return matched;
    },
    'PATCH /rest/v1/organization_export_parts': (call) => {
      const matched = filterRows(partsTable, call.url);
      const patch = call.body as Partial<FakePartRow>;
      for (const row of matched) Object.assign(row, patch);
      return matched;
    },
    'POST /rest/v1/rpc/complete_organization_export_part': (call) => {
      const args = call.body as {
        p_part_id: string;
        p_chunks: unknown;
        p_entries: unknown;
        p_omissions?: unknown;
        p_next_cursor?: unknown;
        p_attempt_id?: string | null;
      };
      const commit = () => {
        const part = partsTable.find((p) => p.id === args.p_part_id);
        if (!part) {
          return [{ recorded: false, next_part_id: null, start_join: false, export_id: null }];
        }
        const exportRow = exportsTable.find((e) => e.id === part.export_id)!;
        if (exportRow.state !== 'preparing' || part.state !== 'pending') {
          return [
            { recorded: false, next_part_id: null, start_join: false, export_id: exportRow.id },
          ];
        }

        const nowIso = now().toISOString();
        part.state = 'done';
        part.chunks = args.p_chunks;
        part.entries = args.p_entries;
        part.omissions = args.p_omissions ?? [];
        part.attempt_id = args.p_attempt_id ?? part.attempt_id;
        part.taken_at = part.taken_at ?? nowIso;
        part.completed_at = nowIso;

        exportRow.first_slice_taken_at = exportRow.first_slice_taken_at ?? nowIso;
        exportRow.last_progressed_at = nowIso;

        let nextPartId: string | null = null;
        let startJoin = false;
        if (args.p_next_cursor !== null && args.p_next_cursor !== undefined) {
          nextPartId = makePartUuid(nextPartSeq++);
          partsTable.push({
            id: nextPartId,
            export_id: part.export_id,
            organization_id: part.organization_id,
            slice_kind: part.slice_kind,
            client_id: part.client_id,
            folder_name: part.folder_name,
            part_order: part.part_order,
            continuation: part.continuation + 1,
            cursor: args.p_next_cursor,
            taken_at: null,
            state: 'pending',
            attempt_id: null,
            chunks: [],
            entries: [],
            omissions: [],
            completed_at: null,
            created_at: nowIso,
          });
        } else if (
          exportRow.join_started_at === null &&
          !partsTable.some((p) => p.export_id === exportRow.id && p.state === 'pending')
        ) {
          exportRow.join_started_at = nowIso;
          exportRow.last_progressed_at = nowIso;
          startJoin = true;
        }

        return [
          {
            recorded: true,
            next_part_id: nextPartId,
            start_join: startJoin,
            export_id: exportRow.id,
          },
        ];
      };

      if (options?.onCompletePartRpc) {
        const override = options.onCompletePartRpc(args, commit);
        if (override !== undefined) return override;
      }
      return commit();
    },
    'POST /rest/v1/rpc/finalize_organization_export': (call) => {
      options?.onFinalizeRpc?.();
      const args = call.body as {
        p_export_id: string;
        p_lease_holder: string | null;
        p_storage_path: string;
        p_size_bytes: number;
        p_ready_at: string;
        p_expires_at: string;
      };
      if (!args.p_lease_holder) return [];
      const exportRow = exportsTable.find((e) => e.id === args.p_export_id);
      if (
        !exportRow ||
        exportRow.state !== 'preparing' ||
        exportRow.join_lease_holder !== args.p_lease_holder
      ) {
        return [];
      }

      const priorReady = exportsTable.find(
        (e) =>
          e.organization_id === exportRow.organization_id &&
          e.state === 'ready' &&
          e.id !== exportRow.id
      );
      let replacedExportId: string | null = null;
      let replacedStoragePath: string | null = null;
      if (priorReady) {
        priorReady.state = 'expired';
        replacedExportId = priorReady.id;
        replacedStoragePath = priorReady.storage_path;
      }

      exportRow.state = 'ready';
      exportRow.ready_at = args.p_ready_at;
      exportRow.expires_at = args.p_expires_at;
      exportRow.size_bytes = args.p_size_bytes;
      exportRow.storage_path = args.p_storage_path;
      exportRow.last_progressed_at = args.p_ready_at;
      exportRow.join_lease_holder = null;
      exportRow.join_lease_heartbeat_at = null;
      finalizedLeaseHolders.push(args.p_lease_holder);

      return [
        {
          id: exportRow.id,
          organization_id: exportRow.organization_id,
          requested_by: exportRow.requested_by,
          kinds: exportRow.kinds,
          include_archived: exportRow.include_archived,
          ready_at: args.p_ready_at,
          expires_at: args.p_expires_at,
          size_bytes: args.p_size_bytes,
          replaced_export_id: replacedExportId,
          replaced_storage_path: replacedStoragePath,
        },
      ];
    },
    'GET /rest/v1/organizations': () => [{ name: organizationName }],
    'GET /rest/v1/profiles': () => (requesterName ? [{ full_name: requesterName }] : []),
    'GET /rest/v1/organization_members': () => [{ user_id: testUser.id }],
    'GET /rest/v1/subscriptions': () => [],
    [`GET /auth/v1/admin/users/${testUser.id}`]: () => ({
      user: { id: testUser.id, email: 'owner@exemplu.ro' },
    }),

    'POST /storage/v1/object/list/organization-exports': (call) => {
      const prefix = ((call.body as { prefix?: string })?.prefix ?? '').replace(/\/+$/, '');
      const folderPrefix = prefix ? `${prefix}/` : '';
      const entries = new Map<string, { name: string; id: string | null; metadata: unknown }>();
      for (const [key, bytes] of storageObjects.entries()) {
        if (!key.startsWith(folderPrefix)) continue;
        const rest = key.slice(folderPrefix.length);
        const slash = rest.indexOf('/');
        if (slash === -1) {
          entries.set(rest, { name: rest, id: `obj-${key}`, metadata: { size: bytes.byteLength } });
        } else {
          const dir = rest.slice(0, slash);
          if (!entries.has(dir)) entries.set(dir, { name: dir, id: null, metadata: null });
        }
      }
      return [...entries.values()];
    },
    'DELETE /storage/v1/object/organization-exports': (call) => {
      const prefixes = (call.body as { prefixes: string[] }).prefixes;
      if (options?.onStorageDelete) {
        const override = options.onStorageDelete(prefixes);
        if (override) return override;
      }
      for (const path of prefixes) {
        storageObjects.delete(path);
        deletedStoragePaths.push(path);
      }
      return [];
    },
    'POST /storage/v1/object/sign/organization-exports/*': (call) => {
      const path = decodeURIComponent(
        call.url.pathname.slice('/storage/v1/object/sign/organization-exports/'.length)
      );
      return { signedURL: `/object/sign/organization-exports/${encodeURI(path)}?token=tok` };
    },
    'GET /storage/v1/object/sign/organization-exports/*': (call) => {
      const path = decodeURIComponent(
        call.url.pathname.slice('/storage/v1/object/sign/organization-exports/'.length)
      );
      const bytes = storageObjects.get(path);
      if (!bytes) return new Response('Not found', { status: 404 });
      return new Response(new Uint8Array(bytes), { status: 200 });
    },
    'POST /storage/v1/object/organization-exports/*': async (call) => {
      const path = decodeURIComponent(
        call.url.pathname.slice('/storage/v1/object/organization-exports/'.length)
      );
      const upsert = call.headers.get('x-upsert') === 'true';
      if (!upsert && storageObjects.has(path)) {
        return Response.json(
          { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' },
          { status: 400 }
        );
      }
      const bytes = await readUploadBytes(call.init?.body);
      storageObjects.set(path, bytes);
      return { Key: `organization-exports/${path}` };
    },

    'POST /storage/v1/upload/resumable': (call) => {
      expect(call.init?.redirect).toBe('error');
      expect(call.headers.get('Tus-Resumable')).toBe('1.0.0');
      expect(call.headers.get('Authorization')).toBe(`Bearer ${testSecretKey}`);
      expect(call.headers.get('apikey')).toBe(testSecretKey);
      const totalLength = Number(call.headers.get('Upload-Length'));
      const metadata = parseUploadMetadata(call.headers.get('Upload-Metadata'));
      const id = `tus-${nextTusSeq++}`;
      const session: TusSession = {
        id,
        bucketName: metadata.bucketName ?? '',
        objectName: metadata.objectName ?? '',
        contentType: metadata.contentType ?? '',
        totalLength,
        offset: 0,
        buffer: new Uint8Array(totalLength),
        upsert: call.headers.get('x-upsert'),
      };
      tusSessions.set(id, session);
      const location = `/storage/v1/upload/resumable/${id}`;
      tusCreates.push({
        headers: call.headers,
        metadata,
        totalLength,
        uploadUrl: new URL(location, call.url).href,
      });
      return new Response(null, {
        status: 201,
        headers: { Location: location, 'Tus-Resumable': '1.0.0' },
      });
    },
    'HEAD /storage/v1/upload/resumable/*': (call) => {
      expect(call.init?.redirect).toBe('error');
      expect(call.headers.get('Tus-Resumable')).toBe('1.0.0');
      expect(call.headers.get('Authorization')).toBe(`Bearer ${testSecretKey}`);
      expect(call.headers.get('apikey')).toBe(testSecretKey);
      const id = call.url.pathname.slice('/storage/v1/upload/resumable/'.length);
      const session = tusSessions.get(id);
      if (!session) {
        tusHeads.push({ url: call.url.href, offset: null });
        return new Response(null, { status: 404 });
      }
      tusHeads.push({ url: call.url.href, offset: session.offset });
      return new Response(null, {
        status: 204,
        headers: {
          'Tus-Resumable': '1.0.0',
          'Upload-Offset': String(session.offset),
          'Upload-Length': String(session.totalLength),
        },
      });
    },
    'PATCH /storage/v1/upload/resumable/*': async (call) => {
      expect(call.init?.redirect).toBe('error');
      expect(call.headers.get('Tus-Resumable')).toBe('1.0.0');
      expect(call.headers.get('Authorization')).toBe(`Bearer ${testSecretKey}`);
      expect(call.headers.get('apikey')).toBe(testSecretKey);
      expect(call.headers.get('Content-Type')).toBe('application/offset+octet-stream');
      const id = call.url.pathname.slice('/storage/v1/upload/resumable/'.length);
      const session = tusSessions.get(id);
      if (!session) return new Response(null, { status: 404 });

      const requestOffset = Number(call.headers.get('Upload-Offset'));
      const bytes = await readUploadBytes(call.init?.body);
      const patchIndex = tusPatches.length;

      if (options?.onTusPatch) {
        const override = options.onTusPatch(session, call, bytes, patchIndex);
        if (override) {
          tusPatches.push({
            url: call.url.href,
            offset: requestOffset,
            length: bytes.byteLength,
            status: override.status,
          });
          return override;
        }
      }

      if (requestOffset !== session.offset) {
        tusPatches.push({
          url: call.url.href,
          offset: requestOffset,
          length: bytes.byteLength,
          status: 409,
        });
        return new Response(null, { status: 409, headers: { 'Tus-Resumable': '1.0.0' } });
      }

      session.buffer.set(bytes, session.offset);
      session.offset += bytes.byteLength;
      if (session.offset === session.totalLength) {
        storageObjects.set(session.objectName, new Uint8Array(session.buffer));
      }
      tusPatches.push({
        url: call.url.href,
        offset: requestOffset,
        length: bytes.byteLength,
        status: 204,
      });
      return new Response(null, {
        status: 204,
        headers: {
          'Tus-Resumable': '1.0.0',
          'Upload-Offset': String(session.offset),
        },
      });
    },
  });

  const env: ApiEnv['Bindings'] = testEnv({
    SUPABASE_SECRET_KEY: testSecretKey,
    APP_ORIGIN: 'https://app.ssmusor.ro',
  });
  const sentQueue: OrganizationExportMessage[] = [];
  const sentQueueCalls: {
    body: OrganizationExportMessage;
    options?: { delaySeconds?: number };
  }[] = [];
  const sentAlerts: AlertMessage[] = [];
  const sentEmails: OrganizationExportNoticeEmail[] = [];
  const queue: OrganizationExportQueue = {
    send: async (body, sendOptions) => {
      if (options?.onQueueSend) await options.onQueueSend(body, sendOptions);
      sentQueue.push(body);
      sentQueueCalls.push({ body, ...(sendOptions ? { options: sendOptions } : {}) });
    },
    sendBatch: async (messages) => {
      for (const entry of messages) {
        if (options?.onQueueSend) await options.onQueueSend(entry.body);
        sentQueue.push(entry.body);
        sentQueueCalls.push({ body: entry.body });
      }
    },
  };
  const alerts: AlertSender = {
    enabled: true,
    send: async (message) => {
      sentAlerts.push(message);
      return true;
    },
  };
  const mail = {
    sendOrganizationExportNotice: async (input: OrganizationExportNoticeEmail) => {
      options?.onSendEmail?.(input);
      sentEmails.push(input);
      return { id: 'mail-1' };
    },
  } as unknown as MailService;
  const deps: OrganizationExportQueueDeps = {
    env,
    db: adminClient(env),
    files: adminFileStore(env),
    queue,
    alerts,
    mail,
  };

  function seedExport(overrides: Partial<FakeExportRow> = {}): FakeExportRow {
    const row: FakeExportRow = {
      id: exportId,
      organization_id: testOrganizationId,
      kinds: ['client_documentation', 'invoices'],
      include_archived: false,
      requested_by: testUser.id,
      requested_at: '2026-12-20T10:30:00.000Z',
      state: 'preparing',
      join_started_at: null,
      join_lease_holder: null,
      join_lease_heartbeat_at: null,
      cuprins_bytes: null,
      cuprins_modified_at: null,
      upload_url: null,
      ready_at: null,
      expires_at: null,
      size_bytes: null,
      storage_path: null,
      first_slice_taken_at: null,
      last_progressed_at: null,
      watchdog_resent_at: null,
      file_deleted_at: null,
      parts_cleaned_at: null,
      failed_at: null,
      ...overrides,
    };
    exportsTable.push(row);
    return row;
  }

  function seedPart(overrides: Partial<FakePartRow> = {}): FakePartRow {
    const row: FakePartRow = {
      id: part1Id,
      export_id: exportId,
      organization_id: testOrganizationId,
      slice_kind: 'client',
      client_id: client1Id,
      folder_name: 'Clienți/Alfa SRL',
      part_order: 0,
      continuation: 0,
      cursor: null,
      taken_at: null,
      state: 'pending',
      attempt_id: null,
      chunks: [],
      entries: [],
      omissions: [],
      completed_at: null,
      created_at: '2026-12-20T10:30:00.000Z',
      ...overrides,
    };
    partsTable.push(row);
    return row;
  }

  return {
    env,
    deps,
    exportsTable,
    partsTable,
    storageObjects,
    deletedStoragePaths,
    finalizedLeaseHolders,
    tusSessions,
    tusCreates,
    tusHeads,
    tusPatches,
    sentQueue,
    sentQueueCalls,
    sentAlerts,
    sentEmails,
    seedExport,
    seedPart,
  };
}

function makeFile(
  path: string,
  content: string | Uint8Array,
  options?: { key?: string; size?: number | null; maxBytes?: number; modifiedAt?: Date }
): ArchiveFileSource {
  const bytes = typeof content === 'string' ? utf8(content) : content;
  return {
    key: options?.key ?? `file:${path}`,
    path,
    size: options?.size === undefined ? bytes.byteLength : options.size,
    ...(options?.maxBytes !== undefined ? { maxBytes: options.maxBytes } : {}),
    modifiedAt: options?.modifiedAt ?? new Date('2026-12-20T11:00:00.000Z'),
    read: async () => bytes,
  };
}

describe('organization export engine: slices', () => {
  it('writes chunks under attempt paths, stamps taken_at and records the part', async () => {
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(clockMs) });
    const exportRow = backend.seedExport();
    const part1 = backend.seedPart({ id: part1Id, part_order: 0 });
    const part2 = backend.seedPart({
      id: part2Id,
      slice_kind: 'invoices',
      client_id: null,
      folder_name: null,
      part_order: 1,
    });

    const listFiles: ListSliceFiles = async (_deps, target): Promise<SliceListing> => {
      if (target.sliceKind === 'client') {
        return {
          files: [
            makeFile('Clienți/Alfa SRL/a.txt', 'a'.repeat(120)),
            makeFile('Clienți/Alfa SRL/b.txt', 'b'.repeat(140), { size: null }),
          ],
          omissions: [],
        };
      }
      return {
        files: [makeFile('Facturi/SSMUSOR-0001.pdf', 'pdf-bytes')],
        omissions: ['Factura SSMUSOR-0002 nu are PDF salvat.'],
      };
    };

    const dispatch = createOrganizationExportDispatcher({
      listFiles,
      slice: {
        chunkSize: 128,
        now: () => new Date(clockMs),
        createAttemptId: () => 'attempt-1',
      },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );

    expect(part1.state).toBe('done');
    expect(part1.attempt_id).toBe('attempt-1');
    expect(part1.taken_at).toBe('2026-12-20T12:00:00.000Z');
    expect(exportRow.first_slice_taken_at).toBe('2026-12-20T12:00:00.000Z');
    expect(exportRow.last_progressed_at).toBe('2026-12-20T12:00:00.000Z');
    expect(backend.sentQueue).toEqual([]);

    const chunks = part1.chunks as { path: string; size: number }[];
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.map((c) => c.path)).toEqual(
      chunks.map((_, index) => `parts/${exportId}/${part1Id}/attempt-1/${index}`)
    );
    for (const chunk of chunks) {
      expect(backend.storageObjects.get(chunk.path)?.byteLength).toBe(chunk.size);
    }

    clockMs += 5 * 60 * 1000;
    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part2Id },
      { messageId: 'm2', attempts: 1 }
    );

    expect(part2.state).toBe('done');
    expect(part2.omissions).toEqual(['Factura SSMUSOR-0002 nu are PDF salvat.']);
    expect(exportRow.first_slice_taken_at).toBe('2026-12-20T12:00:00.000Z');
    expect(exportRow.join_started_at).toBe('2026-12-20T12:05:00.000Z');
    expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);
  });

  it('deletes its attempt chunks when a duplicate slice delivery loses the race', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    backend.seedPart({ id: part1Id });

    let releaseSecond!: () => void;
    const secondBlocked = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    let callCount = 0;

    const listFiles: ListSliceFiles = async () => {
      const myCall = ++callCount;
      return {
        files: [
          {
            key: 'doc:1',
            path: 'Clienți/Alfa SRL/doc.pdf',
            size: 32,
            modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
            read: async () => {
              if (myCall === 2) await secondBlocked;
              return utf8('x'.repeat(32));
            },
          },
        ],
        omissions: [],
      };
    };

    let attemptSeq = 0;
    const dispatch = createOrganizationExportDispatcher({
      listFiles,
      slice: {
        createAttemptId: () => `attempt-${++attemptSeq}`,
      },
    });

    const first = dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );
    const second = dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm2', attempts: 1 }
    );

    await first;
    releaseSecond();
    await second;

    expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/attempt-1/0`)).toBe(true);
    expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/attempt-2/0`)).toBe(false);
    expect(backend.deletedStoragePaths).toContain(`parts/${exportId}/${part1Id}/attempt-2/0`);
    expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);
  });

  it('cuts at 1,000 files, records a continuation with afterKey and sends the next slice', async () => {
    const backend = createFakeBackend();
    backend.seedExport({ kinds: ['client_documentation'] });
    const part1 = backend.seedPart({ id: part1Id, part_order: 0 });

    const allFiles: ArchiveFileSource[] = Array.from({ length: 1_005 }, (_, index) =>
      makeFile(`Clienți/Alfa SRL/f-${String(index).padStart(4, '0')}.txt`, `payload-${index}`, {
        key: `doc:${String(index).padStart(4, '0')}`,
      })
    );

    const listFiles: ListSliceFiles = async () => ({
      files: allFiles,
      omissions: ['Fișier lipsă'],
    });

    const dispatch = createOrganizationExportDispatcher({ listFiles });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );

    expect(part1.state).toBe('done');
    expect((part1.entries as unknown[]).length).toBe(1_000);
    expect(part1.omissions).toEqual(['Fișier lipsă']);
    expect(backend.partsTable).toHaveLength(2);

    const continuation = backend.partsTable[1]!;
    expect(continuation.part_order).toBe(0);
    expect(continuation.continuation).toBe(1);
    expect(continuation.cursor).toEqual({ afterKey: 'doc:0999' });
    expect(continuation.state).toBe('pending');
    expect(backend.sentQueue).toEqual([{ type: 'slice', exportId, partId: continuation.id }]);

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: continuation.id },
      { messageId: 'm2', attempts: 1 }
    );

    expect(continuation.state).toBe('done');
    expect((continuation.entries as unknown[]).length).toBe(5);
    expect(continuation.omissions).toEqual([]);
    expect(backend.sentQueue).toEqual([
      { type: 'slice', exportId, partId: continuation.id },
      { type: 'join', exportId },
    ]);
  });

  it('does not throw after complete_organization_export_part records the slice when queue send fails', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const backend = createFakeBackend({
      onQueueSend: async () => {
        throw new Error('queue temporarily down');
      },
    });
    const exportRow = backend.seedExport();
    const part1 = backend.seedPart({ id: part1Id });

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({
        files: [makeFile('Clienți/Alfa SRL/a.txt', 'ok')],
        omissions: [],
      }),
    });

    const msg = {
      id: 'm1',
      body: { type: 'slice', exportId, partId: part1Id },
      attempts: 4,
      acked: false,
      retried: false,
      ack() {
        this.acked = true;
      },
      retry() {
        this.retried = true;
      },
    };

    await consumeOrganizationExportBatch({ messages: [msg] }, backend.env, backend.deps, dispatch);

    expect(part1.state).toBe('done');
    expect(exportRow.state).toBe('preparing');
    expect(msg.acked).toBe(true);
    expect(msg.retried).toBe(false);
    expect(backend.sentAlerts).toEqual([]);
    errored.mockRestore();
  });

  it('caps read-ahead concurrency to six files and respects the memory budget', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    backend.seedPart({ id: part1Id });

    let activeReads = 0;
    let maxActiveReads = 0;
    const files: ArchiveFileSource[] = Array.from({ length: 12 }, (_, index) => {
      const payload = new Uint8Array(600);
      payload.fill(index);
      return {
        key: `file:${String(index).padStart(2, '0')}`,
        path: `Clienți/Alfa SRL/file-${index}.bin`,
        size: payload.byteLength,
        modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
        read: async () => {
          activeReads += 1;
          maxActiveReads = Math.max(maxActiveReads, activeReads);
          await new Promise((resolve) => setTimeout(resolve, 2));
          activeReads -= 1;
          return payload;
        },
      };
    });

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({ files, omissions: [] }),
      slice: { readAheadBudgetBytes: 1_800, chunkSize: 4096 },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );

    expect(maxActiveReads).toBeLessThanOrEqual(3);
  });

  it('re-sends untaken follow-on work when a delivery arrives for an already-done slice', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    backend.seedPart({ id: part1Id, part_order: 0, continuation: 0, state: 'done' });
    backend.seedPart({
      id: part2Id,
      part_order: 0,
      continuation: 1,
      state: 'pending',
      taken_at: null,
      cursor: { afterKey: 'doc:0999' },
    });

    const listFiles = vi.fn<ListSliceFiles>();
    const dispatch = createOrganizationExportDispatcher({ listFiles });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );

    expect(listFiles).not.toHaveBeenCalled();
    expect(backend.sentQueue).toEqual([{ type: 'slice', exportId, partId: part2Id }]);
  });

  it('cuts on written byte limit and duration limit without bumping last_progressed_at on failed retries', async () => {
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(clockMs) });
    const exportRow = backend.seedExport({
      first_slice_taken_at: '2026-12-20T11:00:00.000Z',
      last_progressed_at: '2026-12-20T11:00:00.000Z',
    });
    const part1 = backend.seedPart({ id: part1Id, part_order: 0 });
    const part2 = backend.seedPart({
      id: part2Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
      part_order: 1,
    });

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async (_deps, target) => {
        if (target.sliceKind === 'library') {
          return {
            files: [
              {
                key: 'lib:fail',
                path: 'Biblioteca/fail.txt',
                size: 10,
                modifiedAt: new Date(clockMs),
                read: async () => {
                  throw new Error('storage read failed');
                },
              },
            ],
            omissions: [],
          };
        }
        return {
          files: [
            makeFile('Clienți/Alfa SRL/a.bin', 'a'.repeat(120)),
            makeFile('Clienți/Alfa SRL/b.bin', 'b'.repeat(120)),
            makeFile('Clienți/Alfa SRL/c.bin', 'c'.repeat(120)),
          ],
          omissions: [],
        };
      },
      slice: { maxBytes: 150, now: () => new Date(clockMs) },
    });

    await expect(
      dispatch(
        backend.deps,
        { type: 'slice', exportId, partId: part2Id },
        { messageId: 'm-fail', attempts: 1 }
      )
    ).rejects.toThrow('storage read failed');

    expect(part2.taken_at).toBe('2026-12-20T12:00:00.000Z');
    expect(exportRow.last_progressed_at).toBe('2026-12-20T11:00:00.000Z');

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm-bytes', attempts: 1 }
    );

    expect(part1.state).toBe('done');
    expect((part1.entries as unknown[]).length).toBe(1);
    const continuation = backend.partsTable.find((p) => p.continuation === 1)!;
    expect(continuation.cursor).toEqual({ afterKey: 'file:Clienți/Alfa SRL/a.bin' });

    const durationDispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({
        files: [
          makeFile('Clienți/Alfa SRL/a.bin', 'a'),
          {
            key: 'file:Clienți/Alfa SRL/b.bin',
            path: 'Clienți/Alfa SRL/b.bin',
            size: 1,
            modifiedAt: new Date(clockMs),
            read: async () => {
              clockMs += 10 * 60 * 1000;
              return utf8('b');
            },
          },
          makeFile('Clienți/Alfa SRL/c.bin', 'c'),
        ],
        omissions: [],
      }),
      slice: { now: () => new Date(clockMs) },
    });

    await durationDispatch(
      backend.deps,
      { type: 'slice', exportId, partId: continuation.id },
      { messageId: 'm-time', attempts: 1 }
    );

    expect(continuation.state).toBe('done');
    expect((continuation.entries as unknown[]).length).toBe(1);
    const continuation2 = backend.partsTable.find((p) => p.continuation === 2)!;
    expect(continuation2.cursor).toEqual({ afterKey: 'file:Clienți/Alfa SRL/b.bin' });
  });

  it('bounds in-flight memory for size: null sources using their cap while always admitting the first file', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    backend.seedPart({ id: part1Id });

    let activeUnknown = 0;
    let maxActiveUnknown = 0;
    const files: ArchiveFileSource[] = Array.from({ length: 4 }, (_, index) => ({
      key: `doc:${index}`,
      path: `Clienți/Alfa SRL/unknown-${index}.pdf`,
      size: null,
      maxBytes: 20 * 1024 * 1024,
      modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
      read: async () => {
        activeUnknown += 1;
        maxActiveUnknown = Math.max(maxActiveUnknown, activeUnknown);
        await new Promise((resolve) => setTimeout(resolve, 2));
        activeUnknown -= 1;
        return new Uint8Array(64);
      },
    }));

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({ files, omissions: [] }),
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm-unknown', attempts: 1 }
    );

    expect(maxActiveUnknown).toBe(1);
  });

  it('handles RPC errors after commit: keeps chunks when our attempt won, deletes when another won, leaves and rethrows when pending', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});

    {
      const backend = createFakeBackend({
        onCompletePartRpc: (_args, commit) => {
          commit();
          return new Response('Gateway Timeout', { status: 504 });
        },
      });
      backend.seedExport();
      const part1 = backend.seedPart({ id: part1Id });
      const dispatch = createOrganizationExportDispatcher({
        listFiles: async () => ({
          files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
          omissions: [],
        }),
        slice: { createAttemptId: () => 'our-attempt' },
      });

      await dispatch(
        backend.deps,
        { type: 'slice', exportId, partId: part1Id },
        { messageId: 'm1', attempts: 1 }
      );

      expect(part1.state).toBe('done');
      expect(part1.attempt_id).toBe('our-attempt');
      expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/our-attempt/0`)).toBe(true);
      expect(backend.deletedStoragePaths).toEqual([]);
      expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);
    }

    {
      const backend = createFakeBackend({
        onCompletePartRpc: () => {
          const part = backend.partsTable.find((p) => p.id === part1Id)!;
          part.state = 'done';
          part.attempt_id = 'other-attempt';
          return new Response('Gateway Timeout', { status: 504 });
        },
      });
      backend.seedExport();
      backend.seedPart({ id: part1Id });
      const dispatch = createOrganizationExportDispatcher({
        listFiles: async () => ({
          files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
          omissions: [],
        }),
        slice: { createAttemptId: () => 'losing-attempt' },
      });

      await dispatch(
        backend.deps,
        { type: 'slice', exportId, partId: part1Id },
        { messageId: 'm2', attempts: 1 }
      );

      expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/losing-attempt/0`)).toBe(
        false
      );
      expect(backend.deletedStoragePaths).toContain(
        `parts/${exportId}/${part1Id}/losing-attempt/0`
      );
    }

    {
      const backend = createFakeBackend({
        onCompletePartRpc: () => new Response('Gateway Timeout', { status: 504 }),
      });
      backend.seedExport();
      const part1 = backend.seedPart({ id: part1Id });
      const dispatch = createOrganizationExportDispatcher({
        listFiles: async () => ({
          files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
          omissions: [],
        }),
        slice: { createAttemptId: () => 'pending-attempt' },
      });

      await expect(
        dispatch(
          backend.deps,
          { type: 'slice', exportId, partId: part1Id },
          { messageId: 'm3', attempts: 1 }
        )
      ).rejects.toThrow();

      expect(part1.state).toBe('pending');
      expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/pending-attempt/0`)).toBe(
        true
      );
      expect(backend.deletedStoragePaths).toEqual([]);
    }

    errored.mockRestore();
  });

  it('continues stably by key when rows are added or removed between parts and passes existingPaths and folders', async () => {
    const backend = createFakeBackend();
    backend.seedExport({ kinds: ['employees'] });
    const part1 = backend.seedPart({ id: part1Id, part_order: 0 });

    const seenContexts: (SliceListingContext | undefined)[] = [];
    let rows = [
      makeFile('Clienți/Alfa SRL/a.txt', 'A', { key: 'k:02' }),
      makeFile('Clienți/Alfa SRL/b.txt', 'B', { key: 'k:04' }),
      makeFile('Clienți/Alfa SRL/c.txt', 'C', { key: 'k:06' }),
      makeFile('Clienți/Alfa SRL/d.txt', 'D', { key: 'k:08' }),
    ];

    const listFiles: ListSliceFiles = async (_deps, _target, _exportRow, context) => {
      seenContexts.push(context);
      return {
        files: rows,
        omissions: [],
        folders: { 'emp-1': 'Clienți/Alfa SRL/Lucrători/Popescu Ion' },
      };
    };

    const dispatch = createOrganizationExportDispatcher({
      listFiles,
      slice: { maxFiles: 2 },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );

    expect((part1.entries as { name: string }[]).map((e) => e.name)).toEqual([
      'Clienți/Alfa SRL/a.txt',
      'Clienți/Alfa SRL/b.txt',
    ]);
    const contMsg = backend.sentQueue.shift()!;
    expect(contMsg.type).toBe('slice');
    const contPart = backend.partsTable.find((p) => p.continuation === 1)!;
    expect(contPart.cursor).toEqual({
      afterKey: 'k:04',
      folders: { 'emp-1': 'Clienți/Alfa SRL/Lucrători/Popescu Ion' },
    });

    rows = [
      makeFile('Clienți/Alfa SRL/early.txt', 'E', { key: 'k:01' }),
      makeFile('Clienți/Alfa SRL/b.txt', 'B', { key: 'k:04' }),
      makeFile('Clienți/Alfa SRL/c.txt', 'C', { key: 'k:06' }),
      makeFile('Clienți/Alfa SRL/mid.txt', 'M', { key: 'k:07' }),
      makeFile('Clienți/Alfa SRL/d.txt', 'D', { key: 'k:08' }),
    ];

    await dispatch(backend.deps, contMsg, { messageId: 'm2', attempts: 1 });
    const cont2Msg = backend.sentQueue.shift()!;
    expect(cont2Msg.type).toBe('slice');
    await dispatch(backend.deps, cont2Msg, { messageId: 'm3', attempts: 1 });

    const allRecordedNames = backend.partsTable
      .sort((a, b) => a.continuation - b.continuation)
      .flatMap((p) => (p.entries as { name: string }[]).map((e) => e.name));
    expect(allRecordedNames).toEqual([
      'Clienți/Alfa SRL/a.txt',
      'Clienți/Alfa SRL/b.txt',
      'Clienți/Alfa SRL/c.txt',
      'Clienți/Alfa SRL/mid.txt',
      'Clienți/Alfa SRL/d.txt',
    ]);
    expect(seenContexts[1]).toEqual({
      afterKey: 'k:04',
      folders: { 'emp-1': 'Clienți/Alfa SRL/Lucrători/Popescu Ion' },
      existingPaths: ['Clienți/Alfa SRL/a.txt', 'Clienți/Alfa SRL/b.txt'],
    });
  });

  it('skips missing and over-limit files as Romanian omissions, keeps docs with missing annexes, and still throws other errors', async () => {
    const backend = createFakeBackend();
    const exportRow = backend.seedExport({ kinds: ['client_documentation'] });
    backend.seedPart({ id: part1Id, part_order: 0 });

    const missingStorageError = new ApiError('service_unavailable', 'missing');
    missingStorageError.diagnosticCode = 'storage.404';
    const overLimitError = ApiError.conflict('dossier_too_large', 'too large');
    const transientError = new ApiError('service_unavailable', 'temporary');
    transientError.diagnosticCode = 'storage.503';

    const listFiles: ListSliceFiles = async () => ({
      files: [
        {
          key: 'k:1',
          path: 'Clienți/Alfa SRL/lipsa.pdf',
          size: null,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async () => {
            throw missingStorageError;
          },
        },
        {
          key: 'k:2',
          path: 'Clienți/Alfa SRL/anexa-lipsa.docx',
          size: null,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async (reportOmission) => {
            reportOmission?.(
              'Clienți/Alfa SRL/anexa-lipsa.docx: anexa 1 (Lucru la înălțime) nu se mai află în bibliotecă și a fost omisă din document.'
            );
            return utf8('main-docx-bytes');
          },
        },
        {
          key: 'k:3',
          path: 'Clienți/Alfa SRL/minte-marimea.pdf',
          size: 5,
          maxBytes: 100,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async () => utf8('way more than five bytes'),
        },
        {
          key: 'k:4',
          path: 'Clienți/Alfa SRL/depaseste-limita.pdf',
          size: 100,
          maxBytes: 100,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async () => {
            throw overLimitError;
          },
        },
      ],
      omissions: ['Factura SSMUSOR-0001: PDF-ul nu este salvat încă.'],
    });

    const dispatch = createOrganizationExportDispatcher({
      listFiles,
      slice: { maxFiles: 2 },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );
    const contMsg = backend.sentQueue.shift()!;
    await dispatch(backend.deps, contMsg, { messageId: 'm2', attempts: 1 });
    const joinMsg = backend.sentQueue.shift()!;
    expect(joinMsg).toEqual({ type: 'join', exportId });

    await dispatch(backend.deps, joinMsg, { messageId: 'j1', attempts: 1 });

    expect(exportRow.state).toBe('ready');
    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    const manifest = strFromU8(extracted['Cuprins.txt']!);
    expect(manifest).toContain('Factura SSMUSOR-0001: PDF-ul nu este salvat încă.');
    expect(manifest).toContain('Clienți/Alfa SRL/lipsa.pdf: fișierul lipsește din stocare.');
    expect(manifest).toContain(
      'Clienți/Alfa SRL/anexa-lipsa.docx: anexa 1 (Lucru la înălțime) nu se mai află în bibliotecă și a fost omisă din document.'
    );
    expect(manifest).toContain(
      'Clienți/Alfa SRL/minte-marimea.pdf: fișierul nu a putut fi exportat deoarece depășește dimensiunea permisă.'
    );
    expect(manifest).toContain(
      'Clienți/Alfa SRL/depaseste-limita.pdf: fișierul nu a putut fi exportat deoarece depășește dimensiunea permisă.'
    );
    expect(Object.keys(extracted).sort()).toEqual([
      'Clienți/Alfa SRL/anexa-lipsa.docx',
      'Cuprins.txt',
    ]);
    expect(strFromU8(extracted['Clienți/Alfa SRL/anexa-lipsa.docx']!)).toBe('main-docx-bytes');

    const retryBackend = createFakeBackend();
    retryBackend.seedExport({ kinds: ['client_documentation'] });
    retryBackend.seedPart({ id: part1Id, part_order: 0 });
    const retryDispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({
        files: [
          {
            key: 'k:1',
            path: 'Clienți/Alfa SRL/transient.pdf',
            size: null,
            modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
            read: async () => {
              throw transientError;
            },
          },
        ],
        omissions: [],
      }),
    });
    await expect(
      retryDispatch(
        retryBackend.deps,
        { type: 'slice', exportId, partId: part1Id },
        { messageId: 'm-retry', attempts: 1 }
      )
    ).rejects.toBe(transientError);
  });
});

describe('organization export engine: join', () => {
  it('assembles two parts and a continuation into a valid zip verified with fflate, cleans parts and emails the owner', async () => {
    const nowIso = '2026-12-20T12:15:00.000Z';
    const backend = createFakeBackend({
      organizationName: 'Șantier Sigur SRL',
      requesterName: 'Ion Ionescu',
      now: () => new Date(nowIso),
    });
    const exportRow = backend.seedExport({
      kinds: ['client_documentation', 'invoices'],
      include_archived: true,
    });
    backend.seedPart({ id: part1Id, slice_kind: 'client', client_id: client1Id, part_order: 0 });
    backend.seedPart({
      id: part2Id,
      slice_kind: 'invoices',
      client_id: null,
      folder_name: null,
      part_order: 1,
    });

    const listFiles: ListSliceFiles = async (_deps, target) => {
      if (target.sliceKind === 'client') {
        return {
          files: [
            makeFile('Clienți/Alfa SRL/Documentație SSM/Instrucțiuni - rev. 1.pdf', 'ssm-pdf-1'),
            makeFile('Clienți/Alfa SRL/Documentație SU/Plan apărare.docx', 'su-docx-2'),
            makeFile('Clienți/Alfa SRL/Lucrători/Registru lucrători.csv', 'Nume;Prenume\nPop;Ana'),
          ],
          omissions: [],
        };
      }
      return {
        files: [makeFile('Facturi/SSMUSOR-0042.pdf', 'invoice-42-bytes')],
        omissions: ['Factura SSMUSOR-0043 nu are PDF salvat.'],
      };
    };

    const dispatch = createOrganizationExportDispatcher({
      listFiles,
      slice: { maxFiles: 2, chunkSize: 120, now: () => new Date(nowIso) },
      join: { chunkSize: 256, now: () => new Date(nowIso) },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 'm1', attempts: 1 }
    );
    const continuationMsg = backend.sentQueue.shift()!;
    expect(continuationMsg.type).toBe('slice');

    await dispatch(backend.deps, continuationMsg, { messageId: 'm2', attempts: 1 });
    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part2Id },
      { messageId: 'm3', attempts: 1 }
    );

    const joinMsg = backend.sentQueue.shift()!;
    expect(joinMsg).toEqual({ type: 'join', exportId });

    await dispatch(backend.deps, joinMsg, { messageId: 'm4', attempts: 1 });

    expect(exportRow.state).toBe('ready');
    expect(exportRow.ready_at).toBe(nowIso);
    expect(exportRow.expires_at).toBe(retentionExpiresAt(nowIso));
    expect(exportRow.parts_cleaned_at).toBe(nowIso);
    expect(exportRow.storage_path).toMatch(
      new RegExp(`^archives/${exportId}/[^/]+/Santier Sigur SRL - arhiva 20\\.12\\.2026\\.zip$`)
    );
    expect(
      [...backend.storageObjects.keys()].filter((key) => key.startsWith(`parts/${exportId}/`))
    ).toEqual([]);

    expect(backend.tusCreates).toHaveLength(1);
    expect(backend.tusCreates[0]!.metadata).toEqual({
      bucketName: 'organization-exports',
      objectName: exportRow.storage_path!,
      contentType: 'application/zip',
      cacheControl: '3600',
    });
    expect(backend.tusCreates[0]!.headers.get('x-upsert')).toBe('false');
    expect(backend.tusCreates[0]!.totalLength).toBe(exportRow.size_bytes);

    const archiveBytes = backend.storageObjects.get(exportRow.storage_path!)!;
    expect(archiveBytes.byteLength).toBe(exportRow.size_bytes);

    const extracted = unzipSync(archiveBytes);
    expect(Object.keys(extracted).sort()).toEqual([
      'Clienți/Alfa SRL/Documentație SSM/Instrucțiuni - rev. 1.pdf',
      'Clienți/Alfa SRL/Documentație SU/Plan apărare.docx',
      'Clienți/Alfa SRL/Lucrători/Registru lucrători.csv',
      'Cuprins.txt',
      'Facturi/SSMUSOR-0042.pdf',
    ]);
    expect(
      strFromU8(extracted['Clienți/Alfa SRL/Documentație SSM/Instrucțiuni - rev. 1.pdf']!)
    ).toBe('ssm-pdf-1');
    expect(strFromU8(extracted['Clienți/Alfa SRL/Documentație SU/Plan apărare.docx']!)).toBe(
      'su-docx-2'
    );
    expect(strFromU8(extracted['Clienți/Alfa SRL/Lucrători/Registru lucrători.csv']!)).toBe(
      'Nume;Prenume\nPop;Ana'
    );
    expect(strFromU8(extracted['Facturi/SSMUSOR-0042.pdf']!)).toBe('invoice-42-bytes');

    const manifest = strFromU8(extracted['Cuprins.txt']!);
    expect(manifest).toContain('Șantier Sigur SRL');
    expect(manifest).toContain('Ion Ionescu');
    expect(manifest).toContain('20.12.2026');
    expect(manifest).toContain('Documentația clienților');
    expect(manifest).toContain('Facturile');
    expect(manifest).toContain('Număr de fișiere: 4');
    expect(manifest).toContain('Factura SSMUSOR-0043 nu are PDF salvat.');

    expect(backend.sentEmails).toEqual([
      {
        to: 'owner@exemplu.ro',
        organizationName: 'Șantier Sigur SRL',
        exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
        kind: 'ready',
        kinds: ['client_documentation', 'invoices'],
        includeArchived: true,
        sizeBytes: archiveBytes.byteLength,
        expiresOn: '2026-12-27',
      },
    ]);
  });

  it('resumes after hitting the 13-minute limit and produces byte-identical output with the same manifest', async () => {
    async function runAll(simulatePause: boolean) {
      let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
      let patchCount = 0;
      const backend = createFakeBackend({
        now: () => new Date(clockMs),
        onTusPatch: () => {
          patchCount += 1;
          if (simulatePause && patchCount === 2) {
            clockMs += 13 * 60 * 1000;
          }
        },
      });
      const exportRow = backend.seedExport({ kinds: ['client_documentation'] });
      backend.seedPart({ id: part1Id, slice_kind: 'client', client_id: client1Id, part_order: 0 });
      backend.seedPart({ id: part2Id, slice_kind: 'client', client_id: client2Id, part_order: 1 });

      const listFiles: ListSliceFiles = async (_deps, target) => ({
        files:
          target.clientId === client1Id
            ? [makeFile('Clienți/Alfa SRL/a.bin', 'A'.repeat(400))]
            : [makeFile('Clienți/Beta SRL/b.bin', 'B'.repeat(400))],
        omissions: [],
      });

      let holderSeq = 0;
      const dispatch = createOrganizationExportDispatcher({
        listFiles,
        slice: { chunkSize: 200, now: () => new Date(clockMs) },
        join: {
          chunkSize: 256,
          now: () => new Date(clockMs),
          createLeaseHolder: () => `holder-${++holderSeq}`,
        },
      });

      await dispatch(
        backend.deps,
        { type: 'slice', exportId, partId: part1Id },
        { messageId: 's1', attempts: 1 }
      );
      await dispatch(
        backend.deps,
        { type: 'slice', exportId, partId: part2Id },
        { messageId: 's2', attempts: 1 }
      );

      const joinStart = backend.sentQueue.shift()!;
      expect(joinStart).toEqual({ type: 'join', exportId });

      await dispatch(backend.deps, joinStart, { messageId: 'j1', attempts: 1 });

      if (simulatePause) {
        expect(exportRow.state).toBe('preparing');
        expect(exportRow.cuprins_bytes).not.toBeNull();
        expect(exportRow.cuprins_modified_at).toBe('2026-12-20T12:00:00.000Z');
        expect(backend.sentQueue).toEqual([{ type: 'join', exportId, leaseHolder: 'holder-1' }]);

        clockMs += 10_000;
        const continuation = backend.sentQueue.shift()!;
        await dispatch(backend.deps, continuation, { messageId: 'j2', attempts: 1 });
        expect(backend.tusHeads.length).toBeGreaterThanOrEqual(1);
        expect(backend.tusCreates).toHaveLength(1);
      }

      expect(exportRow.state).toBe('ready');
      return {
        bytes: backend.storageObjects.get(exportRow.storage_path!)!,
        cuprinsModifiedAt: exportRow.cuprins_modified_at,
      };
    }

    const uninterrupted = await runAll(false);
    const resumed = await runAll(true);

    expect(resumed.cuprinsModifiedAt).toBe(uninterrupted.cuprinsModifiedAt);
    expect(resumed.bytes).toEqual(uninterrupted.bytes);

    const extracted = unzipSync(resumed.bytes);
    expect(strFromU8(extracted['Clienți/Alfa SRL/a.bin']!)).toBe('A'.repeat(400));
    expect(strFromU8(extracted['Clienți/Beta SRL/b.bin']!)).toBe('B'.repeat(400));
  });

  it('recovers from a TUS 409 offset conflict by asking HEAD and continuing without failing', async () => {
    let injectedConflict = false;
    const backend = createFakeBackend({
      onTusPatch: (session, _call, bytes, patchIndex) => {
        if (!injectedConflict && patchIndex === 1) {
          injectedConflict = true;
          const committed = bytes.subarray(0, Math.floor(bytes.byteLength / 2));
          session.buffer.set(committed, session.offset);
          session.offset += committed.byteLength;
          return new Response(null, { status: 409, headers: { 'Tus-Resumable': '1.0.0' } });
        }
        return undefined;
      },
    });
    const exportRow = backend.seedExport({ kinds: ['library'] });
    backend.seedPart({ id: part1Id, slice_kind: 'library', client_id: null, folder_name: null });

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({
        files: [makeFile('Biblioteca/Instructiune.docx', 'D'.repeat(700))],
        omissions: [],
      }),
      slice: { chunkSize: 300 },
      join: { chunkSize: 256 },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 's1', attempts: 1 }
    );
    await dispatch(backend.deps, backend.sentQueue.shift()!, { messageId: 'j1', attempts: 1 });

    expect(injectedConflict).toBe(true);
    expect(backend.tusPatches.some((p) => p.status === 409)).toBe(true);
    expect(backend.tusHeads.length).toBeGreaterThanOrEqual(1);
    expect(exportRow.state).toBe('ready');

    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    expect(strFromU8(extracted['Biblioteca/Instructiune.docx']!)).toBe('D'.repeat(700));
  });

  it('retries a join delivery after 150s while another holder holds a live lease, and acks when no longer preparing', async () => {
    const nowMs = Date.parse('2026-12-20T12:01:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(nowMs) });
    const exportRow = backend.seedExport({
      join_started_at: '2026-12-20T12:00:00.000Z',
      join_lease_holder: 'active-holder',
      join_lease_heartbeat_at: '2026-12-20T12:00:30.000Z',
    });
    backend.seedPart({ id: part1Id, state: 'done', chunks: [], entries: [], omissions: [] });

    const dispatch = createOrganizationExportDispatcher({
      join: { now: () => new Date(nowMs), createLeaseHolder: () => 'challenger-holder' },
    });

    const msg1 = {
      id: 'j1',
      body: { type: 'join', exportId },
      attempts: 1,
      acked: false,
      retried: [] as { delaySeconds?: number }[],
      ack() {
        this.acked = true;
      },
      retry(opts?: { delaySeconds?: number }) {
        this.retried.push(opts ?? {});
      },
    };
    const msg2 = {
      id: 'j2',
      body: { type: 'join', exportId, leaseHolder: 'stale-other-holder' },
      attempts: 1,
      acked: false,
      retried: [] as { delaySeconds?: number }[],
      ack() {
        this.acked = true;
      },
      retry(opts?: { delaySeconds?: number }) {
        this.retried.push(opts ?? {});
      },
    };

    await consumeOrganizationExportBatch(
      { messages: [msg1, msg2] },
      backend.env,
      backend.deps,
      dispatch
    );

    expect(msg1.acked).toBe(true);
    expect(msg1.retried).toEqual([]);
    expect(msg2.acked).toBe(true);
    expect(msg2.retried).toEqual([]);
    expect(backend.sentQueueCalls).toEqual([
      {
        body: { type: 'join', exportId },
        options: { delaySeconds: joinLiveLeaseRetryDelaySeconds },
      },
      {
        body: { type: 'join', exportId },
        options: { delaySeconds: joinLiveLeaseRetryDelaySeconds },
      },
    ]);
    expect(exportRow.join_lease_holder).toBe('active-holder');
    expect(exportRow.state).toBe('preparing');
    expect(backend.tusCreates).toHaveLength(0);
    expect(backend.tusHeads).toHaveLength(0);
    expect(backend.tusPatches).toHaveLength(0);

    exportRow.state = 'ready';
    backend.sentQueueCalls.length = 0;
    const msgDone = {
      id: 'j3',
      body: { type: 'join', exportId },
      attempts: 1,
      acked: false,
      retried: [] as { delaySeconds?: number }[],
      ack() {
        this.acked = true;
      },
      retry(opts?: { delaySeconds?: number }) {
        this.retried.push(opts ?? {});
      },
    };
    await consumeOrganizationExportBatch(
      { messages: [msgDone] },
      backend.env,
      backend.deps,
      dispatch
    );
    expect(msgDone.acked).toBe(true);
    expect(msgDone.retried).toEqual([]);
    expect(backend.sentQueueCalls).toEqual([]);
  });

  it('takes over a stale lease older than two minutes and completes the join', async () => {
    const nowMs = Date.parse('2026-12-20T12:05:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(nowMs) });
    const exportRow = backend.seedExport({
      kinds: ['library'],
      join_started_at: '2026-12-20T12:00:00.000Z',
      join_lease_holder: 'crashed-holder',
      join_lease_heartbeat_at: '2026-12-20T12:02:59.000Z',
    });
    backend.seedPart({
      id: part1Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
      state: 'done',
      chunks: [],
      entries: [],
      omissions: [],
    });

    const dispatch = createOrganizationExportDispatcher({
      join: { now: () => new Date(nowMs), createLeaseHolder: () => 'recovery-holder' },
    });

    await dispatch(backend.deps, { type: 'join', exportId }, { messageId: 'j1', attempts: 1 });

    expect(backend.finalizedLeaseHolders).toEqual(['recovery-holder']);
    expect(exportRow.join_lease_holder).toBeNull();
    expect(exportRow.join_lease_heartbeat_at).toBeNull();
    expect(exportRow.state).toBe('ready');
    expect(backend.tusCreates).toHaveLength(1);
    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    expect(strFromU8(extracted['Cuprins.txt']!)).toContain('Număr de fișiere: 0');
  });

  it('fails the export with reason too_large when total archive length exceeds 5 GiB', async () => {
    const backend = createFakeBackend();
    const exportRow = backend.seedExport({
      kinds: ['client_documentation'],
      join_started_at: '2026-12-20T12:00:00.000Z',
    });
    const chunkPath = `parts/${exportId}/${part1Id}/attempt-1/0`;
    backend.storageObjects.set(chunkPath, utf8('stub'));
    backend.seedPart({
      id: part1Id,
      state: 'done',
      chunks: [{ path: chunkPath, size: maxArchiveSizeBytes + 1 }],
      entries: [],
      omissions: [],
    });

    const dispatch = createOrganizationExportDispatcher();
    await dispatch(backend.deps, { type: 'join', exportId }, { messageId: 'j1', attempts: 1 });

    expect(exportRow.state).toBe('failed');
    expect(exportRow.failed_at).not.toBeNull();
    expect(exportRow.parts_cleaned_at).toBeNull();
    expect(backend.storageObjects.has(chunkPath)).toBe(false);
    expect(backend.tusCreates).toHaveLength(0);
    expect(backend.sentAlerts).toHaveLength(1);
    expect(backend.sentAlerts[0]!.lines).toContain('Reason: too_large');
    expect(backend.sentEmails).toEqual([
      {
        to: 'owner@exemplu.ro',
        organizationName: 'Prevenire Plus SRL',
        exportUrl: 'https://app.ssmusor.ro/organizatie/export-date',
        kind: 'failed',
      },
    ]);
  });

  it('releases its lease on a transient PATCH failure so a retry 30s later resumes immediately', async () => {
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    let failedOnce = false;
    const backend = createFakeBackend({
      now: () => new Date(clockMs),
      onTusPatch: (_session, _call, _bytes, patchIndex) => {
        if (!failedOnce && patchIndex === 1) {
          failedOnce = true;
          return new Response('temporary outage', { status: 503 });
        }
        return undefined;
      },
    });
    const exportRow = backend.seedExport({ kinds: ['library'] });
    backend.seedPart({ id: part1Id, slice_kind: 'library', client_id: null, folder_name: null });

    const dispatch = createOrganizationExportDispatcher({
      listFiles: async () => ({
        files: [makeFile('Biblioteca/Instructiune.docx', 'R'.repeat(600))],
        omissions: [],
      }),
      slice: { chunkSize: 300, now: () => new Date(clockMs) },
      join: { chunkSize: 256, now: () => new Date(clockMs) },
    });

    await dispatch(
      backend.deps,
      { type: 'slice', exportId, partId: part1Id },
      { messageId: 's1', attempts: 1 }
    );
    const joinMsg = backend.sentQueue.shift()!;

    await expect(dispatch(backend.deps, joinMsg, { messageId: 'j1', attempts: 1 })).rejects.toThrow(
      'TUS PATCH failed with status 503'
    );

    expect(exportRow.join_lease_holder).toBeNull();
    expect(exportRow.join_lease_heartbeat_at).toBeNull();

    clockMs += 30_000;
    await dispatch(backend.deps, joinMsg, { messageId: 'j1', attempts: 2 });

    expect(exportRow.state).toBe('ready');
    expect(backend.tusHeads.length).toBeGreaterThanOrEqual(1);
    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    expect(strFromU8(extracted['Biblioteca/Instructiune.docx']!)).toBe('R'.repeat(600));
  });

  it('expires a prior ready archive and deletes its file when the replacement finalizes', async () => {
    const backend = createFakeBackend();
    const priorPath = `archives/${priorExportId}/old.zip`;
    backend.storageObjects.set(priorPath, utf8('old-zip-bytes'));
    const priorRow = backend.seedExport({
      id: priorExportId,
      state: 'ready',
      ready_at: '2026-12-18T10:00:00.000Z',
      expires_at: '2026-12-25T10:00:00.000Z',
      size_bytes: 13,
      storage_path: priorPath,
    });
    const exportRow = backend.seedExport({
      kinds: ['library'],
      join_started_at: '2026-12-20T12:00:00.000Z',
    });
    backend.seedPart({
      id: part1Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
      state: 'done',
      chunks: [],
      entries: [],
      omissions: [],
    });

    const dispatch = createOrganizationExportDispatcher();
    await dispatch(backend.deps, { type: 'join', exportId }, { messageId: 'j1', attempts: 1 });

    expect(exportRow.state).toBe('ready');
    expect(priorRow.state).toBe('expired');
    expect(priorRow.file_deleted_at).toBe(exportRow.ready_at);
    expect(backend.storageObjects.has(priorPath)).toBe(false);
    expect(backend.deletedStoragePaths).toContain(priorPath);
    expect(backend.storageObjects.has(exportRow.storage_path!)).toBe(true);
    expect(backend.sentEmails).toHaveLength(1);
    expect(backend.sentEmails[0]!.kind).toBe('ready');
  });

  it('still completes and emails when deleting the replaced archive file fails', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const priorPath = `archives/${priorExportId}/old.zip`;
    const backend = createFakeBackend({
      onStorageDelete: (prefixes) => {
        if (prefixes.includes(priorPath)) {
          return new Response('Storage error', { status: 500 });
        }
        return undefined;
      },
    });
    backend.storageObjects.set(priorPath, utf8('old-zip-bytes'));
    const priorRow = backend.seedExport({
      id: priorExportId,
      state: 'ready',
      ready_at: '2026-12-18T10:00:00.000Z',
      expires_at: '2026-12-25T10:00:00.000Z',
      size_bytes: 13,
      storage_path: priorPath,
    });
    const exportRow = backend.seedExport({
      kinds: ['library'],
      join_started_at: '2026-12-20T12:00:00.000Z',
    });
    backend.seedPart({
      id: part1Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
      state: 'done',
      chunks: [],
      entries: [],
      omissions: [],
    });

    const dispatch = createOrganizationExportDispatcher();
    await dispatch(backend.deps, { type: 'join', exportId }, { messageId: 'j1', attempts: 1 });

    expect(exportRow.state).toBe('ready');
    expect(priorRow.state).toBe('expired');
    expect(priorRow.file_deleted_at).toBeNull();
    expect(backend.sentEmails).toHaveLength(1);
    expect(backend.sentEmails[0]!.kind).toBe('ready');
    expect(errored).toHaveBeenCalledWith(expect.stringContaining('left for nightly clean-up'));
    errored.mockRestore();
  });

  it('finalizes, sends the ready email before deleting parts, and still succeeds if post-finalize parts cleanup fails', async () => {
    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    const events: string[] = [];
    const partChunkPath = `parts/${exportId}/${part1Id}/att-1/0`;

    const backend = createFakeBackend({
      onFinalizeRpc: () => {
        events.push('finalize');
      },
      onSendEmail: () => {
        events.push('email');
      },
      onStorageDelete: (prefixes) => {
        if (prefixes.includes(partChunkPath)) {
          events.push('delete-parts');
          return new Response('Storage error', { status: 500 });
        }
        return undefined;
      },
    });
    backend.storageObjects.set(partChunkPath, utf8('part-bytes'));
    const exportRow = backend.seedExport({
      kinds: ['library'],
      join_started_at: '2026-12-20T12:00:00.000Z',
    });
    backend.seedPart({
      id: part1Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
      state: 'done',
      chunks: [],
      entries: [],
      omissions: [],
    });

    const dispatch = createOrganizationExportDispatcher();
    await dispatch(backend.deps, { type: 'join', exportId }, { messageId: 'j1', attempts: 1 });

    expect(events).toEqual(['finalize', 'email', 'delete-parts']);
    expect(exportRow.state).toBe('ready');
    expect(exportRow.parts_cleaned_at).toBeNull();
    expect(backend.sentEmails).toHaveLength(1);
    expect(backend.sentEmails[0]!.kind).toBe('ready');
    expect(errored).toHaveBeenCalledWith(expect.stringContaining('left for nightly clean-up'));
    errored.mockRestore();
  });
});
