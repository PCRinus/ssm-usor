import '@/test/api-mock';

import { openPreview, saveFile } from '@ssm-usor/ui/lib/save-file';
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { record } from 'posthog-js/rrweb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getPortalAccidentDocumentLink,
  getPortalEmployeeArchive,
  getPortalSigningAgreementLink,
  getPortalTestSheet,
  getPortalTestSheetLink,
  getPortalTrainingSheet,
  getPortalTrainingSheetLink,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useGetPortalTrainingSheets,
  useListPortalAccidentDocuments,
  useListPortalTrainingRecords,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { portalReplay } from '@/app/observability/posthog';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockPending,
  mockQuery,
  mountPortal,
  participation,
  portalMe,
  portalTests,
  readySheets,
  stubEmployeePortal,
  testResult,
  trainingRecords,
} from '@/test/portal';

vi.mock('@ssm-usor/ui/lib/save-file', () => ({
  saveFile: vi.fn(),
  openPreview: vi.fn(),
  PreviewBlockedError: class PreviewBlockedError extends Error {},
}));

const signedIn = () => fakeAuthClient(fakeSession());
const { participantId } = participation();

const link = (name: string) => ({
  url: `https://files.example.test/signed/${name}`,
  fileName: `${name}.pdf`,
  expiresInSeconds: 600,
});

const generated = {
  state: 'generated' as const,
  textVersion: 2 as const,
  generatedAt: '2026-10-16T08:00:00Z',
  signedAt: null,
  clientFileId: null,
  employeeSignedAt: null,
  employerSignedAt: null,
  awaiting: 'employee' as 'employee' | 'employer' | null,
  renewal: null,
  withdrawal: null,
};
const awaitingEmployer = {
  ...generated,
  employeeSignedAt: '2026-10-17T09:00:00Z',
  awaiting: 'employer' as const,
};
const signedByBoth = {
  ...generated,
  state: 'signed_electronically' as const,
  employeeSignedAt: '2026-10-17T09:00:00Z',
  employerSignedAt: '2026-10-18T09:00:00Z',
  awaiting: null,
};

const accident = {
  caseId: '6f0c3e43-0c1b-4f4b-8a1e-0000000005f1',
  occurredAt: '2026-09-03T22:40:00Z',
  documents: [
    { kind: 'statement' as const, id: 'statement-2', statementNumber: 2 },
    { kind: 'fiam' as const, id: 'fiam' },
  ],
};

beforeEach(() => {
  vi.mocked(saveFile).mockReset();
  vi.mocked(openPreview)
    .mockReset()
    .mockImplementation(async (load) => void (await load()));
  stubEmployeePortal();
  mockQuery(useListPortalAccidentDocuments, { items: [] });
  vi.mocked(getPortalTrainingSheetLink).mockImplementation(async (_participant, domain, params) =>
    link(`${domain}-${params?.sequence}`)
  );
  vi.mocked(getPortalTestSheetLink).mockResolvedValue(link('test-sheet'));
  vi.mocked(getPortalSigningAgreementLink).mockResolvedValue(link('agreement'));
  vi.mocked(getPortalAccidentDocumentLink).mockImplementation(async (_participant, id) => link(id));
});

afterEach(disposeRuntimes);

