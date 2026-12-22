import '@/test/api-mock';

import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPortalSigningSession,
  getPortalEmployeeSigningAgreementLink,
  getPortalSigningAgreement,
  getPortalSigningAgreementLink,
  getPortalTestSheetLink,
  getPortalTrainingSheetLink,
  type PortalSignatureRequestsResponse,
  signPortalSigningSession,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTests,
  useGetPortalTrainingSheets,
  useListPortalClientEmployees,
  useListPortalClientSignatureRequests,
  useListPortalSignatureRequests,
  useListPortalSigningAgreements,
  useListPortalTrainingRecords,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import { openOutdatedDialog, resetReloadStore } from '@/features/reload/reload-store';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockFailure,
  mockQuery,
  mountPortal,
  participation,
  portalMe,
  portalTests,
  readySheets,
  recordSlot,
  stubEmployeePortal,
  testStatus,
  trainingRecords,
} from '@/test/portal';

const employee = participation();
const employeeId = employee.employeeId!;
const sessionId = '6f0c3e43-0c1b-4f4b-8a1e-0000000005e1';

type Request = PortalSignatureRequestsResponse['items'][number];

const ownEmployee = { id: employeeId, lastName: 'Pop', firstName: 'Ana' };
const firstRecord = {
  ...trainingRecords().items[0]!,
  durationMinutes: 90,
  material: 'Instrucțiuni proprii pentru utilizarea fierăstrăului circular.',
  trainer: { name: 'Radu Stan', jobTitle: 'Șef de atelier' },
  employee: ownEmployee,
};

function request(id: string, overrides: Partial<Request> = {}): Request {
  return {
    id,
    kind: 'training_record',
    label: 'Instruire periodică SSM · 12.09.2026',
    slot: 'trainee',
    issuedAt: '2026-10-17T08:00:00Z',
    signerName: 'Pop Ana',
    employee: ownEmployee,
    record: firstRecord,
    testSheet: null,
    agreement: { state: 'generated', employeeSignedAt: null, employerSignedAt: null },
    ...overrides,
  };
}

const requestA = request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r1');
const requestB = request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r2', {
  label: 'Instruire introductiv-generală SU · 03.02.2026',
  record: {
    ...firstRecord,
    id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000a2',
    domain: 'su',
    phase: 'introductory_general',
    heldOn: '2026-02-03',
  },
});
const testSheetRequest = request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r3', {
  kind: 'test_sheet',
  label: 'Fișa de test · Test la angajare SSM · 21.10.2026',
  record: null,
  testSheet: {
    id: '6f0c3e43-0c1b-4f4b-8a1e-0000000005h1',
    resultId: '6f0c3e43-0c1b-4f4b-8a1e-0000000000e1',
    domain: 'ssm',
    test: 'hiring',
    code: 'TASSM',
    title: 'Test de verificare a cunoștințelor la angajare (TASSM)',
    takenOn: '2026-10-21',
    score: 8,
    total: 10,
    examiner: { name: 'Ana Ionescu', jobTitle: 'Inspector SSM' },
  },
});

const agreementAwaitingEmployee = {
  state: 'generated' as const,
  generatedAt: '2026-10-16T08:00:00Z',
  signedAt: null,
  clientFileId: null,
  employeeSignedAt: null,
  employerSignedAt: null,
  awaiting: 'employee' as 'employee' | 'employer' | null,
  renewal: null,
  withdrawal: null,
};

const agreementAwaitingEmployer = {
  ...agreementAwaitingEmployee,
  employeeSignedAt: '2026-10-17T09:00:00Z',
  awaiting: 'employer' as const,
};

const agreementSignedOnPaper = {
  ...agreementAwaitingEmployee,
  state: 'signed_on_paper' as const,
  signedAt: '2026-10-10T08:00:00Z',
  awaiting: null,
};

const missingRepresentative = {
  reason: 'missing_document_data' as const,
  missing: ['client.representativeRole' as const],
};

const session = {
  sessionId,
  channel: 'email' as const,
  addressHint: 'a***@example.ro',
  expiresAt: '2026-10-18T08:10:00Z',
  items: [],
};

const refusal = (reason: string, message = 'Refused.', extra: Record<string, unknown> = {}) =>
  new ApiHttpError(409, { error: 'conflict', message, reason, ...extra });

beforeEach(() => {
  stubEmployeePortal();
  mockQuery(useGetPortalTrainingSheets, readySheets({ ssm: { stored: true, sequences: [1] } }));
  mockQuery(useListPortalSignatureRequests, { items: [requestA, requestB] });
  mockQuery(useGetPortalSigningAgreementState, {
    unavailable: null,
    agreement: agreementAwaitingEmployee,
  });
  vi.mocked(createPortalSigningSession).mockResolvedValue(session);
  vi.mocked(getPortalTrainingSheetLink).mockImplementation(async (_participant, domain, params) =>
    Promise.resolve({
      url: `https://files.example.test/signed/${domain}-${params?.sequence ?? 0}`,
      fileName: `Fisa-${domain.toUpperCase()}-Pop-Ana.pdf`,
      expiresInSeconds: 600,
    })
  );
  vi.mocked(getPortalTestSheetLink).mockResolvedValue({
    url: 'https://files.example.test/signed/test-sheet',
    fileName: 'Fisa-test-Pop-Ana.pdf',
    expiresInSeconds: 600,
  });
  vi.mocked(getPortalSigningAgreementLink).mockResolvedValue({
    url: 'https://files.example.test/signed/agreement',
    fileName: 'Act-aditional-semnare-electronica-Pop-Ana.pdf',
    expiresInSeconds: 600,
  });
});

afterEach(() => {
  act(() => resetReloadStore());
  disposeRuntimes();
});

const signedIn = () => fakeAuthClient(fakeSession());

