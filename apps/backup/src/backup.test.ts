import type { FileBackupManifest } from '@ssm-usor/contracts';
import { describe, expect, it, vi } from 'vitest';

import { type BackupLedger, type BackupStore, type Copier, copyFileBackup } from './copy';
import type { SnapshotObligation } from './coverage';
import { listFileBackups, recoverFileBackup } from './recovery';
import { checkVerifiedObligations, writeRetirement } from './retention';
import {
  BackupIntegrityError,
  encodeMetadata,
  manifestKey,
  objectKey,
  readRetirement,
} from './storage';
import { source } from './supabase';

const organizationId = 'aaaa1111-0000-4000-8000-000000000001';
const otherId = '22222222-0000-4000-8000-000000000002';
const versionId = '33333333-0000-4000-8000-000000000003';
const sourceId = '44444444-0000-4000-8000-000000000004';
const folder = `${organizationId}/signed-sheets/${otherId}/${sourceId}/ssm-1`;
const message = { versionId };
const encode = (text: string) => new TextEncoder().encode(text);
const pdf = encode('%PDF-1.7\nSheet A\n%%EOF');
const replacement = encode('%PDF-1.7\nSheet B\n%%EOF');

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const sheet = {
  organizationId,
  versionId,
  sourceId,
  fileRole: 'signed-sheet',
  revision: 1,
  bucket: 'documents',
  path: `${folder}/v1-1234abcd.pdf`,
  sha256: await digest(pdf),
  sizeBytes: pdf.length,
  contentType: 'application/pdf',
  committedAt: '2026-12-16T08:30:00Z',
} satisfies FileBackupManifest;

function stream(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
  });
}

class MemoryStore implements BackupStore {
  files = new Map<string, Uint8Array>();

  async *list(prefix: string) {
    for (const key of this.files.keys()) if (key.startsWith(prefix)) yield key;
  }

  async get(key: string) {
    const bytes = this.files.get(key);
    return bytes ? stream(bytes.slice(0, 7), bytes.slice(7)) : null;
  }

  async createIfAbsent(
    key: string,
    body: ReadableStream<Uint8Array>,
    size: number,
    sha256: string
  ) {
    if (this.files.has(key)) return body.cancel();
    const bytes = await new Response(body).bytes();
    expect(bytes.length).toBe(size);
    expect(await digest(Uint8Array.from(bytes))).toBe(sha256);
    if (!this.files.has(key)) this.files.set(key, bytes);
  }
}

function fixture() {
  const store = new MemoryStore();
  const claim = vi.fn<BackupLedger['claim']>(async () => ({
    organizationId,
    manifest: sheet,
    token: 'first',
  }));
  const complete = vi.fn<BackupLedger['complete']>(async () => true);
  const openSource = vi.fn<Copier['openSource']>(async () => stream(pdf.slice(0, 5), pdf.slice(5)));
  return { store, ledger: { claim, complete }, openSource };
}

it('retries a copy with a cache hit and still verifies its bytes', async () => {
  const copier = fixture();
  const env = {
    SUPABASE_URL: 'https://db.example.test',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    COPIER_TOKEN:
      'eyJhbGciOiJIUzI1NiJ9.' +
      btoa(
        JSON.stringify({ role: 'file_backup_copier', exp: Math.floor(Date.now() / 1000) + 600 })
      ).replace(/=+$/, '') +
      '.test',
  };
  const headers = { 'CF-Cache-Status': 'HIT' };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(replacement, { headers }))
      .mockResolvedValueOnce(new Response(pdf, { headers }))
  );
  const retry = () => copyFileBackup(message, { ...copier, openSource: source(env).openSource });
  try {
    await expect(retry()).rejects.toThrow('File digest mismatch');
    expect(copier.ledger.complete).not.toHaveBeenCalled();
    await expect(retry()).resolves.toBe('verified');
  } finally {
    vi.unstubAllGlobals();
  }
});

async function inventory(store: MemoryStore, owner = organizationId) {
  const result = [];
  for await (const entry of listFileBackups(store, owner)) {
    if ('error' in entry) throw entry.error;
    result.push(entry.manifest);
  }
  return result;
}

