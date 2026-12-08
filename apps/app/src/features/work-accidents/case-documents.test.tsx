import type { WorkAccidentCase } from '@ssm-usor/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { bodiesOf, installFetchMock, mockApi, requestsTo } from '@/test/api';
import { authFixture, makeSession } from '@/test/auth-fixture';
import { mountApp } from '@/test/mount';
import { clientId, clientRecord, workplaceListItem } from '@/test/records';
import {
  caseDocumentRecord,
  type CaseDocumentsRecord,
  caseRevisionRecord,
  caseSideRequest,
  memberUserId,
  noCaseDocuments,
  workAccidentCaseRecord,
  workAccidentId,
} from '@/test/work-accident-fixture';

vi.mock('@/features/documents/document-editor', async () => {
  const { useEffect } = await import('react');
  return {
    default: function FakeEditor(props: {
      editable: boolean;
      actions: React.ReactNode;
      onReady: () => void;
    }) {
      useEffect(() => props.onReady(), [props]);
      return (
        <div data-testid="fake-editor" data-editable={props.editable}>
          {props.actions}
        </div>
      );
    },
  };
});

installFetchMock();

const casePath = `/clients/${clientId}/work-accidents/${workAccidentId}`;
const documentsPath = `${casePath}/documents`;
const casePage = `/clienti/${clientId}/accidente-de-munca/${workAccidentId}`;
const now = new Date('2026-12-08T09:00:00Z');
const documentId = '6c7d8e9f-0a1b-4c2d-9e3f-4a5b6c7d8e9f';
const draftId = '5b6c7d8e-9f0a-4b1c-8d2e-3f4a5b6c7d8e';
const issuedId = '8e9f0a1b-2c3d-4e4f-9a5b-6c7d8e9f0a1b';
const fileId = '11111111-1111-4111-8111-111111111111';

type Answer = (body: unknown) => Response | undefined;

const refusal = (reason: string) =>
  Response.json({ error: 'conflict', message: 'Refused.', reason }, { status: 409 });

const communicated = {
  step: 'communication' as const,
  victimId: null,
  completedAt: '2026-12-07T10:00:00.000Z',
  note: null,
  extendedDueOn: null,
};

function mockCase(
  accident: WorkAccidentCase,
  documents: CaseDocumentsRecord = noCaseDocuments(),
  answers: Record<string, Answer> = {}
) {
  mockApi((init, url) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
    const answer = answers[`${method} ${url.pathname}`];
    if (answer) return answer(body);
    const side = caseSideRequest(url, method, documents);
    if (side) return side;
    if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
    if (url.pathname === `/clients/${clientId}/workplaces`) {
      return Response.json({ items: [workplaceListItem()] });
    }
    if (url.pathname === casePath && method === 'GET') return Response.json({ case: accident });
    if (url.pathname.startsWith(`${casePath}/evidence/`) && url.pathname.endsWith('/download')) {
      return Response.json({ url: 'https://files.example.test/rampa.jpg', expiresInSeconds: 60 });
    }
  });
}

const step = (key: string) =>
  screen.getAllByTestId('work-accident-step').find((item) => item.dataset.step === key)!;
const documentLine = (within: HTMLElement, type: string) =>
  [...within.querySelectorAll<HTMLElement>('[data-testid="work-accident-document"]')].find(
    (line) => line.dataset.type === type
  )!;

async function openPage() {
  const user = userEvent.setup();
  mountApp(authFixture(makeSession()).client, casePage);
  await screen.findByTestId('work-accident-page');
  await waitFor(() => expect(requestsTo(documentsPath)).not.toHaveLength(0));
  await waitFor(() => expect(screen.queryAllByText('Se încarcă…')).toEqual([]));
  return user;
}

async function openStep(user: ReturnType<typeof userEvent.setup>, key: string) {
  const item = step(key);
  if (
    !item.querySelector(
      '[data-testid="work-accident-document"], [data-testid="work-accident-dossier"]'
    )
  )
    await user.click(within(item).getByTestId('work-accident-step-toggle'));
  return item;
}

