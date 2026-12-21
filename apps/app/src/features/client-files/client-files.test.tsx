import { readOnlyReason } from '@ssm-usor/contracts';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readOnlyMessage } from '@/lib/api-errors';
import { bodyOf, fetchMock, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, employeeRecord, meRecord, meResponse } from '@/test/records';
import { replayedText } from '@/test/replay';
import { riskSheetReads } from '@/test/risk-sheets';
import { fullText } from '@/test/text';

const client = clientRecord({ promotedAt: '2026-09-20T10:00:00+00:00' });

const certificate = {
  id: '0b8f6a52-4f0e-4d3a-9c1b-7e2d5a6f8c01',
  name: 'Certificat de înregistrare',
  note: 'Copie conformă, primită de la contabil.' as string | null,
  ownersOnly: false,
  employee: null as { id: string; lastName: string; firstName: string } | null,
  originalFileName: 'certificat.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 1_258_291,
  sha256: 'a'.repeat(64),
  uploadedBy: { id: 'user-two', fullName: 'Ana Ionescu' as string | null },
  canChange: true,
  createdAt: '2026-09-29T09:00:00+00:00',
  updatedAt: '2026-09-29T09:00:00+00:00',
  link: {
    url: 'http://127.0.0.1:54321/storage/v1/object/sign/client-files/certificat',
    fileName: 'certificat.pdf',
    disposition: 'inline' as 'inline' | 'attachment',
    expiresInSeconds: 600,
  },
};

const offer = {
  ...certificate,
  id: '3c9d2e71-8a4b-4f6c-b1d0-5e7f9a2b4c6d',
  name: 'Ofertă 2026',
  note: null,
  ownersOnly: true,
  originalFileName: 'oferta.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  sizeBytes: 48_000,
  canChange: false,
  link: {
    url: 'http://127.0.0.1:54321/storage/v1/object/sign/client-files/oferta',
    fileName: 'oferta.xlsx',
    disposition: 'attachment' as 'inline' | 'attachment',
    expiresInSeconds: 600,
  },
};

const employee = employeeRecord({
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  lastName: 'Popescu',
  firstName: 'Ion',
  employeeNumber: 'A-17',
  jobTitle: 'Sudor',
  jobPosition: { id: '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f', name: 'Sudor', archived: false },
  hiredAt: '2020-03-01',
  workplace: null,
});

const trainingSheet = {
  ...certificate,
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  name: 'Fișă de instruire 2019',
  note: null,
  employee: { id: employee.id, lastName: 'Popescu', firstName: 'Ion' },
  originalFileName: 'IMG_2041.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 800_000,
  link: { ...certificate.link, fileName: 'IMG_2041.jpg' },
};

const filesPath = `/clients/${clientId}/files`;
const employeePath = `/clients/${clientId}/employees/${employee.id}`;
const employeePage = `/clienti/${clientId}/angajati/${employee.id}/documente`;

type Handler = (init: RequestInit | undefined, url: URL) => Response | Promise<Response>;

function mockFilesApi({
  role = 'specialist' as 'owner' | 'specialist',
  company = client as typeof client,
  items = [certificate, offer] as unknown[],
  update = ((init) =>
    Response.json({ file: { ...certificate, ...JSON.parse(String(init?.body)) } })) as Handler,
  ownersOnly = ((init) =>
    Response.json({ file: { ...certificate, ...JSON.parse(String(init?.body)) } })) as Handler,
  remove = (() => new Response(null, { status: 204 })) as Handler,
} = {}) {
  mockApi(
    (init, url) => {
      const { pathname } = url;
      const method = init?.method ?? 'GET';
      if (pathname === `/clients/${clientId}`) return Response.json({ client: company });
      if (pathname === employeePath) return Response.json({ employee });
      if (pathname === `${employeePath}/participant`) {
        return Response.json({ participant: null, invitation: null });
      }
      if (pathname === `${employeePath}/signing-agreement/state`) {
        return Response.json({ agreement: null, unavailable: null });
      }
      if (pathname === filesPath) return Response.json({ items });
      if (pathname.endsWith('/owners-only')) return ownersOnly(init, url);
      if (pathname.startsWith(`${filesPath}/`)) {
        return method === 'DELETE' ? remove(init, url) : update(init, url);
      }
      if (pathname === `/clients/${clientId}/service-contract`) {
        return Response.json({}, { status: 500 });
      }
      if (pathname === `/clients/${clientId}/owner-notes`) {
        return Response.json({ notes: { body: '', updatedAt: null } });
      }
      return riskSheetReads(pathname, method);
    },
    { me: meRecord({ membership: { ...meResponse.membership, role } }) }
  );
}

type Sent = { url: URL; headers: Record<string, string>; body: Blob };

const uploads: Sent[] = [];

const stored = (sent: Sent) => ({
  status: 201,
  body: {
    file: { ...certificate, name: sent.url.searchParams.get('fileName')!.replace(/\.[^.]+$/, '') },
  },
});

let answerUpload: (sent: Sent) => { status: number; body: unknown } = stored;

let holdUploads: Promise<void> = Promise.resolve();

class FakeXhr {
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = '';
  responseURL = '';
  private url = '';
  private headers: Record<string, string> = {};

  open(_method: string, url: URL | string) {
    this.url = String(url);
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  getResponseHeader() {
    return null;
  }
  abort() {}
  send(body: Blob) {
    const sent = { url: new URL(this.url), headers: this.headers, body };
    uploads.push(sent);
    void holdUploads.then(() =>
      setTimeout(() => {
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: body.size,
          total: body.size,
        } as ProgressEvent);
        const answer = answerUpload(sent);
        this.status = answer.status;
        this.responseText = JSON.stringify(answer.body);
        this.responseURL = this.url;
        this.onload?.();
      }, 0)
    );
  }
}

const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' });

const mount = (path = `/clienti/${clientId}/alte-documente`) =>
  mountApp(authFixture(makeSession()).client, path);

beforeEach(() => {
  uploads.length = 0;
  answerUpload = stored;
  holdUploads = Promise.resolve();
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
});

