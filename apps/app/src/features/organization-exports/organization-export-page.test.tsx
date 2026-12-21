import {
  defaultOrganizationExportKinds,
  type OrganizationExport,
  type OrganizationExportChoice,
  organizationExportKindLabels,
  organizationExportKinds,
} from '@ssm-usor/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { impersonationRefusedMessage } from '@/features/impersonation/refusal';
import { leaveFor } from '@/features/subscription/leave';
import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { meRecord, meResponse } from '@/test/records';

import { exportPollMs } from './api';
import { formatArchiveSize, formatExpiryLine, formatRequestedLine } from './format';

vi.mock('@/features/subscription/leave', () => ({ leaveFor: vi.fn() }));

const exportId = '8b1d4f2a-3c5e-4a7b-9d1e-2f4a6b8c0d1e';

const defaultChoice: OrganizationExportChoice = {
  kinds: [...defaultOrganizationExportKinds],
  includeArchived: false,
};

const customChoice: OrganizationExportChoice = {
  kinds: ['client_documentation', 'offers'],
  includeArchived: true,
};

const preparingArchive = (
  overrides: Partial<Extract<OrganizationExport, { state: 'preparing' }>> = {}
): Extract<OrganizationExport, { state: 'preparing' }> => ({
  id: exportId,
  state: 'preparing',
  choice: defaultChoice,
  requestedByName: 'Ana Popescu',
  requestedByMe: true,
  requestedAt: '2026-12-20T14:41:00+02:00',
  ...overrides,
});

const readyArchive = (
  overrides: Partial<Extract<OrganizationExport, { state: 'ready' }>> = {}
): Extract<OrganizationExport, { state: 'ready' }> => ({
  id: exportId,
  state: 'ready',
  choice: customChoice,
  requestedByName: 'Ana Popescu',
  requestedByMe: true,
  requestedAt: '2026-12-20T14:41:00+02:00',
  readyAt: '2026-12-20T14:45:00+02:00',
  expiresAt: '2026-12-27T14:45:00+02:00',
  sizeBytes: 312 * 1024 * 1024,
  replacementFailed: false,
  ...overrides,
});

const failedArchive = (
  overrides: Partial<Extract<OrganizationExport, { state: 'failed' }>> = {}
): Extract<OrganizationExport, { state: 'failed' }> => ({
  id: exportId,
  state: 'failed',
  choice: customChoice,
  requestedByName: 'Ana Popescu',
  requestedByMe: true,
  requestedAt: '2026-12-20T14:41:00+02:00',
  ...overrides,
});

type Route = (init: RequestInit | undefined) => Response;

function mockExportApi({
  role = 'owner' as 'owner' | 'specialist',
  email = 'ana@protect.ro' as string | null,
  current = (() => Response.json({ archive: null })) as Route,
  create = ((init) => {
    const body = JSON.parse(String(init?.body)) as OrganizationExportChoice;
    return Response.json({ archive: preparingArchive({ choice: body }) }, { status: 202 });
  }) as Route,
  download = (() =>
    Response.json({
      url: 'https://storage.example.test/signed/archive.zip',
      fileName: 'Protect SSM - arhivă 20.12.2026.zip',
    })) as Route,
} = {}) {
  mockApi(
    (init, { pathname }) => {
      const method = init?.method ?? 'GET';
      if (pathname === '/organization/exports/current' && method === 'GET') return current(init);
      if (pathname === '/organization/exports' && method === 'POST') return create(init);
      if (pathname.startsWith('/organization/exports/') && pathname.endsWith('/download')) {
        return download(init);
      }
      if (pathname === '/me/invitations') return Response.json({ items: [] });
    },
    {
      me: meRecord({
        user: { ...meResponse.user, email },
        membership: { ...meResponse.membership, role },
      }),
    }
  );
}

const mount = () => mountApp(authFixture(makeSession()).client, '/organizatie/export-date');

installFetchMock();

afterEach(() => {
  vi.useRealTimers();
  vi.mocked(leaveFor).mockClear();
});

