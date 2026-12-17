import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FireEquipmentListResponse,
  FireInstallationListResponse,
  ImportListResponse,
} from '@/api/generated/api';
import { impersonationRefusedMessage } from '@/features/impersonation/refusal';
import { fetchMock, installFetchMock, mockApi as mockRoutes, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientRecord, meRecord, organizationId, pageOf } from '@/test/records';

const leadId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const documentId = '5d0f1a9e-2a6b-4c3d-8e7f-1a2b3c4d5e6f';
const lead = clientRecord({
  id: leadId,
  legalName: 'VELOCITA URBANA SRL',
  cui: '41760933',
  vatPayer: false,
  caenCode: '5630',
  tradeRegisterNumber: 'J40/13726/2019',
  countyCode: 'B',
  locality: 'București',
  addressLine: 'Calea Victoriei 122A',
  legalRepresentativeName: null,
  declaredEmployeeCount: 6,
  stage: 'lead',
});
const saved = {
  contractNumber: 52,
  contractDate: '2026-09-21',
  startDate: '2026-10-01',
  durationMonths: 12,
  renewsAutomatically: true,
  endDate: '2027-09-30',
};
const revision = (overrides: Record<string, unknown> = {}) => ({
  id: '9b2e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d',
  revision: 1,
  status: 'draft',
  issueDate: null,
  dataChanged: false,
  editedAt: null,
  issuedAt: null,
  hasPdf: false,
  hasSignedCopy: false,
  receivedCopy: null,
  annexes: [] as unknown[],
  createdAt: '2026-09-21T10:00:00+00:00',
  ...overrides,
});
const contractDocument = (overrides: Record<string, unknown> = {}) => ({
  id: documentId,
  clientId: leadId,
  typeKey: 'service_contract',
  title: 'Contract de prestări servicii',
  decisionNumber: null,
  editable: true,
  draft: revision(),
  issued: null,
  ...overrides,
});
const state = (overrides: Record<string, unknown> = {}) => ({
  contract: saved,
  suggestedNumber: null,
  clientRepresentative: { name: 'Adnana POPA', role: 'Administrator' },
  readiness: { ready: true, missing: [] as string[] },
  document: null as ReturnType<typeof contractDocument> | null,
  lastSend: null as { sentTo: string; sentAt: string; revision: number } | null,
  draftOutdated: false,
  ...overrides,
});

const details = (overrides: Record<string, unknown> = {}) => ({
  legalRepresentativeName: 'Adnana POPA' as string | null,
  legalRepresentativeRole: 'Administrator' as string | null,
  periodicTrainingMinutes: null,
  administrativeTrainingIntervalMonths: null,
  administrativeTrainingNotApplicable: false,
  workerTrainingIntervalMonths: null,
  workerTrainingNotApplicable: false,
  trainingFirstMonth: null,
  trainingDayFrom: null,
  trainingDayTo: null,
  ...overrides,
});

type Route = (init: RequestInit | undefined) => Response | Promise<Response>;

function mockApi(
  routes: Partial<
    Record<
      | 'get'
      | 'save'
      | 'generate'
      | 'issue'
      | 'send'
      | 'attach'
      | 'confirm'
      | 'promote'
      | 'details'
      | 'download',
      Route
    >
  > & {
    role?: 'owner' | 'specialist';
    client?: Record<string, unknown>;
    offers?: boolean;
  } = {}
) {
  const me = meRecord({
    profile: {
      fullName: 'Ana Ionescu',
      professionalTitle: null,
      termsVersion: null,
      termsAcceptedAt: null,
    },
    membership: {
      organization: { id: organizationId, name: 'Safety' },
      role: routes.role ?? 'owner',
    },
    features: { offers: routes.offers ?? true, radar: false },
  });
  mockRoutes(
    (init, { pathname, search }) => {
      const method = init?.method ?? 'GET';
      if (pathname === `/clients/${leadId}`)
        return Response.json({ client: routes.client ?? lead });
      if (pathname === `/clients/${leadId}/fire-equipment`) {
        return Response.json({ items: [] } satisfies FireEquipmentListResponse);
      }
      if (pathname === `/clients/${leadId}/fire-installations`) {
        return Response.json({ items: [] } satisfies FireInstallationListResponse);
      }
      if (`${pathname}${search}` === `/imports?clientId=${leadId}&kind=client&status=confirmed`) {
        return Response.json({ items: [] } satisfies ImportListResponse);
      }
      if (pathname === `/clients/${leadId}/owner-notes`) {
        return Response.json({ notes: { body: '', updatedAt: null } });
      }
      if (pathname === `/clients/${leadId}/service-contract/generate`) {
        return routes.generate?.(init) ?? Response.json(state({ document: contractDocument() }));
      }
      if (pathname === `/clients/${leadId}/service-contract/send`) {
        return routes.send?.(init) ?? Response.json(state());
      }
      if (pathname === `/clients/${leadId}/service-contract`) {
        return method === 'PUT'
          ? (routes.save?.(init) ?? Response.json(state()))
          : (routes.get?.(init) ?? Response.json(state()));
      }
      if (pathname === `/documents/${documentId}/signed-copy/confirm`) {
        return routes.confirm?.(init) ?? Response.json({ document: contractDocument() });
      }
      if (pathname === `/documents/${documentId}/signed-copy`) {
        return method === 'DELETE'
          ? new Response(null, { status: 204 })
          : (routes.attach?.(init) ?? Response.json({ document: contractDocument() }));
      }
      if (pathname === `/clients/${leadId}/promote`) {
        return routes.promote?.(init) ?? Response.json({ client: lead });
      }
      if (pathname === `/documents/${documentId}/issue`) {
        return routes.issue?.(init) ?? Response.json({ document: contractDocument() });
      }
      if (pathname.endsWith('/download')) {
        if (routes.download) return routes.download(init);
        return Response.json({
          url: 'https://files.example.test/signed',
          fileName: 'Contract.docx',
          expiresInSeconds: 60,
        });
      }
      if (pathname === '/signed') return new Response(new Uint8Array([80, 75, 3, 4]));
      if (pathname === `/documents/${documentId}/print`) {
        return new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } });
      }
      if (pathname === '/clients') return Response.json(pageOf([]));
      if (pathname === `/clients/${leadId}/document-details`) {
        return routes.details?.(init) ?? Response.json({ documentDetails: details() });
      }
      if (pathname === `/clients/${leadId}/workplaces`) return Response.json({ items: [] });
      if (pathname === `/clients/${leadId}/files`) return Response.json({ items: [] });
    },
    { me }
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

