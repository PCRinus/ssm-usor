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
import { csvFile } from './collect/paths';
import { retentionExpiresAt } from './expiry';
import {
  joinLiveLeaseRetryDelaySeconds,
  maxArchiveSizeBytes,
  runOrganizationExportJoin,
} from './join';
import {
  consumeOrganizationExportBatch,
  consumeOrganizationExportDeadLetters,
  lastDelivery,
  type OrganizationExportQueueDeps,
} from './queue';
import { runOrganizationExportSlice } from './slice';
import type { ArchiveFileSource, ListSliceFiles, SliceListing } from './slice-source';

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
  cuprins: string | null;
  upload_url: string | null;
  ready_at: string | null;
  expires_at: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  last_progressed_at: string;
  watchdog_resent_at: string | null;
  file_deleted_at: string | null;
  swept_at: string | null;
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
  state: 'pending' | 'done';
  attempt_id: string | null;
  chunks: unknown;
  entries: unknown;
  omissions: unknown;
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
  const exportPatches: Partial<FakeExportRow>[] = [];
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
  let nextTusSeq = 1;

  routeUpstream({
    'GET /rest/v1/organization_exports': (call) => filterRows(exportsTable, call.url),
    'PATCH /rest/v1/organization_exports': (call) => {
      const matched = filterRows(exportsTable, call.url);
      const patch = call.body as Partial<FakeExportRow>;
      exportPatches.push(patch);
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
        p_attempt_id?: string | null;
      };
      const commit = () => {
        const part = partsTable.find((p) => p.id === args.p_part_id);
        if (!part) {
          return [{ recorded: false, start_join: false, export_id: null }];
        }
        const exportRow = exportsTable.find((e) => e.id === part.export_id)!;
        if (exportRow.state !== 'preparing' || part.state !== 'pending') {
          return [{ recorded: false, start_join: false, export_id: exportRow.id }];
        }

        const nowIso = now().toISOString();
        part.state = 'done';
        part.chunks = args.p_chunks;
        part.entries = args.p_entries;
        part.omissions = args.p_omissions ?? [];
        part.attempt_id = args.p_attempt_id ?? part.attempt_id;

        exportRow.last_progressed_at = nowIso;

        let startJoin = false;
        if (
          exportRow.join_started_at === null &&
          !partsTable.some((p) => p.export_id === exportRow.id && p.state === 'pending')
        ) {
          exportRow.join_started_at = nowIso;
          exportRow.last_progressed_at = nowIso;
          startJoin = true;
        }

        return [{ recorded: true, start_join: startJoin, export_id: exportRow.id }];
      };

      if (options?.onCompletePartRpc) {
        const override = options.onCompletePartRpc(args, commit);
        if (override !== undefined) return override;
      }
      return commit();
    },
    'POST /rest/v1/rpc/fail_organization_export': (call) => {
      const args = call.body as {
        p_export_id: string;
        p_pending_part_id?: string;
        p_expected_lease_holder?: string;
      };
      const exportRow = exportsTable.find((e) => e.id === args.p_export_id);
      if (!exportRow || exportRow.state !== 'preparing') return false;
      if (
        args.p_pending_part_id &&
        partsTable.find((p) => p.id === args.p_pending_part_id)?.state !== 'pending'
      ) {
        return false;
      }
      if (
        args.p_expected_lease_holder !== undefined &&
        exportRow.join_lease_holder !== null &&
        exportRow.join_lease_holder !== args.p_expected_lease_holder &&
        now().getTime() - Date.parse(exportRow.join_lease_heartbeat_at!) < 2 * 60 * 1000
      ) {
        return false;
      }
      exportRow.state = 'failed';
      exportRow.failed_at = now().toISOString();
      return true;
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
      expect(call.init?.redirect).toBe('manual');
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
      expect(call.init?.redirect).toBe('manual');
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
      expect(call.init?.redirect).toBe('manual');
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
      cuprins: null,
      upload_url: null,
      ready_at: null,
      expires_at: null,
      size_bytes: null,
      storage_path: null,
      last_progressed_at: '2026-12-20T10:30:00.000Z',
      watchdog_resent_at: null,
      file_deleted_at: null,
      swept_at: null,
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
      state: 'pending',
      attempt_id: null,
      chunks: [],
      entries: [],
      omissions: [],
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
    exportPatches,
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
  options?: { size?: number | null; maxBytes?: number; modifiedAt?: Date }
): ArchiveFileSource {
  const bytes = typeof content === 'string' ? utf8(content) : content;
  return {
    path,
    size: options?.size === undefined ? bytes.byteLength : options.size,
    ...(options?.maxBytes !== undefined ? { maxBytes: options.maxBytes } : {}),
    modifiedAt: options?.modifiedAt ?? new Date('2026-12-20T11:00:00.000Z'),
    read: async () => bytes,
  };
}

describe('organization export engine: slices', () => {
  it('writes chunks under attempt paths, records the part and sends join after the last part', async () => {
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles, chunkSize: 128, createAttemptId: () => 'attempt-1' }
    );

    expect(part1.state).toBe('done');
    expect(part1.attempt_id).toBe('attempt-1');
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
    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part2Id },
      { listFiles, chunkSize: 128, createAttemptId: () => 'attempt-2' }
    );

    expect(part2.state).toBe('done');
    expect(part2.omissions).toEqual(['Factura SSMUSOR-0002 nu are PDF salvat.']);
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
    const nextAttemptId = () => `attempt-${++attemptSeq}`;

    const first = runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles, createAttemptId: nextAttemptId }
    );
    const second = runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles, createAttemptId: nextAttemptId }
    );

    await first;
    releaseSecond();
    await second;

    expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/attempt-1/0`)).toBe(true);
    expect(backend.storageObjects.has(`parts/${exportId}/${part1Id}/attempt-2/0`)).toBe(false);
    expect(backend.deletedStoragePaths).toContain(`parts/${exportId}/${part1Id}/attempt-2/0`);
    expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);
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

    await consumeOrganizationExportBatch(
      { messages: [msg] },
      backend.env,
      backend.deps,
      async (deps, message) => {
        if (message.type === 'slice') {
          await runOrganizationExportSlice(deps, message, {
            listFiles: async () => ({
              files: [makeFile('Clienți/Alfa SRL/a.txt', 'ok')],
              omissions: [],
            }),
          });
        }
      }
    );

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
        path: `Clienți/Alfa SRL/file-${String(index).padStart(2, '0')}.bin`,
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      {
        listFiles: async () => ({ files, omissions: [] }),
        readAheadBudgetBytes: 1_800,
        chunkSize: 4096,
      }
    );

    expect(maxActiveReads).toBe(3);

    const roomy = createFakeBackend();
    roomy.seedExport();
    roomy.seedPart({ id: part1Id });
    maxActiveReads = 0;
    await runOrganizationExportSlice(
      roomy.deps,
      { exportId, partId: part1Id },
      { listFiles: async () => ({ files, omissions: [] }) }
    );
    expect(maxActiveReads).toBe(6);
  });

  it('reads files of an expected size together, and still accepts one that is larger', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    const part = backend.seedPart({ id: part1Id });

    let activeReads = 0;
    let maxActiveReads = 0;
    const files: ArchiveFileSource[] = Array.from({ length: 4 }, (_, index) => ({
      path: `Clienți/Alfa SRL/sheet-${index}.pdf`,
      size: null,
      maxBytes: 20 * 1024 * 1024,
      expectedBytes: 64,
      modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
      read: async () => {
        activeReads += 1;
        maxActiveReads = Math.max(maxActiveReads, activeReads);
        await new Promise((resolve) => setTimeout(resolve, 2));
        activeReads -= 1;
        return new Uint8Array(index === 0 ? 4096 : 64);
      },
    }));

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles: async () => ({ files, omissions: [] }) }
    );

    expect(maxActiveReads).toBe(4);
    expect(part.state).toBe('done');
    expect(part.omissions).toEqual([]);
  });

  it('re-sends the join message when a delivery arrives for an already-done slice and join is untaken', async () => {
    const backend = createFakeBackend();
    backend.seedExport({
      join_started_at: '2026-12-20T12:00:00.000Z',
      join_lease_holder: null,
    });
    backend.seedPart({ id: part1Id, part_order: 0, state: 'done' });

    const listFiles = vi.fn<ListSliceFiles>();

    await runOrganizationExportSlice(backend.deps, { exportId, partId: part1Id }, { listFiles });

    expect(listFiles).not.toHaveBeenCalled();
    expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);
  });

  it('bounds in-flight memory for size: null storage sources using their cap while always admitting the first file', async () => {
    const backend = createFakeBackend();
    backend.seedExport();
    backend.seedPart({ id: part1Id });

    let activeUnknown = 0;
    let maxActiveUnknown = 0;
    const files: ArchiveFileSource[] = Array.from({ length: 4 }, (_, index) => ({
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles: async () => ({ files, omissions: [] }) }
    );

    expect(maxActiveUnknown).toBe(1);
  });

  it('exports generated CSV registers larger than 1 MiB without dropping them as over-limit', async () => {
    const backend = createFakeBackend();
    const exportRow = backend.seedExport({ kinds: ['employees'] });
    const part1 = backend.seedPart({ id: part1Id, part_order: 0 });

    const rowValue = 'Popescu Ion;Sudor;Atelier principal;Observații extinse pentru registru';
    const rows = Array.from({ length: 20_000 }, (_, i) => [`L-${i}`, rowValue]);
    const bigRegister = csvFile(
      'Clienți/Alfa SRL/Lucrători/Registru lucrători.csv',
      ['Cod', 'Detalii'],
      rows,
      new Date('2026-12-20T11:00:00.000Z')
    );

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles: async () => ({ files: [bigRegister], omissions: [] }) }
    );

    expect(part1.state).toBe('done');
    expect(part1.omissions).toEqual([]);
    const entries = part1.entries as { name: string; size: number }[];
    expect(entries).toHaveLength(1);
    expect(entries[0]!.size).toBeGreaterThan(1024 * 1024);

    await runOrganizationExportJoin(backend.deps, { exportId });

    expect(exportRow.state).toBe('ready');
    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    const registerBytes = extracted['Clienți/Alfa SRL/Lucrători/Registru lucrători.csv']!;
    expect(registerBytes.byteLength).toBeGreaterThan(1024 * 1024);
    expect(strFromU8(registerBytes)).toContain('L-19999');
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

      await runOrganizationExportSlice(
        backend.deps,
        { exportId, partId: part1Id },
        {
          listFiles: async () => ({
            files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
            omissions: [],
          }),
          createAttemptId: () => 'our-attempt',
        }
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

      await runOrganizationExportSlice(
        backend.deps,
        { exportId, partId: part1Id },
        {
          listFiles: async () => ({
            files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
            omissions: [],
          }),
          createAttemptId: () => 'losing-attempt',
        }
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

      await expect(
        runOrganizationExportSlice(
          backend.deps,
          { exportId, partId: part1Id },
          {
            listFiles: async () => ({
              files: [makeFile('Clienți/Alfa SRL/a.txt', 'hello')],
              omissions: [],
            }),
            createAttemptId: () => 'pending-attempt',
          }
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
          path: 'Clienți/Alfa SRL/lipsa.pdf',
          size: null,
          maxBytes: 1024,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async () => {
            throw missingStorageError;
          },
        },
        {
          path: 'Clienți/Alfa SRL/anexa-lipsa.docx',
          size: null,
          maxBytes: 1024,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async (reportOmission) => {
            reportOmission?.(
              'Clienți/Alfa SRL/anexa-lipsa.docx: anexa 1 (Lucru la înălțime) nu se mai află în bibliotecă și a fost omisă din document.'
            );
            return utf8('main-docx-bytes');
          },
        },
        {
          path: 'Clienți/Alfa SRL/minte-marimea.pdf',
          size: 5,
          maxBytes: 100,
          modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
          read: async () => utf8('way more than five bytes'),
        },
        {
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

    await runOrganizationExportSlice(backend.deps, { exportId, partId: part1Id }, { listFiles });
    const joinMsg = backend.sentQueue.shift()!;
    expect(joinMsg).toEqual({ type: 'join', exportId });

    await runOrganizationExportJoin(backend.deps, { exportId });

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
    await expect(
      runOrganizationExportSlice(
        retryBackend.deps,
        { exportId, partId: part1Id },
        {
          listFiles: async () => ({
            files: [
              {
                path: 'Clienți/Alfa SRL/transient.pdf',
                size: null,
                maxBytes: 1024,
                modifiedAt: new Date('2026-12-20T11:00:00.000Z'),
                read: async () => {
                  throw transientError;
                },
              },
            ],
            omissions: [],
          }),
        }
      )
    ).rejects.toBe(transientError);
  });
});

describe('organization export engine: join', () => {
  it('assembles two parts into a valid zip verified with fflate, leaves the sweep to the nightly job and emails the owner', async () => {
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      { listFiles, chunkSize: 120 }
    );
    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part2Id },
      { listFiles, chunkSize: 120 }
    );

    const joinMsg = backend.sentQueue.shift()!;
    expect(joinMsg).toEqual({ type: 'join', exportId });

    await runOrganizationExportJoin(
      backend.deps,
      { exportId },
      { chunkSize: 256, now: () => new Date(nowIso) }
    );

    expect(exportRow.state).toBe('ready');
    expect(exportRow.ready_at).toBe(nowIso);
    expect(exportRow.expires_at).toBe(retentionExpiresAt(nowIso));
    expect(exportRow.swept_at).toBeNull();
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

  it('releases the lease before self-continuing at 13 minutes and produces byte-identical output with the same manifest', async () => {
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
      const joinOptions = {
        chunkSize: 256,
        now: () => new Date(clockMs),
        createLeaseHolder: () => `holder-${++holderSeq}`,
      };

      await runOrganizationExportSlice(
        backend.deps,
        { exportId, partId: part1Id },
        { listFiles, chunkSize: 200 }
      );
      await runOrganizationExportSlice(
        backend.deps,
        { exportId, partId: part2Id },
        { listFiles, chunkSize: 200 }
      );

      const joinStart = backend.sentQueue.shift()!;
      expect(joinStart).toEqual({ type: 'join', exportId });

      await runOrganizationExportJoin(backend.deps, { exportId }, joinOptions);

      if (simulatePause) {
        expect(exportRow.state).toBe('preparing');
        expect(exportRow.cuprins).not.toBeNull();
        expect(exportRow.join_lease_holder).toBeNull();
        expect(exportRow.join_lease_heartbeat_at).toBeNull();
        expect(backend.sentQueue).toEqual([{ type: 'join', exportId }]);

        clockMs += 10_000;
        backend.sentQueue.shift();
        await runOrganizationExportJoin(backend.deps, { exportId }, joinOptions);
        expect(backend.tusHeads.length).toBeGreaterThanOrEqual(1);
        expect(backend.tusCreates).toHaveLength(1);
      }

      expect(exportRow.state).toBe('ready');
      return {
        bytes: backend.storageObjects.get(exportRow.storage_path!)!,
        cuprins: exportRow.cuprins,
      };
    }

    const uninterrupted = await runAll(false);
    const resumed = await runAll(true);

    expect(resumed.cuprins).toBe(uninterrupted.cuprins);
    expect(resumed.bytes).toEqual(uninterrupted.bytes);

    const extracted = unzipSync(resumed.bytes);
    expect(strFromU8(extracted['Clienți/Alfa SRL/a.bin']!)).toBe('A'.repeat(400));
    expect(strFromU8(extracted['Clienți/Beta SRL/b.bin']!)).toBe('B'.repeat(400));
  });

  it('throws on TUS 409, releases the lease and resumes from HEAD on retry', async () => {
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      {
        listFiles: async () => ({
          files: [makeFile('Biblioteca/Instructiune.docx', 'D'.repeat(700))],
          omissions: [],
        }),
        chunkSize: 300,
      }
    );

    await expect(
      runOrganizationExportJoin(backend.deps, { exportId }, { chunkSize: 256 })
    ).rejects.toThrow('TUS PATCH failed with status 409');

    expect(injectedConflict).toBe(true);
    expect(backend.tusPatches.some((p) => p.status === 409)).toBe(true);
    expect(exportRow.join_lease_holder).toBeNull();
    expect(exportRow.join_lease_heartbeat_at).toBeNull();

    await runOrganizationExportJoin(backend.deps, { exportId }, { chunkSize: 256 });

    expect(backend.tusHeads.length).toBeGreaterThanOrEqual(1);
    expect(exportRow.state).toBe('ready');

    const extracted = unzipSync(backend.storageObjects.get(exportRow.storage_path!)!);
    expect(strFromU8(extracted['Biblioteca/Instructiune.docx']!)).toBe('D'.repeat(700));
  });

  it('retries a join delivery with 150s delay while another holder holds a live lease without enqueueing a new message, and acks when no longer preparing', async () => {
    const nowMs = Date.parse('2026-12-20T12:01:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(nowMs) });
    const exportRow = backend.seedExport({
      join_started_at: '2026-12-20T12:00:00.000Z',
      join_lease_holder: 'active-holder',
      join_lease_heartbeat_at: '2026-12-20T12:00:30.000Z',
    });
    backend.seedPart({ id: part1Id, state: 'done', chunks: [], entries: [], omissions: [] });

    const msg = {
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

    await consumeOrganizationExportBatch(
      { messages: [msg] },
      backend.env,
      backend.deps,
      async (deps, message) => {
        if (message.type === 'join') {
          return runOrganizationExportJoin(deps, message, {
            now: () => new Date(nowMs),
            createLeaseHolder: () => 'challenger-holder',
          });
        }
      }
    );

    expect(msg.acked).toBe(false);
    expect(msg.retried).toEqual([{ delaySeconds: joinLiveLeaseRetryDelaySeconds }]);
    expect(backend.sentQueueCalls).toEqual([]);
    expect(exportRow.join_lease_holder).toBe('active-holder');
    expect(exportRow.state).toBe('preparing');
    expect(backend.tusCreates).toHaveLength(0);
    expect(backend.tusHeads).toHaveLength(0);
    expect(backend.tusPatches).toHaveLength(0);

    exportRow.state = 'ready';
    const msgDone = {
      id: 'j2',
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
      async (deps, message) => {
        if (message.type === 'join') {
          return runOrganizationExportJoin(deps, message, {
            now: () => new Date(nowMs),
          });
        }
      }
    );
    expect(msgDone.acked).toBe(true);
    expect(msgDone.retried).toEqual([]);
    expect(backend.sentQueueCalls).toEqual([]);
  });

  it('sends repeated crash and claim cycles to the dead-letter queue instead of looping forever', async () => {
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    const backend = createFakeBackend({ now: () => new Date(clockMs) });
    const exportRow = backend.seedExport({
      kinds: ['library'],
      join_started_at: '2026-12-20T12:00:00.000Z',
      last_progressed_at: '2026-12-20T11:55:00.000Z',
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

    let holderSeq = 0;
    let deliveries = 0;
    let deadLettered = false;

    let attempts = 1;
    while (attempts <= lastDelivery) {
      deliveries += 1;
      let acked = false;
      let retriedDelay: number | null = null;
      const msg = {
        id: 'j-loop',
        body: { type: 'join', exportId },
        attempts,
        ack() {
          acked = true;
        },
        retry(opts?: { delaySeconds?: number }) {
          retriedDelay = opts?.delaySeconds ?? 30;
        },
      };

      const leaseFreeOrStale =
        exportRow.join_lease_holder === null ||
        clockMs - Date.parse(exportRow.join_lease_heartbeat_at!) >= 2 * 60 * 1000;

      if (leaseFreeOrStale) {
        exportRow.join_lease_holder = `crashed-${++holderSeq}`;
        exportRow.join_lease_heartbeat_at = new Date(clockMs).toISOString();
        retriedDelay = 30;
      } else {
        await consumeOrganizationExportBatch(
          { messages: [msg] },
          backend.env,
          backend.deps,
          async (deps, message) => {
            if (message.type === 'join') {
              return runOrganizationExportJoin(deps, message, {
                now: () => new Date(clockMs),
                createLeaseHolder: () => `holder-${++holderSeq}`,
              });
            }
          }
        );
      }

      expect(acked).toBe(false);
      expect(backend.sentQueueCalls).toEqual([]);
      if (attempts === lastDelivery) {
        deadLettered = true;
        break;
      }
      clockMs += (retriedDelay ?? 30) * 1000;
      attempts += 1;
    }

    expect(deadLettered).toBe(true);
    expect(deliveries).toBe(lastDelivery);
    expect(exportRow.last_progressed_at).toBe('2026-12-20T11:55:00.000Z');

    const errored = vi.spyOn(console, 'error').mockImplementation(() => {});
    let acked = false;
    const deadLetter = {
      id: 'j-loop',
      body: { type: 'join', exportId },
      attempts: 1,
      ack() {
        acked = true;
      },
      retry() {},
    };
    await consumeOrganizationExportDeadLetters(
      { messages: [deadLetter] },
      backend.env,
      backend.deps
    );
    expect(acked).toBe(true);
    // Left to the watchdog, which its untouched last_progressed_at lets see the stall.
    expect(exportRow.state).toBe('preparing');
    expect(backend.sentQueueCalls).toEqual([]);
    errored.mockRestore();
  });

  it('reads the next stored chunk while the one before it uploads', async () => {
    const reads: string[] = [];
    let readsAtFirstUpload = 0;
    const backend = createFakeBackend({
      onTusPatch: (_session, _call, _bytes, patchIndex) => {
        if (patchIndex === 0) readsAtFirstUpload = reads.length;
        return undefined;
      },
    });
    const exportRow = backend.seedExport({ kinds: ['library'] });
    backend.seedPart({ id: part1Id, slice_kind: 'library', client_id: null, folder_name: null });
    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      {
        listFiles: async () => ({
          files: [makeFile('Biblioteca/Instructiune.docx', 'P'.repeat(4000))],
          omissions: [],
        }),
        chunkSize: 1024,
      }
    );

    const files = {
      ...backend.deps.files,
      readOrganizationExportChunk: (path: string) => {
        reads.push(path);
        return backend.deps.files.readOrganizationExportChunk(path);
      },
    };
    await runOrganizationExportJoin({ ...backend.deps, files }, { exportId }, { chunkSize: 1024 });

    expect(readsAtFirstUpload).toBe(2);
    expect(new Set(reads).size).toBe(reads.length);
    expect(exportRow.state).toBe('ready');
  });

  it('fails a slice whose chunk upload fails while the next chunk fills, and removes its chunks', async () => {
    const backend = createFakeBackend();
    backend.seedExport({ kinds: ['library'] });
    const part = backend.seedPart({
      id: part1Id,
      slice_kind: 'library',
      client_id: null,
      folder_name: null,
    });
    const removed: string[] = [];
    let writes = 0;
    const nextFile = makeFile('Biblioteca/Procedura.docx', 'Q'.repeat(2000));
    let nextFileRead = () => {};
    const whenNextFileRead = new Promise<void>((resolve) => {
      nextFileRead = resolve;
    });
    const files = {
      ...backend.deps.files,
      writeOrganizationExportChunk: async (path: string, bytes: Uint8Array) => {
        writes += 1;
        if (writes === 1) await whenNextFileRead;
        if (writes === 2) throw new ApiError('service_unavailable');
        await backend.deps.files.writeOrganizationExportChunk(path, bytes);
      },
      removeOrganizationExportObjects: async (paths: string[]) => {
        removed.push(...paths);
      },
    };

    await expect(
      runOrganizationExportSlice(
        { ...backend.deps, files },
        { exportId, partId: part1Id },
        {
          listFiles: async () => ({
            files: [
              makeFile('Biblioteca/Instructiune.docx', 'P'.repeat(1200)),
              {
                ...nextFile,
                read: (omit) => {
                  nextFileRead();
                  return nextFile.read(omit);
                },
              },
            ],
            omissions: [],
          }),
          chunkSize: 1024,
          maxReadAheadFiles: 1,
          createAttemptId: () => 'attempt',
        }
      )
    ).rejects.toMatchObject({ code: 'service_unavailable' });

    expect(removed).toEqual([`parts/${exportId}/${part1Id}/attempt/0`]);
    expect(part.state).toBe('pending');
  });

  it('stamps last_progressed_at only when the upload offset advances, never on lease claim alone', async () => {
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    const initialProgress = '2026-12-20T11:30:00.000Z';
    let patchIndex = 0;

    const backend = createFakeBackend({
      now: () => new Date(clockMs),
      onTusPatch: () => {
        patchIndex += 1;
        if (patchIndex === 1) {
          clockMs += 10_000;
          return undefined;
        }
        if (patchIndex === 2) {
          clockMs += 25_000;
          return undefined;
        }
        if (patchIndex === 3) {
          clockMs += 40_000;
          return new Response('temporary outage', { status: 503 });
        }
        return undefined;
      },
    });

    const exportRow = backend.seedExport({
      kinds: ['library'],
      last_progressed_at: initialProgress,
    });
    backend.seedPart({ id: part1Id, slice_kind: 'library', client_id: null, folder_name: null });

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      {
        listFiles: async () => ({
          files: [makeFile('Biblioteca/Instructiune.docx', 'P'.repeat(900))],
          omissions: [],
        }),
        chunkSize: 300,
      }
    );

    exportRow.last_progressed_at = initialProgress;
    backend.exportPatches.length = 0;

    await expect(
      runOrganizationExportJoin(
        backend.deps,
        { exportId },
        { chunkSize: 256, heartbeatIntervalMs: 30_000, now: () => new Date(clockMs) }
      )
    ).rejects.toThrow('TUS PATCH failed with status 503');

    const leaseClaimPatch = backend.exportPatches[0]!;
    expect(leaseClaimPatch.join_lease_holder).toEqual(expect.any(String));
    expect(leaseClaimPatch.last_progressed_at).toBeUndefined();

    const progressPatches = backend.exportPatches.filter(
      (patch) => patch.last_progressed_at !== undefined
    );
    expect(progressPatches).toEqual([
      {
        join_lease_heartbeat_at: '2026-12-20T12:00:35.000Z',
        last_progressed_at: '2026-12-20T12:00:35.000Z',
      },
    ]);
    expect(exportRow.last_progressed_at).toBe('2026-12-20T12:00:35.000Z');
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

    await runOrganizationExportJoin(
      backend.deps,
      { exportId },
      { now: () => new Date(nowMs), createLeaseHolder: () => 'recovery-holder' }
    );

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

    await runOrganizationExportJoin(backend.deps, { exportId });

    expect(exportRow.state).toBe('failed');
    expect(exportRow.failed_at).not.toBeNull();
    expect(exportRow.swept_at).toBeNull();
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

    await runOrganizationExportSlice(
      backend.deps,
      { exportId, partId: part1Id },
      {
        listFiles: async () => ({
          files: [makeFile('Biblioteca/Instructiune.docx', 'R'.repeat(600))],
          omissions: [],
        }),
        chunkSize: 300,
      }
    );

    await expect(
      runOrganizationExportJoin(
        backend.deps,
        { exportId },
        { chunkSize: 256, now: () => new Date(clockMs) }
      )
    ).rejects.toThrow('TUS PATCH failed with status 503');

    expect(exportRow.join_lease_holder).toBeNull();
    expect(exportRow.join_lease_heartbeat_at).toBeNull();

    clockMs += 30_000;
    await runOrganizationExportJoin(
      backend.deps,
      { exportId },
      { chunkSize: 256, now: () => new Date(clockMs) }
    );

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

    await runOrganizationExportJoin(backend.deps, { exportId });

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

    await runOrganizationExportJoin(backend.deps, { exportId });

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

    await runOrganizationExportJoin(backend.deps, { exportId });

    expect(events).toEqual(['finalize', 'email', 'delete-parts']);
    expect(exportRow.state).toBe('ready');
    expect(exportRow.swept_at).toBeNull();
    expect(backend.sentEmails).toHaveLength(1);
    expect(backend.sentEmails[0]!.kind).toBe('ready');
    expect(errored).toHaveBeenCalledWith(expect.stringContaining('left for nightly clean-up'));
    errored.mockRestore();
  });
});