afterEach(() => {
  vi.restoreAllMocks();
});

installFetchMock();

describe('the other documents of a client', () => {
  it('is the last page of the documentation, and lists each file with its size, date and uploader', async () => {
    mockFilesApi();
    mount();

    const rows = await screen.findAllByTestId('client-file-row');
    await waitFor(() => expect(document.title).toBe('Alte documente — VELOCE CAFE SRL — SSM Ușor'));
    expect(screen.queryByTestId('client-section-next')).toBeNull();
    expect(rows).toHaveLength(2);
    const [first, second] = rows;
    expect(within(first!).getByTestId('client-file-open').textContent).toBe(
      'Certificat de înregistrare'
    );
    expect(within(first!).getByTestId('client-file-row-note').textContent).toBe(
      'Copie conformă, primită de la contabil.'
    );
    expect(within(first!).getByTestId('client-file-kind').textContent).toBe('PDF');
    expect(first!.textContent).toContain('1,2 MB');
    expect(first!.textContent).toContain('29.09.2026');
    expect(first!.textContent).toContain('Ana Ionescu');
    expect(within(second!).getByTestId('client-file-kind').textContent).toBe('Excel');
    expect(second!.textContent).toContain('47 KB');
  });

  it('lets a specialist upload and change their own files, but not choose who sees them', async () => {
    mockFilesApi();
    mount();

    const user = userEvent.setup();

    const [first, second] = await screen.findAllByTestId('client-file-row');
    expect(within(first!).getByTestId('client-file-actions')).toBeTruthy();
    expect(within(second!).queryByTestId('client-file-actions')).toBeNull();
    expect(within(second!).getByTestId('client-file-download')).toBeTruthy();

    await user.click(within(first!).getByTestId('client-file-actions'));
    expect(await screen.findByTestId('client-file-rename')).toBeTruthy();
    expect(screen.queryByTestId('client-file-owners-only-switch')).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(screen.getByTestId('client-files-upload'));
    const dialog = await screen.findByTestId('client-files-upload-dialog');
    expect(within(dialog).getByTestId('client-files-choose')).toBeTruthy();
    expect(within(dialog).queryByTestId('client-files-owners-only')).toBeNull();
  });

  it('marks the files for owners only, and lets an owner switch a file between the two', async () => {
    mockFilesApi({ role: 'owner', items: [certificate, { ...offer, canChange: true }] });
    mount();
    const user = userEvent.setup();

    const [first, second] = await screen.findAllByTestId('client-file-row');
    expect(within(first!).queryByTestId('client-file-owners-only')).toBeNull();
    expect(within(second!).getByTestId('client-file-owners-only').textContent).toBe('Doar admini');

    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-owners-only-switch'));

    await waitFor(() =>
      expect(bodyOf(`${filesPath}/${certificate.id}/owners-only`, 'PUT')).toEqual({
        ownersOnly: true,
      })
    );
    expect(
      await screen.findByText('„Certificat de înregistrare” este acum vizibil doar pentru admini.')
    ).toBeTruthy();
  });

  it('says so when the switch fails', async () => {
    mockFilesApi({
      role: 'owner',
      ownersOnly: () => Response.json({ error: 'server_error' }, { status: 500 }),
    });
    mount();
    const user = userEvent.setup();

    const [first] = await screen.findAllByTestId('client-file-row');
    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-owners-only-switch'));

    expect(
      await screen.findByText(
        'Nu am putut schimba cine vede „Certificat de înregistrare”. Încearcă din nou.'
      )
    ).toBeTruthy();
  });

  it('offers only the list and the downloads under an archived client', async () => {
    mockFilesApi({
      role: 'owner',
      company: { ...client, archivedAt: '2026-09-29T10:00:00+00:00' },
    });
    mount();

    const [first] = await screen.findAllByTestId('client-file-row');
    expect(screen.queryByTestId('client-files-upload')).toBeNull();
    expect(screen.queryByTestId('client-file-actions')).toBeNull();
    expect(within(first!).getByTestId('client-file-download')).toBeTruthy();

    const card = screen.getByTestId('client-files-card');
    fireEvent.dragEnter(card, { dataTransfer: { types: ['Files'], files: [] } });
    expect(screen.queryByTestId('client-files-drop')).toBeNull();
    fireEvent.drop(card, { dataTransfer: { types: ['Files'], files: [pdf('aviz.pdf')] } });
    expect(screen.queryByTestId('client-files-upload-dialog')).toBeNull();
  });

  it('invites the first upload when there are no files', async () => {
    mockFilesApi({ items: [] });
    mount();

    const empty = await screen.findByTestId('client-files-empty');
    expect(empty.textContent).toContain('Niciun fișier încă');
    expect(empty.textContent).toContain('Trage fișierele aici sau alege-le de pe dispozitiv.');
    expect(screen.queryByTestId('client-files-search')).toBeNull();
    expect(screen.queryByTestId('client-files-count')).toBeNull();
    expect(
      within(empty).getByRole('link', { name: 'Ajutor: Alte documente' }).getAttribute('href')
    ).toContain('/clienti/fisiere/#alte-documente');
    await userEvent.setup().click(within(empty).getByRole('button', { name: 'Alege fișiere' }));
    expect(await screen.findByTestId('client-files-upload-dialog')).toBeTruthy();
  });
});

const openUploadDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByTestId('client-files-upload'));
  return screen.findByTestId('client-files-upload-dialog');
};

const chosenRows = (dialog: HTMLElement) => within(dialog).queryAllByTestId('client-file-upload');

