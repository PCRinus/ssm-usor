import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchMock, installFetchMock, mockApi as mockRoutes } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord } from '@/test/records';

// The real editor is three megabytes of layout engine and needs a browser; the flow tests
// drive it. Here a stand-in reports ready, changes, and failures on demand.
const editorMock = vi.hoisted(() => ({
  fail: false,
  holdReady: false,
  releaseReady: null as (() => void) | null,
  saved: new Uint8Array([80, 75, 3, 4, 9]),
}));
vi.mock('./document-editor', async () => {
  const { useEffect, useImperativeHandle } = await import('react');
  return {
    default: function FakeEditor(props: {
      bytes: Uint8Array;
      title: string;
      editable: boolean;
      back: React.ReactNode;
      handle: React.Ref<{
        save: () => Promise<Uint8Array | null>;
        copy: () => Promise<Uint8Array | null>;
      }>;
      actions: React.ReactNode;
      download: { label: string; onClick: () => void };
      onReady: () => void;
      onChange: () => void;
      onSaveShortcut: () => void;
    }) {
      useImperativeHandle(props.handle, () => ({
        save: async () => editorMock.saved,
        copy: async () => editorMock.saved,
      }));
      useEffect(() => {
        editorMock.releaseReady = props.onReady;
        if (editorMock.fail || !editorMock.holdReady) props.onReady();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, like the real editor
      }, []);
      return (
        <div
          data-testid="fake-editor"
          data-editable={props.editable}
          data-bytes={props.bytes.length}
        >
          <header>
            {props.back}
            {props.title}
            {props.actions}
          </header>
          {editorMock.fail && (
            <div role="dialog" data-testid="fake-open-failure">
              <button type="button" onClick={props.download.onClick}>
                {props.download.label}
              </button>
            </div>
          )}
          <button type="button" data-testid="fake-type" onClick={props.onChange}>
            type
          </button>
          <button type="button" data-testid="fake-shortcut" onClick={props.onSaveShortcut}>
            ctrl+s
          </button>
        </div>
      );
    },
  };
});

const documentId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const sampleClient = clientRecord({
  tradeRegisterNumber: 'J40/1234/2019',
  addressLine: 'Calea Victoriei 122A',
});
const revision = (overrides: Record<string, unknown> = {}) => ({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  revision: 1,
  status: 'draft',
  issueDate: '2026-01-19',
  dataChanged: false,
  editedAt: null,
  issuedAt: null,
  hasPdf: false,
  hasSignedCopy: false,
  receivedCopy: null,
  annexes: [] as unknown[],
  createdAt: '2026-09-19T10:00:00+00:00',
  ...overrides,
});
const firstAid = {
  id: documentId,
  clientId,
  typeKey: 'decision_first_aid',
  title: 'Decizia privind responsabilii cu primul ajutor',
  decisionNumber: 5,
  editable: true,
  period: null,
  draft: revision() as ReturnType<typeof revision> | null,
  issued: null as ReturnType<typeof revision> | null,
};

function mockApi({
  client = sampleClient,
  items = [firstAid] as unknown[],
  file = (() => new Response(new Uint8Array([80, 75, 3, 4]))) as () => Response | Promise<Response>,
  save = (() => Response.json({ document: firstAid })) as () => Response,
  start = (() => Response.json({ document: firstAid })) as () => Response,
  print = (() =>
    new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } })) as () => Response,
} = {}) {
  mockRoutes((init, { pathname }) => {
    const method = init?.method ?? 'GET';
    if (pathname === `/clients/${clientId}`) return Response.json({ client });
    if (pathname === `/clients/${clientId}/documents`) {
      return Response.json({ items, lastGeneration: null, firstDecisionNumber: null });
    }
    if (pathname.endsWith('/download')) {
      return Response.json({
        url: 'https://files.example.test/signed',
        fileName: 'Decizia - rev. 1.docx',
        expiresInSeconds: 60,
      });
    }
    if (pathname === '/signed') return file();
    if (pathname === `/documents/${documentId}/draft/file` && method === 'PUT') return save();
    if (pathname === `/documents/${documentId}/draft` && method === 'POST') return start();
    if (pathname === `/documents/${documentId}/print` && method === 'POST') return print();
  });
}

