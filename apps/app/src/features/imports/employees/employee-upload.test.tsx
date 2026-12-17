import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { MeResponse, RegisterImportFilesResponse } from '@/api/generated/api';
import { bodyOf, fetchMock, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { clientId, importId, positions, workplaces } from '@/test/employee-import-fixture';
import { importDetail, meWithCredits, summaryOf } from '@/test/import-fixture';
import { mountApp } from '@/test/mount';
import { clientRecord, meRecord } from '@/test/records';

const client = clientRecord({
  legalName: 'Brutăria Spicul Auriu SRL',
  cui: '31458207',
  vatPayer: true,
  caenCode: '1071',
  tradeRegisterNumber: 'J32/412/2013',
  countyCode: 'SB',
  locality: 'Sibiu',
  addressLine: 'Str. Morilor nr. 14',
  legalRepresentativeName: null,
  declaredEmployeeCount: 0,
  currentEmployeeCount: 0,
});

const sheet = (index: number) => ({
  id: `a0000000-0000-4000-8000-00000000010${index}`,
  clientFileId: `a0000000-0000-4000-8000-00000000020${index}`,
  uploadPath: `fise-spicul-auriu.zip/IMG_${index}.HEIC`,
  fileName: `IMG_${index}.HEIC`,
  mimeType: 'image/heic',
  sizeBytes: 2_000_000,
  pageCount: null as number | null,
});

const foundOf = (indexes: number[]) => ({
  items: [
    {
      importId: 'a0000000-0000-4000-8000-000000000001',
      confirmedAt: '2026-10-27T09:00:00+00:00',
      sheets: indexes.map(sheet),
    },
  ],
  total: indexes.length,
});

const uploading = {
  id: importId,
  kind: 'employees',
  status: 'uploading',
  client: { id: clientId, legalName: client.legalName },
  intoExistingClient: true,
  companyName: null,
  companyCui: null,
  sourceImportId: null,
  failureReason: null,
  fileCount: 0,
  createdBy: null,
  createdAt: '2026-10-31T10:00:00+00:00',
  startedAt: null,
  readyAt: null,
  failedAt: null,
  confirmedAt: null,
  abandonedAt: null,
};

const reading = importDetail({
  kind: 'employees',
  client: { id: clientId, legalName: client.legalName },
  intoExistingClient: true,
  companyName: null,
  companyCui: null,
});

type Answer = () => Response | Promise<Response>;

function mockUpload({
  found = () => foundOf([1, 2]),
  jobPositions = positions,
  create = () => Response.json({ import: uploading }, { status: 201 }),
  addFound = () => Response.json({ files: [] }, { status: 201 }),
  abandon = () => Response.json({ import: { ...uploading, status: 'abandoned' } }),
  me = meRecord(),
}: {
  found?: () => ReturnType<typeof foundOf>;
  jobPositions?: unknown[];
  create?: Answer;
  addFound?: Answer;
  abandon?: Answer;
  me?: MeResponse;
} = {}) {
  mockApi(
    (init, url) => {
      const method = init?.method ?? 'GET';
      if (url.pathname === '/imports' && method === 'POST') return create();
      if (url.pathname === '/imports') return Response.json({ items: [] });
      if (url.pathname === `/imports/${importId}/found-sheets`) return addFound();
      if (url.pathname === `/imports/${importId}/abandon`) return abandon();
      if (url.pathname === `/imports/${importId}/files`) {
        const { files } = JSON.parse(String(init?.body)) as { files: { uploadPath: string }[] };
        return Response.json(
          {
            files: files.map((file, index) => ({
              id: `f0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
              uploadPath: file.uploadPath,
              bucket: 'imports',
              storagePath: `org/${importId}/${index + 1}`,
            })),
            skipped: [],
          } satisfies RegisterImportFilesResponse,
          { status: 201 }
        );
      }
      if (url.pathname === `/imports/${importId}` && method === 'GET') {
        return Response.json({ import: reading });
      }
      if (url.pathname === `/imports/${importId}/start`) {
        return Response.json({ import: summaryOf(reading) });
      }
      if (url.pathname === `/clients/${clientId}`) {
        return Response.json({ client, canDelete: false });
      }
      if (url.pathname === `/clients/${clientId}/job-positions`) {
        return Response.json({ items: jobPositions });
      }
      if (url.pathname === `/clients/${clientId}/workplaces`) {
        return Response.json({ items: workplaces });
      }
      if (url.pathname === `/clients/${clientId}/found-sheets`) return Response.json(found());
      if (url.pathname.startsWith(`/clients/${clientId}/files/`)) {
        return Response.json({}, { status: 404 });
      }
      if (url.pathname === `/clients/${clientId}/employees`) {
        return Response.json({ items: [], page: 1, pageSize: 25, total: 0 });
      }
      return undefined;
    },
    { me }
  );
}

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => (resolve = done));
  return { promise, resolve };
}

async function openUpload(button: 'employees-start-import' | 'employees-start-found') {
  mountApp(authFixture(makeSession()).client, `/clienti/${clientId}/angajati`);
  await userEvent.click(await screen.findByTestId(button));
  return screen.findByTestId('employee-upload-page');
}

const refused = (reason: string, status = 422) =>
  Response.json({ error: 'refused', message: reason, reason }, { status });

installFetchMock();

describe('photographs over the caps until they are shrunk', () => {
  it('takes a 30 MB photograph, and refuses it before uploading when it cannot be shrunk', async () => {
    mockUpload({ found: () => foundOf([]) });
    const page = await openUpload('employees-start-import');
    fireEvent.change(within(page).getByTestId('employee-upload-files-input'), {
      target: {
        files: [
          new File([new Uint8Array(30 * 1024 * 1024)], 'IMG_4001.jpg', { type: 'image/jpeg' }),
        ],
      },
    });
    expect((await within(page).findByTestId('employee-upload-chosen')).textContent).toContain(
      'cam 1 MB'
    );
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    expect((await within(page).findByTestId('import-upload-error')).textContent).toBe(
      'Fotografia „IMG_4001.jpg” are peste 25 MB și nu am putut-o micșora. Salveaz-o mai mică sau fotografiaz-o din nou, apoi alege fotografiile din nou.'
    );
    expect(requestsTo('/imports', 'POST')).toEqual([]);
  });
});

describe('how much fits in one import', () => {
  it('previews found photographs from the client file list links', async () => {
    mockUpload({
      found: () => {
        const found = foundOf([1, 2]);
        for (const sheet of found.items[0]!.sheets) sheet.mimeType = 'image/jpeg';
        return found;
      },
    });
    const fallback = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      new URL(String(input)).pathname === `/clients/${clientId}/files`
        ? Response.json({
            items: [1, 2].map((index) => ({
              id: sheet(index).clientFileId,
              link: { url: `https://files.example.test/photo-${index}` },
            })),
          })
        : fallback(input, init)
    );

    await openUpload('employees-start-found');

    await waitFor(() => {
      for (const index of [1, 2]) {
        expect(
          document.querySelector(`img[src="https://files.example.test/photo-${index}"]`)
        ).toBeTruthy();
      }
    });
    expect(requestsTo(`/clients/${clientId}/files`, 'GET')).toHaveLength(1);
  });

  it('leaves the caps out while the selection is far below them', async () => {
    mockUpload();
    const page = await openUpload('employees-start-found');
    await within(page).findByTestId('employee-upload-chosen');
    expect(within(page).queryByTestId('employee-upload-limits')).toBeNull();
    expect(
      within(page).getByRole('link', { name: 'Află mai mult' }).getAttribute('data-help-topic')
    ).toBe('import.angajati');
  });

  it('shows how much of each cap is used once the selection nears one', async () => {
    mockUpload({
      found: () => {
        const found = foundOf([1]);
        found.items[0]!.sheets[0]!.sizeBytes = 900 * 1024 ** 2;
        return found;
      },
    });
    const page = await openUpload('employees-start-found');
    const meters = await within(page).findByTestId('employee-upload-limits');
    expect(meters.textContent).toContain('1 din 500 de fotografii și pagini');
    expect(meters.textContent).toContain('din 1 GB');
    expect(
      within(page)
        .getByRole('link', { name: 'Ajutor: cât intră într-un import' })
        .getAttribute('data-help-topic')
    ).toBe('import.limite');
  });
});