installFetchMock();

const mount = (path = `/oferte/${leadId}`) => mountApp(authFixture(makeSession()).client, path);

describe('the service contract of a lead', () => {
  it('starts from the suggested number and asks for the details before anything else', async () => {
    mockApi({
      get: () =>
        Response.json(
          state({
            contract: null,
            suggestedNumber: 52,
            clientRepresentative: { name: null, role: null },
            readiness: { ready: false, missing: ['contract.details'] },
          })
        ),
      save: (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({
          contractNumber: 52,
          contractDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          startDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          durationMonths: 24,
          renewsAutomatically: true,
          clientRepresentativeName: 'Adnana POPA',
        });
        return Response.json(state());
      },
    });
    mount();
    const user = userEvent.setup();
    const form = await screen.findByTestId('service-contract-form');
    expect((within(form).getByTestId('contract-contractNumber') as HTMLInputElement).value).toBe(
      '52'
    );
    expect(within(form).getByText(/^Propus după ultimul contract/)).toBeTruthy();
    expect(screen.getByTestId('contract-generate')).toHaveProperty('disabled', true);
    expect(screen.queryByTestId('contract-missing')).toBeNull();

    const months = within(form).getByTestId('contract-durationMonths');
    await user.clear(months);
    await user.type(months, '24');
    await user.type(within(form).getByTestId('contract-clientRepresentativeName'), 'Adnana POPA');
    await user.click(within(form).getByTestId('contract-save'));
    expect(await screen.findByText('Detaliile contractului au fost salvate.')).toBeTruthy();
    expect(requestsTo(`/clients/${leadId}/service-contract`, 'PUT')).toHaveLength(1);
    expect(await screen.findByTestId('contract-end')).toBeTruthy();
  });

  it('says what is missing, by where it is filled in', async () => {
    mockApi({
      get: () =>
        Response.json(
          state({
            readiness: {
              ready: false,
              missing: [
                'provider.bankAccount',
                'provider.authorizationCertificate',
                'client.address',
                'client.representativeRole',
              ],
            },
          })
        ),
    });
    mount();
    const missing = await screen.findByTestId('contract-missing');
    expect(missing.textContent).toContain('4 date de completat');
    expect(
      within(missing)
        .getAllByTestId('contract-missing-place')
        .map((place) => within(place).getByRole('heading').textContent)
    ).toEqual(['Datele organizației tale', 'Abilitările organizației', 'VELOCITA URBANA SRL']);
    expect(
      within(missing)
        .getAllByTestId('contract-missing-row')
        .map((row) => row.getAttribute('href'))
    ).toEqual([
      '/organizatie/date-firma?focus=bank-account',
      '/organizatie/abilitari?focus=certificate',
      `/oferte/${leadId}?focus=company-address`,
      `/oferte/${leadId}?focus=contract-representative-role`,
    ]);
    expect(screen.getByTestId('contract-generate')).toHaveProperty('disabled', true);
  });

  it("opens the lead's own cards from its rows, at the field", async () => {
    mockApi({
      get: () =>
        Response.json(
          state({
            readiness: { ready: false, missing: ['client.address', 'client.representativeRole'] },
          })
        ),
      client: { ...lead, countyCode: null },
    });
    const runtime = mount();
    const user = userEvent.setup();
    const rows = await screen.findAllByTestId('contract-missing-row');

    await user.click(rows[0]!);
    await waitFor(() => expect(document.activeElement?.id).toBe('countyCode'));
    expect(screen.getByTestId('company-form')).toBeTruthy();
    await waitFor(() => expect(runtime.router.state.location.search).toEqual({}));
    const asked = requestsTo(`/clients/${leadId}/service-contract`, 'GET').length;
    await user.type(screen.getByTestId('client-address'), ' bis');
    await user.click(screen.getByTestId('company-save'));
    await waitFor(() =>
      expect(requestsTo(`/clients/${leadId}/service-contract`, 'GET').length).toBeGreaterThan(asked)
    );
    expect(await screen.findByText('Datele firmei au fost salvate.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Înapoi la contract' })).toBeNull();

    await user.click(screen.getAllByTestId('contract-missing-row')[1]!);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('contract-clientRepresentativeRole'))
    );
  });

  it('asks again what is missing on coming back, without showing the old list meanwhile', async () => {
    let gets = 0;
    mockApi({
      get: () =>
        Response.json(
          gets++ === 0
            ? state({ readiness: { ready: false, missing: ['provider.bankAccount'] } })
            : state()
        ),
    });
    const runtime = mount();
    await screen.findByTestId('contract-missing');

    const answer = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    fetchMock.mockImplementation(async (input, init) => {
      if (new URL(String(input)).pathname === `/clients/${leadId}/service-contract`) await held;
      return answer(input, init);
    });
    await runtime.router.navigate({ to: '/clienti' });
    await screen.findByTestId('clients-page');
    runtime.router.history.back();

    const generate = await screen.findByTestId('contract-generate');
    await waitFor(() => expect(gets).toBe(1));
    expect(screen.queryByTestId('contract-missing')).toBeNull();
    expect(generate).toHaveProperty('disabled', true);
    release();
    await waitFor(() =>
      expect(screen.getByTestId('contract-generate')).toHaveProperty('disabled', false)
    );
    expect(screen.queryByTestId('contract-missing')).toBeNull();
  });

  it('generates the contract and offers it in the editor', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();
    expect((await screen.findByTestId('contract-none')).textContent).toContain('nu a fost generat');
    await user.click(screen.getByTestId('contract-generate'));
    expect(await screen.findByText('Contractul a fost generat.')).toBeTruthy();
    expect((await screen.findByTestId('contract-draft')).textContent).toBe('Ciornă · rev. 1');
    expect(screen.getByTestId('contract-open').getAttribute('href')).toBe(
      `/oferte/${leadId}/contract`
    );
    await user.click(screen.getByTestId('contract-draft-actions'));
    expect((await screen.findByTestId('contract-generate')).textContent).toContain(
      'Generează din nou'
    );
  });

  it('prints the draft through a PDF made of its file, and the issued contract from its own', async () => {
    const issuedId = '2c3e4c1a-3d5f-4a6b-8c7d-0e9f8a7b6c5d';
    mockApi({
      get: () =>
        Response.json(
          state({
            document: contractDocument({
              issued: revision({
                id: issuedId,
                status: 'issued',
                issuedAt: '2026-09-21T11:00:00+00:00',
                hasPdf: true,
              }),
            }),
          })
        ),
    });
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:printed', revokeObjectURL: () => {} })
    );
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('contract-draft-actions'));
    await user.click(await screen.findByTestId('contract-print-draft'));
    await waitFor(() =>
      expect(requestsTo(`/documents/${documentId}/print`, 'POST')).toHaveLength(1)
    );
    expect(await screen.findByTestId('print-frame')).toBeTruthy();

    await user.click(screen.getByTestId('contract-issued-actions'));
    await user.click(await screen.findByTestId('contract-print-issued'));
    const issuedDownload = `/documents/${documentId}/revisions/${issuedId}/download`;
    await waitFor(() => expect(screen.getAllByTestId('print-frame')).toHaveLength(1));
    const formats = (requestsTo(issuedDownload, 'GET') as [string][]).map((call) =>
      new URL(String(call[0])).searchParams.get('format')
    );
    expect(formats).toContain('pdf');
    expect(requestsTo(`/documents/${documentId}/print`, 'POST')).toHaveLength(1);
  });

  it('asks before generating over a draft, and marks one that the details have left behind', async () => {
    mockApi({
      get: () =>
        Response.json(
          state({
            document: contractDocument({
              draft: revision({ editedAt: '2026-09-21T11:00:00+00:00' }),
            }),
            draftOutdated: true,
          })
        ),
    });
    mount();
    const user = userEvent.setup();
    expect(await screen.findByTestId('contract-outdated')).toBeTruthy();
    expect(screen.getByTestId('contract-edited')).toBeTruthy();
    await user.click(screen.getByTestId('contract-draft-actions'));
    await user.click(await screen.findByTestId('contract-generate'));
    expect((await screen.findByTestId('contract-action-dialog')).textContent).toContain(
      'Prețurile și celelalte modificări făcute de mână în ea se pierd'
    );
    expect(requestsTo(`/clients/${leadId}/service-contract/generate`, 'POST')).toHaveLength(0);
    await user.click(screen.getByTestId('contract-action-confirm'));
    await waitFor(() =>
      expect(requestsTo(`/clients/${leadId}/service-contract/generate`, 'POST')).toHaveLength(1)
    );
  });

  it('asks again before issuing a contract whose prices are still to be written', async () => {
    let asked = 0;
    mockApi({
      get: () => Response.json(state({ document: contractDocument() })),
      issue: (init) => {
        asked += 1;
        return JSON.parse(String(init?.body)).acceptUnfilled
          ? Response.json({ document: contractDocument() })
          : Response.json(
              { error: 'conflict', message: 'unfilled', reason: 'unfilled_text' },
              { status: 409 }
            );
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-issue'));
    await user.click(await screen.findByTestId('contract-action-confirm'));
    expect(
      (await screen.findByText('Contractul mai are text de completat')).textContent
    ).toBeTruthy();
    expect(screen.getByTestId('contract-action-dialog').textContent).toContain('prețurile');
    await user.click(screen.getByTestId('contract-action-confirm'));
    expect(await screen.findByText('Contractul a fost emis.')).toBeTruthy();
    expect(asked).toBe(2);
  });

  it('says so when another contract of the year has the number', async () => {
    mockApi({
      save: () =>
        Response.json(
          { error: 'conflict', message: 'taken', reason: 'contract_number_taken' },
          { status: 409 }
        ),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-details-edit'));
    const number = screen.getByTestId('contract-contractNumber');
    await user.clear(number);
    await user.type(number, '51');
    await user.click(screen.getByTestId('contract-save'));
    expect((await screen.findByTestId('contract-contractNumber-error')).textContent).toContain(
      'același an'
    );
  });

  it('describes an emptied date by its message', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-details-edit'));
    await user.clear(screen.getByTestId('contract-contractDate'));
    await user.clear(screen.getByTestId('contract-startDate'));
    await user.click(screen.getByTestId('contract-save'));

    for (const [name, message] of [
      ['contractDate', 'Alege data contractului.'],
      ['startDate', 'Alege data de la care începe contractul.'],
    ]) {
      const error = await screen.findByTestId(`contract-${name}-error`);
      expect(error.textContent).toBe(message);
      expect(screen.getByTestId(`contract-${name}`).getAttribute('aria-describedby')).toBe(
        error.id
      );
    }
    expect(requestsTo(`/clients/${leadId}/service-contract`, 'PUT')).toHaveLength(0);
  });

  it('shows saved details as a summary, and the form again on "Modifică"', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    const summary = await screen.findByTestId('contract-details-summary');
    expect(summary.textContent).toContain('Nr. 52 din 21.09.2026');
    expect(screen.queryByTestId('service-contract-form')).toBeNull();

    await user.click(screen.getByTestId('contract-details-edit'));
    expect(screen.getByTestId('service-contract-form')).toBeTruthy();
    expect(screen.queryByTestId('contract-details-summary')).toBeNull();

    await user.click(screen.getByTestId('contract-details-cancel'));
    expect(screen.getByTestId('contract-details-summary')).toBeTruthy();
  });

  it('puts the focus back on "Modifică" when the edit is given up', async () => {
    mockApi();
    mount();
    const user = userEvent.setup();

    await user.click(await screen.findByTestId('contract-details-edit'));
    await user.click(screen.getByTestId('contract-details-cancel'));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('contract-details-edit'))
    );
  });

  it('opens the saved details at the field a missing-data row points to', async () => {
    mockApi();
    mount(`/oferte/${leadId}?focus=contract-representative-name`);

    await waitFor(() =>
      expect(document.activeElement?.id).toBe('contract-clientRepresentativeName')
    );
    expect(screen.getByTestId('service-contract-form')).toBeTruthy();
  });

  it('shows a contract left without any revision as not generated, and does not break', async () => {
    mockApi({
      get: () =>
        Response.json(state({ document: contractDocument({ draft: null, issued: null }) })),
    });
    mount();
    expect(await screen.findByTestId('contract-none')).toBeTruthy();
    expect(screen.queryByTestId('contract-open')).toBeNull();
    expect(screen.getByTestId('contract-generate').textContent).toContain('Generează contractul');
  });

  it('says where the prices go before the contract is generated and while it is a draft', async () => {
    mockApi();
    mount();
    const notice = await screen.findByTestId('contract-prices-notice');
    expect(notice.textContent).toContain('DE COMPLETAT');
    expect(notice.textContent).toMatch(/locuri de completat/i);
  });
});

