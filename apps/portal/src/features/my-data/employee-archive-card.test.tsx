import '@/test/api-mock';

import { saveFile } from '@ssm-usor/ui/lib/save-file';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getPortalEmployeeArchive, useListPortalAccidentDocuments } from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockQuery,
  mountPortal,
  participation,
  stubEmployeePortal,
} from '@/test/portal';

vi.mock('@ssm-usor/ui/lib/save-file', () => ({
  saveFile: vi.fn(),
  openPreview: vi.fn(),
  PreviewBlockedError: class PreviewBlockedError extends Error {},
}));

const signedIn = () => fakeAuthClient(fakeSession());

beforeEach(() => {
  vi.mocked(saveFile).mockReset();
  stubEmployeePortal();
  mockQuery(useListPortalAccidentDocuments, { items: [] });
});

afterEach(disposeRuntimes);

describe('Documentele și datele tale', () => {
  it('renders in the side column after the data cards with a full-width download button', async () => {
    mountPortal(signedIn(), '/contul-meu/date-personale');

    const data = await screen.findByTestId('my-data');
    const card = screen.getByTestId('my-data-archive');

    expect(data.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe(
      'Documentele și datele tale'
    );
    expect(card.textContent).toContain('Fișe, act adițional și rezultate la teste.');
    expect(within(card).queryByTestId('my-data-archive-accident')).toBeNull();

    const button = within(card).getByTestId('my-data-archive-download');
    expect(button.textContent).toBe('Descarcă tot');
    expect(button.className).toContain('w-full');
    expect(button).toHaveProperty('disabled', false);
  });

  it('shows the pending label while downloading and saves the zip file', async () => {
    let resolveArchive!: (file: File) => void;
    vi.mocked(getPortalEmployeeArchive).mockImplementation(
      () =>
        new Promise<File>((resolve) => {
          resolveArchive = resolve;
        })
    );
    mountPortal(signedIn(), '/contul-meu/date-personale');

    const button = await screen.findByTestId('my-data-archive-download');
    await userEvent.click(button);

    expect(button.textContent).toBe('Pregătim fișierul…');
    expect(button).toHaveProperty('disabled', true);
    expect(getPortalEmployeeArchive).toHaveBeenCalledWith(
      participation().participantId,
      expect.objectContaining({ baseUrl: 'http://localhost:8787' })
    );

    const zip = new File([new Uint8Array([80, 75, 5, 6])], 'Pop Ana - documente.zip', {
      type: 'application/zip',
    });
    resolveArchive(zip);

    await waitFor(() => expect(button).toHaveProperty('disabled', false));
    expect(button.textContent).toBe('Descarcă tot');
    expect(saveFile).toHaveBeenCalledWith(zip, 'Pop Ana - documente.zip');
  });

  it('shows a retryable failure message when the download fails', async () => {
    vi.mocked(getPortalEmployeeArchive).mockRejectedValueOnce(
      new ApiHttpError(503, {
        error: 'service_unavailable',
        message: 'PDF unavailable.',
        reason: 'pdf_unavailable',
      })
    );
    mountPortal(signedIn(), '/contul-meu/date-personale');

    const button = await screen.findByTestId('my-data-archive-download');
    await userEvent.click(button);

    const notice = await screen.findByTestId('my-data-archive-error');
    expect(notice.textContent).toContain('Nu am putut pregăti fișierul. Încearcă din nou.');
    expect(button).toHaveProperty('disabled', false);
    expect(button.textContent).toBe('Descarcă tot');

    const zip = new Blob([new Uint8Array([80, 75, 5, 6])], { type: 'application/zip' });
    vi.mocked(getPortalEmployeeArchive).mockResolvedValueOnce(zip);
    await userEvent.click(button);

    await waitFor(() => expect(screen.queryByTestId('my-data-archive-error')).toBeNull());
    expect(saveFile).toHaveBeenCalledWith(zip, 'Pop Ana - documente.zip');
  });

  it('tells the worker to ask the employer when the archive is too large, without suggesting a retry', async () => {
    vi.mocked(getPortalEmployeeArchive).mockRejectedValueOnce(
      new ApiHttpError(409, {
        error: 'conflict',
        message: 'The archive exceeds its 60 MiB size limit.',
        reason: 'archive_too_large',
      })
    );
    mountPortal(signedIn(), '/contul-meu/date-personale');

    await userEvent.click(await screen.findByTestId('my-data-archive-download'));

    const notice = await screen.findByTestId('my-data-archive-error');
    expect(notice.textContent).toContain(
      'Arhiva e prea mare pentru o singură descărcare. Cere documentele angajatorului.'
    );
    expect(notice.textContent).not.toContain('Încearcă din nou');
  });

  it('mentions accident documents when the worker has a case with portal documents', async () => {
    mockQuery(useListPortalAccidentDocuments, {
      items: [
        {
          caseId: '6f0c3e43-0c1b-4f4b-8a1e-0000000005f1',
          occurredAt: '2026-11-14T08:40:00Z',
          documents: [{ kind: 'fiam', id: '6f0c3e43-0c1b-4f4b-8a1e-0000000005f2' }],
        },
      ],
    });
    mountPortal(signedIn(), '/contul-meu/date-personale');

    const extra = await screen.findByTestId('my-data-archive-accident');
    expect(extra.textContent).toBe('Accident — proces-verbal, FIAM și declarația ta.');
  });
});