describe('uploading client files', () => {
  it('lists the chosen files in a dialog and refuses some before sending them', async () => {
    mockFilesApi({ items: [] });
    mount();
    const user = userEvent.setup({ applyAccept: false });
    const large = pdf('scan.pdf');
    Object.defineProperty(large, 'size', { value: 26 * 1024 * 1024 });
    const certificate = pdf('certificat.pdf');

    const dialog = await openUploadDialog(user);
    expect(within(dialog).getByTestId('client-files-upload-submit')).toHaveProperty(
      'disabled',
      true
    );
    expect(dialog.textContent).toContain(
      'PDF, imagini, Word sau Excel, de cel mult 25 MB fiecare.'
    );
    await user.upload(within(dialog).getByTestId('client-files-input'), [
      new File(['MZ'], 'setup.exe'),
      large,
      certificate,
    ]);
    await user.upload(within(dialog).getByTestId('client-files-input'), certificate);

    const rows = chosenRows(dialog);
    expect(rows.map((row) => row.dataset.state)).toEqual(['refused', 'refused', 'ready']);
    expect(
      rows.slice(0, 2).map((row) => within(row).getByTestId('client-file-upload-error').textContent)
    ).toEqual([
      'Se pot încărca doar fișiere PDF, JPEG, PNG, Word și Excel.',
      'Fișierul depășește 25 MB.',
    ]);
    expect(rows[2]!.textContent).toContain('PDF · 1 KB');
    expect(within(dialog).getByTestId('client-files-upload-submit').textContent).toBe(
      'Încarcă fișierul'
    );
    expect(uploads).toHaveLength(0);

    await user.click(within(rows[0]!).getByTestId('client-file-upload-remove'));
    expect(chosenRows(dialog)).toHaveLength(2);

    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    expect(await screen.findByText('„certificat” a fost încărcat.')).toBeTruthy();
    expect(uploads.map((sent) => sent.url.searchParams.get('fileName'))).toEqual([
      'certificat.pdf',
    ]);
    await waitFor(() => expect(screen.queryByTestId('client-files-upload-dialog')).toBeNull());
  });

  it("keeps the dialog open after a failure, with the API's refusal under the file", async () => {
    mockFilesApi({ items: [] });
    answerUpload = (sent) =>
      sent.url.searchParams.get('fileName') === 'a.pdf'
        ? {
            status: 400,
            body: {
              error: 'validation_error',
              message: 'The content is not of that type.',
              reason: 'client_file_content_mismatch',
            },
          }
        : stored(sent);
    mount();
    const user = userEvent.setup();

    const dialog = await openUploadDialog(user);
    await user.upload(within(dialog).getByTestId('client-files-input'), [
      pdf('a.pdf'),
      pdf('b.pdf'),
    ]);
    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    expect((await within(dialog).findByTestId('client-files-upload-failed')).textContent).toBe(
      'Un fișier nu a fost încărcat. Motivul este scris sub numele lui.'
    );
    const [failed, uploaded] = chosenRows(dialog);
    expect(failed!.dataset.state).toBe('failed');
    expect(within(failed!).getByTestId('client-file-upload-error').textContent).toBe(
      'Conținutul nu corespunde tipului din numele fișierului. Salvează-l din nou din programul în care a fost creat.'
    );
    expect(uploaded!.dataset.state).toBe('uploaded');
    expect(within(dialog).queryByTestId('client-files-upload-submit')).toBeNull();
    expect(within(dialog).queryByTestId('client-files-choose')).toBeNull();
    expect(screen.queryByText('„b” a fost încărcat.')).toBeNull();

    await user.click(within(dialog).getByTestId('client-files-upload-close'));
    await waitFor(() => expect(screen.queryByTestId('client-files-upload-dialog')).toBeNull());
  });

  it('sends each file on its own, for owners only when asked, and reports the batch once', async () => {
    mockFilesApi({ role: 'owner', items: [] });
    mount();
    const user = userEvent.setup();

    const dialog = await openUploadDialog(user);
    expect(within(dialog).getByTestId('client-files-owners-only')).toBeTruthy();
    await user.upload(within(dialog).getByTestId('client-files-input'), [
      pdf('certificat.pdf'),
      pdf('proces-verbal ITM.pdf'),
    ]);
    await user.click(within(dialog).getByTestId('client-files-owners-only'));
    expect(within(dialog).getByTestId('client-files-upload-submit').textContent).toBe(
      'Încarcă 2 fișiere'
    );
    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    expect(await screen.findByText('Au fost încărcate 2 fișiere.')).toBeTruthy();
    expect(uploads.map((sent) => sent.url.pathname)).toEqual([filesPath, filesPath]);
    expect(uploads.map((sent) => Object.fromEntries(sent.url.searchParams))).toEqual([
      { fileName: 'certificat.pdf', ownersOnly: 'true' },
      { fileName: 'proces-verbal ITM.pdf', ownersOnly: 'true' },
    ]);
    expect(uploads[0]!.headers).toMatchObject({
      Authorization: 'Bearer test-access-token',
      'Content-Type': 'application/octet-stream',
    });
    await waitFor(() => expect(screen.queryByTestId('client-files-upload-dialog')).toBeNull());
    expect(requestsTo(filesPath, 'GET').length).toBeGreaterThan(1);
  });

  it('cannot be cancelled while the files are being sent', async () => {
    mockFilesApi({ items: [] });
    let release = () => {};
    holdUploads = new Promise((resolve) => (release = resolve));
    mount();
    const user = userEvent.setup();

    const dialog = await openUploadDialog(user);
    await user.upload(within(dialog).getByTestId('client-files-input'), pdf('aviz.pdf'));
    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    expect(within(dialog).getByTestId('client-files-upload-submit').textContent).toBe(
      'Se încarcă…'
    );
    expect(within(dialog).getByRole('button', { name: 'Renunță' })).toHaveProperty(
      'disabled',
      true
    );
    expect(within(dialog).queryByRole('button', { name: 'Închide' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('client-files-upload-dialog')).toBeTruthy();

    release();
    expect(await screen.findByText('„aviz” a fost încărcat.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('client-files-upload-dialog')).toBeNull());
  });

  it('opens the dialog with the files dropped on the card, and keeps a drop beside it from leaving the app', async () => {
    mockFilesApi({ items: [] });
    mount();
    const user = userEvent.setup();

    const card = await screen.findByTestId('client-files-card');
    fireEvent.dragEnter(card, { dataTransfer: { types: ['Files'], files: [] } });
    expect(screen.getByTestId('client-files-drop')).toBeTruthy();
    fireEvent.drop(card, { dataTransfer: { types: ['Files'], files: [pdf('aviz.pdf')] } });

    expect(screen.queryByTestId('client-files-drop')).toBeNull();
    const dialog = await screen.findByTestId('client-files-upload-dialog');
    expect(chosenRows(dialog).map((row) => row.dataset.state)).toEqual(['ready']);
    expect(uploads).toHaveLength(0);

    fireEvent.drop(within(dialog).getByTestId('client-files-upload-drop'), {
      dataTransfer: { types: ['Files'], files: [pdf('altul.pdf')] },
    });
    expect(chosenRows(dialog)).toHaveLength(2);

    await user.click(within(dialog).getByTestId('client-files-upload-submit'));
    expect(await screen.findByText('Au fost încărcate 2 fișiere.')).toBeTruthy();
    expect(uploads.map((sent) => sent.url.searchParams.get('ownersOnly'))).toEqual([
      'false',
      'false',
    ]);

    const beside = fireEvent.drop(document.body, {
      dataTransfer: { types: ['Files'], files: [pdf('altul.pdf')] },
    });
    expect(beside).toBe(false);
    expect(uploads).toHaveLength(2);
  });
});

describe('changing a client file', () => {
  it('renames a file and changes its note', async () => {
    mockFilesApi();
    mount();
    const user = userEvent.setup();

    const [first] = await screen.findAllByTestId('client-file-row');
    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-rename'));
    const name = await screen.findByTestId('client-file-name');
    await user.clear(name);
    await user.click(screen.getByTestId('client-file-save'));
    expect((await screen.findByTestId('client-file-name-error')).textContent).toBe(
      'Introdu numele fișierului.'
    );

    await user.type(name, 'CUI VELOCE');
    await user.clear(screen.getByTestId('client-file-note'));
    await user.click(screen.getByTestId('client-file-save'));

    await waitFor(() =>
      expect(bodyOf(`${filesPath}/${certificate.id}`, 'PATCH')).toEqual({
        name: 'CUI VELOCE',
        note: null,
      })
    );
    expect(await screen.findByText('Fișierul a fost salvat.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('client-file-dialog')).toBeNull());
  });

  it('says the account is read-only, not who may change the file, when a rename is refused for it', async () => {
    mockFilesApi({
      update: () =>
        Response.json(
          { error: 'forbidden', message: 'Read-only', reason: readOnlyReason },
          { status: 403 }
        ),
    });
    mount();
    const user = userEvent.setup();

    const [first] = await screen.findAllByTestId('client-file-row');
    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-rename'));
    await user.type(await screen.findByTestId('client-file-name'), ' nou');
    await user.click(screen.getByTestId('client-file-save'));

    expect((await screen.findByTestId('client-file-dialog-error')).textContent).toBe(
      readOnlyMessage
    );
  });

  it('has no close button and ignores Escape while the rename saves, so its failure stays on screen', async () => {
    let fail = () => {};
    mockFilesApi({
      update: () =>
        new Promise<Response>((resolve) => {
          fail = () => resolve(Response.json({ error: 'internal' }, { status: 500 }));
        }),
    });
    mount();
    const user = userEvent.setup();

    const [first] = await screen.findAllByTestId('client-file-row');
    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-rename'));
    await user.type(await screen.findByTestId('client-file-name'), ' nou');
    await user.click(screen.getByTestId('client-file-save'));
    expect(screen.getByTestId('client-file-save').textContent).toBe('Se salvează…');

    expect(screen.queryByRole('button', { name: 'Închide' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('client-file-dialog')).toBeTruthy();

    fail();
    expect((await screen.findByTestId('client-file-dialog-error')).textContent).toBe(
      'Nu am putut salva fișierul. Verifică conexiunea și încearcă din nou.'
    );
  });

  it('deletes a file only after a confirmation that names it', async () => {
    mockFilesApi();
    mount();
    const user = userEvent.setup();

    const [first] = await screen.findAllByTestId('client-file-row');
    await user.click(within(first!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-delete'));
    const dialog = await screen.findByTestId('client-file-delete-dialog');
    expect(dialog.textContent).toContain('Certificat de înregistrare se șterge definitiv');
    expect(requestsTo(`${filesPath}/${certificate.id}`, 'DELETE')).toHaveLength(0);

    await user.click(within(dialog).getByTestId('client-file-delete-confirm'));

    await waitFor(() =>
      expect(requestsTo(`${filesPath}/${certificate.id}`, 'DELETE')).toHaveLength(1)
    );
    expect(
      await screen.findByText(fullText('„Certificat de înregistrare” a fost șters.'))
    ).toBeTruthy();
  });

  it('is a real link for every file: a PDF shown in a tab of its own, a spreadsheet downloaded', async () => {
    mockFilesApi();
    mount();

    const [first, second] = await screen.findAllByTestId('client-file-row');
    const shown = within(first!).getByTestId('client-file-open');
    const shownAddress = new URL(shown.getAttribute('href')!);
    expect(shownAddress.origin + shownAddress.pathname).toBe(
      'http://localhost:8787/files/download'
    );
    expect(shownAddress.searchParams.get('source')).toBe(certificate.link.url);
    expect(shownAddress.searchParams.get('disposition')).toBe('inline');
    expect(shownAddress.searchParams.get('name')).toBe('certificat.pdf');
    expect(shown.getAttribute('target')).toBe('_blank');
    const saved = within(first!).getByTestId('client-file-download');
    expect(new URL(saved.getAttribute('href')!).searchParams.get('disposition')).toBe('attachment');
    expect(saved.getAttribute('target')).toBeNull();

    const downloaded = within(second!).getByTestId('client-file-open');
    const downloadedAddress = new URL(downloaded.getAttribute('href')!);
    expect(downloadedAddress.searchParams.get('disposition')).toBe('attachment');
    expect(downloadedAddress.searchParams.get('name')).toBe('oferta.xlsx');
    expect(downloaded.getAttribute('target')).toBeNull();
    expect(requestsTo(filesPath, 'GET')).toHaveLength(1);
  });

  it('keeps the page and reports an error when refreshing an expired file link fails', async () => {
    mockFilesApi();
    const runtime = mount();
    const [row] = await screen.findAllByTestId('client-file-row');
    const open = vi.spyOn(window, 'open').mockReturnValue(window);
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === filesPath
        ? Response.json({}, { status: 503 })
        : fallback(input, init)
    );
    const query = runtime.queryClient
      .getQueryCache()
      .find({ queryKey: [filesPath], exact: false })!;
    act(() => {
      runtime.queryClient.setQueryData(query.queryKey, query.state.data, {
        updatedAt: Date.now() - 601_000,
      });
    });

    await userEvent.click(within(row!).getByTestId('client-file-open'));

    expect((await screen.findByTestId('client-files-error')).textContent).toContain(
      'Nu am putut deschide'
    );
    expect(open).not.toHaveBeenCalled();
  });
});

describe('the files of an employee', () => {
  it("leaves them out of the client tab, which asks for the client's own files", async () => {
    mockFilesApi({ items: [certificate] });
    mount();

    await screen.findAllByTestId('client-file-row');
    expect(
      requestsTo(filesPath, 'GET').map(([input]) =>
        new URL(String(input)).searchParams.has('employeeId')
      )
    ).toEqual([false]);
  });

  it("lists only their files on the employee's Documente tab", async () => {
    mockFilesApi({ items: [trainingSheet] });
    mount(employeePage);

    const card = await screen.findByTestId('employee-files-card');
    const [row] = await within(card).findAllByTestId('client-file-row');
    expect(within(card).queryByRole('heading', { name: 'Documente' })).toBeNull();
    expect(card.closest('[data-slot="card"]')).toBeNull();
    expect(
      within(card)
        .getByRole('link', { name: 'Ajutor: Documentele lucrătorului' })
        .getAttribute('href')
    ).toContain('/clienti/fisiere/#documentele-lucrătorului');
    expect(within(card).getByTestId('client-files-count').textContent).toBe('un fișier');
    const name = within(row!).getByTestId('client-file-open');
    expect(name.textContent).toBe('Fișă de instruire 2019');
    expect(name.closest('[data-replay-mask]')).not.toBeNull();
    expect(
      requestsTo(filesPath, 'GET').map(([input]) =>
        new URL(String(input)).searchParams.get('employeeId')
      )
    ).toEqual([employee.id]);

    const user = userEvent.setup();
    await user.click(within(row!).getByTestId('client-file-actions'));
    await user.click(await screen.findByTestId('client-file-rename'));
    const dialog = await screen.findByTestId('client-file-dialog');
    expect(dialog.textContent).toContain(`Încărcat ca „${trainingSheet.originalFileName}”`);
    expect(replayedText(dialog)).not.toContain(trainingSheet.originalFileName);
  });

  it("uploads from the employee's Documente tab for that employee, whom the dialog names", async () => {
    mockFilesApi({ items: [] });
    mount(employeePage);
    const user = userEvent.setup();

    const card = await screen.findByTestId('employee-files-card');
    const empty = await within(card).findByTestId('client-files-empty');
    const heading = within(empty).getByRole('heading', { name: /Niciun fișier încă/ });
    expect(
      within(heading).getByRole('link', { name: 'Ajutor: Documentele lucrătorului' })
    ).toBeTruthy();
    expect(within(empty).getByTestId('client-files-upload').textContent).toBe('Încarcă fișiere');
    const dialog = await openUploadDialog(user);
    expect(within(dialog).getByTestId('client-files-upload-employee').textContent).toBe(
      'Pentru lucrătorul Popescu Ion.'
    );
    await user.upload(within(dialog).getByTestId('client-files-input'), pdf('fisa 2019.pdf'));
    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    const uploaded = await screen.findByText('fisa 2019', { selector: '[data-replay-mask]' });
    expect(uploaded.parentElement!.textContent).toBe('„fisa 2019” a fost încărcat.');
    expect(uploads.map((sent) => Object.fromEntries(sent.url.searchParams))).toEqual([
      { fileName: 'fisa 2019.pdf', ownersOnly: 'false', employeeId: employee.id },
    ]);
    await waitFor(() =>
      expect(
        requestsTo(filesPath, 'GET').filter(
          ([input]) => new URL(String(input)).searchParams.get('employeeId') === employee.id
        ).length
      ).toBeGreaterThan(1)
    );
  });

  it('says so when the employee is not the client’s', async () => {
    mockFilesApi({ items: [] });
    answerUpload = () => ({
      status: 400,
      body: {
        error: 'validation_error',
        message: 'This employee does not exist under this client.',
        issues: [
          { path: 'employeeId', message: 'This employee does not exist under this client.' },
        ],
      },
    });
    mount(employeePage);
    const user = userEvent.setup();

    const dialog = await openUploadDialog(user);
    await user.upload(within(dialog).getByTestId('client-files-input'), pdf('fisa.pdf'));
    await user.click(within(dialog).getByTestId('client-files-upload-submit'));

    expect((await within(dialog).findByTestId('client-file-upload-error')).textContent).toBe(
      'Lucrătorul nu mai există la acest client.'
    );
  });

  it('offers only the list and the downloads under an archived client', async () => {
    mockFilesApi({
      role: 'owner',
      company: { ...client, archivedAt: '2026-09-29T10:00:00+00:00' },
      items: [trainingSheet],
    });
    mount(employeePage);

    const card = await screen.findByTestId('employee-files-card');
    const [row] = await within(card).findAllByTestId('client-file-row');
    expect(within(card).queryByTestId('client-files-upload')).toBeNull();
    expect(within(row!).queryByTestId('client-file-actions')).toBeNull();
    expect(within(row!).getByTestId('client-file-download')).toBeTruthy();
  });
});

describe('the files of a lead', () => {
  it('are all for owners only, which the card says once instead of on every file', async () => {
    const lead = clientRecord({ stage: 'lead' });
    mockFilesApi({ role: 'owner', company: lead, items: [{ ...offer, canChange: true }] });
    const runtime = mount(`/clienti/${clientId}`);

    const card = await screen.findByTestId('client-files-card');
    expect(screen.getByTestId('lead-page')).toBeTruthy();
    expect(within(card).getByTestId('client-files-lead-hint').textContent).toContain(
      'Până devine client, fișierele lui sunt vizibile doar adminilor.'
    );
    const [row] = await within(card).findAllByTestId('client-file-row');
    expect(within(row!).queryByTestId('client-file-owners-only')).toBeNull();
    const user = userEvent.setup();

    await user.type(within(card).getByTestId('client-files-search'), 'oferta{Enter}');
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ q: 'oferta' }));
    expect(runtime.router.state.location.pathname).toBe(`/oferte/${clientId}`);
    expect(within(card).getByTestId('client-files-count').textContent).toBe('1 din 1 fișier');

    await user.click(within(row!).getByTestId('client-file-actions'));
    expect(await screen.findByTestId('client-file-rename')).toBeTruthy();
    expect(screen.queryByTestId('client-file-owners-only-switch')).toBeNull();
    await user.keyboard('{Escape}');

    const dialog = await openUploadDialog(user);
    expect(within(dialog).queryByTestId('client-files-owners-only')).toBeNull();
    expect(within(dialog).getByTestId('client-files-upload-lead-hint').textContent).toBe(
      'Până devine client, fișierele lui sunt vizibile doar adminilor.'
    );
  });
});

describe('the import folder', () => {
  const importId = '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
  const imported = (id: string, name: string, path: string | null, read = true) => ({
    ...certificate,
    id,
    name: name.replace(/\.[^.]+$/, ''),
    originalFileName: name,
    importId,
    importKind: 'client',
    importPath: path,
    importRead: read,
    importReason: read ? null : 'Fișierul este protejat cu parolă.',
    createdAt: '2026-10-27T09:00:00+00:00',
  });

  it('groups the files of an import under one collapsed row, with their folders and what was not read', async () => {
    mockFilesApi({
      items: [
        certificate,
        imported('11111111-1111-4111-8111-111111111111', 'Decizie 1.docx', 'dosar.zip/SSM'),
        imported(
          '22222222-2222-4222-8222-222222222222',
          'Evaluare riscuri 2019.pdf',
          'dosar.zip/SSM',
          false
        ),
        imported('33333333-3333-4333-8333-333333333333', 'Contract 2019.pdf', null),
      ],
    });
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname.startsWith('/storage/')
        ? new Response(new Uint8Array([37, 80, 68, 70]))
        : base(input, init)
    );
    const saved: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved.push(blob as Blob);
      return 'blob:zip';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    mount();

    const folder = await screen.findByTestId('client-import-folder');
    expect(within(folder).getByTestId('client-import-folder-title').textContent).toBe(
      'Dosar importat pe 27.10.2026'
    );
    expect(folder.textContent).toContain('3 fișiere într-un folder');
    expect(within(folder).getByTestId('client-file-kind').textContent).toBe('Dosar');
    expect(screen.getAllByTestId('client-file-row')).toHaveLength(1);

    const toggle = within(folder).getByTestId('client-import-folder-toggle');
    expect(toggle.getAttribute('aria-label')).toBe('Deschide Dosar importat pe 27.10.2026');
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByTestId('client-file-row').map((row) => row.textContent)).toEqual([
      expect.stringContaining('Contract 2019'),
      expect.stringContaining('Certificat de înregistrare'),
    ]);
    const subfolder = screen.getByTestId('client-import-subfolder');
    expect(subfolder.textContent).toContain('dosar.zip › SSM');
    await userEvent.click(within(subfolder).getByRole('button'));
    const unread = screen
      .getAllByTestId('client-file-row')
      .find((row) => row.textContent?.includes('Evaluare riscuri 2019'))!;
    expect(within(unread).getByTestId('client-file-unread').textContent).toBe(
      'Necitit la import: fișierul este protejat cu parolă'
    );
    await userEvent.click(within(folder).getByTestId('client-import-folder-actions'));
    expect((await screen.findByTestId('client-import-folder-view')).getAttribute('href')).toBe(
      `/clienti/import/${importId}`
    );
    await userEvent.keyboard('{Escape}');

    await userEvent.click(within(folder).getByTestId('client-import-folder-zip'));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.type).toBe('application/zip');
    expect(saved[0]!.size).toBeGreaterThan(3 * 4);
  });

  it("shows the scanned sheets of an employee import among the client's files as a folder of their own", async () => {
    mockFilesApi({
      items: [
        {
          ...imported('66666666-6666-4666-8666-666666666666', 'Fise scanate.pdf', null),
          importKind: 'employees',
        },
      ],
    });
    mount();

    const folder = await screen.findByTestId('client-import-folder');
    expect(within(folder).getByTestId('client-import-folder-title').textContent).toBe(
      'Fișe importate pe 27.10.2026'
    );
    expect(folder.textContent).toContain('un fișier');
    expect(
      within(folder).getByTestId('client-import-folder-toggle').getAttribute('aria-label')
    ).toBe('Deschide Fișe importate pe 27.10.2026');
    await userEvent.click(within(folder).getByTestId('client-import-folder-actions'));
    expect((await screen.findByTestId('client-import-folder-view')).getAttribute('href')).toBe(
      `/clienti/${clientId}/angajati/import/${importId}`
    );
  });

  it("shows an employee's sheet photographs from an import as an open folder of their own", async () => {
    const photo = (id: string, name: string) => ({
      ...imported(id, name, null),
      employee: trainingSheet.employee,
      mimeType: 'image/jpeg',
      sizeBytes: 500_000,
    });
    mockFilesApi({
      items: [
        trainingSheet,
        photo('44444444-4444-4444-8444-444444444444', 'IMG_3110.jpg'),
        photo('55555555-5555-4555-8555-555555555555', 'IMG_3111.jpg'),
      ],
    });
    mount(employeePage);

    const card = await screen.findByTestId('employee-files-card');
    const folder = await within(card).findByTestId('client-import-folder');
    expect(within(folder).getByTestId('client-import-folder-title').textContent).toBe(
      'Fișe importate pe 27.10.2026'
    );
    expect(folder.textContent).toContain('2 fișiere');
    expect(
      within(folder).getByTestId('client-import-folder-toggle').getAttribute('aria-label')
    ).toBe('Restrânge Fișe importate pe 27.10.2026');
    expect(within(folder).getByTestId('client-import-folder-zip').getAttribute('aria-label')).toBe(
      'Descarcă fișele (ZIP)'
    );
    expect(
      within(card)
        .getAllByTestId('client-file-row')
        .map((row) => within(row).getByTestId('client-file-open').textContent)
    ).toEqual(['IMG_3110', 'IMG_3111', 'Fișă de instruire 2019']);
  });

  it("lists an employee's pages of a scanned PDF in the order of the pages", async () => {
    const page = (n: number) => ({
      ...imported(
        `${n}${n}${n}${n}${n}${n}${n}${n}-0000-4000-8000-00000000000${n}`,
        `Fise — pagina ${n}.jpg`,
        null
      ),
      employee: trainingSheet.employee,
      mimeType: 'image/jpeg',
      sizeBytes: 300_000,
    });
    const pages = [5, 3, 10, 4, 1, 7, 2, 6].map(page);
    mockFilesApi({ items: pages });
    mount(employeePage);

    const card = await screen.findByTestId('employee-files-card');
    await within(card).findByTestId('client-import-folder');
    expect(
      within(card)
        .getAllByTestId('client-file-row')
        .map((row) => within(row).getByTestId('client-file-open').textContent)
    ).toEqual([1, 2, 3, 4, 5].map((n) => `Fise — pagina ${n}`));
  });
});

describe('finding a file', () => {
  const importId = '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
  const photo = {
    ...certificate,
    id: '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a',
    name: 'Hidrant curte',
    note: null,
    mimeType: 'image/png',
    createdAt: '2026-10-30T09:00:00+00:00',
  };
  const fromImport = (id: string, name: string, path: string | null, extra = {}) => ({
    ...certificate,
    id,
    name,
    note: null,
    importId,
    importKind: 'client',
    importPath: path,
    importRead: true,
    importReason: null,
    createdAt: '2026-10-27T09:00:00+00:00',
    ...extra,
  });
  const sheets = fromImport(
    '8b8b8b8b-8b8b-4b8b-8b8b-8b8b8b8b8b8b',
    'Fișe instructaj 2025',
    'Instruire',
    {
      note: 'Semnate de toți',
      ownersOnly: true,
    }
  );
  const decision = fromImport('9c9c9c9c-9c9c-4c9c-8c9c-9c9c9c9c9c9c', 'Decizie numire', null, {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const items = [certificate, offer, photo, sheets, decision];
  const names = () =>
    screen
      .getAllByTestId(/^client-(file-row|import-folder)$/)
      .map(
        (row) =>
          (within(row).queryByTestId('client-file-open') ??
            within(row).getByTestId('client-import-folder-title'))!.textContent
      );

  it('lists the newest first, an import folder by its date among the files, and sorts by name', async () => {
    mockFilesApi({ role: 'owner', items });
    const runtime = mount();
    const user = userEvent.setup();

    await screen.findAllByTestId('client-file-row');
    expect(names()).toEqual([
      'Hidrant curte',
      'Dosar importat pe 27.10.2026',
      'Certificat de înregistrare',
      'Ofertă 2026',
    ]);
    expect(screen.getByTestId('client-files-count').textContent).toBe('5 fișiere');
    expect(
      within(screen.getAllByTestId('client-file-row')[0]!).getByTestId('client-file-kind')
        .textContent
    ).toBe('Imagine');

    await user.click(screen.getByTestId('sort-name'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ sort: 'name', order: 'asc' })
    );
    expect(names()).toEqual([
      'Certificat de înregistrare',
      'Dosar importat pe 27.10.2026',
      'Hidrant curte',
      'Ofertă 2026',
    ]);
  });

  it('searches names and notes without diacritics, through the folders, with the folder under the name', async () => {
    mockFilesApi({ role: 'owner', items });
    const runtime = mount();
    const user = userEvent.setup();

    await screen.findAllByTestId('client-file-row');
    await user.type(screen.getByTestId('client-files-search'), 'semnate de toti{Enter}');

    await waitFor(() => expect(names()).toEqual(['Fișe instructaj 2025']));
    expect(runtime.router.state.location.search).toEqual({ q: 'semnate de toti' });
    expect(screen.queryByTestId('client-import-folder')).toBeNull();
    expect(screen.getByTestId('client-files-count').textContent).toBe('1 din 5 fișiere');
    expect(screen.getByTestId('client-file-facts').textContent).toBe(
      'Dosar importat pe 27.10.2026 › Instruire · Doar admini · Semnate de toți Arată toată nota'
    );
  });

  it('filters by type and by the way a file came in, read from and written to the address', async () => {
    mockFilesApi({ role: 'owner', items });
    const runtime = mount(`/clienti/${clientId}/alte-documente?added=imported`);
    const user = userEvent.setup();

    await screen.findAllByTestId('client-file-row');
    expect(names()).toEqual(['Decizie numire', 'Fișe instructaj 2025']);
    expect(screen.getByTestId('client-files-count').textContent).toBe('2 din 5 fișiere');
    expect(screen.getByTestId('client-files-applied-filters-added').textContent).toContain(
      'Importate'
    );
    expect(
      within(screen.getAllByTestId('client-file-row')[0]!).getByTestId('client-file-facts')
        .textContent
    ).toBe('Dosar importat pe 27.10.2026');

    await user.click(screen.getByTestId('client-files-filters'));
    await user.click(await screen.findByTestId('client-files-filters-added-imported'));
    await user.click(screen.getByTestId('client-files-filters-added-uploaded'));
    await user.click(screen.getByTestId('client-files-filters-type-pdf'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ type: 'pdf', added: 'uploaded' })
    );
    expect(names()).toEqual(['Certificat de înregistrare']);
  });

  it('says when nothing matches, and clears the filters while keeping the search', async () => {
    mockFilesApi({ role: 'owner', items });
    const runtime = mount(`/clienti/${clientId}/alte-documente?q=hidrant&type=excel`);
    const user = userEvent.setup();

    const empty = await screen.findByTestId('client-files-empty-filtered');
    expect(screen.getByTestId('client-files-count').textContent).toBe('0 din 5 fișiere');
    await user.click(within(empty).getByRole('button', { name: 'Șterge filtrele' }));

    await waitFor(() => expect(runtime.router.state.location.search).toEqual({ q: 'hidrant' }));
    expect(names()).toEqual(['Hidrant curte']);
    expect((screen.getByTestId('client-files-search') as HTMLInputElement).value).toBe('hidrant');
  });

  it('offers to clear a search that alone finds nothing', async () => {
    mockFilesApi({ role: 'owner', items });
    const runtime = mount(`/clienti/${clientId}/alte-documente?q=autorizatie`);
    const user = userEvent.setup();

    const empty = await screen.findByTestId('client-files-empty-filtered');
    expect(empty.textContent).toContain('Niciun fișier nu are „autorizatie” în nume sau în notă.');
    await user.click(within(empty).getByRole('button', { name: 'Șterge căutarea' }));
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    expect(names()).toHaveLength(4);
  });

  it('opens a long note in place instead of opening the file', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(window);
    mockFilesApi({ items: [certificate] });
    mount();
    const user = userEvent.setup();

    const toggle = await screen.findByTestId('client-file-facts-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.className).toContain('line-clamp-1');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.className).not.toContain('line-clamp-1');
    expect(open).not.toHaveBeenCalled();
  });

  it('keeps an opened note open when the list fetches itself again', async () => {
    mockFilesApi({ items: [certificate] });
    const runtime = mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('client-file-facts-toggle'));
    const before = requestsTo(filesPath, 'GET').length;
    await act(() => runtime.queryClient.refetchQueries({ queryKey: [filesPath], exact: false }));
    await waitFor(() => expect(requestsTo(filesPath, 'GET').length).toBeGreaterThan(before));

    expect(screen.getByTestId('client-file-facts-toggle').getAttribute('aria-expanded')).toBe(
      'true'
    );
  });

  it('keeps a download button on every file and folder', async () => {
    mockFilesApi({ items });
    mount();

    await screen.findAllByTestId('client-file-row');
    for (const row of screen.getAllByTestId('client-file-row')) {
      const download = within(row).getByTestId('client-file-download');
      expect(new URL(download.getAttribute('href')!).searchParams.get('disposition')).toBe(
        'attachment'
      );
    }
    expect(
      within(screen.getByTestId('client-import-folder'))
        .getByTestId('client-import-folder-zip')
        .getAttribute('aria-label')
    ).toBe('Descarcă tot dosarul (ZIP)');
  });
});

describe('finding a file of an employee', () => {
  const photo = (id: string, name: string, createdAt: string, extra = {}) => ({
    ...trainingSheet,
    id,
    name,
    createdAt,
    ...extra,
  });

  it('searches and filters their files, masked, with the address on their own tab', async () => {
    mockFilesApi({
      items: [
        trainingSheet,
        photo(
          '1d1d1d1d-1d1d-4d1d-8d1d-1d1d1d1d1d1d',
          'Fișă aptitudine',
          '2026-10-02T09:00:00+00:00',
          {
            mimeType: 'application/pdf',
            note: 'Apt, până la 2027',
          }
        ),
        photo(
          '2e2e2e2e-2e2e-4e2e-8e2e-2e2e2e2e2e2e',
          'Fotografie fișă',
          '2026-10-27T09:00:00+00:00',
          {
            importId: '6f1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
            importKind: 'employees',
            importPath: null,
            importRead: true,
            importReason: null,
          }
        ),
      ],
    });
    const runtime = mount(`${employeePage}?type=pdf`);

    const card = await screen.findByTestId('employee-files-card');
    const [row] = await within(card).findAllByTestId('client-file-row');
    expect(within(card).getAllByTestId('client-file-row')).toHaveLength(1);
    expect(within(row!).getByTestId('client-file-open').textContent).toBe('Fișă aptitudine');
    expect(
      within(row!).getByTestId('client-file-facts').closest('[data-replay-mask]')
    ).not.toBeNull();
    expect(within(card).getByTestId('client-files-count').textContent).toBe('1 din 3 fișiere');

    const user = userEvent.setup();
    await user.click(within(card).getByTestId('client-files-filters'));
    await user.click(await screen.findByTestId('client-files-filters-type-pdf'));
    await user.click(screen.getByTestId('client-files-filters-added-imported'));
    await waitFor(() =>
      expect(runtime.router.state.location.search).toEqual({ added: 'imported' })
    );
    expect(runtime.router.state.location.pathname).toBe(employeePage);
    expect(
      within(card)
        .getAllByTestId('client-file-row')
        .map((each) => within(each).getByTestId('client-file-open').textContent)
    ).toEqual(['Fotografie fișă']);
    expect(within(card).getByTestId('client-file-facts').textContent).toBe(
      'Fișe importate pe 27.10.2026'
    );
  });

  it("says when the worker has no files, with the help on the worker's documents", async () => {
    mockFilesApi({ items: [], company: { ...client, archivedAt: '2026-09-29T10:00:00+00:00' } });
    mount(employeePage);

    const card = await screen.findByTestId('employee-files-card');
    const empty = await within(card).findByTestId('client-files-empty');
    expect(empty.textContent).toContain('Nu a fost încărcat niciun fișier.');
    expect(within(empty).queryByTestId('client-files-upload')).toBeNull();
    expect(
      within(empty).getByRole('link', { name: 'Ajutor: Documentele lucrătorului' })
    ).toBeTruthy();
  });
});
