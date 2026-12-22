import '@/test/api-mock';

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPortalSigningSession,
  getPortalEmployeeSigningAgreementLink,
  getPortalSigningAgreementLink,
  getPortalTrainingSheetLink,
  type PortalSignatureRequestsResponse,
  signPortalSigningSession,
  useGetPortalMe,
  useGetPortalSigningAgreementState,
  useGetPortalTrainingSheets,
  useListPortalClientEmployees,
  useListPortalClientSignatureRequests,
  useListPortalSignatureRequests,
  useListPortalSigningAgreements,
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
  readySheets,
  stubEmployeePortal,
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
    expect(items[0]!.textContent).toContain('Actul adițional privind semnarea electronică');
    expect(items[1]!.textContent).toContain('Instruire periodică SSM');
    expect(items[1]!.textContent).toContain('semnezi ca instruit');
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
    expect(items[2]!.textContent).toContain('21 oct. 2026');
    expect(items[2]!.textContent).toContain('semnezi ca instruit');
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
    expect(item.textContent).toContain('21 oct. 2026');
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
      'Ai semnat fișa de test.'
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
      'Am trimis un cod la a***@example.ro.'
    );
    expect(screen.getByTestId('signing-code-sent').textContent).toContain(
      'semnează cele 3 documente alese'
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
    const outcomes = screen.getAllByTestId('signing-outcome');
    expect(outcomes.map((outcome) => outcome.dataset.signed)).toEqual(['true', 'true', 'false']);
    expect(within(outcomes[2]!).getByTestId('signing-outcome-reason').textContent).toContain(
      'Fișa era folosită chiar atunci de altă semnătură'
    );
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
      'Ai semnat actul adițional. Specialistul îl vede semnat de tine.'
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
    expect(screen.getAllByTestId('client-pending-request')).toHaveLength(1);
    expect(screen.getByTestId('client-pending-request').textContent).toContain(
      'Așteaptă semnătura: Pop Ana (instruit), Ana Ionescu (instructor).'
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
    expect(row.textContent).toContain('Semnat de lucrător pe 9 dec. 2026; așteaptă semnătura ta.');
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
    const outcomes = screen.getAllByTestId('signing-outcome');
    expect(outcomes[0]!.textContent).toContain(
      'Pop Ana, semnat de lucrător pe 17 oct. 2026; ai semnat ca angajator.'
    );
    expect(outcomes[1]!.textContent).toContain(
      'Stan Ana, semnat de lucrător pe 17 oct. 2026; semnezi ca angajator.'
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

  it('signs their own agreement as the employee when the administrator is one', async () => {
    const both = { ...administrator, employeeId };
    mockQuery(useGetPortalMe, portalMe(both));
    mockQuery(useListPortalSigningAgreements, { items: [] });
    const user = userEvent.setup();
    mountPortal(signedIn(), '/contul-meu');
    await user.click(await screen.findByTestId('account-agreement-sign'));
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

describe('Instruiri and Contul meu', () => {
  it('marks a record that waits for the employee and the sheet signed electronically', async () => {
    mountPortal(signedIn(), '/instruiri');
    const records = await screen.findAllByTestId('training-record');
    expect(within(records[0]!).getByTestId('training-record-signatures').textContent).toContain(
      'Așteaptă semnătura ta (instruit).'
    );
    expect(screen.getByTestId('training-sheet-ssm-stored').textContent).toBe(
      'Fișă semnată electronic'
    );
    expect(screen.queryByTestId('training-sheet-su-stored')).toBeNull();
    expect(screen.queryByTestId('training-sheet-ssm-originals')).toBeNull();
  });

  it('opens a stored sheet from real links, shown inline in a tab, and a draft through the page', async () => {
    mountPortal(signedIn(), '/instruiri');
    await waitFor(() =>
      expect(screen.getByTestId('training-sheet-ssm-open').getAttribute('href')).toContain(
        '/files/download?'
      )
    );
    const open = screen.getByTestId('training-sheet-ssm-open');
    const address = new URL(open.getAttribute('href')!);
    expect(address.origin + address.pathname).toBe('http://localhost:8787/files/download');
    expect(address.searchParams.get('source')).toBe('https://files.example.test/signed/ssm-1');
    expect(address.searchParams.get('name')).toBe('Fisa-SSM-Pop-Ana.pdf');
    expect(address.searchParams.get('disposition')).toBe('inline');
    expect(open.getAttribute('target')).toBe('_blank');
    const download = screen.getByTestId('training-sheet-ssm-download');
    expect(new URL(download.getAttribute('href')!).searchParams.get('disposition')).toBe(
      'attachment'
    );
    expect(download.getAttribute('target')).toBeNull();
    expect(vi.mocked(getPortalTrainingSheetLink)).toHaveBeenCalledWith(
      employee.participantId,
      'ssm',
      { sequence: 1 },
      expect.anything()
    );
    const draft = screen.getByTestId('training-sheet-su-open');
    expect(draft.tagName).toBe('BUTTON');
    expect(draft.getAttribute('href')).toBeNull();
  });

  it('renews the cached sheet after a remote signature', async () => {
    const sheets = {
      ssm: { ready: true, missing: [], stored: true, sequences: [1], versions: { 1: 'sheet:1' } },
      su: { ready: true, missing: [], stored: false, sequences: [], versions: {} },
    };
    mockQuery(useGetPortalTrainingSheets, sheets);
    vi.mocked(getPortalTrainingSheetLink).mockImplementation(async () => ({
      url: `https://files.example.test/${sheets.ssm.versions[1]}.pdf`,
      fileName: 'sheet.pdf',
      expiresInSeconds: 600,
    }));
    const runtime = mountPortal(signedIn(), '/instruiri');
    const source = () =>
      new URL(screen.getByTestId('training-sheet-ssm-open').getAttribute('href')!).searchParams.get(
        'source'
      );
    await waitFor(() => expect(source()).toBe('https://files.example.test/sheet:1.pdf'));

    await act(() => runtime.router.navigate({ to: '/contul-meu' }));
    sheets.ssm.versions[1] = 'sheet:2';
    await act(() => runtime.router.navigate({ to: '/instruiri' }));

    await waitFor(() => expect(source()).toBe('https://files.example.test/sheet:2.pdf'));
    expect(getPortalTrainingSheetLink).toHaveBeenCalledTimes(2);
  });

  it('offers the originals of a sheet continued on a second one beside the reading copy', async () => {
    mockQuery(
      useGetPortalTrainingSheets,
      readySheets({ ssm: { stored: true, sequences: [1, 2] } })
    );
    mountPortal(signedIn(), '/instruiri');
    const originals = await screen.findByTestId('training-sheet-ssm-originals');
    expect(originals.textContent).toContain('copie de citire');
    expect(
      within(originals)
        .getAllByTestId('training-sheet-ssm-original')
        .map((button) => button.textContent)
    ).toEqual(['Fișa 1', 'Fișa 2 (continuare)']);
    await waitFor(() =>
      expect(
        within(originals)
          .getAllByTestId('training-sheet-ssm-original')
          .map((link) => new URL(link.getAttribute('href')!).searchParams.get('source'))
      ).toEqual([
        'https://files.example.test/signed/ssm-1',
        'https://files.example.test/signed/ssm-2',
      ])
    );
    // The reading copy is built when asked for, so it still comes through the page.
    expect(screen.getByTestId('training-sheet-ssm-open').tagName).toBe('BUTTON');
  });

  it('opens a signed agreement from a real link', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementAwaitingEmployer,
    });
    mountPortal(signedIn(), '/contul-meu');
    await waitFor(() =>
      expect(screen.getByTestId('agreement-pdf').getAttribute('href')).toContain('/files/download?')
    );
    const address = new URL(screen.getByTestId('agreement-pdf').getAttribute('href')!);
    expect(address.searchParams.get('source')).toBe('https://files.example.test/signed/agreement');
    expect(address.searchParams.get('disposition')).toBe('inline');
    expect(screen.getByTestId('agreement-pdf').getAttribute('target')).toBe('_blank');
    expect(screen.getByTestId('agreement-pdf').tagName).toBe('A');
  });

  it('renews the cached agreement after the employer signs remotely', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: agreementAwaitingEmployer,
    });
    const runtime = mountPortal(signedIn(), '/contul-meu');
    const source = () =>
      new URL(screen.getByTestId('agreement-pdf').getAttribute('href')!).searchParams.get('source');
    await waitFor(() => expect(source()).toBe('https://files.example.test/signed/agreement'));

    await act(() => runtime.router.navigate({ to: '/instruiri' }));
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: {
        ...agreementAwaitingEmployer,
        employerSignedAt: '2026-10-18T09:00:00Z',
        awaiting: null,
      },
    });
    vi.mocked(getPortalSigningAgreementLink).mockResolvedValue({
      url: 'https://files.example.test/signed/agreement-v2',
      fileName: 'agreement.pdf',
      expiresInSeconds: 600,
    });
    await act(() => runtime.router.navigate({ to: '/contul-meu' }));

    await waitFor(() => expect(source()).toBe('https://files.example.test/signed/agreement-v2'));
    expect(getPortalSigningAgreementLink).toHaveBeenCalledTimes(2);
  });

  it.each([
    [null, 'Așteaptă semnătura ta.', true],
    [agreementAwaitingEmployee, 'Așteaptă semnătura ta.', true],
    [
      agreementAwaitingEmployer,
      'L-ai semnat pe 17 octombrie 2026. Așteaptă semnătura angajatorului.',
      false,
    ],
    [
      {
        ...agreementAwaitingEmployee,
        state: 'signed_electronically' as const,
        employeeSignedAt: '2026-10-17T09:00:00Z',
        employerSignedAt: '2026-10-18T09:00:00Z',
        awaiting: null,
      },
      'Semnat electronic de ambele părți pe 18 octombrie 2026.',
      false,
    ],
    [
      { ...agreementAwaitingEmployee, state: 'withdrawn' as const, awaiting: null },
      'Ai revenit la semnarea de mână: fișele tale se semnează pe hârtie.',
      false,
    ],
  ])('shows the agreement %#', async (agreement, text, signable) => {
    mockQuery(useGetPortalSigningAgreementState, { unavailable: null, agreement });
    mountPortal(signedIn(), '/contul-meu');
    expect((await screen.findByTestId('account-agreement-state')).textContent).toBe(text);
    expect(screen.queryByTestId('account-agreement-sign') !== null).toBe(signable);
    expect(screen.getByTestId('agreement-pdf')).toBeTruthy();
  });

  it('offers the updated text while the old agreement stays the one to read', async () => {
    const oldAgreement = {
      ...agreementAwaitingEmployee,
      state: 'signed_electronically' as const,
      textVersion: 1 as const,
      employeeSignedAt: '2026-10-17T09:00:00Z',
      employerSignedAt: '2026-10-18T09:00:00Z',
    };
    vi.mocked(getPortalSigningAgreementLink).mockResolvedValue({
      url: 'https://files.example.test/signed/agreement-v1',
      fileName: 'agreement.pdf',
      expiresInSeconds: 600,
    });
    mockQuery(useGetPortalSigningAgreementState, { unavailable: null, agreement: oldAgreement });
    mountPortal(signedIn(), '/contul-meu');
    expect((await screen.findByTestId('account-agreement-state')).textContent).toBe(
      'Versiunea actualizată așteaptă semnătura ta.'
    );
    expect(screen.getByTestId('account-agreement-sign')).toBeTruthy();
    await waitFor(() => expect(getPortalSigningAgreementLink).toHaveBeenCalled());
  });

  it.each([
    [{ awaiting: null, renewal: null }, 'Semnat electronic de ambele părți pe 18 octombrie 2026.'],
    [
      {
        awaiting: 'employer' as const,
        renewal: { textVersion: 2 as const, employeeSignedAt: '2026-12-01T09:00:00Z' },
      },
      'Ai semnat versiunea actualizată pe 1 decembrie 2026. Așteaptă semnătura angajatorului.',
    ],
  ])('offers no signature on an old agreement not offered for renewal %#', async (patch, text) => {
    mockQuery(useGetPortalSigningAgreementState, {
      unavailable: null,
      agreement: {
        ...agreementAwaitingEmployee,
        state: 'signed_electronically' as const,
        textVersion: 1 as const,
        employeeSignedAt: '2026-10-17T09:00:00Z',
        employerSignedAt: '2026-10-18T09:00:00Z',
        ...patch,
      },
    });
    mountPortal(signedIn(), '/contul-meu');
    expect((await screen.findByTestId('account-agreement-state')).textContent).toBe(text);
    expect(screen.queryByTestId('account-agreement-sign')).toBeNull();
  });

  it('tells the employee what the specialist must fill in before the agreement can be signed', async () => {
    mockQuery(useGetPortalSigningAgreementState, {
      agreement: null,
      unavailable: missingRepresentative,
    });
    mountPortal(signedIn(), '/contul-meu');
    expect((await screen.findByTestId('account-agreement-state')).textContent).toBe(
      'Specialistul trebuie să completeze mai întâi reprezentantul legal al angajatorului în datele firmei.'
    );
    expect(screen.queryByTestId('account-agreement-sign')).toBeNull();
    expect(screen.queryByTestId('agreement-pdf')).toBeNull();
  });
});