const generated =
  (typeKey: string, revisions = [caseRevisionRecord()]) =>
  () =>
    Response.json({ document: caseDocumentRecord(typeKey as never, revisions) });

describe('a case document on its step', () => {
  it('generates the communication when it has none', async () => {
    mockCase(workAccidentCaseRecord({}, { now }), noCaseDocuments(), {
      [`POST ${documentsPath}/accident_communication/generate`]:
        generated('accident_communication'),
    });
    const user = await openPage();
    const line = documentLine(step('communication'), 'accident_communication');
    expect(line.dataset.state).toBe('none');
    expect(within(line).getByTestId('work-accident-document-state').textContent).toBe('Negenerat');
    await user.click(within(line).getByTestId('work-accident-document-generate'));
    await waitFor(() =>
      expect(bodiesOf(`${documentsPath}/accident_communication/generate`, 'POST')).toEqual([{}])
    );
  });

  it('issues a draft, asking a second time when it still has text to fill in', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('accident_communication', [caseRevisionRecord()])],
    };
    const issuePath = `${documentsPath}/${documentId}/revisions/${draftId}/issue`;
    mockCase(workAccidentCaseRecord({}, { now }), documents, {
      [`POST ${issuePath}`]: (body) =>
        (body as { acceptUnfilled?: boolean }).acceptUnfilled
          ? Response.json({ document: documents.documents[0] })
          : refusal('unfilled_text'),
    });
    const user = await openPage();
    const line = documentLine(step('communication'), 'accident_communication');
    expect(line.dataset.state).toBe('draft');
    expect(within(line).getByTestId('work-accident-document-open').getAttribute('href')).toBe(
      `/clienti/${clientId}/accidente-de-munca/${workAccidentId}/documente/${documentId}`
    );
    await user.click(within(line).getByTestId('work-accident-document-issue'));
    const dialog = await screen.findByTestId('work-accident-document-dialog');
    await user.click(within(dialog).getByTestId('work-accident-document-confirm'));
    expect(await within(dialog).findByText('Documentul mai are text de completat')).toBeTruthy();
    await user.click(within(dialog).getByTestId('work-accident-document-confirm'));
    await waitFor(() =>
      expect(bodiesOf(issuePath, 'POST')).toEqual([
        { acceptUnfilled: false },
        { acceptUnfilled: true },
      ])
    );
  });

  it('shows the issue date, the kept earlier revision and downloads the PDF', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [
        caseDocumentRecord('accident_communication', [
          caseRevisionRecord({
            id: issuedId,
            revision: 2,
            status: 'issued',
            issuedAt: '2026-12-08T08:00:00.000Z',
            hasPdf: true,
          }),
          caseRevisionRecord({
            status: 'superseded',
            issuedAt: '2026-12-07T08:00:00.000Z',
            hasPdf: true,
          }),
        ]),
      ],
    };
    const linkPath = `${documentsPath}/${documentId}/revisions/${issuedId}/download`;
    mockCase(workAccidentCaseRecord({}, { now }), documents, {
      [`GET ${linkPath}`]: () =>
        Response.json({ url: 'https://files.example.test/comunicare.pdf', fileName: 'c.pdf' }),
      'GET /comunicare.pdf': () => new Response('%PDF-'),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} })
    );
    const user = await openPage();
    const line = documentLine(step('communication'), 'accident_communication');
    expect(line.dataset.state).toBe('issued');
    expect(within(line).getByTestId('work-accident-document-state').textContent).toBe(
      'Emis pe 08.12.2026'
    );
    expect(within(line).getByTestId('work-accident-document-superseded').textContent).toContain(
      '07.12.2026'
    );
    await user.click(within(line).getByTestId('work-accident-document-download'));
    await waitFor(() => expect(requestsTo(linkPath)).toHaveLength(1));
    expect(new URL(String(requestsTo(linkPath)[0]![0])).searchParams.get('format')).toBe('pdf');
  });

  it('starts a new draft from the issued revision and opens it in the editor', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [
        caseDocumentRecord('accident_communication', [
          caseRevisionRecord({ id: issuedId, status: 'issued', issuedAt: now.toISOString() }),
        ]),
      ],
    };
    const draftPath = `${documentsPath}/${documentId}/revisions/${issuedId}/draft`;
    mockCase(workAccidentCaseRecord({}, { now }), documents, {
      [`POST ${draftPath}`]: () => Response.json({ document: documents.documents[0] }),
      [`GET ${documentsPath}/${documentId}/revisions/${issuedId}/download`]: () =>
        Response.json({ url: 'https://files.example.test/comunicare.docx', fileName: 'c.docx' }),
      'GET /comunicare.docx': () => new Response('PK'),
    });
    const user = await openPage();
    const line = documentLine(step('communication'), 'accident_communication');
    await user.click(within(line).getByTestId('work-accident-document-menu'));
    await user.click(await screen.findByTestId('work-accident-document-edit-issued'));
    await waitFor(() => expect(requestsTo(draftPath, 'POST')).toHaveLength(1));
    expect((await screen.findByTestId('fake-editor')).dataset.editable).toBe('false');
    expect(screen.getByTestId('editor-start-draft')).toBeTruthy();
  });

  it('offers only reading and downloading on a closed case', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('accident_communication', [caseRevisionRecord()])],
    };
    mockCase(
      workAccidentCaseRecord({ ending: 'registered', closedAt: now.toISOString() }, { now }),
      documents
    );
    const user = await openPage();
    await openStep(user, 'communication');
    const line = documentLine(step('communication'), 'accident_communication');
    expect(within(line).queryByTestId('work-accident-document-issue')).toBeNull();
    expect(within(line).getByTestId('work-accident-document-open').textContent).toBe('Deschide');
  });
});

