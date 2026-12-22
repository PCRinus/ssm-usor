import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/errors';
import { stubFetch, testEnv, testSecretKey, testUser } from '../../test/upstream';
import { consumeRegenerationBatch } from '../documents/regeneration-queue';
import { signedSheetContextFor, syncRecordRow } from '../signed-sheets/signed-sheets';
import type { EnqueueBackup } from './pdf-publication';

vi.mock('../signed-sheets/signed-sheets', () => ({
  signedSheetContextFor: vi.fn(() => ({})),
  syncRecordRow: vi.fn(),
}));

const recordId = 'e0000000-0000-4000-8000-000000000001';

async function deliver(env = testEnv({ SUPABASE_SECRET_KEY: testSecretKey })) {
  const message = {
    body: {
      kind: 'training_sheet_row',
      recordId,
      actor: { id: testUser.id, platformAdmin: false },
    },
    attempts: 1,
    ack: vi.fn(),
    retry: vi.fn(),
  };
  await consumeRegenerationBatch({ messages: [message] }, env);
  return message;
}

stubFetch();

beforeEach(() => {
  vi.mocked(syncRecordRow).mockReset().mockResolvedValue(null);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the sheet row of a saved training', () => {
  it('is brought up to date without drawing up a first sheet', async () => {
    const message = await deliver();

    expect(syncRecordRow).toHaveBeenCalledWith({}, recordId, { create: false });
    expect(message.ack).toHaveBeenCalledOnce();
  });

  it.each([
    ['an unreachable service', new ApiError('service_unavailable')],
    ['another write on the sheet', ApiError.conflict('sheet_busy', 'Busy.')],
    ['a network failure', new TypeError('fetch failed')],
    ['a database deadlock', new ApiError('internal_error')],
  ])('is tried again after %s', async (_, error) => {
    vi.mocked(syncRecordRow).mockRejectedValue(error);

    const message = await deliver();

    expect(message.retry).toHaveBeenCalledOnce();
    expect(message.ack).not.toHaveBeenCalled();
  });

  it.each([
    ['a deleted record', new ApiError('not_found')],
    ['a row a signature holds', ApiError.conflict('row_locked', 'Locked.')],
  ])('is left as it is for %s', async (_, error) => {
    vi.mocked(syncRecordRow).mockRejectedValue(error);

    const message = await deliver();

    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
  });

  it('is acknowledged only once its new version is queued for the file backup', async () => {
    const send = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      sent = true;
    });
    let sent = false;
    let enqueue: EnqueueBackup | undefined;
    vi.mocked(signedSheetContextFor).mockImplementationOnce((_env, _db, producer) => {
      enqueue = producer;
      return {} as ReturnType<typeof signedSheetContextFor>;
    });
    vi.mocked(syncRecordRow).mockImplementation(async () => {
      enqueue!('5d5d5d5d-0000-4000-8000-000000000001');
      return null;
    });

    await deliver(
      testEnv({
        SUPABASE_SECRET_KEY: testSecretKey,
        ENVIRONMENT: 'production',
        FILE_BACKUPS: { send },
      })
    );

    expect(sent).toBe(true);
  });
});
