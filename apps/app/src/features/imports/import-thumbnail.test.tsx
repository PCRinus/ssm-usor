import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ImportDetail } from '@/api/generated/api';
import { AuthContext } from '@/features/auth/auth-context';
import { createAuthStore } from '@/features/auth/auth-store';
import { installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { clientId, employeeDetail, importId } from '@/test/employee-import-fixture';
import { disposeRuntimes, mountApp } from '@/test/mount';
import { clientRecord } from '@/test/records';

import { ImportThumbnail } from './import-thumbnail';
import type { ImportImageFile } from './use-import-image';

const client = clientRecord({ legalName: 'Brutăria Spicul Auriu SRL' });

function mockSourceApi(detail?: ImportDetail) {
  mockApi((_init, url) => {
    if (detail && url.pathname === `/imports/${importId}`) return Response.json({ import: detail });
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
}

function mountProcessing(detail: ImportDetail) {
  mockSourceApi(detail);
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/angajati/import/${importId}`);
}

installFetchMock();

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  disposeRuntimes();
});

describe('ImportThumbnail lazy loading', () => {
  it('defers signed-URL requests until intersecting and stops refreshing while offscreen past 4 minutes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const observers: Array<{
      node: Element;
      report: IntersectionObserverCallback;
      disconnect: ReturnType<typeof vi.fn>;
    }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        constructor(private report: IntersectionObserverCallback) {}
        observe(node: Element) {
          observers.push({ node, report: this.report, disconnect: this.disconnect });
        }
        unobserve() {}
      }
    );

    const detail = employeeDetail({ status: 'processing' });
    mountProcessing(detail);

    const placeholders = await screen.findAllByTestId('import-thumbnail-placeholder');
    expect(placeholders.length).toBeGreaterThan(0);
    expect(observers.length).toBeGreaterThan(0);
    expect(requestsTo(`/imports/${importId}/source`, 'GET')).toHaveLength(0);

    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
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
    expect(first.disconnect).toHaveBeenCalledTimes(1);

    const latest = observers.at(-1)!;
    act(() => {
      latest.report(
        [{ isIntersecting: false, target: latest.node } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });
    expect(screen.getByTestId('import-thumbnail')).toBeTruthy();

    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(requestsTo(`/imports/${importId}/source`, 'GET')).toHaveLength(1);
  });

  it('disconnects observers on prop replacement and unmount', async () => {
    const observers: Array<{ node: Element; disconnect: ReturnType<typeof vi.fn> }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        disconnect = vi.fn();
        observe(node: Element) {
          observers.push({ node, disconnect: this.disconnect });
        }
        unobserve() {}
      }
    );
    mockSourceApi();

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const auth = createAuthStore(authFixture(makeSession()).client, queryClient);
    const imageFile: ImportImageFile = {
      uploadPath: 'a.jpg',
      mimeType: 'image/jpeg',
      hasDerived: false,
    };
    const pdfFile: ImportImageFile = {
      uploadPath: 'b.pdf',
      mimeType: 'application/pdf',
      hasDerived: false,
    };
    let setCurrentFile!: (next: ImportImageFile) => void;

    function Harness() {
      const [file, setFile] = useState<ImportImageFile>(imageFile);
      setCurrentFile = setFile;
      return <ImportThumbnail importId={importId} file={file} className="size-10" />;
    }

    const rootRoute = createRootRoute({ component: Harness });
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ['/'] }),
      context: { apiRequest: { baseUrl: 'http://localhost:8787' }, queryClient },
    });

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router as never} />
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    await waitFor(() => expect(observers).toHaveLength(1));
    expect(observers[0]!.disconnect).not.toHaveBeenCalled();

    act(() => setCurrentFile(pdfFile));
    await waitFor(() => expect(observers[0]!.disconnect).toHaveBeenCalledTimes(1));

    act(() => setCurrentFile(imageFile));
    await waitFor(() => expect(observers).toHaveLength(2));
    expect(observers[1]!.disconnect).not.toHaveBeenCalled();

    unmount();
    expect(observers[1]!.disconnect).toHaveBeenCalledTimes(1);
    auth.dispose();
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