describe('organization export formatting', () => {
  it('formats sizes in KB, MB and GB using Romanian decimals', () => {
    expect(formatArchiveSize(450 * 1024)).toBe('450 KB');
    expect(formatArchiveSize(312 * 1024 * 1024)).toBe('312 MB');
    expect(formatArchiveSize(Math.round(1.4 * 1024 ** 3))).toBe('1,4 GB');
  });

  it('formats the requested line in Bucharest time with and without a requester name', () => {
    const timestamp = '2026-12-20T12:41:00Z';
    expect(formatRequestedLine('Ana Popescu', timestamp, 312 * 1024 * 1024)).toBe(
      'Cerută de Ana Popescu pe 20 decembrie, la 14:41 · 312 MB'
    );
    expect(formatRequestedLine(null, timestamp, 312 * 1024 * 1024)).toBe(
      'Cerută pe 20 decembrie, la 14:41 · 312 MB'
    );
  });

  it('counts down the expiry in Bucharest calendar days, tomorrow, and the hour on the last day', () => {
    const expires = '2026-12-27T12:41:00Z';
    expect(formatExpiryLine(expires, new Date('2026-12-20T08:00:00Z'))).toBe(
      'Expiră peste 7 zile, pe 27 decembrie.'
    );
    expect(formatExpiryLine(expires, new Date('2026-12-25T08:00:00Z'))).toBe(
      'Expiră peste 2 zile, pe 27 decembrie.'
    );
    expect(formatExpiryLine(expires, new Date('2026-12-26T08:00:00Z'))).toBe(
      'Expiră mâine, pe 27 decembrie.'
    );
    expect(formatExpiryLine(expires, new Date('2026-12-27T07:00:00Z'))).toBe(
      'Expiră azi, la 14:41.'
    );

    const earlyBucharestMorning = '2026-12-26T22:30:00Z';
    expect(formatExpiryLine(earlyBucharestMorning, new Date('2026-12-26T21:00:00Z'))).toBe(
      'Expiră mâine, pe 27 decembrie.'
    );
    expect(formatExpiryLine(earlyBucharestMorning, new Date('2026-12-26T22:05:00Z'))).toBe(
      'Expiră azi, la 00:30.'
    );
  });
});