describe('the commission', () => {
  const accident = workAccidentCaseRecord({}, { now, records: [communicated] });

  it('names a chair from the team and two people by name and title', async () => {
    mockCase(accident, noCaseDocuments(), {
      [`PUT ${casePath}/commission`]: () => Response.json({ case: accident }),
    });
    const user = await openPage();
    const item = await openStep(user, 'commission_decision');
    await user.click(within(item).getByTestId('work-accident-commission-edit'));
    const dialog = await screen.findByTestId('work-accident-commission-dialog');
    const rows = within(dialog).getAllByTestId('commission-row');
    expect(rows).toHaveLength(3);
    await user.selectOptions(within(rows[0]!).getByTestId('commission-user'), memberUserId);
    await user.click(within(rows[0]!).getByTestId('commission-chair'));
    for (const [row, name, title] of [
      [rows[1]!, 'Ioana Petrescu', 'Șef depozit'],
      [rows[2]!, 'Radu Tănase', 'Coordonator transport'],
    ] as const) {
      await user.selectOptions(within(row).getByTestId('commission-kind'), 'named');
      await user.type(within(row).getByTestId('commission-name'), name);
      await user.type(within(row).getByTestId('commission-title'), title);
    }
    expect(within(dialog).queryByTestId('commission-too-small')).toBeNull();
    await user.click(within(dialog).getByTestId('commission-save'));

    await waitFor(() => expect(screen.queryByTestId('work-accident-commission-dialog')).toBeNull());
    expect(bodiesOf(`${casePath}/commission`, 'PUT')).toEqual([
      {
        members: [
          { role: 'chair', person: { type: 'organization_member', userId: memberUserId } },
          {
            role: 'member',
            person: { type: 'named', name: 'Ioana Petrescu', jobTitle: 'Șef depozit' },
          },
          {
            role: 'member',
            person: { type: 'named', name: 'Radu Tănase', jobTitle: 'Coordonator transport' },
          },
        ],
      },
    ]);
  });

  it('warns in one line when the commission has fewer than three people', async () => {
    mockCase(
      workAccidentCaseRecord(
        {
          commission: [
            {
              id: '0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d',
              sortOrder: 0,
              role: 'chair',
              person: { type: 'organization_member', userId: memberUserId },
            },
          ],
          commissionWarnings: ['commission_too_small'],
        },
        { now, records: [communicated] }
      )
    );
    const user = await openPage();
    const item = await openStep(user, 'commission_decision');
    const block = within(item).getByTestId('work-accident-commission');
    await waitFor(() =>
      expect(within(block).getByTestId('work-accident-commission-member').textContent).toBe(
        'Cristina Dobre, Inspector SSM · președinte'
      )
    );
    expect(within(block).getByTestId('work-accident-commission-too-small').textContent).toContain(
      'art. 116'
    );
    expect(documentLine(item, 'accident_commission_appointment').dataset.state).toBe('none');
  });
});