const row = (testId: string) => screen.findByTestId(testId);
const sourceOf = (element: HTMLElement) => {
  const href = element.getAttribute('href');
  return href && new URL(href).searchParams.get('source');
};
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('Documente', () => {
  it('shows a group only when it holds something', async () => {
    mockQuery(useListPortalTrainingRecords, trainingRecords({ items: [] }));
    mountPortal(signedIn(), '/documente');
    await screen.findByTestId('documents-agreement');
    expect(headings()).toEqual(['Acorduri']);
  });

  it('keeps the other groups when one cannot be read', async () => {
    mockFailure(useGetPortalTests, 500);
    mountPortal(signedIn(), '/documente');
    expect(within(await screen.findByTestId('documents-tests')).getByRole('alert')).toBeTruthy();
    expect(headings()).toEqual(['Fișele tale', 'Fișe de test', 'Acorduri']);
  });

  it('is a place for a worker and an administrator who is one, not for another administrator', async () => {
    mockQuery(useGetPortalMe, portalMe(participation({ kind: 'client_administrator' })));
    mountPortal(signedIn(), '/documente');
    expect(await screen.findByTestId('documents-page')).toBeTruthy();
    expect(screen.getByTestId('place-documente').getAttribute('data-status')).toBe('active');
    disposeRuntimes();
    document.body.replaceChildren();

    mockQuery(
      useGetPortalMe,
      portalMe(participation({ kind: 'client_administrator', employeeId: null }))
    );
    mountPortal(signedIn(), '/documente');
    expect(await screen.findByTestId('portal-home')).toBeTruthy();
    expect(screen.queryByTestId('place-documente')).toBeNull();
    expect(screen.queryByTestId('home-documents')).toBeNull();
  });

  it('leads there from Acasă', async () => {
    mountPortal(signedIn());
    const entry = await screen.findByTestId('home-documents');
    expect(entry.getAttribute('href')).toBe('/documente');
    expect(entry.textContent).toBe('Documentele taleFișe, teste și acorduri');
  });

  it('keeps the day of an accident out of the replay', async () => {
    mockQuery(useListPortalAccidentDocuments, { items: [accident] });
    mountPortal(signedIn(), '/documente');
    await screen.findByTestId('documents-accident');
    const events: unknown[] = [];
    const stop = record({ ...portalReplay, emit: (event) => events.push(event) });
    stop?.();
    const replay = JSON.stringify(events);
    expect(replay).toContain('Fișele tale');
    expect(replay).not.toMatch(/septembrie|Accidentul din/);
  });
});

describe('Fișele tale', () => {
  it('opens a stored sheet from a real link, shown inline in a tab', async () => {
    mockQuery(useGetPortalTrainingSheets, readySheets({ ssm: { stored: true, sequences: [1] } }));
    mountPortal(signedIn(), '/documente');
    const sheet = await row('documents-sheet-ssm');
    expect(sheet.textContent).toBe('Fișa SSM1 instruire, semnată electronic');
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-sheet-ssm'))).toBe(link('ssm-1').url)
    );
    const anchor = screen.getByTestId('documents-sheet-ssm');
    expect(new URL(anchor.getAttribute('href')!).searchParams.get('disposition')).toBe('inline');
    expect(anchor.getAttribute('target')).toBe('_blank');
  });

  it('draws up a sheet nobody signed when it is opened', async () => {
    vi.mocked(getPortalTrainingSheet).mockResolvedValue(new Blob(['%PDF']));
    mountPortal(signedIn(), '/documente');
    await userEvent.click(await row('documents-sheet-su'));
    expect(openPreview).toHaveBeenCalledWith(expect.any(Function), {
      title: 'Fișa individuală SU',
      pending: 'Se pregătește fișa…',
    });
    expect(getPortalTrainingSheet).toHaveBeenCalledWith(
      participantId,
      'su',
      undefined,
      expect.objectContaining({ baseUrl: 'http://localhost:8787' })
    );
  });

  it('says why a sheet did not open', async () => {
    vi.mocked(getPortalTrainingSheet).mockRejectedValue(
      new ApiHttpError(503, { error: 'x', message: 'x', reason: 'pdf_unavailable' })
    );
    mountPortal(signedIn(), '/documente');
    await userEvent.click(await row('documents-sheet-su'));
    expect((await screen.findByTestId('document-error')).textContent).toBe(
      'Fișa nu poate fi pregătită acum. Încearcă din nou peste câteva minute.'
    );
  });

  it('tries again a link that could not be prepared', async () => {
    mockQuery(useGetPortalTrainingSheets, readySheets({ ssm: { stored: true, sequences: [1] } }));
    vi.mocked(getPortalTrainingSheetLink).mockRejectedValueOnce(new Error('offline'));
    mountPortal(signedIn(), '/documente');
    expect((await screen.findByTestId('document-error')).textContent).toBe(
      'Nu am putut pregăti documentul. Apasă ca să încerci din nou.'
    );
    await userEvent.click(screen.getByTestId('documents-sheet-ssm'));
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-sheet-ssm'))).toBe(link('ssm-1').url)
    );
    expect(screen.queryByTestId('document-error')).toBeNull();
  });

  it('offers the originals of a sheet in several files beside the reading copy', async () => {
    mockQuery(
      useGetPortalTrainingSheets,
      readySheets({ ssm: { stored: true, sequences: [1, 2] } })
    );
    mountPortal(signedIn(), '/documente');
    const sheet = await row('documents-sheet-ssm');
    expect(sheet.textContent).toBe('Fișa SSM1 instruire, în două fișiere');
    // The reading copy is built when asked for, so it still comes through the page.
    expect(sheet.tagName).toBe('BUTTON');
    expect(screen.getByTestId('documents-sheets').textContent).toContain('copie de citire');
    await waitFor(() =>
      expect(screen.getAllByTestId('documents-sheet-ssm-original').map(sourceOf)).toEqual([
        link('ssm-1').url,
        link('ssm-2').url,
      ])
    );
    expect(
      screen.getAllByTestId('documents-sheet-ssm-original').map((each) => each.textContent)
    ).toEqual(['Fișa 1', 'Fișa 2 (continuare)']);
  });

  it('says what a sheet that is not ready lacks, and opens nothing', async () => {
    const notReady = { ready: false, stored: false, sequences: [], versions: {} };
    mockQuery(useGetPortalTrainingSheets, {
      ssm: { ...notReady, missing: ['employee.commute_route', 'employee.workplace'] },
      su: { ...notReady, missing: ['employee.workplace'] },
    });
    mountPortal(signedIn(), '/documente');
    const ssm = await row('documents-sheet-ssm');
    expect(ssm.tagName).toBe('DIV');
    expect(ssm.textContent).toBe(
      'Fișa SSMFișa nu poate fi întocmită încă: lipsesc traseul de deplasare și punctul de lucru; spune-i specialistului.'
    );
    expect(screen.getByTestId('documents-sheet-su').textContent).toContain(
      'lipsește punctul de lucru; spune-i specialistului.'
    );
  });

  it('leaves out the sheet of an area without trainings', async () => {
    mockQuery(
      useListPortalTrainingRecords,
      trainingRecords({ items: [trainingRecords().items[0]!] })
    );
    mountPortal(signedIn(), '/documente');
    expect(await row('documents-sheet-ssm')).toBeTruthy();
    expect(screen.queryByTestId('documents-sheet-su')).toBeNull();
  });

  it('fetches the link anew after a signature written elsewhere', async () => {
    const sheets = readySheets({ ssm: { stored: true, sequences: [1], versions: { 1: 'v1' } } });
    mockQuery(useGetPortalTrainingSheets, sheets);
    const runtime = mountPortal(signedIn(), '/documente');
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-sheet-ssm'))).toBe(link('ssm-1').url)
    );
    await act(() => runtime.router.navigate({ to: '/contul-meu' }));
    sheets.ssm.versions[1] = 'v2';
    vi.mocked(getPortalTrainingSheetLink).mockResolvedValue(link('ssm-1-v2'));
    await act(() => runtime.router.navigate({ to: '/documente' }));
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-sheet-ssm'))).toBe(link('ssm-1-v2').url)
    );
  });
});

