import '@/test/api-mock';

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPortalSigningSession,
  type PortalStatementResponseStatement,
  readPortalStatementId,
  reportPortalStatementCorrection,
  savePortalStatementDraft,
  signPortalSigningSession,
  useGetPortalSigningAgreementState,
  useGetPortalStatement,
  useListPortalStatements,
} from '@/api/generated/api';
import { ApiHttpError } from '@/api/http';
import {
  disposeRuntimes,
  fakeAuthClient,
  fakeSession,
  mockQuery,
  mountPortal,
  stubEmployeePortal,
} from '@/test/portal';

const statementId = '6f0c3e43-0c1b-4f4b-8a1e-0000000005d1';
const sessionId = '6f0c3e43-0c1b-4f4b-8a1e-0000000005e2';
const path = `/declaratii/${statementId}`;

const emptyDraft = {
  parentOneFirstName: null,
  parentTwoFirstName: null,
  idDocumentType: null,
  idDocumentSeries: null,
  idDocumentNumber: null,
  idDocumentIssuer: null,
  idDocumentIssuedOn: null,
  missingWorkerFields: {},
  declaredDetails: {
    birthCounty: null,
    domicile: {
      county: null,
      locality: null,
      sector: null,
      street: null,
      number: null,
      block: null,
      entrance: null,
      floor: null,
      apartment: null,
    },
    notApplicable: [],
  },
  statementText: null,
};

function statement(
  overrides: Partial<PortalStatementResponseStatement> = {}
): PortalStatementResponseStatement {
  return {
    id: statementId,
    role: 'witness',
    state: 'requested',
    form: 'commission',
    occurredAt: '2026-11-14T08:40:00Z',
    requestedAt: '2026-11-15T07:00:00Z',
    requestedByName: 'Daniela Popescu',
    signedAt: null,
    clientName: 'Rapid Livrări S.R.L.',
    event: {
      occurredAt: '2026-11-14T08:40:00Z',
      place: 'Curtea Imobiliara Nord S.R.L., Cluj-Napoca',
      involved: ['Mihăilescu Andrei'],
    },
    declarant: {
      lastName: 'Pătrașcu',
      firstName: 'Ioana',
      cnp: null,
      birthDate: '1991-06-22',
      birthPlace: 'Turda, jud. Cluj',
      homeAddress: 'Cluj-Napoca, str. Horea nr. 41, ap. 7',
      profession: 'gestionar',
      employer: 'Rapid Livrări S.R.L.',
      employedSince: '2022-03-03',
      jobTitle: 'gestionar',
      workplace: 'Depozit Cluj',
    },
    draft: emptyDraft,
    idPhotoUploaded: false,
    idReadsRemaining: 5,
    correctionReportedAt: null,
    signing: { channel: 'sms', addressHint: '0731 ••• 902', blocked: null },
    ...overrides,
  };
}

const session = {
  sessionId,
  channel: 'sms' as const,
  addressHint: '0731 ••• 902',
  expiresAt: '2026-11-15T08:10:00Z',
  items: [],
};

const signedIn = () => fakeAuthClient(fakeSession());

beforeEach(() => {
  localStorage.clear();
  stubEmployeePortal();
  mockQuery(useGetPortalStatement, { statement: statement() });
  vi.mocked(savePortalStatementDraft).mockImplementation(async (_p, _s, draft) => ({
    statement: statement({ draft: { ...emptyDraft, ...draft } }),
  }));
  vi.mocked(createPortalSigningSession).mockResolvedValue(session);
});

afterEach(() => {
  disposeRuntimes();
});

type User = ReturnType<typeof userEvent.setup>;

const atStep = (step: string) =>
  waitFor(() => expect(screen.getByTestId('statement-form').dataset.step).toBe(step));

const next = (user: User) => user.click(screen.getByTestId('statement-continue'));

const savedDraft = () => vi.mocked(savePortalStatementDraft).mock.calls.at(-1)![2];

function asksBeforeClosing() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const inputValue = (testId: string) =>
  screen.getByTestId<HTMLInputElement | HTMLSelectElement>(testId).value;

async function fillIn(user: User) {
  await user.type(screen.getByTestId('statement-missing-cnp'), '2910622125784');
  await user.click(screen.getByTestId('statement-confirm'));
  await atStep('identity');
  await user.type(screen.getByTestId('statement-id-series'), 'CJ');
  await user.type(screen.getByTestId('statement-id-number'), '482913');
  await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
  await user.type(screen.getByTestId('statement-id-issued-on'), '2021-05-04');
  await next(user);
  await atStep('home');
  await user.type(screen.getByTestId('statement-parent-one'), 'Gheorghe');
  await user.selectOptions(screen.getByTestId('statement-birth-county'), 'Cluj');
  await user.selectOptions(screen.getByTestId('statement-domicile-county'), 'Cluj');
  await next(user);
  await atStep('story');
  await user.type(screen.getByTestId('statement-text'), 'Am văzut cum a alunecat pe rampă.');
  await next(user);
  await atStep('read');
}