describe('a sending with documents', () => {
  it('carries the issued communication and generates its cover letter first', async () => {
    const accident = workAccidentCaseRecord({}, { now });
    const communication = caseDocumentRecord('accident_communication', [
      caseRevisionRecord({ id: issuedId, status: 'issued', issuedAt: now.toISOString() }),
    ]);
    mockCase(
      accident,
      { ...noCaseDocuments(), documents: [communication] },
      {
        [`POST ${documentsPath}/accident_cover_letter/generate`]:
          generated('accident_cover_letter'),
        [`POST ${casePath}/sendings`]: () => Response.json({ sending: null }, { status: 201 }),
        [`PATCH ${casePath}/steps/communication`]: () => Response.json({ case: accident }),
      }
    );
    const user = await openPage();
    await user.click(within(step('communication')).getByTestId('work-accident-step-send'));
    const dialog = await screen.findByTestId('work-accident-sending');
    const document = within(dialog).getByTestId('sending-document');
    expect(document.getAttribute('aria-checked') ?? document.dataset.state).toMatch(/true|checked/);
    await user.click(within(dialog).getByTestId('sending-cover-letter-generate'));
    await waitFor(() =>
      expect(bodiesOf(`${documentsPath}/accident_cover_letter/generate`, 'POST')).toEqual([
        {
          sending: {
            type: 'planned',
            step: 'communication',
            recipient: expect.any(String),
            documentRevisionIds: [issuedId],
            evidenceFileIds: [],
          },
        },
      ])
    );
    await user.click(within(dialog).getByTestId('sending-save'));
    await waitFor(() =>
      expect(bodiesOf(`${casePath}/sendings`, 'POST')).toEqual([
        expect.objectContaining({ documentRevisionIds: [issuedId], evidenceFileIds: [] }),
      ])
    );
  });
});

