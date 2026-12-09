import '@/test/api-mock';

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPortalSigningSession,
  getPortalAccidentDocumentLink,
  type PortalStatementResponseStatement,
  readPortalStatementId,
  reportPortalStatementCorrection,
  savePortalStatementDraft,
  signPortalSigningSession,
  useGetPortalSigningAgreementState,
  useGetPortalStatement,
  useListPortalAccidentDocuments,
  useListPortalStatements,
} from '@/api/generated/api';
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
      involved: ['Andrei Mihăilescu'],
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

async function fillAndSign(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByTestId('statement-text'), 'Am văzut cum a alunecat pe rampă.');
  await user.type(screen.getByTestId('statement-parent-one'), 'Gheorghe');
  await user.click(screen.getByTestId('statement-absent-parentTwo'));
  await user.type(screen.getByTestId('statement-id-series'), 'CJ');
  await user.type(screen.getByTestId('statement-id-number'), '482913');
  await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
  await user.type(screen.getByTestId('statement-id-issued-on'), '2021-05-04');
  await user.selectOptions(screen.getByTestId('statement-birth-county'), 'Cluj');
  await user.selectOptions(screen.getByTestId('statement-domicile-county'), 'Cluj');
  await user.type(screen.getByTestId('statement-missing-cnp'), '2910622125784');
  await user.click(screen.getByTestId('statement-confirm'));
  await user.click(screen.getByTestId('statement-sign'));
}