const completeDraft = {
  ...emptyDraft,
  statementText: 'Început.',
  parentOneFirstName: 'Gheorghe',
  parentTwoFirstName: 'Maria',
  idDocumentType: 'ci' as const,
  idDocumentSeries: 'CJ',
  idDocumentNumber: '482913',
  idDocumentIssuer: 'SPCLEP Turda',
  idDocumentIssuedOn: '2021-05-04',
  missingWorkerFields: { cnp: '2910622125784' },
  declaredDetails: {
    ...emptyDraft.declaredDetails,
    birthCounty: 'Cluj',
    domicile: {
      ...emptyDraft.declaredDetails.domicile,
      county: 'Cluj',
      locality: 'Turda',
      street: 'Aleea Apusului',
    },
  },
};

function serveStatement(overrides: Partial<PortalStatementResponseStatement>) {
  mockQuery(useGetPortalStatement, { statement: statement(overrides) });
  vi.mocked(savePortalStatementDraft).mockImplementation(async (_p, _s, draft) => ({
    statement: statement({ ...overrides, draft: { ...emptyDraft, ...draft } }),
  }));
}

const openDraft = (
  draft: Partial<PortalStatementResponseStatement['draft']> = {},
  overrides: Partial<PortalStatementResponseStatement> = {}
) => {
  serveStatement({ draft: { ...completeDraft, ...draft }, ...overrides });
  mountPortal(signedIn(), path);
  return screen.findByTestId('statement-form');
};

async function readThrough(user: User) {
  await user.click(await screen.findByTestId('statement-confirm'));
  for (const step of ['identity', 'home', 'story']) {
    await atStep(step);
    await next(user);
  }
  await atStep('read');
}

const requested = (role: 'witness' | 'medical_declaration') => ({
  id: statementId,
  role,
  state: 'requested' as const,
  form: 'commission' as const,
  occurredAt: '2026-11-14T08:40:00Z',
  requestedAt: '2026-11-15T07:00:00Z',
  requestedByName: 'Daniela Popescu',
  signedAt: null,
});

describe('Acasă', () => {
  it('lists a requested statement, leading to its page', async () => {
    mockQuery(useListPortalStatements, { items: [requested('witness')] });
    mountPortal(signedIn());
    const statement = await screen.findByTestId('home-statement');
    expect(statement.getAttribute('href')).toBe(path);
    expect(statement.textContent).toBe(
      'Scrie declarațiaEvenimentul din 14 noiembrie 2026. Cerută de Daniela Popescu'
    );
  });

  it('says a medical declaration is for the certificate', async () => {
    mockQuery(useListPortalStatements, { items: [requested('medical_declaration')] });
    mountPortal(signedIn());
    expect((await screen.findByTestId('home-statement')).textContent).toContain(
      'Evenimentul din 14 noiembrie 2026, pentru certificatul medical'
    );
  });

  it('shows nothing when no statement waits', async () => {
    mountPortal(signedIn());
    await screen.findByTestId('home-todo');
    expect(screen.queryByTestId('home-statement')).toBeNull();
  });
});