async function recover(store: MemoryStore, manifest: FileBackupManifest) {
  const chunks: Uint8Array[] = [];
  await recoverFileBackup(
    store,
    manifest,
    new WritableStream({
      write(chunk) {
        chunks.push(chunk);
      },
    })
  );
  return Uint8Array.from(chunks.flatMap((chunk) => Array.from(chunk)));
}

describe('committed identity', () => {
  it('rejects source overrides before claiming and stops when the ledger grants no claim', async () => {
    const copier = fixture();
    await expect(copyFileBackup({ ...message, path: sheet.path }, copier)).rejects.toThrow();
    expect(copier.ledger.claim).not.toHaveBeenCalled();
    copier.ledger.claim.mockResolvedValue(null);
    expect(await copyFileBackup(message, copier)).toBe('unclaimed');
    expect(copier.openSource).not.toHaveBeenCalled();
    expect(copier.store.files.size).toBe(0);
    expect(copier.ledger.complete).not.toHaveBeenCalled();
  });

  it.each(['busy', 'verified'] as const)(
    'reports a %s delivery without reading storage',
    async (status) => {
      const copier = fixture();
      copier.ledger.claim.mockResolvedValue(status);
      expect(await copyFileBackup(message, copier)).toBe(status);
      expect(copier.openSource).not.toHaveBeenCalled();
      expect(copier.ledger.complete).not.toHaveBeenCalled();
    }
  );

  it.each([
    { ...sheet, versionId: otherId },
    { ...sheet, organizationId: otherId, path: sheet.path.replace(organizationId, otherId) },
    { ...sheet, path: sheet.path.replace(organizationId, otherId) },
    { ...sheet, revision: 0 },
    { ...sheet, bucket: 'imports' },
  ])('refuses inconsistent claim %# before storage access', async (manifest) => {
    const copier = fixture();
    copier.ledger.claim.mockResolvedValue({ manifest, organizationId, token: 'first' });
    const get = vi.spyOn(copier.store, 'get');
    await expect(copyFileBackup(message, copier)).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
    expect(copier.openSource).not.toHaveBeenCalled();
    expect(copier.ledger.complete).not.toHaveBeenCalled();
  });
});