describe('Fișe de test', () => {
  const withResults = (...results: ReturnType<typeof testResult>[]) =>
    mockQuery(useGetPortalTests, portalTests({ su: { results } }));

  it('lists the sheets newest first, without the results from paper', async () => {
    withResults(
      testResult({ id: 'hiring', takenOn: '2025-12-11' }),
      testResult({ id: 'annual', test: 'annual', takenOn: '2026-12-16', trainee: 'pending' }),
      testResult({ id: 'paper', takenOn: '2024-12-11', source: 'paper', available: false })
    );
    mountPortal(signedIn(), '/documente');
    const sheets = await screen.findAllByTestId('documents-test-sheet');
    expect(sheets.map((sheet) => sheet.textContent)).toEqual([
      'Testul anual SU16 decembrie 2026De semnat',
      'Testul la angajare SU11 decembrie 2025, semnată electronic',
    ]);
    await waitFor(() =>
      expect(sourceOf(screen.getAllByTestId('documents-test-sheet')[0]!)).toBe(
        link('test-sheet').url
      )
    );
    expect(getPortalTestSheet).not.toHaveBeenCalled();
  });

  it('reads the signatures again once opening has drawn up a sheet the pass could not', async () => {
    withResults(testResult({ available: false, trainee: 'unassigned' }));
    vi.mocked(getPortalTestSheet).mockResolvedValue(new Blob(['%PDF']));
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    mountPortal(signedIn(), '/documente');
    await userEvent.click(await row('documents-test-sheet'));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    const predicate = invalidate.mock.calls.at(-1)![0]!.predicate!;
    expect(predicate({ queryKey: [`/portal/participants/${participantId}/tests`] } as never)).toBe(
      true
    );
    invalidate.mockRestore();
  });

  it('says when the test sheet is not ready', async () => {
    withResults(testResult({ available: false, trainee: 'unassigned' }));
    vi.mocked(getPortalTestSheet).mockRejectedValue(
      new ApiHttpError(404, { error: 'x', message: 'x', reason: 'test_sheet_not_available' })
    );
    mountPortal(signedIn(), '/documente');
    await userEvent.click(await row('documents-test-sheet'));
    expect((await screen.findByTestId('document-error')).textContent).toContain(
      'Fișa de test nu este gata încă'
    );
  });
});