describe('an upload that fails after the import was created', () => {
  it('lets the import go before saying so, so a retry can take the same sheets', async () => {
    const abandoning = deferred();
    let attempt = 0;
    mockUpload({
      addFound: () => {
        attempt += 1;
        return attempt === 1
          ? Response.json({}, { status: 500 })
          : Response.json({ files: [] }, { status: 201 });
      },
      abandon: () => abandoning.promise,
    });
    const page = await openUpload('employees-start-found');
    await waitFor(() =>
      expect(within(page).getByTestId('employee-upload-chosen').textContent).toContain(
        '2 fotografii de citit'
      )
    );
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    await waitFor(() => expect(requestsTo(`/imports/${importId}/abandon`, 'POST')).toHaveLength(1));
    expect(within(page).queryByTestId('import-upload-error')).toBeNull();
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', true);

    abandoning.resolve(Response.json({ import: { ...uploading, status: 'abandoned' } }));
    await within(page).findByTestId('import-upload-error');
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', false);
  });

  it('keeps the error when another import takes the last selected sheet', async () => {
    let taken = false;
    mockUpload({
      found: () => (taken ? { items: [], total: 0 } : foundOf([1])),
      addFound: () => {
        taken = true;
        return refused('import_no_found_sheets');
      },
    });
    const page = await openUpload('employees-start-found');
    await within(page).findByTestId('employee-upload-chosen');
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    const error = await within(page).findByTestId('import-upload-error');
    expect(error.textContent).toContain(
      'Fotografiile găsite în documentație nu mai sunt disponibile'
    );
    expect(within(page).queryByTestId('employee-upload-chosen')).toBeNull();
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', true);
  });

  it('drops the sheets another import took meanwhile and sends only the rest', async () => {
    let taken = false;
    mockUpload({
      found: () => foundOf(taken ? [2] : [1, 2]),
      addFound: () => {
        if (taken) return Response.json({ files: [] }, { status: 201 });
        taken = true;
        return refused('import_no_found_sheets');
      },
    });
    const page = await openUpload('employees-start-found');
    await waitFor(() =>
      expect(within(page).getByTestId('employee-upload-chosen').textContent).toContain(
        '2 fotografii de citit'
      )
    );
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    await within(page).findByTestId('import-upload-error');
    await waitFor(() =>
      expect(within(page).getByTestId('employee-upload-chosen').textContent).toContain(
        'O fotografie de citit'
      )
    );

    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    await waitFor(() =>
      expect(requestsTo(`/imports/${importId}/found-sheets`, 'POST')).toHaveLength(2)
    );
    expect(bodyOf(`/imports/${importId}/found-sheets`, 'POST', 1)).toEqual({
      fileIds: [sheet(2).id],
    });
  });
});