describe('Acasă', () => {
  it('shows a requested statement above the signatures, with a way to write it', async () => {
    mockQuery(useListPortalStatements, {
      items: [
        {
          id: statementId,
          role: 'witness',
          state: 'requested',
          form: 'commission',
          occurredAt: '2026-11-14T08:40:00Z',
          requestedAt: '2026-11-15T07:00:00Z',
          requestedByName: 'Daniela Popescu',
          signedAt: null,
        },
      ],
    });
    mountPortal(signedIn());
    const panel = await screen.findByTestId('home-statements');
    expect(within(panel).getByTestId('home-statements-count').textContent).toBe('1');
    expect(panel.textContent).toContain('Evenimentul din 14.11.2026');
    expect(panel.textContent).toContain('Cerută de Daniela Popescu, comisia de cercetare');
    expect(within(panel).getByTestId('home-statement-write').getAttribute('href')).toBe(path);
  });

  it('omits „comisia de cercetare” on a minor accident statement', async () => {
    mockQuery(useListPortalStatements, {
      items: [
        {
          id: statementId,
          role: 'witness',
          state: 'requested',
          form: 'minor',
          occurredAt: '2026-11-14T08:40:00Z',
          requestedAt: '2026-11-15T07:00:00Z',
          requestedByName: 'Daniela Popescu',
          signedAt: null,
        },
      ],
    });
    mountPortal(signedIn());
    const panel = await screen.findByTestId('home-statements');
    expect(panel.textContent).toContain('Cerută de Daniela Popescu');
    expect(panel.textContent).not.toContain('comisia de cercetare');
  });

  it('shows nothing when no statement waits', async () => {
    mockQuery(useListPortalStatements, { items: [] });
    mountPortal(signedIn());
    await screen.findByTestId('home-todo');
    expect(screen.queryByTestId('home-statements')).toBeNull();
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
    expect(home.textContent).toBe('Înapoi la pagina principală');
    expect(screen.queryByTestId('statement-sign')).toBeNull();
  });

  it('goes straight to the form once a draft exists', async () => {
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, statementText: 'Început.' } }),
    });
    mountPortal(signedIn(), path);
    const text = await screen.findByTestId<HTMLTextAreaElement>('statement-text');
    expect(text.value).toBe('Început.');
  });

  it('shows the record read-only and asks only for what it lacks', async () => {
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, statementText: 'Început.' } }),
    });
    mountPortal(signedIn(), path);
    const declarant = await screen.findByTestId('statement-declarant');
    expect(declarant.textContent).toContain('Ioana Pătrașcu');
    expect(declarant.textContent).toContain('Turda, jud. Cluj');
    expect(within(declarant).getByTestId('statement-missing-cnp')).toBeTruthy();
    expect(within(declarant).queryByTestId('statement-missing-profession')).toBeNull();
    expect(screen.getByTestId('statement-birth-place').textContent).toBe('Turda, jud. Cluj');
  });

  it('splits the record’s one-line domicile into the boxes the statement prints', async () => {
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, statementText: 'Început.' } }),
    });
    mountPortal(signedIn(), path);
    const value = (testId: string) =>
      screen.getByTestId<HTMLInputElement | HTMLSelectElement>(testId).value;
    await screen.findByTestId('statement-domicile');
    expect(value('statement-domicile-locality')).toBe('Cluj-Napoca');
    expect(value('statement-domicile-street')).toBe('str. Horea');
    expect(value('statement-domicile-number')).toBe('41');
    expect(value('statement-domicile-apartment')).toBe('7');
    expect(value('statement-domicile-county')).toBe('');
  });

  it('asks for every annex 14 box, or for „nu e cazul” beside it', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({
        declarant: { ...statement().declarant, birthPlace: null, profession: null },
        draft: { ...emptyDraft, idDocumentType: 'passport', statementText: 'Început.' },
      }),
    });
    mountPortal(signedIn(), path);
    await user.type(await screen.findByTestId('statement-id-number'), '482913');
    await user.type(screen.getByTestId('statement-missing-cnp'), '2910622125784');
    await user.click(screen.getByTestId('statement-confirm'));
    await user.click(screen.getByTestId('statement-sign'));
    expect(screen.getAllByText('Completează sau bifează „nu e cazul”.')).toHaveLength(8);
    expect(createPortalSigningSession).not.toHaveBeenCalled();

    for (const field of [
      'parentOne',
      'parentTwo',
      'idIssuer',
      'idIssuedOn',
      'birthPlace',
      'birthCounty',
      'domicileCounty',
      'profession',
    ]) {
      await user.click(screen.getByTestId(`statement-absent-${field}`));
    }
    expect(screen.getByTestId<HTMLInputElement>('statement-parent-one').disabled).toBe(true);
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    const saved = vi.mocked(savePortalStatementDraft).mock.calls.at(-1)![2];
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

  it('requires the series, issuer and issue date on a CI and clears foreign-document omission flags', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({
        draft: {
          ...emptyDraft,
          idDocumentType: 'passport',
          idDocumentNumber: '482913',
          statementText: 'Început.',
          declaredDetails: {
            ...emptyDraft.declaredDetails,
            birthCounty: 'Cluj',
            domicile: {
              ...emptyDraft.declaredDetails.domicile,
              county: 'Cluj',
              locality: 'Turda',
              street: 'Aleea Apusului',
            },
            notApplicable: ['idIssuer', 'idIssuedOn', 'parentOne', 'parentTwo'],
          },
        },
      }),
    });
    mountPortal(signedIn(), path);
    await user.selectOptions(await screen.findByTestId('statement-id-type'), 'ci');
    expect(screen.queryByTestId('statement-absent-idIssuer')).toBeNull();
    expect(screen.queryByTestId('statement-absent-idIssuedOn')).toBeNull();
    await user.click(screen.getByTestId('statement-confirm'));
    await user.click(screen.getByTestId('statement-sign'));
    expect(screen.getByText('Scrie seria cărții de identitate.')).toBeTruthy();
    expect(screen.getAllByText('Completează această rubrică.')).toHaveLength(2);
    expect(createPortalSigningSession).not.toHaveBeenCalled();

    await user.type(screen.getByTestId('statement-id-series'), 'CJ');
    await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
    await user.type(screen.getByTestId('statement-id-issued-on'), '2021-05-04');
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    expect(vi.mocked(savePortalStatementDraft).mock.calls.at(-1)![2]).toMatchObject({
      idDocumentSeries: 'CJ',
      idDocumentIssuer: 'SPCLEP Turda',
      idDocumentIssuedOn: '2021-05-04',
      declaredDetails: { notApplicable: ['parentOne', 'parentTwo'] },
    });
  });

  it('refuses to sign before the text, the ID number and the confirmation are there', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, parentOneFirstName: 'Gheorghe' } }),
    });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-sign'));
    expect(screen.getByTestId('statement-problems')).toBeTruthy();
    expect(screen.getByText('Scrie ce s-a întâmplat.')).toBeTruthy();
    expect(screen.getByText('Scrie numărul actului de identitate.')).toBeTruthy();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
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
    await fillAndSign(user);

    await screen.findByTestId('signing-code');
    const saved = vi.mocked(savePortalStatementDraft).mock.calls.at(-1)![2];
    expect(saved).toMatchObject({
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
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    await fillAndSign(user);
    await user.type(await screen.findByTestId('signing-code'), '123456');
    await user.click(screen.getByTestId('signing-sign'));
    expect((await screen.findByTestId('signing-refused')).textContent).toContain(
      'a fost semnată sau anulată'
    );
  });

  it('tells a declarant who cannot get a code to give the statement on paper', async () => {
    mockQuery(useGetPortalStatement, {
      statement: statement({
        draft: { ...emptyDraft, statementText: 'Început.' },
        signing: { channel: 'sms', addressHint: null, blocked: 'sms_on_trial' },
      }),
    });
    mountPortal(signedIn(), path);
    const notice = await screen.findByTestId('statement-blocked');
    expect(notice.dataset.reason).toBe('sms_on_trial');
    expect(notice.textContent).toContain('pe hârtie');
    expect(screen.queryByTestId('statement-sign')).toBeNull();
  });

  it('reports a correction without changing the data', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, statementText: 'Început.' } }),
    });
    vi.mocked(reportPortalStatementCorrection).mockResolvedValueOnce({
      statement: statement({
        draft: { ...emptyDraft, statementText: 'Început.' },
        correctionReportedAt: '2026-11-15T09:00:00Z',
      }),
    });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-correction'));
    await user.type(screen.getByTestId('statement-correction-note'), 'Domiciliul s-a schimbat.');
    await user.click(screen.getByTestId('statement-correction-send'));
    expect(vi.mocked(reportPortalStatementCorrection).mock.calls[0]![2]).toEqual({
      note: 'Domiciliul s-a schimbat.',
    });
    expect(await screen.findByTestId('statement-correction-reported')).toBeTruthy();
  });

  it('fills editable identity fields from a photo kept with the statement', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({ draft: { ...emptyDraft, statementText: 'Început.' } }),
    });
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
    mountPortal(signedIn(), path);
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
    await user.clear(screen.getByTestId('statement-id-number'));
    await user.type(screen.getByTestId('statement-id-number'), '000322');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('000322');
  });

  it('fills the electronic card number and keeps the CI series required for signing', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, {
      statement: statement({
        draft: {
          ...emptyDraft,
          statementText: 'Început.',
          parentOneFirstName: 'Gheorghe',
          idDocumentSeries: 'ZZ',
          declaredDetails: {
            ...emptyDraft.declaredDetails,
            birthCounty: 'Cluj',
            notApplicable: ['parentTwo'],
          },
        },
      }),
    });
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
    mountPortal(signedIn(), path);
    await user.upload(
      await screen.findByLabelText('Fotografia buletinului'),
      new File([new Uint8Array([0xff, 0xd8, 0xff])], 'buletin.jpg', { type: 'image/jpeg' })
    );
    await screen.findByTestId('statement-id-photo-kept');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-series').value).toBe('');
    expect(screen.getByTestId<HTMLInputElement>('statement-id-number').value).toBe('ZZ0000123');
    await user.type(screen.getByTestId('statement-id-issuer'), 'SPCLEP Turda');
    await user.selectOptions(screen.getByTestId('statement-domicile-county'), 'Cluj');
    await user.type(screen.getByTestId('statement-missing-cnp'), '2910622125784');
    await user.click(screen.getByTestId('statement-confirm'));
    await user.click(screen.getByTestId('statement-sign'));

    expect(screen.getByText('Scrie seria cărții de identitate.')).toBeTruthy();
    expect(createPortalSigningSession).not.toHaveBeenCalled();
  });

  it.each(['passport', 'residence_permit'])(
    'allows typing a %s without offering the camera',
    async (type) => {
      const user = userEvent.setup();
      mountPortal(signedIn(), path);
      await user.click(await screen.findByTestId('statement-notice-continue'));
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
    expect((await screen.findByTestId('statement-done')).textContent).toContain('15.11.2026');
    expect(screen.queryByTestId('statement-form')).toBeNull();
  });
});

