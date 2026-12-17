import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { bodyOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { importDetail, importFile, importId, readyDetail, summaryOf } from '@/test/import-fixture';
import { mountApp } from '@/test/mount';

import { pollMs } from './use-import';

const splitId = '7a2f3e4d-5c6b-4d7e-8f90-a1b2c3d4e5f6';

const sheet = (name: string) =>
  importFile({
    fileName: name,
    uploadPath: name,
    mimeType: name.endsWith('.HEIC') ? 'image/heic' : 'image/jpeg',
    state: 'for_employees',
    documentKind: 'training_sheet',
    isScan: true,
    pageCount: null,
  });

const otherFiles = [
  importFile({ state: 'other_company', companyName: 'Patiseria Floare de Colț SRL' }),
  importFile({ state: 'other_company', companyName: 'Patiseria Floare de Colț SRL' }),
];

const setAside = importFile({
  fileName: 'Coperta dosar SSM.pdf',
  mimeType: 'application/pdf',
  state: 'set_aside',
  documentKind: 'cover',
  reason: 'Copertă, etichetă sau cuprins: nu conține date despre client.',
});

function readingDetail(overrides: Record<string, unknown> = {}) {
  return importDetail({
    files: [
      importFile({ fileName: 'Decizie 1 organizare SSM 2024.docx' }),
      importFile({
        fileName: 'Instructiuni proprii PSI brutarie.doc',
        documentKind: 'own_instructions',
      }),
      importFile({
        fileName: 'Decizie numire PSI 2021 scan.pdf',
        mimeType: 'application/pdf',
        isScan: true,
        pageCount: 1,
      }),
      importFile({
        fileName: 'Registru instructaj PSI 2022 scan.pdf',
        mimeType: 'application/pdf',
        isScan: true,
        state: 'prepared',
        pageCount: 6,
      }),
      importFile({
        fileName: 'Evaluare riscuri 2019.pdf',
        mimeType: 'application/pdf',
        state: 'failed',
        documentKind: null,
        reason: 'Fișierul este protejat cu parolă.',
      }),
      sheet('IMG_2041.jpg'),
      sheet('IMG_2042.HEIC'),
      setAside,
      ...otherFiles,
    ],
    otherCompanies: [
      {
        name: 'Patiseria Floare de Colț SRL',
        cui: '40118562',
        fileIds: otherFiles.map((file) => file.id),
      },
    ],
    ...overrides,
  });
}

function mockImport(detail: ReturnType<typeof importDetail>, read?: () => Response) {
  mockApi((init, url) => {
    const method = init?.method ?? 'GET';
    if (url.pathname === `/imports/${importId}` && method === 'GET') {
      return Response.json({ import: detail });
    }
    if (url.pathname === `/imports/${importId}/source`) {
      return Response.json({
        fileId: 'x',
        uploadPath: url.searchParams.get('file'),
        fileName: 'x',
        page: null,
        original: { url: 'https://storage.example/original.jpg', mimeType: 'image/jpeg' },
        derived: { url: 'https://storage.example/upright.jpg', mimeType: 'image/jpeg' },
        text: null,
        pages: null,
        match: null,
        expiresInSeconds: 300,
      });
    }
    if (url.pathname === `/imports/${importId}/split`) {
      return Response.json(
        { import: summaryOf(importDetail({ id: splitId, status: 'preparing' })) },
        { status: 201 }
      );
    }
    if (url.pathname === `/imports/${importId}/abandon`) return new Response(null, { status: 204 });
    if (url.pathname.endsWith('/read')) {
      if (read) return read();
      return Response.json({ import: summaryOf(importDetail({ status: 'reading' })) });
    }
    if (url.pathname === '/imports') return Response.json({ items: [] });
    if (url.pathname === '/clients') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0 });
    }
    return undefined;
  });
}

const mount = () => mountApp(authFixture(makeSession()).client, `/clienti/import/${importId}`);

afterEach(() => {
  vi.useRealTimers();
});

installFetchMock();