async function askForCode() {
  const user = userEvent.setup();
  mountPortal(signedIn(), '/semneaza');
  await screen.findByTestId('signing-items');
  await user.click(screen.getByTestId('signing-send'));
  await screen.findByTestId('signing-code');
  return user;
}

describe('Acasă', () => {
  it('sums up all there is to sign in one entry', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [requestA, requestB, testSheetRequest] });
    mountPortal(signedIn());
    const panel = await screen.findByTestId('home-todo');
    expect(within(panel).getAllByTestId('home-todo-item')).toHaveLength(1);
    const sign = within(panel).getByTestId('home-sign');
    expect(sign.getAttribute('href')).toBe('/semneaza');
    expect(sign.textContent).toBe(
      'Semnează 4 documenteUn act adițional, 2 instruiri și o fișă de test'
    );
  });

  it('counts a document signed in two roles once', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    mockQuery(useListPortalSignatureRequests, {
      items: [
        requestA,
        { ...requestA, id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000r9', slot: 'verifier' },
      ],
    });
    mountPortal(signedIn());
    expect((await screen.findByTestId('home-sign')).textContent).toBe(
      'Semnează un documentO instruire'
    );
  });

  it('says everything is done when nothing waits', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    mountPortal(signedIn());
    expect((await screen.findByTestId('home-todo')).textContent).toContain('Ai terminat tot');
    expect(screen.queryByTestId('home-sign')).toBeNull();
  });

  it('never says everything is done when a list cannot be read', async () => {
    mockFailure(useListPortalSignatureRequests, 500);
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    mountPortal(signedIn());
    const panel = await screen.findByTestId('home-todo');
    expect(within(panel).getByRole('alert').textContent).toContain(
      'Nu am putut verifica tot ce ai de făcut.'
    );
    expect(panel.textContent).not.toContain('Ai terminat tot');
  });
});

async function openItemsToSign() {
  mountPortal(signedIn(), '/semneaza');
  return within(await screen.findByTestId('signing-items')).getAllByTestId('signing-item');
}

describe('the list to sign', () => {
  it('puts the agreement first, then the requests', async () => {
    const items = await openItemsToSign();
    expect(items.map((item) => item.dataset.kind)).toEqual(['agreement', 'request', 'request']);
    expect(items[0]!.textContent).toContain('Actul adiționalAccepți să semnezi în portal');
    expect(items[1]!.textContent).toContain(
      'Instruire periodică SSM12 septembrie 2026 · Instrucțiuni proprii pentru utilizarea fierăstrăului circular.'
    );
    expect(items[1]!.textContent).not.toContain('semnezi ca');
    expect(screen.queryByTestId('signing-item-agreement-warning')).toBeNull();
  });

  it('offers the agreement first, before any member recorded it', async () => {
    mockQuery(useGetPortalSigningAgreementState, { unavailable: null, agreement: null });
    const items = await openItemsToSign();
    expect(items.map((item) => item.dataset.kind)).toEqual(['agreement', 'request', 'request']);
    expect(screen.queryByTestId('signing-item-agreement-warning')).toBeNull();
  });

  it('warns about the unsigned agreement on a record when the agreement cannot be signed yet', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      agreement: null,
      unavailable: missingRepresentative,
    });
    expect(await openItemsToSign()).toHaveLength(2);
    expect(screen.getAllByTestId('signing-item-agreement-warning')).toHaveLength(2);
  });

  it('stops warning on the own records once the employee signed the agreement', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementAwaitingEmployer,
    });
    expect(await openItemsToSign()).toHaveLength(2);
    expect(screen.queryByTestId('signing-item-agreement-warning')).toBeNull();
  });
});

describe('test-sheet requests', () => {
  it('lists a test sheet beside the records', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [requestA, testSheetRequest] });
    const items = await openItemsToSign();
    expect(items).toHaveLength(3);
    expect(items[2]!.textContent).toContain('Fișa de test la angajare SSM');
    expect(items[2]!.textContent).toContain('21 octombrie 2026');
    expect(items[2]!.textContent).not.toContain('semnezi ca');
  });

  it("dates a request without its document's payload by its day in Romania", async () => {
    mockQuery(useListPortalSignatureRequests, {
      items: [
        request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r5', {
          kind: 'test_sheet',
          label: 'Fișa de test · Test la angajare SSM · 21.10.2026',
          issuedAt: '2026-10-20T22:30:00Z',
          record: null,
          testSheet: null,
        }),
      ],
    });
    const item = (await openItemsToSign()).find((each) => each.dataset.kind === 'request')!;
    expect(item.textContent).toContain('Fișa de test · Test la angajare SSM · 21.10.2026');
    expect(item.textContent).toContain('21 octombrie 2026');
  });

  it('sends the test sheet with a record in one session', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [requestA, testSheetRequest] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementAwaitingEmployer,
    });
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      signed: [
        { requestId: requestA.id, agreementState: 'generated' },
        { requestId: testSheetRequest.id, agreementState: 'generated' },
      ],
      failed: [],
      agreements: [],
      statements: [],
    });
    const user = await askForCode();
    expect(createPortalSigningSession).toHaveBeenCalledWith(
      employee.participantId,
      { requestIds: [requestA.id, testSheetRequest.id] },
      expect.anything()
    );
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-result-summary')).dataset.outcome).toBe('signed');
  });

  it('says a lone test sheet was signed', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [testSheetRequest] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementAwaitingEmployer,
    });
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      signed: [{ requestId: testSheetRequest.id, agreementState: 'generated' }],
      failed: [],
      agreements: [],
      statements: [],
    });
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-result-summary')).textContent).toBe(
      'Ai semnat fișa de testO găsești oricând la Documente.'
    );
  });

  it("names the examiner's slot and whose test sheet it is", async () => {
    mockQuery(useListPortalSignatureRequests, {
      items: [
        request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r4', {
          ...testSheetRequest,
          id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000r4',
          slot: 'examiner',
          employee: {
            id: '6f0c3e43-0c1b-4f4b-8a1e-0000000000e9',
            lastName: 'Ionescu',
            firstName: 'Dan',
          },
        }),
      ],
    });
    const item = (await openItemsToSign()).find((each) => each.dataset.kind === 'request')!;
    expect(item.textContent).toContain('Ionescu Dan: Fișa de test la angajare SSM');
    expect(item.textContent).toContain('semnezi ca examinator');
  });
});