describe('Export date tab', () => {
  it('gates the tab and route to owners and hides it from specialists', async () => {
    mockExportApi({ role: 'specialist' });
    mount();

    await screen.findByTestId('organization-export-owners-only');
    expect(screen.getAllByTestId('organization-section').map((tab) => tab.textContent)).toEqual([
      'Echipă',
      'Date firmă',
      'Abilitări',
      'Abonament',
    ]);
    expect(requestsTo('/organization/exports/current')).toHaveLength(0);
  });

  it('shows the choosing state by default, disables submit when nothing is ticked, and submits the selection', async () => {
    mockExportApi();
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('organization-export-card');
    expect(screen.getAllByTestId('organization-section').at(-1)?.textContent).toBe('Export date');
    expect(within(card).getByRole('heading', { name: 'Arhiva organizației' })).toBeTruthy();
    expect(card.querySelector('[data-help-topic="organizatie.export-date"]')).toBeTruthy();
    expect(card.textContent).toContain(
      'Descarci toate datele organizației într-un singur fișier .zip, ca să le păstrezi la tine.'
    );
    expect(card.textContent).toContain('Bifează ce intră în arhivă');
    expect(card.textContent).toContain('Durează câteva minute. Îți scriem pe email când e gata.');

    for (const kind of organizationExportKinds) {
      const box = within(card).getByRole('checkbox', { name: organizationExportKindLabels[kind] });
      expect(box.getAttribute('aria-checked')).toBe(kind === 'offers' ? 'false' : 'true');
    }
    const archivedBox = within(card).getByRole('checkbox', {
      name: 'Adaugă și clienții arhivați și lucrătorii plecați',
    });
    expect(archivedBox.getAttribute('aria-checked')).toBe('false');

    const submit = within(card).getByTestId<HTMLButtonElement>('organization-export-submit');
    expect(submit.disabled).toBe(false);
    expect(submit.dataset.variant).toBe('default');

    for (const kind of defaultOrganizationExportKinds) {
      await user.click(
        within(card).getByRole('checkbox', { name: organizationExportKindLabels[kind] })
      );
    }
    expect(submit.disabled).toBe(true);

    await user.click(within(card).getByRole('checkbox', { name: 'Ofertele' }));
    await user.click(within(card).getByRole('checkbox', { name: 'Lucrătorii' }));
    await user.click(archivedBox);
    expect(submit.disabled).toBe(false);

    await user.click(submit);

    await waitFor(() => expect(requestsTo('/organization/exports', 'POST')).toHaveLength(1));
    expect(bodiesOf('/organization/exports', 'POST')[0]).toEqual({
      kinds: ['employees', 'offers'],
      includeArchived: true,
    });
    expect(await screen.findByTestId('organization-export-preparing')).toBeTruthy();
  });

  it('shows the preparing state with the user email and polls until the archive is ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let pollCount = 0;
    mockExportApi({
      current: () => {
        pollCount += 1;
        return Response.json({
          archive: pollCount >= 2 ? readyArchive() : preparingArchive(),
        });
      },
    });
    mount();

    const preparing = await screen.findByTestId('organization-export-preparing');
    expect(screen.getByRole('heading', { name: 'Pregătim arhiva' })).toBeTruthy();
    expect(preparing.textContent).toBe(
      'Durează câteva minute. Îți scriem la ana@protect.ro când e gata, așa că poți închide pagina.'
    );
    expect(requestsTo('/organization/exports/current')).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(exportPollMs);
    });

    await screen.findByTestId('organization-export-ready');
    expect(requestsTo('/organization/exports/current')).toHaveLength(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(exportPollMs * 2);
    });
    expect(requestsTo('/organization/exports/current')).toHaveLength(2);
  });

  it('names the requester in the preparing state when another owner requested the archive', async () => {
    mockExportApi({
      current: () =>
        Response.json({
          archive: preparingArchive({ requestedByMe: false, requestedByName: 'Mihai Ionescu' }),
        }),
    });
    mount();

    const preparing = await screen.findByTestId('organization-export-preparing');
    expect(preparing.textContent).toBe(
      'Durează câteva minute. Trimitem un email către Mihai Ionescu când e gata, așa că poți închide pagina.'
    );
  });

  it('uses a neutral phrase in the preparing state when another requester has no stored name', async () => {
    mockExportApi({
      current: () =>
        Response.json({
          archive: preparingArchive({ requestedByMe: false, requestedByName: null }),
        }),
    });
    mount();

    const preparing = await screen.findByTestId('organization-export-preparing');
    expect(preparing.textContent).toBe(
      'Durează câteva minute. Trimitem un email persoanei care a cerut arhiva când e gata, așa că poți închide pagina.'
    );
  });

  it('keeps showing the preparing state when a background poll fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let phase: 'preparing' | 'failing' | 'ready' = 'preparing';
    mockExportApi({
      current: () => {
        if (phase === 'failing') {
          return Response.json(
            { error: 'service_unavailable', message: 'Temporary error' },
            { status: 503 }
          );
        }
        return Response.json({
          archive: phase === 'ready' ? readyArchive() : preparingArchive(),
        });
      },
    });
    mount();

    await screen.findByTestId('organization-export-preparing');
    phase = 'failing';

    await act(async () => {
      await vi.advanceTimersByTimeAsync(exportPollMs);
    });
    expect(screen.getByTestId('organization-export-preparing')).toBeTruthy();
    expect(screen.queryByText('Nu am putut încărca starea arhivei.')).toBeNull();

    phase = 'ready';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(exportPollMs);
    });
    await screen.findByTestId('organization-export-ready');
  });

  it('shows the ready state, downloads via the signed URL, and opens choosing with the last choice', async () => {
    const requestedAt = '2026-12-20T12:41:00Z';
    const expiresAt = '2026-12-22T12:41:00Z';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T14:00:00Z') });
    mockExportApi({
      current: () =>
        Response.json({
          archive: readyArchive({
            requestedAt,
            expiresAt,
            sizeBytes: 312 * 1024 * 1024,
          }),
        }),
    });
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('organization-export-card');
    expect(within(card).getByRole('heading', { name: 'Arhiva e gata' })).toBeTruthy();
    expect(screen.queryByTestId('organization-export-replacement-failed')).toBeNull();
    expect(card.querySelector('[data-help-topic="organizatie.export-date"]')).toBeTruthy();
    expect(screen.getByTestId('organization-export-meta').textContent).toBe(
      'Cerută de Ana Popescu pe 20 decembrie, la 14:41 · 312 MB'
    );
    expect(screen.getByTestId('organization-export-expiry').textContent).toBe(
      'Expiră peste 2 zile, pe 22 decembrie.'
    );

    const downloadButton = screen.getByTestId('organization-export-download');
    const newButton = screen.getByTestId('organization-export-prepare-new');
    expect(downloadButton.dataset.variant).toBe('default');
    expect(newButton.dataset.variant).toBe('secondary');

    await user.click(downloadButton);
    await waitFor(() =>
      expect(requestsTo(`/organization/exports/${exportId}/download`)).toHaveLength(1)
    );
    expect(vi.mocked(leaveFor)).toHaveBeenCalledWith(
      'https://storage.example.test/signed/archive.zip'
    );

    await user.click(newButton);
    await screen.findByTestId('organization-export-form');
    expect(
      screen.getByRole('checkbox', { name: 'Documentația clienților' }).getAttribute('aria-checked')
    ).toBe('true');
    expect(screen.getByRole('checkbox', { name: 'Ofertele' }).getAttribute('aria-checked')).toBe(
      'true'
    );
    expect(screen.getByRole('checkbox', { name: 'Lucrătorii' }).getAttribute('aria-checked')).toBe(
      'false'
    );
    expect(
      screen
        .getByRole('checkbox', { name: 'Adaugă și clienții arhivați și lucrătorii plecați' })
        .getAttribute('aria-checked')
    ).toBe('true');

    await user.click(screen.getByTestId('organization-export-cancel'));
    await screen.findByTestId('organization-export-ready');
  });

  it('shows a notice above the previous ready archive when its replacement failed', async () => {
    mockExportApi({
      current: () => Response.json({ archive: readyArchive({ replacementFailed: true }) }),
    });
    mount();

    const notice = await screen.findByTestId('organization-export-replacement-failed');
    expect(notice.textContent).toBe(
      'Arhiva nouă nu a putut fi pregătită. Poți descărca în continuare arhiva de dinainte sau poți pregăti alta.'
    );
    const ready = screen.getByTestId('organization-export-ready');
    expect(notice.compareDocumentPosition(ready) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the failed state with the prior choice and retries with that choice', async () => {
    mockExportApi({
      current: () => Response.json({ archive: failedArchive() }),
    });
    mount();
    const user = userEvent.setup();

    const failed = await screen.findByTestId('organization-export-failed');
    expect(failed.textContent).toContain(
      'Nu am reușit să pregătim arhiva. Știm deja de problemă și ne ocupăm de ea.'
    );
    expect(screen.getByRole('checkbox', { name: 'Ofertele' }).getAttribute('aria-checked')).toBe(
      'true'
    );
    expect(
      screen
        .getByRole('checkbox', { name: 'Adaugă și clienții arhivați și lucrătorii plecați' })
        .getAttribute('aria-checked')
    ).toBe('true');

    await user.click(screen.getByTestId('organization-export-retry'));
    await waitFor(() => expect(requestsTo('/organization/exports', 'POST')).toHaveLength(1));
    expect(bodiesOf('/organization/exports', 'POST')[0]).toEqual(customChoice);
    await screen.findByTestId('organization-export-preparing');
  });

  it('refreshes the current export on 409 export_expired during download', async () => {
    let expired = false;
    mockExportApi({
      current: () => Response.json({ archive: expired ? null : readyArchive() }),
      download: () => {
        expired = true;
        return Response.json(
          { error: 'conflict', message: 'Expired', reason: 'export_expired' },
          { status: 409 }
        );
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('organization-export-download'));

    await screen.findByTestId('organization-export-form');
    expect(requestsTo('/organization/exports/current')).toHaveLength(2);
    expect(screen.getByTestId('organization-export-error').textContent).toBe(
      'Arhiva a expirat. Poți pregăti una nouă.'
    );
    expect(vi.mocked(leaveFor)).not.toHaveBeenCalled();
  });

  it('refreshes the current export on 409 export_in_progress and clears the notice if it later fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let phase: 'none' | 'preparing' | 'failed' = 'none';
    mockExportApi({
      current: () => {
        if (phase === 'preparing') {
          phase = 'failed';
          return Response.json({ archive: preparingArchive() });
        }
        if (phase === 'failed') {
          return Response.json({ archive: failedArchive() });
        }
        return Response.json({ archive: null });
      },
      create: () => {
        phase = 'preparing';
        return Response.json(
          { error: 'conflict', message: 'In progress', reason: 'export_in_progress' },
          { status: 409 }
        );
      },
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('organization-export-submit'));

    await screen.findByTestId('organization-export-preparing');
    expect(requestsTo('/organization/exports/current')).toHaveLength(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(exportPollMs);
    });

    await screen.findByTestId('organization-export-failed');
    expect(screen.queryByTestId('organization-export-error')).toBeNull();
  });

  it('shows an impersonation refusal inline without duplicating it', async () => {
    mockExportApi({
      create: () =>
        Response.json(
          { error: 'forbidden', message: 'Forbidden', reason: 'impersonation_refused' },
          { status: 403 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('organization-export-submit'));

    expect((await screen.findByTestId('organization-export-error')).textContent).toBe(
      impersonationRefusedMessage
    );
    expect(screen.getAllByText(impersonationRefusedMessage)).toHaveLength(1);
  });
});