// Typing every annex 14 box with userEvent outlasts the 5 s default on CI's shared runners.
describe('Declarația', { timeout: 20_000 }, () => {
  it('shows the privacy notice before the declarant writes, naming the AI read', async () => {
    const user = userEvent.setup();
    mountPortal(signedIn(), path);
    const notice = await screen.findByTestId('statement-privacy-notice');
    expect(notice.textContent).toContain('Rapid Livrări S.R.L.');
    expect(notice.textContent).toContain(
      'la un accident ușor fără comisie, specialistul care a cerut declarația'
    );
    const aiNotice = within(notice).getByTestId('statement-privacy-notice-ai').textContent;
    expect(aiNotice).toContain(
      'Google poate păstra poza și răspunsul modelului cel mult 55 de zile'
    );
    expect(aiNotice).toContain('OpenAI (GPT-6.1 Terra)');
    expect(aiNotice).toContain('cel mult 30 de zile');
    expect(notice.textContent).not.toMatch(/Unified Billing|tokeni/);
    expect(screen.queryByTestId('statement-form')).toBeNull();
    await user.click(screen.getByTestId('statement-notice-continue'));
    expect(await screen.findByTestId('statement-form')).toBeTruthy();
  });

  it('remembers that the privacy notice was read for this statement, not for another', async () => {
    const user = userEvent.setup();
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    expect(await screen.findByTestId('statement-form')).toBeTruthy();
    cleanup();
    disposeRuntimes();

    mountPortal(signedIn(), path);
    expect(await screen.findByTestId('statement-form')).toBeTruthy();
    expect(screen.queryByTestId('statement-privacy-notice')).toBeNull();
    cleanup();
    disposeRuntimes();

    const otherId = '33333333-0000-4000-8000-000000000099';
    mockQuery(useGetPortalStatement, { statement: statement({ id: otherId }) });
    mountPortal(signedIn(), `/declaratii/${otherId}`);
    expect(await screen.findByTestId('statement-privacy-notice')).toBeTruthy();
  });

  it('offers the agreement before a statement when the old text did not cover it', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({
        signing: {
          channel: 'email',
          addressHint: 'i***@example.test',
          blocked: 'agreement_required',
        },
      }),
    });
    mockQuery(useGetPortalSigningAgreementState, { agreement: null, unavailable: null });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    const gate = await screen.findByTestId('statement-agreement');
    const action = within(gate).getByTestId('account-agreement-sign');
    expect(action.getAttribute('href')).toMatch(/^\/semneaza\?acord=/);
    expect(screen.queryByTestId('statement-sign')).toBeNull();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
  });

  it('waits for the employer to countersign before offering statement signing', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({
        signing: {
          channel: 'email',
          addressHint: 'i***@example.test',
          blocked: 'agreement_pending',
        },
      }),
    });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    expect(await screen.findByText(/Angajatorul trebuie să contrasemneze/)).toBeTruthy();
    const home = screen.getByTestId('statement-home');
    expect(home.getAttribute('href')).toBe('/');
    expect(home.textContent).toBe('Înapoi la Acasă');
    expect(screen.queryByTestId('statement-sign')).toBeNull();
  });

  it('goes straight to the steps once a draft exists, and starts with the data', async () => {
    const form = await openDraft();
    expect(form.dataset.step).toBe('data');
    expect(screen.getByTestId('focus-step').textContent).toBe('Pasul 1 din 5');
  });

  it('shows the event and the record read-only and asks only for what it lacks', async () => {
    await openDraft({ missingWorkerFields: {} });
    expect(screen.getByTestId('statement-event').textContent).toBe(
      'Evenimentul din 14 noiembrie 2026, ora 10:40, Curtea Imobiliara Nord S.R.L., Cluj-Napoca. Implicat: Mihăilescu Andrei.'
    );
    const declarant = screen.getByTestId('statement-declarant');
    expect(declarant.textContent).toContain('Pătrașcu Ioana');
    expect(declarant.textContent).toContain('22 iunie 1991, Turda, jud. Cluj');
    expect(screen.getByTestId('statement-missing-cnp')).toBeTruthy();
    expect(screen.queryByTestId('statement-missing-birthDate')).toBeNull();
    expect(screen.queryByTestId('statement-missing-profession')).toBeNull();
  });

  it('refuses a CNP that is not whole, keeps the rest of the draft and lets it be left out', async () => {
    const user = userEvent.setup();
    await openDraft({ missingWorkerFields: {} });
    await user.type(screen.getByTestId('statement-missing-cnp'), '29106');
    await user.click(screen.getByTestId('statement-confirm'));
    expect(screen.getByText('CNP-ul are 13 cifre.')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('statement-missing-cnp'))
    );
    expect(savedDraft()).toMatchObject({ statementText: 'Început.', missingWorkerFields: {} });
    expect(screen.queryByTestId('statement-save-status')).toBeNull();
    expect(asksBeforeClosing()).toBe(true);
    await user.clear(screen.getByTestId('statement-missing-cnp'));
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
  });

  it('splits the record’s one-line domicile into the boxes the statement prints', async () => {
    const user = userEvent.setup();
    await openDraft({ declaredDetails: emptyDraft.declaredDetails });
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    await next(user);
    await atStep('home');
    // Leaving a step nothing was changed on saves nothing: it could undo what another tab saved.
    expect(savePortalStatementDraft).not.toHaveBeenCalled();
    expect(inputValue('statement-domicile-locality')).toBe('Cluj-Napoca');
    expect(inputValue('statement-domicile-street')).toBe('str. Horea');
    expect(inputValue('statement-domicile-number')).toBe('41');
    expect(inputValue('statement-domicile-apartment')).toBe('7');
    expect(inputValue('statement-domicile-county')).toBe('');
    expect(screen.queryByTestId('statement-domicile-sector')).toBeNull();
    await user.selectOptions(screen.getByTestId('statement-domicile-county'), 'București');
    expect(screen.getByTestId('statement-domicile-sector')).toBeTruthy();
  });

  it('counts an empty annex 14 box as „nu e cazul” once its step is left, and shows it before signing', async () => {
    const user = userEvent.setup();
    await openDraft(
      {
        ...emptyDraft,
        statementText: 'Început.',
        idDocumentType: 'passport',
        idDocumentNumber: '482913',
      },
      { declarant: { ...statement().declarant, birthPlace: null, profession: null } }
    );
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    expect(savedDraft().declaredDetails.notApplicable).toEqual(['profession']);
    await next(user);
    await atStep('home');
    expect(savedDraft().declaredDetails.notApplicable).toEqual([
      'idIssuer',
      'idIssuedOn',
      'profession',
    ]);
    await next(user);
    await atStep('story');
    await next(user);
    await atStep('read');

    const facts = screen.getByTestId('statement-read-facts');
    const fact = (label: string) =>
      within(facts).getByText(label).nextElementSibling?.textContent ?? null;
    expect(fact('Actul de identitate')).toBe('Pașaport, nr. 482913');
    for (const label of [
      'Eliberat de',
      'Eliberat la',
      'Localitatea nașterii',
      'Județul nașterii',
      'Profesia',
      'Părinții',
      'Județ, bloc, scară, etaj',
    ]) {
      expect(fact(label)).toBe('nu e cazul');
    }
    expect(fact('Domiciliul')).toBe('str. Horea nr. 41, ap. 7, Cluj-Napoca');
    expect(fact('CNP')).toBe('Necompletat');

    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    const saved = savedDraft();
    expect(saved.parentOneFirstName).toBeNull();
    expect(saved.declaredDetails.notApplicable).toEqual([
      'parentOne',
      'parentTwo',
      'idIssuer',
      'idIssuedOn',
      'birthPlace',
      'birthCounty',
      'domicileCounty',
      'profession',
    ]);
    expect(saved.declaredDetails.domicile).toMatchObject({
      locality: 'Cluj-Napoca',
      street: 'str. Horea',
      number: '41',
      apartment: '7',
    });
  });

  it('takes the „nu e cazul” back when the field is filled in, and gives it again when emptied', async () => {
    const user = userEvent.setup();
    await openDraft({
      parentTwoFirstName: null,
      declaredDetails: { ...completeDraft.declaredDetails, notApplicable: ['parentTwo'] },
    });
    await readThrough(user);
    await user.click(screen.getByTestId('statement-change'));
    await user.click(screen.getByTestId('statement-change-home'));
    await atStep('home');
    expect(inputValue('statement-parent-two')).toBe('');
    await user.type(screen.getByTestId('statement-parent-two'), 'Maria');
    await next(user);
    await atStep('read');
    expect(savedDraft()).toMatchObject({
      parentTwoFirstName: 'Maria',
      declaredDetails: { notApplicable: [] },
    });
    expect(screen.getByTestId('statement-read-facts').textContent).toContain('Gheorghe și Maria');

    await user.click(screen.getByTestId('statement-change'));
    await user.click(screen.getByTestId('statement-change-home'));
    await user.clear(await screen.findByTestId('statement-parent-two'));
    await next(user);
    await atStep('read');
    expect(savedDraft()).toMatchObject({
      parentTwoFirstName: null,
      declaredDetails: { notApplicable: ['parentTwo'] },
    });
  });

  it('requires the series, issuer and issue date on a CI, whatever another document left out', async () => {
    const user = userEvent.setup();
    await openDraft({
      idDocumentType: 'passport',
      idDocumentSeries: null,
      idDocumentIssuer: null,
      idDocumentIssuedOn: null,
      parentOneFirstName: null,
      declaredDetails: {
        ...completeDraft.declaredDetails,
        notApplicable: ['idIssuer', 'idIssuedOn', 'parentOne'],
      },
    });
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    await user.selectOptions(screen.getByTestId('statement-id-type'), 'ci');
    await next(user);
    expect(screen.getByText('Scrie seria cărții de identitate.')).toBeTruthy();
    expect(screen.getAllByText('Completează această rubrică.')).toHaveLength(2);
    expect(screen.getByTestId('statement-form').dataset.step).toBe('identity');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('statement-id-series'))
    );

    await user.type(screen.getByTestId('statement-id-series'), 'CJ');
    await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
    await user.type(screen.getByTestId('statement-id-issued-on'), '2021-05-04');
    await next(user);
    await atStep('home');
    expect(savedDraft()).toMatchObject({
      idDocumentSeries: 'CJ',
      idDocumentIssuer: 'SPCLEP Turda',
      idDocumentIssuedOn: '2021-05-04',
      declaredDetails: { notApplicable: ['parentOne'] },
    });
  });

  it('does not go on without the ID number or the text', async () => {
    const user = userEvent.setup();
    await openDraft({ idDocumentNumber: null, statementText: null });
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    await next(user);
    expect(screen.getByText('Scrie numărul actului de identitate.')).toBeTruthy();
    expect(savePortalStatementDraft).not.toHaveBeenCalled();
    await user.type(screen.getByTestId('statement-id-number'), '482913');
    expect(screen.queryByText('Scrie numărul actului de identitate.')).toBeNull();
    await next(user);
    await atStep('home');
    await next(user);
    await atStep('story');
    await next(user);
    expect(screen.getByText('Scrie ce s-a întâmplat.')).toBeTruthy();
    expect(screen.queryByTestId('statement-sign')).toBeNull();
  });

  it('keeps what was written when the page is closed before it was saved', async () => {
    const user = userEvent.setup();
    await openDraft();
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    await user.clear(screen.getByTestId('statement-id-issuer'));
    await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Cluj');
    await user.click(screen.getByTestId('focus-close'));
    await screen.findByTestId('home-todo');
    await waitFor(() => expect(savedDraft().idDocumentIssuer).toBe('SPCLEP Cluj'));
  });

  it('asks for no code until the last changes are saved', async () => {
    const user = userEvent.setup();
    await openDraft();
    await readThrough(user);
    vi.mocked(savePortalStatementDraft).mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByTestId('statement-sign'));
    await waitFor(() =>
      expect(screen.getByTestId('statement-save-status').dataset.state).toBe('failed')
    );
    expect(createPortalSigningSession).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    expect(vi.mocked(savePortalStatementDraft).mock.invocationCallOrder.at(-1)).toBeLessThan(
      vi.mocked(createPortalSigningSession).mock.invocationCallOrder[0]!
    );
  });

  it('asks for the confirmation again when the record changed since it was given', async () => {
    const user = userEvent.setup();
    await openDraft();
    await readThrough(user);
    vi.mocked(savePortalStatementDraft).mockImplementation(async (_p, _s, draft) => ({
      statement: statement({
        draft: { ...emptyDraft, ...draft },
        declarant: { ...statement().declarant, jobTitle: 'șef de depozit' },
      }),
    }));
    await user.click(screen.getByTestId('statement-sign'));
    await atStep('data');
    expect(screen.getByTestId('statement-declarant').textContent).toContain('șef de depozit');
    expect(
      screen.getByText('Confirmă că datele tale sunt corecte sau spune ce nu e corect.')
    ).toBeTruthy();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('read');
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
  });

  it('checks the record before a new code as before the first, and saves the answers again', async () => {
    let sessions = 0;
    vi.mocked(createPortalSigningSession).mockImplementation(async () => ({
      ...session,
      sessionId: `6f0c3e43-0c1b-4f4b-8a1e-00000000060${(sessions += 1)}`,
    }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await openDraft();
      await readThrough(user);
      await user.click(screen.getByTestId('statement-sign'));
      await screen.findByTestId('signing-code');
      await act(() => vi.advanceTimersByTimeAsync(61_000));
      let answer = () => {};
      vi.mocked(savePortalStatementDraft).mockImplementationOnce(
        (_p, _s, draft) =>
          new Promise((resolve) => {
            answer = () =>
              resolve({ statement: statement({ draft: { ...emptyDraft, ...draft } }) });
          })
      );
      await user.click(screen.getByTestId('signing-resend'));
      expect(screen.getByTestId('signing-back')).toHaveProperty('disabled', true);
      expect(screen.getByTestId('signing-sign')).toHaveProperty('disabled', true);
      answer();
      await screen.findByTestId('signing-code-resent');
      expect(createPortalSigningSession).toHaveBeenCalledTimes(2);

      await act(() => vi.advanceTimersByTimeAsync(61_000));
      vi.mocked(savePortalStatementDraft).mockRejectedValueOnce(new Error('offline'));
      await user.click(screen.getByTestId('signing-resend'));
      await atStep('read');
      expect(screen.getByTestId('statement-save-status').dataset.state).toBe('failed');
      await user.click(screen.getByTestId('statement-sign'));
      await screen.findByTestId('signing-code');
      expect(createPortalSigningSession).toHaveBeenCalledTimes(3);

      await act(() => vi.advanceTimersByTimeAsync(61_000));
      vi.mocked(savePortalStatementDraft).mockImplementation(async (_p, _s, draft) => ({
        statement: statement({
          draft: { ...emptyDraft, ...draft },
          declarant: { ...statement().declarant, jobTitle: 'șef de depozit' },
        }),
      }));
      await user.click(screen.getByTestId('signing-resend'));
      await atStep('data');
      expect(screen.getByTestId('statement-declarant').textContent).toContain('șef de depozit');
      expect(createPortalSigningSession).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['signed or cancelled', new ApiHttpError(409, { reason: 'statement_not_awaiting' })],
    ['gone', new ApiHttpError(404, { error: 'not_found' })],
  ])('says a statement no longer waits when it is %s meanwhile', async (_, cause) => {
    const user = userEvent.setup();
    await openDraft();
    await readThrough(user);
    vi.mocked(savePortalStatementDraft).mockRejectedValueOnce(cause);
    await user.click(screen.getByTestId('statement-sign'));
    expect((await screen.findByTestId('statement-closed')).textContent).toContain(
      'Nu o mai poți completa sau semna.'
    );
    expect(createPortalSigningSession).not.toHaveBeenCalled();
    expect(asksBeforeClosing()).toBe(false);
  });

  it('asks for no code when the save it waited for says the statement no longer waits', async () => {
    const user = userEvent.setup();
    await openDraft();
    await user.click(screen.getByTestId('statement-confirm'));
    for (const step of ['identity', 'home']) {
      await atStep(step);
      await next(user);
    }
    await atStep('story');
    await user.type(screen.getByTestId('statement-text'), ' Atât.');
    let refuse = () => {};
    vi.mocked(savePortalStatementDraft).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          refuse = () => reject(new ApiHttpError(409, { reason: 'statement_not_awaiting' }));
        })
    );
    await next(user);
    await atStep('read');
    await user.click(screen.getByTestId('statement-sign'));
    await act(async () => refuse());
    await screen.findByTestId('statement-closed');
    await act(async () => {});
    expect(screen.getByTestId('statement-closed')).toBeTruthy();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
  });

  it('drops a CNP left unfinished once the record has one', async () => {
    const user = userEvent.setup();
    await openDraft({ missingWorkerFields: {} });
    vi.mocked(savePortalStatementDraft).mockImplementation(async (_p, _s, draft) => ({
      statement: statement({
        draft: { ...emptyDraft, ...draft },
        declarant: { ...statement().declarant, cnp: '2910622125784' },
      }),
    }));
    await user.type(screen.getByTestId('statement-missing-cnp'), '29106');
    await waitFor(() => expect(screen.queryByTestId('statement-missing-cnp')).toBeNull(), {
      timeout: 3000,
    });
    expect(screen.getByTestId('statement-save-status').dataset.state).toBe('saved');
    expect(asksBeforeClosing()).toBe(false);
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
  });

  it('leaves no step to change while the code is being asked for', async () => {
    const user = userEvent.setup();
    vi.mocked(createPortalSigningSession).mockReturnValueOnce(new Promise(() => {}));
    await openDraft();
    await readThrough(user);
    await user.click(screen.getByTestId('statement-change'));
    expect(screen.getByTestId('statement-change-story')).toBeTruthy();
    await user.click(screen.getByTestId('statement-sign'));
    expect(screen.queryByTestId('statement-change-story')).toBeNull();
  });

  it('shows the birth place on the record and the birth date the CNP gives, as the document prints them', async () => {
    const user = userEvent.setup();
    await openDraft(
      { missingWorkerFields: {} },
      { declarant: { ...statement().declarant, cnp: '2910622125784', birthDate: null } }
    );
    expect(screen.getByTestId('statement-declarant').textContent).toContain('Turda, jud. Cluj');
    await readThrough(user);
    expect(screen.getByTestId('statement-read-facts').textContent).toContain(
      'Data nașterii22 iunie 1991'
    );
  });

  it('says it saves from the first letter, and warns whoever closes the page before it did', async () => {
    const user = userEvent.setup();
    await openDraft();
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    expect(asksBeforeClosing()).toBe(false);
    await user.type(screen.getByTestId('statement-id-issuer'), 'A');
    expect(screen.getByTestId('statement-save-status').dataset.state).toBe('saving');
    expect(asksBeforeClosing()).toBe(true);
    await waitFor(
      () => expect(screen.getByTestId('statement-save-status').dataset.state).toBe('saved'),
      { timeout: 3000 }
    );
    expect(asksBeforeClosing()).toBe(false);
  });

  it('saves the draft, then signs it with the code', async () => {
    const user = userEvent.setup();
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      signed: [],
      failed: [],
      agreements: [],
      statements: [{ statementId, signed: true, reason: null }],
    });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    await fillIn(user);
    await user.click(screen.getByTestId('statement-sign'));

    await screen.findByTestId('signing-code');
    expect(savedDraft()).toMatchObject({
      statementText: 'Am văzut cum a alunecat pe rampă.',
      parentOneFirstName: 'Gheorghe',
      idDocumentType: 'ci',
      idDocumentNumber: '482913',
      parentTwoFirstName: null,
      idDocumentIssuer: 'SPCLEP Turda',
      idDocumentIssuedOn: '2021-05-04',
      missingWorkerFields: { cnp: '2910622125784' },
      declaredDetails: {
        birthCounty: 'Cluj',
        domicile: expect.objectContaining({ county: 'Cluj', locality: 'Cluj-Napoca' }),
        notApplicable: ['parentTwo'],
      },
    });
    expect(createPortalSigningSession).toHaveBeenCalledWith(
      expect.any(String),
      { requestIds: [], statementIds: [statementId] },
      expect.anything()
    );
    expect(screen.getByTestId('signing-address-hint').textContent).toBe('0731 ••• 902');

    await user.type(screen.getByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect(vi.mocked(signPortalSigningSession).mock.calls[0]![2]).toEqual({ code: '123456' });
    expect((await screen.findByTestId('statement-done')).dataset.state).toBe('signed');
  });

  it('says why the statement was not signed', async () => {
    const user = userEvent.setup();
    vi.mocked(signPortalSigningSession).mockResolvedValueOnce({
      signed: [],
      failed: [],
      agreements: [],
      statements: [{ statementId, signed: false, reason: 'statement_not_awaiting' }],
    });
    await openDraft();
    await readThrough(user);
    await user.click(screen.getByTestId('statement-sign'));
    await user.type(await screen.findByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-refused')).textContent).toContain(
      'a fost semnată sau anulată'
    );
  });

  it('tells a declarant who cannot get a code to give the statement on paper', async () => {
    const user = userEvent.setup();
    await openDraft(
      {},
      { signing: { channel: 'sms', addressHint: null, blocked: 'sms_on_trial' } }
    );
    const notice = await screen.findByTestId('statement-blocked');
    expect(notice.dataset.reason).toBe('sms_on_trial');
    expect(notice.textContent).toContain('pe hârtie');
    await readThrough(user);
    expect(screen.getByTestId('statement-blocked')).toBeTruthy();
    expect(screen.queryByTestId('statement-sign')).toBeNull();
  });

  it('reports a correction without changing the data, and lets the declarant write meanwhile', async () => {
    const user = userEvent.setup();
    vi.mocked(reportPortalStatementCorrection).mockResolvedValueOnce({
      statement: statement({
        draft: completeDraft,
        correctionReportedAt: '2026-11-15T09:00:00Z',
      }),
    });
    await openDraft();
    expect(screen.queryByTestId('statement-continue')).toBeNull();
    await user.click(screen.getByTestId('statement-correction'));
    await user.type(screen.getByTestId('statement-correction-note'), 'Domiciliul s-a schimbat.');
    await user.click(screen.getByTestId('statement-correction-send'));
    expect(vi.mocked(reportPortalStatementCorrection).mock.calls[0]![2]).toEqual({
      note: 'Domiciliul s-a schimbat.',
    });
    expect(await screen.findByTestId('statement-correction-reported')).toBeTruthy();

    for (const step of ['identity', 'home', 'story', 'read']) {
      await next(user);
      await atStep(step);
    }
    await user.click(screen.getByTestId('statement-sign'));
    await atStep('data');
    expect(
      screen.getByText('Confirmă că datele tale sunt corecte sau spune ce nu e corect.')
    ).toBeTruthy();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('read');
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
  });

  it('fills editable identity fields from a photo kept with the statement', async () => {
    const user = userEvent.setup();
    vi.mocked(readPortalStatementId).mockResolvedValueOnce({
      remainingReads: 4,
      documentType: 'ci',
      format: 'old',
      series: 'ZZ',
      number: '000321',
      issuer: 'SPCLEP Cluj-Napoca',
      issuedOn: '2021-08-07',
      expiresOn: null,
    });
    await openDraft({
      idDocumentSeries: null,
      idDocumentNumber: null,
      idDocumentIssuer: null,
      idDocumentIssuedOn: null,
    });
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    await next(user);
    expect(screen.getByText('Scrie seria cărții de identitate.')).toBeTruthy();
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'buletin.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(await screen.findByLabelText('Fotografia buletinului'), photo);
    expect(await screen.findByTestId('statement-id-photo-kept')).toBeTruthy();
    expect(vi.mocked(readPortalStatementId).mock.calls[0]![2]).toBe(photo);
    expect(screen.getByTestId<HTMLInputElement>('statement-id-series').value).toBe('ZZ');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('000321');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-issuer').value).toBe(
      'SPCLEP Cluj-Napoca'
    );
    expect(screen.getByTestId<HTMLInputElement>('statement-id-issued-on').value).toBe('2021-08-07');
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull();
    await user.clear(screen.getByTestId('statement-id-number'));
    await user.type(screen.getByTestId('statement-id-number'), '000322');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('000322');
  });

  it('reads no photo, which costs a credit, while the draft cannot be saved', async () => {
    const user = userEvent.setup();
    await openDraft();
    await user.click(screen.getByTestId('statement-confirm'));
    await atStep('identity');
    vi.mocked(savePortalStatementDraft).mockRejectedValue(new Error('offline'));
    await user.type(screen.getByTestId('statement-id-issuer'), 'A');
    await user.upload(
      await screen.findByLabelText('Fotografia buletinului'),
      new File([new Uint8Array([0xff, 0xd8, 0xff])], 'buletin.jpg', { type: 'image/jpeg' })
    );
    await waitFor(() =>
      expect(screen.getByTestId('statement-save-status').dataset.state).toBe('failed')
    );
    expect(readPortalStatementId).not.toHaveBeenCalled();
  });

  it('fills the electronic card number and keeps the CI series required for signing', async () => {
    const user = userEvent.setup();
    vi.mocked(readPortalStatementId).mockResolvedValueOnce({
      remainingReads: 4,
      documentType: 'ci',
      format: 'electronic',
      series: null,
      number: 'ZZ0000123',
      issuer: null,
      issuedOn: '2025-03-04',
      expiresOn: null,
    });
    await openDraft({ idDocumentSeries: 'ZZ', idDocumentIssuer: null });
    await user.click(screen.getByTestId('statement-confirm'));
    await user.upload(
      await screen.findByLabelText('Fotografia buletinului'),
      new File([new Uint8Array([0xff, 0xd8, 0xff])], 'buletin.jpg', { type: 'image/jpeg' })
    );
    await screen.findByTestId('statement-id-photo-kept');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-series').value).toBe('');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('ZZ0000123');
    await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
    await next(user);
    expect(screen.getByText('Scrie seria cărții de identitate.')).toBeTruthy();
    expect(screen.getByTestId('statement-form').dataset.step).toBe('identity');
  });

  it.each(['passport', 'residence_permit'])(
    'allows typing a %s without offering the camera',
    async (type) => {
      const user = userEvent.setup();
      mountPortal(signedIn(), path);
      await user.click(await screen.findByTestId('statement-notice-continue'));
      await user.click(await screen.findByTestId('statement-confirm'));
      await user.selectOptions(await screen.findByTestId('statement-id-type'), type);
      expect(screen.queryByLabelText('Fotografia buletinului')).toBeNull();
      await user.type(screen.getByTestId('statement-id-number'), '12345');
      expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('12345');
    }
  );

  it('shows a signed statement as done, without the form', async () => {
    mockQuery(useGetPortalStatement, {
      statement: statement({ state: 'signed', signedAt: '2026-11-15T09:00:00Z' }),
    });
    mountPortal(signedIn(), path);
    expect((await screen.findByTestId('statement-done')).textContent).toContain(
      '15 noiembrie 2026'
    );
    expect(screen.queryByTestId('statement-form')).toBeNull();
  });
});