describe('the signing screen', () => {
  it('starts with everything checked and warns, without blocking, when the agreement is left out', async () => {
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks.map((check) => check.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'true',
    ]);
    expect(screen.queryByTestId('signing-agreement-warning')).toBeNull();

    await user.click(checks[0]!);
    expect(screen.getByTestId('signing-agreement-warning').textContent).toContain(
      'act adițional nesemnat'
    );
    expect(screen.getByTestId('signing-selected-count').textContent).toBe('Ai bifat 2 din 3.');

    await user.click(screen.getByTestId('signing-send'));
    expect(createPortalSigningSession).toHaveBeenCalledWith(
      employee.participantId,
      { requestIds: [requestA.id, requestB.id] },
      expect.anything()
    );
  });

  it('sends the agreement with the requests and shows only the masked address', async () => {
    await askForCode();
    expect(createPortalSigningSession).toHaveBeenCalledWith(
      employee.participantId,
      { requestIds: [requestA.id, requestB.id], agreementEmployeeIds: [employeeId] },
      expect.anything()
    );
    expect(screen.getByTestId('signing-code-sent').textContent).toContain(
      'L-am trimis pe email la a***@example.ro.'
    );
    expect(screen.getByTestId('signing-sign').textContent).toBe('Semnează 3 documente');
    expect(within(screen.getByTestId('signing-code-items')).getAllByRole('listitem')).toHaveLength(
      3
    );
  });

  it('says how many attempts are left after a wrong code, then shows what was signed and what was not', async () => {
    vi.mocked(signPortalSigningSession)
      .mockRejectedValueOnce(refusal('code_invalid', 'Wrong code.', { attemptsLeft: 2 }))
      .mockResolvedValueOnce({
        statements: [],
        signed: [{ requestId: requestA.id, agreementState: 'generated' }],
        failed: [{ requestId: requestB.id, reason: 'sheet_busy' }],
        agreements: [
          {
            employeeId,
            party: 'employee',
            signed: true,
            reason: null,
            agreementState: 'generated',
          },
        ],
      });
    const user = await askForCode();

    await user.type(screen.getByTestId('signing-code'), '111111');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-code-error')).textContent).toBe(
      'Codul nu este corect. Mai ai 2 încercări.'
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('signing-code')));

    await user.clear(screen.getByTestId('signing-code'));
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect(signPortalSigningSession).toHaveBeenLastCalledWith(
      employee.participantId,
      sessionId,
      { code: '123456' },
      expect.anything()
    );

    const summary = await screen.findByTestId('signing-result-summary');
    expect(summary.dataset.outcome).toBe('partial');
    expect(summary.textContent).toBe(
      'Nu s-a semnat totS-au semnat 2 din 3. Ce ai semnat rămâne semnat.'
    );
    const failed = within(screen.getByTestId('signing-failed')).getByRole('listitem');
    expect(failed.textContent).toContain('Instruire introductiv-generală SU');
    expect(within(failed).getByTestId('signing-outcome-reason').textContent).toContain(
      'Fișa era folosită chiar atunci de altă semnătură'
    );
    const signed = within(screen.getByTestId('signing-signed')).getAllByRole('listitem');
    expect(signed.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Actul adițional'),
      expect.stringContaining('Instruire periodică SSM'),
    ]);
    expect(screen.queryByTestId('signing-todo')).toBeNull();
    await user.click(screen.getByTestId('signing-again'));
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks.map((check) => check.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
    ]);
  });

  it('focuses the code field once the code is sent, and keeps every digit of a pasted code', async () => {
    const user = await askForCode();
    const code = screen.getByTestId('signing-code');
    await waitFor(() => expect(document.activeElement).toBe(code));
    await user.paste(' 123 456');
    expect((code as HTMLInputElement).value).toBe('123456');
  });

  it('says what one signed item was, by its kind and whose record it is', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [] });
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      statements: [],
      signed: [],
      failed: [],
      agreements: [
        { employeeId, party: 'employee', signed: true, reason: null, agreementState: 'generated' },
      ],
    });
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-result-summary')).textContent).toBe(
      'Ai semnat actul adiționalÎl găsești oricând la Documente.'
    );
  });

  it('ticks at most what one code signs and holds the code back over the limit', async () => {
    mockQuery(useListPortalSignatureRequests, {
      items: Array.from({ length: 31 }, (_, index) =>
        request(`6f0c3e43-0c1b-4f4b-8a1e-0000000002${String(index).padStart(2, '0')}`)
      ),
    });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks).toHaveLength(32);
    expect(checks.filter((check) => check.getAttribute('aria-checked') === 'true')).toHaveLength(
      30
    );
    expect(screen.queryByTestId('signing-limit')).toBeNull();

    await user.click(checks[31]!);
    expect(screen.getByTestId('signing-limit').textContent).toBe(
      'Cu un cod semnezi cel mult 30 de documente. Debifează 1; pe celelalte le semnezi apoi cu alt cod.'
    );
    expect(screen.getByTestId('signing-send')).toHaveProperty('disabled', true);
  });

  it('asks for a new code after a spent one', async () => {
    vi.mocked(signPortalSigningSession).mockRejectedValueOnce(refusal('code_expired'));
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));

    const error = await screen.findByTestId('signing-code-error');
    expect(error.textContent).toContain('Codul a expirat');
    expect(error.dataset.kind).toBe('spent');
    expect(screen.queryByTestId('signing-sign')).toBeNull();
    expect(screen.getByTestId('signing-resend').textContent).toMatch(/^Cere un cod nou/);
  });

  it('asks for all six digits before calling the API', async () => {
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123');
    await user.click(screen.getByTestId('signing-sign'));
    expect(screen.getByTestId('signing-code-error').textContent).toBe(
      'Scrie toate cele 6 cifre din cod.'
    );
    expect(signPortalSigningSession).not.toHaveBeenCalled();
  });

  it('says to wait when a code was asked for less than a minute ago', async () => {
    vi.mocked(createPortalSigningSession).mockRejectedValueOnce(
      refusal('code_rate_limited', 'Too soon.', { retryAfterSeconds: 37 })
    );
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    await screen.findByTestId('signing-items');
    await user.click(screen.getByTestId('signing-send'));
    const error = await screen.findByTestId('signing-send-error');
    expect(error.textContent).toContain('Ai cerut un cod acum mai puțin de un minut.');
    expect(error.textContent).toContain('Poți cere altul în 37 s.');
    expect(screen.getByTestId('signing-send')).toHaveProperty('disabled', true);
  });

  it.each([
    [
      'sms_allowance_reached',
      'Codul vine prin SMS, iar SMS-urile pentru coduri s-au terminat luna aceasta. Pornesc din nou pe 14 noiembrie 2026. Spune-i specialistului SSM de la Prevenție Vest S.R.L. Dacă îi dai o adresă de email, codul vine pe email și semnezi chiar azi.',
    ],
  ])(
    'says calmly that the code cannot be texted now (%s), and holds the request back',
    async (reason, text) => {
      vi.mocked(createPortalSigningSession).mockRejectedValueOnce(
        refusal(reason, 'Refused.', { resumesAt: '2026-11-13T23:00:00.000Z' })
      );
      const user = userEvent.setup();
      mountPortal(signedIn(), '/semneaza');
      await screen.findByTestId('signing-items');
      await user.click(screen.getByTestId('signing-send'));

      const notice = await screen.findByTestId('signing-sms-refused');
      expect(notice).toHaveProperty('role', 'status');
      expect(notice.textContent).toContain('Nu îți putem trimite codul acum.');
      expect(notice.textContent).toContain(text);
      expect(notice.textContent).toContain('Ce ai bifat rămâne aici și te așteaptă.');
      expect(screen.queryByTestId('signing-send-error')).toBeNull();
      expect(screen.getByTestId('signing-send')).toHaveProperty('disabled', true);
      expect(screen.getAllByTestId('signing-item-check')[0]!.getAttribute('data-state')).toBe(
        'checked'
      );
    }
  );

  it.each([
    ['sms_trial', 'dar Prevenție Vest S.R.L. nu trimite încă SMS-uri. Spune-i specialistului SSM.'],
    ['sms_foreign_number', 'doar spre numere din România (+40)'],
  ])('words %s when the code would be texted', async (reason, text) => {
    vi.mocked(createPortalSigningSession).mockRejectedValueOnce(refusal(reason));
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    await screen.findByTestId('signing-items');
    await user.click(screen.getByTestId('signing-send'));

    const notice = await screen.findByTestId('signing-sms-refused');
    expect(notice.getAttribute('data-reason')).toBe(reason);
    expect(notice.textContent).toContain(text);
    expect(notice.textContent).not.toContain('ridica limita');
  });

  it('says a new code cannot be texted while the one sent still works', async () => {
    vi.mocked(createPortalSigningSession)
      .mockResolvedValueOnce({ ...session, channel: 'sms', addressHint: '+40 7** *** *01' })
      .mockRejectedValueOnce(
        refusal('sms_allowance_reached', 'Refused.', { resumesAt: '2026-11-13T23:00:00.000Z' })
      );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      mountPortal(signedIn(), '/semneaza');
      await screen.findByTestId('signing-items');
      await user.click(screen.getByTestId('signing-send'));
      await screen.findByTestId('signing-code');
      await act(() => vi.advanceTimersByTimeAsync(61_000));
      await user.click(screen.getByTestId('signing-resend'));

      const notice = await screen.findByTestId('signing-resend-sms-refused');
      expect(notice.textContent).toContain('Nu îți putem trimite un cod nou acum.');
      expect(notice.textContent).not.toContain('Ce ai bifat');
      expect(screen.getByTestId('signing-code')).toHaveProperty('disabled', false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the choice when an item vanished before the code was sent', async () => {
    vi.mocked(createPortalSigningSession).mockRejectedValueOnce(
      new ApiHttpError(404, {
        error: 'not_found',
        message: 'Gone.',
        reason: 'signing_item_not_found',
      })
    );
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    const checks = await screen.findAllByTestId('signing-item-check');
    await user.click(checks[2]!);
    await user.click(screen.getByTestId('signing-send'));
    await screen.findByTestId('signing-send-error');
    expect(
      screen.getAllByTestId('signing-item-check').map((check) => check.getAttribute('aria-checked'))
    ).toEqual(['true', 'true', 'false']);
  });

  it('says nothing waits when the lists are empty', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    mountPortal(signedIn(), '/semneaza');
    expect(await screen.findByTestId('signing-nothing')).toBeTruthy();
  });
});