describe('the processing page', () => {
  it('shows scan progress, overlapping file categories and the retained files', async () => {
    mockImport(readingDetail());
    mount();

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Citim documentele'
    );
    await waitFor(() => expect(document.title).toContain('Import din documente'));
    expect(screen.getByText('dosar-ssm.zip și 2 fotografii')).toBeTruthy();
    const notice = screen.getByTestId('import-can-leave');
    expect(notice.textContent).toContain('Citirea continuă în fundal.');
    expect(
      within(notice).getByRole('link', { name: 'Vezi importurile de clienți' }).getAttribute('href')
    ).toBe('/importuri/clienti');
    const steps = screen.getAllByTestId('import-step');
    expect(steps.map((step) => step.dataset.state)).toEqual(['done', 'done', 'current', 'next']);
    expect(steps[2]!.getAttribute('aria-current')).toBe('step');
    expect(
      screen.getByRole('progressbar', { name: 'Scanări citite' }).getAttribute('aria-valuenow')
    ).toBe('50');
    expect(screen.getByRole('heading', { name: '1 din 2' })).toBeTruthy();
    expect(screen.getByTestId('import-steps').textContent).toContain(
      'Estimăm că la confirmare rămân 7 fișiere la client, în Alte documente'
    );
    expect(screen.queryByRole('link', { name: 'Alte documente' })).toBeNull();
    expect(screen.getByText('pentru datele firmei').parentElement?.textContent).toContain('4');
    expect(screen.getByText('cu instrucțiuni proprii').parentElement?.textContent).toContain('1');

    expect(screen.getByTestId('import-now').querySelector('[aria-live]')).toBeNull();
    const filesLink = screen.getByRole('link', { name: 'Fișierele importului' });
    expect(filesLink.getAttribute('href')).toBe(`/clienti/import/${importId}/fisiere`);
    await userEvent.click(filesLink);
    const documents = await screen.findByTestId('import-group-documents');
    expect(screen.queryByTestId('import-steps')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Fișierele importului' })).toBeTruthy();
    expect(screen.getByTestId('import-abandon').textContent).toBe('Oprește importul');
    expect(documents.textContent).toContain('Toate în lucru, se termină împreună');
    expect(within(documents).getAllByTestId('import-file-row')[1]!.textContent).toContain(
      'Instrucțiuni proprii, 2 pagini'
    );
    const scans = within(screen.getByTestId('import-group-scans')).getAllByTestId(
      'import-file-row'
    );
    expect(scans.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Citit'),
      expect.stringContaining('Urmează'),
    ]);
    expect(screen.getByTestId('import-group-failed').textContent).toContain(
      'Fișierul este protejat cu parolă.'
    );
    expect(screen.getByTestId('import-group-set-aside').textContent).toContain('Copertă');
    expect(screen.queryByTestId('import-read-set-aside')).toBeNull();

    const employees = screen.getByTestId('import-group-employees');
    await waitFor(() =>
      expect(within(employees).getAllByTestId('import-thumbnail')).toHaveLength(1)
    );
    expect(within(employees).getByTestId('import-thumbnail').getAttribute('src')).toBe(
      'https://storage.example/upright.jpg'
    );
    expect(within(employees).getAllByTestId('import-thumbnail-placeholder')).toHaveLength(1);
    expect(
      requestsTo(`/imports/${importId}/source`).map(([input]) =>
        new URL(String(input)).searchParams.get('file')
      )
    ).toEqual(['IMG_2041.jpg']);
  });

  it('links to an existing client and its documents while reading', async () => {
    const client = {
      id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
      legalName: 'Brutăria Spicul Auriu SRL',
    };
    mockImport(readingDetail({ client, intoExistingClient: true }));
    mount();
    expect((await screen.findByRole('link', { name: 'Alte documente' })).getAttribute('href')).toBe(
      `/clienti/${client.id}/alte-documente`
    );
    expect(screen.getByRole('link', { name: client.legalName }).getAttribute('href')).toBe(
      `/clienti/${client.id}`
    );
  });

  it('keeps the file list open when reading finishes and links to the proposal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const detail = readingDetail();
    mockImport(detail);
    mountApp(authFixture(makeSession()).client, `/clienti/import/${importId}/fisiere`);
    await screen.findByTestId('import-group-documents');
    expect(screen.getByTestId('page-back').getAttribute('href')).toBe(
      `/clienti/import/${importId}`
    );
    Object.assign(detail, readyDetail());
    await vi.advanceTimersByTimeAsync(pollMs);
    expect(
      (await screen.findByRole('link', { name: 'Verifică propunerea' })).getAttribute('href')
    ).toBe(`/clienti/import/${importId}`);
    expect(screen.getByRole('heading', { name: 'Fișierele importului' })).toBeTruthy();
  });

  it('stays on the reported stage until polling returns the proposal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const detail = importDetail({ status: 'sorting', files: [importFile(), importFile()] });
    mockImport(detail);
    mount();
    const meter = await screen.findByRole('progressbar', { name: 'Sortăm documentele' });
    expect(meter.hasAttribute('aria-valuenow')).toBe(false);
    expect(screen.queryByText('pentru datele firmei')).toBeNull();
    await vi.advanceTimersByTimeAsync(pollMs * 3);
    expect(screen.getAllByTestId('import-step')[1]!.getAttribute('aria-current')).toBe('step');
    detail.status = 'reading';
    await vi.advanceTimersByTimeAsync(pollMs);
    expect(await screen.findByRole('heading', { name: '2 documente' })).toBeTruthy();
    expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
    detail.status = 'checking';
    await vi.advanceTimersByTimeAsync(pollMs);
    expect(await screen.findByText('Verificăm sursele')).toBeTruthy();
    Object.assign(detail, readyDetail());
    await vi.advanceTimersByTimeAsync(pollMs);
    expect(await screen.findByTestId('import-review-hub')).toBeTruthy();
    expect(screen.queryByTestId('import-processing')).toBeNull();
  });

  it("warns about another company's documents and imports them separately", async () => {
    mockImport(readingDetail());
    mount();

    const warning = await screen.findByTestId('import-other-company');
    expect(warning.textContent).toContain('2 documente aparțin altei firme');
    expect(warning.textContent).toContain(
      'Patiseria Floare de Colț SRL · Nu le preluăm la acest client.'
    );
    await userEvent.click(within(warning).getByRole('button', { name: 'Importă separat' }));

    await waitFor(() =>
      expect(bodyOf(`/imports/${importId}/split`, 'POST')).toEqual({
        fileIds: otherFiles.map((file) => file.id),
      })
    );
    expect(
      await within(warning).findByRole('button', { name: 'Import separat pornit' })
    ).toBeTruthy();
  });

  it('ends a sentence once after a company name that ends in a period', async () => {
    mockImport(
      readingDetail({
        status: 'confirmed',
        confirmedAt: '2026-10-28T09:30:00+00:00',
        client: {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          legalName: 'S.C. SPICUL AURIU S.R.L.',
        },
        otherCompanies: [
          {
            name: 'PATISERIA FLOARE DE COLȚ S.R.L.',
            cui: '40118562',
            fileIds: otherFiles.map((file) => file.id),
          },
        ],
      })
    );
    mount();

    expect((await screen.findByTestId('import-confirmed')).textContent).toContain(
      'Datele au fost preluate în S.C. SPICUL AURIU S.R.L.'
    );
    expect(screen.getByTestId('import-other-company').textContent).toContain(
      'firmei PATISERIA FLOARE DE COLȚ S.R.L. Un import'
    );
    expect(document.body.textContent).not.toContain('S.R.L..');
  });

  it('stops the import after asking, and goes back to the client list', async () => {
    mockImport(readingDetail());
    const runtime = mount();

    await userEvent.click(await screen.findByTestId('import-abandon'));
    const dialog = await screen.findByTestId('import-abandon-dialog');
    expect(within(dialog).getByRole('heading').textContent).toBe('Oprești importul?');
    await userEvent.click(within(dialog).getByTestId('import-abandon-confirm'));

    await waitFor(() => expect(runtime.router.state.location.pathname).toBe('/clienti'));
    expect(requestsTo(`/imports/${importId}/abandon`, 'POST')).toHaveLength(1);
  });

  it('shows where a failed import stopped and why', async () => {
    mockImport(
      readingDetail({
        status: 'failed',
        failedAt: '2026-10-28T09:05:00+00:00',
        failureReason: 'Serviciul care citește documentele nu a răspuns.',
      })
    );
    mount();

    const notice = await screen.findByTestId('import-failed');
    expect(within(notice).getByTestId('import-failed-message').textContent).toBe(
      'Serviciul care citește documentele nu a răspuns. Renunță la import și încearcă din nou.'
    );
    expect((await within(notice).findByTestId('import-report')).textContent).toBe(
      'Raportează o problemă cu importul'
    );
    expect(screen.getAllByTestId('import-step').map((step) => step.dataset.state)).toEqual([
      'done',
      'done',
      'failed',
      'next',
    ]);
    expect(screen.getByTestId('import-abandon').textContent).toBe('Renunță la import');
  });

  it('says the credits were given back after a failure on our side', async () => {
    mockImport(
      readingDetail({
        status: 'failed',
        failedAt: '2026-10-28T09:05:00+00:00',
        failureReason: 'Importul s-a oprit din cauza unei erori.',
        credits: { used: 0, atStart: 25, scannedPages: 0, refunded: true },
      })
    );
    mount();

    const notice = await screen.findByTestId('import-failed');
    expect(within(notice).getByTestId('import-failed-message').textContent).toBe(
      'Importul s-a oprit din cauza unei erori. Creditele AI ți-au fost returnate. Renunță la import și încearcă din nou.'
    );
    expect((await within(notice).findByTestId('import-report')).textContent).toBe(
      'Raportează o problemă cu importul'
    );
  });

  it('follows an import whose files are still uploading until its reading starts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let status = 'uploading';
    mockApi((init, url) => {
      if (url.pathname === `/imports/${importId}`) {
        const detail = importDetail({
          status,
          createdAt: new Date().toISOString(),
          startedAt: null,
        });
        status = 'preparing';
        return Response.json({ import: detail });
      }
      if (url.pathname === '/imports') return Response.json({ items: [] });
      return undefined;
    });
    mount();

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Se încarcă fișierele'
    );
    expect(screen.getByTestId('import-upload-underway').textContent).toContain(
      'Citirea pornește când ajung toate'
    );
    expect(screen.queryByTestId('import-upload-unfinished')).toBeNull();
    expect(screen.getByTestId('import-announcement').textContent).toBe('');
    expect(requestsTo(`/imports/${importId}`, 'GET')).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(pollMs);
    await waitFor(() => expect(requestsTo(`/imports/${importId}`, 'GET')).toHaveLength(2), {
      timeout: 200,
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Citim documentele' })
    ).toBeTruthy();
    expect(screen.getByTestId('import-announcement').textContent).toBe(
      'Pasul 1 din 4: Pregătim fișierele.'
    );
  });

  it('says an upload that never finished will not start by itself', async () => {
    mockImport(
      importDetail({
        status: 'uploading',
        createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
        startedAt: null,
      })
    );
    mount();

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
      'Încărcarea nu s-a terminat'
    );
    expect(screen.getByTestId('import-upload-unfinished').textContent).toContain(
      'Renunță la import'
    );
  });

  it('sends a file set aside back to be read once the proposal is ready, after a warning', async () => {
    mockImport(
      readingDetail({
        status: 'ready',
        readyAt: '2026-10-28T09:20:00+00:00',
        version: 2,
        changes: { fields: { 'client.contactPhone': { value: '0745 218 903' } }, items: {} },
      })
    );
    mount();

    await userEvent.click(await screen.findByTestId('import-read-set-aside'));
    const dialog = await screen.findByTestId('import-read-set-aside-dialog');
    expect(dialog.textContent).toContain('Ce ai schimbat în propunerea de acum se pierde.');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Recitește datele clientului' })
    );

    await waitFor(() =>
      expect(requestsTo(`/imports/${importId}/files/${setAside.id}/read`, 'POST')).toHaveLength(1)
    );
  });

  it('keeps unclassified instructions eligible for client reading without implying they are processed for the library', async () => {
    const instructions = importFile({
      fileName: 'IPSSM brutarie 2023.docx',
      state: 'set_aside',
      documentKind: 'own_instructions',
      reason:
        'Instrucțiuni proprii: aplicația le alcătuiește din biblioteca ta de instrucțiuni proprii. Le citim doar dacă ceri.',
    });
    mockImport(
      importDetail({
        status: 'ready',
        readyAt: '2026-10-28T09:20:00+00:00',
        files: [importFile({ fileName: 'Decizie 1 organizare SSM 2024.docx' }), instructions],
      }),
      () =>
        Response.json(
          { error: 'unprocessable', message: 'Too much text.', reason: 'import_too_much_text' },
          { status: 422 }
        )
    );
    mount();

    const group = await screen.findByTestId('import-group-set-aside');
    expect(group.textContent).toContain(
      'Instrucțiuni proprii fără domeniu SSM sau SU identificat.'
    );
    expect(screen.queryByTestId('import-group-library')).toBeNull();
    expect(within(group).getByTestId('import-read-set-aside').textContent).toBe(
      'Include în citirea clientului'
    );
    await userEvent.click(within(group).getByTestId('import-read-set-aside'));

    expect(
      await screen.findByText(
        'Cu acest fișier, documentele au prea mult text pentru un singur import.'
      )
    ).toBeDefined();
  });

  it('separates library instruction files and links each to its own domain without offering a client reread', async () => {
    const ssm = importFile({
      fileName: 'IPSSM.docx',
      state: 'set_aside',
      documentKind: 'own_instructions',
      documentDomain: 'ssm',
      reason: 'Instrucțiuni proprii: le citim pentru biblioteca ta de instrucțiuni proprii.',
    });
    const su = importFile({
      fileName: 'IPSU.docx',
      state: 'set_aside',
      documentKind: 'own_instructions',
      documentDomain: 'su',
    });
    const requested = importFile({
      fileName: 'IPSSM cerut pentru date client.docx',
      state: 'read',
      documentKind: 'own_instructions',
      documentDomain: 'ssm',
    });
    mockImport(
      importDetail({
        status: 'ready',
        files: [ssm, su, requested, setAside],
        libraryParts: [
          { part: 'instructions_ssm', status: 'failed', expiresAt: null },
          { part: 'instructions_su', status: 'to_review', expiresAt: null },
        ],
      })
    );
    mount();

    const library = await screen.findByTestId('import-group-library');
    expect(within(library).getByRole('heading').textContent).toContain(
      'Instrucțiuni pentru bibliotecă'
    );
    expect(within(library).queryByTestId('import-read-set-aside')).toBeNull();
    expect(within(library).getByRole('link', { name: 'Vezi IPSSM' }).getAttribute('href')).toBe(
      `/clienti/import/${importId}/instructiuni/ssm`
    );
    expect(within(library).getByRole('link', { name: 'Vezi IPSU' }).getAttribute('href')).toBe(
      `/clienti/import/${importId}/instructiuni/su`
    );
    const excluded = screen.getByTestId('import-group-set-aside');
    expect(excluded.textContent).not.toContain('IPSSM.docx');
    expect(excluded.textContent).not.toContain('IPSU.docx');
    expect(within(excluded).getByTestId('import-read-set-aside')).toBeDefined();
    expect(screen.getByTestId('import-group-documents').textContent).toContain(requested.fileName);
  });

  it('says when sending a scan back would pass the scanned pages of one import', async () => {
    mockImport(readingDetail({ status: 'ready', readyAt: '2026-10-28T09:20:00+00:00' }), () =>
      Response.json(
        { error: 'unprocessable', message: 'Too many scans.', reason: 'import_too_many_scans' },
        { status: 422 }
      )
    );
    mount();

    await userEvent.click(await screen.findByTestId('import-read-set-aside'));

    expect(
      await screen.findByText(
        'Cu acest fișier, sunt prea multe pagini scanate pentru un singur import: cel mult 150.'
      )
    ).toBeDefined();
  });
});
