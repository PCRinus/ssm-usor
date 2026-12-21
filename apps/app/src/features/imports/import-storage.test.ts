import { beforeEach, describe, expect, it, vi } from 'vitest';

const upload = vi.fn(async () => ({ error: null }));
const from = vi.fn(() => ({ upload }));
const createClient = vi.fn<
  (
    url: string,
    key: string,
    options?: { accessToken?: () => Promise<string | null> }
  ) => { storage: { from: typeof from } }
>(() => ({
  storage: { from },
}));
const getSession = vi.fn(async () => ({
  data: { session: { access_token: 'token-1' } },
}));

vi.mock('@supabase/supabase-js', () => ({ createClient }));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession } },
  supabaseUrl: 'https://example.supabase.co',
  supabasePublishableKey: 'sb_publishable_test',
}));

beforeEach(() => {
  vi.resetModules();
  upload.mockClear();
  from.mockClear();
  createClient.mockClear();
  getSession.mockClear();
});

describe('uploadImportObject', () => {
  it('reuses one lazily created storage client across uploads while reading the current session token', async () => {
    const { uploadImportObject } = await import('./import-storage');
    const blob = new Blob(['data'], { type: 'application/pdf' });

    await Promise.all([
      uploadImportObject('org/import/1.pdf', blob, 'application/pdf'),
      uploadImportObject('org/import/2.pdf', blob, 'application/pdf'),
    ]);
    await uploadImportObject('org/import/3.pdf', blob, 'application/pdf');

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledTimes(3);

    const options = createClient.mock.calls[0]?.[2];
    expect(await options?.accessToken?.()).toBe('token-1');
    getSession.mockResolvedValueOnce({ data: { session: { access_token: 'token-2' } } });
    expect(await options?.accessToken?.()).toBe('token-2');
  });

  it('retries client creation after a failed initialization', async () => {
    createClient.mockImplementationOnce(() => {
      throw new Error('init failed');
    });
    const { uploadImportObject } = await import('./import-storage');
    const blob = new Blob(['data'], { type: 'application/pdf' });

    await expect(uploadImportObject('org/import/1.pdf', blob, 'application/pdf')).rejects.toThrow(
      'init failed'
    );

    await uploadImportObject('org/import/1.pdf', blob, 'application/pdf');
    expect(createClient).toHaveBeenCalledTimes(2);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
