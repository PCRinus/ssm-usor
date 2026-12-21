import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ImportDetail } from '@/api/generated/api';
import { installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { clientId, employeeDetail, importId } from '@/test/employee-import-fixture';
import { disposeRuntimes, mountApp } from '@/test/mount';
import { clientRecord } from '@/test/records';

const client = clientRecord({ legalName: 'Brutăria Spicul Auriu SRL' });

function mountProcessing(detail: ImportDetail) {
  mockApi((_init, url) => {
    if (url.pathname === `/imports/${importId}`) return Response.json({ import: detail });
    if (url.pathname === `/imports/${importId}/source`) {
      const file = url.searchParams.get('file')!;
      return Response.json({
        fileId: file,
        uploadPath: file,
        fileName: file,
        page: null,
        original: { url: `https://storage.test/${file}` },
        derived: { url: `https://storage.test/derived/${file}` },
        text: null,
        pages: null,
        match: null,
        expiresInSeconds: 300,
      });
    }
    if (url.pathname === `/clients/${clientId}`) return Response.json({ client, canDelete: false });
    if (url.pathname.startsWith(`/clients/${clientId}/`)) return Response.json({ items: [] });
    return undefined;
  });
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/angajati/import/${importId}`);
}

installFetchMock();

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  disposeRuntimes();
});

describe('ImportThumbnail lazy loading', () => {
  it('defers signed-URL requests until intersecting and stops fetching while offscreen', async () => {
    const observers: Array<{ node: Element; report: IntersectionObserverCallback }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private report: IntersectionObserverCallback) {}
        observe(node: Element) {
          observers.push({ node, report: this.report });
        }
        unobserve() {}
        disconnect() {}
      }
    );

    const detail = employeeDetail({ status: 'processing' });
    mountProcessing(detail);

    const placeholders = await screen.findAllByTestId('import-thumbnail-placeholder');
    expect(placeholders.length).toBeGreaterThan(0);
    expect(observers.length).toBeGreaterThan(0);
    expect(requestsTo(`/imports/${importId}/source`, 'GET')).toHaveLength(0);

    const first = observers[0]!;
    act(() => {
      first.report(
        [{ isIntersecting: true, target: first.node } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });

    await waitFor(() => expect(requestsTo(`/imports/${importId}/source`, 'GET')).toHaveLength(1));
    expect(await screen.findByTestId('import-thumbnail')).toBeTruthy();

    const latest = observers.at(-1)!;
    act(() => {
      latest.report(
        [{ isIntersecting: false, target: latest.node } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });
    expect(screen.getByTestId('import-thumbnail')).toBeTruthy();
  });

  it('loads immediately when IntersectionObserver is unavailable', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const detail = employeeDetail({ status: 'processing' });
    mountProcessing(detail);

    await waitFor(() =>
      expect(requestsTo(`/imports/${importId}/source`, 'GET').length).toBeGreaterThan(0)
    );
    expect((await screen.findAllByTestId('import-thumbnail')).length).toBeGreaterThan(0);
  });
});