it('shows what is ready while other lists are still loading', async () => {
  mockPending(useListPortalAccidentDocuments);
  mockPending(useGetPortalSigningAgreementState);
  mountPortal(signedIn(), '/documente');
  expect(await row('documents-sheet-ssm')).toBeTruthy();
  expect(screen.getByTestId('documents-agreements').textContent).toBe('AcorduriSe încarcă…');
});

describe('Actul adițional', () => {
  const awaitingRenewal = { ...signedByBoth, textVersion: 1 as const };
  const renewal = { textVersion: 2 as const, employeeSignedAt: '2026-12-01T09:00:00Z' };

  it.each([
    ['before anyone recorded it', null, '', true],
    ['not signed', generated, '', true],
    [
      'signed by the worker',
      awaitingEmployer,
      'L-ai semnat pe 17 octombrie 2026. Așteaptă semnătura angajatorului.',
      false,
    ],
    [
      'signed by both',
      signedByBoth,
      'Semnat electronic de ambele părți pe 18 octombrie 2026.',
      false,
    ],
    [
      'renewed by the worker',
      { ...awaitingRenewal, awaiting: 'employer' as const, renewal },
      'Ai semnat versiunea actualizată pe 1 decembrie 2026. Așteaptă semnătura angajatorului.',
      false,
    ],
    [
      'withdrawn',
      { ...generated, state: 'withdrawn' as const, awaiting: null },
      'Ai revenit la semnarea de mână: fișele tale se semnează pe hârtie.',
      false,
    ],
    [
      'on paper, with a newer text to sign',
      {
        ...awaitingRenewal,
        state: 'signed_on_paper' as const,
        employeeSignedAt: null,
        employerSignedAt: null,
        awaiting: 'employee' as const,
      },
      'Versiunea actualizată așteaptă semnătura ta.',
      true,
    ],
    [
      'on paper',
      { ...generated, state: 'signed_on_paper' as const, awaiting: null },
      'Semnat pe hârtie.',
      false,
    ],
  ])('says where it stands: %s', async (_name, agreement, text, toSign) => {
    mockQuery(useGetPortalSigningAgreementState, { unavailable: null, agreement });
    mountPortal(signedIn(), '/documente');
    expect((await row('documents-agreement')).textContent).toBe(
      `Actul adiționalSemnarea electronică${text}${toSign ? 'De semnat' : ''}`
    );
  });

  it('says what the specialist must fill in first, and opens nothing', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      agreement: null,
      unavailable: {
        reason: 'missing_document_data',
        missing: ['client.representativeRole'],
      },
    });
    mountPortal(signedIn(), '/documente');
    const agreement = await row('documents-agreement');
    expect(agreement.textContent).toBe(
      'Actul adiționalSemnarea electronicăSpecialistul trebuie să completeze mai întâi reprezentantul legal al angajatorului în datele firmei.'
    );
    expect(agreement.tagName).toBe('DIV');
  });

  it('keeps the agreement in force to read while the newer text waits', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: { ...awaitingRenewal, awaiting: 'employee' },
    });
    mountPortal(signedIn(), '/documente');
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-agreement'))).toBe(link('agreement').url)
    );
    expect(screen.getByTestId('documents-agreement').textContent).toBe(
      'Actul adiționalSemnarea electronicăVersiunea actualizată așteaptă semnătura ta.De semnat'
    );
  });

  it('fetches the link anew after the employer signs', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: awaitingEmployer,
    });
    const runtime = mountPortal(signedIn(), '/documente');
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-agreement'))).toBe(link('agreement').url)
    );
    await act(() => runtime.router.navigate({ to: '/contul-meu' }));
    expect(screen.queryByTestId('account-agreement')).toBeNull();
    mockQuery(useGetPortalSigningAgreementState, { unavailable: null, agreement: signedByBoth });
    vi.mocked(getPortalSigningAgreementLink).mockResolvedValue(link('agreement-v2'));
    await act(() => runtime.router.navigate({ to: '/documente' }));
    await waitFor(() =>
      expect(sourceOf(screen.getByTestId('documents-agreement'))).toBe(link('agreement-v2').url)
    );
  });
});