describe('sending the contract', () => {
  const issued = (hasPdf = true) =>
    contractDocument({
      draft: null,
      issued: revision({ status: 'issued', issuedAt: '2026-09-21T11:00:00+00:00', hasPdf }),
    });

  it('goes to the contact, with a note, and then says when and where it went', async () => {
    const sent = state({
      document: issued(),
      lastSend: {
        sentTo: 'andrei@velocita.example',
        sentAt: '2026-09-21T12:00:00+00:00',
        revision: 1,
      },
    });
    mockApi({
      client: { ...lead, contactEmail: 'andrei@velocita.example' },
      get: () => Response.json(state({ document: issued() })),
      send: (init) => {
        expect(JSON.parse(String(init?.body))).toEqual({
          to: 'andrei@velocita.example',
          note: 'Cum am vorbit.',
        });
        return Response.json(sent);
      },
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-send'));
    const dialog = await screen.findByTestId('send-contract-dialog');
    expect(dialog.textContent).toContain('în numele tău');
    expect((within(dialog).getByTestId('send-contract-to') as HTMLInputElement).value).toBe(
      'andrei@velocita.example'
    );
    await user.type(within(dialog).getByTestId('send-contract-note'), 'Cum am vorbit.');
    await user.click(within(dialog).getByTestId('send-contract-confirm'));

    expect(
      await screen.findByText('Contractul a fost trimis la andrei@velocita.example.')
    ).toBeTruthy();
    expect((await screen.findByTestId('contract-last-send')).textContent).toContain(
      'Revizia 1 a fost trimisă la andrei@velocita.example pe 21.09.2026.'
    );
    expect(screen.getByTestId('contract-sent')).toBeTruthy();
    expect(screen.getByTestId('contract-send').textContent).toContain('Trimite din nou');
  });

  it('asks for an address when the lead has no contact, and says when the email did not leave', async () => {
    mockApi({
      get: () => Response.json(state({ document: issued() })),
      send: () => Response.json({ error: 'service_unavailable', message: 'down' }, { status: 503 }),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-send'));
    await user.click(await screen.findByTestId('send-contract-confirm'));
    expect((await screen.findByTestId('send-to-error')).textContent).toContain('Introdu adresa');
    await user.type(screen.getByTestId('send-contract-to'), 'andrei@velocita.example');
    await user.click(screen.getByTestId('send-contract-confirm'));
    expect((await screen.findByTestId('send-contract-error')).textContent).toContain(
      'nu a putut fi trimis acum'
    );
    expect(screen.getByTestId('send-contract-dialog')).toBeTruthy();
  });

  it('says once that it is not sent while acting as a member', async () => {
    mockApi({
      get: () => Response.json(state({ document: issued() })),
      send: () =>
        Response.json(
          { error: 'forbidden', message: 'Forbidden.', reason: 'impersonation_refused' },
          { status: 403 }
        ),
    });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('contract-send'));
    await user.type(screen.getByTestId('send-contract-to'), 'andrei@velocita.example');
    await user.click(screen.getByTestId('send-contract-confirm'));
    expect((await screen.findByTestId('send-contract-error')).textContent).toBe(
      impersonationRefusedMessage
    );
    expect(screen.getAllByText(impersonationRefusedMessage)).toHaveLength(1);
  });

  it('is not offered for a draft, and says why for an issued contract without a PDF', async () => {
    mockApi({ get: () => Response.json(state({ document: contractDocument() })) });
    mount();
    await screen.findByTestId('contract-draft');
    expect(screen.queryByTestId('contract-send')).toBeNull();
  });

  it('says why an issued contract without a PDF is not sent from here', async () => {
    mockApi({ get: () => Response.json(state({ document: issued(false) })) });
    mount();
    const button = await screen.findByTestId('contract-send');
    expect(button).toHaveProperty('disabled', true);
    expect(button.getAttribute('title')).toContain('nu are PDF');
  });
});

describe('the signed copy', () => {
  const issued = (hasSignedCopy: boolean) =>
    contractDocument({
      draft: null,
      issued: revision({
        status: 'issued',
        issuedAt: '2026-09-21T11:00:00+00:00',
        hasPdf: true,
        hasSignedCopy,
      }),
    });

  it('is attached as a PDF to the issued contract, and then offered back', async () => {
    let signed = false;
    mockApi({
      get: () => Response.json(state({ document: issued(signed) })),
      attach: (init) => {
        expect(init?.body).toBeInstanceOf(File);
        signed = true;
        return Response.json({ document: issued(true) });
      },
    });
    mount();
    const user = userEvent.setup();
    const row = await screen.findByTestId('contract-signed-copy');
    expect(row.textContent).toContain('Când contractul se întoarce semnat');
    await user.upload(
      screen.getByTestId('contract-signed-input'),
      new File(['%PDF-1.7'], 'contract semnat.pdf', { type: 'application/pdf' })
    );
    expect(await screen.findByText('Exemplarul semnat a fost atașat.')).toBeTruthy();
    expect(await screen.findByTestId('contract-signed')).toBeTruthy();
    expect(screen.getByTestId('contract-signed-copy').textContent).toContain(
      'Exemplarul semnat este atașat reviziei 1.'
    );
    await waitFor(() =>
      expect(screen.getByTestId('contract-signed-open').getAttribute('href')).toContain(
        '/files/download?'
      )
    );
    const open = screen.getByTestId('contract-signed-open');
    const address = new URL(open.getAttribute('href')!);
    expect(address.searchParams.get('disposition')).toBe('inline');
    expect(open.getAttribute('target')).toBe('_blank');
    await user.click(screen.getByTestId('contract-signed-actions'));
    expect(await screen.findByTestId('contract-signed-replace')).toBeTruthy();
  });

  it('refreshes the download after replacing a signed PDF on the same revision', async () => {
    let source = 'first';
    let finishRefresh!: () => void;
    const refreshed = new Promise<void>((resolve) => {
      finishRefresh = resolve;
    });
    mockApi({
      get: async () => {
        if (source === 'second') await refreshed;
        return Response.json(state({ document: issued(true) }));
      },
      attach: () => {
        source = 'second';
        return Response.json({ document: issued(true) });
      },
      download: () =>
        Response.json({
          url: `https://files.example.test/${source}`,
          fileName: 'Contract.pdf',
          expiresInSeconds: 600,
        }),
    });
    mount();
    const user = userEvent.setup();
    const href = () => screen.getByTestId('contract-signed-open').getAttribute('href');
    await waitFor(() => expect(href()).toContain('first'));
    await user.upload(
      screen.getByTestId('contract-signed-input'),
      new File(['%PDF-1.7 replacement'], 'contract.pdf', { type: 'application/pdf' })
    );
    await waitFor(() =>
      expect(requestsTo(`/clients/${leadId}/service-contract`, 'GET')).toHaveLength(2)
    );
    await waitFor(() => expect(href()).toBeNull());
    finishRefresh();
    expect(await screen.findByText('Exemplarul semnat a fost atașat.')).toBeTruthy();
    await waitFor(() => expect(href()).toContain('second'));
  });

  it('says what a refused file is, and asks before removing a copy', async () => {
    mockApi({
      get: () => Response.json(state({ document: issued(true) })),
      attach: () =>
        Response.json({ error: 'validation_error', message: 'not a pdf' }, { status: 400 }),
    });
    mount();
    const user = userEvent.setup();
    await screen.findByTestId('contract-signed');
    await user.upload(
      screen.getByTestId('contract-signed-input'),
      new File(['x'], 'poza.pdf', { type: 'application/pdf' })
    );
    expect((await screen.findByTestId('contract-error')).textContent).toContain(
      'trebuie să fie un PDF'
    );
    await user.click(screen.getByTestId('contract-signed-actions'));
    await user.click(await screen.findByTestId('contract-signed-remove'));
    expect((await screen.findByTestId('contract-action-dialog')).textContent).toContain(
      'Contractul emis rămâne neschimbat'
    );
    await user.click(screen.getByTestId('contract-action-confirm'));
    expect(await screen.findByText('Exemplarul semnat a fost eliminat.')).toBeTruthy();
    expect(requestsTo(`/documents/${documentId}/signed-copy`, 'DELETE')).toHaveLength(1);
  });

  it('is not offered before the contract is issued', async () => {
    mockApi({ get: () => Response.json(state({ document: contractDocument() })) });
    mount();
    await screen.findByTestId('contract-draft');
    expect(screen.queryByTestId('contract-signed-copy')).toBeNull();
  });

  it.each([
    [false, true],
    [true, false],
  ])(
    'warns when promoting without one, and lets the owner go on: signed %s',
    async (signed, warns) => {
      mockApi({ get: () => Response.json(state({ document: issued(signed) })) });
      mount();
      const user = userEvent.setup();
      await screen.findByTestId('contract-signed-copy');
      await user.click(screen.getByTestId('lead-promote'));
      const dialog = await screen.findByTestId('promote-lead-dialog');
      expect(within(dialog).queryByTestId('promote-lead-unsigned') !== null).toBe(warns);
      expect(within(dialog).getByTestId('promote-lead-confirm')).toHaveProperty('disabled', false);
    }
  );
});

describe('the copy received through the return link', () => {
  const received = () =>
    contractDocument({
      draft: null,
      issued: revision({
        status: 'issued',
        issuedAt: '2026-09-21T11:00:00+00:00',
        hasPdf: true,
        hasSignedCopy: false,
        receivedCopy: { uploadedAt: '2026-09-22T09:30:00+00:00' },
      }),
    });

  it('is shown as received, not signed, and is confirmed with one click', async () => {
    let confirmed = false;
    mockApi({
      get: () =>
        Response.json(
          state({
            document: confirmed
              ? contractDocument({
                  draft: null,
                  issued: revision({
                    status: 'issued',
                    issuedAt: '2026-09-21T11:00:00+00:00',
                    hasPdf: true,
                    hasSignedCopy: true,
                  }),
                })
              : received(),
          })
        ),
      confirm: () => {
        confirmed = true;
        return Response.json({ document: received() });
      },
    });
    mount();
    const user = userEvent.setup();
    const tile = await screen.findByTestId('contract-signed-copy');
    expect(tile.textContent).toContain('Primit de la client');
    expect(tile.textContent).toContain('22.09.2026');
    expect(screen.getByTestId('contract-received').textContent).toBe('De confirmat');
    expect(screen.queryByTestId('contract-signed')).toBeNull();
    expect(screen.getByTestId('contract-trail').textContent).toContain('de confirmat');

    await user.click(screen.getByTestId('contract-signed-confirm'));
    expect(await screen.findByText('Exemplarul semnat a fost confirmat.')).toBeTruthy();
    expect(await screen.findByTestId('contract-signed')).toBeTruthy();
    expect(screen.queryByTestId('contract-received')).toBeNull();
  });

  it('warns before promotion that the copy is not confirmed', async () => {
    mockApi({ get: () => Response.json(state({ document: received() })) });
    mount();
    const user = userEvent.setup();
    await screen.findByTestId('contract-received');
    await user.click(screen.getByTestId('lead-promote'));
    expect((await screen.findByTestId('promote-lead-unsigned')).textContent).toContain(
      'nu este confirmat încă'
    );
  });
});

describe('the contract of a client', () => {
  const client = { ...lead, stage: 'client', promotedAt: '2026-09-21T09:00:00+00:00' };

  it('is a section of the client for an owner, with the contract and its own editor address', async () => {
    mockApi({ client, get: () => Response.json(state({ document: contractDocument() })) });
    const runtime = mount(`/clienti/${leadId}/contract`);
    await screen.findByTestId('contract-page');
    await waitFor(() => expect(document.title).toBe('Contract — VELOCITA URBANA SRL — SSM Ușor'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Contract');
    expect(screen.getAllByTestId('client-section-previous')[0]!.textContent).toBe(
      'Documentație SU'
    );
    expect(screen.getAllByTestId('client-section-next')[0]!.textContent).toBe('Alte documente');
    const open = await screen.findByTestId('contract-open');
    expect(open.getAttribute('href')).toBe(`/clienti/${leadId}/contract/editare`);

    await userEvent.setup().click(open);
    const back = await screen.findByTestId('editor-back');
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${leadId}/contract/editare`);
    expect(back.getAttribute('href')).toBe(`/clienti/${leadId}/contract`);
    expect(back.getAttribute('aria-label')).toBe('Înapoi');
    expect(screen.getByTestId('editor-company').textContent).toBe(client.legalName);
  });

  it("leads from the missing data to the client's Detalii, and back to the contract", async () => {
    mockApi({
      client,
      get: () =>
        Response.json(
          state({
            readiness: { ready: false, missing: ['client.tradeRegisterNumber'] },
          })
        ),
    });
    const runtime = mount(`/clienti/${leadId}/contract`);
    const user = userEvent.setup();
    const row = await screen.findByTestId('contract-missing-row');
    expect(row.getAttribute('href')).toBe(
      `/clienti/${leadId}/detalii?focus=company-trade-register`
    );

    await user.click(row);
    await waitFor(() => expect(document.activeElement?.id).toBe('tradeRegisterNumber'));
    await user.type(screen.getByTestId('client-trade-register'), '1');
    await user.click(screen.getByTestId('company-save'));
    await user.click(await screen.findByRole('button', { name: 'Înapoi la contract' }));
    await screen.findByTestId('contract-page');
    expect(runtime.router.state.location.pathname).toBe(`/clienti/${leadId}/contract`);
  });

  it('is not offered to a specialist, and asks the API for nothing on their behalf', async () => {
    mockApi({ client, role: 'specialist' });
    mount(`/clienti/${leadId}/contract`);
    expect((await screen.findByTestId('contract-owners-only')).textContent).toContain(
      'Doar adminii organizației pot vedea contractul'
    );
    expect(screen.getAllByTestId('client-section-previous')[0]!.textContent).toBe(
      'Documentație SU'
    );
    expect(screen.getAllByTestId('client-section-next')[0]!.textContent).toBe('Alte documente');
    expect(requestsTo(`/clients/${leadId}/service-contract`, 'GET')).toHaveLength(0);
  });
});

describe('who signs the contract for the client', () => {
  const client = { ...lead, stage: 'client', promotedAt: '2026-09-21T09:00:00+00:00' };
  const unsaved = (clientRepresentative: { name: string | null; role: string | null }) =>
    state({
      contract: null,
      suggestedNumber: 52,
      clientRepresentative,
      readiness: { ready: false, missing: ['contract.details'] },
    });
  const bodyOfSave = () =>
    JSON.parse(
      String(requestsTo(`/clients/${leadId}/service-contract`, 'PUT')[0]![1]?.body)
    ) as Record<string, unknown>;

  it('starts from the legal representative of the client, and keeps it editable', async () => {
    mockApi({
      client,
      get: () => Response.json(unsaved({ name: 'Maria Popescu', role: 'Administrator' })),
    });
    mount(`/clienti/${leadId}/contract`);
    const user = userEvent.setup();
    const form = await screen.findByTestId('service-contract-form');
    const name = within(form).getByTestId<HTMLInputElement>('contract-clientRepresentativeName');
    const role = within(form).getByTestId<HTMLInputElement>('contract-clientRepresentativeRole');
    expect(name.value).toBe('Maria Popescu');
    expect(role.value).toBe('Administrator');
    expect(name).toHaveProperty('disabled', false);
    expect(screen.getByTestId('contract-signer-hint').textContent).toContain(
      'Reprezentantul legal din Firmă, reprezentant și contacte'
    );

    await user.click(within(form).getByTestId('contract-save'));
    await waitFor(() =>
      expect(requestsTo(`/clients/${leadId}/service-contract`, 'PUT')).toHaveLength(1)
    );
    expect(bodyOfSave()).toMatchObject({
      clientRepresentativeName: 'Maria Popescu',
      clientRepresentativeRole: 'Administrator',
    });
  });

  it('shows the signer already saved, and changing it here changes the legal representative in Detalii', async () => {
    let representative = details();
    mockApi({
      client,
      get: () =>
        Response.json(
          state({
            clientRepresentative: {
              name: representative.legalRepresentativeName,
              role: representative.legalRepresentativeRole,
            },
          })
        ),
      save: (init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, string>;
        representative = details({ legalRepresentativeName: body.clientRepresentativeName });
        return Response.json(
          state({
            clientRepresentative: {
              name: representative.legalRepresentativeName,
              role: representative.legalRepresentativeRole,
            },
          })
        );
      },
      details: () => Response.json({ documentDetails: representative }),
    });
    const runtime = mount(`/clienti/${leadId}/detalii`);
    const user = userEvent.setup();
    expect((await screen.findByTestId('legal-representative-name')).textContent).toBe(
      'Adnana POPA'
    );

    await runtime.router.navigate({
      to: '/clienti/$clientId/contract',
      params: { clientId: leadId },
    });
    expect((await screen.findByTestId('contract-signer')).textContent).toBe(
      'Adnana POPAAdministrator'
    );
    await user.click(screen.getByTestId('contract-details-edit'));
    const name = screen.getByTestId<HTMLInputElement>('contract-clientRepresentativeName');
    expect(name.value).toBe('Adnana POPA');
    await user.clear(name);
    await user.type(name, 'Ion Ionescu');
    await user.click(screen.getByTestId('contract-save'));
    expect(await screen.findByText('Detaliile contractului au fost salvate.')).toBeTruthy();
    expect(bodyOfSave()).toMatchObject({ clientRepresentativeName: 'Ion Ionescu' });

    await runtime.router.navigate({
      to: '/clienti/$clientId/detalii',
      params: { clientId: leadId },
    });
    await waitFor(() =>
      expect(screen.getByTestId('legal-representative-name').textContent).toBe('Ion Ionescu')
    );
  });

  it('leaves the fields empty when there is no legal representative, and sends none', async () => {
    mockApi({ get: () => Response.json(unsaved({ name: null, role: null })) });
    mount();
    const user = userEvent.setup();
    const form = await screen.findByTestId('service-contract-form');
    expect(
      within(form).getByTestId<HTMLInputElement>('contract-clientRepresentativeName').value
    ).toBe('');
    expect(
      within(form).getByTestId<HTMLInputElement>('contract-clientRepresentativeRole').value
    ).toBe('');
    expect(screen.getByTestId('contract-signer-hint').textContent).toContain(
      'Rămâne salvat la firmă'
    );
    await user.click(within(form).getByTestId('contract-save'));
    expect(await screen.findByText('Detaliile contractului au fost salvate.')).toBeTruthy();
    expect(bodyOfSave()).not.toHaveProperty('clientRepresentativeName');
    expect(bodyOfSave()).not.toHaveProperty('clientRepresentativeRole');
    expect(requestsTo(`/clients/${leadId}/document-details`, 'GET')).toHaveLength(0);
  });
});

describe('the contract of a lead on a plan without offers', () => {
  const signedContract = contractDocument({
    draft: null,
    issued: revision({
      status: 'issued',
      issuedAt: '2026-09-21T11:00:00+00:00',
      hasPdf: true,
      hasSignedCopy: true,
    }),
  });

  it('is still opened and downloaded, and nothing on it changes', async () => {
    mockApi({ offers: false, get: () => Response.json(state({ document: signedContract })) });
    mount();
    const user = userEvent.setup();
    await screen.findByTestId('contract-signed');
    await waitFor(() =>
      expect(screen.getByTestId('contract-signed-open').getAttribute('href')).toContain(
        '/files/download?'
      )
    );
    expect(screen.getByTestId('contract-open').textContent).toContain('Deschide');
    expect(screen.getByTestId('contract-open').textContent).not.toContain('modifică');
    await user.click(screen.getByTestId('contract-issued-actions'));
    expect(await screen.findByTestId('contract-download-issued')).toBeTruthy();
    expect(screen.queryByTestId('contract-send')).toBeNull();
    expect(screen.queryByTestId('contract-signed-actions')).toBeNull();
  });
});