describe('a client without job positions', () => {
  it('hides the way to the documentation import while the photographs upload', async () => {
    const creating = deferred();
    mockUpload({ jobPositions: [], create: () => creating.promise });
    const page = await openUpload('employees-start-found');
    expect(await within(page).findByTestId('employee-upload-no-posts')).toBeTruthy();
    await waitFor(() =>
      expect(within(page).getByTestId('employee-upload-chosen').textContent).toContain(
        '2 fotografii de citit'
      )
    );
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    await waitFor(() => expect(requestsTo('/imports', 'POST')).toHaveLength(1));
    expect(within(page).queryByTestId('employee-upload-no-posts')).toBeNull();
    creating.resolve(refused('import_unavailable', 503));
    await within(page).findByTestId('import-upload-error');
  });
});

describe('the chosen photographs', () => {
  const photo = (name: string, type = 'image/jpeg') =>
    new File([name, new Uint8Array(2000)], name, { type });

  async function choose(files: File[]) {
    mockUpload({ found: () => foundOf([]) });
    const page = await openUpload('employees-start-import');
    fireEvent.change(within(page).getByTestId('employee-upload-files-input'), {
      target: { files },
    });
    await within(page).findByTestId('employee-upload-chosen');
    return page;
  }

  const chosenTitle = (page: HTMLElement) =>
    within(page).queryByTestId('employee-upload-chosen')?.querySelector('#employee-upload-chosen')
      ?.textContent;

  it('opens a photograph large, steps through them, and lets its object URL go', async () => {
    let made = 0;
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:photo-${(made += 1)}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url));
    const page = await choose([
      photo('WhatsApp Image 2026-10-30 at 09.12.01.jpeg'),
      photo('IMG_2.jpg'),
      photo('IMG_3.HEIC', 'image/heic'),
    ]);

    await userEvent.click(within(page).getByRole('button', { name: 'Deschide IMG_3.HEIC' }));
    const preview = await screen.findByTestId('photo-preview');
    expect(within(preview).getByRole('heading').textContent).toBe('IMG_3.HEIC');
    expect(within(preview).getByTestId('photo-preview-position').textContent).toBe('2 din 3');
    const shown = within(preview).getByTestId<HTMLImageElement>('photo-preview-image').src;
    expect(shown).toMatch(/^blob:photo-/);
    fireEvent.error(within(preview).getByTestId('photo-preview-image'));
    expect(within(preview).getByTestId('photo-preview-note').textContent).toContain('HEIC');

    await userEvent.click(within(preview).getByTestId('photo-preview-next'));
    expect(within(preview).getByRole('heading').textContent).toBe(
      'WhatsApp Image 2026-10-30 at 09.12.01.jpeg'
    );
    expect(within(preview).getByTestId('photo-preview-next')).toHaveProperty('disabled', true);
    expect(revoked).toContain(shown);

    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(within(preview).getByRole('heading').textContent).toBe('IMG_2.jpg');
    expect(within(preview).getByTestId('photo-preview-previous')).toHaveProperty('disabled', true);

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('photo-preview')).toBeNull());
    expect(screen.getByTestId('employee-upload-page')).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('takes one out from its corner or from the preview, and counts again', async () => {
    const page = await choose([photo('IMG_1.jpg'), photo('IMG_2.jpg'), photo('IMG_3.jpg')]);
    expect(chosenTitle(page)).toBe('3 fotografii de citit');

    await userEvent.click(within(page).getByRole('button', { name: 'Scoate IMG_1.jpg' }));
    expect(chosenTitle(page)).toBe('2 fotografii de citit');

    await userEvent.click(within(page).getByRole('button', { name: 'Deschide IMG_2.jpg' }));
    const preview = await screen.findByTestId('photo-preview');
    await userEvent.click(within(preview).getByTestId('photo-preview-remove'));
    expect(chosenTitle(page)).toBe('O fotografie de citit');
    expect(within(preview).getByRole('heading').textContent).toBe('IMG_3.jpg');
    expect(within(preview).getByTestId('photo-preview-position').textContent).toBe('1 din 1');

    await userEvent.click(within(preview).getByTestId('photo-preview-remove'));
    await waitFor(() => expect(screen.queryByTestId('photo-preview')).toBeNull());
    expect(within(page).queryByTestId('employee-upload-chosen')).toBeNull();
  });

  it('reads a photograph chosen twice once, and takes the copy out with the one kept', async () => {
    const sheet = (name: string, text: string) => new File([text], name, { type: 'image/jpeg' });
    const page = await choose([
      sheet('WhatsApp Image 2026-11-07 at 14.01.34.jpeg', 'fișa Popescu'),
      sheet('WhatsApp Image 2026-11-07 at 14.02.06 (5).jpeg', 'fișa Popescu'),
      sheet('WhatsApp Image 2026-11-07 at 14.02.06.jpeg', 'fișa Ionescu'),
    ]);
    expect(chosenTitle(page)).toBe('2 fotografii de citit');
    expect(within(page).getByTestId('import-credits-line').textContent).toContain(
      'Folosește 2 credite AI, unul pe fotografie.'
    );
    const aside = within(page).getByTestId('import-set-aside');
    expect(within(aside).getByRole('heading').textContent).toBe('Puse deoparte, nu le citim');
    expect(within(aside).getByTestId('import-set-aside-row').textContent).toBe(
      'WhatsApp Image 2026-11-07 at 14.02.06 (5).jpeg, aceeași fotografie ca WhatsApp Image 2026-11-07 at 14.01.34.jpeg'
    );

    await userEvent.click(
      within(page).getByRole('button', {
        name: 'Scoate WhatsApp Image 2026-11-07 at 14.01.34.jpeg',
      })
    );
    expect(chosenTitle(page)).toBe('O fotografie de citit');
    expect(
      within(page).queryByRole('button', {
        name: 'Deschide WhatsApp Image 2026-11-07 at 14.02.06 (5).jpeg',
      })
    ).toBeNull();
    expect(within(page).queryByTestId('import-set-aside')).toBeNull();
  });

  it('gives a sheet from the documentation back to the offer it came from', async () => {
    mockUpload();
    const page = await openUpload('employees-start-found');
    await waitFor(() => expect(chosenTitle(page)).toBe('2 fotografii de citit'));
    expect(within(page).queryByTestId('employee-upload-found')).toBeNull();

    await userEvent.click(within(page).getByRole('button', { name: 'Scoate IMG_1.HEIC' }));
    expect(chosenTitle(page)).toBe('O fotografie de citit');
    expect(within(page).getByTestId('employee-upload-found').textContent).toContain('o fotografie');
  });
});