describe('what a document in the list is', () => {
  it('shows a training in the list itself, with who held it', async () => {
    const user = userEvent.setup();
    const items = await openItemsToSign();
    const training = within(items[1]!);
    expect(training.getByTestId('signing-item-details').hidden).toBe(true);
    await user.click(training.getByTestId('signing-item-view'));
    const details = training.getByTestId('signing-item-details');
    expect(details.hidden).toBe(false);
    expect(details.textContent).toBe(
      'Instrucțiuni proprii pentru utilizarea fierăstrăului circular.1 oră și 30 de minute. Instructor: Radu Stan, Șef de atelier.'
    );
    expect(training.getByTestId('signing-item-check').getAttribute('aria-checked')).toBe('true');
  });

  it('opens the own test sheet from a real link', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [testSheetRequest] });
    const items = await openItemsToSign();
    const view = await within(items[1]!).findByRole('link', {
      name: 'Vezi: Fișa de test la angajare SSM',
    });
    expect(view.getAttribute('target')).toBe('_blank');
    expect(getPortalTestSheetLink).toHaveBeenCalledWith(
      employee.participantId,
      testSheetRequest.testSheet!.resultId,
      expect.anything()
    );
  });

  it('asks for a link that failed again without sending the code', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [testSheetRequest] });
    vi.mocked(getPortalTestSheetLink).mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    const items = await openItemsToSign();
    const view = within(items[1]!).getByTestId('signing-item-view');
    await waitFor(() => expect(view).toHaveProperty('disabled', false));
    await user.click(view);
    await waitFor(() => expect(getPortalTestSheetLink).toHaveBeenCalledTimes(2));
    expect(createPortalSigningSession).not.toHaveBeenCalled();
  });
});