const prints = () =>
  fetchMock.mock.calls.filter(
    ([input, init]) => String(input).endsWith('/print') && init?.method === 'POST'
  );

const saves = () =>
  fetchMock.mock.calls.filter(
    ([input, init]) => String(input).endsWith('/draft/file') && init?.method === 'PUT'
  );

const mount = () =>
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/documente-ssm/${documentId}`);

beforeEach(() => {
  editorMock.fail = false;
  editorMock.holdReady = false;
  editorMock.releaseReady = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

installFetchMock();

describe('the document editor page', () => {
  it('opens the draft for editing, with nothing to save yet', async () => {
    mockApi();
    mount();

    const editor = await screen.findByTestId('fake-editor');
    expect(editor.dataset.editable).toBe('true');
    expect(editor.dataset.bytes).toBe('4');
    expect(screen.getByTestId('editor-state').textContent).toBe('Ciornă · rev. 1');
    expect(screen.getByTestId('editor-saved-state').textContent).toBe('Salvat');
    expect(screen.getByTestId<HTMLButtonElement>('editor-save').disabled).toBe(true);
    // A full page: the client's header and sections make room for the document.
    expect(screen.queryByTestId('client-section')).toBeNull();
    expect(screen.queryByText(/© \d{4} SSM Ușor/)).toBeNull();
    const back = within(editor).getByTestId('editor-back');
    expect(back.getAttribute('aria-label')).toBe('Înapoi la documentația SSM');
    expect(back.textContent).toBe('');
    expect(screen.getByRole('main').className).toContain('overflow-hidden');
  });

  it('names the document by its binder number and title, in the page and the browser tab', async () => {
    mockApi();
    mount();

    const editor = await screen.findByTestId('fake-editor');
    expect(editor.textContent).toContain('1.3 Decizia privind responsabilii cu primul ajutor');
    await waitFor(() =>
      expect(document.title).toMatch(/^1\.3 Decizia privind responsabilii cu primul ajutor — /)
    );
  });

  it('keeps the back button at the left edge while the file loads', async () => {
    mockApi({ file: () => new Promise<Response>(() => {}) });
    mount();

    const loading = await screen.findByTestId('editor-loading');
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(within(loading).getByTestId('editor-back')).toBeTruthy();
    expect(within(loading).getByRole('status').textContent).toContain('Se deschide documentul');
    expect(within(loading).getByTestId('editor-loading-spinner').getAttribute('class')).toContain(
      'animate-spin'
    );
    expect(screen.getByTestId('editor-frame').contains(loading)).toBe(true);
  });

  it('keeps the loading state visible until the editor finishes preparing its pages', async () => {
    editorMock.holdReady = true;
    mockApi();
    mount();

    await screen.findByTestId('fake-editor');
    expect(screen.getByTestId('editor-loading')).toBeTruthy();
    expect(screen.getByTestId('editor-frame').dataset.ready).toBe('false');

    await act(async () => editorMock.releaseReady?.());
    expect(screen.queryByTestId('editor-loading')).toBeNull();
    expect(screen.getByTestId('editor-frame').dataset.ready).toBe('true');
  });

  it("saves what the editor holds as the draft's file, from the button and from Ctrl+S", async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('fake-type'));
    expect(screen.getByTestId('editor-saved-state').textContent).toBe('Modificări nesalvate');
    await user.click(screen.getByTestId('editor-save'));

    expect(await screen.findByText('Documentul a fost salvat.')).toBeTruthy();
    expect(saves()).toHaveLength(1);
    const body = saves()[0]![1]?.body as Blob;
    expect(body.size).toBe(5);
    expect(new Headers(saves()[0]![1]?.headers).get('Content-Type')).toContain('wordprocessingml');
    await waitFor(() =>
      expect(screen.getByTestId('editor-saved-state').textContent).toBe('Salvat')
    );

    // The shortcut does nothing while there is nothing to save, and saves once there is.
    await user.click(screen.getByTestId('fake-shortcut'));
    expect(saves()).toHaveLength(1);
    await user.click(screen.getByTestId('fake-type'));
    await user.click(screen.getByTestId('fake-shortcut'));
    await waitFor(() => expect(saves()).toHaveLength(2));
  });

  it('keeps the changes and says what to do when the draft is gone', async () => {
    mockApi({
      save: () => Response.json({ error: 'conflict', message: 'no draft' }, { status: 409 }),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('fake-type'));
    await user.click(screen.getByTestId('editor-save'));

    expect((await screen.findByTestId('editor-save-error')).textContent).toContain(
      'Descarcă fișierul ca să nu pierzi modificările'
    );
    expect(screen.getByTestId('editor-saved-state').textContent).toBe('Modificări nesalvate');
  });

  it('prints what the editor shows, unsaved edits included, without saving them', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:printed', revokeObjectURL: () => {} })
    );
    mockApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('fake-type'));
    await user.click(screen.getByTestId('editor-print'));

    await waitFor(() => expect(prints()).toHaveLength(1));
    expect((prints()[0]![1]?.body as Blob).size).toBe(5);
    const frame = await waitFor(() => screen.getByTestId<HTMLIFrameElement>('print-frame'));
    expect(frame.src).toBe('blob:printed');
    expect(saves()).toHaveLength(0);
    expect(screen.getByTestId('editor-saved-state').textContent).toBe('Modificări nesalvate');
  });

  it('prints an issued document from the PDF made when it was issued', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:printed', revokeObjectURL: () => {} })
    );
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({ items: [{ ...firstAid, draft: null, issued: { ...issued, hasPdf: true } }] });
    mount();
    const user = userEvent.setup();

    await screen.findByTestId('fake-editor');
    await user.click(screen.getByTestId('editor-print'));

    await waitFor(() => expect(screen.getByTestId('print-frame')).toBeTruthy());
    expect(prints()).toHaveLength(0);
    const formats = fetchMock.mock.calls
      .map(([input]) => new URL(String(input)))
      .filter((url) => url.pathname.endsWith('/download'))
      .map((url) => url.searchParams.get('format'));
    expect(formats).toContain('pdf');
  });

  it('says so when the PDF to print cannot be made', async () => {
    mockApi({
      print: () =>
        Response.json(
          { error: 'service_unavailable', message: 'No PDF.', reason: 'pdf_unavailable' },
          { status: 503 }
        ),
    });
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('editor-print'));

    expect((await screen.findByTestId('editor-print-error')).textContent).toContain(
      'serviciul care face PDF-ul nu răspunde acum'
    );
  });

  it('opens an issued document for reading only', async () => {
    mockApi({
      items: [
        {
          ...firstAid,
          draft: null,
          issued: revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' }),
        },
      ],
    });
    mount();

    const editor = await screen.findByTestId('fake-editor');
    expect(editor.dataset.editable).toBe('false');
    expect(screen.getByTestId('editor-state').textContent).toBe('Emis · rev. 1');
    expect(screen.queryByTestId('editor-save')).toBeNull();
    expect(screen.getByTestId('editor-state').title).toContain(
      'Un document emis nu se mai schimbă'
    );
    expect(screen.getByTestId('editor-start-draft').title).toContain(
      'pornește din el o ciornă nouă'
    );
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('starts a draft from the issued document and opens it for editing', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    const items: (typeof firstAid)[] = [{ ...firstAid, draft: null, issued }];
    mockApi({
      items,
      start: () => {
        items[0] = { ...items[0]!, draft: revision({ id: 'draft-two', revision: 2 }) };
        return Response.json({ document: items[0] });
      },
    });
    mount();

    await userEvent.click(await screen.findByTestId('editor-start-draft'));
    await waitFor(() =>
      expect(screen.getByTestId('editor-state').textContent).toBe('Ciornă · rev. 2')
    );
    await waitFor(() => expect(screen.getByTestId('fake-editor').dataset.editable).toBe('true'));
    expect(screen.queryByTestId('editor-start-draft')).toBeNull();
    expect(screen.getByTestId('editor-save')).toBeTruthy();
  });

  it('says so when a draft cannot be started', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({
      items: [{ ...firstAid, draft: null, issued }],
      start: () => Response.json({ code: 'service_unavailable', message: 'down' }, { status: 503 }),
    });
    mount();
    await userEvent.click(await screen.findByTestId('editor-start-draft'));
    expect(await screen.findByTestId('editor-start-draft-error')).toBeTruthy();
  });

  it('offers no new draft for an archived client', async () => {
    const issued = revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' });
    mockApi({
      client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' },
      items: [{ ...firstAid, draft: null, issued }],
    });
    mount();
    await screen.findByTestId('fake-editor');
    expect(screen.queryByTestId('editor-start-draft')).toBeNull();
  });

  it('opens the draft of an archived client for reading only', async () => {
    mockApi({ client: { ...sampleClient, archivedAt: '2026-09-18T10:00:00+00:00' } });
    mount();

    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('false');
    expect(screen.queryByTestId('editor-save')).toBeNull();
    expect(screen.getByTestId('editor-read-only').textContent).toBe('Client arhivat');
  });

  it('opens a draft built from the data alone for reading only, and says why', async () => {
    mockApi({ items: [{ ...firstAid, typeKey: 'ssm_duties', editable: false }] });
    mount();

    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('false');
    expect(screen.queryByTestId('editor-save')).toBeNull();
    expect(screen.getByTestId('editor-built-from-data').textContent).toBe(
      'Se generează din datele clientului; o regulă a unui post se adaugă prin instrucțiunile proprii.'
    );
  });

  it('starts no draft from an issued document built from the data alone', async () => {
    mockApi({
      items: [
        {
          ...firstAid,
          typeKey: 'ssm_duties',
          editable: false,
          draft: null,
          issued: revision({ status: 'issued', issuedAt: '2026-09-19T11:00:00+00:00' }),
        },
      ],
    });
    mount();
    await screen.findByTestId('fake-editor');
    expect(screen.queryByTestId('editor-start-draft')).toBeNull();
    expect(screen.getByTestId('editor-built-from-data')).toBeTruthy();
  });

  it('offers the download in the editor dialog when the document does not open', async () => {
    editorMock.fail = true;
    mockApi();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    mount();
    const user = userEvent.setup();

    const dialog = await screen.findByTestId('fake-open-failure');
    await user.click(within(dialog).getByRole('button', { name: 'Descarcă documentul' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('Decizia - rev. 1.docx');
  });

  it('says so when the document or its file is not there', async () => {
    mockApi({ items: [] });
    mount();
    expect((await screen.findByTestId('editor-unavailable')).textContent).toContain(
      'Documentul nu există'
    );
  });

  it('says so, and retries, when the file cannot be fetched', async () => {
    let attempts = 0;
    mockApi({
      file: () => {
        attempts += 1;
        return attempts === 1
          ? new Response(null, { status: 500 })
          : new Response(new Uint8Array([80, 75, 3, 4]));
      },
    });
    mount();
    const user = userEvent.setup();

    expect((await screen.findByTestId('editor-unavailable')).textContent).toContain(
      'Nu am putut încărca fișierul'
    );
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(await screen.findByTestId('fake-editor')).toBeTruthy();
  });
});