const declaration = () =>
  statement({
    role: 'medical_declaration',
    event: {
      occurredAt: '2026-11-14T08:40:00Z',
      place: 'Depozit Cluj',
      involved: ['Andrei Mihăilescu'],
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

  it('asks only for the account and the confirmation before signing', async () => {
    const user = userEvent.setup();
    mockQuery(useGetPortalStatement, { statement: declaration() });
    mountPortal(signedIn(), path);
    await user.click(await screen.findByTestId('statement-notice-continue'));
    await screen.findByTestId('statement-form');
    for (const absent of [
      'statement-id-block',
      'statement-birth',
      'statement-domicile',
      'statement-parent-one',
      'statement-missing-fields',
    ]) {
      expect(screen.queryByTestId(absent)).toBeNull();
    }
    const declarant = screen.getByTestId('statement-declarant');
    expect(declarant.textContent).toContain('Andrei Mihăilescu');
    expect(declarant.textContent).toContain('Rapid Livrări S.R.L.');
    expect(declarant.textContent).toContain('șofer');

    await user.click(screen.getByTestId('statement-sign'));
    expect(screen.getByTestId('statement-problems')).toBeTruthy();
    await user.type(screen.getByTestId('statement-text'), 'M-am lovit la mână la rampă, pe 14.11.');
    await user.click(screen.getByTestId('statement-confirm'));
    await user.click(screen.getByTestId('statement-sign'));
    await screen.findByTestId('signing-code');
    expect(createPortalSigningSession).toHaveBeenCalled();
  });

  it('names the certificate, not the commission, on the home panel', async () => {
    mockQuery(useListPortalStatements, {
      items: [
        {
          id: statementId,
          role: 'medical_declaration',
          state: 'requested',
          form: 'commission',
          occurredAt: '2026-11-14T08:40:00Z',
          requestedAt: '2026-11-15T07:00:00Z',
          requestedByName: 'Daniela Popescu',
          signedAt: null,
        },
      ],
    });
    mountPortal(signedIn());
    const panel = await screen.findByTestId('home-statements');
    expect(panel.textContent).toContain('Cerută de Daniela Popescu, pentru certificatul medical');
    expect(panel.textContent).not.toContain('comisia');
  });
});

describe('Documentele de la accidente', () => {
  const caseId = '6f0c3e43-0c1b-4f4b-8a1e-0000000005f1';
  const fiamId = '6f0c3e43-0c1b-4f4b-8a1e-0000000005f2';

  it('lists the worker’s own documents per event, each on a real download link', async () => {
    mockQuery(useListPortalAccidentDocuments, {
      items: [
        {
          caseId,
          occurredAt: '2026-11-14T08:40:00Z',
          documents: [
            { kind: 'statement', id: statementId },
            { kind: 'fiam', id: fiamId },
          ],
        },
      ],
    });
    vi.mocked(getPortalAccidentDocumentLink).mockImplementation(async (_participant, id) => ({
      url: `https://files.example.test/signed/${id}`,
      fileName: id === fiamId ? 'FIAM - evenimentul din 14.11.2026.pdf' : 'Declarația ta.pdf',
      expiresInSeconds: 600,
    }));
    mountPortal(signedIn());
    const section = await screen.findByTestId('home-accident-documents');
    expect(within(section).getByTestId('home-accident-case').textContent).toContain(
      'Evenimentul din 14.11.2026'
    );
    const rows = within(section).getAllByTestId('home-accident-document');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Declarația ta'),
      expect.stringContaining('Formularul de înregistrare (FIAM)'),
    ]);
    const fiamLink = () => within(rows[1]!).getByTestId('home-accident-document-download');
    await waitFor(() => expect(fiamLink().getAttribute('href')).toContain('/files/download?'));
    const address = new URL(fiamLink().getAttribute('href')!);
    expect(address.searchParams.get('source')).toBe(`https://files.example.test/signed/${fiamId}`);
    expect(address.searchParams.get('name')).toBe('FIAM - evenimentul din 14.11.2026.pdf');
    expect(address.searchParams.get('disposition')).toBe('attachment');
  });

  it('shows no section when there is nothing to give', async () => {
    mockQuery(useListPortalAccidentDocuments, { items: [] });
    mountPortal(signedIn());
    await screen.findByTestId('home-todo');
    expect(screen.queryByTestId('home-accident-documents')).toBeNull();
  });
});