describe('the way out of signing', () => {
  const path = (runtime: ReturnType<typeof mountPortal>) => runtime.router.state.location.pathname;

  it('leaves the portal menu out and says which step it is', async () => {
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    await screen.findByTestId('signing-items');
    expect(screen.queryByTestId('menu')).toBeNull();
    expect(screen.queryByRole('contentinfo')).toBeNull();
    expect(screen.getByTestId('focus-step').textContent).toBe('Pasul 1 din 3');
    await user.click(screen.getByTestId('signing-send'));
    await screen.findByTestId('signing-code');
    expect(screen.getByTestId('focus-step').textContent).toBe('Pasul 2 din 3');
  });

  it('closes to the page the person came from', async () => {
    const user = userEvent.setup();
    mockQuery(useListPortalTrainingRecords, {
      ...trainingRecords(),
      items: [{ ...firstRecord, slots: [recordSlot('trainee', { state: 'pending' })] }],
    });
    const from = `/instruiri/${firstRecord.id}`;
    const runtime = mountPortal(signedIn(), from);
    await user.click(await screen.findByTestId('training-record-sign'));
    await screen.findByTestId('signing-items');
    await user.click(screen.getByTestId('focus-close'));
    await screen.findByTestId('training-record-sign');
    expect(path(runtime)).toBe(from);
  });

  it('closes to Acasă when it was opened from outside the portal', async () => {
    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/semneaza');
    await screen.findByTestId('signing-items');
    await user.click(screen.getByTestId('focus-close'));
    await screen.findByTestId('home-todo');
    expect(path(runtime)).toBe('/');
  });

  it('says nothing is signed yet before leaving a code unused', async () => {
    const user = userEvent.setup();
    const runtime = mountPortal(signedIn(), '/semneaza');
    await user.click(await screen.findByTestId('signing-send'));
    await screen.findByTestId('signing-code');

    await user.click(screen.getByTestId('focus-close'));
    expect((await screen.findByTestId('signing-leave')).textContent).toContain(
      'Nu s-a semnat încă nimic cu acest cod.'
    );
    await user.click(screen.getByTestId('signing-leave-stay'));
    await waitFor(() => expect(screen.queryByTestId('signing-leave')).toBeNull());
    expect(screen.getByTestId('signing-code')).toBeTruthy();

    await user.click(screen.getByTestId('focus-close'));
    await user.click(await screen.findByTestId('signing-leave-go'));
    await screen.findByTestId('home-todo');
    expect(path(runtime)).toBe('/');
  });

  it('says the signing is running before leaving in the middle of it', async () => {
    vi.mocked(signPortalSigningSession).mockReturnValueOnce(new Promise(() => {}));
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    await user.click(screen.getByTestId('focus-close'));
    expect((await screen.findByTestId('signing-leave')).textContent).toContain(
      'Se semnează chiar acum'
    );
  });

  it('asks for the lists again when the signing ends after the person left', async () => {
    let finish!: (result: Awaited<ReturnType<typeof signPortalSigningSession>>) => void;
    vi.mocked(signPortalSigningSession).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    await user.click(screen.getByTestId('focus-close'));
    await user.click(await screen.findByTestId('signing-leave-go'));
    await screen.findByTestId('home-todo');
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    await act(async () => finish({ signed: [], failed: [], agreements: [], statements: [] }));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    invalidate.mockRestore();
  });
});

describe('once everything is signed', () => {
  const signEverything = async (left: Request[] = []) => {
    mockQuery(useListPortalSignatureRequests, { items: [requestA, ...left] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    vi.mocked(signPortalSigningSession).mockImplementationOnce(async () => {
      mockQuery(useListPortalSignatureRequests, { items: left });
      return {
        signed: [{ requestId: requestA.id, agreementState: 'signed_on_paper' }],
        failed: [],
        agreements: [],
        statements: [],
      };
    });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    const checks = await screen.findAllByTestId('signing-item-check');
    for (const check of checks.slice(1)) await user.click(check);
    await user.click(screen.getByTestId('signing-send'));
    await screen.findByTestId('signing-code');
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    await screen.findByTestId('signing-result');
    return user;
  };

  it('moves to the heading and lists what is left to do', async () => {
    mockQuery(
      useGetPortalTests,
      portalTests({ ssm: { status: testStatus({ state: 'pending', awaitingTest: 'hiring' }) } })
    );
    await signEverything();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect((await screen.findByTestId('signing-todo')).textContent).toContain(
      'Susține testul la angajare SSM'
    );
    expect(screen.queryByTestId('home-sign')).toBeNull();
  });

  it('lists nothing more to do when nothing is left', async () => {
    await signEverything();
    expect(screen.getByTestId('focus-step').textContent).toBe('Pasul 3 din 3');
    expect(screen.queryByTestId('signing-todo')).toBeNull();
  });

  it('starts over from what was left unsigned', async () => {
    const user = await signEverything([requestB]);
    await user.click(await screen.findByTestId('home-sign'));
    expect(await screen.findAllByTestId('signing-item')).toHaveLength(1);
    expect(screen.getByTestId('signing-item-check').getAttribute('aria-checked')).toBe('true');
  });

  it('counts a document signed in two roles once', async () => {
    const verifier = request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r9', { slot: 'verifier' });
    mockQuery(useListPortalSignatureRequests, { items: [requestA, verifier] });
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementSignedOnPaper,
    });
    await askForCode();
    expect(screen.getByTestId('signing-sign').textContent).toBe('Semnează documentul');
  });
});