describe('the documents of an accident', () => {
  it('has a section per accident, by its day in Romania, with a link to each document', async () => {
    mockQuery(useListPortalAccidentDocuments, { items: [accident] });
    mountPortal(signedIn(), '/documente');
    const section = await screen.findByTestId('documents-accident');
    expect(within(section).getByRole('heading').textContent).toBe(
      'Accidentul din 4 septembrie 2026'
    );
    await waitFor(() =>
      expect(
        within(section)
          .getAllByTestId('documents-accident-document')
          .map((each) => [each.textContent, sourceOf(each)])
      ).toEqual([
        ['Declarația ta 2', link('statement-2').url],
        ['Formularul de înregistrare (FIAM)', link('fiam').url],
      ])
    );
  });
});

describe('Descarcă tot', () => {
  const zip = new File([new Uint8Array([80, 75, 5, 6])], 'Pop Ana - documente.zip', {
    type: 'application/zip',
  });

  it('shows the archive being prepared and saves it', async () => {
    let resolveArchive!: (file: File) => void;
    vi.mocked(getPortalEmployeeArchive).mockImplementation(
      () => new Promise<File>((resolve) => (resolveArchive = resolve))
    );
    mountPortal(signedIn(), '/documente');
    const button = await screen.findByTestId('documents-download-all');
    await userEvent.click(button);
    expect(button.textContent).toBe('Pregătim fișierul…');
    expect(button).toHaveProperty('disabled', true);

    resolveArchive(zip);
    await waitFor(() => expect(button).toHaveProperty('disabled', false));
    expect(button.textContent).toBe('Descarcă tot');
    expect(saveFile).toHaveBeenCalledWith(zip, 'Pop Ana - documente.zip');
  });

  it('goes on while a list is asked for again', async () => {
    let signal: AbortSignal | null | undefined;
    vi.mocked(getPortalEmployeeArchive).mockImplementation((_id, options) => {
      signal = options?.signal;
      return new Promise<File>(() => {});
    });
    mockFailure(useGetPortalTests, 500);
    const { router } = mountPortal(signedIn(), '/documente');
    await userEvent.click(await screen.findByTestId('documents-download-all'));
    mockPending(useGetPortalTests);
    await act(() => router.invalidate());
    await act(() => router.navigate({ to: '/documente', search: { again: 1 } as never }));
    expect(await screen.findByTestId('page-loading')).toBeTruthy();
    expect(signal?.aborted).toBe(false);
  });

  it('can be tried again after a failure', async () => {
    vi.mocked(getPortalEmployeeArchive).mockRejectedValueOnce(new Error('offline'));
    mountPortal(signedIn(), '/documente');
    const button = await screen.findByTestId('documents-download-all');
    await userEvent.click(button);
    expect((await screen.findByTestId('documents-download-error')).textContent).toContain(
      'Nu am putut pregăti fișierul. Încearcă din nou.'
    );

    const blob = new Blob([new Uint8Array([80, 75, 5, 6])]);
    vi.mocked(getPortalEmployeeArchive).mockResolvedValueOnce(blob);
    await userEvent.click(button);
    await waitFor(() => expect(screen.queryByTestId('documents-download-error')).toBeNull());
    expect(saveFile).toHaveBeenCalledWith(blob, 'Pop Ana - documente.zip');
  });

  it('sends the worker to the employer when the archive is too large, without suggesting a retry', async () => {
    vi.mocked(getPortalEmployeeArchive).mockRejectedValueOnce(
      new ApiHttpError(409, { error: 'x', message: 'x', reason: 'archive_too_large' })
    );
    mountPortal(signedIn(), '/documente');
    await userEvent.click(await screen.findByTestId('documents-download-all'));
    const notice = await screen.findByTestId('documents-download-error');
    expect(notice.textContent).toContain(
      'Arhiva e prea mare pentru o singură descărcare. Cere documentele angajatorului.'
    );
    expect(notice.textContent).not.toContain('Încearcă din nou');
  });
});