describe('the numbered dossier', () => {
  const ended = workAccidentCaseRecord(
    {
      triggers: {
        ...workAccidentCaseRecord({}, { now }).triggers,
        investigationEndedOn: '2026-12-08',
      },
      files: [
        {
          id: fileId,
          replacesId: null,
          fileName: 'rampa.jpg',
          explanation: 'Fotografia rampei',
          dossierSection: null,
          mimeType: 'image/jpeg',
          sizeBytes: 1000,
          uploadedBy: null,
          state: 'ready',
          lockedAt: null,
          createdAt: '2026-12-07T11:00:00.000Z',
        },
      ],
    },
    {
      now,
      records: [
        'communication',
        'commission_decision',
        'scene_note',
        'statements',
        'evidence',
        'investigation',
      ].map((key) => ({ ...communicated, step: key as never })),
    }
  );
  const missing = {
    ...noCaseDocuments(),
    missingDossierItems: [
      { id: 'b', section: 'b' as const, title: 'Procesul-verbal de cercetare' },
      { id: 'n', section: 'n' as const, title: 'Certificatele de concediu medical' },
    ],
  };

  it('lists what is missing and generates with each file in its section', async () => {
    mockCase(ended, missing, {
      [`POST ${documentsPath}/accident_dossier/generate`]: generated('accident_dossier'),
    });
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    const panel = within(item).getByTestId('work-accident-dossier');
    expect(
      within(panel)
        .getAllByTestId('work-accident-dossier-missing-item')
        .map((row) => row.textContent)
    ).toEqual(['Procesul-verbal de cercetare', 'Certificatele de concediu medical']);
    const section = within(panel).getByTestId<HTMLSelectElement>('work-accident-dossier-section');
    expect(section.value).toBe('d');
    await user.selectOptions(section, 'r');
    await user.click(within(panel).getByTestId('work-accident-dossier-generate'));
    await waitFor(() =>
      expect(bodiesOf(`${documentsPath}/accident_dossier/generate`, 'POST')).toEqual([
        { dossierEvidence: [{ fileId, section: 'r' }] },
      ])
    );
  });

  it.each([
    ['dossier_too_large', 'cel mult 100 de piese, 180 de pagini și 8 MB'],
    ['dossier_commission_too_large', 'nu încap în subsolul paginilor'],
  ])('says why generating was refused: %s', async (reason, text) => {
    mockCase(ended, missing, {
      [`POST ${documentsPath}/accident_dossier/generate`]: () => refusal(reason),
    });
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    await user.click(within(item).getByTestId('work-accident-dossier-generate'));
    const error = await within(item).findByTestId('work-accident-dossier-error');
    expect(error.textContent).toContain(text);
    expect(within(error).queryByTestId('work-accident-dossier-regenerate')).toBeNull();
  });

  it('offers to regenerate a draft that went stale before issuing', async () => {
    const documents = {
      ...noCaseDocuments(),
      documents: [caseDocumentRecord('accident_dossier', [caseRevisionRecord({ hasPdf: true })])],
    };
    mockCase(ended, documents, {
      [`POST ${documentsPath}/${documentId}/revisions/${draftId}/issue`]: () =>
        refusal('dossier_stale'),
      [`POST ${documentsPath}/accident_dossier/generate`]: generated('accident_dossier'),
    });
    const user = await openPage();
    const item = await openStep(user, 'dossier_to_itm');
    await user.click(within(item).getByTestId('work-accident-dossier-issue'));
    const dialog = await screen.findByTestId('work-accident-dossier-issue-dialog');
    await user.click(within(dialog).getByTestId('work-accident-dossier-issue-confirm'));
    const error = await within(item).findByTestId('work-accident-dossier-error');
    expect(error.textContent).toContain('Generează dosarul din nou');
    await user.click(within(error).getByTestId('work-accident-dossier-regenerate'));
    await waitFor(() =>
      expect(requestsTo(`${documentsPath}/accident_dossier/generate`, 'POST')).toHaveLength(1)
    );
  });

  it('shows page ranges and annexes in the opis once a dossier exists', async () => {
    mockCase(ended, {
      ...noCaseDocuments(),
      dossierIndex: {
        revisionId: draftId,
        status: 'issued',
        indexPages: 1,
        entries: [
          {
            id: 'report',
            section: 'b',
            title: 'Procesul-verbal de cercetare',
            annex: null,
            firstPage: 2,
            lastPage: 4,
          },
          { id: fileId, section: 'd', title: 'rampa.jpg', annex: '1', firstPage: 5, lastPage: 5 },
        ],
      },
    });
    await openPage();
    const opis = screen.getByTestId('work-accident-opis');
    const rows = within(opis).getAllByTestId('work-accident-opis-row');
    expect(
      rows.map((row) => [
        within(row).getByTestId('work-accident-opis-annex').textContent,
        within(row).getByTestId('work-accident-opis-pages').textContent,
      ])
    ).toEqual([
      ['—', '1'],
      ['—', '2–4'],
      ['1', '5'],
    ]);
  });

  it('shows each piece with its state while there is no dossier', async () => {
    mockCase(ended, {
      ...noCaseDocuments(),
      documents: [
        caseDocumentRecord('accident_scene_note', [
          caseRevisionRecord({ status: 'issued', issuedAt: now.toISOString() }),
        ]),
      ],
    });
    await openPage();
    const opis = screen.getByTestId('work-accident-opis');
    const state = (name: string) =>
      within(
        within(opis)
          .getAllByTestId('work-accident-opis-row')
          .find((row) => row.textContent?.includes(name))!
      ).getByTestId('work-accident-opis-state').textContent;
    expect(state('Nota de constatare')).toBe('Emis pe 08.12.2026');
    expect(state('Procesul-verbal de cercetare')).toBe('Negenerat');
    expect(state('rampa.jpg')).toBe('Încărcat');
  });
});