describe('immutable copies', () => {
  it.each([
    ['same-length replacement', [replacement]],
    ['truncated source', [pdf.slice(1)]],
    ['oversized chunk', [new Uint8Array(pdf.length + 1)]],
    ['trailing data', [pdf, new Uint8Array(), encode('extra')]],
  ] as const)('never publishes a %s', async (_, chunks) => {
    const copier = fixture();
    copier.openSource.mockResolvedValue(stream(...chunks));
    await expect(copyFileBackup(message, copier)).rejects.toThrow(BackupIntegrityError);
    expect(copier.store.files.size).toBe(0);
    expect(copier.ledger.complete).not.toHaveBeenCalled();
  });

  it('does not release the last chunk to a fixed-length writer until EOF succeeds', async () => {
    const copier = fixture();
    copier.openSource.mockResolvedValue(
      new ReadableStream({
        start(controller) {
          controller.enqueue(pdf);
        },
        pull() {
          throw new Error('disconnected');
        },
      })
    );
    const write = vi.fn();
    copier.store.createIfAbsent = async (_, body) => body.pipeTo(new WritableStream({ write }));
    await expect(copyFileBackup(message, copier)).rejects.toThrow('disconnected');
    expect(write).not.toHaveBeenCalled();
    expect(copier.ledger.complete).not.toHaveBeenCalled();
  });

  it('cancels the source when the store rejects before accepting the body', async () => {
    const copier = fixture();
    const cancel = vi.fn();
    copier.openSource.mockResolvedValue(new ReadableStream({ cancel }));
    copier.store.createIfAbsent = async () => {
      throw new Error('unavailable');
    };
    await expect(copyFileBackup(message, copier)).rejects.toThrow('unavailable');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    'preserves the integrity failure when cancellation fails (trailing chunk %s)',
    async (trailing) => {
      const copier = fixture();
      copier.openSource.mockResolvedValue(
        new ReadableStream({
          start(controller) {
            if (trailing) controller.enqueue(pdf);
            controller.enqueue(new Uint8Array(pdf.length + 1));
          },
          cancel() {
            throw new Error('cancel failed');
          },
        })
      );
      await expect(copyFileBackup(message, copier)).rejects.toThrow(BackupIntegrityError);
      expect(copier.store.files.size).toBe(0);
    }
  );

  it('cancels the unread source after losing a create race', async () => {
    const copier = fixture();
    const cancel = vi.fn();
    copier.openSource.mockResolvedValue(new ReadableStream({ cancel }));
    const create = copier.store.createIfAbsent.bind(copier.store);
    copier.store.createIfAbsent = async (key, body, size, sha256) => {
      if (key === objectKey(sheet)) {
        copier.store.files.set(key, pdf);
        return;
      }
      await create(key, body, size, sha256);
    };
    expect(await copyFileBackup(message, copier)).toBe('verified');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('finishes after an interrupted manifest write and repeats without the source', async () => {
    const copier = fixture();
    const { store, ledger, openSource } = copier;
    const create = store.createIfAbsent.bind(store);
    store.createIfAbsent = async (key, body, size, sha256) => {
      if (key === manifestKey(sheet)) throw new Error('interrupted');
      await create(key, body, size, sha256);
    };
    await expect(copyFileBackup(message, copier)).rejects.toThrow('interrupted');
    expect(ledger.complete).not.toHaveBeenCalled();
    expect(await inventory(store)).toEqual([]);
    expect(store.files.get(`files/${organizationId}/objects/${versionId}`)).toEqual(pdf);
    store.createIfAbsent = create;
    openSource.mockRejectedValue(new Error('source gone'));
    for (const token of ['second', 'third']) {
      ledger.claim.mockResolvedValue({ organizationId, manifest: sheet, token });
      expect(await copyFileBackup(message, copier)).toBe('verified');
      expect(ledger.complete).toHaveBeenLastCalledWith(versionId, token);
    }
    expect(openSource).toHaveBeenCalledTimes(1);
    expect(store.files.size).toBe(2);
    expect(await inventory(store)).toEqual([sheet]);
  });

  it.each([
    [objectKey(sheet), replacement],
    [manifestKey(sheet), encode(encodeMetadata({ ...sheet, sourceId: otherId }))],
  ] as const)('verifies the winner of a concurrent create at %s', async (collision, bytes) => {
    const copier = fixture();
    const { store, ledger } = copier;
    const create = store.createIfAbsent.bind(store);
    store.createIfAbsent = async (key, body, size, sha256) => {
      if (key === collision) store.files.set(key, bytes);
      await create(key, body, size, sha256);
    };
    await expect(copyFileBackup(message, copier)).rejects.toThrow(BackupIntegrityError);
    expect(store.files.get(collision)).toBe(bytes);
    expect(ledger.complete).not.toHaveBeenCalled();
  });

  it.each([objectKey(sheet), manifestKey(sheet)])(
    'detects a lost write at %s before completion',
    async (lost) => {
      const copier = fixture();
      const { store, ledger } = copier;
      const create = store.createIfAbsent.bind(store);
      store.createIfAbsent = async (key, body, size, sha256) => {
        await create(key, body, size, sha256);
        if (key === lost) store.files.delete(key);
      };
      await expect(copyFileBackup(message, copier)).rejects.toThrow(BackupIntegrityError);
      expect(ledger.complete).not.toHaveBeenCalled();
      expect(store.files.has(manifestKey(sheet))).toBe(false);
    }
  );

  it('cannot finish a replacement claim after losing the lease during a copy', async () => {
    const copier = fixture();
    let active = 'first';
    copier.ledger.complete.mockImplementation(
      async (id, token) => id === versionId && token === active
    );
    copier.openSource.mockImplementation(async () => {
      active = 'second';
      return stream(pdf);
    });
    expect(await copyFileBackup(message, copier)).toBe('lost-claim');
    expect(copier.ledger.complete).toHaveBeenCalledWith(versionId, 'first');
    copier.ledger.claim.mockResolvedValue({ organizationId, manifest: sheet, token: active });
    expect(await copyFileBackup(message, copier)).toBe('verified');
    expect(copier.store.files.size).toBe(2);
  });
});

describe('recovery without the primary database', () => {
  it('finds both revisions at a reused path after B arrives before A', async () => {
    const copier = fixture();
    const first = {
      ...sheet,
      fileRole: 'draft-pdf',
      path: `${organizationId}/${otherId}/${sourceId}/1.pdf`,
    } as const;
    const second = { ...first, versionId: otherId, revision: 2, sha256: await digest(replacement) };
    const staged = new Map([
      [versionId, pdf],
      [otherId, replacement],
    ]);
    copier.openSource.mockImplementation(async ({ versionId }) => stream(staged.get(versionId)!));
    for (const manifest of [second, first]) {
      copier.ledger.claim.mockResolvedValue({ organizationId, manifest, token: 'lease' });
      await copyFileBackup({ versionId: manifest.versionId }, copier);
    }
    staged.clear();
    const versions = await inventory(copier.store);
    expect(versions).toEqual([second, first]);
    for (const version of versions) {
      expect(await recover(copier.store, version)).toEqual(
        version.revision === 1 ? pdf : replacement
      );
    }
    expect(await inventory(copier.store, otherId)).toEqual([]);
  });

  it('restores the selected PDF exactly and rejects subsequent object corruption', async () => {
    const copier = fixture();
    await copyFileBackup(message, copier);
    const { store } = copier;
    const [selected] = await inventory(store);
    expect(await recover(store, selected!)).toEqual(pdf);
    store.files.set(objectKey(sheet), replacement);
    const close = vi.fn();
    const abort = vi.fn(() => {
      throw new Error('cleanup failed');
    });
    await expect(
      recoverFileBackup(store, selected!, new WritableStream({ close, abort }))
    ).rejects.toThrow(BackupIntegrityError);
    expect(close).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledOnce();
    await expect(copyFileBackup(message, copier)).rejects.toThrow(BackupIntegrityError);
    expect(copier.ledger.complete).toHaveBeenCalledTimes(1);
    store.files.delete(objectKey(sheet));
    await expect(recover(store, sheet)).rejects.toThrow('Missing object');
    await expect(copyFileBackup(message, copier)).rejects.toThrow('Missing object');
    expect(copier.openSource).toHaveBeenCalledOnce();
  });

  it('reports damaged keys and keeps the remaining versions recoverable', async () => {
    const copier = fixture();
    const damaged = manifestKey({ ...sheet, versionId: otherId });
    copier.store.files.set(damaged, encode('broken'));
    await copyFileBackup(message, copier);
    const entries = [];
    for await (const entry of listFileBackups(copier.store, organizationId.toUpperCase()))
      entries.push(entry);
    expect(entries).toEqual([
      { key: damaged, error: expect.any(BackupIntegrityError) },
      { key: manifestKey(sheet), manifest: sheet },
    ]);
  });

  it.each(['manifest', 'object'])(
    'aborts staging before streaming a missing %s',
    async (missing) => {
      const copier = fixture();
      await copyFileBackup(message, copier);
      copier.store.files.delete(missing === 'manifest' ? manifestKey(sheet) : objectKey(sheet));
      const abort = vi.fn();
      await expect(
        recoverFileBackup(copier.store, sheet, new WritableStream({ abort }))
      ).rejects.toThrow(BackupIntegrityError);
      expect(abort).toHaveBeenCalledOnce();
    }
  );

  it('rejects keys outside the requested organization before reading their contents', async () => {
    const store = new MemoryStore();
    store.list = async function* () {
      yield manifestKey({ ...sheet, organizationId: otherId });
    };
    const get = vi.spyOn(store, 'get');
    await expect(inventory(store)).rejects.toThrow(BackupIntegrityError);
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    encode('not JSON'),
    encode(encodeMetadata({ ...sheet, versionId: otherId })),
    encode(
      encodeMetadata({
        ...sheet,
        organizationId: otherId,
        path: sheet.path.replace(organizationId, otherId),
      })
    ),
    new Uint8Array(65537),
  ])('rejects a corrupt or misfiled manifest %#', async (bytes) => {
    const store = new MemoryStore();
    store.files.set(manifestKey(sheet), bytes);
    await expect(inventory(store)).rejects.toThrow(BackupIntegrityError);
  });

  it('reports the oversized manifest even when cancelling its stream fails', async () => {
    const store = new MemoryStore();
    store.files.set(manifestKey(sheet), pdf);
    store.get = async () =>
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(65537));
        },
        cancel() {
          throw new Error('cancel failed');
        },
      });
    await expect(inventory(store)).rejects.toThrow('Oversized manifest');
  });

  it('rechecks the selected manifest before reading the object', async () => {
    const copier = fixture();
    await copyFileBackup(message, copier);
    const { store } = copier;
    store.files.set(manifestKey(sheet), encode(encodeMetadata({ ...sheet, sourceId: otherId })));
    await expect(recover(store, sheet)).rejects.toThrow('Manifest mismatch');
    store.files.delete(manifestKey(sheet));
    await expect(recover(store, sheet)).rejects.toThrow('Missing manifest');
  });
});