describe('an outdated portal while signing', () => {
  // The mocked API skips the HTTP layer, which opens the dialog before it rejects.
  const outdated = () => {
    act(() => openOutdatedDialog('426'));
    return new ApiHttpError(426, { error: 'client_outdated', message: 'Reload the page.' });
  };

  const safeLine = async () => (await screen.findByTestId('reload-dialog-safe')).textContent;

  it('says nothing is signed yet, with no notice of an unreachable server under the dialog', async () => {
    vi.mocked(signPortalSigningSession).mockImplementationOnce(async () => {
      throw outdated();
    });
    const user = await askForCode();

    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));

    expect(await safeLine()).toBe('Nu s-a semnat încă nimic. După reîncărcare poți semna.');
    expect(screen.queryByTestId('signing-code-error')).toBeNull();
  });

  it('keeps the notice away when the code cannot be sent', async () => {
    vi.mocked(createPortalSigningSession).mockImplementationOnce(async () => {
      throw outdated();
    });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    await screen.findByTestId('signing-items');

    await user.click(screen.getByTestId('signing-send'));

    expect(await safeLine()).toBe('Nu s-a semnat încă nimic. După reîncărcare poți semna.');
    expect(screen.queryByTestId('signing-send-error')).toBeNull();
  });

  it('says what is signed stays signed when the retry after a partial signing is refused', async () => {
    vi.mocked(signPortalSigningSession)
      .mockResolvedValueOnce({
        statements: [],
        signed: [{ requestId: requestA.id, agreementState: 'generated' }],
        failed: [{ requestId: requestB.id, reason: 'sheet_busy' }],
        agreements: [
          {
            employeeId,
            party: 'employee',
            signed: true,
            reason: null,
            agreementState: 'generated',
          },
        ],
      })
      .mockImplementationOnce(async () => {
        throw outdated();
      });
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    await user.click(await screen.findByTestId('signing-again'));
    await user.click(await screen.findByTestId('signing-send'));
    await user.type(await screen.findByTestId('signing-code'), '654321');
    await user.click(screen.getByTestId('signing-sign'));

    expect(await safeLine()).toBe(
      'Documentele semnate rămân semnate. După reîncărcare le poți semna pe celelalte.'
    );
    expect(screen.queryByTestId('signing-code-error')).toBeNull();
  });
});