describe('the credits an employee import uses', () => {
  it('counts one for each photograph and says what is left', async () => {
    mockUpload({ me: meWithCredits() });
    const page = await openUpload('employees-start-found');
    await waitFor(() =>
      expect(within(page).getByTestId('import-credits-line').textContent).toBe(
        'Folosește 2 credite AI, unul pe fotografie. Îți mai rămân 1.270 din 1.500 luna aceasta și 7.840 din cadoul de bun venit.'
      )
    );
  });

  it('keeps the button off while the photographs need more than is left, until some come out', async () => {
    mockUpload({ me: meWithCredits({ left: 1, giftLeft: 0, state: 'near' }) });
    const page = await openUpload('employees-start-found');

    const short = await within(page).findByTestId('import-credits-short');
    expect(short.textContent).toContain('Nu ajung creditele AI pentru toate fotografiile');
    expect(short.textContent).toContain(
      'Cele 2 fotografii folosesc 2 credite AI, iar ție îți mai rămâne 1 până pe 14 noiembrie. Scoate o parte și păstreaz-o pentru un import după reînnoire, cu toate fotografiile unei persoane în același import.'
    );
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', true);

    await userEvent.click(within(page).getAllByRole('button', { name: /^Scoate IMG_/ })[0]!);
    await waitFor(() => expect(within(page).queryByTestId('import-credits-short')).toBeNull());
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', false);
  });

  const withPdf = () => {
    const found = foundOf([1, 2]);
    Object.assign(found.items[0]!.sheets[1]!, {
      uploadPath: 'fise-spicul-auriu.zip/Fise.pdf',
      fileName: 'Fise.pdf',
      mimeType: 'application/pdf',
      pageCount: 4,
    });
    return found;
  };

  it('counts a PDF found in the client documents by its pages, as the start charges it', async () => {
    mockUpload({ found: withPdf, me: meWithCredits() });
    const page = await openUpload('employees-start-found');
    await waitFor(() =>
      expect(within(page).getByTestId('import-credits-line').textContent).toContain(
        'Folosește 5 credite AI, unul pe fotografie sau pagină.'
      )
    );
  });

  it('refuses found sheets whose pages need more credits than are left', async () => {
    mockUpload({ found: withPdf, me: meWithCredits({ left: 4, giftLeft: 0, state: 'near' }) });
    const page = await openUpload('employees-start-found');
    const short = await within(page).findByTestId('import-credits-short');
    expect(short.textContent).toContain('folosesc 5 credite AI');
    expect(within(page).getByTestId('employee-upload-submit')).toHaveProperty('disabled', true);
  });

  it("sends a PDF's pages as the browser counted them, which the start is charged for", async () => {
    mockUpload({ found: () => foundOf([]) });
    const page = await openUpload('employees-start-import');
    const pdf = new File(
      ['%PDF-1.4 /Type /Page /Type /Page /Type /Page /Type /Pages /Count 3'],
      'fise scanate.pdf',
      { type: 'application/pdf' }
    );
    fireEvent.change(within(page).getByTestId('employee-upload-files-input'), {
      target: { files: [pdf] },
    });
    await waitFor(() =>
      expect(within(page).getByTestId('import-credits-line').textContent).toContain(
        'Folosește 3 credite AI, unul pe fotografie sau pagină.'
      )
    );
    await userEvent.click(within(page).getByTestId('employee-upload-submit'));
    await waitFor(() => expect(requestsTo(`/imports/${importId}/files`, 'POST')).toHaveLength(1));
    expect(bodyOf(`/imports/${importId}/files`, 'POST')).toMatchObject({
      files: [{ uploadPath: 'fise scanate.pdf', mimeType: 'application/pdf', pages: 3 }],
    });
  });
});