const deleted = {
  organizationId,
  versionId,
  reason: 'deleted',
  retiredAt: '2027-01-01T10:00:00+02:00',
} as const;

describe('retirement markers', () => {
  const key = `files/${organizationId}/retirements/${versionId}.json`;

  it('records retirement before copying and accepts only identical retries', async () => {
    const copier = fixture();
    const { store } = copier;
    expect(await readRetirement(store, sheet)).toBeNull();
    await writeRetirement(store, deleted);
    expect([...store.files.keys()]).toEqual([key]);
    expect(await inventory(store)).toEqual([]);
    await writeRetirement(store, deleted);
    await expect(writeRetirement(store, { ...deleted, reason: 'replaced' })).rejects.toThrow(
      'Retirement mismatch'
    );
    await expect(
      writeRetirement(store, { ...deleted, retiredAt: sheet.committedAt })
    ).rejects.toThrow('Retirement mismatch');
    expect(await copyFileBackup(message, copier)).toBe('verified');
    expect(await readRetirement(store, sheet)).toEqual(deleted);
    expect(await recover(store, sheet)).toEqual(pdf);
  });

  it('rejects invalid events and unsafe lookup IDs before storage access', async () => {
    const store = new MemoryStore();
    await expect(writeRetirement(store, { ...deleted, retiredAt: 'yesterday' })).rejects.toThrow();
    await expect(
      writeRetirement(store, { ...deleted, organizationId: organizationId.toUpperCase() })
    ).rejects.toThrow();
    expect(store.files.size).toBe(0);
    const get = vi.spyOn(store, 'get');
    await expect(
      readRetirement(store, { organizationId, versionId: '../other' })
    ).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });

  it('requires a verified read after creation', async () => {
    const store = new MemoryStore();
    store.get = async () => null;
    await expect(writeRetirement(store, deleted)).rejects.toThrow('Missing retirement');
  });

  it.each([
    encode('not JSON'),
    encode(encodeMetadata({ ...deleted, versionId: otherId })),
    encode(encodeMetadata({ ...deleted, organizationId: otherId })),
    encode(encodeMetadata(deleted) + '\n'),
    encode(JSON.stringify({ ...deleted, path: sheet.path })),
    new Uint8Array(65537),
  ])('rejects a corrupt or misfiled marker %# on read and retry', async (bytes) => {
    const store = new MemoryStore();
    store.files.set(key, bytes);
    await expect(readRetirement(store, sheet)).rejects.toThrow(BackupIntegrityError);
    await expect(writeRetirement(store, deleted)).rejects.toThrow(BackupIntegrityError);
    expect(store.files.get(key)).toBe(bytes);
  });
});

it('refuses a shared version ID or a retirement that cannot belong to its file', () => {
  const asOf = '2027-01-02T00:00:00Z';
  const row = { manifest: sheet, retirement: deleted, verifiedAt: '2026-12-17T00:00:00Z' };
  const other = {
    ...row,
    manifest: {
      ...sheet,
      organizationId: otherId,
      path: sheet.path.replace(organizationId, otherId),
    },
    retirement: null,
  };
  const check = (...rows: SnapshotObligation[]) =>
    checkVerifiedObligations(rows, asOf, sheet.committedAt, asOf);
  expect(() => check(row)).not.toThrow();
  expect(() => check(row, other)).toThrow('Invalid obligation');
  for (const change of [
    { organizationId: otherId },
    { versionId: otherId },
    { retiredAt: '2026-12-16T08:29:59.999999Z' },
  ])
    expect(() => check({ ...row, retirement: { ...deleted, ...change } })).toThrow(
      'Invalid retirement'
    );
});