describe('the client administrator', () => {
  const administrator = participation({
    participantId: '6f0c3e43-0c1b-4f4b-8a1e-000000000002',
    kind: 'client_administrator',
    employeeId: null,
    fullName: 'Elena Dobre',
  });
  const awaiting = (id: string, lastName: string) => ({
    employee: { id, lastName, firstName: 'Ana' },
    agreement: agreementAwaitingEmployer,
    awaitingEmployer: true,
  });
  const first = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e2';
  const second = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e3';

  beforeEach(() => {
    vi.mocked(getPortalEmployeeSigningAgreementLink).mockResolvedValue({
      url: 'https://files.example.test/signed/employee-agreement',
      fileName: 'Act-aditional-semnare-electronica-Pop-Ana.pdf',
      expiresInSeconds: 600,
    });
    mockQuery(useGetPortalMe, portalMe(administrator));
    mockQuery(useListPortalSignatureRequests, { items: [] });
    mockQuery(useListPortalSigningAgreements, {
      items: [awaiting(first, 'Pop'), awaiting(second, 'Stan')],
    });
    mockQuery(useListPortalClientSignatureRequests, {
      items: [
        requestA,
        request('6f0c3e43-0c1b-4f4b-8a1e-0000000000r3', {
          slot: 'trainer',
          signerName: 'Ana Ionescu',
        }),
      ],
    });
  });

  it('sees the agreements awaiting the employer and the client’s pending requests on Acasă', async () => {
    mockQuery(useListPortalClientEmployees, { items: [] });
    mountPortal(signedIn());
    expect((await screen.findByTestId('home-sign')).textContent).toBe(
      'Semnează 2 acte adiționalePop Ana și Stan Ana'
    );
    const waiting = screen.getByTestId('home-client-signatures');
    expect(waiting.getAttribute('href')).toBe('/angajati/semnaturi');
    expect(waiting.textContent).toContain('Așteptăm 2 semnături');
    expect(waiting.textContent).toContain('Ana Ionescu');
  });

  it('countersigns one agreement from the list with only that one checked', async () => {
    const user = userEvent.setup();
    mountPortal(signedIn(), '/angajati/semnaturi');
    const rows = await screen.findAllByTestId('agreement-row');
    expect(rows).toHaveLength(2);
    const pending = screen.getByTestId('client-pending-document');
    expect(pending.textContent).toContain(
      'Așteaptă semnătura: Pop Ana și Ana Ionescu (instructor)'
    );
    expect(pending.getAttribute('href')).toBe(
      `/angajati/${employeeId}/instruiri/${firstRecord.id}`
    );

    await user.click(within(rows[1]!).getByTestId('agreement-sign'));
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks.map((check) => check.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    await user.click(screen.getByTestId('signing-send'));
    await waitFor(() =>
      expect(createPortalSigningSession).toHaveBeenCalledWith(
        administrator.participantId,
        { requestIds: [], agreementEmployeeIds: [second] },
        expect.anything()
      )
    );
  });

  it('leads to sign the document that waits for the administrator too', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [requestA] });
    mountPortal(signedIn(), '/angajati/semnaturi');
    const pending = await screen.findByTestId('client-pending-document');
    expect(pending.textContent).toContain('De semnat');
    expect(pending.getAttribute('href')).toBe(`/semneaza?instruire=${firstRecord.id}`);
  });

  it('never says everything is signed when the pending requests cannot be read', async () => {
    mockFailure(useListPortalClientSignatureRequests, 500, { items: [] });
    mountPortal(signedIn(), '/angajati/semnaturi');
    const section = await screen.findByTestId('client-pending-requests');
    expect(within(section).getByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('client-pending-none')).toBeNull();
    expect(screen.getAllByTestId('agreement-row')).toHaveLength(2);
  });

  it('shows the Romanian calendar day on employer signatures for late-night UTC timestamps', async () => {
    mockQuery(useListPortalSigningAgreements, {
      items: [
        {
          employee: { id: employeeId, firstName: 'Ioana', lastName: 'Pătrașcu' },
          awaitingEmployer: true,
          agreement: { ...agreementAwaitingEmployer, employeeSignedAt: '2026-12-08T22:30:00Z' },
        },
      ],
    });
    mountPortal(signedIn(), '/angajati/semnaturi');
    const row = await screen.findByTestId('agreement-row');
    expect(row.textContent).toContain('A semnat pe 9 decembrie 2026');
  });

  it('says in the past tense what the employer signed, and not of what failed', async () => {
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      statements: [],
      signed: [],
      failed: [],
      agreements: [
        {
          employeeId: first,
          party: 'employer',
          signed: true,
          reason: null,
          agreementState: 'signed_electronically',
        },
        {
          employeeId: second,
          party: 'employer',
          signed: false,
          reason: 'signing_failed',
          agreementState: 'generated',
        },
      ],
    });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/angajati/semnaturi');
    await user.click(await screen.findByTestId('agreements-sign-all'));
    await user.click(await screen.findByTestId('signing-send'));
    await user.type(await screen.findByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));

    await screen.findByTestId('signing-result-summary');
    const failed = screen.getByTestId('signing-failed').textContent;
    expect(failed).toContain('Stan Ana: actul adiționalA semnat pe 17 octombrie 2026');
    expect(failed).toContain('semnezi ca angajator');
    const signed = screen.getByTestId('signing-signed').textContent;
    expect(signed).toContain('Pop AnaA semnat pe 17 octombrie 2026');
    expect(signed).not.toContain('semnezi');
  });

  it('says once that they sign as the employer, not beside each worker', async () => {
    mountPortal(signedIn(), '/semneaza');
    const items = await screen.findAllByTestId('signing-item');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Actele adiționale');
    expect(screen.getByTestId('signing-page').textContent).toContain('Tu semnezi ca angajator.');
    expect(items[0]!.textContent).toBe('Pop AnaA semnat pe 17 octombrie 2026Vezi');
  });

  it('is not sent to Documente for what the workers signed with them', async () => {
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      statements: [],
      signed: [],
      failed: [],
      agreements: [first, second].map((id) => ({
        employeeId: id,
        party: 'employer' as const,
        signed: true,
        reason: null,
        agreementState: 'signed_electronically' as const,
      })),
    });
    const user = await askForCode();
    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-result-summary')).textContent).toBe(
      'Ai semnat 2 documente'
    );
  });

  it('signs all the agreements, and only them, from Semnează toate', async () => {
    mockQuery(useListPortalSignatureRequests, { items: [requestB] });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/angajati/semnaturi');
    await user.click(await screen.findByTestId('agreements-sign-all'));
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks.map((check) => check.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'false',
    ]);
  });

  it('leaves the own agreement of an administrator who is also a worker out of Semnează toate', async () => {
    mockQuery(useGetPortalMe, portalMe({ ...administrator, employeeId }));
    const user = userEvent.setup();
    mountPortal(signedIn(), '/angajati/semnaturi');
    await user.click(await screen.findByTestId('agreements-sign-all'));
    const checks = await screen.findAllByTestId('signing-item-check');
    expect(checks.map((check) => check.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'true',
    ]);
  });

  it('defers signed agreement rows and file-link fetches until opened on demand', async () => {
    const signedEmployee = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e4';
    mockQuery(useListPortalSigningAgreements, {
      items: [
        awaiting(first, 'Pop'),
        {
          employee: { id: signedEmployee, lastName: 'Marin', firstName: 'Dan' },
          awaitingEmployer: false,
          agreement: {
            ...agreementAwaitingEmployer,
            state: 'signed_electronically',
            employerSignedAt: '2026-10-18T09:00:00Z',
            signedAt: '2026-10-18T09:00:00Z',
            awaiting: null,
          },
        },
      ],
    });
    let resolveLink!: (link: { url: string; fileName: string; expiresInSeconds: number }) => void;
    vi.mocked(getPortalEmployeeSigningAgreementLink).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLink = resolve;
        })
    );
    const tab = {
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      location: { replace: vi.fn() },
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      const user = userEvent.setup();
      mountPortal(signedIn(), '/angajati/semnaturi');
      const initialRows = await screen.findAllByTestId('agreement-row');
      expect(initialRows).toHaveLength(1);
      expect(getPortalEmployeeSigningAgreementLink).not.toHaveBeenCalled();

      await user.click(screen.getByText('Un act adițional semnat electronic de ambele părți'));
      const allRows = await screen.findAllByTestId('agreement-row');
      expect(allRows).toHaveLength(2);
      expect(getPortalEmployeeSigningAgreementLink).not.toHaveBeenCalled();

      await user.click(within(allRows[1]!).getByTestId('agreement-pdf'));
      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      expect(tab.location.replace).not.toHaveBeenCalled();
      expect(getPortalEmployeeSigningAgreementLink).toHaveBeenCalledWith(
        administrator.participantId,
        signedEmployee,
        expect.objectContaining({ baseUrl: 'http://localhost:8787' })
      );

      resolveLink({
        url: 'https://files.example.test/signed/employee-agreement',
        fileName: 'Act-aditional-semnare-electronica-Marin-Dan.pdf',
        expiresInSeconds: 600,
      });

      await waitFor(() =>
        expect(tab.location.replace).toHaveBeenCalledWith(
          expect.stringContaining('/files/download?')
        )
      );
      const openedUrl = new URL(tab.location.replace.mock.calls[0]![0] as string);
      expect(openedUrl.searchParams.get('source')).toBe(
        'https://files.example.test/signed/employee-agreement'
      );
      expect(openedUrl.searchParams.get('disposition')).toBe('inline');
      expect(tab.close).not.toHaveBeenCalled();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('closes the placeholder tab and surfaces an error when the on-demand agreement link fails', async () => {
    const signedEmployee = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e4';
    mockQuery(useListPortalSigningAgreements, {
      items: [
        {
          employee: { id: signedEmployee, lastName: 'Marin', firstName: 'Dan' },
          awaitingEmployer: false,
          agreement: {
            ...agreementAwaitingEmployer,
            state: 'signed_electronically',
            employerSignedAt: '2026-10-18T09:00:00Z',
            signedAt: '2026-10-18T09:00:00Z',
            awaiting: null,
          },
        },
      ],
    });
    vi.mocked(getPortalEmployeeSigningAgreementLink).mockRejectedValueOnce(
      new TypeError('Failed to fetch')
    );
    const tab = {
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      location: { replace: vi.fn() },
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    try {
      const user = userEvent.setup();
      mountPortal(signedIn(), '/angajati/semnaturi');
      await user.click(
        await screen.findByText('Un act adițional semnat electronic de ambele părți')
      );
      await user.click(await screen.findByTestId('agreement-pdf'));

      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
      expect(tab.location.replace).not.toHaveBeenCalled();
      expect(
        await screen.findByText('Nu am putut deschide documentul. Încearcă din nou.')
      ).toBeTruthy();
    } finally {
      openSpy.mockRestore();
    }
  });

  it('falls back to navigating the current window when the popup is blocked', async () => {
    const signedEmployee = '6f0c3e43-0c1b-4f4b-8a1e-0000000000e4';
    mockQuery(useListPortalSigningAgreements, {
      items: [
        {
          employee: { id: signedEmployee, lastName: 'Marin', firstName: 'Dan' },
          awaitingEmployer: false,
          agreement: {
            ...agreementAwaitingEmployer,
            state: 'signed_electronically',
            employerSignedAt: '2026-10-18T09:00:00Z',
            signedAt: '2026-10-18T09:00:00Z',
            awaiting: null,
          },
        },
      ],
    });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const assignSpy = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign: assignSpy });
    try {
      const user = userEvent.setup();
      mountPortal(signedIn(), '/angajati/semnaturi');
      await user.click(
        await screen.findByText('Un act adițional semnat electronic de ambele părți')
      );
      await user.click(await screen.findByTestId('agreement-pdf'));

      expect(openSpy).toHaveBeenCalledWith('', '_blank');
      await waitFor(() =>
        expect(assignSpy).toHaveBeenCalledWith(expect.stringContaining('/files/download?'))
      );
      const assignedUrl = new URL(assignSpy.mock.calls[0]![0] as string);
      expect(assignedUrl.searchParams.get('source')).toBe(
        'https://files.example.test/signed/employee-agreement'
      );
      expect(assignedUrl.searchParams.get('disposition')).toBe('inline');
    } finally {
      vi.unstubAllGlobals();
      openSpy.mockRestore();
    }
  });

  it('opens the text an administrator who is also a worker is about to sign, not the one in force', async () => {
    mockQuery(useGetPortalMe, portalMe({ ...administrator, employeeId }));
    mockQuery(useListPortalSigningAgreements, { items: [] });
    vi.mocked(getPortalSigningAgreement).mockRejectedValue(new Error('offline'));
    const tab = {
      document: { write: vi.fn(), close: vi.fn(), title: '' },
      close: vi.fn(),
    } as unknown as Window;
    vi.spyOn(window, 'open').mockReturnValueOnce(tab);
    const user = userEvent.setup();
    mountPortal(signedIn(), '/semneaza');
    await user.click(await screen.findByTestId('agreement-pdf'));
    await waitFor(() =>
      expect(getPortalSigningAgreement).toHaveBeenCalledWith(
        administrator.participantId,
        expect.anything()
      )
    );
  });

  it('signs their own agreement as the employee when the administrator is one', async () => {
    const both = { ...administrator, employeeId };
    mockQuery(useGetPortalMe, portalMe(both));
    mockQuery(useListPortalSigningAgreements, { items: [] });
    const user = userEvent.setup();
    mountPortal(signedIn());
    await user.click(await screen.findByTestId('home-sign'));
    const items = await screen.findAllByTestId('signing-item');
    expect(items.map((item) => item.dataset.kind)).toEqual(['agreement']);
    await user.click(screen.getByTestId('signing-send'));
    await waitFor(() =>
      expect(createPortalSigningSession).toHaveBeenCalledWith(
        both.participantId,
        { requestIds: [], agreementEmployeeIds: [employeeId] },
        expect.anything()
      )
    );
  });
});
