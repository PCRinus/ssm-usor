import { describe, expect, it } from 'vitest';

import { routeUpstream, stubFetch, testEnv, testSecretKey } from '../test/upstream';
import { adminFileStore } from './files';

stubFetch();

const fileName = 'Protecția Muncii - arhivă.zip';

describe('signed download links', () => {
  it.each([
    {
      name: 'clientFileDownloadLink',
      bucket: 'client-files',
      path: 'org/client/file.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.clientFileDownloadLink('org/client/file.pdf', fileName, 60),
    },
    {
      name: 'billingInvoiceLink',
      bucket: 'billing-invoices',
      path: 'org/SSM-001.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.billingInvoiceLink('org/SSM-001.pdf', fileName, 60),
    },
    {
      name: 'statementObjectLink',
      bucket: 'work-accident-statements',
      path: 'org/case/statement.pdf',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.statementObjectLink('org/case/statement.pdf', fileName, 60),
    },
    {
      name: 'organizationExportDownloadLink',
      bucket: 'organization-exports',
      path: 'archives/exp-1/archive.zip',
      call: (store: ReturnType<typeof adminFileStore>) =>
        store.organizationExportDownloadLink('archives/exp-1/archive.zip', fileName, 60),
    },
  ])(
    '$name encodes diacritics and spaces once without double-encoding',
    async ({ bucket, path, call }) => {
      let signedBody: unknown;
      routeUpstream({
        [`POST /storage/v1/object/sign/${bucket}/${path}`]: (request) => {
          signedBody = request.body;
          return { signedURL: `/object/sign/${bucket}/${path}?token=tok` };
        },
      });

      const store = adminFileStore(testEnv({ SUPABASE_SECRET_KEY: testSecretKey }));
      const url = await call(store);
      const parsed = new URL(url);

      expect(signedBody).toEqual({ expiresIn: 60 });
      expect(url).not.toContain('%25');
      expect(parsed.searchParams.get('token')).toBe('tok');
      expect(parsed.searchParams.get('download')).toBe(fileName);
    }
  );
});