const declaration = () =>
  statement({
    role: 'medical_declaration',
    event: {
      occurredAt: '2026-11-14T08:40:00Z',
      place: 'Depozit Cluj',
      involved: ['Mihăilescu Andrei'],
    },
    declarant: {
      lastName: 'Mihăilescu',
      firstName: 'Andrei',
      cnp: null,
      birthDate: null,
      birthPlace: null,
      homeAddress: null,
      profession: null,
      employer: 'Rapid Livrări S.R.L.',
      employedSince: null,
      jobTitle: 'șofer',
      workplace: 'Depozit Cluj',
    },
  });

describe('Declarația pentru certificatul medical', () => {
  it('says why it is asked, with no identity data, photo or AI read', async () => {
    mockQuery(useGetPortalStatement, { statement: declaration() });
    mountPortal(signedIn(), path);
    const notice = await screen.findByTestId('statement-privacy-notice');
    expect(notice.textContent).toContain('art. 134 din HG nr. 1425/2006');
    expect(notice.textContent).toContain('data, locul, modul și împrejurările');
    expect(notice.textContent).not.toMatch(/comisi|CNP|Gemini|actul de identitate/);
  });

  it('asks only for the confirmation and the account, in three steps', async () => {
    const user = userEvent.setup();
    serveStatement(declaration());
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    await atStep('data');
    expect(screen.getByTestId('focus-step').textContent).toBe('Pasul 1 din 3');
    expect(screen.queryByTestId('statement-missing-fields')).toBeNull();
    const declarant = screen.getByTestId('statement-declarant');
    expect(declarant.textContent).toContain('Mihăilescu Andrei');
    expect(declarant.textContent).toContain('Rapid Livrări S.R.L.');
    expect(declarant.textContent).toContain('șofer');
    await user.click(screen.getByTestId('statement-confirm'));

    await atStep('story');
    await next(user);
    expect(screen.getByText('Scrie ce s-a întâmplat.')).toBeTruthy();
    await user.type(screen.getByTestId('statement-text'), 'M-am lovit la mână la rampă, pe 14.11.');
    await next(user);

    await atStep('read');
    expect(screen.getByText(/Așa o primește angajatorul/)).toBeTruthy();
    expect(screen.getByTestId('statement-read-text').textContent).toBe(
      'M-am lovit la mână la rampă, pe 14.11.'
    );
    expect(screen.getByTestId('statement-read-facts').textContent).not.toMatch(
      /nu e cazul|Necompletat|CNP/
    );
    await user.click(screen.getByTestId('statement-change'));
    expect(screen.queryByTestId('statement-change-identity')).toBeNull();
    expect(screen.queryByTestId('statement-change-home')).toBeNull();
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    expect(savedDraft().declaredDetails.notApplicable).toEqual([]);
  });
});
